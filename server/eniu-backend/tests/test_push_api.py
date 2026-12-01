"""Avisos push de pedidos nuevos: registrar el teléfono y mandar el aviso."""
from unittest import mock

from app.database.db import db
from app.modules.push import services as push
from app.modules.push.model import PushDevice
from app.modules.users.model import User
from tests.test_ordering_api import DAVID, OrderingTestCase

TOKEN = "ExponentPushToken[abcdefghijklmnopqrstuv]"
OTHER = "ExponentPushToken[zyxwvutsrqponmlkjihgfe]"
SLUG = "cafe-luna-carta"


class PushTestCase(OrderingTestCase):
    def setUp(self):
        super().setUp()
        self.app.config["PUSH_SEND_SYNC"] = True
        self.sent = []
        self.tickets = None
        patcher = mock.patch.object(push, "send_expo_messages", side_effect=self.fake_send)
        patcher.start()
        self.addCleanup(patcher.stop)

    def tearDown(self):
        self.app.config.pop("PUSH_SEND_SYNC", None)
        super().tearDown()

    def fake_send(self, messages):
        self.sent.extend(messages)
        return self.tickets(messages) if self.tickets else [{"status": "ok", "id": f"t-{i}"} for i, _ in enumerate(messages)]

    def register(self, token=TOKEN, platform="ios", auth=None):
        return self.client.post("/api/push/devices", json={"token": token, "platform": platform}, headers=auth or self.auth())

    def devices(self):
        with self.app.app_context():
            return sorted(device.token for device in PushDevice.query.all())

    # --- Registro ---------------------------------------------------------------

    def test_registra_y_desregistra_el_telefono(self):
        self.assertEqual(self.register().status_code, 200)
        self.assertEqual(self.register().status_code, 200)  # repetir no duplica
        self.assertEqual(self.devices(), [TOKEN])
        response = self.client.delete("/api/push/devices", json={"token": TOKEN}, headers=self.auth())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.devices(), [])

    def test_valida_token_y_plataforma(self):
        for body in ({"token": "hola", "platform": "ios"}, {"token": TOKEN, "platform": "web"}, {"token": TOKEN}, {"token": TOKEN, "platform": "ios", "x": 1}):
            with self.subTest(body=body):
                response = self.client.post("/api/push/devices", json=body, headers=self.auth())
                self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.post("/api/push/devices", json={"token": TOKEN, "platform": "ios"}).status_code, 401)

    def test_el_telefono_pasa_a_la_ultima_cuenta(self):
        self.register()
        self.register(auth=self.auth(self.outsider_token))
        with self.app.app_context():
            device = PushDevice.query.filter_by(token=TOKEN).one()
            outsider = User.query.filter_by(email="outsider@example.com").one()
            self.assertEqual(device.user_id, outsider.id)
        # Otra cuenta no puede quitarlo.
        self.client.delete("/api/push/devices", json={"token": TOKEN}, headers=self.auth())
        self.assertEqual(self.devices(), [TOKEN])

    # --- Aviso ------------------------------------------------------------------

    def test_avisa_un_pedido_en_la_mesa(self):
        self.register()
        self.register(OTHER, "android")
        token = self.qr_token(self.create_table(4, name="Terraza"))
        self.assertEqual(self.order(token, [self.line("Latte", 2), self.line("Americano")]).status_code, 201)
        self.assertEqual(sorted(message["to"] for message in self.sent), sorted([TOKEN, OTHER]))
        message = self.sent[0]
        self.assertEqual(message["title"], "Nuevo pedido · Mesa 4 · Terraza")
        self.assertEqual(message["body"], "David: 2× Latte, 1× Americano")
        self.assertEqual(message["data"]["type"], "new_order")
        self.assertEqual(message["data"]["business_id"], self.business_id)
        self.assertEqual(message["channelId"], "orders")
        self.assertEqual(message["priority"], "high")

    def test_avisa_en_el_idioma_de_la_cuenta(self):
        with self.app.app_context():
            owner = User.query.filter_by(email="owner@example.com").one()
            owner.language = "en"
            db.session.commit()
        self.register()
        self.order(self.qr_token(self.create_table(7)), [self.line("Latte")])
        self.assertEqual(self.sent[0]["title"], "New order · Table 7")

    def test_avisa_para_llevar(self):
        self.client.patch(self.business_url("/ordering"), json={"takeaway": True}, headers=self.auth())
        self.register()
        body = {"diner_name": "Sofía", "phone": "5512345678", "idempotency_key": "llevar-0001", "items": [self.line("Latte")]}
        response = self.client.post(f"/api/public/takeaway/{SLUG}/orders", json=body, headers={"X-Eniu-Diner": DAVID})
        self.assertEqual(response.status_code, 201, response.json)
        self.assertEqual(self.sent[0]["title"], "Nuevo pedido para llevar")
        self.assertEqual(self.sent[0]["data"]["channel"], "takeaway")

    def test_un_pedido_repetido_no_avisa_dos_veces(self):
        self.register()
        token = self.qr_token(self.create_table(4))
        self.order(token, [self.line("Latte")], key="mismo-pedido")
        self.order(token, [self.line("Latte")], key="mismo-pedido")
        self.assertEqual(len(self.sent), 1)

    def test_sin_telefonos_no_sale_nada(self):
        self.order(self.qr_token(self.create_table(4)), [self.line("Latte")])
        self.assertEqual(self.sent, [])

    def test_otra_cuenta_no_recibe_avisos_de_este_negocio(self):
        self.register(auth=self.auth(self.outsider_token))
        self.order(self.qr_token(self.create_table(4)), [self.line("Latte")])
        self.assertEqual(self.sent, [])

    def test_borra_los_telefonos_que_ya_no_existen(self):
        self.register()
        self.register(OTHER, "android")
        self.tickets = lambda messages: [
            {"status": "error", "details": {"error": "DeviceNotRegistered"}} if m["to"] == OTHER else {"status": "ok", "id": "x"}
            for m in messages
        ]
        self.order(self.qr_token(self.create_table(4)), [self.line("Latte")])
        self.assertEqual(self.devices(), [TOKEN])

    def test_si_expo_falla_el_pedido_entra_igual(self):
        self.register()

        def boom(_messages):
            raise RuntimeError("expo caído")

        self.tickets = boom
        response = self.order(self.qr_token(self.create_table(4)), [self.line("Latte")])
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.devices(), [TOKEN])

    def test_apagados_por_configuracion(self):
        self.register()
        self.app.config["PUSH_NOTIFICATIONS_ENABLED"] = False
        try:
            self.order(self.qr_token(self.create_table(4)), [self.line("Latte")])
        finally:
            self.app.config["PUSH_NOTIFICATIONS_ENABLED"] = True
        self.assertEqual(self.sent, [])

    def test_el_cuerpo_se_recorta(self):
        from types import SimpleNamespace

        items = [SimpleNamespace(quantity=9, name=f"Producto con nombre largo {n}", is_cancelled=False) for n in range(10)]
        items.append(SimpleNamespace(quantity=1, name="Cancelado", is_cancelled=True))
        body = push._order_body(SimpleNamespace(diner_name="Alejandra", items=items))
        self.assertLessEqual(len(body), push.MAX_BODY_CHARS)
        self.assertTrue(body.startswith("Alejandra: 9× Producto"))
        self.assertTrue(body.endswith("…"))
        self.assertNotIn("Cancelado", body)

"""Avisos v3: preferencias por teléfono, pedido listo y metas de vistas."""
from datetime import datetime, timezone

from app.modules.catalogue.model import Catalogue
from app.modules.push import services as push
from tests.test_push_api import OTHER, TOKEN, PushTestCase


class PushPreferencesTestCase(PushTestCase):
    def prefs(self, token=TOKEN, **values):
        return self.client.patch("/api/push/devices", json={"token": token, "preferences": values}, headers=self.auth())

    def test_un_telefono_nuevo_recibe_todo(self):
        response = self.register()
        self.assertEqual(response.json["device"]["preferences"], {"orders": True, "ready": True, "milestones": True})

    def test_cambia_y_valida_las_preferencias(self):
        self.register()
        response = self.prefs(orders=False, milestones=False)
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["device"]["preferences"], {"orders": False, "ready": True, "milestones": False})
        for bad in ({"orders": "no"}, {"otro": True}):
            with self.subTest(bad=bad):
                self.assertEqual(self.client.patch("/api/push/devices", json={"token": TOKEN, "preferences": bad}, headers=self.auth()).status_code, 400)
        self.assertEqual(self.prefs(token=OTHER, ready=False).status_code, 404)
        # Otra cuenta no cambia este teléfono.
        other = self.client.patch("/api/push/devices", json={"token": TOKEN, "preferences": {"ready": False}}, headers=self.auth(self.outsider_token))
        self.assertEqual(other.status_code, 404)

    def test_registrar_con_preferencias(self):
        response = self.client.post("/api/push/devices", json={"token": TOKEN, "platform": "ios", "preferences": {"orders": False}}, headers=self.auth())
        self.assertEqual(response.json["device"]["preferences"]["orders"], False)

    def test_sin_pedidos_nuevos_ese_telefono_no_recibe_el_aviso(self):
        self.register()
        self.register(OTHER, "android")
        self.prefs(orders=False)
        token = self.qr_token(self.create_table(4))
        self.order(token, [self.line("Latte")])
        self.assertEqual([message["to"] for message in self.sent], [OTHER])


class ReadyPushTestCase(PushTestCase):
    def accepted_order(self):
        token = self.qr_token(self.create_table(4))
        self.order(token, [self.line("Latte", 2)])
        order_id = self.only_order_id()
        self.set_status(order_id, "received")
        self.sent.clear()
        return order_id

    def test_avisa_cuando_el_pedido_queda_listo(self):
        self.register()
        order_id = self.accepted_order()
        self.assertEqual(self.set_status(order_id, "preparing").status_code, 200)
        self.assertEqual(self.sent, [])
        self.assertEqual(self.set_status(order_id, "ready").status_code, 200)
        self.assertEqual(len(self.sent), 1)
        message = self.sent[0]
        self.assertEqual(message["title"], "Pedido listo · Mesa 4")
        self.assertEqual(message["body"], "David: 2× Latte")
        self.assertEqual(message["data"]["type"], "order_ready")

    def test_respeta_la_preferencia_de_listos(self):
        self.register()
        self.client.patch("/api/push/devices", json={"token": TOKEN, "preferences": {"ready": False}}, headers=self.auth())
        order_id = self.accepted_order()
        self.set_status(order_id, "ready")
        self.assertEqual(self.sent, [])


class MilestonePushTestCase(PushTestCase):
    def view(self, session):
        event = {"type": "menu_view", "visitor_id": f"visitor_{session}", "session_id": f"session_{session}",
                 "occurred_at": datetime.now(timezone.utc).isoformat(), "source": "qr", "device_type": "mobile", "target_type": None, "target_key": None}
        return self.client.post("/api/public/menus/cafe-luna-carta/analytics/events", json={"events": [event]})

    def milestone(self):
        with self.app.app_context():
            return Catalogue.query.filter_by(public_slug="cafe-luna-carta").one().views_milestone

    def test_la_primera_vista_avisa_una_sola_vez(self):
        self.register()
        self.assertEqual(self.view("aaaaaaaaaaaa1").status_code, 204)
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.sent[0]["title"], "¡Primera visita a tu menú!")
        self.assertEqual(self.sent[0]["data"]["milestone"], 1)
        self.assertEqual(self.milestone(), 1)
        self.view("aaaaaaaaaaaa2")
        self.assertEqual(len(self.sent), 1)

    def test_salta_a_la_meta_mas_alta_cruzada(self):
        self.assertEqual(push.reached_milestone(120, 1), 100)
        self.assertEqual(push.reached_milestone(120, 100), None)
        self.assertEqual(push.reached_milestone(0, 0), None)
        self.assertEqual(push.reached_milestone(10000, 5000), 10000)

    def test_respeta_la_preferencia_de_metas(self):
        self.register()
        self.client.patch("/api/push/devices", json={"token": TOKEN, "preferences": {"milestones": False}}, headers=self.auth())
        self.view("aaaaaaaaaaaa1")
        self.assertEqual(self.sent, [])
        # La meta queda guardada aunque nadie la reciba: no se avisa después.
        self.assertEqual(self.milestone(), 1)

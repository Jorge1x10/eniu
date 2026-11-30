"""Lo gratis es el menú: pedidos, mesas, caja y sus estadísticas son de pago."""
from app.database.db import db
from app.modules.users.model import User
from tests.plan_helpers import grant_plan
from tests.test_ordering_api import OrderingTestCase

SLUG = "cafe-luna-carta"


class PaidFeaturesTestCase(OrderingTestCase):
    def owner_plan(self, status):
        with self.app.app_context():
            grant_plan(User.query.filter_by(email="owner@example.com").first().id, status=status)
            db.session.remove()

    def me(self):
        return self.client.get("/api/auth/me", headers=self.auth()).json["user"]["plan"]["limits"]

    def patch(self, path, body):
        return self.client.patch(self.business_url(path), json=body, headers=self.auth())

    def post(self, path, body=None):
        return self.client.post(self.business_url(path), json=body or {}, headers=self.auth())

    def assert_plan_limit(self, response):
        self.assertEqual(response.status_code, 403, response.json)
        self.assertEqual(response.json["code"], "plan_limit")


class FreePlanTestCase(PaidFeaturesTestCase):
    paid_owner = False

    def test_el_plan_no_incluye_pedidos_ni_hay_prueba(self):
        limits = self.me()
        self.assertFalse(limits["allow_orders"])
        self.assertNotIn("orders_free_until", limits)
        self.assertEqual(self.live()["ordering"], {"enabled": False, "reason": "plan", "takeaway": False, "delivery": False})

    def test_no_crea_mesas(self):
        self.assert_plan_limit(self.post("/tables", {"number": 4, "catalogue_id": self.catalogue_id}))
        self.assertEqual(self.client.get(self.business_url("/tables"), headers=self.auth()).json["tables"], [])

    def test_no_enciende_pedidos_para_llevar_ni_domicilio(self):
        self.assert_plan_limit(self.patch("/ordering", {"enabled": True}))
        self.assert_plan_limit(self.patch("/ordering", {"takeaway": True}))
        self.assert_plan_limit(self.patch("/delivery", {"enabled": True, "zones": ["Roma Norte"]}))
        # Apagar siempre se puede.
        self.assertEqual(self.patch("/ordering", {"takeaway": False}).status_code, 200)
        self.assertEqual(self.patch("/delivery", {"enabled": False}).status_code, 200)

    def test_el_menu_publico_no_ofrece_pedir(self):
        with self.app.app_context():
            from app.modules.business.model import Business
            business = db.session.get(Business, __import__("uuid").UUID(self.business_id))
            business.takeaway_enabled = True
            business.delivery_enabled = True
            business.delivery_zones = ["Roma Norte"]
            db.session.commit()
        menu = self.client.get(f"/api/public/menus/{SLUG}").json["menu"]
        self.assertEqual(menu["ordering"], {"takeaway": False, "delivery": False})
        body = {"diner_name": "Ana", "phone": "5512345678", "idempotency_key": "llevar-0001", "items": [self.line("Latte")]}
        response = self.client.post(f"/api/public/takeaway/{SLUG}/orders", json=body, headers={"X-Eniu-Diner": "device-ana-0123456789abcd"})
        self.assertEqual(response.json["code"], "ordering_disabled")

    def test_no_abre_caja(self):
        self.assert_plan_limit(self.post("/cash/open", {"opening_float": "500"}))
        self.assertIsNone(self.client.get(self.business_url("/cash"), headers=self.auth()).json["session"])

    def test_no_ve_estadisticas_de_pedidos(self):
        self.assert_plan_limit(self.client.get(self.business_url("/orders/stats"), headers=self.auth()))


class ExpiredPlanTestCase(PaidFeaturesTestCase):
    """Si la suscripción vence, lo que ya estaba en curso se termina con normalidad."""

    def test_termina_lo_que_estaba_en_curso(self):
        table = self.create_table(4)
        token = self.qr_token(table)
        self.assertEqual(self.post("/cash/open", {"opening_float": "100"}).status_code, 201)
        self.order(token, [self.line("Latte")], key="antes-de-vencer")
        account = self.live()["accounts"][0]
        order_id = account["orders"][0]["id"]

        self.owner_plan("canceled")

        # Nada nuevo: ni pedidos, ni mesas, ni movimientos de caja.
        late = self.order(token, [self.line("Latte")], key="despues-de-vencer")
        self.assertEqual(late.json["code"], "ordering_disabled")
        self.assert_plan_limit(self.post("/tables", {"number": 5, "catalogue_id": self.catalogue_id}))
        self.assert_plan_limit(self.patch(f"/tables/{table['id']}", {"name": "Terraza"}))
        self.assert_plan_limit(self.post("/cash/movements", {"kind": "out", "amount": "50", "reason": "Hielo"}))

        # Lo abierto se atiende, se cobra y se corta.
        self.assertEqual(self.patch(f"/orders/{order_id}", {"status": "received"}).status_code, 200)
        paid = self.post(f"/accounts/{account['id']}/checkout", {"payments": [{"method": "cash", "amount": "55.00"}]})
        self.assertEqual(paid.status_code, 200, paid.json)
        closed = self.post("/cash/close", {"counted_cash": "155"})
        self.assertEqual(closed.status_code, 200, closed.json)
        # Y puede borrar sus mesas.
        deleted = self.client.delete(self.business_url(f"/tables/{table['id']}"), headers=self.auth())
        self.assertIn(deleted.status_code, (200, 204))

    def test_al_renovar_vuelve_todo(self):
        self.owner_plan("canceled")
        self.assert_plan_limit(self.post("/tables", {"number": 4, "catalogue_id": self.catalogue_id}))
        self.owner_plan("active")
        self.assertEqual(self.post("/tables", {"number": 4, "catalogue_id": self.catalogue_id}).status_code, 201)
        self.assertTrue(self.me()["allow_orders"])

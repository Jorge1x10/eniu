"""Comanda por estación: la categoría dice dónde se prepara y el pedido lo copia."""
from app.database.db import db
from app.modules.category.model import Category
from tests.test_ordering_api import OrderingTestCase


class StationsTestCase(OrderingTestCase):
    def categories_url(self):
        return self.business_url(f"/catalogues/{self.catalogue_id}/categories")

    def drinks_id(self):
        with self.app.app_context():
            return str(Category.query.filter_by(name="Bebidas").one().id)

    def set_station(self, category_id, station):
        return self.client.patch(f"{self.categories_url()}/{category_id}", json={"station": station}, headers=self.auth())

    def stations(self, token=None):
        return self.client.get(self.business_url("/stations"), headers=self.auth(token))

    def test_la_categoria_guarda_su_estacion(self):
        response = self.set_station(self.drinks_id(), "  Barra   fría ")
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["category"]["station"], "Barra fría")
        # Vacía vuelve a la cocina.
        self.assertIsNone(self.set_station(self.drinks_id(), "   ").json["category"]["station"])
        self.assertIsNone(self.set_station(self.drinks_id(), None).json["category"]["station"])
        created = self.client.post(self.categories_url(), json={"name": "Postres", "station": "Repostería"}, headers=self.auth())
        self.assertEqual(created.status_code, 201, created.json)
        self.assertEqual(created.json["category"]["station"], "Repostería")

    def test_valida_la_estacion(self):
        for value in ("x" * 31, 5, ["Barra"]):
            with self.subTest(value=value):
                self.assertEqual(self.set_station(self.drinks_id(), value).status_code, 400)

    def test_lista_las_estaciones_del_negocio_sin_repetir(self):
        self.assertEqual(self.stations().json["stations"], [])
        self.set_station(self.drinks_id(), "Barra")
        self.client.post(self.categories_url(), json={"name": "Coctelería", "station": "barra"}, headers=self.auth())
        self.client.post(self.categories_url(), json={"name": "Postres", "station": "Repostería"}, headers=self.auth())
        self.assertEqual(self.stations().json["stations"], ["Barra", "Repostería"])
        self.assertEqual(self.stations(self.outsider_token).status_code, 403)

    def test_cada_linea_copia_la_estacion_al_pedir(self):
        self.set_station(self.drinks_id(), "Barra")
        token = self.qr_token(self.create_table(4))
        self.assertEqual(self.order(token, [self.line("Latte", 2)]).status_code, 201)
        item = self.live()["accounts"][0]["orders"][0]["items"][0]
        self.assertEqual(item["station"], "Barra")
        # Cambiar la categoría después no mueve la comanda que ya entró.
        self.set_station(self.drinks_id(), "Cafetería")
        item = self.live()["accounts"][0]["orders"][0]["items"][0]
        self.assertEqual(item["station"], "Barra")

    def test_sin_estacion_queda_vacia(self):
        token = self.qr_token(self.create_table(4))
        self.order(token, [self.line("Latte")])
        self.assertIsNone(self.live()["accounts"][0]["orders"][0]["items"][0]["station"])

    def test_el_comensal_no_ve_la_estacion(self):
        self.set_station(self.drinks_id(), "Barra")
        token = self.qr_token(self.create_table(4))
        response = self.order(token, [self.line("Latte")])
        self.assertNotIn("station", response.json["order"]["items"][0])
        with self.app.app_context():
            self.assertEqual(db.session.query(Category).filter_by(station="Barra").count(), 1)

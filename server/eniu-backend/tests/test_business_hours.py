"""Horario del negocio y si está abierto ahora."""
from datetime import datetime, timezone

from app.modules.business.hours import HoursError, clean_hours, open_status
from tests.test_ordering_api import OrderingTestCase

WEEK = {day: [{"open": "09:00", "close": "17:00"}] for day in ("mon", "tue", "wed", "thu", "fri")}
WEEK.update({"sat": [{"open": "19:00", "close": "02:00"}], "sun": []})


def at(iso):
    """Una hora de la Ciudad de México (UTC-6) como UTC."""
    return datetime.fromisoformat(iso + "-06:00").astimezone(timezone.utc)


class HoursRulesTestCase(OrderingTestCase):
    def test_valida_el_horario(self):
        self.assertIsNone(clean_hours(None))
        self.assertEqual(clean_hours({"mon": [{"open": "09:00", "close": "17:00"}]})["tue"], [])
        bad = [
            {"lun": []},
            {"mon": [{"open": "9:00", "close": "17:00"}]},
            {"mon": [{"open": "09:00", "close": "25:00"}]},
            {"mon": [{"open": "09:00", "close": "09:00"}]},
            {"mon": [{"open": "09:00"}]},
            {"mon": [{"open": "09:00", "close": "14:00"}, {"open": "13:00", "close": "18:00"}]},
            {"mon": [{"open": "08:00", "close": "09:00"}] * 3},
        ]
        for value in bad:
            with self.subTest(value=value):
                with self.assertRaises(HoursError):
                    clean_hours(value)

    def test_abierto_y_cerrado(self):
        hours = clean_hours(WEEK)
        # Lunes 2026-12-07 a las 10:00: abierto hasta las 17:00.
        self.assertEqual(open_status(hours, "America/Mexico_City", at("2026-12-07T10:00")), {"is_open": True, "closes_at": "17:00"})
        # Lunes a las 18:00: abre mañana a las 09:00.
        self.assertEqual(open_status(hours, "America/Mexico_City", at("2026-12-07T18:00")), {"is_open": False, "opens_at": "09:00", "opens_in_days": 1, "opens_day": "tue"})
        # Lunes a las 07:00: abre hoy a las 09:00.
        self.assertEqual(open_status(hours, "America/Mexico_City", at("2026-12-07T07:00"))["opens_in_days"], 0)
        # Sábado 23:30 y domingo 01:00 (cruza la medianoche): abierto hasta las 02:00.
        self.assertEqual(open_status(hours, "America/Mexico_City", at("2026-12-12T23:30")), {"is_open": True, "closes_at": "02:00"})
        self.assertEqual(open_status(hours, "America/Mexico_City", at("2026-12-13T01:00")), {"is_open": True, "closes_at": "02:00"})
        # Domingo 03:00: cerrado, abre el lunes (1 día después).
        self.assertEqual(open_status(hours, "America/Mexico_City", at("2026-12-13T03:00")), {"is_open": False, "opens_at": "09:00", "opens_in_days": 1, "opens_day": "mon"})
        self.assertIsNone(open_status(None, "America/Mexico_City"))
        self.assertEqual(open_status(clean_hours({}), "UTC"), {"is_open": False, "opens_at": None, "opens_in_days": None, "opens_day": None})


class HoursApiTestCase(OrderingTestCase):
    def test_guarda_el_horario_y_lo_muestra_en_el_menu(self):
        response = self.client.patch(self.business_url(), json={"opening_hours": WEEK}, headers=self.auth())
        self.assertEqual(response.status_code, 200, response.json)
        business = response.json["business"]
        self.assertEqual(business["opening_hours"]["sat"], [{"open": "19:00", "close": "02:00"}])
        self.assertIn("is_open", business["open_status"])
        menu = self.client.get("/api/public/menus/cafe-luna-carta").json["menu"]
        self.assertEqual(menu["business"]["opening_hours"]["mon"], [{"open": "09:00", "close": "17:00"}])
        self.assertIn("is_open", menu["business"]["open_status"])

    def test_rechaza_un_horario_invalido_y_se_puede_quitar(self):
        bad = self.client.patch(self.business_url(), json={"opening_hours": {"mon": [{"open": "9", "close": "17:00"}]}}, headers=self.auth())
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(bad.json["code"], "invalid_hours")
        self.client.patch(self.business_url(), json={"opening_hours": WEEK}, headers=self.auth())
        cleared = self.client.patch(self.business_url(), json={"opening_hours": None}, headers=self.auth())
        self.assertIsNone(cleared.json["business"]["opening_hours"])
        self.assertIsNone(cleared.json["business"]["open_status"])
        menu = self.client.get("/api/public/menus/cafe-luna-carta").json["menu"]
        self.assertIsNone(menu["business"]["open_status"])

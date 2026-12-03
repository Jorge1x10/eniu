"""El programa de escritorio (Tauri) llama a la API desde sus orígenes fijos."""
import unittest

from app import create_app
from app.database.db import db


class DesktopCorsTestCase(unittest.TestCase):
    def setUp(self):
        self.app = create_app({
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "JWT_SECRET_KEY": "test-secret-key-with-at-least-32-bytes",
            "RATELIMIT_ENABLED": False,
            "CORS_ORIGINS": ["https://panel.eniu.test"],
        })
        with self.app.app_context():
            db.create_all()
        self.client = self.app.test_client()

    def preflight(self, origin):
        return self.client.options("/api/health", headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        })

    def test_permite_el_programa_en_windows_y_en_mac_o_linux(self):
        for origin in ("http://tauri.localhost", "tauri://localhost"):
            with self.subTest(origin=origin):
                self.assertEqual(self.preflight(origin).headers.get("Access-Control-Allow-Origin"), origin)

    def test_sigue_permitiendo_el_panel_y_nada_mas(self):
        self.assertEqual(self.preflight("https://panel.eniu.test").headers.get("Access-Control-Allow-Origin"), "https://panel.eniu.test")
        self.assertIsNone(self.preflight("https://otro.example.com").headers.get("Access-Control-Allow-Origin"))
        self.assertIsNone(self.preflight("http://tauri.localhost.example.com").headers.get("Access-Control-Allow-Origin"))

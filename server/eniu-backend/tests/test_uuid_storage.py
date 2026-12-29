import unittest
import uuid

from app import create_app
from app.database.db import db
from app.modules.business.model import Business
from app.modules.users.model import User

# Un uuid4 válido cuyo hex son sólo dígitos. Con el UUID de postgresql, SQLite
# creaba la columna con afinidad NUMERIC, lo guardaba como REAL y al leerlo
# fallaba con "'float' object has no attribute 'replace'".
ALL_DIGIT_ID = uuid.UUID("12345678-1234-4123-9123-123456789012")
ALL_DIGIT_OWNER_ID = uuid.UUID("87654321-4321-4321-8321-210987654321")


class UuidStorageTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = create_app({
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "SQLALCHEMY_TRACK_MODIFICATIONS": False,
            "JWT_SECRET_KEY": "uuid-storage-tests-secret-at-least-32-bytes",
        })

    def setUp(self):
        with self.app.app_context():
            db.session.execute(db.text("PRAGMA foreign_keys=ON"))
            db.drop_all()
            db.create_all()

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def test_all_digit_uuid_round_trips(self):
        self.assertTrue(ALL_DIGIT_ID.hex.isdigit())
        self.assertTrue(ALL_DIGIT_OWNER_ID.hex.isdigit())

        with self.app.app_context():
            owner = User(id=ALL_DIGIT_OWNER_ID, email="digits@example.com")
            db.session.add(owner)
            db.session.flush()
            db.session.add(Business(
                id=ALL_DIGIT_ID,
                name="Dígitos",
                owner_id=ALL_DIGIT_OWNER_ID,
            ))
            db.session.commit()
            db.session.expunge_all()

            # Se guarda como texto, no como número.
            stored = db.session.execute(db.text(
                "SELECT typeof(id), typeof(owner_id) FROM business"
            )).one()
            self.assertEqual(tuple(stored), ("text", "text"))

            business = db.session.get(Business, ALL_DIGIT_ID)
            self.assertIsNotNone(business)
            self.assertEqual(business.id, ALL_DIGIT_ID)
            self.assertIsInstance(business.id, uuid.UUID)
            self.assertEqual(business.owner_id, ALL_DIGIT_OWNER_ID)

            user = User.query.filter_by(email="digits@example.com").one()
            self.assertEqual(user.id, ALL_DIGIT_OWNER_ID)
            self.assertEqual(
                Business.query.filter_by(owner_id=user.id).one().id,
                ALL_DIGIT_ID,
            )


if __name__ == "__main__":
    unittest.main()

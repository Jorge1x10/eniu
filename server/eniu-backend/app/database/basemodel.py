from app import db
from datetime import datetime,timezone
import uuid
from sqlalchemy import Uuid, func

# Tipo genérico: en Postgres sigue siendo un UUID nativo; en SQLite (pruebas)
# se guarda como CHAR(32). El de postgresql daba al SQLite una columna "UUID"
# con afinidad NUMERIC, y un uuid4 cuyo hex fuera todo dígitos se guardaba como
# REAL y no se podía volver a leer. Los modelos lo importan de aquí como UUID.
UUID = Uuid

def utc_now():
    return datetime.now(timezone.utc)

class BaseModel(db.Model):
    __abstract__ = True

    id = db.Column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    created_at = db.Column(
    db.DateTime(timezone=True),
    nullable=False,
    default=utc_now,
    server_default=func.now()
    )

    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
        onupdate=utc_now
    )
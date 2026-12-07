"""Teléfonos que reciben avisos de pedidos nuevos (notificaciones push).

Cada teléfono con la app instalada y los avisos activados manda su token de
Expo (`ExponentPushToken[...]`). El token pertenece a la cuenta con la que se
inició sesión: la cuenta es abierta, así que todos los teléfonos del equipo
que entran con ella reciben los avisos de todos sus negocios.

Un mismo teléfono que cambia de cuenta conserva su token; al registrarlo de
nuevo pasa a la cuenta nueva, y la anterior deja de mandarle avisos.
"""

from app import db
from app.database.basemodel import BaseModel, UUID

PLATFORMS = ("ios", "android")

# Qué avisos quiere cada teléfono: el de la caja quiere los pedidos nuevos;
# el del mesero, los listos para llevar a la mesa. Todos empiezan encendidos.
PREFERENCES = {
    "orders": "notify_orders",       # pedido nuevo
    "ready": "notify_ready",         # pedido listo para entregar
    "milestones": "notify_milestones",  # el menú llegó a una meta de vistas
}


class PushDevice(BaseModel):
    __tablename__ = "push_devices"

    user_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = db.Column(db.String(255), nullable=False, unique=True)
    platform = db.Column(db.String(10), nullable=False)
    last_seen_at = db.Column(db.DateTime(timezone=True), nullable=False)
    notify_orders = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())
    notify_ready = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())
    notify_milestones = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())

    def preferences(self):
        return {key: bool(getattr(self, column)) for key, column in PREFERENCES.items()}

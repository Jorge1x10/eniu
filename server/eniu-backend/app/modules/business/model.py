from app import db
from app.database.basemodel import BaseModel, UUID
from app.modules.business.hours import open_status


class Business(BaseModel):

    __tablename__ = "business"
    name  = db.Column(db.String(64), nullable=False, unique=False)
    owner_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id"), nullable=False)
    owner = db.relationship("User", back_populates="business")
    address = db.Column(db.Text, nullable=True)
    description = db.Column(db.Text, nullable=True)
    phone = db.Column(db.String(20), nullable=True)
    whatsapp = db.Column(db.String(20), nullable=True)
    timezone = db.Column(db.String(64), nullable=False, default="America/Mexico_City", server_default="America/Mexico_City")
    website = db.Column(db.Text, nullable = True)
    photo_filename = db.Column(db.String(255), nullable=True)
    is_active = db.Column(db.Boolean, nullable = False, default=True)
    currency = db.Column(db.String, nullable=False, default="MXN")
    # Pedidos desde la mesa. Apagado por defecto: un negocio que sólo publica
    # su menú no ve nada nuevo hasta que lo enciende. También es el botón de
    # "pausar pedidos" cuando la cocina se satura.
    ordering_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    # El negocio eligió usar Eniu sólo como menú aunque su plan incluya
    # pedidos: el menú no ofrece pedir y los clientes no muestran Pedidos,
    # Mesas ni Caja. No es una pausa (eso es `ordering_enabled`): es cómo
    # trabaja el negocio. Sin un plan con pedidos, todo negocio es sólo menú.
    menu_only = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    # Pedidos para llevar desde el enlace del menú, sin QR de mesa. Se suman a
    # `ordering_enabled`: pausar pedidos pausa también los para llevar.
    takeaway_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    # A domicilio: mismo costo de envío para todas las colonias que atiende.
    delivery_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    delivery_fee = db.Column(db.Numeric(10, 2), nullable=False, default=0, server_default="0")
    # Pedido mínimo, sin el envío. Nulo: sin mínimo.
    delivery_min_order = db.Column(db.Numeric(10, 2), nullable=True)
    delivery_zones = db.Column(db.JSON, nullable=False, default=list, server_default="[]")
    # Horario por día (ver `hours.py`); `None` = el menú no muestra horario.
    opening_hours = db.Column(db.JSON, nullable=True)
    # Sube con cada cambio en las cuentas o pedidos del negocio. El panel lo
    # manda al consultar los pedidos en vivo y, si no cambió, la respuesta no
    # carga nada más: es lo que hace barata la consulta cada pocos segundos.
    orders_version = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    catalogues = db.relationship(
        "Catalogue",
        back_populates="business",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    @property
    def orders_available(self):
        from app.modules.billing.plans import allows_orders, effective_plan_key

        return bool(not self.menu_only and self.owner and allows_orders(effective_plan_key(self.owner)))

    def to_dict(self):
        return {
            "id": str(self.id),
            "name": self.name,
            "owner_id": str(self.owner_id),
            "address": self.address,
            "description": self.description,
            "phone": self.phone,
            "whatsapp": self.whatsapp,
            "timezone": self.timezone,
            "website": self.website,
            "photo_url": (
                f"/api/businesses/{self.id}/photo"
                if self.photo_filename
                else None
            ),
            "is_active": self.is_active,
            "currency": self.currency,
            "ordering_enabled": self.ordering_enabled,
            "menu_only": self.menu_only,
            # Lo que los clientes miran para mostrar o esconder los pedidos:
            # que el plan los incluya y que el negocio no haya elegido sólo menú.
            "orders_available": self.orders_available,
            "takeaway_enabled": self.takeaway_enabled,
            "opening_hours": self.opening_hours,
            "open_status": open_status(self.opening_hours, self.timezone),
            "created_at": (
                self.created_at.isoformat()
                if self.created_at
                else None
            ),
            "updated_at": (
                self.updated_at.isoformat()
                if self.updated_at
                else None
            ),
        }

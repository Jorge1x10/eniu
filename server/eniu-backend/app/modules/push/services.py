"""Avisos de pedidos nuevos al teléfono, con el servicio push de Expo.

La app registra el token de Expo del teléfono (`register_device`) y lo borra
al apagar los avisos o cerrar sesión (`unregister_device`). Cuando entra un
pedido —en la mesa, para llevar o a domicilio— se manda un aviso a todos los
teléfonos de la cuenta dueña del negocio (`notify_new_order`).

El envío nunca frena ni tumba el pedido: corre en un hilo aparte después de
guardar, con un tiempo límite corto, y cualquier fallo sólo se registra. Los
tokens que Expo reporta como `DeviceNotRegistered` (la app se desinstaló o
se quitaron los permisos) se borran para no volver a intentarlo.

Documentación del servicio: https://docs.expo.dev/push-notifications/sending-notifications/
"""

import re
import threading
from uuid import UUID

import requests
from flask import current_app
from sqlalchemy.exc import SQLAlchemyError

from app.database.basemodel import utc_now
from app.database.db import db
from app.shared.i18n import _

from .model import PLATFORMS, PushDevice

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
# Expo acepta hasta 100 mensajes por petición.
EXPO_BATCH = 100
SEND_TIMEOUT_SECONDS = 5
# Un equipo grande no pasa de unos cuantos teléfonos; el tope evita que una
# cuenta acumule tokens viejos sin fin.
MAX_DEVICES_PER_USER = 20
# Lo que se lee en la pantalla bloqueada: lo demás se ve al abrir Pedidos.
MAX_BODY_CHARS = 150

TOKEN_RE = re.compile(r"^Expo(nent)?PushToken\[[A-Za-z0-9_\-]{10,200}\]$")

# Android agrupa los avisos por canal; la app crea éste con prioridad alta.
ANDROID_CHANNEL = "orders"


def _uuid(value):
    try:
        return UUID(str(value))
    except (TypeError, ValueError):
        return None


def _invalid(message):
    return {"message": message, "code": "invalid_device"}, 400


def register_device(user_id, data):
    """Guarda (o renueva) el token de un teléfono para la cuenta actual."""
    if not isinstance(data, dict) or set(data) - {"token", "platform"}:
        return _invalid(_("Se enviaron campos no permitidos"))
    token = data.get("token")
    platform = data.get("platform")
    if not isinstance(token, str) or not TOKEN_RE.match(token.strip()):
        return _invalid(_("El token de notificaciones no es válido"))
    if platform not in PLATFORMS:
        return _invalid(_("La plataforma debe ser ios o android"))
    owner = _uuid(user_id)
    if not owner:
        return {"message": _("Usuario no encontrado")}, 404
    token = token.strip()
    try:
        now = utc_now()
        device = PushDevice.query.filter_by(token=token).first()
        if device:
            device.user_id = owner
            device.platform = platform
            device.last_seen_at = now
        else:
            device = PushDevice(user_id=owner, token=token, platform=platform, last_seen_at=now)
            db.session.add(device)
        db.session.flush()
        stale = (
            PushDevice.query.filter_by(user_id=owner)
            .order_by(PushDevice.last_seen_at.desc())
            .offset(MAX_DEVICES_PER_USER)
            .all()
        )
        for old in stale:
            db.session.delete(old)
        db.session.commit()
        return {"device": {"token": token, "platform": platform}}, 200
    except SQLAlchemyError as error:
        db.session.rollback()
        current_app.logger.exception(error)
        return {"message": _("No fue posible activar los avisos")}, 500


def unregister_device(user_id, data):
    """Deja de mandar avisos a ese teléfono (avisos apagados o sesión cerrada)."""
    token = data.get("token") if isinstance(data, dict) else None
    if not isinstance(token, str) or not token.strip():
        return _invalid(_("El token de notificaciones no es válido"))
    owner = _uuid(user_id)
    try:
        PushDevice.query.filter_by(token=token.strip(), user_id=owner).delete()
        db.session.commit()
        return {"message": _("Avisos desactivados en este teléfono")}, 200
    except SQLAlchemyError as error:
        db.session.rollback()
        current_app.logger.exception(error)
        return {"message": _("No fue posible desactivar los avisos")}, 500


# --- Aviso de pedido nuevo -------------------------------------------------------


def _order_title(account, language):
    if account.channel == "delivery":
        return _("Nuevo pedido a domicilio", language=language)
    if account.channel == "takeaway":
        return _("Nuevo pedido para llevar", language=language)
    table = account.table
    if table and table.name:
        return _("Nuevo pedido · Mesa {number} · {name}", language=language, number=table.number, name=table.name)
    return _("Nuevo pedido · Mesa {number}", language=language, number=table.number if table else "")


def _order_body(order):
    items = ", ".join(f"{item.quantity}× {item.name}" for item in order.items if not item.is_cancelled)
    body = f"{order.diner_name}: {items}"
    return body if len(body) <= MAX_BODY_CHARS else body[: MAX_BODY_CHARS - 1].rstrip() + "…"


def build_order_messages(order, business, owner, tokens):
    """Los mensajes para Expo, uno por teléfono, en el idioma de la cuenta."""
    language = owner.language or "es"
    title = _order_title(order.account, language)
    # Con más de un negocio en la cuenta, el aviso dice de cuál es.
    if len(owner.business or []) > 1:
        title = f"{business.name}: {title}"
    body = _order_body(order)
    data = {
        "type": "new_order",
        "business_id": str(business.id),
        "order_id": str(order.id),
        "channel": order.account.channel,
    }
    return [
        {
            "to": token,
            "title": title,
            "body": body,
            "data": data,
            "sound": "default",
            "priority": "high",
            "channelId": ANDROID_CHANNEL,
        }
        for token in tokens
    ]


def send_expo_messages(messages):
    """Manda los mensajes a Expo y devuelve sus tickets en el mismo orden.

    Se separa para que las pruebas lo reemplacen y nada salga a la red.
    """
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    access_token = current_app.config.get("EXPO_ACCESS_TOKEN")
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    tickets = []
    for start in range(0, len(messages), EXPO_BATCH):
        batch = messages[start:start + EXPO_BATCH]
        url = current_app.config.get("EXPO_PUSH_URL") or EXPO_PUSH_URL
        response = requests.post(url, json=batch, headers=headers, timeout=SEND_TIMEOUT_SECONDS)
        response.raise_for_status()
        data = (response.json() or {}).get("data") or []
        tickets.extend(data if isinstance(data, list) else [data])
    return tickets


def _send_and_prune(messages):
    try:
        tickets = send_expo_messages(messages)
    except Exception as error:  # noqa: BLE001 — un aviso perdido no debe hacer ruido mayor
        current_app.logger.warning("No se pudieron enviar avisos push: %s", error)
        return
    gone = [
        message["to"]
        for message, ticket in zip(messages, tickets)
        if isinstance(ticket, dict) and ticket.get("status") == "error"
        and (ticket.get("details") or {}).get("error") == "DeviceNotRegistered"
    ]
    if not gone:
        return
    try:
        PushDevice.query.filter(PushDevice.token.in_(gone)).delete(synchronize_session=False)
        db.session.commit()
    except SQLAlchemyError as error:
        db.session.rollback()
        current_app.logger.exception(error)


def notify_new_order(order):
    """Avisa a los teléfonos del dueño que entró `order`. Nunca lanza."""
    try:
        if not current_app.config.get("PUSH_NOTIFICATIONS_ENABLED", True):
            return
        from app.modules.business.model import Business

        business = db.session.get(Business, order.account.business_id)
        owner = business.owner if business else None
        if not owner:
            return
        tokens = [device.token for device in PushDevice.query.filter_by(user_id=owner.id).all()]
        if not tokens:
            return
        messages = build_order_messages(order, business, owner, tokens)
    except Exception as error:  # noqa: BLE001
        current_app.logger.exception(error)
        return

    app = current_app._get_current_object()

    def run():
        with app.app_context():
            _send_and_prune(messages)

    if app.config.get("PUSH_SEND_SYNC"):
        run()
    else:
        threading.Thread(target=run, name="push-new-order", daemon=True).start()

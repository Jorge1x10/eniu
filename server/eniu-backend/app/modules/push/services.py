"""Avisos al teléfono, con el servicio push de Expo.

La app registra el token de Expo del teléfono (`register_device`) y lo borra
al apagar los avisos o cerrar sesión (`unregister_device`). Se avisa a los
teléfonos de la cuenta dueña del negocio:

- cuando entra un pedido, en la mesa, para llevar o a domicilio (`notify_new_order`);
- cuando un pedido queda listo para entregar (`notify_order_ready`);
- cuando un menú llega a una meta de vistas: 1, 50, 100… (`check_views_milestone`).

Cada teléfono elige cuáles recibe (`update_preferences`): la caja quiere los
pedidos nuevos y el mesero los listos.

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

from .model import PLATFORMS, PREFERENCES, PushDevice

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


def _parse_preferences(value):
    """`{"orders": bool, "ready": bool, "milestones": bool}`, todas opcionales."""
    if value is None:
        return {}, None
    if not isinstance(value, dict) or set(value) - set(PREFERENCES) or not all(isinstance(item, bool) for item in value.values()):
        return None, _invalid(_("Las preferencias de avisos no son válidas"))
    return value, None


def _device_payload(device):
    return {"token": device.token, "platform": device.platform, "preferences": device.preferences()}


def register_device(user_id, data):
    """Guarda (o renueva) el token de un teléfono para la cuenta actual."""
    if not isinstance(data, dict) or set(data) - {"token", "platform", "preferences"}:
        return _invalid(_("Se enviaron campos no permitidos"))
    preferences, error = _parse_preferences(data.get("preferences"))
    if error:
        return error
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
        for key, enabled in preferences.items():
            setattr(device, PREFERENCES[key], enabled)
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
        return {"device": _device_payload(device)}, 200
    except SQLAlchemyError as error:
        db.session.rollback()
        current_app.logger.exception(error)
        return {"message": _("No fue posible activar los avisos")}, 500


def update_preferences(user_id, data):
    """Cambia qué avisos recibe un teléfono de la cuenta."""
    if not isinstance(data, dict) or set(data) - {"token", "preferences"}:
        return _invalid(_("Se enviaron campos no permitidos"))
    token = data.get("token")
    if not isinstance(token, str) or not token.strip():
        return _invalid(_("El token de notificaciones no es válido"))
    preferences, error = _parse_preferences(data.get("preferences"))
    if error:
        return error
    try:
        device = PushDevice.query.filter_by(token=token.strip(), user_id=_uuid(user_id)).first()
        if not device:
            return {"message": _("Este teléfono no tiene los avisos activados"), "code": "device_not_found"}, 404
        for key, enabled in preferences.items():
            setattr(device, PREFERENCES[key], enabled)
        db.session.commit()
        return {"device": _device_payload(device)}, 200
    except SQLAlchemyError as error:
        db.session.rollback()
        current_app.logger.exception(error)
        return {"message": _("No fue posible guardar tus avisos")}, 500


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


def _ready_title(account, order, language):
    if account.channel == "delivery":
        return _("Listo para enviar · {name}", language=language, name=order.diner_name)
    if account.channel == "takeaway":
        return _("Listo para entregar · {name}", language=language, name=order.diner_name)
    number = account.table.number if account.table else ""
    return _("Pedido listo · Mesa {number}", language=language, number=number)


def _with_business(title, business, owner):
    # Con más de un negocio en la cuenta, el aviso dice de cuál es.
    return f"{business.name}: {title}" if len(owner.business or []) > 1 else title


def _messages(tokens, title, body, data):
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


def build_order_messages(order, business, owner, tokens):
    """Los mensajes para Expo, uno por teléfono, en el idioma de la cuenta."""
    language = owner.language or "es"
    title = _with_business(_order_title(order.account, language), business, owner)
    data = {
        "type": "new_order",
        "business_id": str(business.id),
        "order_id": str(order.id),
        "channel": order.account.channel,
    }
    return _messages(tokens, title, _order_body(order), data)


def build_ready_messages(order, business, owner, tokens):
    language = owner.language or "es"
    title = _with_business(_ready_title(order.account, order, language), business, owner)
    data = {
        "type": "order_ready",
        "business_id": str(business.id),
        "order_id": str(order.id),
        "channel": order.account.channel,
    }
    return _messages(tokens, title, _order_body(order), data)


def build_milestone_messages(catalogue, milestone, business, owner, tokens):
    language = owner.language or "es"
    if milestone == 1:
        title = _("¡Primera visita a tu menú!", language=language)
        body = _("Alguien acaba de abrir {menu}.", language=language, menu=catalogue.name)
    else:
        title = _("Tu menú llegó a {count} vistas", language=language, count=f"{milestone:,}")
        body = _("{menu} ya suma {count} vistas. Siguen llegando clientes.", language=language, menu=catalogue.name, count=f"{milestone:,}")
    data = {
        "type": "views_milestone",
        "business_id": str(business.id),
        "catalogue_id": str(catalogue.id),
        "milestone": milestone,
    }
    return _messages(tokens, _with_business(title, business, owner), body, data)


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


def _dispatch(business_id, preference, build):
    """Manda a los teléfonos del dueño que quieren `preference`. Nunca lanza.

    `build(business, owner, tokens)` arma los mensajes. El envío corre en un
    hilo aparte para no frenar la petición que lo dispara.
    """
    try:
        if not current_app.config.get("PUSH_NOTIFICATIONS_ENABLED", True):
            return
        from app.modules.business.model import Business

        business = db.session.get(Business, business_id)
        owner = business.owner if business else None
        if not owner:
            return
        column = getattr(PushDevice, PREFERENCES[preference])
        tokens = [device.token for device in PushDevice.query.filter(PushDevice.user_id == owner.id, column.is_(True)).all()]
        if not tokens:
            return
        messages = build(business, owner, tokens)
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
        threading.Thread(target=run, name=f"push-{preference}", daemon=True).start()


def notify_new_order(order):
    """Avisa a los teléfonos del dueño que entró `order`. Nunca lanza."""
    _dispatch(order.account.business_id, "orders", lambda business, owner, tokens: build_order_messages(order, business, owner, tokens))


def notify_order_ready(order):
    """Avisa que `order` quedó listo para entregar (o enviar). Nunca lanza."""
    _dispatch(order.account.business_id, "ready", lambda business, owner, tokens: build_ready_messages(order, business, owner, tokens))


# --- Metas de vistas del menú ----------------------------------------------------

# Las mismas de la app (`features/milestones/milestone-store.ts`).
VIEW_MILESTONES = (1, 50, 100, 500, 1000, 5000, 10000)


def reached_milestone(views, last):
    """La meta más alta ya alcanzada que todavía no se avisó, o None."""
    reached = [milestone for milestone in VIEW_MILESTONES if last < milestone <= views]
    return reached[-1] if reached else None


def check_views_milestone(catalogue):
    """Tras registrar vistas: si el menú cruzó una meta nueva, la guarda y avisa.

    Sólo se avisa la más alta cruzada (de 40 a 120 vistas se avisa 100, no 50
    y 100). Nunca lanza: un aviso no debe tumbar el registro de vistas.
    """
    try:
        from app.modules.analytics.model import AnalyticsEvent

        views = AnalyticsEvent.query.filter_by(catalogue_id=catalogue.id, event_type="menu_view").count()
        milestone = reached_milestone(views, catalogue.views_milestone or 0)
        if not milestone:
            return
        catalogue.views_milestone = milestone
        db.session.commit()
    except Exception as error:  # noqa: BLE001
        db.session.rollback()
        current_app.logger.exception(error)
        return
    _dispatch(catalogue.business_id, "milestones", lambda business, owner, tokens: build_milestone_messages(catalogue, milestone, business, owner, tokens))

"""Horario del negocio y si está abierto ahora.

El horario es opcional (`None`: el menú no dice nada de horario). Si existe,
es un diccionario con los siete días; cada día tiene hasta dos turnos:

    {"mon": [{"open": "09:00", "close": "17:00"}], "tue": [...], ..., "sun": []}

Un día sin turnos está cerrado. Un turno que cierra antes o a la misma hora
que abre cruza la medianoche ("19:00" a "02:00" del día siguiente); "00:00"
como cierre es la medianoche.

Es informativo: el menú público dice "Abierto · Cierra a las 23:00" o
"Cerrado · Abre mañana a las 09:00". No bloquea los pedidos: el negocio los
pausa a mano en Pedidos.
"""

import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
MAX_SHIFTS_PER_DAY = 2
TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


class HoursError(ValueError):
    pass


def _minutes(value):
    match = TIME_RE.match(value) if isinstance(value, str) else None
    if not match:
        raise HoursError("Las horas van en formato HH:MM, de 00:00 a 23:59")
    return int(match.group(1)) * 60 + int(match.group(2))


def clean_hours(value):
    """El horario validado y normalizado, o `None` si no se quiere horario."""
    if value is None:
        return None
    if not isinstance(value, dict) or set(value) - set(DAYS):
        raise HoursError("El horario debe tener los días de la semana")
    cleaned = {}
    for day in DAYS:
        shifts = value.get(day, [])
        if not isinstance(shifts, list) or len(shifts) > MAX_SHIFTS_PER_DAY:
            raise HoursError(f"Cada día puede tener hasta {MAX_SHIFTS_PER_DAY} turnos")
        day_shifts = []
        for shift in shifts:
            if not isinstance(shift, dict) or set(shift) != {"open", "close"}:
                raise HoursError("Cada turno lleva la hora en que abre y la hora en que cierra")
            opens, closes = _minutes(shift["open"]), _minutes(shift["close"])
            if opens == closes and closes != 0:
                raise HoursError("Un turno no puede abrir y cerrar a la misma hora")
            day_shifts.append({"open": shift["open"], "close": shift["close"]})
        day_shifts.sort(key=lambda shift: _minutes(shift["open"]))
        if len(day_shifts) == 2 and _end(day_shifts[0]) > _minutes(day_shifts[1]["open"]):
            raise HoursError("Los turnos de un día no pueden encimarse")
        cleaned[day] = day_shifts
    return cleaned


def _end(shift):
    """Minuto en que cierra, contado desde las 00:00 del día en que abre."""
    opens, closes = _minutes(shift["open"]), _minutes(shift["close"])
    return closes if closes > opens else closes + 24 * 60


def _zone(timezone_name):
    try:
        return ZoneInfo(timezone_name or "America/Mexico_City")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("America/Mexico_City")


def open_status(hours, timezone_name, now=None):
    """¿Está abierto ahora? `None` sin horario. Si no:

    `{"is_open": True, "closes_at": "23:00"}` o
    `{"is_open": False, "opens_at": "09:00", "opens_in_days": 0|1|…|6, "opens_day": "mon"}`
    (`opens_at` es `None` si el horario no tiene ningún turno).
    """
    if not hours:
        return None
    local = (now or datetime.now(timezone.utc)).astimezone(_zone(timezone_name))
    minute = local.hour * 60 + local.minute
    today = local.weekday()
    # Turnos de ayer que cruzan la medianoche y siguen abiertos hoy.
    yesterday = DAYS[(today - 1) % 7]
    for shift in hours.get(yesterday, []):
        if _end(shift) > 24 * 60 and minute < _end(shift) - 24 * 60:
            return {"is_open": True, "closes_at": shift["close"]}
    for shift in hours.get(DAYS[today], []):
        if _minutes(shift["open"]) <= minute < _end(shift):
            return {"is_open": True, "closes_at": shift["close"]}
    for offset in range(0, 8):
        day = DAYS[(today + offset) % 7]
        for shift in hours.get(day, []):
            if offset == 0 and _minutes(shift["open"]) <= minute:
                continue
            return {"is_open": False, "opens_at": shift["open"], "opens_in_days": offset, "opens_day": day}
    return {"is_open": False, "opens_at": None, "opens_in_days": None, "opens_day": None}

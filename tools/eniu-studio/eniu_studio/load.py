"""Prueba de carga: un restaurante con comensales que piden y personal que atiende.

Simula lo que hacen el panel, la app y el menú público, con las mismas rutas e
intervalos:

- **Personal.** Un dispositivo atiende: consulta Pedidos cada 5 s (como el
  panel y la app), acepta lo nuevo, lo pasa a preparando y a listo, y cobra la
  cuenta cuando la mesa termina. Los demás dispositivos sólo consultan, como
  una tableta en cocina o el celular del dueño.
- **Comensales.** Llegan al azar (Poisson). Abren el menú, mandan sus
  analíticas, piden en una mesa o para llevar y consultan su pedido cada 10 s
  hasta que está listo. Algunos piden una segunda ronda.
- **Visitantes.** Sólo miran el menú: lo que pesa un negocio "solo menú".

Cada llamada se mide (latencia y código) por ruta y por etapa. Las etapas
suben el ritmo para encontrar dónde empieza a degradarse el servidor.

Todo pasa por la API pública y la del dueño, sin tocar la base de datos.
"""

import json
import math
import random
import secrets
import string
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

import requests

LIVE_POLL_S = 5      # client/eniu useLiveOrders.LIVE_POLL_MS y la app
DINER_POLL_S = 10    # client/eniu useTableOrdering.DINER_POLL_MS


# --- medición -------------------------------------------------------------------------

def percentile(values, pct):
    """Percentil por rango más cercano; None sin datos."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, math.ceil(pct / 100 * len(ordered)))
    return ordered[rank - 1]


class Recorder:
    """Guarda cada llamada: (segundo desde el inicio, etapa, ruta, código, ms)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.calls = []
        self.flow = []      # (etapa, evento, segundos)
        self.counters = {}
        self.started = time.monotonic()
        self.stage = 0

    def call(self, name, status, ms):
        with self.lock:
            self.calls.append((time.monotonic() - self.started, self.stage, name, status, ms))

    def timing(self, event, seconds):
        with self.lock:
            self.flow.append((self.stage, event, seconds))

    def count(self, key, amount=1):
        with self.lock:
            self.counters[key] = self.counters.get(key, 0) + amount

    def summary(self, stage=None, seconds=None):
        calls = [c for c in self.calls if stage is None or c[1] == stage]
        routes = {}
        for _, _, name, status, ms in calls:
            entry = routes.setdefault(name, {"ms": [], "statuses": {}})
            entry["ms"].append(ms)
            entry["statuses"][str(status)] = entry["statuses"].get(str(status), 0) + 1
        out = {}
        for name, entry in sorted(routes.items()):
            total = len(entry["ms"])
            errors = sum(n for code, n in entry["statuses"].items() if code == "0" or code.startswith("5"))
            limited = entry["statuses"].get("429", 0)
            out[name] = {
                "calls": total,
                "per_second": round(total / seconds, 2) if seconds else None,
                "errors": errors,
                "rate_limited": limited,
                "p50_ms": round(percentile(entry["ms"], 50), 1),
                "p95_ms": round(percentile(entry["ms"], 95), 1),
                "p99_ms": round(percentile(entry["ms"], 99), 1),
                "max_ms": round(max(entry["ms"]), 1),
                "statuses": entry["statuses"],
            }
        all_ms = [c[4] for c in calls]
        flow = {}
        for st, event, value in self.flow:
            if stage is None or st == stage:
                flow.setdefault(event, []).append(value)
        return {
            "calls": len(calls),
            "per_second": round(len(calls) / seconds, 2) if seconds else None,
            "errors": sum(r["errors"] for r in out.values()),
            "rate_limited": sum(r["rate_limited"] for r in out.values()),
            "p50_ms": round(percentile(all_ms, 50), 1) if all_ms else None,
            "p95_ms": round(percentile(all_ms, 95), 1) if all_ms else None,
            "p99_ms": round(percentile(all_ms, 99), 1) if all_ms else None,
            "routes": out,
            "flow": {event: {"n": len(v), "p50_s": round(percentile(v, 50), 1), "p95_s": round(percentile(v, 95), 1)} for event, v in flow.items()},
        }


class Client:
    """Un teléfono o navegador: su propia sesión HTTP y, si es comensal, su token."""

    def __init__(self, base_url, recorder, token=None, diner=None, timeout=30):
        self.base_url = base_url.rstrip("/")
        self.recorder = recorder
        self.http = requests.Session()
        self.timeout = timeout
        self.headers = {"Accept-Language": "es"}
        if token:
            self.headers["Authorization"] = f"Bearer {token}"
        if diner:
            self.headers["X-Eniu-Diner"] = diner

    def call(self, name, method, path, **kwargs):
        started = time.perf_counter()
        try:
            response = self.http.request(method, f"{self.base_url}{path}", headers=self.headers, timeout=self.timeout, **kwargs)
            status = response.status_code
        except requests.RequestException:
            response, status = None, 0
        self.recorder.call(name, status, (time.perf_counter() - started) * 1000)
        return response


def _random_id(length=24):
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


# --- escenario -------------------------------------------------------------------------

@dataclass
class Stage:
    seconds: int
    diners_per_min: float
    browsers_per_min: float

    @classmethod
    def parse(cls, text):
        """"120:10:30" → 120 s, 10 comensales/min, 30 visitantes/min."""
        stages = []
        for chunk in text.split(","):
            parts = [p.strip() for p in chunk.split(":")]
            if len(parts) != 3:
                raise ValueError(f"Etapa no válida: {chunk!r}. Usa segundos:comensales_min:visitantes_min")
            stages.append(cls(int(parts[0]), float(parts[1]), float(parts[2])))
        return stages


@dataclass
class Scenario:
    base_url: str
    token: str
    business_id: str
    slug: str
    tables: list
    products: list           # claves de producto del menú público
    categories: list
    stages: list
    pollers: int = 2
    takeaway_share: float = 0.25
    second_round: float = 0.3
    meal_seconds: int = 90
    max_workers: int = 300
    seed: int | None = None
    stop: threading.Event = field(default_factory=threading.Event)


def _analytics_batch(scenario, rng, ordering):
    visitor, session = _random_id(), _random_id()
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    source = "qr" if ordering else rng.choice(["qr", "qr", "copied_link", "social", "direct"])

    def event(kind, target_type=None, key=None):
        return {"type": kind, "visitor_id": visitor, "session_id": session, "occurred_at": now,
                "source": source, "device_type": "mobile", "target_type": target_type, "target_key": key}

    events = [event("menu_view")]
    if scenario.categories:
        events.append(event("category_select", "category", rng.choice(scenario.categories)))
    for key in rng.sample(scenario.products, k=min(3, len(scenario.products))):
        events.append(event("product_view", "product", key))
    return {"events": events}


def _items(scenario, rng):
    return [{"product_key": key, "quantity": rng.randint(1, 2)}
            for key in rng.sample(scenario.products, k=rng.randint(1, min(3, len(scenario.products))))]


def browser_visit(scenario, recorder, rng):
    client = Client(scenario.base_url, recorder)
    client.call("menú público", "GET", f"/public/menus/{scenario.slug}")
    client.call("analíticas (eventos)", "POST", f"/public/menus/{scenario.slug}/analytics/events", json=_analytics_batch(scenario, rng, False))
    recorder.count("visitantes")


def diner_visit(scenario, recorder, rng):
    diner = _random_id(32)
    client = Client(scenario.base_url, recorder, diner=diner)
    client.call("menú público", "GET", f"/public/menus/{scenario.slug}")
    client.call("analíticas (eventos)", "POST", f"/public/menus/{scenario.slug}/analytics/events", json=_analytics_batch(scenario, rng, True))
    takeaway = rng.random() < scenario.takeaway_share or not scenario.tables
    rounds = 2 if rng.random() < scenario.second_round else 1
    for round_number in range(rounds):
        if scenario.stop.is_set():
            return
        body = {"diner_name": rng.choice(["Ana", "Luis", "Rosa", "Pedro", "Sofía", "Diego"]),
                "idempotency_key": _random_id(20), "items": _items(scenario, rng)}
        if takeaway:
            body["phone"] = f"55{rng.randint(10000000, 99999999)}"
            order_path = f"/public/takeaway/{scenario.slug}/orders"
            status_path, route = order_path, "comensal: llevar"
        else:
            table = rng.choice(scenario.tables)
            if round_number == 0:
                client.call("comensal: mesa (abrir)", "GET", f"/public/tables/{table}")
            order_path = f"/public/tables/{table}/orders"
            status_path, route = order_path, "comensal: mesa"
        sent = time.monotonic()
        response = client.call(f"{route} (pedir)", "POST", order_path, json=body)
        if response is None or response.status_code != 201:
            recorder.count("pedidos rechazados")
            return
        recorder.count("pedidos enviados")
        order_id = (response.json().get("order") or {}).get("id")
        # Consulta como el menú público, hasta que su pedido está listo.
        while not scenario.stop.is_set():
            scenario.stop.wait(DINER_POLL_S)
            if scenario.stop.is_set():
                break
            check = client.call(f"{route} (consultar)", "GET", status_path)
            if check is None or check.status_code != 200:
                continue
            mine = [o for o in check.json().get("orders") or [] if o.get("id") == order_id]
            if mine and mine[0].get("status") in ("ready", "on_the_way"):
                recorder.timing("pedido → listo (s)", time.monotonic() - sent)
                break
        if round_number + 1 < rounds:
            scenario.stop.wait(rng.uniform(10, 30))
    recorder.count("comensales")


NEXT_STATUS = {"pending": "received", "received": "preparing", "preparing": "ready"}


def staff_worker(scenario, recorder, acting):
    """Consulta Pedidos cada 5 s; el que atiende además mueve pedidos y cobra."""
    client = Client(scenario.base_url, recorder, token=scenario.token)
    base = f"/businesses/{scenario.business_id}"
    version = None
    seen = {}            # id de pedido → cuándo lo vio por primera vez
    first_order = {}     # id de cuenta → cuándo llegó su primer pedido
    accounts = []
    while not scenario.stop.is_set():
        tick = time.monotonic()
        response = client.call("personal: pedidos en vivo", "GET", f"{base}/orders/live", params={"version": version} if version is not None else None)
        if response is not None and response.status_code == 200:
            payload = response.json()
            version = payload.get("version", version)
            if payload.get("changed", True):
                accounts = payload.get("accounts") or []
        if acting:
            for account in accounts:
                first_order.setdefault(account["id"], tick)
                for order in account.get("orders") or []:
                    seen.setdefault(order["id"], tick)
                    nxt = NEXT_STATUS.get(order.get("status"))
                    if nxt:
                        changed = client.call("personal: cambiar estado", "PATCH", f"{base}/orders/{order['id']}", json={"status": nxt})
                        if changed is not None and changed.status_code == 200 and nxt == "received":
                            recorder.timing("visto → aceptado (s)", time.monotonic() - seen[order["id"]])
                ready = all(o.get("status") in ("ready", "cancelled", "on_the_way") for o in account.get("orders") or [])
                if ready and tick - first_order[account["id"]] >= scenario.meal_seconds:
                    total = account.get("total") or "0"
                    paid = client.call("personal: cobrar", "POST", f"/businesses/{scenario.business_id}/accounts/{account['id']}/checkout",
                                       json={"payments": [{"method": "card", "amount": total, "tip": "0"}]})
                    if paid is not None and paid.status_code == 200:
                        recorder.count("cuentas cobradas")
                        version = None   # fuerza la lista completa en la próxima vuelta
        elapsed = time.monotonic() - tick
        scenario.stop.wait(max(0.0, LIVE_POLL_S - elapsed))


def run(scenario, progress=print):
    rng = random.Random(scenario.seed)
    recorder = Recorder()
    staff = [threading.Thread(target=staff_worker, args=(scenario, recorder, i == 0), daemon=True) for i in range(1 + scenario.pollers)]
    for thread in staff:
        thread.start()
    stages_out = []
    with ThreadPoolExecutor(max_workers=scenario.max_workers) as pool:
        for index, stage in enumerate(scenario.stages):
            recorder.stage = index
            progress(f"Etapa {index + 1}/{len(scenario.stages)}: {stage.seconds} s, {stage.diners_per_min:g} comensales/min, {stage.browsers_per_min:g} visitantes/min")
            start = time.monotonic()
            next_diner = start + (rng.expovariate(stage.diners_per_min / 60) if stage.diners_per_min else math.inf)
            next_browser = start + (rng.expovariate(stage.browsers_per_min / 60) if stage.browsers_per_min else math.inf)
            while (now := time.monotonic()) - start < stage.seconds:
                if now >= next_diner:
                    pool.submit(diner_visit, scenario, recorder, random.Random(rng.random()))
                    next_diner += rng.expovariate(stage.diners_per_min / 60)
                if now >= next_browser:
                    pool.submit(browser_visit, scenario, recorder, random.Random(rng.random()))
                    next_browser += rng.expovariate(stage.browsers_per_min / 60)
                time.sleep(max(0.0, min(next_diner, next_browser, start + stage.seconds) - time.monotonic()))
            summary = recorder.summary(index, stage.seconds)
            stages_out.append({"stage": stage.__dict__, **summary})
            progress(f"  {summary['per_second']} pet/s · p50 {summary['p50_ms']} ms · p95 {summary['p95_ms']} ms · errores {summary['errors']} · 429 {summary['rate_limited']}")
        scenario.stop.set()
        pool.shutdown(wait=True, cancel_futures=True)
    for thread in staff:
        thread.join(timeout=LIVE_POLL_S * 2)
    total_seconds = sum(s.seconds for s in scenario.stages)
    return {
        "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - (time.monotonic() - recorder.started))),
        "base_url": scenario.base_url,
        "settings": {"pollers": scenario.pollers, "takeaway_share": scenario.takeaway_share,
                     "second_round": scenario.second_round, "meal_seconds": scenario.meal_seconds,
                     "tables": len(scenario.tables), "products": len(scenario.products)},
        "counters": recorder.counters,
        "stages": stages_out,
        "total": recorder.summary(None, total_seconds),
    }


# --- costo ---------------------------------------------------------------------------------

@dataclass
class Usage:
    """Un día típico de un restaurante con Pro. Ajustable desde la línea de comandos."""
    hours_open: float = 12
    devices: int = 2              # panel o app abiertos en Pedidos mientras abre
    orders_per_day: int = 60
    menu_views_per_day: int = 150  # incluye a quien pide
    minutes_to_ready: float = 15   # el comensal consulta cada 10 s mientras espera

    def requests_per_day(self):
        live = self.devices * self.hours_open * 3600 / LIVE_POLL_S
        # Por pedido: abrir mesa, pedir, consultar hasta que esté listo, más
        # los cambios de estado del personal y el cobro.
        per_order = 2 + (self.minutes_to_ready * 60 / DINER_POLL_S) + 3 + 0.5
        orders = self.orders_per_day * per_order
        views = self.menu_views_per_day * 2   # menú + analíticas
        return {"pedidos en vivo": round(live), "pedidos": round(orders), "menú": round(views),
                "total": round(live + orders + views)}


def cost_per_business(usage, capacity_rps, monthly_infra_usd, headroom=0.5):
    """Cuánto cuesta un negocio Pro al mes en servidor.

    `capacity_rps` es lo que el servidor aguanta con p95 aceptable (de la
    prueba). Se planea usarlo al `headroom` (50 %) porque el tráfico se
    concentra en comida y cena, no se reparte en 24 h.
    """
    per_day = usage.requests_per_day()
    open_seconds = usage.hours_open * 3600
    avg_rps_open = per_day["total"] / open_seconds
    # La carga real va en picos: comida y cena juntan cerca del doble del
    # promedio de las horas abiertas.
    peak_rps = avg_rps_open * 2
    businesses_per_server = max(1, math.floor(capacity_rps * headroom / peak_rps))
    return {
        "requests_per_day": per_day,
        "peak_rps_per_business": round(peak_rps, 3),
        "businesses_per_server": businesses_per_server,
        "usd_per_business_month": round(monthly_infra_usd / businesses_per_server, 3),
    }


def price_for(cost_usd, fixed_overhead_usd=0.0, store_fee=0.15, card_fee=0.036, card_fixed_usd=0.18, target_margin=0.8):
    """Precio mensual (USD) para que, tras comisiones, el margen sea `target_margin`.

    precio · (1 − comisión) − fijo de tarjeta − costo − gastos ≥ margen · precio
    """
    fee = max(store_fee, card_fee)
    fixed = card_fixed_usd if card_fee >= store_fee else 0.0
    denominator = 1 - fee - target_margin
    if denominator <= 0:
        raise ValueError("El margen pedido no cabe tras las comisiones")
    return round((cost_usd + fixed_overhead_usd + fixed) / denominator, 2)


def save(report, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

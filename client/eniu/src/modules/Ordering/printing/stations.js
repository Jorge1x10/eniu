/**
 * Comanda por estación. Cada línea del pedido trae la estación de su
 * categoría (`item.station`, copiada al pedir); vacía es la cocina.
 *
 * Cada equipo elige qué estaciones imprime (`printSettings.stations`: `null`
 * = todas) y, si imprime todas, si las separa en una comanda por estación
 * (`printSettings.split`). Así la barra imprime sólo bebidas y la cocina sólo
 * platillos, o un solo equipo saca una comanda para cada lado.
 */

/** La cocina: lo que no tiene estación. */
export const KITCHEN = "";

export function stationKey(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

/** Las comandas que imprime este equipo para `order`: `[{ station, items }]`. */
export function ticketsForDevice(order, { stations = null, split = false } = {}) {
  const groups = new Map();
  for (const item of order.items || []) {
    if (item.is_cancelled) continue;
    const key = stationKey(item.station);
    if (!groups.has(key)) groups.set(key, { station: key === KITCHEN ? null : item.station.trim(), items: [] });
    groups.get(key).items.push(item);
  }
  const wanted = Array.isArray(stations) ? new Set(stations.map(stationKey)) : null;
  const mine = [...groups.entries()].filter(([key]) => !wanted || wanted.has(key)).map(([, group]) => group);
  if (!mine.length) return [];
  // Todas las estaciones en una sola comanda, como antes.
  if (!wanted && !split) return [{ station: null, items: (order.items || []).filter((item) => !item.is_cancelled), all: true }];
  return mine;
}

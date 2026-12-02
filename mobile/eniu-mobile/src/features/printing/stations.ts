import type { Order, OrderItem } from '@/types/models';

/**
 * Comanda por estación, igual que en el panel web
 * (`client/eniu/src/modules/Ordering/printing/stations.js`). Cada línea trae
 * la estación de su categoría (`item.station`); vacía es la cocina.
 *
 * `stations`: las que imprime este teléfono (`null` = todas; `''` es la
 * cocina). `split`: con todas, una comanda por estación.
 */
export const KITCHEN = '';

export function stationKey(value: string | null | undefined) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export type DeviceTicket = { station: string | null; items: OrderItem[]; all?: boolean };

export function ticketsForDevice(order: Order, { stations = null, split = false }: { stations?: string[] | null; split?: boolean } = {}): DeviceTicket[] {
  const live = order.items.filter((item) => !item.is_cancelled);
  const groups = new Map<string, DeviceTicket>();
  for (const item of live) {
    const key = stationKey(item.station);
    if (!groups.has(key)) groups.set(key, { station: key === KITCHEN ? null : item.station!.trim(), items: [] });
    groups.get(key)!.items.push(item);
  }
  const wanted = Array.isArray(stations) ? new Set(stations.map(stationKey)) : null;
  const mine = [...groups.entries()].filter(([key]) => !wanted || wanted.has(key)).map(([, group]) => group);
  if (!mine.length) return [];
  // Todas las estaciones en una sola comanda, en el orden del pedido.
  if (!wanted && !split) return [{ station: null, items: live, all: true }];
  return mine;
}

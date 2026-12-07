import type { TFunction } from 'i18next';

import type { Order, TableAccount } from '@/types/models';

/** Etapa de un pedido en Pedidos: por aceptar, en cocina o listo. */
export type Lane = 'pending' | 'kitchen' | 'ready';

export const LANE_OF: Record<Order['status'], Lane | null> = {
  pending: 'pending', received: 'kitchen', preparing: 'kitchen', ready: 'ready', on_the_way: 'ready', cancelled: null,
};

/** "ahora", "hace 2 min", "hace 1 h 10 min". */
export function elapsed(iso: string | null | undefined, t: TFunction, now = Date.now()) {
  if (!iso) return '';
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return t("ahora");
  if (minutes < 60) return t("hace {{count}} min", { count: minutes });
  const hours = Math.floor(minutes / 60);
  // Un pedido olvidado de días se cuenta en días, no en "144 h".
  if (hours >= 24) return Math.floor(hours / 24) === 1 ? t("hace 1 día") : t("hace {{days}} días", { days: Math.floor(hours / 24) });
  const rest = minutes % 60;
  return rest ? t("hace {{hours}} h {{minutes}} min", { hours, minutes: rest }) : t("hace {{hours}} h", { hours });
}

/** "Taco de pastor ×2, Gringa, Horchata": lo que se pidió en una línea. */
export function itemsSummary(order: Order) {
  return order.items
    .filter((item) => !item.is_cancelled)
    .map((item) => (item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name))
    .join(', ');
}

/** Piezas sin contar las quitadas. */
export function liveUnits(order: Order) {
  return order.items.reduce((sum, item) => sum + (item.is_cancelled ? 0 : item.quantity), 0);
}

/**
 * Cómo está una mesa ahora, de lo más urgente a lo menos: un pedido por
 * aceptar, algo en cocina, todo listo. Una cuenta sin pedidos vivos (todo
 * rechazado) sigue abierta: hay que cerrarla.
 */
export type TableState = 'pending' | 'kitchen' | 'ready' | 'open' | 'free';

export function tableState(account: TableAccount | undefined): TableState {
  if (!account) return 'free';
  const lanes = new Set(account.orders.map((order) => LANE_OF[order.status]));
  if (lanes.has('pending')) return 'pending';
  if (lanes.has('kitchen')) return 'kitchen';
  if (lanes.has('ready')) return 'ready';
  return 'open';
}

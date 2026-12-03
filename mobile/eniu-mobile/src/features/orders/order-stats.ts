import { api } from '@/lib/api';

/**
 * Estadísticas de lo vendido por pedidos (`GET /orders/stats`): pedidos,
 * unidades, ventas, ticket promedio, lo más pedido y la hora con más pedidos.
 * Las fechas son días del negocio, en su zona horaria, como en el panel web.
 */
export type OrderStats = {
  scope: 'full' | 'summary';
  period: { from: string; to: string; timezone: string };
  summary: {
    orders: number;
    units: number;
    revenue: string;
    average_order: string;
    orders_change: number | null;
    revenue_change: number | null;
    busiest_hour: number | null;
  };
  top_products: { name: string; units: number; revenue: string; orders: number; share: number }[];
  by_day: { date: string; orders: number; revenue: string }[];
};

/** "AAAA-MM-DD" de hoy (menos `daysAgo`) en la zona horaria del negocio. */
export function businessDate(timezone: string | null | undefined, daysAgo = 0) {
  const moment = new Date(Date.now() - daysAgo * 86_400_000);
  try {
    // `en-CA` escribe las fechas como AAAA-MM-DD.
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
  } catch {
    return moment.toISOString().slice(0, 10);
  }
}

export const orderStatsKeys = {
  range: (businessId?: string, days?: number, timezone?: string | null) => ['order-stats', businessId, days, timezone] as const,
};

/** Los últimos `days` días, hoy incluido. */
export function fetchOrderStats(businessId: string, days: number, timezone: string | null | undefined) {
  const from = businessDate(timezone, days - 1);
  const to = businessDate(timezone);
  return api.get<OrderStats>(`businesses/${businessId}/orders/stats?from=${from}&to=${to}`);
}

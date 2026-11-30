import { ApiError, api } from '@/lib/api';
import i18n from '@/i18n';

/**
 * Caja del turno (`server/eniu-backend/docs/CASH.md`): abrir con fondo,
 * cobrar cuentas, entradas y retiros de efectivo y el corte.
 */

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'other';

export const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'cash', label: 'Efectivo' },
  { key: 'card', label: 'Tarjeta' },
  { key: 'transfer', label: 'Transferencia' },
  { key: 'other', label: 'Otro' },
];

export type CashCheckout = {
  id: string;
  table_number: number | null;
  channel: 'table' | 'takeaway' | 'delivery';
  customer_name: string | null;
  paid_at: string;
  amount: string;
  tip: string;
  methods: PaymentMethod[];
};

export type CashMovement = { id: string; kind: 'in' | 'out'; amount: string; reason: string; created_at: string };

export type CashReport = {
  id: string;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at: string | null;
  opening_float: string;
  by_method: { method: PaymentMethod; amount: string; tips: string; payments: number }[];
  sales_total: string;
  tips_total: string;
  accounts_paid: number;
  average_ticket: string;
  accounts_cancelled: number;
  checkouts: CashCheckout[];
  accounts_unpaid: { id: string; channel: CashCheckout['channel']; table: { number: number; name: string | null } | null; customer_name: string | null; total: string }[];
  cash_in: string;
  cash_out: string;
  movements: CashMovement[];
  expected_cash: string;
  counted_cash: string | null;
  difference: string | null;
  notes: string | null;
};

export type CashBrief = {
  id: string;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at: string | null;
  sales_total: string;
  tips_total: string;
  difference: string | null;
};

export type CheckoutPayment = { method: PaymentMethod; amount: string; tip: string; tendered?: string };

export function cashApi(businessId: string) {
  const base = `businesses/${businessId}`;
  return {
    current: () => api.get<{ session: CashReport | null; last_closed: CashBrief | null }>(`${base}/cash`),
    open: (openingFloat: string) => api.post<{ session: CashReport }>(`${base}/cash/open`, { opening_float: openingFloat }),
    movement: (movement: { kind: 'in' | 'out'; amount: string; reason: string }) => api.post<{ session: CashReport }>(`${base}/cash/movements`, movement),
    close: (countedCash: string, notes: string | null) => api.post<{ session: CashReport }>(`${base}/cash/close`, { counted_cash: countedCash, notes }),
    sessions: () => api.get<{ sessions: CashBrief[] }>(`${base}/cash/sessions`),
    session: (sessionId: string) => api.get<{ session: CashReport }>(`${base}/cash/sessions/${sessionId}`),
    checkout: (accountId: string, payments: CheckoutPayment[]) => api.post<{ payments: { change: string | null }[] }>(`${base}/accounts/${accountId}/checkout`, { payments }),
  };
}

/** El `code` que manda el backend en un error (`cash_closed`, `plan_limit`…). */
export function errorCode(error: unknown) {
  if (!(error instanceof ApiError) || !error.data || typeof error.data !== 'object') return null;
  const code = (error.data as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

export function errorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.isOffline) return i18n.t("No hay conexión con el servidor.");
  return error instanceof Error && error.message ? error.message : fallback;
}

import { api } from '@/lib/api';
import type { DiningTable } from '@/types/models';

/** La misma clave que usa Inicio para "Mesas ahora": un cambio aquí lo actualiza allá. */
export const tableKeys = {
  all: (businessId?: string) => ['tables', businessId] as const,
};

/** Tope de mesas por alta en bloque: cada una es una petición (igual que el panel web). */
export const MAX_BULK_TABLES = 50;

export type TableFields = { number: number; name?: string | null; catalogue_id: string; is_active?: boolean };

export function tablesApi(businessId: string) {
  const base = `businesses/${businessId}/tables`;
  return {
    list: () => api.get<{ tables: DiningTable[] }>(base),
    create: (data: TableFields) => api.post<{ table: DiningTable }>(base, data),
    update: (tableId: string, data: Partial<TableFields>) => api.patch<{ table: DiningTable }>(`${base}/${tableId}`, data),
    remove: (tableId: string) => api.delete<{ message: string }>(`${base}/${tableId}`),
    regenerateQr: (tableId: string) => api.post<{ table: DiningTable }>(`${base}/${tableId}/regenerate-qr`),
  };
}

/** "Mesa 4" o "Mesa 4 · Terraza". */
export function tableTitle(table: Pick<DiningTable, 'number' | 'name'>, t: (key: string, options?: Record<string, unknown>) => string) {
  return table.name
    ? t("Mesa {{number}} · {{name}}", { number: table.number, name: table.name })
    : t("Mesa {{number}}", { number: table.number });
}

/** Un número de mesa válido (1 a 9999) o `null`. */
export function parseTableNumber(value: string) {
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 9999 ? parsed : null;
}

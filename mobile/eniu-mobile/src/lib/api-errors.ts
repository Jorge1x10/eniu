import { ApiError } from '@/lib/api';
import i18n from '@/i18n';

/** El `code` que manda el backend en un error (`cash_closed`, `duplicate_number`, `plan_limit`…). */
export function errorCode(error: unknown) {
  if (!(error instanceof ApiError) || !error.data || typeof error.data !== 'object') return null;
  const code = (error.data as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

/** El mensaje del backend, o `fallback` si no vino uno. */
export function errorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.isOffline) return i18n.t("No hay conexión con el servidor.");
  return error instanceof Error && error.message ? error.message : fallback;
}

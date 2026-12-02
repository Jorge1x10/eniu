import { useSyncExternalStore } from 'react';

import { localStore } from '@/lib/local-store';

import type { PrinterRef } from './bluetooth';

/**
 * Ajustes de la impresora, **de este teléfono**, como en el panel web: sólo
 * el equipo que tiene la impresora al lado debe imprimir. Si fuera un ajuste
 * del negocio, cada teléfono abierto sacaría la misma comanda.
 *
 * `stations`: `null` = todas; si no, las que imprime este teléfono (`''` es
 * la cocina). `split`: con todas, una comanda por estación.
 */
export type PrintSettings = {
  printer: PrinterRef | null;
  autoPrint: boolean;
  stations: string[] | null;
  split: boolean;
};

const KEY = 'eniu.print.bluetooth';
const DEFAULTS: PrintSettings = { printer: null, autoPrint: false, stations: null, split: false };

let current: PrintSettings = DEFAULTS;
let loaded: Promise<PrintSettings> | null = null;
const listeners = new Set<() => void>();

function parse(raw: string | null): PrintSettings {
  try {
    const saved = JSON.parse(raw || '{}');
    const printer = saved.printer && typeof saved.printer.id === 'string' && typeof saved.printer.name === 'string'
      ? { id: saved.printer.id, name: saved.printer.name }
      : null;
    return {
      printer,
      autoPrint: saved.autoPrint === true && printer !== null,
      stations: Array.isArray(saved.stations) ? saved.stations.filter((value: unknown) => typeof value === 'string') : null,
      split: saved.split === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Los ajustes guardados; la primera vez los lee del almacenamiento. */
export function loadPrintSettings() {
  loaded ??= localStore.getItem(KEY).then((raw) => {
    current = parse(raw);
    listeners.forEach((listener) => listener());
    return current;
  }).catch(() => current);
  return loaded;
}

export async function savePrintSettings(patch: Partial<PrintSettings>) {
  await loadPrintSettings();
  current = { ...current, ...patch };
  if (!current.printer) current.autoPrint = false;
  listeners.forEach((listener) => listener());
  try { await localStore.setItem(KEY, JSON.stringify(current)); } catch { /* sólo no se recuerda */ }
}

export function usePrintSettings() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      loadPrintSettings();
      return () => listeners.delete(listener);
    },
    () => current,
    () => current,
  );
}

/**
 * En la web no hay Bluetooth para la impresora: ahí imprime el panel web con
 * la impresión del navegador. Mismas funciones que `bluetooth.ts`, sin
 * importar el módulo nativo.
 */
export type PrinterRef = { id: string; name: string };
export type FoundPrinter = PrinterRef & { rssi: number };

export class PrinterError extends Error {
  constructor(public code: 'unavailable' | 'off' | 'permission' | 'connect' | 'no-channel' | 'write', message?: string) {
    super(message ?? code);
  }
}

export function bluetoothAvailable() {
  return false;
}

export async function ensureBluetooth(): Promise<void> {
  throw new PrinterError('unavailable');
}

export async function scanPrinters(_onFound: (printer: FoundPrinter) => void, _onDone: () => void, _seconds?: number): Promise<() => void> {
  throw new PrinterError('unavailable');
}

export async function printBytes(_printer: PrinterRef, _bytes: number[]): Promise<void> {
  throw new PrinterError('unavailable');
}

export async function forgetPrinter(_printer: PrinterRef) {}

import type { Order, TableLabel } from '@/types/models';

import { printBytes } from './bluetooth';
import { encode, type Block } from './escpos';
import { loadPrintSettings } from './print-settings';
import { ticketsForDevice } from './stations';
import { ticketBlocks } from './ticket';

type PrintOrderInput = {
  order: Order;
  table: TableLabel;
  businessName: string;
  currency?: string;
  reprint?: boolean;
  /** El botón "Imprimir": si con el filtro de estaciones no queda nada, imprime el pedido completo. */
  manual?: boolean;
};

/** Las comandas de un pedido con los ajustes de este teléfono (pueden ser varias o ninguna). */
export async function orderTicketBlocks({ order, table, businessName, currency, reprint = false, manual = false }: PrintOrderInput): Promise<Block[][]> {
  const settings = await loadPrintSettings();
  let tickets = ticketsForDevice(order, settings);
  if (!tickets.length && manual) tickets = ticketsForDevice(order);
  return tickets.map((ticket) => ticketBlocks({
    order: { ...order, items: ticket.items },
    station: ticket.all ? null : (ticket.station ?? ''),
    table, businessName, currency, reprint,
  }));
}

/**
 * Imprime la comanda en la impresora de este teléfono. Devuelve cuántas
 * salieron. Sin impresora elegida no hace nada.
 */
export async function printOrderTicket(input: PrintOrderInput) {
  const settings = await loadPrintSettings();
  if (!settings.printer) return 0;
  const tickets = await orderTicketBlocks(input);
  for (const blocks of tickets) await printBytes(settings.printer, encode(blocks));
  return tickets.length;
}

const autoPrinted = new Set<string>();

/**
 * Impresión al aceptar: una sola vez por pedido en este teléfono, lo acepte
 * quien lo acepte (este teléfono, otro o el panel). Nunca lanza: una
 * impresora apagada no debe romper la lista de pedidos.
 */
export async function autoPrintAccepted(input: Omit<PrintOrderInput, 'manual' | 'reprint'>, onError?: (error: unknown) => void) {
  const settings = await loadPrintSettings();
  if (!settings.autoPrint || !settings.printer || autoPrinted.has(input.order.id)) return;
  autoPrinted.add(input.order.id);
  try {
    await printOrderTicket(input);
  } catch (error) {
    onError?.(error);
  }
}

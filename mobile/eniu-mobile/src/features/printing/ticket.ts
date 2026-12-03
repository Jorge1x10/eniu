import i18n from '@/i18n';
import { currentLocale, formatCurrency } from '@/i18n/formats';
import type { DeliveryInfo, Order, TableLabel } from '@/types/models';

import type { Block } from './escpos';

type TicketInput = {
  order: Order;
  table: TableLabel;
  businessName: string;
  reprint?: boolean;
  currency?: string;
  /** `null`: comanda completa. `''`: la cocina. Si no, el nombre de la estación. */
  station?: string | null;
  /** Hora de impresión (pruebas). */
  now?: Date;
};

function time(iso: string | null | undefined) {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** "Paga con tarjeta: llevar terminal" o "Paga en efectivo con $500.00", como en el panel. */
export function payWithText(delivery: DeliveryInfo, currency = 'MXN') {
  const t = i18n.t.bind(i18n);
  if (delivery.pay_with === 'card') return t("Paga con tarjeta: llevar terminal");
  if (!delivery.cash_tendered) return t("Paga en efectivo");
  return t("Paga en efectivo con {{amount}}", { amount: formatCurrency(Number(delivery.cash_tendered), currency) });
}

/**
 * La comanda de cocina para la térmica de 58 mm, igual a la del panel web:
 * sin precios, la mesa enorme, las notas resaltadas y lo que el restaurante
 * quitó fuera. Para llevar lleva el teléfono; a domicilio, la dirección y
 * cómo paga.
 */
export function ticketBlocks({ order, table, businessName, reprint = false, currency = 'MXN', station = null, now = new Date() }: TicketInput): Block[] {
  const t = i18n.t.bind(i18n);
  const items = order.items.filter((item) => !item.is_cancelled);
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const place = table.delivery ? t("A DOMICILIO") : table.takeaway ? t("PARA LLEVAR") : t("MESA {{number}}", { number: table.number });
  const blocks: Block[] = [];

  if (reprint) blocks.push({ kind: 'text', text: `*** ${t("REIMPRESIÓN")} ***`, align: 'center', bold: true });
  blocks.push({ kind: 'text', text: businessName, align: 'center', bold: true });
  blocks.push({ kind: 'text', text: t("COMANDA"), align: 'center' });
  if (station !== null) blocks.push({ kind: 'text', text: ` ${(station || t("Cocina")).toLocaleUpperCase()} `, align: 'center', bold: true, inverse: true });
  blocks.push({ kind: 'feed', lines: 1 });
  blocks.push({ kind: 'text', text: place, align: 'center', bold: true, size: 'double' });
  if (!table.takeaway && table.name) blocks.push({ kind: 'text', text: table.name, align: 'center', bold: true });
  if (table.takeaway && table.phone) blocks.push({ kind: 'text', text: t("Tel. {{phone}}", { phone: table.phone }), align: 'center', bold: true });
  if (table.delivery) {
    blocks.push({ kind: 'rule' });
    blocks.push({ kind: 'text', text: table.delivery.address, bold: true });
    blocks.push({ kind: 'text', text: t("Col. {{zone}}", { zone: table.delivery.zone }), bold: true });
    if (table.delivery.references) blocks.push({ kind: 'text', text: table.delivery.references });
    blocks.push({ kind: 'text', text: payWithText(table.delivery, currency) });
  }
  blocks.push({ kind: 'text', text: `${order.diner_name} · ${time(order.created_at)}`, align: 'center', bold: true });
  blocks.push({ kind: 'rule' });
  for (const item of items) {
    blocks.push({ kind: 'text', text: `${item.quantity}x ${item.name}`, bold: true, size: 'tall' });
    if (item.notes) blocks.push({ kind: 'text', text: `  > ${item.notes.toLocaleUpperCase()}`, bold: true });
  }
  blocks.push({ kind: 'rule' });
  blocks.push({ kind: 'text', text: units === 1 ? t("1 producto") : t("{{count}} productos", { count: units }) });
  blocks.push({ kind: 'text', text: t("Aceptado {{time}}", { time: time(order.received_at || now.toISOString()) }) });
  return blocks;
}

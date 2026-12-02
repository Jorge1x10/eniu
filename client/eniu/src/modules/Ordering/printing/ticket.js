import i18n from "../../../i18n";
import { formatDate } from "../../../i18n/formats";
import { formatPayWith } from "../utils/delivery";

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function time(iso) {
  return iso ? formatDate(new Date(iso), { hour: "2-digit", minute: "2-digit" }) : "";
}

/**
 * La comanda para cocina, como página HTML lista para imprimir en papel
 * térmico de 80 o 58 mm.
 *
 * Sin precios: es para preparar, no para cobrar. La mesa va enorme, porque es
 * lo primero que se busca al sacar el papel; las notas van resaltadas; lo que
 * el restaurante quitó no se imprime. Todo texto que viene del comensal pasa
 * por `escapeHtml`: la página se dibuja en un iframe del mismo origen.
 */
export function buildTicketHtml({ order, table, businessName, paper = "80", reprint = false, currency = "MXN", station = null }) {
  const t = i18n.t.bind(i18n);
  const width = paper === "58" ? 58 : 80;
  const items = (order.items || []).filter((item) => !item.is_cancelled);
  const lines = items.map((item) => `
    <li>
      <span class="qty">${escapeHtml(item.quantity)}&times;</span>
      <span class="name">${escapeHtml(item.name)}</span>
      ${item.notes ? `<span class="note">&gt; ${escapeHtml(item.notes)}</span>` : ""}
    </li>`).join("");
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  return `<!doctype html>
<html lang="${escapeHtml(i18n.language)}"><head><meta charset="utf-8" />
<title>${escapeHtml(table.delivery ? t("Comanda · A domicilio") : table.takeaway ? t("Comanda · Para llevar") : t("Comanda · Mesa {{number}}", { number: table.number }))}</title>
<style>
  /* El alto exacto lo fija \`printTicket\` al medir el contenido: \`auto\` no es
     un tamaño de página válido y el navegador caería a carta o A4. */
  @page { size: ${width}mm 200mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { width: ${width}mm; padding: 3mm ${width === 58 ? 2 : 4}mm 6mm; font-family: "Courier New", ui-monospace, monospace; font-size: ${width === 58 ? 11 : 13}pt; line-height: 1.25; }
  .center { text-align: center; }
  .business { margin: 0; font-size: 0.85em; font-weight: 700; }
  .kind { margin: 1mm 0 0; font-size: 0.8em; letter-spacing: 2px; }
  .table { margin: 2mm 0 0; font-size: ${width === 58 ? 26 : 34}pt; font-weight: 900; line-height: 1; }
  .table.small { font-size: ${width === 58 ? 18 : 24}pt; }
  .meta { margin: 1.5mm 0 0; font-weight: 700; }
  .rule { border: 0; border-top: 1px dashed #000; margin: 2.5mm 0; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { margin: 0 0 2mm; display: grid; grid-template-columns: auto 1fr; column-gap: 2mm; }
  .qty { font-weight: 900; }
  .name { font-weight: 700; overflow-wrap: anywhere; }
  .note { grid-column: 2; font-weight: 900; text-transform: uppercase; overflow-wrap: anywhere; }
  .foot { margin: 0; font-size: 0.85em; }
  .reprint { margin: 0 0 1.5mm; font-weight: 900; }
  .station { margin: 1.5mm 0 0; padding: 0.5mm 0; border: 2px solid #000; font-weight: 900; letter-spacing: 2px; }
</style></head>
<body data-paper-mm="${width}">
  ${reprint ? `<p class="center reprint">*** ${escapeHtml(t("REIMPRESIÓN"))} ***</p>` : ""}
  <p class="center business">${escapeHtml(businessName)}</p>
  <p class="center kind">${escapeHtml(t("COMANDA"))}</p>
  ${station !== null ? `<p class="center station">${escapeHtml((station || t("Cocina")).toLocaleUpperCase())}</p>` : ""}
  <p class="center table${table.delivery ? " small" : ""}">${escapeHtml(table.delivery ? t("A DOMICILIO") : table.takeaway ? t("PARA LLEVAR") : t("MESA {{number}}", { number: table.number }))}</p>
  ${!table.takeaway && table.name ? `<p class="center meta">${escapeHtml(table.name)}</p>` : ""}
  ${table.takeaway && table.phone ? `<p class="center meta">${escapeHtml(t("Tel. {{phone}}", { phone: table.phone }))}</p>` : ""}
  ${table.delivery ? `<hr class="rule" />
  <p class="meta">${escapeHtml(table.delivery.address)}</p>
  <p class="meta">${escapeHtml(t("Col. {{zone}}", { zone: table.delivery.zone }))}</p>
  ${table.delivery.references ? `<p class="foot">${escapeHtml(table.delivery.references)}</p>` : ""}
  <p class="foot">${escapeHtml(formatPayWith(table.delivery, currency))}</p>` : ""}
  <p class="center meta">${escapeHtml(order.diner_name)} · ${escapeHtml(time(order.created_at))}</p>
  <hr class="rule" />
  <ul>${lines}</ul>
  <hr class="rule" />
  <p class="foot">${escapeHtml(units === 1 ? t("1 producto") : t("{{count}} productos", { count: units }))}</p>
  <p class="foot">${escapeHtml(t("Aceptado {{time}}", { time: time(order.received_at || new Date().toISOString()) }))}</p>
</body></html>`;
}

/**
 * La misma comanda en bloques ESC/POS, para la impresión directa del programa
 * de escritorio (`escpos.js`): mismo contenido y orden que `buildTicketHtml`,
 * sin precios, con la mesa en letra doble.
 */
export function buildTicketBlocks({ order, table, businessName, reprint = false, currency = "MXN", station = null }) {
  const t = i18n.t.bind(i18n);
  const items = (order.items || []).filter((item) => !item.is_cancelled);
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const place = table.delivery ? t("A DOMICILIO") : table.takeaway ? t("PARA LLEVAR") : t("MESA {{number}}", { number: table.number });
  const blocks = [];
  if (reprint) blocks.push({ kind: "text", text: `*** ${t("REIMPRESIÓN")} ***`, align: "center", bold: true });
  blocks.push({ kind: "text", text: businessName, align: "center", bold: true });
  blocks.push({ kind: "text", text: t("COMANDA"), align: "center" });
  if (station !== null) blocks.push({ kind: "text", text: (station || t("Cocina")).toLocaleUpperCase(), align: "center", bold: true, inverse: true });
  blocks.push({ kind: "feed", lines: 1 });
  blocks.push({ kind: "text", text: place, align: "center", bold: true, size: "double" });
  if (!table.takeaway && table.name) blocks.push({ kind: "text", text: table.name, align: "center", bold: true });
  if (table.takeaway && table.phone) blocks.push({ kind: "text", text: t("Tel. {{phone}}", { phone: table.phone }), align: "center", bold: true });
  if (table.delivery) {
    blocks.push({ kind: "rule" });
    blocks.push({ kind: "text", text: table.delivery.address, bold: true });
    blocks.push({ kind: "text", text: t("Col. {{zone}}", { zone: table.delivery.zone }), bold: true });
    if (table.delivery.references) blocks.push({ kind: "text", text: table.delivery.references });
    blocks.push({ kind: "text", text: formatPayWith(table.delivery, currency) });
  }
  blocks.push({ kind: "text", text: `${order.diner_name} · ${time(order.created_at)}`, align: "center", bold: true });
  blocks.push({ kind: "rule" });
  for (const item of items) {
    blocks.push({ kind: "text", text: `${item.quantity}x ${item.name}`, bold: true, size: "tall" });
    if (item.notes) blocks.push({ kind: "text", text: `  > ${item.notes.toLocaleUpperCase()}`, bold: true });
  }
  blocks.push({ kind: "rule" });
  blocks.push({ kind: "text", text: units === 1 ? t("1 producto") : t("{{count}} productos", { count: units }) });
  blocks.push({ kind: "text", text: t("Aceptado {{time}}", { time: time(order.received_at || new Date().toISOString()) }) });
  return blocks;
}

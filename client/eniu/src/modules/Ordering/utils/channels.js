/**
 * Filtro por tipo de pedido en Pedidos. El valor vive en la URL
 * (`?tipo=para-llevar`) para que sobreviva a recargar la página y se pueda
 * dejar fija en la pantalla de quien sólo despacha domicilios.
 */
export const CHANNEL_PARAM = "tipo";

export const CHANNEL_FILTERS = [
  { key: "all", param: null, label: "Todos" },
  { key: "table", param: "mesa", label: "Mesas" },
  { key: "takeaway", param: "para-llevar", label: "Para llevar" },
  { key: "delivery", param: "domicilio", label: "A domicilio" },
];

/** El canal de una cuenta: `table`, `takeaway` o `delivery`. */
export function accountChannel(account) {
  if (account.channel) return account.channel;
  if (account.table?.delivery) return "delivery";
  return account.table?.takeaway ? "takeaway" : "table";
}

/** El filtro que pide la URL; cualquier valor desconocido es "Todos". */
export function channelFromParam(value) {
  return CHANNEL_FILTERS.find((filter) => filter.param && filter.param === value)?.key || "all";
}

export function paramForChannel(key) {
  return CHANNEL_FILTERS.find((filter) => filter.key === key)?.param || null;
}

/**
 * Lo que se muestra en cada opción: cuántas cuentas abiertas tiene y si
 * alguna espera que la acepten. Las opciones de canales apagados y sin
 * cuentas no aparecen; si sólo queda un canal, el filtro sobra.
 */
export function channelSummary(accounts, ordering) {
  const enabled = { table: true, takeaway: Boolean(ordering?.takeaway), delivery: Boolean(ordering?.delivery) };
  const summary = Object.fromEntries(CHANNEL_FILTERS.map((filter) => [filter.key, { count: 0, pending: false }]));
  for (const account of accounts) {
    const channel = accountChannel(account);
    for (const key of ["all", channel]) {
      if (!summary[key]) continue;
      summary[key].count += 1;
      summary[key].pending ||= account.pending_orders > 0;
    }
  }
  const options = CHANNEL_FILTERS.filter((filter) =>
    filter.key === "all" || filter.key === "table" || enabled[filter.key] || summary[filter.key].count > 0
  ).map((filter) => ({ ...filter, ...summary[filter.key] }));
  return options.length > 2 ? options : [];
}

import { describe, expect, it } from "vitest";

import { buildTicketHtml } from "./ticket";
import { ticketsForDevice } from "./stations";

const order = {
  diner_name: "David",
  created_at: "2026-12-02T18:00:00Z",
  items: [
    { name: "Latte", quantity: 2, station: "Barra", is_cancelled: false },
    { name: "Chilaquiles", quantity: 1, station: null, is_cancelled: false },
    { name: "Limonada", quantity: 1, station: " barra ", is_cancelled: false },
    { name: "Pastel", quantity: 1, station: "Postres", is_cancelled: true },
  ],
};
const names = (ticket) => ticket.items.map((item) => item.name);

describe("comanda por estación", () => {
  it("con todas y sin separar, una sola comanda como antes", () => {
    const tickets = ticketsForDevice(order);
    expect(tickets).toHaveLength(1);
    expect(names(tickets[0])).toEqual(["Latte", "Chilaquiles", "Limonada"]);
    expect(tickets[0].all).toBe(true);
  });

  it("separada, una por estación; lo cancelado no se imprime", () => {
    const tickets = ticketsForDevice(order, { split: true });
    expect(tickets.map((ticket) => [ticket.station, names(ticket)])).toEqual([
      ["Barra", ["Latte", "Limonada"]],
      [null, ["Chilaquiles"]],
    ]);
  });

  it("cada equipo imprime sólo sus estaciones, sin importar mayúsculas", () => {
    expect(ticketsForDevice(order, { stations: ["BARRA"] }).map(names)).toEqual([["Latte", "Limonada"]]);
    expect(ticketsForDevice(order, { stations: [""] }).map(names)).toEqual([["Chilaquiles"]]);
    expect(ticketsForDevice(order, { stations: ["Parrilla"] })).toEqual([]);
  });

  it("la comanda dice de qué estación es", () => {
    const barra = buildTicketHtml({ order, table: { number: 4 }, businessName: "Café Luna", station: "Barra" });
    expect(barra).toContain('class="center station">BARRA<');
    const cocina = buildTicketHtml({ order, table: { number: 4 }, businessName: "Café Luna", station: "" });
    expect(cocina).toContain('class="center station">COCINA<');
    expect(buildTicketHtml({ order, table: { number: 4 }, businessName: "Café Luna" })).not.toContain('class="center station"');
  });
});

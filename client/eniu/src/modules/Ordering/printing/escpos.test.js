import { describe, expect, it } from "vitest";

import { columnsFor, encode, encodeText, printable, wrap } from "./escpos";
import { buildTicketBlocks } from "./ticket";

const text = (bytes) => String.fromCharCode(...bytes);

describe("ESC/POS", () => {
  it("escribe acentos, ñ, ¿ y ¡ en PC850", () => {
    expect(encodeText("ñÑáéíóú¿¡")).toEqual([0xa4, 0xa5, 0xa0, 0x82, 0xa1, 0xa2, 0xa3, 0xa8, 0xad]);
  });

  it("deja sólo lo que la impresora puede dibujar", () => {
    expect(printable("Café 🍰  “rico”\n—sin azúcar")).toBe('Café ? "rico" -sin azúcar');
    expect(printable("Crème brûlée ąę")).toBe("Crème brûlée ae");
  });

  it("parte por palabras al ancho del papel", () => {
    expect(columnsFor("80")).toBe(48);
    expect(columnsFor("58")).toBe(32);
    expect(wrap("Hamburguesa doble con queso y tocino extra", 16)).toEqual(["Hamburguesa", "doble con queso", "y tocino extra"]);
    expect(wrap("x".repeat(40), 16)).toEqual(["x".repeat(16), "x".repeat(16), "x".repeat(8)]);
  });

  it("inicia, elige PC850, usa letra doble y corta al final", () => {
    const bytes = [...encode([{ kind: "text", text: "MESA 4", size: "double" }, { kind: "rule" }], { columns: 32 })];
    expect(bytes.slice(0, 5)).toEqual([0x1b, 0x40, 0x1b, 0x74, 2]);
    expect(bytes.join(",")).toContain([0x1d, 0x21, 0x11].join(","));
    expect(text(bytes)).toContain("-".repeat(32) + "\n");
    expect(bytes.slice(-4)).toEqual([0x1d, 0x56, 66, 0]);
  });
});

describe("la comanda en ESC/POS", () => {
  const order = {
    diner_name: "David", created_at: "2026-11-24T20:05:00Z", received_at: "2026-11-24T20:06:00Z",
    items: [
      { name: "Latte", quantity: 2, notes: "Uno con avena", is_cancelled: false },
      { name: "Chilaquiles", quantity: 1, notes: null, is_cancelled: true },
    ],
  };

  it("lleva lo mismo que la del navegador, sin lo quitado ni precios", () => {
    const printed = text(encode(buildTicketBlocks({ order, table: { number: 4, name: "Terraza" }, businessName: "Café Luna", reprint: true, station: "Barra" })));
    for (const expected of ["*** REIMPRESI", "COMANDA", "BARRA", "MESA 4", "Terraza", "2x Latte", "> UNO CON AVENA", "2 productos"]) {
      expect(printed).toContain(expected);
    }
    expect(printed).not.toContain("Chilaquiles");
    expect(printed).not.toContain("$");
  });

  it("a domicilio lleva la dirección, la colonia y cómo paga", () => {
    const table = { takeaway: true, number: null, name: "Ana", phone: "5512345678", delivery: { address: "Durango 12", zone: "Roma Norte", references: "Portón negro", pay_with: "card", cash_tendered: null } };
    const printed = text(encode(buildTicketBlocks({ order, table, businessName: "Café Luna" })));
    for (const expected of ["A DOMICILIO", "Tel. 5512345678", "Durango 12", "Col. Roma Norte", "Port", "Paga con tarjeta"]) {
      expect(printed).toContain(expected);
    }
  });
});

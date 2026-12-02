import { beforeEach, describe, expect, it, vi } from "vitest";

const desktop = vi.hoisted(() => ({ isDesktop: vi.fn(), printRaw: vi.fn(), listPrinters: vi.fn() }));
vi.mock("../../../desktop/desktop", () => desktop);

import { savePrintSettings } from "./printSettings";
import { printOrderTicket } from "./printTicket";

const order = {
  id: "o1", diner_name: "David", created_at: "2026-11-24T20:05:00Z", received_at: "2026-11-24T20:06:00Z",
  items: [
    { name: "Latte", quantity: 1, notes: null, is_cancelled: false, station: "Barra" },
    { name: "Molletes", quantity: 1, notes: null, is_cancelled: false, station: null },
  ],
};
const args = { order, table: { number: 4, name: null }, businessName: "Café Luna" };
const text = (bytes) => String.fromCharCode(...bytes);

describe("impresión directa del programa de escritorio", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    desktop.isDesktop.mockReturnValue(true);
    desktop.printRaw.mockResolvedValue(undefined);
    vi.spyOn(window, "print").mockImplementation(() => {});
  });

  it("con impresora elegida manda la comanda directo, sin diálogo", async () => {
    savePrintSettings({ directPrinter: "Termica 58", paper: "58" });
    expect(await printOrderTicket(args)).toEqual(["direct"]);
    expect(desktop.printRaw).toHaveBeenCalledTimes(1);
    const [printer, bytes] = desktop.printRaw.mock.calls[0];
    expect(printer).toBe("Termica 58");
    expect(text(bytes)).toContain("MESA 4");
    expect(text(bytes)).toContain("-".repeat(32) + "\n");
    expect(document.querySelector("iframe[title=comanda]")).toBeNull();
  });

  it("una por estación sale como dos trabajos", async () => {
    savePrintSettings({ directPrinter: "Termica", split: true });
    await printOrderTicket(args);
    const printed = desktop.printRaw.mock.calls.map(([, bytes]) => text(bytes));
    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain("BARRA");
    expect(printed[1]).toContain("COCINA");
  });

  it("sin impresora elegida, o en el navegador, sigue con el diálogo", async () => {
    vi.useFakeTimers();
    const first = printOrderTicket(args);
    await vi.runAllTimersAsync();
    expect(await first).toHaveLength(1);
    expect(desktop.printRaw).not.toHaveBeenCalled();
    desktop.isDesktop.mockReturnValue(false);
    savePrintSettings({ directPrinter: "Termica" });
    const second = printOrderTicket(args);
    await vi.runAllTimersAsync();
    await second;
    expect(desktop.printRaw).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("si la impresora falla, la comanda sale con el diálogo", async () => {
    vi.useFakeTimers();
    savePrintSettings({ directPrinter: "Apagada" });
    desktop.printRaw.mockRejectedValueOnce("La impresora no aceptó el trabajo.");
    const result = printOrderTicket(args);
    await vi.runAllTimersAsync();
    expect(await result).toEqual(["dialog"]);
    vi.useRealTimers();
  });
});

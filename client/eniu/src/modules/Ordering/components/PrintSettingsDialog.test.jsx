import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PrintSettingsDialog from "./PrintSettingsDialog";
import { loadPrintSettings } from "../printing/printSettings";

const mocks = vi.hoisted(() => ({
  desktop: { isDesktop: vi.fn(), listPrinters: vi.fn(), printRaw: vi.fn() },
  print: vi.fn(),
}));
vi.mock("../../../desktop/desktop", () => mocks.desktop);
vi.mock("../printing/printTicket", () => ({ printOrderTicket: mocks.print }));
vi.mock("../services/orderingService", () => ({
  useOrderingService: () => ({ stations: async () => ({ ok: true, data: { stations: [] } }) }),
}));

function renderDialog() {
  return render(<PrintSettingsDialog businessId="b-1" businessName="Café Luna" onClose={() => {}} />);
}

describe("impresión de comandas en el programa de escritorio", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mocks.print.mockResolvedValue(["direct"]);
  });

  it("elige una impresora instalada para imprimir directo", async () => {
    mocks.desktop.isDesktop.mockReturnValue(true);
    mocks.desktop.listPrinters.mockResolvedValue([{ name: "Microsoft Print to PDF", is_default: false }, { name: "EPSON TM-T20", is_default: true }]);
    renderDialog();
    const select = await screen.findByLabelText("Impresora de este equipo");
    expect(await screen.findByRole("option", { name: "EPSON TM-T20 (predeterminada)" })).toBeInTheDocument();
    await userEvent.selectOptions(select, "EPSON TM-T20");
    expect(loadPrintSettings().directPrinter).toBe("EPSON TM-T20");
    expect(screen.getByText("Con una impresora elegida, la comanda sale directo, sin preguntar.")).toBeInTheDocument();
    expect(screen.queryByText(/kiosk-printing/)).not.toBeInTheDocument();
    await userEvent.selectOptions(select, "");
    expect(loadPrintSettings().directPrinter).toBeNull();
  });

  it("avisa si la prueba no pudo salir directo", async () => {
    mocks.desktop.isDesktop.mockReturnValue(true);
    mocks.desktop.listPrinters.mockResolvedValue([{ name: "Termica", is_default: true }]);
    mocks.print.mockResolvedValue(["dialog"]);
    renderDialog();
    await userEvent.selectOptions(await screen.findByLabelText("Impresora de este equipo"), "Termica");
    await userEvent.click(screen.getByRole("button", { name: "Imprimir una prueba" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo imprimir directo en Termica");
  });

  it("en el navegador no aparece y sigue el consejo de Chrome", async () => {
    mocks.desktop.isDesktop.mockReturnValue(false);
    renderDialog();
    expect(screen.queryByLabelText("Impresora de este equipo")).not.toBeInTheDocument();
    expect(screen.getByText("--kiosk-printing")).toBeInTheDocument();
    expect(mocks.desktop.listPrinters).not.toHaveBeenCalled();
  });
});

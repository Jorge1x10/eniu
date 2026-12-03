import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ isDesktop: vi.fn(), check: vi.fn(), relaunch: vi.fn() }));
vi.mock("./desktop", () => ({ isDesktop: mocks.isDesktop }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: mocks.check }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: mocks.relaunch }));

import DesktopUpdate, { UPDATE_CHECK_MS } from "./DesktopUpdate";
import { checkForUpdate } from "./updates";

function fakeUpdate({ fail = false } = {}) {
  return {
    version: "0.2.0",
    body: "Impresión más rápida",
    downloadAndInstall: vi.fn(async (onEvent) => {
      onEvent({ event: "Started", data: { contentLength: 200 } });
      onEvent({ event: "Progress", data: { chunkLength: 100 } });
      if (fail) throw new Error("sin internet");
      onEvent({ event: "Progress", data: { chunkLength: 100 } });
      onEvent({ event: "Finished", data: {} });
    }),
  };
}

describe("actualizaciones del programa de escritorio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isDesktop.mockReturnValue(true);
  });

  it("en el navegador no pregunta nada", async () => {
    mocks.isDesktop.mockReturnValue(false);
    expect(await checkForUpdate()).toBeNull();
    render(<DesktopUpdate />);
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("sin versión nueva, o si falla la consulta, no muestra nada", async () => {
    mocks.check.mockResolvedValueOnce(null);
    expect(await checkForUpdate()).toBeNull();
    mocks.check.mockRejectedValueOnce(new Error("offline"));
    expect(await checkForUpdate()).toBeNull();
  });

  it("avisa de la versión nueva y sólo instala cuando se pide", async () => {
    const update = fakeUpdate();
    mocks.check.mockResolvedValue(update);
    render(<DesktopUpdate />);
    expect(await screen.findByRole("heading", { name: "Hay una versión nueva de Eniu" })).toBeInTheDocument();
    expect(screen.getByText(/Versión 0\.2\.0/)).toBeInTheDocument();
    expect(update.downloadAndInstall).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Actualizar y reiniciar" }));
    expect(update.downloadAndInstall).toHaveBeenCalledTimes(1);
    expect(mocks.relaunch).toHaveBeenCalledTimes(1);
  });

  it("más tarde lo esconde hasta que haya otra versión", async () => {
    mocks.check.mockResolvedValue(fakeUpdate());
    render(<DesktopUpdate />);
    await screen.findByRole("heading", { name: "Hay una versión nueva de Eniu" });
    // La X y el botón dicen lo mismo: "Más tarde".
    await userEvent.click(screen.getAllByRole("button", { name: "Más tarde" })[1]);
    expect(screen.queryByRole("heading", { name: "Hay una versión nueva de Eniu" })).not.toBeInTheDocument();
  });

  it("si la descarga falla, lo dice y deja volver a intentar", async () => {
    mocks.check.mockResolvedValue(fakeUpdate({ fail: true }));
    render(<DesktopUpdate />);
    await userEvent.click(await screen.findByRole("button", { name: "Actualizar y reiniciar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo actualizar");
    expect(screen.getByRole("button", { name: "Actualizar y reiniciar" })).toBeInTheDocument();
    expect(mocks.relaunch).not.toHaveBeenCalled();
  });

  it("con el programa abierto todo el día vuelve a preguntar", async () => {
    vi.useFakeTimers();
    mocks.check.mockResolvedValue(null);
    render(<DesktopUpdate />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(mocks.check).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS); });
    expect(mocks.check).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

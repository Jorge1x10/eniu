import { beforeEach, describe, expect, it, vi } from "vitest";

const desktop = vi.hoisted(() => ({ isDesktop: vi.fn(), saveDownload: vi.fn() }));
vi.mock("../desktop/desktop", () => desktop);

import { downloadDataUrl } from "./downloadFile";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("descargar un archivo del panel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("en el navegador usa un enlace de descarga", async () => {
    desktop.isDesktop.mockReturnValue(false);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    expect(await downloadDataUrl(PNG, "mesa-4.png")).toBeNull();
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0].download).toBe("mesa-4.png");
    expect(desktop.saveDownload).not.toHaveBeenCalled();
  });

  it("en el programa de escritorio lo guarda en Descargas con sus bytes", async () => {
    desktop.isDesktop.mockReturnValue(true);
    desktop.saveDownload.mockResolvedValue("C:\\Users\\ana\\Downloads\\mesa-4.png");
    expect(await downloadDataUrl(PNG, "mesa-4.png")).toBe("C:\\Users\\ana\\Downloads\\mesa-4.png");
    const [name, bytes] = desktop.saveDownload.mock.calls[0];
    expect(name).toBe("mesa-4.png");
    expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
});

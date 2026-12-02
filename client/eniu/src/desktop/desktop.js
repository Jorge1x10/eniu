/**
 * El panel corriendo dentro del programa de escritorio (Tauri,
 * `desktop/eniu-desktop`). En el navegador nada de esto existe y el panel
 * sigue igual: cada función revisa `isDesktop()` antes de usar el programa.
 */

export function isDesktop() {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

async function invoke(command, args) {
  const { invoke: call } = await import("@tauri-apps/api/core");
  return call(command, args);
}

/** Las impresoras instaladas en el equipo: `[{ name, is_default }]`. */
export async function listPrinters() {
  if (!isDesktop()) return [];
  return invoke("list_printers");
}

/** Manda los bytes (ESC/POS) directo a la impresora, sin diálogo. */
export async function printRaw(printer, bytes) {
  if (!isDesktop()) throw new Error("not-desktop");
  return invoke("print_raw", { printer, data: Array.from(bytes) });
}

/** Guarda un archivo en la carpeta Descargas del equipo y lo muestra en el Explorador. Devuelve la ruta. */
export async function saveDownload(name, bytes) {
  if (!isDesktop()) throw new Error("not-desktop");
  return invoke("save_download", { name, data: Array.from(bytes) });
}

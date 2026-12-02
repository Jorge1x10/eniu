import { isDesktop } from "./desktop";

/**
 * Actualizaciones del programa de escritorio (plugin updater de Tauri).
 *
 * El programa pregunta a GitHub Releases si hay una versión nueva
 * (`latest.json`), la descarga, revisa la firma con la llave pública que trae
 * adentro y corre el instalador. En el navegador no existe nada de esto.
 */

/** `{ version, notes, install(onProgress) }` si hay una versión nueva; si no, `null`. */
export async function checkForUpdate() {
  if (!isDesktop()) return null;
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) return null;
    return {
      version: update.version,
      notes: update.body || "",
      async install(onProgress) {
        let total = 0;
        let received = 0;
        await update.downloadAndInstall((event) => {
          if (event.event === "Started") total = event.data.contentLength || 0;
          if (event.event === "Progress") {
            received += event.data.chunkLength;
            onProgress?.(total ? Math.min(1, received / total) : null);
          }
        });
        // En Windows el instalador ya cerró el programa; en los demás, se reinicia.
        const { relaunch } = await import("@tauri-apps/plugin-process");
        await relaunch();
      },
    };
  } catch {
    // Sin internet, sin versión publicada o un build sin llave: no pasa nada.
    return null;
  }
}

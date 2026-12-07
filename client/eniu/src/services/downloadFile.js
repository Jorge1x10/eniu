import { isDesktop, saveDownload } from "../desktop/desktop";

function dataUrlBytes(dataUrl) {
  const [, base64 = ""] = String(dataUrl).split(",");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * Descarga un archivo hecho en el panel (p. ej. un QR en PNG).
 *
 * En el navegador, con un enlace de descarga. En el programa de escritorio no
 * hay barra de descargas: se guarda en la carpeta Descargas y se abre el
 * Explorador con el archivo marcado. Devuelve la ruta donde quedó (sólo en el
 * programa) o `null`.
 */
export async function downloadDataUrl(dataUrl, filename) {
  if (isDesktop()) return saveDownload(filename, dataUrlBytes(dataUrl));
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return null;
}

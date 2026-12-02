#!/usr/bin/env node
/**
 * Arma el `latest.json` que el programa instalado consulta para saber si hay
 * una versión nueva (plugin updater de Tauri). Lo usa el workflow
 * "Publicar escritorio" después de construir y firmar el instalador.
 *
 *   node scripts/latest-json.mjs --version 0.2.0 --installer <ruta .exe> \
 *     --signature <ruta .exe.sig> --url <URL pública del .exe> [--notes "..."] > latest.json
 */
import fs from "node:fs";

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, "");
    if (!key || argv[i + 1] === undefined) throw new Error(`Falta el valor de ${argv[i]}`);
    out[key] = argv[i + 1];
  }
  return out;
}

export function latestJson({ version, signature, url, notes = "", pubDate = new Date() }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Versión inválida: ${version}`);
  if (!signature.trim()) throw new Error("La firma está vacía");
  if (!/^https:\/\//.test(url)) throw new Error("La URL del instalador debe ser https");
  const entry = { signature: signature.trim(), url };
  return {
    version,
    notes,
    pub_date: pubDate.toISOString().replace(/\.\d{3}Z$/, "Z"),
    // El programa busca primero `{os}-{arch}-{instalador}` y después `{os}-{arch}`.
    platforms: { "windows-x86_64-nsis": entry, "windows-x86_64": entry },
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("latest-json.mjs")) {
  const { version, installer, signature, url, notes } = args(process.argv.slice(2));
  if (!fs.existsSync(installer)) throw new Error(`No existe el instalador ${installer}`);
  const json = latestJson({ version, signature: fs.readFileSync(signature, "utf8"), url, notes: notes || "" });
  process.stdout.write(`${JSON.stringify(json, null, 2)}\n`);
}

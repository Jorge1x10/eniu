/**
 * Comandos ESC/POS para la impresión directa del programa de escritorio:
 * 48 columnas en papel de 80 mm y 32 en 58 mm (letra normal); la letra doble
 * ocupa la mitad. Es la misma codificación que la app usa por Bluetooth
 * (`mobile/eniu-mobile/src/features/printing/escpos.ts`).
 *
 * El texto va en la página de códigos PC850 (`ESC t 2`): acentos, ñ, ¿ y ¡.
 * Lo que no exista ahí se imprime sin acento o como `?`.
 *
 * Un bloque es `{ kind: "text", text, align, bold, size, inverse }`,
 * `{ kind: "rule" }` o `{ kind: "feed", lines }`.
 */

export function columnsFor(paper) {
  return String(paper) === "58" ? 32 : 48;
}

const ESC = 0x1b;
const GS = 0x1d;

const PC850 = {
  Ç: 0x80, ü: 0x81, é: 0x82, â: 0x83, ä: 0x84, à: 0x85, å: 0x86, ç: 0x87, ê: 0x88, ë: 0x89, è: 0x8a, ï: 0x8b,
  î: 0x8c, ì: 0x8d, Ä: 0x8e, Å: 0x8f, É: 0x90, æ: 0x91, Æ: 0x92, ô: 0x93, ö: 0x94, ò: 0x95, û: 0x96, ù: 0x97,
  ÿ: 0x98, Ö: 0x99, Ü: 0x9a, ø: 0x9b, "£": 0x9c, Ø: 0x9d, "×": 0x9e, á: 0xa0, í: 0xa1, ó: 0xa2, ú: 0xa3,
  ñ: 0xa4, Ñ: 0xa5, ª: 0xa6, º: 0xa7, "¿": 0xa8, "½": 0xab, "¼": 0xac, "¡": 0xad, "«": 0xae, "»": 0xaf,
  Á: 0xb5, Â: 0xb6, À: 0xb7, "¢": 0xbd, ã: 0xc6, Ã: 0xc7, Ê: 0xd2, Ë: 0xd3, È: 0xd4, Í: 0xd6, Î: 0xd7,
  Ï: 0xd8, Ì: 0xde, Ó: 0xe0, ß: 0xe1, Ô: 0xe2, Ò: 0xe3, õ: 0xe4, Õ: 0xe5, Ú: 0xe9, Û: 0xea, Ù: 0xeb,
  ý: 0xec, Ý: 0xed, "´": 0xef, "°": 0xf8, "·": 0xfa,
};

const LOOKALIKE = {
  "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", "•": "*", "→": ">", "↳": ">", " ": " ",
};

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/** Lo que la impresora puede dibujar: sin saltos raros ni emojis. */
export function printable(value) {
  let out = "";
  for (const char of String(value ?? "").replace(/\s+/g, " ")) {
    const code = char.codePointAt(0);
    if (code >= 0x20 && code < 0x7f) out += char;
    else if (has(PC850, char)) out += char;
    else if (has(LOOKALIKE, char)) out += LOOKALIKE[char];
    else {
      const bare = char.normalize("NFD").replace(/[̀-ͯ]/g, "");
      out += bare && [...bare].every((c) => c.charCodeAt(0) < 0x7f) ? bare : "?";
    }
  }
  return out.trim();
}

export function encodeText(value) {
  const bytes = [];
  for (const char of value) {
    const code = char.codePointAt(0);
    bytes.push(code < 0x80 ? code : PC850[char] ?? 0x3f);
  }
  return bytes;
}

/** Renglones de `width` columnas, por palabras; una palabra más larga se corta. */
export function wrap(text, width) {
  const lines = [];
  let line = "";
  for (const word of printable(text).split(" ")) {
    if (!word) continue;
    let rest = word;
    while (rest.length > width) {
      if (line) { lines.push(line); line = ""; }
      lines.push(rest.slice(0, width));
      rest = rest.slice(width);
    }
    if (!line) line = rest;
    else if (line.length + 1 + rest.length <= width) line += ` ${rest}`;
    else { lines.push(line); line = rest; }
  }
  if (line) lines.push(line);
  return lines;
}

/** Los bytes para la impresora: iniciar, PC850, cada bloque, avance y corte. */
export function encode(blocks, { columns = 48 } = {}) {
  const bytes = [ESC, 0x40, ESC, 0x74, 2];
  for (const block of blocks) {
    if (block.kind === "feed") { bytes.push(ESC, 0x64, Math.max(0, Math.min(block.lines, 10))); continue; }
    if (block.kind === "rule") { bytes.push(ESC, 0x61, 0, ...encodeText("-".repeat(columns)), 0x0a); continue; }
    const width = block.size === "double" ? columns / 2 : columns;
    const size = block.size === "double" ? 0x11 : block.size === "tall" ? 0x01 : 0x00;
    bytes.push(ESC, 0x61, block.align === "center" ? 1 : 0, ESC, 0x45, block.bold ? 1 : 0, GS, 0x21, size, GS, 0x42, block.inverse ? 1 : 0);
    for (const line of wrap(block.text, width)) bytes.push(...encodeText(line), 0x0a);
    bytes.push(GS, 0x21, 0, ESC, 0x45, 0, GS, 0x42, 0);
  }
  // Avance para que lo impreso salga de la tapa y corte parcial, si tiene cortador.
  bytes.push(ESC, 0x61, 0, ESC, 0x64, 4, GS, 0x56, 66, 0);
  return Uint8Array.from(bytes);
}

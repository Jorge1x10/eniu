/**
 * Comandos ESC/POS para impresoras térmicas de 58 mm (32 columnas con la
 * letra normal, 16 con la doble). Es el idioma que hablan casi todas las
 * térmicas portátiles por Bluetooth, de cualquier marca.
 *
 * El texto va en la página de códigos PC850 (`ESC t 2`), que trae los
 * acentos, la ñ, ¿ y ¡. Lo que no exista ahí se imprime sin acento o como `?`,
 * nunca como basura.
 */

export const COLUMNS = 32;

export type Align = 'left' | 'center';
export type Block =
  | { kind: 'text'; text: string; align?: Align; bold?: boolean; size?: 'normal' | 'double' | 'tall'; inverse?: boolean }
  | { kind: 'rule' }
  | { kind: 'feed'; lines: number };

const ESC = 0x1b;
const GS = 0x1d;

// Unicode → PC850, sólo lo que está fuera del ASCII.
const PC850: Record<string, number> = {
  Ç: 0x80, ü: 0x81, é: 0x82, â: 0x83, ä: 0x84, à: 0x85, å: 0x86, ç: 0x87, ê: 0x88, ë: 0x89, è: 0x8a, ï: 0x8b,
  î: 0x8c, ì: 0x8d, Ä: 0x8e, Å: 0x8f, É: 0x90, æ: 0x91, Æ: 0x92, ô: 0x93, ö: 0x94, ò: 0x95, û: 0x96, ù: 0x97,
  ÿ: 0x98, Ö: 0x99, Ü: 0x9a, ø: 0x9b, '£': 0x9c, Ø: 0x9d, '×': 0x9e, á: 0xa0, í: 0xa1, ó: 0xa2, ú: 0xa3,
  ñ: 0xa4, Ñ: 0xa5, ª: 0xa6, º: 0xa7, '¿': 0xa8, '½': 0xab, '¼': 0xac, '¡': 0xad, '«': 0xae, '»': 0xaf,
  Á: 0xb5, Â: 0xb6, À: 0xb7, '¢': 0xbd, ã: 0xc6, Ã: 0xc7, Ê: 0xd2, Ë: 0xd3, È: 0xd4, Í: 0xd6, Î: 0xd7,
  Ï: 0xd8, Ì: 0xde, Ó: 0xe0, ß: 0xe1, Ô: 0xe2, Ò: 0xe3, õ: 0xe4, Õ: 0xe5, Ú: 0xe9, Û: 0xea, Ù: 0xeb,
  ý: 0xec, Ý: 0xed, '´': 0xef, '°': 0xf8, '·': 0xfa,
};

// Lo que sí se entiende sin su forma exacta.
const LOOKALIKE: Record<string, string> = {
  '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '•': '*', '→': '>', '↳': '>', ' ': ' ',
};

/** Normaliza el texto a lo que la impresora puede dibujar: sin saltos raros, sin emojis. */
export function printable(value: string) {
  let out = '';
  for (const char of String(value ?? '').replace(/\s+/g, ' ')) {
    const code = char.codePointAt(0)!;
    if (code >= 0x20 && code < 0x7f) out += char;
    else if (char in PC850) out += char;
    else if (char in LOOKALIKE) out += LOOKALIKE[char];
    else {
      const bare = char.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += bare && [...bare].every((c) => c.charCodeAt(0) < 0x7f) ? bare : '?';
    }
  }
  return out.trim();
}

export function encodeText(value: string): number[] {
  const bytes: number[] = [];
  for (const char of value) {
    const code = char.codePointAt(0)!;
    bytes.push(code < 0x80 ? code : PC850[char] ?? 0x3f);
  }
  return bytes;
}

/**
 * Parte un texto en renglones de `width` columnas, por palabras; una palabra
 * más larga que el renglón se corta.
 */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of printable(text).split(' ')) {
    if (!word) continue;
    let rest = word;
    while (rest.length > width) {
      if (line) { lines.push(line); line = ''; }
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

function widthOf(block: Extract<Block, { kind: 'text' }>) {
  return block.size === 'double' ? COLUMNS / 2 : COLUMNS;
}

/**
 * Los renglones tal como saldrán en el papel, para mostrarlos en pantalla
 * antes de imprimir, con el tamaño de letra de cada uno.
 */
export type PreviewLine = { text: string; bold: boolean; size: 'normal' | 'double' | 'tall'; inverse: boolean; align: Align };

export function previewLines(blocks: Block[]) {
  const out: PreviewLine[] = [];
  for (const block of blocks) {
    if (block.kind === 'rule') out.push({ text: '-'.repeat(COLUMNS), bold: false, size: 'normal', inverse: false, align: 'left' });
    else if (block.kind === 'feed') for (let i = 0; i < block.lines; i += 1) out.push({ text: '', bold: false, size: 'normal', inverse: false, align: 'left' });
    else {
      const width = widthOf(block);
      for (const line of wrap(block.text, width)) {
        out.push({ text: line, bold: Boolean(block.bold), size: block.size ?? 'normal', inverse: Boolean(block.inverse), align: block.align ?? 'left' });
      }
    }
  }
  return out;
}

/** Los bytes para la impresora: iniciar, PC850, cada bloque, avance y corte. */
export function encode(blocks: Block[]): number[] {
  const bytes: number[] = [ESC, 0x40, ESC, 0x74, 2];
  for (const block of blocks) {
    if (block.kind === 'feed') { bytes.push(ESC, 0x64, Math.max(0, Math.min(block.lines, 10))); continue; }
    if (block.kind === 'rule') { bytes.push(ESC, 0x61, 0, ...encodeText('-'.repeat(COLUMNS)), 0x0a); continue; }
    const width = widthOf(block);
    const size = block.size === 'double' ? 0x11 : block.size === 'tall' ? 0x01 : 0x00;
    bytes.push(ESC, 0x61, block.align === 'center' ? 1 : 0, ESC, 0x45, block.bold ? 1 : 0, GS, 0x21, size, GS, 0x42, block.inverse ? 1 : 0);
    for (const line of wrap(block.text, width)) bytes.push(...encodeText(line), 0x0a);
    bytes.push(GS, 0x21, 0, ESC, 0x45, 0, GS, 0x42, 0);
  }
  // Avance para que lo impreso salga de la tapa y corte parcial, si tiene cortador.
  bytes.push(ESC, 0x61, 0, ESC, 0x64, 4, GS, 0x56, 66, 0);
  return bytes;
}

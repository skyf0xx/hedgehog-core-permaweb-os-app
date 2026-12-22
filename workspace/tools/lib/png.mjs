// Placeholder brand images, drawn with no dependency: the favicon.ico and
// apple-touch icon of the shell layer, and the 1200×630 share card. Output is
// deterministic. The share card carries a tEXt chunk that `check ship` rejects,
// so a placeholder never ships by accident.
import zlib from "node:zlib";

export const PLACEHOLDER_KEY = "pw-placeholder";
export const DEFAULT_ACCENT = "#6b3fd4";

// 5×7 glyphs, one row per comma-separated group, left pixel first.
const GLYPHS = Object.fromEntries(
  Object.entries({
    A: "01110,10001,10001,11111,10001,10001,10001", B: "11110,10001,10001,11110,10001,10001,11110",
    C: "01110,10001,10000,10000,10000,10001,01110", D: "11110,10001,10001,10001,10001,10001,11110",
    E: "11111,10000,10000,11110,10000,10000,11111", F: "11111,10000,10000,11110,10000,10000,10000",
    G: "01110,10001,10000,10111,10001,10001,01111", H: "10001,10001,10001,11111,10001,10001,10001",
    I: "01110,00100,00100,00100,00100,00100,01110", J: "00111,00010,00010,00010,00010,10010,01100",
    K: "10001,10010,10100,11000,10100,10010,10001", L: "10000,10000,10000,10000,10000,10000,11111",
    M: "10001,11011,10101,10101,10001,10001,10001", N: "10001,11001,10101,10011,10001,10001,10001",
    O: "01110,10001,10001,10001,10001,10001,01110", P: "11110,10001,10001,11110,10000,10000,10000",
    Q: "01110,10001,10001,10001,10101,10010,01101", R: "11110,10001,10001,11110,10100,10010,10001",
    S: "01111,10000,10000,01110,00001,00001,11110", T: "11111,00100,00100,00100,00100,00100,00100",
    U: "10001,10001,10001,10001,10001,10001,01110", V: "10001,10001,10001,10001,10001,01010,00100",
    W: "10001,10001,10001,10101,10101,11011,10001", X: "10001,10001,01010,00100,01010,10001,10001",
    Y: "10001,10001,01010,00100,00100,00100,00100", Z: "11111,00001,00010,00100,01000,10000,11111",
    0: "01110,10001,10011,10101,11001,10001,01110", 1: "00100,01100,00100,00100,00100,00100,01110",
    2: "01110,10001,00001,00010,00100,01000,11111", 3: "11110,00001,00001,01110,00001,00001,11110",
    4: "00010,00110,01010,10010,11111,00010,00010", 5: "11111,10000,11110,00001,00001,10001,01110",
    6: "00110,01000,10000,11110,10001,10001,01110", 7: "11111,00001,00010,00100,01000,01000,01000",
    8: "01110,10001,10001,01110,10001,10001,01110", 9: "01110,10001,10001,01111,00001,00010,01100",
    ".": "00000,00000,00000,00000,00000,01100,01100", ",": "00000,00000,00000,00000,01100,00100,01000",
    "-": "00000,00000,00000,11111,00000,00000,00000", "'": "01100,00100,01000,00000,00000,00000,00000",
    "!": "00100,00100,00100,00100,00100,00000,00100", "?": "01110,10001,00001,00010,00100,00000,00100",
    ":": "00000,01100,01100,00000,01100,01100,00000", "&": "01100,10010,10100,01000,10101,10010,01101",
    "+": "00000,00100,00100,11111,00100,00100,00000", "/": "00001,00001,00010,00100,01000,10000,10000",
    "(": "00010,00100,01000,01000,01000,00100,00010", ")": "01000,00100,00010,00010,00010,00100,01000",
  }).map(([ch, rows]) => [ch, rows.split(",")]),
);

const CELL = 6;
const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
export const textWidth = (text, scale) => Math.max(0, text.length * CELL - 1) * scale;

export function hex(color) {
  const m = /^#?([0-9a-f]{6})$/i.exec(color ?? "");
  if (!m) throw new Error(`color must be #rrggbb, got "${color}"`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export class Canvas {
  constructor(width, height, background) {
    this.width = width;
    this.height = height;
    this.px = Buffer.alloc(width * height * 3);
    this.rect(0, 0, width, height, background);
  }
  rect(x, y, w, h, [r, g, b]) {
    for (let j = Math.max(0, y); j < Math.min(this.height, y + h); j++)
      for (let i = Math.max(0, x); i < Math.min(this.width, x + w); i++) {
        const o = (j * this.width + i) * 3;
        this.px[o] = r; this.px[o + 1] = g; this.px[o + 2] = b;
      }
  }
  text(str, x, y, scale, color) {
    [...fold(str)].forEach((ch, k) => {
      const glyph = GLYPHS[ch];
      if (!glyph) return;
      glyph.forEach((row, j) =>
        [...row].forEach((bit, i) => bit === "1" && this.rect(x + (k * CELL + i) * scale, y + j * scale, scale, scale, color)),
      );
    });
  }
}

// Lines of at most `max` characters, split at spaces; a word longer than `max` is cut.
export function wrap(text, max, maxLines = Infinity) {
  const lines = [];
  let line = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > max) {
      if (line) lines.push(line), (line = "");
      lines.push(word.slice(0, max));
      word = word.slice(max);
    }
    if (line && line.length + 1 + word.length > max) lines.push(line), (line = word);
    else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const room = kept[maxLines - 1].slice(0, Math.max(0, max - 3));
    kept[maxLines - 1] = `${(room.includes(" ") && room.length < kept[maxLines - 1].length ? room.slice(0, room.lastIndexOf(" ")) : room).trimEnd()}...`;
    return kept;
  }
  return lines;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

export function encodePng(canvas, { text = {} } = {}) {
  const { width, height, px } = canvas;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) px.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    ...Object.entries(text).map(([k, v]) => chunk("tEXt", Buffer.from(`${k}\0${v}`, "latin1"))),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const isPlaceholder = (png) => png.includes(Buffer.from(`tEXt${PLACEHOLDER_KEY}\0`, "latin1"));

export const initials = (name) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => fold(w)[0] ?? "").join("") || "A";

// A square tile: the app's initials, white on the accent, full bleed (iOS rounds the corners itself).
export function iconPng(size, name, accent = DEFAULT_ACCENT) {
  const c = new Canvas(size, size, hex(accent));
  const mark = initials(name);
  const s = Math.max(1, Math.min(Math.floor((size * 0.62) / textWidth(mark, 1)), Math.floor((size * 0.62) / 7)));
  c.text(mark, Math.round((size - textWidth(mark, s)) / 2), Math.round((size - 7 * s) / 2), s, [255, 255, 255]);
  return encodePng(c);
}

// ICO with PNG entries, one per size.
export function icoFile(sizes, name, accent) {
  const images = sizes.map((s) => iconPng(s, name, accent));
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach((img, i) => {
    const o = 6 + 16 * i;
    head[o] = sizes[i] % 256;
    head[o + 1] = sizes[i] % 256;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(24, o + 6);
    head.writeUInt32LE(img.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += img.length;
  });
  return Buffer.concat([head, ...images]);
}

// The 1200×630 share card: the name in large type and the description under it.
export function shareCardPng(name, description = "", accent = DEFAULT_ACCENT) {
  const W = 1200, H = 630, M = 80, inner = W - 2 * M;
  const c = new Canvas(W, H, hex(accent));
  const white = [255, 255, 255];
  const soft = [236, 230, 252];
  let scale = 14, lines = [];
  for (; scale >= 6; scale--) {
    lines = wrap(name, Math.floor(inner / (CELL * scale)), 2);
    if (lines.length <= 2 && lines.every((l) => textWidth(l, scale) <= inner) && !lines.at(-1).endsWith("...")) break;
  }
  const top = lines.length === 1 ? 190 : 120;
  lines.forEach((line, i) => c.text(line, M, top + i * 9 * scale, scale, white));
  const dscale = 5;
  const body = wrap(description, Math.floor(inner / (CELL * dscale)), 3);
  const bodyTop = top + lines.length * 9 * scale + 30;
  body.forEach((line, i) => c.text(line, M, bodyTop + i * 10 * dscale, dscale, soft));
  c.rect(M, H - 70, 120, 8, white);
  return encodePng(c, { text: { [PLACEHOLDER_KEY]: "generated placeholder: replace before shipping" } });
}

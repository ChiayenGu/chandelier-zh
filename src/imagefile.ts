// Colour mode of an image file from its header (linked images in a CMYK document: RGB ones are a print issue).
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';

export type ColorMode = 'rgb' | 'cmyk' | 'gray' | 'indexed' | 'unknown';

function head(path: string, n: number): Buffer {
  const fd = openSync(path, 'r');
  try { const b = Buffer.alloc(n); const got = readSync(fd, b, 0, n, 0); return b.subarray(0, got); } finally { closeSync(fd); }
}

function readAt(path: string, pos: number, n: number): Buffer {
  const fd = openSync(path, 'r');
  try { const size = fstatSync(fd).size; n = Math.max(0, Math.min(n, size - pos)); const b = Buffer.alloc(n); const got = readSync(fd, b, 0, n, pos); return b.subarray(0, got); } finally { closeSync(fd); }
}

/** TIFF: byte order and the first IFD's entries {tag → [type, count, value/offset field]}. */
function tiffIfd(path: string): { le: boolean; tags: Map<number, { type: number; count: number; raw: Buffer }> } | null {
  const h = head(path, 8);
  if (h.length < 8) return null;
  const sig = h.toString('latin1', 0, 4), le = sig === 'II*\0';
  if (!le && sig !== 'MM\0*') return null;
  const u16 = (b: Buffer, o: number) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)), u32 = (b: Buffer, o: number) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));
  const at = u32(h, 4), cnt = readAt(path, at, 2);
  if (cnt.length < 2) return null;
  const n = u16(cnt, 0), ents = readAt(path, at + 2, n * 12), tags = new Map<number, { type: number; count: number; raw: Buffer }>();
  for (let i = 0; i + 12 <= ents.length; i += 12) {
    const e = ents.subarray(i, i + 12);
    tags.set(u16(e, 0), { type: u16(e, 2), count: u32(e, 4), raw: e.subarray(8, 12) });
  }
  return { le, tags };
}

/** The ICC profile embedded in a JPEG (APP2 ICC_PROFILE chunks), TIFF (tag 34675) or PSD (resource 1039), or null. */
export function embeddedIcc(path: string): Buffer | null {
  const b = head(path, 1024 * 1024);
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    const parts: [number, Buffer][] = [];
    let i = 2;
    while (i + 4 < b.length && b[i] === 0xff) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m === 0xda) break; // image data starts
      if (m === 0xe2 && b.toString('latin1', i + 4, i + 16) === 'ICC_PROFILE\0') parts.push([b[i + 16], b.subarray(i + 18, i + 2 + len)]);
      i += 2 + len;
    }
    return parts.length ? Buffer.concat(parts.sort((x, y) => x[0] - y[0]).map((p) => p[1])) : null;
  }
  if (b.length > 26 && b.toString('latin1', 0, 4) === '8BPS') {
    const cm = b.readUInt32BE(26), resAt = 30 + cm, resLen = readAt(path, resAt, 4).readUInt32BE(0);
    const r = readAt(path, resAt + 4, resLen);
    for (let i = 0; i + 12 <= r.length;) {
      if (r.toString('latin1', i, i + 4) !== '8BIM') break;
      const id = r.readUInt16BE(i + 4), nl = r[i + 6], nameLen = (nl + 1) % 2 ? nl + 2 : nl + 1, sizeAt = i + 6 + nameLen, size = r.readUInt32BE(sizeAt);
      if (id === 0x040f) return r.subarray(sizeAt + 4, sizeAt + 4 + size);
      i = sizeAt + 4 + size + (size % 2);
    }
    return null;
  }
  const t = tiffIfd(path);
  if (t) {
    const e = t.tags.get(34675);
    if (!e) return null;
    const off = t.le ? e.raw.readUInt32LE(0) : e.raw.readUInt32BE(0);
    return e.count <= 4 ? e.raw.subarray(0, e.count) : readAt(path, off, e.count);
  }
  return null;
}

export function imageColorMode(path: string): ColorMode {
  // TIFF: PhotometricInterpretation (0/1 gray, 2 RGB, 3 indexed, 5 separated = CMYK)
  const t = tiffIfd(path);
  if (t) {
    const e = t.tags.get(262);
    if (!e) return 'unknown';
    const v = t.le ? e.raw.readUInt16LE(0) : e.raw.readUInt16BE(0);
    return ({ 0: 'gray', 1: 'gray', 2: 'rgb', 3: 'indexed', 5: 'cmyk' } as Record<number, ColorMode>)[v] ?? 'unknown';
  }
  const b = head(path, 256 * 1024);
  // PNG: IHDR colour type at byte 25 (0 gray, 2 RGB, 3 indexed, 4 gray+alpha, 6 RGBA)
  if (b.length > 26 && b.readUInt32BE(0) === 0x89504e47) return ({ 0: 'gray', 2: 'rgb', 3: 'indexed', 4: 'gray', 6: 'rgb' } as Record<number, ColorMode>)[b[25]] ?? 'unknown';
  // PSD: "8BPS", colour mode (uint16) at byte 24 (1 gray, 2 indexed, 3 RGB, 4 CMYK)
  if (b.length > 26 && b.toString('latin1', 0, 4) === '8BPS') return ({ 1: 'gray', 2: 'indexed', 3: 'rgb', 4: 'cmyk' } as Record<number, ColorMode>)[b.readUInt16BE(24)] ?? 'unknown';
  // JPEG: component count in the first SOFn segment (1 gray, 3 RGB/YCbCr, 4 CMYK/YCCK)
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ({ 1: 'gray', 3: 'rgb', 4: 'cmyk' } as Record<number, ColorMode>)[b[i + 9]] ?? 'unknown';
      i += 2 + len;
    }
  }
  return 'unknown';
}

/** Resolution the file states (PNG pHYs in pixels per metre, JPEG JFIF density), or null. */
export function imagePpi(path: string): number | null {
  const b = head(path, 64 * 1024);
  if (b.length > 8 && b.readUInt32BE(0) === 0x89504e47) {
    for (let i = 8; i + 12 <= b.length;) {
      const len = b.readUInt32BE(i), kind = b.toString('latin1', i + 4, i + 8);
      if (kind === 'pHYs' && i + 17 <= b.length) return b[i + 16] === 1 ? Math.round(b.readUInt32BE(i + 8) * 0.0254) : null;
      if (kind === 'IDAT' || kind === 'IEND') return null;
      i += 12 + len;
    }
    return null;
  }
  // JFIF APP0: units (1 dpi, 2 dots per cm), Xdensity
  if (b.length > 18 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[3] === 0xe0 && b.toString('latin1', 6, 10) === 'JFIF') {
    const u = b[13], d = b.readUInt16BE(14);
    return u === 1 && d > 1 ? d : u === 2 && d > 1 ? Math.round(d * 2.54) : null;
  }
  return null;
}

/** An uncompressed 8-bit CMYK TIFF (Illustrator's export, LZW off) split into its four plates (0 = no ink, 255 = solid). */
export function readCmykTiff(path: string): { w: number; h: number; plates: Uint8Array[] } {
  const t = tiffIfd(path);
  if (!t) throw new Error('not a TIFF');
  const g = (tag: number) => t.tags.get(tag);
  const num = (e: { type: number; raw: Buffer } | undefined) => (!e ? 0 : e.type === 3 ? (t.le ? e.raw.readUInt16LE(0) : e.raw.readUInt16BE(0)) : (t.le ? e.raw.readUInt32LE(0) : e.raw.readUInt32BE(0)));
  const w = num(g(256)), h = num(g(257)), spp = num(g(277)) || 1;
  if (num(g(262)) !== 5 || spp < 4) throw new Error('not a CMYK TIFF');
  if ((num(g(259)) || 1) !== 1) throw new Error('compressed TIFF (export with LZW off)');
  if ((num(g(284)) || 1) !== 1) throw new Error('planar TIFF not supported');
  const list = (e: { type: number; count: number; raw: Buffer }) => {
    const size = e.type === 3 ? 2 : 4;
    const buf = e.count * size <= 4 ? e.raw : readAt(path, t.le ? e.raw.readUInt32LE(0) : e.raw.readUInt32BE(0), e.count * size);
    return Array.from({ length: e.count }, (_, i) => (size === 2 ? (t.le ? buf.readUInt16LE(i * 2) : buf.readUInt16BE(i * 2)) : (t.le ? buf.readUInt32LE(i * 4) : buf.readUInt32BE(i * 4))));
  };
  const offs = list(g(273)!), counts = list(g(279)!);
  const data = Buffer.concat(offs.map((o, i) => readAt(path, o, counts[i])));
  const n = w * h, plates = [0, 1, 2, 3].map(() => new Uint8Array(n));
  for (let i = 0; i < n && (i + 1) * spp <= data.length; i++) for (let c = 0; c < 4; c++) plates[c][i] = data[i * spp + c];
  return { w, h, plates };
}

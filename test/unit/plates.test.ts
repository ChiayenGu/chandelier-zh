// preview {plate}: the CMYK TIFF reader (Illustrator's uncompressed export), several strips, either byte order.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCmykTiff } from '../../src/imagefile.js';

function cmykTiff(w: number, h: number, px: (x: number, y: number) => number[], le: boolean): string {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(px(x, y), (y * w + x) * 4);
  const rowsPer = 1, strips = h, stripLen = w * 4;
  const entries: [number, number, number, number][] = [[256, 3, 1, w], [257, 3, 1, h], [259, 3, 1, 1], [262, 3, 1, 5], [273, 4, strips, 0], [277, 3, 1, 4], [278, 3, 1, rowsPer], [279, 4, strips, 0]];
  const ifd = 8, arrays = ifd + 2 + entries.length * 12 + 4, offsAt = arrays, countsAt = arrays + strips * 4, dataAt = countsAt + strips * 4;
  const b = Buffer.alloc(dataAt + data.length);
  const w16 = (v: number, o: number) => (le ? b.writeUInt16LE(v, o) : b.writeUInt16BE(v, o)), w32 = (v: number, o: number) => (le ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o));
  b.write(le ? 'II*\0' : 'MM\0*', 0, 'latin1'); w32(ifd, 4); w16(entries.length, ifd);
  entries.forEach(([tag, type, count, v], i) => {
    const o = ifd + 2 + i * 12; w16(tag, o); w16(type, o + 2); w32(count, o + 4);
    if (tag === 273) w32(offsAt, o + 8); else if (tag === 279) w32(countsAt, o + 8); else w16(v, o + 8);
  });
  for (let s = 0; s < strips; s++) { w32(dataAt + s * stripLen, offsAt + s * 4); w32(stripLen, countsAt + s * 4); }
  data.copy(b, dataAt);
  const f = join(mkdtempSync(join(tmpdir(), 'aia-plates-')), 'p.tif');
  writeFileSync(f, b);
  return f;
}

describe('readCmykTiff', () => {
  for (const le of [true, false]) it(le ? 'little-endian' : 'big-endian', () => {
    const f = cmykTiff(4, 3, (x, y) => [x === 0 ? 255 : 0, y * 100, 7, x * y], le);
    const r = readCmykTiff(f);
    expect([r.w, r.h]).toEqual([4, 3]);
    expect(Array.from(r.plates[0])).toEqual([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]);
    expect(r.plates[1][2 * 4 + 3]).toBe(200);
    expect(r.plates[3][2 * 4 + 3]).toBe(6);
  });
});

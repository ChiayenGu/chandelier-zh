// Embedded ICC profiles and colour modes of linked images (preflight image_profile, rgb_in_cmyk for TIFF): synthetic
// JPEG, TIFF and PSD files with a minimal ICC profile.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { embeddedIcc, imageColorMode } from '../../src/imagefile.js';
import { iccInfo } from '../../src/icc.js';

const dir = mkdtempSync(join(tmpdir(), 'aia-icc-'));

/** A minimal ICC profile: 128-byte header ("acsp", CMYK, prtr), one 'desc' tag (v2 ASCII). */
function icc(name: string): Buffer {
  const text = Buffer.from(name + '\0', 'latin1');
  const desc = Buffer.alloc(12 + text.length);
  desc.write('desc', 0, 'latin1'); desc.writeUInt32BE(text.length, 8); text.copy(desc, 12);
  const b = Buffer.alloc(132 + 12 + desc.length);
  b.writeUInt32BE(b.length, 0); b.write('prtr', 12, 'latin1'); b.write('CMYK', 16, 'latin1'); b.write('acsp', 36, 'latin1');
  b.writeUInt32BE(1, 128); b.write('desc', 132, 'latin1'); b.writeUInt32BE(144, 136); b.writeUInt32BE(desc.length, 140);
  desc.copy(b, 144);
  return b;
}

function jpeg(profile: Buffer): string {
  const half = Math.ceil(profile.length / 2), parts = [profile.subarray(0, half), profile.subarray(half)];
  const app2 = parts.map((p, i) => { const h = Buffer.alloc(18); h[0] = 0xff; h[1] = 0xe2; h.writeUInt16BE(16 + p.length, 2); h.write('ICC_PROFILE\0', 4, 'latin1'); h[16] = i + 1; h[17] = 2; return Buffer.concat([h, p]); });
  const sof = Buffer.from([0xff, 0xc0, 0, 20, 8, 0, 1, 0, 1, 4, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 4, 0x11, 0]);
  const f = join(dir, 'x.jpg');
  // the second chunk first: chunks are joined by sequence number, not file order
  writeFileSync(f, Buffer.concat([Buffer.from([0xff, 0xd8]), app2[1], app2[0], sof, Buffer.from([0xff, 0xd9])]));
  return f;
}

function tiff(profile: Buffer, photometric: number, le = true): string {
  const entries: [number, number, number, number][] = [[256, 3, 1, 1], [257, 3, 1, 1], [262, 3, 1, photometric], [34675, 7, profile.length, 0]];
  const ifdAt = 8, dataAt = ifdAt + 2 + entries.length * 12 + 4;
  const b = Buffer.alloc(dataAt + profile.length);
  const w16 = (v: number, o: number) => (le ? b.writeUInt16LE(v, o) : b.writeUInt16BE(v, o)), w32 = (v: number, o: number) => (le ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o));
  b.write(le ? 'II*\0' : 'MM\0*', 0, 'latin1'); w32(ifdAt, 4); w16(entries.length, ifdAt);
  entries.forEach(([tag, type, count, value], i) => {
    const o = ifdAt + 2 + i * 12; w16(tag, o); w16(type, o + 2); w32(count, o + 4);
    if (tag === 34675) w32(dataAt, o + 8); else w16(value, o + 8);
  });
  profile.copy(b, dataAt);
  const f = join(dir, `x-${photometric}-${le ? 'le' : 'be'}.tif`);
  writeFileSync(f, b);
  return f;
}

function psd(profile: Buffer): string {
  const head = Buffer.alloc(26); head.write('8BPS', 0, 'latin1'); head.writeUInt16BE(1, 4); head.writeUInt16BE(4, 12); head.writeUInt16BE(4, 24);
  const other = Buffer.alloc(12); other.write('8BIM', 0, 'latin1'); other.writeUInt16BE(0x03ed, 4); other.writeUInt32BE(0, 8); // empty name (2 bytes), size 0
  const res = Buffer.alloc(12); res.write('8BIM', 0, 'latin1'); res.writeUInt16BE(0x040f, 4); res.writeUInt32BE(profile.length, 8);
  const pad = profile.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0);
  const resources = Buffer.concat([other, res, profile, pad]);
  const len = Buffer.alloc(4); len.writeUInt32BE(resources.length, 0);
  const f = join(dir, 'x.psd');
  writeFileSync(f, Buffer.concat([head, Buffer.alloc(4), len, resources]));
  return f;
}

describe('embedded ICC profiles', () => {
  const p = icc('U.S. Web Coated (SWOP) v2');
  it('JPEG: APP2 chunks joined in sequence order', () => {
    const f = jpeg(p);
    expect(imageColorMode(f)).toBe('cmyk');
    expect(iccInfo(embeddedIcc(f)!)?.name).toBe('U.S. Web Coated (SWOP) v2');
  });
  it('TIFF: tag 34675, either byte order; PhotometricInterpretation gives the colour mode', () => {
    expect(iccInfo(embeddedIcc(tiff(p, 5))!)?.name).toBe('U.S. Web Coated (SWOP) v2');
    expect(iccInfo(embeddedIcc(tiff(p, 5, false))!)?.name).toBe('U.S. Web Coated (SWOP) v2');
    expect(imageColorMode(tiff(p, 5))).toBe('cmyk');
    expect(imageColorMode(tiff(p, 2, false))).toBe('rgb');
  });
  it('PSD: image resource 1039 after other resources', () => {
    const f = psd(p);
    expect(imageColorMode(f)).toBe('cmyk');
    expect(iccInfo(embeddedIcc(f)!)?.name).toBe('U.S. Web Coated (SWOP) v2');
  });
});

// Barcode recipe (EAN-13 / UPC-A / QR encoders, run in node with matrix_only) and the preflight `barcode` helpers.
// The pinned outputs were decoded by Apple Vision on 2026-12-05 (test/live-barcode.mjs decodes the Illustrator export).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadRuntime } from './shim.mjs';

const src = readFileSync(new URL('../../src/recipes/barcode.jsx', import.meta.url), 'utf8');
const recipe = (args: object) => new Function('AIA', 'a', 'return (function(){' + src + '}).apply(null, [a]);')({}, { ...args, matrix_only: true });
const sha = (rows: string[]) => createHash('sha1').update(rows.join('\n')).digest('hex').slice(0, 12);

describe('barcode recipe encoders', () => {
  it('EAN-13: check digit added, bars per GS1', () => {
    const r = recipe({ type: 'ean13', data: '400638133393' });
    expect(r.digits).toBe('4006381333931');
    expect(r.bits).toHaveLength(95);
    expect(r.bits.slice(0, 3)).toBe('101');
    expect(r.bits.slice(45, 50)).toBe('01010');
    expect(() => recipe({ type: 'ean13', data: '4006381333932' })).toThrow(/check digit should be 1/);
  });
  it('UPC-A is EAN-13 with a leading 0', () => {
    expect(recipe({ type: 'upca', data: '03600029145' }).digits).toBe('0036000291452');
  });
  it('QR: version and mask chosen as before (decoded by a real scanner)', () => {
    const cases: [object, number][] = [
      [{ data: 'https://example.com' }, 2],
      [{ data: 'Hello, world! Привіт 123', ecc: 'H' }, 4],
      [{ data: 'A'.repeat(150), ecc: 'L' }, 7],
    ];
    for (const [args, ver] of cases) {
      const r = recipe({ type: 'qr', ...args });
      expect(r.version).toBe(ver);
      expect(r.rows).toHaveLength(ver * 4 + 17);
      // finder pattern top-left
      expect(r.rows[0].slice(0, 7)).toBe('1111111');
      expect(r.rows[2].slice(0, 7)).toBe('1011101');
    }
    expect(sha(recipe({ type: 'qr', data: 'https://example.com' }).rows)).toBe('4fb76f1224a1');
    expect(() => recipe({ type: 'qr', data: 'x'.repeat(400) })).toThrow(/too long/);
  });
});

describe('preflight barcode helpers', () => {
  const { A } = loadRuntime();
  it('names', () => {
    expect(A.codeKind('qr https://x')).toBe('qr');
    expect(A.codeKind('Barcode 400')).toBe('barcode');
    expect(A.codeKind('QR-code')).toBe('qr');
    expect(A.codeKind('qrstuff')).toBe(null);
  });
  it('bar inks', () => {
    const cmyk = (c: number, m: number, y: number, k: number) => ({ typename: 'CMYKColor', cyan: c, magenta: m, yellow: y, black: k });
    expect(A.codeInk(cmyk(0, 0, 0, 100))).toBe(null);
    expect(A.codeInk(cmyk(100, 70, 0, 0))).toMatch(/2 inks/); // two plates: misregistration blurs the bars
    expect(A.codeInk(cmyk(0, 100, 0, 0))).toMatch(/red light/);
    expect(A.codeInk(cmyk(60, 50, 50, 100))).toMatch(/4 inks/);
    expect(A.codeInk({ typename: 'RGBColor', red: 230, green: 20, blue: 20 })).toMatch(/red light/);
  });
});

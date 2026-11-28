import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/scene/analyze.js';
import { summary } from '../../src/scene/summary.js';
import { blur, creasePieces } from '../../src/scene/soft.js';
import { paint, rect, ellipse, jpegRoundTrip, type RGB } from './scene-fixtures.js';
import type { Img } from '../../src/image.js';

const P = { image: 'x', colors: 16, minDe: 6, detail: 'normal' as const, maxPx: 1000 };

/** two shaded "petals" side by side on white: each light on its outer side and darker towards the other, so the shared
 * border is a dark crease; the colour bands of the shading are strips that run across the crease into the other petal */
function petals(noise = 0): Img {
  const W = 320, H = 200, rgb = new Uint8Array(W * H * 3).fill(255);
  const c = [[110, 100], [210, 100]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = c.map(([cx, cy]) => Math.hypot((x - cx) / 62, (y - cy) / 80));
    const k = d[0] < d[1] ? 0 : 1;
    if (d[k] > 1) continue;
    const f = 0.15 + 0.85 * Math.min(1, Math.abs(x - 160) / 110); // light at the outer side → dark at the crease (x 160)
    rgb.set([Math.round(20 + 50 * f), Math.round(70 + 110 * f), Math.round(30 + 50 * f)], (y * W + x) * 3);
  }
  let img: Img = { w: W, h: H, rgb };
  if (noise) {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
    for (let i = 0; i < rgb.length; i++) if (rgb[i] !== 255) rgb[i] = Math.max(0, Math.min(255, Math.round(rgb[i] + rnd() * noise * 3.4)));
    img = jpegRoundTrip(img, 80);
  }
  return img;
}

describe('soft-shaded areas cut along creases (F38)', () => {
  it('watershed: a valley deeper than the depth splits two hills; a bump on a slope does not', () => {
    const w = 100, h = 20, L = new Float32Array(w * h), map = new Int32Array(w * h);
    // two hills (peaks 60 at x 25 and x 75) with a valley of 40 between them, and a 2-unit bump on the left slope
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * w + x] = 60 - 0.8 * Math.min(Math.abs(x - 25), Math.abs(x - 75)) + (x >= 8 && x <= 10 ? 2 : 0);
    const { piece, count } = creasePieces(map, L, w, h, [0], 10, 4, 0);
    expect(count).toBe(2);
    expect(piece[10 * w + 20]).not.toBe(piece[10 * w + 80]);
    expect(piece[10 * w + 9]).toBe(piece[10 * w + 25]);
    // the cut lies at the valley (x 50 ± 1)
    let cut = -1;
    for (let x = 1; x < w; x++) if (piece[10 * w + x] !== piece[10 * w + x - 1]) cut = x;
    expect(Math.abs(cut - 50)).toBeLessThanOrEqual(1);
  });

  it('blur keeps a constant plane and the mean', () => {
    const w = 30, h = 30, v = new Float32Array(w * h).fill(42);
    for (const x of blur(v, w, h, 1.5)) expect(Math.abs(x - 42)).toBeLessThan(1e-4);
  });

  for (const noise of [0, 3]) it(`two shaded petals (noise σ ${noise}): one gradient piece each, split at the crease`, () => {
    const s = analyze(petals(noise), { ...P, photo: false }, { dir: '/tmp', path: 'x' });
    expect(s.soft?.length ?? 0).toBeGreaterThanOrEqual(2);
    const at = (x: number, y: number) => s.seg.map[y * s.work.w + x];
    // each petal's middle is a soft piece with a gradient; the two middles are different pieces
    const a = at(110, 100), b = at(210, 100);
    expect(s.soft).toContain(a);
    expect(s.soft).toContain(b);
    expect(a).not.toBe(b);
    expect(s.meta[a].ramp && s.meta[b].ramp).toBe(true);
    // a petal is one piece from its middle out to its rim (not ring bands)
    expect(at(80, 100)).toBe(a);
    expect(at(110, 50)).toBe(a);
    expect(at(240, 100)).toBe(b);
    // without the split the same image is rings of flat bands
    const off = analyze(petals(noise), { ...P, photo: false, soft: false }, { dir: '/tmp', path: 'x' });
    expect(off.seg.map[100 * off.work.w + 110]).not.toBe(off.seg.map[100 * off.work.w + 80]);
    expect(summary(s)).toMatch(/soft shading/);
    // no merge hint between two pieces cut apart at a crease
    expect(summary(s)).not.toMatch(new RegExp(`merge r(${a}|${b}) r(${a}|${b}) `));
  });

  it('flat inks with JPEG noise and a photo are left alone', () => {
    const flat = jpegRoundTrip(paint(300, 200, [rect(20, 20, 120, 160, [200, 40, 40]), ellipse(220, 100, 60, 70, [240, 220, 30] as RGB), rect(150, 20, 10, 160, [190, 45, 40])], { noise: 2 }), 70);
    expect(analyze(flat, P, { dir: '/tmp', path: 'x' }).soft).toBeUndefined();
    expect(analyze(petals(3), { ...P, photo: true }, { dir: '/tmp', path: 'x' }).soft).toBeUndefined();
  });
});

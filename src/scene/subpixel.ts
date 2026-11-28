// scene analyze, step 5b (P2, 2026-11-28): sub-pixel edge positions. A planar-map edge runs along pixel cracks, so every
// anti-aliased pixel went wholly to one side; the artwork's edge lies inside that pixel, where its colour is the
// coverage-weighted mix of the two inks. Across each crack point we sample the unsmoothed image (bilinear, ±1.5 px
// along the normal), project the colours onto the line between the two regions' inks, and move the point to where the
// mix crosses one half. Offsets are smoothed along the edge (JPEG noise) and capped at 1 px; junction vertices stay,
// so the edges still meet. Measured against the clean originals of PerfectVector's benchmark (perfectvector.md § 6).
import type { Img } from '../image.js';
import type { Edge, PlanarMap } from './planar.js';

export interface SubpixelOpts {
  /** largest move (px) */
  cap?: number;
  /** how far across the edge to look (px) */
  reach?: number;
  /** two inks closer than this (RGB distance) give no usable profile */
  minContrast?: number;
}

/** colour at (x, y) in pixel-edge coordinates (pixel centres at +0.5), bilinear, clamped to the image */
function sample(img: Img, x: number, y: number, out: number[]): number[] {
  const { w, h, rgb } = img, fx = Math.max(0, Math.min(w - 1, x - 0.5)), fy = Math.max(0, Math.min(h - 1, y - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
  for (let k = 0; k < 3; k++) {
    const a = rgb[(y0 * w + x0) * 3 + k], b = rgb[(y0 * w + x1) * 3 + k], c = rgb[(y1 * w + x0) * 3 + k], d = rgb[(y1 * w + x1) * 3 + k];
    out[k] = (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay;
  }
  return out;
}

/** signed offsets (px, along the left normal) of one edge's points; NaN where the profile gives no answer */
export function edgeOffsets(e: Edge, img: Img, cl: number[], cr: number[], o: SubpixelOpts = {}): number[] {
  const p = e.pts, n = p.length, reach = o.reach ?? 1.5, step = 0.25;
  const v = [cl[0] - cr[0], cl[1] - cr[1], cl[2] - cr[2]], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const out = new Array<number>(n).fill(NaN), c = [0, 0, 0];
  if (vv < (o.minContrast ?? 40) ** 2) return out;
  const at = (i: number) => p[e.closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n; i++) {
    if (!e.closed && (i === 0 || i === n - 1)) continue; // junction vertices are shared: they stay
    const a = at(i - 2), b = at(i + 2), tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty);
    if (!tl) continue;
    // left of the direction of travel (y down): moving +x, left is −y
    const nx = ty / tl, ny = -tx / tl;
    let prevS = -reach, prevT = NaN, best = NaN;
    for (let s = -reach; s <= reach + 1e-9; s += step) {
      sample(img, p[i][0] + nx * s, p[i][1] + ny * s, c);
      // 0 on the right ink, 1 on the left one
      const t = ((c[0] - cr[0]) * v[0] + (c[1] - cr[1]) * v[1] + (c[2] - cr[2]) * v[2]) / vv;
      if (!Number.isNaN(prevT) && (prevT - 0.5) * (t - 0.5) <= 0 && t !== prevT) {
        const x = prevS + ((0.5 - prevT) / (t - prevT)) * (s - prevS);
        if (Number.isNaN(best) || Math.abs(x) < Math.abs(best)) best = x;
      }
      prevS = s; prevT = t;
    }
    out[i] = best;
  }
  return out;
}

/** smooth offsets along the edge: median of ±2, then mean of ±3, NaNs skipped; capped */
function smoothOffsets(off: number[], closed: boolean, cap: number): number[] {
  const n = off.length, at = (i: number) => (closed ? off[((i % n) + n) % n] : i < 0 || i >= n ? NaN : off[i]);
  const med = off.map((_, i) => {
    const w: number[] = [];
    for (let k = -2; k <= 2; k++) { const x = at(i + k); if (!Number.isNaN(x)) w.push(x); }
    if (w.length < 3) return NaN;
    w.sort((a, b) => a - b);
    return w[w.length >> 1];
  });
  return med.map((_, i) => {
    let s = 0, c = 0;
    for (let k = -3; k <= 3; k++) { const j = closed ? ((i + k) % n + n) % n : i + k; if (j < 0 || j >= n) continue; const x = med[j]; if (!Number.isNaN(x)) { s += x; c++; } }
    return c ? Math.max(-cap, Math.min(cap, s / c)) : 0;
  });
}

/** the planar map's edges with their points moved to the sub-pixel edge; colourOf(region) = its ink as RGB, or null
 * when it has no single colour (a gradient, the image outside) — such edges keep their crack points */
export function subpixelEdges(pm: PlanarMap, img: Img, colourOf: (region: number) => number[] | null, o: SubpixelOpts = {}): Edge[] {
  const cap = o.cap ?? 1;
  return pm.edges.map((e) => {
    if (e.left < 0 || e.right < 0 || e.pts.length < 5) return e;
    const cl = colourOf(e.left), cr = colourOf(e.right);
    if (!cl || !cr) return e;
    const off = smoothOffsets(edgeOffsets(e, img, cl, cr, o), e.closed, cap), n = e.pts.length;
    const at = (i: number) => e.pts[e.closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
    const pts = e.pts.map((q, i) => {
      if ((!e.closed && (i === 0 || i === n - 1)) || !off[i]) return q;
      const a = at(i - 2), b = at(i + 2), tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty);
      return tl ? [q[0] + (ty / tl) * off[i], q[1] + (-tx / tl) * off[i]] : q;
    });
    return { ...e, pts };
  });
}

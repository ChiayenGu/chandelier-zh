// scene analyze, step 5b (P2, 2026-11-28): sub-pixel edge positions. A planar-map edge runs along pixel cracks, so every
// anti-aliased pixel went wholly to one side; the artwork's edge lies inside that pixel, where its colour is the
// coverage-weighted mix of the two inks. Across each crack point we sample the unsmoothed image (bilinear, ±1.5 px
// along the normal), project the colours onto the line between the two regions' inks, and move the point to where the
// mix crosses one half. Offsets are smoothed along the edge (JPEG noise) and capped (3 px); junction vertices stay,
// so the edges still meet. 0.8 step 3 (2026-12-02): the search ±1.5 px with a 1 px cap left 5 % of points over 1 px
// off on bakery and fox against the clean original (the crack itself 14–17 %); ±4.5 / 3 px: 1 %, match 98.23 → 98.37 %.
// Measured against the clean originals of PerfectVector's benchmark (perfectvector.md § 6).
import type { Img } from '../image.js';
import type { Edge, PlanarMap } from './planar.js';

export interface SubpixelOpts {
  /** largest move (px) */
  cap?: number;
  /** how far across the edge to look (px) */
  reach?: number;
  /** two inks closer than this (RGB distance) give no usable profile */
  minContrast?: number;
  /** move junctions where three or more edges meet onto their edges' lines (default true) */
  junctions?: boolean;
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
  const p = e.pts, n = p.length, reach = o.reach ?? 4.5, step = 0.25;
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
  const cap = o.cap ?? 3;
  const moved = pm.edges.map((e) => {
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
  return o.junctions === false ? moved : moveJunctions(moved, pm.w, pm.h);
}

/** Tracer item 1 (2026-12-02; Potrace § 2.3.1, Vecto's corner move): a junction where three or more edges meet sits on
 * a pixel corner, so the edges bend into it over their last pixel (steps at the fox's ears, the scarf over the
 * outline). Each incident edge's first points past the junction give a least-squares line; the junction moves to the
 * point nearest all of them (a weak pull to where it was keeps a T, whose two through-edges are one line, in place
 * along that line), at most `cap` px, and every incident edge gets that same point. A junction on the image border
 * stays. */
export function moveJunctions(edges: Edge[], w: number, h: number, cap = 1.5, reach = 10): Edge[] {
  const at = new Map<number, { e: number; start: boolean }[]>();
  for (const e of edges) {
    if (e.closed || e.pts.length < 3) continue;
    for (const [j, start] of [[e.j0, true], [e.j1, false]] as [number, boolean][]) {
      if (j < 0) continue;
      let a = at.get(j);
      if (!a) at.set(j, (a = []));
      a.push({ e: e.id, start });
    }
  }
  const byId = new Map(edges.map((e) => [e.id, e] as const)), to = new Map<number, number[]>();
  for (const [j, list] of at) {
    if (list.length < 3) continue;
    const e0 = byId.get(list[0].e)!, v = list[0].start ? e0.pts[0] : e0.pts[e0.pts.length - 1];
    if (v[0] <= 0 || v[1] <= 0 || v[0] >= w || v[1] >= h) continue;
    // Σ n nᵀ x = Σ n nᵀ a over the incident lines, plus λ (x − v)
    const lam = 0.05;
    let a11 = lam, a12 = 0, a22 = lam, b1 = lam * v[0], b2 = lam * v[1], lines = 0;
    for (const { e: id, start } of list) {
      const e = byId.get(id)!, p = start ? e.pts : [...e.pts].reverse();
      // the points past the junction (not the far end, which is another junction)
      const q = p.slice(1, Math.min(p.length - 1, reach + 1));
      if (q.length < 2) continue;
      let mx = 0, my = 0;
      for (const r of q) { mx += r[0]; my += r[1]; }
      mx /= q.length; my /= q.length;
      let sxx = 0, sxy = 0, syy = 0;
      for (const r of q) { const dx = r[0] - mx, dy = r[1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
      // principal direction; a curved run (no clear direction) gives no line
      const tr = sxx + syy, det = sxx * syy - sxy * sxy, l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det)), l2 = tr - l1;
      if (l1 <= 0 || l2 > 0.15 * l1) continue;
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), nx = -Math.sin(th), ny = Math.cos(th);
      a11 += nx * nx; a12 += nx * ny; a22 += ny * ny;
      const c = nx * mx + ny * my;
      b1 += nx * c; b2 += ny * c; lines++;
    }
    if (lines < 2) continue;
    const D = a11 * a22 - a12 * a12;
    if (Math.abs(D) < 1e-9) continue;
    const x = [(b1 * a22 - b2 * a12) / D, (a11 * b2 - a12 * b1) / D], d = Math.hypot(x[0] - v[0], x[1] - v[1]);
    if (d > 1e-6 && d <= cap) to.set(j, x);
  }
  // a short edge whose two junctions would meet keeps both where they were (it would collapse to a point)
  for (let changed = true; changed; ) {
    changed = false;
    for (const e of edges) {
      if (e.closed || e.j0 < 0 || e.j1 < 0 || !(to.has(e.j0) || to.has(e.j1))) continue;
      const a = to.get(e.j0) ?? e.pts[0], b = to.get(e.j1) ?? e.pts[e.pts.length - 1];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5) { to.delete(e.j0); to.delete(e.j1); changed = true; }
    }
  }
  if (!to.size) return edges;
  return edges.map((e) => {
    if (e.closed) return e;
    const a = to.get(e.j0), b = to.get(e.j1);
    if (!a && !b) return e;
    let pts = e.pts.slice();
    // points the move left behind the junction (or within half a pixel of it) would make the edge double back: a spur
    const trim = (q: number[][], x: number[]) => {
      const far = q[Math.min(q.length - 1, reach)], dx = far[0] - x[0], dy = far[1] - x[1], L = Math.hypot(dx, dy) || 1;
      let k = 1;
      while (k < q.length - 2 && ((q[k][0] - x[0]) * dx + (q[k][1] - x[1]) * dy) / L < 0.5) k++;
      // the point count stays (shapes address an edge's points by index): those points go evenly onto the line from
      // the junction to the first one kept
      const out = q.slice();
      out[0] = x;
      for (let i = 1; i < k; i++) out[i] = [x[0] + ((q[k][0] - x[0]) * i) / k, x[1] + ((q[k][1] - x[1]) * i) / k];
      return out;
    };
    if (a) pts = trim(pts, a);
    if (b) pts = trim(pts.reverse(), b).reverse();
    return { ...e, pts };
  });
}

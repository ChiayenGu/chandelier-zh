// scene: shape models fitted offline (prototype, roadmap "Shape models fitted offline, built once", 2026-11-29). A piece
// a designer would draw as one simple shape — a leaf or lens (two curves to pointed tips: wheat kernels, leaves), a
// constant-width stroke on a centreline (stems), a capsule or rounded rectangle (handles, bands), a straight band with
// cut ends, an ellipse or circle — is fitted as that model to the piece's sub-pixel edge points instead of a free
// outline: fewer anchors, no wobble from the JPEG, no kinks. Each model is fitted by least squares / Nelder–Mead on the
// mean distance from the edge points to the model's outline; the caller scores and picks.
import { bez, type Seg, type P } from '../fitcurve.js';

export type ModelKind = 'circle' | 'ellipse' | 'rect' | 'quad' | 'rounded' | 'capsule' | 'lens' | 'leaf' | 'stroke' | 'band' | 'knob';

export interface Model {
  kind: ModelKind;
  /** closed outline (for a stroke: its outline polygon, for render and scoring) */
  segs: Seg[];
  /** anchors of what the build would write (a stroke: its centreline's) */
  anchors: number;
  /** mean / 95th-percentile distance from the edge points to the outline, px */
  miss: number;
  p95: number;
  /** a stroke: centreline and width */
  stroke?: { segs: Seg[]; width: number };
}

const K = 0.5522847498;
const line = (a: P, b: P): Seg => [a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + (2 * (b[0] - a[0])) / 3, a[1] + (2 * (b[1] - a[1])) / 3], b];
const rotP = (cx: number, cy: number, ang: number) => { const c = Math.cos(ang), s = Math.sin(ang); return (u: number, v: number): P => [cx + u * c - v * s, cy + u * s + v * c]; };

// ---------- outlines ----------

/** quarter arcs of an ellipse (a, b) at the origin, from angle q·90° (frame mapped by `w`) */
function ellipseSegs(w: (u: number, v: number) => P, a: number, b: number, ox = 0, oy = 0, from = 0, n = 4): Seg[] {
  const out: Seg[] = [];
  for (let q = from; q < from + n; q++) {
    const t0 = (q * Math.PI) / 2, t1 = ((q + 1) * Math.PI) / 2;
    const p0 = [Math.cos(t0), Math.sin(t0)], p1 = [Math.cos(t1), Math.sin(t1)];
    out.push([w(ox + a * p0[0], oy + b * p0[1]), w(ox + a * (p0[0] - K * p0[1]), oy + b * (p0[1] + K * p0[0])), w(ox + a * (p1[0] + K * p1[1]), oy + b * (p1[1] - K * p1[0])), w(ox + a * p1[0], oy + b * p1[1])]);
  }
  return out;
}

/** rounded rectangle, half sizes a × b, corner r (0: a rectangle; r = b: a capsule), clockwise in y-down */
function roundedSegs(cx: number, cy: number, ang: number, a: number, b: number, r: number): Seg[] {
  const w = rotP(cx, cy, ang);
  r = Math.max(0, Math.min(r, a, b));
  if (r < 1e-6) return [line(w(-a, -b), w(a, -b)), line(w(a, -b), w(a, b)), line(w(a, b), w(-a, b)), line(w(-a, b), w(-a, -b))];
  const out: Seg[] = [], ia = a - r, ib = b - r;
  // corners: bottom-right (q0), bottom-left (q1), top-left (q2), top-right (q3), each followed by its side
  const ctr = [[ia, ib], [-ia, ib], [-ia, -ib], [ia, -ib]];
  for (let q = 0; q < 4; q++) {
    const [arc] = ellipseSegs(w, r, r, ctr[q][0], ctr[q][1], q, 1);
    out.push(arc);
    const nx = ctr[(q + 1) % 4], t1 = ((q + 1) * Math.PI) / 2, end = w(ctr[q][0] + r * Math.cos(t1), ctr[q][1] + r * Math.sin(t1)), start = w(nx[0] + r * Math.cos(t1), nx[1] + r * Math.sin(t1));
    if (Math.hypot(start[0] - end[0], start[1] - end[1]) > 1e-6) out.push(line(end, start));
  }
  return out;
}

/** a circular arc P → Q bulging h along the left normal of P→Q, as one cubic */
function arcSeg(p: P, q: P, h: number): Seg {
  const dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy) || 1e-9, d = [dx / c, dy / c], n = [-d[1], d[0]];
  // half the arc's angle φ = 2·atan(2h/c); handle k = 4/3 · tan(θ/4) · R = 4/3 · (2|h|/c) · (c²/4 + h²)/2|h|
  const phi = 2 * Math.atan2(2 * h, c), k = (((c * c) / 4 + h * h) * 4) / (3 * c);
  const tp = [Math.cos(phi) * d[0] + Math.sin(phi) * n[0], Math.cos(phi) * d[1] + Math.sin(phi) * n[1]];
  const tq = [Math.cos(phi) * d[0] - Math.sin(phi) * n[0], Math.cos(phi) * d[1] - Math.sin(phi) * n[1]];
  return [p, [p[0] + k * tp[0], p[1] + k * tp[1]], [q[0] - k * tq[0], q[1] - k * tq[1]], q];
}

/** a constant-width stroke's outline (butt caps) along a cubic centreline, as a polygon of line segments */
export function strokeSegs(c: Seg, width: number, step = 3): Seg[] {
  // chords every `step` px along the centreline (a 12 px chord sags 0.2 px on an 80 px radius, a 6 px one 0.06)
  const L: P[] = [], R: P[] = [], hw = width / 2, m = Math.max(16, Math.ceil(sampleSegs([c], step).length));
  for (let i = 0; i <= m; i++) {
    const t = i / m, p = bez(c, t), a = bez(c, Math.max(0, t - 0.01)), b = bez(c, Math.min(1, t + 0.01));
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    L.push([p[0] - (dy / l) * hw, p[1] + (dx / l) * hw]); R.push([p[0] + (dy / l) * hw, p[1] - (dx / l) * hw]);
  }
  const ring = [...L, ...R.reverse()];
  return ring.map((a, i) => line(a, ring[(i + 1) % ring.length]));
}

// ---------- distance ----------

/** the outline sampled about every `step` px */
function sampleSegs(segs: Seg[], step = 1): P[] {
  const out: P[] = [];
  for (const c of segs) {
    const len = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]) + Math.hypot(c[3][0] - c[2][0], c[3][1] - c[2][1]);
    // capped: a runaway curve must not take the process down
    const n = Math.min(20000, Math.max(2, Math.ceil(len / step)));
    for (let k = 0; k < n; k++) out.push(bez(c, k / n));
  }
  return out;
}

/** sum over the points of min(cap, distance to the closed polyline through `q`). Only segments within `cap` of a
 * point can lower its distance below the cap, so each segment is listed in the grid cells (cap px wide) its box
 * grown by cap touches, and a point looks at its own cell only: the same minimum as against every segment (speed,
 * 2026-11-29: this was a fifth of analyze). */
let gHead = new Int32Array(0), gNext = new Int32Array(0), gSeg = new Int32Array(0);
function cappedSum(pts: P[], q: P[], cap: number): number {
  const m = q.length;
  if (!m) return cap * pts.length;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let j = 0; j < m; j++) { const p = q[j]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  x0 -= cap; y0 -= cap;
  const gw = Math.floor((x1 + cap - x0) / cap) + 1, gh = Math.floor((y1 + cap - y0) / cap) + 1;
  if (gHead.length < gw * gh) gHead = new Int32Array(gw * gh * 2);
  gHead.fill(-1, 0, gw * gh);
  let used = 0;
  for (let j = 0; j < m; j++) {
    const a = q[j], b = q[(j + 1) % m];
    const cx0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - cap - x0) / cap)), cx1 = Math.min(gw - 1, Math.floor((Math.max(a[0], b[0]) + cap - x0) / cap));
    const cy0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - cap - y0) / cap)), cy1 = Math.min(gh - 1, Math.floor((Math.max(a[1], b[1]) + cap - y0) / cap));
    const need = used + (cx1 - cx0 + 1) * (cy1 - cy0 + 1);
    if (gNext.length < need) { const n2 = Math.max(need, gNext.length * 2, 1024), nn = new Int32Array(n2), ns = new Int32Array(n2); nn.set(gNext); ns.set(gSeg); gNext = nn; gSeg = ns; }
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) { const k = cy * gw + cx; gSeg[used] = j; gNext[used] = gHead[k]; gHead[k] = used++; }
  }
  let sum = 0;
  const cap2 = cap * cap;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0], y = pts[i][1], cx = Math.floor((x - x0) / cap), cy = Math.floor((y - y0) / cap);
    let best = Infinity;
    if (cx >= 0 && cy >= 0 && cx < gw && cy < gh) {
      for (let e = gHead[cy * gw + cx]; e >= 0; e = gNext[e]) {
        const j = gSeg[e], a = q[j], b = q[(j + 1) % m], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
        const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
        const ex = x - a[0] - t * dx, ey = y - a[1] - t * dy, d = ex * ex + ey * ey;
        if (d < best) best = d;
      }
    }
    sum += best < cap2 ? Math.min(Math.sqrt(best), cap) : cap;
  }
  return sum;
}

/** mean and p95 of the points' distances to the outline */
export function missStats(segs: Seg[], pts: P[]): { mean: number; p95: number } {
  if (!segs.length || !pts.length) return { mean: Infinity, p95: Infinity };
  // the outline sampled every ~0.25 px into a 4 px grid: each point's nearest sample (≤ 0.03 px from the exact
  // distance) in its own and the neighbouring cells, widening the search only when those are empty
  const G = 4, grid = new Map<number, P[]>(), key = (x: number, y: number) => x * 100003 + y;
  for (const q of sampleSegs(segs, 0.25)) { const k = key(Math.floor(q[0] / G), Math.floor(q[1] / G)); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(q); }
  const d = pts.map(([x, y]) => {
    const gx = Math.floor(x / G), gy = Math.floor(y / G);
    let best = Infinity;
    // anything outside the (2r + 1)² cells around the point's cell is at least r·G away
    for (let r = 1; r <= 64; r *= 2) {
      for (let j = gy - r; j <= gy + r; j++) for (let i = gx - r; i <= gx + r; i++) for (const q of grid.get(key(i, j)) ?? []) { const e = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (e < best) best = e; }
      if (Math.sqrt(best) <= r * G) break;
    }
    return Math.sqrt(best);
  }).sort((a, b) => a - b);
  return { mean: d.reduce((a, b) => a + b, 0) / d.length, p95: d[Math.min(d.length - 1, Math.floor(d.length * 0.95))] };
}

const outlineLen = (segs: Seg[]) => segs.reduce((a, c) => a + Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]), 0);

/** signed area of a closed polygon */
function polyArea(q: P[]): number {
  let a = 0;
  for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length]; a += p[0] * r[1] - r[0] * p[1]; }
  return a / 2;
}
/** enclosed area of a closed outline (absolute) */
export const segsArea = (segs: Seg[]) => Math.abs(polyArea(sampleSegs(segs, 0.5)));

/** what the objective needs about a piece's edge points, built once per point list: a distance field of the closed
 * polyline (outline → points in O(samples)), a few points for the way back (points → outline), the enclosed area */
interface Ctx { few: P[]; area: number; x0: number; y0: number; res: number; gw: number; gh: number; field: Float32Array }
const ctxCache = new WeakMap<P[], Ctx>();
function ctxOf(pts: P[]): Ctx {
  let c = ctxCache.get(pts);
  if (c) return c;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const area = areaOverride.get(pts) ?? Math.abs(polyArea(pts)), res = Math.max(0.5, Math.sqrt((x1 - x0) * (y1 - y0)) / 120);
  x0 -= 6; y0 -= 6; x1 += 6; y1 += 6;
  const gw = Math.ceil((x1 - x0) / res) + 1, gh = Math.ceil((y1 - y0) / res) + 1, field = new Float32Array(gw * gh).fill(4);
  // exact distance within 4 px of each polyline piece: stamp each segment's neighbourhood
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const gx0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - 4 - x0) / res)), gx1 = Math.min(gw - 1, Math.ceil((Math.max(a[0], b[0]) + 4 - x0) / res));
    const gy0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - 4 - y0) / res)), gy1 = Math.min(gh - 1, Math.ceil((Math.max(a[1], b[1]) + 4 - y0) / res));
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const x = x0 + gx * res, y = y0 + gy * res, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
      const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy), k = gy * gw + gx;
      if (d < field[k]) field[k] = d;
    }
  }
  // signed: negative inside (row parity), so the bilinear lookup is exact at the zero crossing
  for (let gy = 0; gy < gh; gy++) {
    const y = y0 + gy * res, xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const g0 = Math.max(0, Math.ceil((xs[k] - x0) / res)), g1 = Math.min(gw - 1, Math.floor((xs[k + 1] - x0) / res));
      for (let gx = g0; gx <= g1; gx++) field[gy * gw + gx] = -field[gy * gw + gx];
    }
  }
  c = { few: subsample(pts, 48), area, x0, y0, res, gw, gh, field };
  ctxCache.set(pts, c);
  return c;
}
/** the signed field at (x, y), bilinear; 4 outside the grid */
function fieldAt(c: Ctx, x: number, y: number): number {
  const fx = (x - c.x0) / c.res, fy = (y - c.y0) / c.res, ix = Math.floor(fx), iy = Math.floor(fy);
  if (ix < 0 || iy < 0 || ix >= c.gw - 1 || iy >= c.gh - 1) return 4;
  const ax = fx - ix, ay = fy - iy, k = iy * c.gw + ix, f = c.field;
  return (f[k] * (1 - ax) + f[k + 1] * ax) * (1 - ay) + (f[k + c.gw] * (1 - ax) + f[k + c.gw + 1] * ax) * ay;
}

/** fitting objective: the outline's mean distance to the edge points (field), the edge points' way back to the
 * outline (a few of them — so the outline can't cover only part of the edge), and (all visible) the enclosed area kept
 * equal to the points' (the pixel metric flips a whole edge for a 0.1 px bias) as a mean offset in px. One-sided (parts
 * hidden under shapes above): only the way back from the points. */
function objective(segs: Seg[], pts: P[], twoSided: boolean, tips?: P[]): number {
  const c = ctxOf(pts), q0 = sampleSegs(segs, Math.max(1, outlineLen(segs) / 150));
  // pointed tips: the pixels round a sharp tip off, so the outline may run past the points within TIP px of a tip;
  // a part cut from a piece may run on past its cut (into the part it joins)
  const free = [...zones, ...(tips ?? []).map((t) => ({ p: t, r: TIP }))];
  const q = free.length ? q0.filter((p) => free.every((z) => Math.hypot(p[0] - z.p[0], p[1] - z.p[1]) > z.r)) : q0;
  const back = cappedSum(twoSided ? c.few : subsample(pts, 96), q, 4) / (twoSided ? c.few.length : Math.min(pts.length, 96));
  if (!twoSided) return back;
  let fwd = 0, per = 0;
  for (let i = 0; i < q.length; i++) fwd += Math.abs(fieldAt(c, q[i][0], q[i][1]));
  for (let i = 0; i < q0.length; i++) per += Math.hypot(q0[(i + 1) % q0.length][0] - q0[i][0], q0[(i + 1) % q0.length][1] - q0[i][1]);
  return fwd / (q.length || 1) + 0.5 * back + ((free.length ? 0 : 2) * Math.abs(Math.abs(polyArea(q0)) - c.area)) / (per || 1);
}

/** a leaf's polish: the outline may run this far (px) past the points at a tip, and keeps no area term there (the
 * area is matched after, matchArea) — closest to the true outline of a painted leaf under noise and JPEG (2026-11-29) */
const TIP = 5;

/** zones (centre, radius px) where the outline is free while fitting a part cut from a piece: around its cut */
export interface Zone { p: P; r: number }
let zones: Zone[] = [];

/** the area a subsampled point list stands for (its full loop's) */
const areaOverride = new WeakMap<P[], number>();
const areaOf = (pts: P[]) => ctxOf(pts).area;

/** two-curve models (leaf, lens): handles scaled so the outline encloses the edge points' area */
function matchArea(segs: Seg[], pts: P[]): Seg[] {
  if (zones.length) return segs; // a part runs past its cut: its area is not the points'
  const want = areaOf(pts), at = (f: number): Seg[] => segs.map((c) => [c[0], [c[0][0] + f * (c[1][0] - c[0][0]), c[0][1] + f * (c[1][1] - c[0][1])], [c[3][0] + f * (c[2][0] - c[3][0]), c[3][1] + f * (c[2][1] - c[3][1])], c[3]]);
  let lo = 0.7, hi = 1.3;
  if ((segsArea(at(lo)) - want) * (segsArea(at(hi)) - want) > 0) return segs;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if ((segsArea(at(m)) - want) * (segsArea(at(lo)) - want) > 0) lo = m; else hi = m; }
  return at((lo + hi) / 2);
}

// ---------- optimiser ----------

/** Nelder–Mead minimisation from x0 with initial steps `step` */
function nelderMead(f: (x: number[]) => number, x0: number[], step: number[], iters = 400): number[] {
  const n = x0.length;
  let simplex = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + step[j] : v)))].map((x) => ({ x, v: f(x) }));
  for (let it = 0; it < iters; it++) {
    simplex.sort((a, b) => a.v - b.v);
    const best = simplex[0], worst = simplex[n];
    if (Math.abs(worst.v - best.v) < 1e-4 * (Math.abs(best.v) + 1e-6) && it > 40) break;
    const c = new Array(n).fill(0);
    for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) c[j] += simplex[k].x[j] / n;
    const at = (t: number) => c.map((v, j) => v + t * (worst.x[j] - v));
    const r = at(-1), fr = f(r);
    if (fr < best.v) { const e = at(-2), fe = f(e); simplex[n] = fe < fr ? { x: e, v: fe } : { x: r, v: fr }; continue; }
    if (fr < simplex[n - 1].v) { simplex[n] = { x: r, v: fr }; continue; }
    const k = fr < worst.v ? at(-0.5) : at(0.5), fk = f(k);
    if (fk < Math.min(fr, worst.v)) { simplex[n] = { x: k, v: fk }; continue; }
    simplex = simplex.map((s, i) => (i === 0 ? s : (() => { const x = s.x.map((v, j) => best.x[j] + 0.5 * (v - best.x[j])); return { x, v: f(x) }; })()));
  }
  simplex.sort((a, b) => a.v - b.v);
  return simplex[0].x;
}

// ---------- moments ----------

function pca(pts: P[]) {
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  let xx = 0, yy = 0, xy = 0;
  for (const p of pts) { const dx = p[0] - cx, dy = p[1] - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  const ang = 0.5 * Math.atan2(2 * xy, xx - yy), c = Math.cos(ang), s = Math.sin(ang);
  let a = 0, b = 0;
  for (const p of pts) { const dx = p[0] - cx, dy = p[1] - cy; a = Math.max(a, Math.abs(dx * c + dy * s)); b = Math.max(b, Math.abs(-dx * s + dy * c)); }
  return { cx, cy, ang, a, b };
}

// ---------- models ----------

/** a single cubic from p0 to p3 fitted to `chain` by least squares (chord-length parameters, 4 Newton steps) */
function cubicLS(chain: P[], p0: P, p3: P): Seg {
  const n = chain.length;
  let u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + Math.hypot(chain[i][0] - chain[i - 1][0], chain[i][1] - chain[i - 1][1]));
  const tot = u[n - 1] || 1;
  u = u.map((v) => v / tot);
  let c: Seg = line(p0, p3);
  for (let round = 0; round < 20; round++) {
    let a11 = 0, a12 = 0, a22 = 0, bx1 = 0, by1 = 0, bx2 = 0, by2 = 0;
    for (let i = 0; i < n; i++) {
      const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t;
      const rx = chain[i][0] - b0 * p0[0] - b3 * p3[0], ry = chain[i][1] - b0 * p0[1] - b3 * p3[1];
      a11 += b1 * b1; a12 += b1 * b2; a22 += b2 * b2; bx1 += b1 * rx; by1 += b1 * ry; bx2 += b2 * rx; by2 += b2 * ry;
    }
    const det = a11 * a22 - a12 * a12;
    if (Math.abs(det) < 1e-12) break;
    c = [p0, [(a22 * bx1 - a12 * bx2) / det, (a22 * by1 - a12 * by2) / det], [(a11 * bx2 - a12 * bx1) / det, (a11 * by2 - a12 * by1) / det], p3];
    // Newton: move each parameter to the nearest point of the curve
    u = u.map((t, i) => {
      if (i === 0 || i === n - 1) return t;
      const q = bez(c, t), d1 = d1At(c, t), d2 = d2At(c, t), dx = q[0] - chain[i][0], dy = q[1] - chain[i][1];
      const num = dx * d1[0] + dy * d1[1], den = d1[0] * d1[0] + d1[1] * d1[1] + dx * d2[0] + dy * d2[1];
      return den ? Math.max(0, Math.min(1, t - num / den)) : t;
    });
  }
  return c;
}
const d1At = (c: Seg, t: number): P => { const s = 1 - t; return [0, 1].map((k) => 3 * s * s * (c[1][k] - c[0][k]) + 6 * s * t * (c[2][k] - c[1][k]) + 3 * t * t * (c[3][k] - c[2][k])) as P; };
const d2At = (c: Seg, t: number): P => [0, 1].map((k) => 6 * (1 - t) * (c[2][k] - 2 * c[1][k] + c[0][k]) + 6 * t * (c[3][k] - 2 * c[2][k] + c[1][k])) as P;

/** the loop's two tips: the farthest pair of points (indices) */
function tips(loop: P[]): [number, number] {
  const step = Math.max(1, Math.floor(loop.length / 200));
  let bi = 0, bj = 0, bd = -1;
  for (let i = 0; i < loop.length; i += step) for (let j = i + 1; j < loop.length; j += step) {
    const d = (loop[i][0] - loop[j][0]) ** 2 + (loop[i][1] - loop[j][1]) ** 2;
    if (d > bd) { bd = d; bi = i; bj = j; }
  }
  return [bi, bj];
}

const chainOf = (loop: P[], i: number, j: number): P[] => { const out: P[] = []; for (let k = i; ; k = (k + 1) % loop.length) { out.push(loop[k]); if (k === j) break; } return out; };

function leafAt(loop: P[], i: number, j: number): Seg[] {
  return [cubicLS(chainOf(loop, i, j), loop[i], loop[j]), cubicLS(chainOf(loop, j, i), loop[j], loop[i])];
}

/** leaf: two cubics between two pointed tips (2 anchors); tips slid along the loop to the best pair nearby */
export function fitLeaf(loop: P[], budget = Infinity): Seg[] {
  let [i, j] = tips(loop);
  const n = loop.length, err = (a: number, b: number) => objective(leafAt(loop, a, b), loop, true);
  let best = err(i, j);
  for (let span = Math.max(1, Math.round(n / 40)); span >= 1; span = Math.floor(span / 2)) {
    for (let moved = true; moved; ) {
      moved = false;
      for (const [a, b] of [[i + span, j], [i - span, j], [i, j + span], [i, j - span]]) {
        const A = (a + n) % n, B = (b + n) % n;
        if (A === B) continue;
        const e = err(A, B);
        if (e < best - 1e-6) { best = e; i = A; j = B; moved = true; }
      }
    }
  }
  // polish: tips and handles free together (the least-squares sides keep each tip fixed where the loop has it) —
  // skipped when the least-squares leaf is far past the budget (polish gains ≤ 0.3 px: it would be refused anyway)
  const ls = leafAt(loop, i, j);
  if (missStats(ls, loop).mean > budget + 0.3) return ls;
  const x0 = [ls[0][0], ls[0][1], ls[0][2], ls[0][3], ls[1][1], ls[1][2]].flat();
  const mk = (x: number[]): Seg[] => [[[x[0], x[1]], [x[2], x[3]], [x[4], x[5]], [x[6], x[7]]], [[x[6], x[7]], [x[8], x[9]], [x[10], x[11]], [x[0], x[1]]]];
  const pol = matchArea(mk(nelderMead((v) => { const g = mk(v); return objective(g, loop, true, [g[0][0], g[1][0]]); }, x0, new Array(12).fill(1), 700)), loop), lsA = matchArea(ls, loop);
  return missStats(pol, loop).mean <= missStats(lsA, loop).mean ? pol : lsA;
}

/** lens: two circular arcs between two tips (2 anchors) */
export function fitLens(loop: P[]): Seg[] {
  const [i, j] = tips(loop), p = loop[i], q = loop[j];
  const dev = (ch: P[]) => { const dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy) || 1; let m = 0; for (const r of ch) { const v = (-(r[0] - p[0]) * dy + (r[1] - p[1]) * dx) / c; if (Math.abs(v) > Math.abs(m)) m = v; } return m; };
  // side P→Q bulges dev1 along the left normal of P→Q; side Q→P likewise of Q→P
  const h1 = dev(chainOf(loop, i, j)), h2 = -dev(chainOf(loop, j, i));
  const mk = (x: number[]): Seg[] => [arcSeg([x[0], x[1]], [x[2], x[3]], x[4]), arcSeg([x[2], x[3]], [x[0], x[1]], x[5])];
  const x = nelderMead((v) => objective(mk(v), loop, true), [p[0], p[1], q[0], q[1], h1, h2], [1, 1, 1, 1, 1, 1]);
  return matchArea(mk(x), loop);
}

export function fitEllipse(loop: P[], circle: boolean): Seg[] {
  const m = pca(loop);
  if (circle) {
    const mk = (x: number[]) => ellipseSegs(rotP(x[0], x[1], 0), x[2], x[2]);
    return mk(nelderMead((v) => objective(mk(v), loop, true), [m.cx, m.cy, (m.a + m.b) / 2], [1, 1, 1]));
  }
  const mk = (x: number[]) => ellipseSegs(rotP(x[0], x[1], x[2]), x[3], x[4]);
  return mk(nelderMead((v) => objective(mk(v), loop, true), [m.cx, m.cy, m.ang, m.a, m.b], [1, 1, 0.05, 1, 1]));
}

/** rect (r = 0), rounded rect, capsule (r = b) */
export function fitRounded(loop: P[], kind: 'rect' | 'rounded' | 'capsule', twoSided = true): Seg[] {
  const m = pca(loop);
  if (kind === 'rect') { const mk = (x: number[]) => roundedSegs(x[0], x[1], x[2], x[3], x[4], 0); return mk(nelderMead((v) => objective(mk(v), loop, twoSided), [m.cx, m.cy, m.ang, m.a, m.b], [1, 1, 0.03, 1, 1])); }
  if (kind === 'capsule') { const mk = (x: number[]) => roundedSegs(x[0], x[1], x[2], Math.max(x[3], x[4]), x[4], x[4]); return mk(nelderMead((v) => objective(mk(v), loop, twoSided), [m.cx, m.cy, m.ang, m.a, m.b], [1, 1, 0.03, 1, 1])); }
  const mk = (x: number[]) => roundedSegs(x[0], x[1], x[2], x[3], x[4], Math.abs(x[5]));
  return mk(nelderMead((v) => objective(mk(v), loop, twoSided), [m.cx, m.cy, m.ang, m.a, m.b, m.b / 2], [1, 1, 0.03, 1, 1, 1], 600));
}

/** a quadrilateral with straight sides (a straight band with cut ends): corners from the loop, then refined */
export function fitQuad(loop: P[], twoSided = true): Seg[] {
  // corners: farthest pair, then the farthest point from that diagonal on each side
  const [i, j] = tips(loop), p = loop[i], q = loop[j];
  const far = (ch: P[]) => { let bk = 0, bd = -1; ch.forEach((r, k) => { const d = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); if (d > bd) { bd = d; bk = k; } }); return ch[bk]; };
  const a = far(chainOf(loop, i, j)), b = far(chainOf(loop, j, i));
  const mk = (x: number[]): Seg[] => { const c: P[] = [[x[0], x[1]], [x[2], x[3]], [x[4], x[5]], [x[6], x[7]]]; return c.map((v, k) => line(v, c[(k + 1) % 4])); };
  return mk(nelderMead((v) => objective(mk(v), loop, twoSided), [p[0], p[1], a[0], a[1], q[0], q[1], b[0], b[1]], new Array(8).fill(1), 800));
}

/** a band's midline as one cubic through four midpoints (ends and thirds along its main axis), for a start */
function midline(loop: P[]): Seg {
  const m = pca(loop), c = Math.cos(m.ang), s = Math.sin(m.ang), uv = loop.map((p) => [(p[0] - m.cx) * c + (p[1] - m.cy) * s, -(p[0] - m.cx) * s + (p[1] - m.cy) * c]);
  const u0 = Math.min(...uv.map((q) => q[0])), u1 = Math.max(...uv.map((q) => q[0])), len = u1 - u0;
  const mid = (f: number): P => {
    const u = u0 + f * len, near = uv.filter((q) => Math.abs(q[0] - u) <= Math.max(1, len * 0.04));
    const v = near.length ? (Math.min(...near.map((q) => q[1])) + Math.max(...near.map((q) => q[1]))) / 2 : 0;
    return [m.cx + u * c - v * s, m.cy + u * s + v * c];
  };
  const P0 = mid(0.02), Q1 = mid(1 / 3), Q2 = mid(2 / 3), P3 = mid(0.98);
  // the cubic through P0, Q1, Q2, P3 at t = 0, 1/3, 2/3, 1
  return [P0, [(-5 * P0[0] + 18 * Q1[0] - 9 * Q2[0] + 2 * P3[0]) / 6, (-5 * P0[1] + 18 * Q1[1] - 9 * Q2[1] + 2 * P3[1]) / 6], [(2 * P0[0] - 9 * Q1[0] + 18 * Q2[0] - 5 * P3[0]) / 6, (2 * P0[1] - 9 * Q1[1] + 18 * Q2[1] - 5 * P3[1]) / 6], P3];
}

/** constant-width stroke on one cubic centreline (butt caps) */
export function fitStroke(loop: P[], area: number, twoSided = true): { segs: Seg[]; centre: Seg; width: number } {
  const c0 = midline(loop), len = sampleSegs([c0], 1).length || 1, w0 = (area || Math.abs(polyArea(loop))) / len;
  const mk = (x: number[]) => strokeSegs([[x[0], x[1]], [x[2], x[3]], [x[4], x[5]], [x[6], x[7]]], Math.abs(x[8]), 6);
  const f = (v: number[]) => objective(mk(v), loop, twoSided), steps = [1, 1, 2, 2, 2, 2, 1, 1, 0.5];
  let x = nelderMead(f, [...c0.flat(), w0], steps, 1200);
  x = nelderMead(f, x, steps.map((v) => v / 2), 800); // a restart
  const centre: Seg = [[x[0], x[1]], [x[2], x[3]], [x[4], x[5]], [x[6], x[7]]];
  return { segs: strokeSegs(centre, Math.abs(x[8])), centre, width: Math.abs(x[8]) };
}

/** one cubic A → B with fixed unit directions tA (leaving A) and tB (arriving at B), handle lengths by least squares */
export function cubicT(chain: P[], a: P, b: P, tA: P, tB: P): Seg {
  const n = chain.length, chordLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + Math.hypot(chain[i][0] - chain[i - 1][0], chain[i][1] - chain[i - 1][1]));
  const tot = u[n - 1] || 1;
  u = u.map((v) => v / tot);
  let c: Seg = line(a, b);
  for (let round = 0; round < 20; round++) {
    let c11 = 0, c12 = 0, c22 = 0, x1 = 0, x2 = 0;
    for (let i = 0; i < n; i++) {
      const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t;
      const v1 = [b1 * tA[0], b1 * tA[1]], v2 = [-b2 * tB[0], -b2 * tB[1]];
      const r = [chain[i][0] - (b0 + b1) * a[0] - (b2 + b3) * b[0], chain[i][1] - (b0 + b1) * a[1] - (b2 + b3) * b[1]];
      c11 += v1[0] * v1[0] + v1[1] * v1[1]; c12 += v1[0] * v2[0] + v1[1] * v2[1]; c22 += v2[0] * v2[0] + v2[1] * v2[1];
      x1 += v1[0] * r[0] + v1[1] * r[1]; x2 += v2[0] * r[0] + v2[1] * r[1];
    }
    const det = c11 * c22 - c12 * c12;
    let al = det ? (x1 * c22 - x2 * c12) / det : chordLen / 3, be = det ? (c11 * x2 - c12 * x1) / det : chordLen / 3;
    if (!(al > chordLen / 20)) al = chordLen / 3;
    if (!(be > chordLen / 20)) be = chordLen / 3;
    // nearly parallel end tangents leave the system almost singular: a handle past the chain's own length is never
    // the fit (one of ~1e15 px made sampleSegs run out of memory, suite 07, 2026-12-02)
    if (al > tot) al = chordLen / 3;
    if (be > tot) be = chordLen / 3;
    c = [a, [a[0] + al * tA[0], a[1] + al * tA[1]], [b[0] - be * tB[0], b[1] - be * tB[1]], b];
    u = u.map((t, i) => {
      if (i === 0 || i === n - 1) return t;
      const q = bez(c, t), d1 = d1At(c, t), d2 = d2At(c, t), dx = q[0] - chain[i][0], dy = q[1] - chain[i][1];
      const num = dx * d1[0] + dy * d1[1], den = d1[0] * d1[0] + d1[1] * d1[1] + dx * d2[0] + dy * d2[1];
      return den ? Math.max(0, Math.min(1, t - num / den)) : t;
    });
  }
  return c;
}

const unit = (v: number[]): P => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

/** the points of `pts` nearest to the cubic's two ends, as a chain in loop order (the side a leaf's cubic covers) */
function sideChain(loop: P[], c: Seg): P[] {
  const near = (q: P) => { let bi = 0, bd = Infinity; loop.forEach((r, i) => { const d = (r[0] - q[0]) ** 2 + (r[1] - q[1]) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
  return chainOf(loop, near(c[0]), near(c[3]));
}

/** leaf+: a leaf whose sides that miss (S-curves, a blunt end) get two smooth cubics each — still corners only at the
 * two tips (3–4 anchors) */
export function fitLeafPlus(loop: P[], leaf: Seg[] = fitLeaf(loop)): Seg[] {
  const out: Seg[] = [];
  for (const c of leaf) {
    const ch = sideChain(loop, c), one = missStats([c], ch);
    if (ch.length < 12 || (one.mean < 0.3 && one.p95 < 0.8)) { out.push(c); continue; }
    const tA = unit([c[1][0] - c[0][0], c[1][1] - c[0][1]]), tB = unit([c[3][0] - c[2][0], c[3][1] - c[2][1]]);
    let best: Seg[] | null = null, bestErr = one.mean, bestP95 = one.p95;
    for (const f of [0.3, 0.4, 0.5, 0.6, 0.7]) {
      const m = Math.round(f * (ch.length - 1)), k = Math.max(2, Math.round(ch.length / 25));
      if (m - k < 1 || m + k > ch.length - 2) continue;
      const tm = unit([ch[m + k][0] - ch[m - k][0], ch[m + k][1] - ch[m - k][1]]);
      const two: Seg[] = [cubicT(ch.slice(0, m + 1), c[0], ch[m], tA, tm), cubicT(ch.slice(m), ch[m], c[3], tm, tB)];
      // two cubics where they follow the side clearly closer: on average, or at its worst stretch (an S-bend)
      const e = missStats(two, ch);
      if (e.mean < bestErr - 0.05 || (e.mean <= bestErr + 0.03 && e.p95 < bestP95 - 0.3)) { bestErr = e.mean; bestP95 = e.p95; best = two; }
    }
    out.push(...(best ?? [c]));
  }
  return out.length > leaf.length ? matchArea(out, loop) : leaf;
}

/** a band with straight cut ends: two near-parallel cubic sides offset from one centreline by half its width at each
 * end (w0 → w1: a stem, tapered or not) — 4 anchors, a filled shape (unlike a stroke it can be one part of a piece) */
export function bandSegs(c: Seg, w0: number, w1: number): Seg[] {
  const t0 = c[1][0] !== c[0][0] || c[1][1] !== c[0][1] ? [c[1][0] - c[0][0], c[1][1] - c[0][1]] : [c[3][0] - c[0][0], c[3][1] - c[0][1]];
  const t1 = c[3][0] !== c[2][0] || c[3][1] !== c[2][1] ? [c[3][0] - c[2][0], c[3][1] - c[2][1]] : [c[3][0] - c[0][0], c[3][1] - c[0][1]];
  const n0 = unit([-t0[1], t0[0]]), n1 = unit([-t1[1], t1[0]]), h0 = Math.abs(w0) / 2, h1 = Math.abs(w1) / 2;
  const off = (k: number): Seg => [[c[0][0] + k * n0[0] * h0, c[0][1] + k * n0[1] * h0], [c[1][0] + k * n0[0] * h0, c[1][1] + k * n0[1] * h0], [c[2][0] + k * n1[0] * h1, c[2][1] + k * n1[1] * h1], [c[3][0] + k * n1[0] * h1, c[3][1] + k * n1[1] * h1]];
  const L = off(1), R = off(-1), Rr: Seg = [R[3], R[2], R[1], R[0]];
  return [L, line(L[3], R[3]), Rr, line(R[0], L[0])];
}

export function fitBand(loop: P[], init: { centre: Seg; width: number }, twoSided = true): Seg[] {
  const c = init.centre, mk = (x: number[]) => bandSegs([[x[0], x[1]], [x[2], x[3]], [x[4], x[5]], [x[6], x[7]]], x[8], x[9]);
  return mk(nelderMead((v) => objective(mk(v), loop, twoSided), [...c.flat(), init.width, init.width], [1, 1, 2, 2, 2, 2, 1, 1, 0.5, 0.5], 900));
}

/** a knob on a neck (a rolling pin's handle, a bone's end): a half ellipse at one end, two S-flanks leaving its
 * widest points level and arriving level at a straight neck end — 5 anchors, symmetric. x = [cx, cy, angle (knob →
 * neck), R (half-width at the knob), E (the half ellipse's depth), L (knob centre → neck end), w (neck half-width),
 * k1, k2 (flank handles at the knob / the neck)] */
export function knobSegs(x: number[]): Seg[] {
  const [cx, cy, ang, R0, E0, L, w0, k1, k2] = x, R = Math.abs(R0), E = Math.abs(E0), w = Math.abs(w0), W = rotP(cx, cy, ang);
  const T = (u: number, v: number) => W(u, v);
  return [
    [T(0, R), T(k1, R), T(L - k2, w), T(L, w)],
    line(T(L, w), T(L, -w)),
    [T(L, -w), T(L - k2, -w), T(k1, -R), T(0, -R)],
    [T(0, -R), T(-K * E, -R), T(-E, -K * R), T(-E, 0)],
    [T(-E, 0), T(-E, K * R), T(-K * E, R), T(0, R)],
  ];
}

export function fitKnob(loop: P[], twoSided = true): Seg[] {
  const m = pca(loop), c = Math.cos(m.ang), s = Math.sin(m.ang), uv = loop.map((p) => [(p[0] - m.cx) * c + (p[1] - m.cy) * s, -(p[0] - m.cx) * s + (p[1] - m.cy) * c]);
  const u0 = Math.min(...uv.map((q) => q[0])), u1 = Math.max(...uv.map((q) => q[0])), len = u1 - u0;
  // which end is the knob: the wider one (half-width = largest |v| near that end)
  const half = (lo: number, hi: number) => Math.max(0.5, ...uv.filter((q) => q[0] >= lo && q[0] <= hi).map((q) => Math.abs(q[1])));
  const wLo = half(u0, u0 + 0.4 * len), wHi = half(u1 - 0.4 * len, u1), lo = wLo >= wHi, R = Math.max(wLo, wHi);
  const ku = lo ? u0 + R : u1 - R, cxk = m.cx + ku * c, cyk = m.cy + ku * s, ang = lo ? m.ang : m.ang + Math.PI;
  const L = lo ? u1 - ku : ku - u0, w = lo ? half(u1 - 0.1 * len, u1) : half(u0, u0 + 0.1 * len);
  const f = (v: number[]) => objective(knobSegs(v), loop, twoSided), steps = [1, 1, 0.03, 1, 1, 1, 0.5, 1, 1];
  // flank handles from a few starts: the fit folds into local minima (the bakery's right pin handle: 0.22 or 0.28 px
  // from the same points, as the target area moved by a pixel)
  let best: number[] = [], bv = Infinity;
  for (const [a, b] of [[0.35, 0.35], [0.2, 0.5], [0.5, 0.2]]) {
    let x = nelderMead(f, [cxk, cyk, ang, R, R, L, w, (L - R) * a, (L - R) * b], steps, 900);
    x = nelderMead(f, x, steps, 900); // a restart: the simplex shrinks around a local fold
    const v = f(x);
    if (v < bv) { bv = v; best = x; }
  }
  return knobSegs(best);
}

// ---------- pieces made of parts (a stem with leaves on it) ----------

function inPoly(q: P[], x: number, y: number): boolean {
  let k = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < q[j][0] + ((y - q[j][1]) / (q[i][1] - q[j][1])) * (q[i][0] - q[j][0])) k = !k;
  return k;
}

/** the piece's narrowest neck: two outline points close across the inside (d) but far apart along the outline, both
 * sides keeping minArea; null when no neck is narrower than 0.2 of the way round */
export function neck(loop: P[], minArea: number): { i: number; j: number } | null {
  const n = loop.length, step = Math.max(1, Math.floor(n / 240)), cum = [0];
  for (let k = 1; k <= n; k++) cum.push(cum[k - 1] + Math.hypot(loop[k % n][0] - loop[k - 1][0], loop[k % n][1] - loop[k - 1][1]));
  const per = cum[n], poly = subsample(loop, 300);
  let best = 0.2, out: { i: number; j: number } | null = null;
  for (let i = 0; i < n; i += step) for (let j = i + 2 * step; j < n; j += step) {
    const d = Math.hypot(loop[i][0] - loop[j][0], loop[i][1] - loop[j][1]), al = Math.min(cum[j] - cum[i], per - (cum[j] - cum[i]));
    if (d < 1 || d >= best * al) continue;
    let inside = true;
    for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) if (!inPoly(poly, loop[i][0] + f * (loop[j][0] - loop[i][0]), loop[i][1] + f * (loop[j][1] - loop[i][1]))) { inside = false; break; }
    if (!inside) continue;
    // a neck is a local minimum of width: moving both ends by about d along the outline, one way or the other, the
    // chord grows (into a leaf); across a plain band it stays the same
    const along = (k: number, dist: number, dir: number) => { let a = 0, x = k; while (a < dist) { const y = (x + dir + n) % n; a += Math.hypot(loop[y][0] - loop[x][0], loop[y][1] - loop[x][1]); x = y; if (x === k) break; } return x; };
    const chord = (a: number, b: number) => Math.hypot(loop[a][0] - loop[b][0], loop[a][1] - loop[b][1]);
    const wider = Math.max(chord(along(i, 1.5 * d, 1), along(j, 1.5 * d, -1)), chord(along(i, 1.5 * d, -1), along(j, 1.5 * d, 1)));
    if (wider < 1.6 * d) continue;
    if (Math.abs(polyArea(chainOf(loop, i, j))) < minArea || Math.abs(polyArea(chainOf(loop, j, i))) < minArea) continue;
    best = d / al; out = { i, j };
  }
  return out;
}

/** a piece cut at its necks (up to `depth` times) into parts, each a closed run of the outline; the cuts as segments */
export function splitParts(loop: P[], minArea: number, depth = 3): { parts: P[][]; cuts: [P, P][] } {
  const cuts: [P, P][] = [];
  const rec = (l: P[], d: number): P[][] => {
    const k = d > 0 ? neck(l, minArea) : null;
    if (!k) return [l];
    cuts.push([l[k.i], l[k.j]]);
    return [...rec(chainOf(l, k.i, k.j), d - 1), ...rec(chainOf(l, k.j, k.i), d - 1)];
  };
  return { parts: rec(loop, depth), cuts };
}

/** one part's models the gate takes (free past the cuts, scored away from them): at most 3, one per kind and anchor
 * count; null when the part takes none (it keeps the trace in the joined outline). A pool task of its own. */
export function partOptions(part: P[], cuts: [P, P][], trace: Seg[]): Model[] | null {
  zones = partZones(part, cuts);
  try {
    if (part.length < 16) return null;
    const area = Math.abs(polyArea(part)), ks = candidates(part).filter((k) => k !== 'stroke');
    if (!ks.length) return null;
    // scored away from the cuts (there the piece keeps its trace, joinParts), against the trace on the same points:
    // the whole piece's miss let a leaf with a pointed end pass for a square-ended stem
    const away = part.filter((q) => zones.every((z) => Math.hypot(q[0] - z.p[0], q[1] - z.p[1]) > z.r));
    if (away.length < 12) return null;
    const tr = missStats(trace, away);
    const all = passing(fitModels(part, area, ks, true, Math.max(0.3, tr.mean + 0.05)), { anchors: Infinity, miss: tr.mean, p95: tr.p95 }, away, false);
    // and near the best one at its worst stretch: a leaf's pointed tip on a square stem end is a few points only
    const ok = all.filter((m) => m.p95 <= Math.min(...all.map((o) => o.p95)) + 0.3);
    if (!ok.length) return null;
    return ok.filter((m, i) => ok.findIndex((o) => o.kind === m.kind && o.anchors === m.anchors) === i).slice(0, 3);
  } finally { zones = []; }
}

/** where a part's outline belongs to the junction, not to its model: around each cut, and the part's short
 * stretches from one cut to another (the notch between two kernels on a stem's end) */
export function partZones(part: P[], cuts: [P, P][]): Zone[] {
  return [...cuts.map(([a, b]) => ({ p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P, r: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 3 })), ...junctions(part, cuts)];
}

function junctions(part: P[], cuts: [P, P][]): Zone[] {
  const ends: { k: number; c: number; w: number }[] = [];
  cuts.forEach(([a, b], c) => {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    part.forEach((q, k) => { if ((q[0] === a[0] && q[1] === a[1]) || (q[0] === b[0] && q[1] === b[1])) ends.push({ k, c, w }); });
  });
  ends.sort((u, v) => u.k - v.k);
  const out: Zone[] = [];
  for (let e = 0; e + 1 < ends.length; e++) {
    const u = ends[e], v = ends[e + 1];
    if (u.c === v.c) continue;
    const arc = part.slice(u.k, v.k + 1);
    let len = 0;
    for (let i = 1; i < arc.length; i++) len += Math.hypot(arc[i][0] - arc[i - 1][0], arc[i][1] - arc[i - 1][1]);
    if (len > 3 * Math.max(u.w, v.w)) continue;
    const p: P = [arc.reduce((s, q) => s + q[0], 0) / arc.length, arc.reduce((s, q) => s + q[1], 0) / arc.length];
    out.push({ p, r: Math.max(...arc.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))) + 2 });
  }
  return out;
}

/** at most n points, evenly by index (the fit's cost grows with points × outline samples) */
function subsample(loop: P[], n: number): P[] {
  if (loop.length <= n) return loop;
  const out: P[] = [];
  for (let i = 0; i < n; i++) out.push(loop[Math.floor((i * loop.length) / n)]);
  return out;
}

/** cheap shape measures that decide which models are worth fitting */
export function describe(loop: P[]) {
  const m = pca(loop), area = Math.abs(polyArea(loop));
  // convex hull area
  const q = [...loop].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P[] = [], up: P[] = [];
  for (const x of q) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], x) <= 0) lo.pop(); lo.push(x); }
  for (let i = q.length - 1; i >= 0; i--) { const x = q[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], x) <= 0) up.pop(); up.push(x); }
  const hull = Math.abs(polyArea(lo.slice(0, -1).concat(up.slice(0, -1))));
  let per = 0;
  for (let i = 0; i < loop.length; i++) per += Math.hypot(loop[(i + 1) % loop.length][0] - loop[i][0], loop[(i + 1) % loop.length][1] - loop[i][1]);
  // thin: a band's length over its mean width (half the perimeter over 2 · area / perimeter), however it bends
  return { area, elong: m.a / Math.max(1e-6, m.b), convex: hull ? area / hull : 0, fill: area / Math.max(1e-6, 4 * m.a * m.b), thin: (per * per) / Math.max(1e-6, 4 * area) };
}

/** the kinds worth fitting for a piece, from how much of its own box it fills (rectangle 1, capsule ≥ 0.79, ellipse
 * 0.785, leaf ≈ 0.55–0.7), how convex and how long it is. Lens is left out: on the bakery wheat it never beat the
 * leaf. */
export function candidates(loop: P[]): ModelKind[] {
  const d = describe(loop), out: ModelKind[] = [];
  if (d.convex > 0.8 && d.elong > 1.3 && d.fill < 0.8) out.push('leaf');
  if (d.convex > 0.9) out.push('quad');
  if (d.thin > 5) out.push('band');
  if (d.convex > 0.93 && d.fill > 0.74) out.push('capsule', 'rounded');
  if (d.thin > 5) out.push('stroke');
  if (d.convex > 0.9 && d.convex < 0.99 && d.elong > 1.6 && d.elong < 3 && d.fill > 0.6 && d.fill < 0.85) out.push('knob');
  return out;
}

/** every model fitted to a closed loop of edge points (image px, in order); `area` of the piece (px²) for the stroke's
 * width; `twoSided` = all of the loop is visible (false: parts of it run under shapes above — fit to what shows).
 * Leaf also tries leaf+ (one or two smooth cubics per side). `budget`: the miss a model may have (the trace's + its
 * margin) — a leaf far past it is not polished. */
export function fitModels(loop: P[], area: number, kinds: ModelKind[] = ['leaf', 'lens', 'stroke', 'circle', 'ellipse', 'rect', 'quad', 'capsule', 'rounded'], twoSided = true, budget = Infinity): Model[] {
  const out: Model[] = [], pts = subsample(loop, 240);
  let st: ReturnType<typeof fitStroke> | undefined;
  areaOverride.set(pts, Math.abs(polyArea(loop)));
  const push = (kind: ModelKind, segs: Seg[], stroke?: Model['stroke']) => { const ms = missStats(segs, loop); out.push({ kind, segs, anchors: kind === 'stroke' ? 2 : segs.length, miss: ms.mean, p95: ms.p95, ...(stroke ? { stroke } : {}) }); };
  for (const kind of kinds) {
    if (kind === 'leaf') {
      const leaf = fitLeaf(pts, budget);
      push('leaf', leaf);
      const plus = fitLeafPlus(loop, leaf);
      if (plus.length > leaf.length) push('leaf', plus);
    } else if (kind === 'lens') push(kind, fitLens(pts));
    else if (kind === 'circle' || kind === 'ellipse') push(kind, fitEllipse(pts, kind === 'circle'));
    else if (kind === 'rect' || kind === 'rounded' || kind === 'capsule') push(kind, fitRounded(pts, kind, twoSided));
    else if (kind === 'quad') push(kind, fitQuad(pts, twoSided));
    else if (kind === 'knob') push(kind, fitKnob(pts, twoSided));
    else if (kind === 'stroke' || kind === 'band') {
      st ??= fitStroke(pts, area, twoSided);
      if (kind === 'stroke') push(kind, st.segs, { segs: [st.centre], width: st.width });
      else push(kind, fitBand(pts, st, twoSided));
    }
  }
  return out;
}

/** the model to draw instead of a traced outline, or null: the fewest anchors among models within 0.15 px of the best
 * model's mean miss, no worse than the trace by more than 0.05 px mean / 0.4 px p95 (floors 0.3 / 1 px: a model
 * 0.1 px off loses pixels on the clean original, bakery 2026-11-29), and with
 * fewer anchors than the trace, as many and no further off, or a clearly closer fit. `visible`: the edge points where the piece shows (= loop when
 * nothing lies on it), for the scores. */
export function pickModel(models: Model[], trace: { anchors: number; miss: number; p95: number }, visible: P[], full: boolean): Model | null {
  return passing(models, trace, visible, full)[0] ?? null;
}

/** every model the pick rule takes, best first (pickModel takes the first) */
export function passing(models: Model[], trace: { anchors: number; miss: number; p95: number }, visible: P[], full: boolean): Model[] {
  const scored = models.map((m) => (full ? m : { ...m, ...((st) => ({ miss: st.mean, p95: st.p95 }))(missStats(m.segs, visible)) }));
  if (!scored.length) return [];
  const best = Math.min(...scored.map((m) => m.miss));
  const ok = scored.filter((m) => m.miss <= best + 0.15 && m.miss <= Math.max(0.3, trace.miss + 0.05) && m.p95 <= Math.max(1, trace.p95 + 0.4) && (m.anchors < trace.anchors || (m.anchors === trace.anchors && m.miss <= trace.miss) || m.miss < trace.miss - 0.1));
  return ok.sort((a, b) => a.anchors - b.anchors || a.miss - b.miss);
}

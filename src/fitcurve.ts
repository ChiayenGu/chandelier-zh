// create_path {fit}: measured points → a smooth cubic Bézier with few anchors, placed where a designer would put them.
// Anchors go at the curve's extremes (peaks and troughs → horizontal handles; leftmost/rightmost points → vertical
// handles), then each piece between them is fitted by least squares (Schneider, "An Algorithm for Automatically
// Fitting Digitized Curves", Graphics Gems 1990) and split further only where it misses a point by more than the
// tolerance. Every joint keeps one tangent, so the curve has no kinks. Trained on the 2026-11-25 recreate job, where
// hand-written code for this took most of the time (roadmap "Faster free-form recreation").
export type P = [number, number];
/** one cubic: start, handle out, handle in, end */
export type Seg = [P, P, P, P];

const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
const mul = (a: P, s: number): P => [a[0] * s, a[1] * s];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1];
const len = (a: P) => Math.hypot(a[0], a[1]);
const norm = (a: P): P => mul(a, 1 / (len(a) || 1));
export const bez = (c: Seg, t: number): P => {
  const u = 1 - t;
  return add(add(mul(c[0], u * u * u), mul(c[1], 3 * u * u * t)), add(mul(c[2], 3 * u * t * t), mul(c[3], t * t * t)));
};
const bez1 = (c: Seg, t: number): P => {
  const u = 1 - t;
  return add(add(mul(sub(c[1], c[0]), 3 * u * u), mul(sub(c[2], c[1]), 6 * u * t)), mul(sub(c[3], c[2]), 3 * t * t));
};
const bez2 = (c: Seg, t: number): P => add(mul(add(sub(c[2], mul(c[1], 2)), c[0]), 6 * (1 - t)), mul(add(sub(c[3], mul(c[2], 2)), c[1]), 6 * t));

function chord(p: P[]): number[] {
  const u = [0];
  for (let i = 1; i < p.length; i++) u.push(u[i - 1] + len(sub(p[i], p[i - 1])));
  const L = u[u.length - 1] || 1;
  return u.map((v) => v / L);
}

/** least-squares handle lengths for fixed end tangents t1 (forward) and t2 (backward, from the end into the curve) */
function generate(p: P[], u: number[], t1: P, t2: P): Seg {
  const f = p[0], l = p[p.length - 1];
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  u.forEach((t, i) => {
    const a0 = mul(t1, 3 * (1 - t) * (1 - t) * t), a1 = mul(t2, 3 * (1 - t) * t * t);
    c00 += dot(a0, a0); c01 += dot(a0, a1); c11 += dot(a1, a1);
    const tmp = sub(p[i], bez([f, f, l, l], t));
    x0 += dot(a0, tmp); x1 += dot(a1, tmp);
  });
  const d = c00 * c11 - c01 * c01, seg = len(sub(l, f));
  let al = d ? (x0 * c11 - x1 * c01) / d : 0, ar = d ? (c00 * x1 - c01 * x0) / d : 0;
  // degenerate or looping handles: a third of the chord (Wu/Barsky heuristic)
  if (al < 1e-6 * seg || ar < 1e-6 * seg || al > seg * 1.5 || ar > seg * 1.5) al = ar = seg / 3;
  return [f, add(f, mul(t1, al)), add(l, mul(t2, ar)), l];
}

function maxError(p: P[], c: Seg, u: number[]): [number, number] {
  let m = 0, at = p.length >> 1;
  for (let i = 1; i < p.length - 1; i++) { const d = len(sub(bez(c, u[i]), p[i])); if (d > m) { m = d; at = i; } }
  return [m, at];
}

/** largest distance between two curves at the same parameters */
function apart(x: Seg, y: Seg): number {
  let m = 0;
  for (let i = 1; i < 24; i++) m = Math.max(m, len(sub(bez(x, i / 24), bez(y, i / 24))));
  return m;
}

/** sum of squared distances of the points from the curve at their parameters */
function sqError(p: P[], c: Seg, u: number[]): number {
  let s = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = sub(bez(c, u[i]), p[i]); s += dot(d, d); }
  return s;
}

/** a stretch where the curve stays off its points on one side: the run's arc length, and its worst point */
interface Run { tol: number; len: number }
function worstRun(p: P[], c: Seg, u: number[], run: Run): number {
  let best = -1, bestPk = 0, from = -1, sign = 0, peak = -1, pk = 0, L = 0;
  for (let i = 1; i < p.length; i++) {
    let r = 0;
    if (i < p.length - 1) { const d = sub(p[i], bez(c, u[i])), t = bez1(c, u[i]), tl = len(t) || 1; r = (t[0] * d[1] - t[1] * d[0]) / tl; }
    const sg = Math.abs(r) > run.tol ? Math.sign(r) : 0;
    if (sg && sg === sign) { L += len(sub(p[i], p[i - 1])); if (Math.abs(r) > pk) { pk = Math.abs(r); peak = i; } continue; }
    if (sign && L > run.len && pk > bestPk) { best = peak; bestPk = pk; }
    sign = sg; from = i; peak = i; pk = Math.abs(r); L = 0;
  }
  return from >= 0 ? best : -1;
}

function fitPiece(p: P[], t1: P, t2: P, tol: number, out: Seg[], depth = 0, run?: Run): void {
  if (p.length === 2) { const d = len(sub(p[1], p[0])) / 3; out.push([p[0], add(p[0], mul(t1, d)), add(p[1], mul(t2, d)), p[1]]); return; }
  let u = chord(p), c = generate(p, u, t1, t2), [err, at] = maxError(p, c, u);
  const step = () => { // Newton reparameterisation, then the least-squares handles again
    u = u.map((t, i) => {
      const d = sub(bez(c, t), p[i]), d1 = bez1(c, t), d2 = bez2(c, t), den = dot(d1, d1) + dot(d, d2);
      return den ? Math.min(1, Math.max(0, t - dot(d, d1) / den)) : t;
    });
    c = generate(p, u, t1, t2); [err, at] = maxError(p, c, u);
  };
  // within tolerance: a few more steps while they bring the curve closer (no more anchors: P2 2026-11-28 — a fit
  // accepted at once sat ~0.3 px off on average, and PerfectVector's pixel match fails a high-contrast edge beyond
  // ~0.13 px). Where the points have a long gap, it may not move the curve more than tol / 2 from the one first
  // accepted: nothing holds it there, and it would wander
  const polish = () => {
    const first = c, sp = p.slice(1).map((q, i) => len(sub(q, p[i]))).sort((x, y) => x - y);
    const gappy = sp[sp.length - 1] > Math.max(4, 8 * sp[sp.length >> 1]);
    let best = c, be = sqError(p, c, u), bu = u;
    for (let k = 0; k < 20; k++) {
      step();
      const e = sqError(p, c, u);
      if (err > tol || e >= be * 0.999 || (gappy && apart(c, first) > tol / 2)) break;
      best = c; be = e; bu = u;
    }
    // within tolerance everywhere, yet off on one side for a long stretch (a systematic miss, not noise: a 1.5 px
    // tolerance let a steam stroke's edge sit 1.8 px inside over 15 px): split at the run's worst point
    const w = run && !gappy && depth <= 12 && p.length >= 8 ? worstRun(p, best, bu, run) : -1;
    if (w > 0 && w < p.length - 1) { at = w; return false; }
    out.push(best);
    return true;
  };
  let done = false;
  if (err <= tol) done = polish();
  else for (let k = 0; k < 20; k++) {
    step();
    if (err <= tol) { done = polish(); break; }
  }
  if (done) return;
  if (depth > 12 || p.length < 4) { out.push(c); return; }
  at = Math.max(1, Math.min(p.length - 2, at));
  const tc = mul(tangentAt(p, at), -1);
  fitPiece(p.slice(0, at + 1), t1, tc, tol, out, depth + 1, run);
  fitPiece(p.slice(at), mul(tc, -1), t2, tol, out, depth + 1, run);
}

/** Direction of travel at inner point i: derivative of the parabola through i−1, i, i+1 (chord-length spaced), so
 * the nearer neighbour counts more — across a long gap a plain p[i+1] − p[i−1] would point along the gap. */
function tangentAt(p: P[], i: number): P {
  const a = sub(p[i], p[i - 1]), b = sub(p[i + 1], p[i]), h1 = len(a) || 1e-9, h2 = len(b) || 1e-9;
  return norm(add(mul(a, h2 / (h1 * (h1 + h2))), mul(b, h1 / (h2 * (h1 + h2)))));
}

/** moving average (±r points), ends kept */
function smooth(p: P[], r: number): P[] {
  return p.map((_, i) => {
    if (i === 0 || i === p.length - 1) return p[i];
    const k = Math.min(r, i, p.length - 1 - i);
    let x = 0, y = 0;
    for (let j = i - k; j <= i + k; j++) { x += p[j][0]; y += p[j][1]; }
    return [x / (2 * k + 1), y / (2 * k + 1)] as P;
  });
}

/** Indices of prominent extremes of one coordinate (axis 1: peaks/troughs, 0: leftmost/rightmost) on smoothed
 * points; a wiggle smaller than `prom` is noise, not a turn. */
function extremes(s: P[], axis: 0 | 1, prom: number): number[] {
  // turning points of the sequence, then drop pairs whose swing is below prom (zig-zag filter)
  const v = s.map((q) => q[axis]), out: number[] = [];
  let dir = 0, piv = 0; // index of the running candidate extreme
  for (let i = 1; i < v.length; i++) {
    if (dir >= 0 && v[i] > v[piv]) { piv = i; if (dir === 0) dir = 1; continue; }
    if (dir <= 0 && v[i] < v[piv]) { piv = i; if (dir === 0) dir = -1; continue; }
    if (dir === 0) continue;
    if (Math.abs(v[i] - v[piv]) >= prom) { out.push(piv); dir = -dir; piv = i; }
  }
  // the first and last turn also need that swing against the curve's ends
  const end = v.length - 1;
  return out.filter((i, n) => i > 0 && i < end && (n > 0 || Math.abs(v[i] - v[0]) >= prom) && (n < out.length - 1 || Math.abs(v[i] - v[end]) >= prom));
}

/** direction at the start of the points, from the first few (one noisy pixel would tilt p1 − p0) */
function endTangent(p: P[], tol: number): P {
  let j = 1;
  while (j < p.length - 1 && len(sub(p[j], p[0])) < 4 * tol) j++;
  return norm(sub(p[j], p[0]));
}

export interface FitOpts {
  tolerance?: number;
  /** continue the curve past its first / last point along its end direction (a number = both ends) */
  extend?: number | number[];
  /** fixed direction of travel at the first / last point (unit length not needed), instead of the one measured from
   * the points: a junction shared with another edge, the seam of a closed loop (scene tool) */
  t0?: number[];
  t1?: number[];
  /** points that must be anchors (the nearest measured point is used): two paths fitted apart that share a stretch
   * get the same anchors there */
  anchors?: number[][];
  /** turn the directions at split joints and free ends for a closer fit (default true) */
  tune?: boolean;
  /** also split where the curve stays more than run.tol off its points on one side for over run.len (scene: a long
   * systematic miss inside the tolerance) */
  run?: { tol: number; len: number };
  /** join two neighbouring segments where one still fits (Potrace § 2.4): fewer anchors (scene) */
  merge?: boolean;
}

/** Points (in order, ≥ 2) → Bézier segments. Anchors at extremes with horizontal / vertical handles, then split where
 * the curve misses a point by more than tolerance (default 1, in the points' units). */
export function fitCurve(pts: number[][], o: FitOpts = {}): Seg[] {
  const tol = Math.max(0.01, o.tolerance ?? 1);
  // drop repeats (a curve can't pass a point twice in a row)
  const p: P[] = [];
  for (const q of pts) if (!p.length || len(sub(q as P, p[p.length - 1])) > 1e-9) p.push([q[0], q[1]]);
  if (p.length < 2) throw new Error('fit needs at least 2 different points.');
  const T0 = o.t0 ? norm([o.t0[0], o.t0[1]]) : null, T1 = o.t1 ? norm([o.t1[0], o.t1[1]]) : null;
  if (p.length === 2) {
    const d = sub(p[1], p[0]), k = len(d) / 3;
    return extendSegs([[p[0], T0 ? add(p[0], mul(T0, k)) : add(p[0], mul(d, 1 / 3)), T1 ? sub(p[1], mul(T1, k)) : add(p[0], mul(d, 2 / 3)), p[1]]], o.extend);
  }
  const s = smooth(p, 2), prom = 3 * tol;
  // anchors: extremes with an axis-aligned tangent (direction of travel through them)
  const cuts = new Map<number, P>();
  // found on the smoothed points, placed on the measured one (smoothing flattens a peak: the anchor would sit below
  // it and the fit would add a second anchor next to it)
  const exact = (i: number, axis: 0 | 1) => {
    const hi = s[i][axis] >= s[i - 1][axis];
    let b = i;
    for (let j = Math.max(1, i - 2); j <= Math.min(p.length - 2, i + 2); j++) if (hi ? p[j][axis] > p[b][axis] : p[j][axis] < p[b][axis]) b = j;
    return b;
  };
  // a point next to a long gap (> 3 × the usual spacing) is no extreme: the real peak may lie in the gap
  const sp = p.slice(1).map((q, i) => len(sub(q, p[i]))).sort((x, y) => x - y), gapAt = 3 * sp[sp.length >> 1];
  const nearGap = (i: number) => len(sub(p[i], p[i - 1])) > gapAt || len(sub(p[i + 1], p[i])) > gapAt;
  for (const e of extremes(s, 1, prom)) { const i = exact(e, 1), dx = p[i + 1][0] - p[i - 1][0]; if (Math.abs(dx) > 1e-9 && !nearGap(i)) cuts.set(i, [Math.sign(dx), 0]); }
  for (const e of extremes(s, 0, prom)) { const i = exact(e, 0), dy = p[i + 1][1] - p[i - 1][1]; if (Math.abs(dy) > 1e-9 && !cuts.has(i) && !nearGap(i)) cuts.set(i, [0, Math.sign(dy)]); }
  // forced anchors: the nearest inner point, tangent from the smoothed points
  const forced = new Set<number>();
  for (const q of o.anchors ?? []) {
    let bi = -1, bd = Infinity;
    for (let i = 1; i < p.length - 1; i++) { const d = len(sub(p[i], q as P)); if (d < bd) { bd = d; bi = i; } }
    if (bi > 0) { forced.add(bi); cuts.set(bi, tangentAt(s, bi)); }
  }
  // two extremes a couple of points apart (a corner-ish turn) → keep the first (a forced anchor always stays)
  const idx = [...cuts.keys()].sort((a, b) => a - b).filter((i, n, a) => n === 0 || i - a[n - 1] >= 3 || forced.has(i));
  const out: Seg[] = [];
  let from = 0, t1 = T0 ?? endTangent(p, tol);
  for (const i of [...idx, p.length - 1]) {
    const last = i === p.length - 1;
    const T = last ? null : cuts.get(i)!;
    const piece = p.slice(from, i + 1);
    const t2 = last ? (T1 ? mul(T1, -1) : endTangent([...piece].reverse(), tol)) : mul(T!, -1);
    fitPiece(piece, t1, t2, tol, out, 0, o.run);
    if (!last) t1 = T!;
    from = i;
  }
  if (o.merge) mergeJoints(out, p, tol, new Set(idx), o.run);
  if (o.tune !== false) tuneTangents(out, p, tol, new Set(idx), !T0, !T1);
  matchCurvature(out, p, tol);
  return extendSegs(out, o.extend);
}

/** a segment over points q with fixed end directions: least-squares handles, a few Newton steps; its squared and
 * largest miss */
function refit(q: P[], t1: P, t2: P): { c: Seg; sq: number; max: number; u: number[] } {
  let u = chord(q), c = generate(q, u, t1, t2), best = c, bs = sqError(q, c, u), bm = maxError(q, c, u)[0], bu = u;
  for (let k = 0; k < 8; k++) {
    u = u.map((t, i) => { const d = sub(bez(c, t), q[i]), d1 = bez1(c, t), d2 = bez2(c, t), den = dot(d1, d1) + dot(d, d2); return den ? Math.min(1, Math.max(0, t - dot(d, d1) / den)) : t; });
    c = generate(q, u, t1, t2);
    const s = sqError(q, c, u);
    if (s >= bs * 0.999) break;
    best = c; bs = s; bm = maxError(q, c, u)[0]; bu = u;
  }
  return { c: best, sq: bs, max: bm, u: bu };
}

/** point index each segment ends on (segments start and end on measured points, in order); null if they don't */
function segEnds(out: Seg[], p: P[]): number[] | null {
  const ends: number[] = [0];
  for (let k = 0, i = 0; k < out.length; k++) {
    const e = out[k][3];
    let j = i;
    while (j < p.length - 1 && len(sub(p[j], e)) > 1e-6) j++;
    ends.push(j); i = j;
  }
  return ends[ends.length - 1] === p.length - 1 ? ends : null;
}

/** Tracer item 6 (2026-12-02, Potrace § 2.4): a joint the fitter split at (not an extreme, not a forced anchor) is
 * dropped when one segment over both pieces' points, with their outer directions, stays within tolerance (and has no
 * long one-sided miss): splits are found top-down, so a joint chosen early often turns out not to be needed. */
export function mergeJoints(out: Seg[], p: P[], tol: number, fixedAt: Set<number>, run?: Run): void {
  const ends = segEnds(out, p);
  if (!ends) return;
  for (let k = 0; k + 1 < out.length; ) {
    if (fixedAt.has(ends[k + 1])) { k++; continue; }
    const A = out[k], B = out[k + 1];
    // a corner (two directions) stays
    if (dot(norm(sub(A[3], A[2])), norm(sub(B[1], B[0]))) < 0.97) { k++; continue; }
    const q = p.slice(ends[k], ends[k + 2] + 1);
    if (q.length < 3) { k++; continue; }
    const r = refit(q, norm(sub(A[1], A[0])), norm(sub(B[2], B[3])));
    if (r.max > tol || (run && worstRun(q, r.c, r.u, run) > 0)) { k++; continue; }
    out.splice(k, 2, r.c);
    ends.splice(k + 1, 1);
  }
}

const rot = (v: P, a: number): P => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];

/** P5 (2026-11-29): the direction at each joint the fitter split at (not an extreme with its axis-aligned handles, not
 * a forced anchor) and at a free end was taken from the neighbouring points only; it is turned in steps (6° down to
 * 0.4°, one pass: a second added 0.03 points for 22 % more analyze time) while that lowers the squared miss of the two segments beside it and keeps both within tolerance. Same
 * anchors, closer curves (a cup's side sat 0.66 px off its points over one 320 px segment). */
export function tuneTangents(out: Seg[], p: P[], tol: number, fixedAt: Set<number>, freeStart: boolean, freeEnd: boolean): void {
  if (!out.length || p.length < 3) return;
  // across a long gap nothing holds the curve (as for the polish in fitPiece): left as fitted
  const sp = p.slice(1).map((q, i) => len(sub(q, p[i]))).sort((x, y) => x - y);
  if (sp[sp.length - 1] > Math.max(4, 8 * sp[sp.length >> 1])) return;
  // the point index each segment ends on (segments start and end on measured points, in order)
  const ends: number[] = [0];
  for (let k = 0, i = 0; k < out.length; k++) {
    const e = out[k][3];
    let j = i;
    while (j < p.length - 1 && len(sub(p[j], e)) > 1e-6) j++;
    ends.push(j); i = j;
  }
  if (ends[ends.length - 1] !== p.length - 1) return;
  const pts = (k: number) => p.slice(ends[k], ends[k + 1] + 1);
  const dir0 = (c: Seg): P => norm(sub(c[1], c[0])), dir1 = (c: Seg): P => norm(sub(c[2], c[3]));
  const cur = out.map((c, k) => { const q = pts(k); return q.length > 2 ? refit(q, dir0(c), dir1(c)) : null; });
  const ok = (r: { max: number } | null, was: { max: number } | null) => !!r && r.max <= Math.max(tol, was?.max ?? 0) + 1e-9;
  for (let pass = 0; pass < 1; pass++) {
    // inner joints
    for (let k = 0; k + 1 < out.length; k++) {
      if (fixedAt.has(ends[k + 1])) continue;
      const A = out[k], B = out[k + 1], qa = pts(k), qb = pts(k + 1);
      if (qa.length < 3 || qb.length < 3) continue;
      let T = dir0(B), base = (cur[k]?.sq ?? Infinity) + (cur[k + 1]?.sq ?? Infinity);
      if (!Number.isFinite(base)) continue;
      // a smooth joint only (a corner keeps its two directions)
      if (dot(norm(sub(A[3], A[2])), T) < 0.999) continue;
      for (const deg of [6, 3, 1.5, 0.8, 0.4]) for (let improved = true; improved; ) {
        improved = false;
        for (const sgn of [1, -1]) {
          const T2 = rot(T, (sgn * deg * Math.PI) / 180);
          const ra = refit(qa, dir0(out[k]), mul(T2, -1)), rb = refit(qb, T2, dir1(out[k + 1]));
          if (ra.sq + rb.sq < base * 0.999 && ok(ra, cur[k]) && ok(rb, cur[k + 1])) {
            out[k] = ra.c; out[k + 1] = rb.c; cur[k] = ra; cur[k + 1] = rb; base = ra.sq + rb.sq; T = T2; improved = true; break;
          }
        }
      }
    }
    // free ends
    for (const [k, start] of [[0, true], [out.length - 1, false]] as [number, boolean][]) {
      if ((start && !freeStart) || (!start && !freeEnd)) continue;
      const q = pts(k);
      if (q.length < 3 || !cur[k]) continue;
      let T = start ? dir0(out[k]) : dir1(out[k]);
      for (const deg of [6, 3, 1.5, 0.8, 0.4]) for (let improved = true; improved; ) {
        improved = false;
        for (const sgn of [1, -1]) {
          const T2 = rot(T, (sgn * deg * Math.PI) / 180);
          const r = start ? refit(q, T2, dir1(out[k])) : refit(q, dir0(out[k]), T2);
          if (r.sq < cur[k]!.sq * 0.999 && ok(r, cur[k])) { out[k] = r.c; cur[k] = r; T = T2; improved = true; break; }
        }
      }
    }
  }
}

/** signed curvature of a cubic at its start (end = false) or end */
function curvEnd(c: Seg, end: boolean): number {
  const [a, b, q] = end ? [c[3], c[2], c[1]] : [c[0], c[1], c[2]];
  const d1 = sub(b, a), d2 = sub(q, b), L = len(d1);
  if (L < 1e-9) return 0;
  return ((end ? -1 : 1) * (2 / 3) * (d1[0] * d2[1] - d1[1] * d2[0])) / (L * L * L);
}

/** Curvature continuity (G2) at smooth joints: the two handle lengths at each joint are scaled so the
 * curvature is the same on both sides, where that keeps the curve within tolerance of its points — a designer's
 * curve has no sudden change of bend at an anchor (roadmap "Curve fit, rest"). Tangents and anchors stay. */
export function matchCurvature(out: Seg[], p: P[], tol: number): void {
  if (out.length < 2) return;
  // the points each segment was fitted to: segments start and end on measured points, in order
  const ends: number[] = [0];
  for (let k = 0, i = 0; k < out.length; k++) {
    const e = out[k][3];
    let j = i;
    while (j < p.length - 1 && len(sub(p[j], e)) > 1e-6) j++;
    ends.push(j); i = j;
  }
  const S = 24;
  // a point's miss: nearest of samples ~1 unit apart, refined by a ternary search around it (a coarse sampling alone
  // would read as a miss); points are in curve order, so the search for the next one starts where this one ended
  const err = (c: Seg, k: number) => {
    const n = Math.max(S, Math.ceil(len(sub(c[1], c[0])) + len(sub(c[2], c[1])) + len(sub(c[3], c[2])))), pts = Array.from({ length: n + 1 }, (_, j) => bez(c, j / n));
    let m = 0, j0 = 0;
    for (let i = ends[k]; i <= ends[k + 1]; i++) {
      let bj = j0, bd = Infinity;
      for (let j = j0; j <= n; j++) { const d = len(sub(pts[j], p[i])); if (d < bd) { bd = d; bj = j; } else if (d > bd + 4) break; }
      j0 = Math.max(0, bj - 2);
      let lo = Math.max(0, bj - 1) / n, hi = Math.min(n, bj + 1) / n;
      for (let it = 0; it < 6; it++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (len(sub(bez(c, a), p[i])) < len(sub(bez(c, b), p[i]))) hi = b; else lo = a; }
      m = Math.max(m, Math.min(bd, len(sub(bez(c, (lo + hi) / 2), p[i]))));
    }
    return m;
  };
  // also near the old curve everywhere (a long gap has no points to check against)
  const moved = (x: Seg, y: Seg) => { let m = 0; for (let i = 1; i < S; i++) m = Math.max(m, len(sub(bez(x, i / S), bez(y, i / S)))); return m; };
  const gap = (x: number, y: number) => Math.abs(x - y) / (Math.abs(x) + Math.abs(y));
  for (let k = 0; k + 1 < out.length; k++) {
    const A = out[k], B = out[k + 1], ta = sub(A[3], A[2]), tb = sub(B[1], B[0]), la = len(ta), lb = len(tb);
    if (la < 1e-9 || lb < 1e-9 || Math.abs(ta[0] * tb[1] - ta[1] * tb[0]) > 1e-3 * la * lb || dot(ta, tb) <= 0) continue; // not a smooth joint
    const ka = curvEnd(A, true), kb = curvEnd(B, false);
    if (ka * kb <= 0) continue; // an inflection at the joint: nothing to match
    const g0 = gap(ka, kb);
    if (g0 < 0.05) continue;
    const ua = norm(sub(A[2], A[3])), ub = norm(tb), cand: { g: number; A: Seg; B: Seg }[] = [];
    for (let ia = 0; ia <= 18; ia++) for (let ib = 0; ib <= 18; ib++) {
      const fa = 0.8 + ia * 0.025, fb = 0.8 + ib * 0.025;
      const A2: Seg = [A[0], A[1], add(A[3], mul(ua, la * fa)), A[3]], B2: Seg = [B[0], add(B[0], mul(ub, lb * fb)), B[2], B[3]];
      const g = gap(curvEnd(A2, true), curvEnd(B2, false));
      if (g < g0 - 1e-6) cand.push({ g, A: A2, B: B2 });
    }
    if (!cand.length) continue;
    cand.sort((x, y) => x.g - y.g);
    const lim = Math.max(tol, err(A, k), err(B, k + 1));
    // the best match that keeps the fit: candidates in order, the error checked only for the few tried
    for (const c of cand.slice(0, 12)) {
      if (moved(c.A, A) > tol / 2 || moved(c.B, B) > tol / 2) continue;
      if (err(c.A, k) <= lim && err(c.B, k + 1) <= lim) { out[k] = c.A; out[k + 1] = c.B; break; }
    }
  }
}

/** Straight continuation along the end directions (handles on the line: no kink), for shapes that must run past the
 * bleed or under a clip edge. */
function extendSegs(segs: Seg[], ext?: number | number[]): Seg[] {
  const [a, b] = typeof ext === 'number' ? [ext, ext] : ext ?? [0, 0];
  const dir = (p: P, q: P, r: P) => norm(len(sub(q, p)) > 1e-9 ? sub(q, p) : sub(r, p)); // from p toward q (or r)
  const out = segs.slice();
  if (a > 0) {
    const c = segs[0], T = dir(c[0], c[1], c[3]), q = sub(c[0], mul(T, a));
    out.unshift([q, add(q, mul(T, a / 3)), sub(c[0], mul(T, a / 3)), c[0]]);
  }
  if (b > 0) {
    const c = segs[segs.length - 1], T = dir(c[3], c[2], c[0]), q = sub(c[3], mul(T, b));
    out.push([c[3], sub(c[3], mul(T, b / 3)), add(q, mul(T, b / 3)), q]);
  }
  return out;
}

/** 4-point projective map: from[i] → to[i] (photo corners → panel corners). Solves the 8 coefficients. */
export function projective(from: number[][], to: number[][]): (p: number[]) => number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) { // Gauss–Jordan with partial pivoting
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-12) throw new Error('map: the four points must form a quadrilateral (no three in a line).');
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j]; }
  }
  const h = A.map((row, i) => row[8] / row[i]);
  return ([x, y]) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
}

const f = (v: number) => String(Math.round(v * 100) / 100);
const curve = (segs: Seg[]) => segs.map((c) => ` C${c.slice(1).map((q) => f(q[0]) + ' ' + f(q[1])).join(' ')}`).join('');

/** Loops (each a run of joined segments) → SVG path data, one subpath per loop; closed adds Z to each. */
export function segsToD(loops: Seg[][], closed = true): string {
  return loops.filter((g) => g.length).map((g) => 'M' + f(g[0][0][0]) + ' ' + f(g[0][0][1]) + curve(g) + (closed ? ' Z' : '')).join(' ');
}

/** create_path {fit}: one point list (an open or closed curve) or several (fitted one by one, joined by straight
 * lines: a band = top edge left → right, then the bottom edge right → left, closed) → SVG path data. */
export function fitToD(fit: number[][] | number[][][], closed: boolean, o: FitOpts = {}): { d: string; anchors: number } {
  const parts = (Array.isArray(fit[0]?.[0]) ? fit : [fit]) as number[][][];
  const ext = typeof o.extend === 'number' ? [o.extend, o.extend] : o.extend ?? [0, 0];
  const raw = parts.map((pts) => fitCurve(pts, { ...o, extend: undefined }));
  // a list that runs on into the next one (same direction at the joint: sub-lists of one edge, a shared stretch) is
  // not extended there — that made spikes at every inner joint; a band's turn (top → bottom reversed) is
  const endDir = (g: Seg[]) => { const c = g[g.length - 1]; return norm(sub(c[3], len(sub(c[3], c[2])) > 1e-9 ? c[2] : c[0])); };
  const startDir = (g: Seg[]) => { const c = g[0]; return norm(sub(len(sub(c[1], c[0])) > 1e-9 ? c[1] : c[3], c[0])); };
  const runsOn = (i: number) => i + 1 < raw.length && dot(endDir(raw[i]), startDir(raw[i + 1])) > 0.5;
  let d = '', anchors = 0;
  raw.forEach((g, n) => {
    const segs = extendSegs(g, [n === 0 || !runsOn(n - 1) ? ext[0] : 0, !runsOn(n) ? ext[1] : 0]);
    const s0 = segs[0][0];
    d += (n === 0 ? 'M' : ' L') + f(s0[0]) + ' ' + f(s0[1]) + curve(segs);
    anchors += segs.length + 1;
  });
  return { d: d + (closed ? ' Z' : ''), anchors };
}

export interface ShadeOpts extends FitOpts {
  to: number | number[][];
  steps?: number;
  opacity?: number;
  /** fade the stack to nothing over this length at both ends (a stack ending inside the panel otherwise cuts a seam) */
  taper?: number;
  /** move the near side this far outward (the shape's own clip then makes the crisp edge: no hairline) */
  lift?: number;
}

/** create_path {fit, shade}: shading that follows a curve. Under (or beside) the fitted edge, a fade from `opacity`
 * at the edge to nothing at `to` (a distance, or the next edge's points), built as stacked paths: each one's near
 * side is the fitted edge (crisp; or lifted outward when the stack is clipped by its shape), its far side lies
 * k/(N+1) of the way to `to`. Multiply-stacked, they give a linear fade with no gradient mesh (recreate-shading.md § 7).
 * `parts`: the edge as one list or several (fitted one by one, as in fit). Returns path data and the opacity of each step. */
export function shadeToD(parts: number[][][], o: ShadeOpts): { ds: string[]; opacity: number } {
  const segsOf = parts.map((pts) => fitCurve(pts, { tolerance: o.tolerance }));
  const pts = parts.flat();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const ax = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 0 : 1, bx = 1 - ax; // along, across
  // the fitted edge, sampled densely and ordered along its main axis
  const s: number[][] = [];
  for (const segs of segsOf) for (const c of segs) for (let i = 0; i <= 40; i++) s.push(bez(c, i / 40));
  const forward = s[s.length - 1][ax] >= s[0][ax];
  s.sort((p, q) => p[ax] - q[ax]);
  const at = (l: number[][], u: number) => {
    if (u <= l[0][ax]) return l[0][bx];
    for (let i = 1; i < l.length; i++) if (l[i][ax] >= u) { const a = l[i - 1], b = l[i], k = (u - a[ax]) / ((b[ax] - a[ax]) || 1); return a[bx] + k * (b[bx] - a[bx]); }
    return l[l.length - 1][bx];
  };
  const ext = typeof o.extend === 'number' ? [o.extend, o.extend] : o.extend ?? [0, 0];
  const u0 = s[0][ax] - (forward ? ext[0] : ext[1]), u1 = s[s.length - 1][ax] + (forward ? ext[1] : ext[0]);
  const n = 80, U = Array.from({ length: n + 1 }, (_, i) => u0 + (u1 - u0) * i / n);
  const to = typeof o.to === 'number' ? null : [...o.to].sort((p, q) => p[ax] - q[ax]);
  // past the ends of `to`, the distance stays as it was there (the far edge runs on parallel, not level)
  const clamp = (u: number) => (to ? Math.max(to[0][ax], Math.min(to[to.length - 1][ax], u)) : u);
  const raw = U.map((u) => (to ? at(to, clamp(u)) - at(s, clamp(u)) : (o.to as number)));
  // window minimum, then smoothing along the edge: where the far edge jumps (a new edge appears, two merge or cross)
  // a plain distance makes a seam (recreate-shading.md § 7)
  const win = (a: number[], r: number, fn: (v: number[]) => number) => a.map((_, i) => fn(a.slice(Math.max(0, i - r), Math.min(n, i + r) + 1)));
  const toward = (v: number[]) => v.reduce((m, x) => (Math.abs(x) < Math.abs(m) ? x : m));
  const gap = win(win(raw, 3, toward), 4, (v) => v.reduce((t, x) => t + x, 0) / v.length);
  const total = Math.min(100, Math.max(0, o.opacity ?? 30)) / 100;
  // steps of ~1.5 %: fewer, stronger steps show as contour bands (v6: 50 % in 16 steps of 4.5 % looked pixelated);
  // under ~1.5 % Illustrator drops a step. 6–48 of them
  const N = Math.round(o.steps ?? Math.max(6, Math.min(48, total / 0.015)));
  const a = 1 - Math.pow(1 - total, 1 / N);
  const sign = Math.sign(gap.reduce((t, x) => t + x, 0)) || 1, lift = o.lift ?? 0;
  const xy = (u: number, v: number) => (ax === 0 ? [u, v] : [v, u]);
  // near side: the exact curve(s), extended; or, lifted, a dense polyline just outside the edge
  const exact = () => {
    const segs = segsOf.map((g, i) => extendSegs(g, [i === 0 ? ext[0] : 0, i === segsOf.length - 1 ? ext[1] : 0]));
    return segs.map((g, i) => (i === 0 ? 'M' : ' L') + f(g[0][0][0]) + ' ' + f(g[0][0][1]) + curve(g)).join('');
  };
  const lifted = () => { const l = U.map((u) => xy(u, at(s, u) - sign * lift)); if (!forward) l.reverse(); return l.map((p, i) => (i ? ' L' : 'M') + f(p[0]) + ' ' + f(p[1])).join(''); };
  const near = lift > 0 ? lifted() : exact();
  const taper = Math.max(0, o.taper ?? 0);
  const ds: string[] = [];
  for (let k = 1; k <= N; k++) {
    // k/(N+1): the last step stops short of the far edge (exactly on it leaves a hairline sliver)
    const far = U.map((u, i) => xy(u, at(s, u) + gap[i] * k / (N + 1)));
    if (forward) far.reverse(); // back along the far side, against the edge's direction
    let d = near + far.map((p) => ' L' + f(p[0]) + ' ' + f(p[1])).join('') + ' Z';
    if (taper > 0) {
      // step k covers a shorter stretch: fewer steps overlap toward the ends, so the shade fades out there
      const cut = taper * k / N, v0 = u0 + cut, v1 = u1 - cut;
      if (v1 - v0 < 1e-6) continue;
      const span = U.filter((u) => u >= v0 && u <= v1), all = [v0, ...span, v1];
      const nearL = all.map((u) => xy(u, at(s, u) - sign * lift)), farL = all.map((u) => xy(u, at(s, u) + gap[Math.round((u - u0) / ((u1 - u0) || 1) * n)] * k / (N + 1))).reverse();
      d = [...nearL, ...farL].map((p, i) => (i ? ' L' : 'M') + f(p[0]) + ' ' + f(p[1])).join('') + ' Z';
    }
    ds.push(d);
  }
  return { ds, opacity: Math.round(a * 10000) / 100 };
}

/** Bilinear map between two quadrilaterals (TL, TR, BR, BL), the scene's `bilinear` rectify (tapered faces): a point
 * in `from` → its (u, v) by Newton on the bilinear equation → the same (u, v) in `to` (F20: create_path {map} was
 * projective only, so parts drawn by hand sat ~40 px off a bilinear scene). */
export function bilinearMap(from: number[][], to: number[][]): (p: number[]) => number[] {
  const [A, B, C, D] = from, at = (q: number[][], u: number, v: number) => [0, 1].map((k) => (1 - v) * ((1 - u) * q[0][k] + u * q[1][k]) + v * ((1 - u) * q[3][k] + u * q[2][k]));
  return (p) => {
    let u = 0.5, v = 0.5;
    for (let it = 0; it < 30; it++) {
      const f = at(from, u, v), ex = f[0] - p[0], ey = f[1] - p[1];
      // partial derivatives of the bilinear map
      const du = [0, 1].map((k) => (1 - v) * (B[k] - A[k]) + v * (C[k] - D[k])), dv = [0, 1].map((k) => (1 - u) * (D[k] - A[k]) + u * (C[k] - B[k]));
      const det = du[0] * dv[1] - du[1] * dv[0];
      if (Math.abs(det) < 1e-12) break;
      const su = (ex * dv[1] - ey * dv[0]) / det, sv = (du[0] * ey - du[1] * ex) / det;
      u -= su; v -= sv;
      if (Math.abs(su) + Math.abs(sv) < 1e-10) break;
    }
    return at(to, u, v);
  };
}

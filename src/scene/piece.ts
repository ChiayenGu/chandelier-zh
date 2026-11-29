// scene: one piece's shape model (analyze.ts models()), a pure function of plain data so the worker pool can run it
// on another thread (pool.ts). Input: the piece's sub-pixel edge loop, the part of it that shows, its trace.
import { bez, type Seg, type P } from '../fitcurve.js';
import { rasterize } from './raster.js';
import { candidates, cubicT, fitModels, missStats, partOptions, partZones, pickModel, splitParts, type Model, type ModelKind } from './models.js';

/** anchors a model writes (leaf+ may add one or two: it is fitted only where a leaf is) */
const MODEL_ANCHORS: Record<string, number> = { leaf: 2, stroke: 2, quad: 4, band: 4, knob: 5, capsule: 6, rounded: 8 };

export type Drawn = { loops: Seg[][]; kind: string; stroke?: { segs: Seg[]; width: number } } | null;

export interface PieceIn {
  /** the closed loop of sub-pixel edge points */
  loop: P[];
  /** where the piece shows (= loop when all of it does) */
  vis: P[];
  /** every point of it shows */
  full: boolean;
  /** its traced outline */
  trace: Seg[];
  area: number;
  bbox: number[];
}

/** mean offset (px) between two outlines' fills: their non-overlapping area over b's length (a window around box) */
function fillOffset(a: Seg[][], b: Seg[][], box: number[]): number {
  const [x0, y0] = [box[0] - 6, box[1] - 6], W = box[2] - box[0] + 13, H = box[3] - box[1] + 13;
  const at = (l: Seg[][]) => rasterize([{ loops: l.map((g) => g.map((c) => c.map((p) => [p[0] - x0, p[1] - y0]) as Seg)), rgb: [255, 255, 255] }], W, H, { bg: [0, 0, 0] }).img.rgb;
  const ra = at(a), rb = at(b);
  let xor = 0, per = 0;
  for (let i = 0; i < W * H; i++) xor += Math.abs(ra[i * 3] - rb[i * 3]) / 255;
  for (const l of b) for (const c of l) for (let k = 0; k < 8; k++) { const p = bez(c, k / 8), q = bez(c, (k + 1) / 8); per += Math.hypot(q[0] - p[0], q[1] - p[1]); }
  return xor / (per || 1);
}

/** the trace's miss and the model kinds worth fitting: no more anchors than the trace, or a capsule / rounded rect
 * that may fit clearly closer (a 2-anchor trace stays a trace) */
export function pieceKinds({ loop, vis, trace }: PieceIn): { kinds: ModelKind[]; tr: { mean: number; p95: number } } {
  const n = trace.length, tr = missStats(trace, vis);
  return { kinds: candidates(loop).filter((k) => n > 2 && (MODEL_ANCHORS[k] <= n || k === 'capsule' || k === 'rounded')), tr };
}

/** the kinds fitted in one task: a band starts from the stroke's fit, so the two go together */
export function kindGroups(kinds: ModelKind[]): ModelKind[][] {
  const out: ModelKind[][] = [], sb = kinds.filter((k) => k === 'stroke' || k === 'band');
  for (const k of kinds) if (k !== 'stroke' && k !== 'band') out.push([k]);
  if (sb.length) out.push(sb);
  return out;
}

/** one task of a piece's models (pool: one per kind group, so a large piece's fits run side by side) */
export interface ModelsIn { loop: P[]; area: number; kinds: ModelKind[]; full: boolean; budget: number }
export const fitModelsTask = (x: ModelsIn): Model[] => fitModels(x.loop, x.area, x.kinds, x.full, x.budget);

/** the models of every group back in the order of `kinds` (as one fitModels call returns them: the pick breaks ties
 * by that order) */
export function inKindOrder(kinds: ModelKind[], groups: ModelKind[][], fitted: Model[][]): Model[] {
  return kinds.flatMap((k) => fitted[groups.findIndex((g) => g.includes(k))].filter((m) => m.kind === k));
}

export const drawnOf = (pick: Model): Drawn => ({ loops: [pick.segs], kind: pick.kind, ...(pick.stroke ? { stroke: { segs: pick.stroke.segs, width: pick.stroke.width } } : {}) });

/** a piece no model fits as a whole: where it would be cut at its necks (null: not cut — too few anchors, hidden
 * in part, no neck). Pool task 'split'. */
export function splitPiece({ loop, full, trace, area }: PieceIn): { parts: P[][]; cuts: [P, P][] } | null {
  if (!full || trace.length <= 8) return null;
  const sp = splitParts(loop, Math.max(120, area * 0.04));
  return sp.parts.length > 1 ? sp : null;
}

/** one part's model options (pool task 'part') */
export interface PartIn { part: P[]; cuts: [P, P][]; trace: Seg[] }
export const partOptionsTask = (x: PartIn): Model[] | null => partOptions(x.part, x.cuts, x.trace);

/** de Casteljau: the cubic's piece from t0 to t1 */
function subSeg(c: Seg, t0: number, t1: number): Seg {
  const split = (s: Seg, t: number): [Seg, Seg] => {
    const l = (a: P, b: P): P => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    const ab = l(s[0], s[1]), bc = l(s[1], s[2]), cd = l(s[2], s[3]), abc = l(ab, bc), bcd = l(bc, cd), m = l(abc, bcd);
    return [[s[0], ab, abc, m], [m, bcd, cd, s[3]]];
  };
  const right = split(c, t0)[1];
  return t1 >= 1 ? right : split(right, (t1 - t0) / (1 - t0))[0];
}

/** where on a closed outline a point is nearest: segment and parameter */
function nearestOn(segs: Seg[], p: P): { i: number; t: number } {
  let bi = 0, bt = 0, bd = Infinity;
  segs.forEach((c, i) => { for (let k = 0; k <= 64; k++) { const q = bez(c, k / 64), d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; bi = i; bt = k / 64; } } });
  for (let h = 1 / 128; h > 1e-4; h /= 2) for (const t of [bt - h, bt + h]) { if (t < 0 || t > 1) continue; const q = bez(segs[bi], t), d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; bt = t; } }
  return { i: bi, t: bt };
}

/** the closed outline's run from a to b, forward */
function runOf(segs: Seg[], a: P, b: P): Seg[] {
  const A = nearestOn(segs, a), B = nearestOn(segs, b), n = segs.length, out: Seg[] = [];
  if (A.i === B.i && A.t < B.t) return [subSeg(segs[A.i], A.t, B.t)];
  if (A.t < 1 - 1e-6) out.push(subSeg(segs[A.i], A.t, 1));
  for (let i = (A.i + 1) % n; i !== B.i; i = (i + 1) % n) out.push(segs[i]);
  if (B.t > 1e-6) out.push(subSeg(segs[B.i], 0, B.t));
  return out;
}

const signedArea = (segs: Seg[]) => { let a = 0; for (const c of segs) for (let k = 0; k < 8; k++) { const p = bez(c, k / 8), q = bez(c, (k + 1) / 8); a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const tangent = (c: Seg, t: number): P => {
  const s = 1 - t, d = [0, 1].map((k) => 3 * s * s * (c[1][k] - c[0][k]) + 6 * s * t * (c[2][k] - c[1][k]) + 3 * t * t * (c[3][k] - c[2][k])), l = Math.hypot(d[0], d[1]) || 1;
  return [d[0] / l, d[1] / l];
};

/** from loop point i, up to `max` points in direction dir: the first where the model's curve and the trace pass
 * within 0.2 px of each other and run within 8° (else the closest such pair) — a joint without a bump or a kink */
function joint(model: Seg[], tr: Seg[], loop: P[], i: number, dir: number, max: number): number {
  const n = loop.length;
  let best = i, bs = Infinity;
  for (let m = 0, k = i; m <= max; m++, k = (k + dir + n) % n) {
    const A = nearestOn(model, loop[k]), M = bez(model[A.i], A.t), B = nearestOn(tr, M), T = bez(tr[B.i], B.t);
    const ta = tangent(model[A.i], A.t), tb = tangent(tr[B.i], B.t);
    const d = Math.hypot(M[0] - T[0], M[1] - T[1]), ang = Math.acos(Math.min(1, Math.abs(ta[0] * tb[0] + ta[1] * tb[1]))) * (180 / Math.PI);
    if (d < 0.2 && ang < 8) return k;
    if (d / 0.2 + ang / 8 < bs) { bs = d / 0.2 + ang / 8; best = k; }
  }
  return best;
}
const reversed = (segs: Seg[]) => segs.map((c) => [c[3], c[2], c[1], c[0]] as Seg).reverse();

/** a piece cut into parts as one outline: each modelled part's own curves away from where the parts meet, the
 * piece's trace through the junctions (the fillet where a kernel flows into its stem, the notch between two kernels
 * — overlapping models made a step and filled the notch, 2026-11-29) and along a part no model fits. At each joint
 * the trace's end moves onto the model's and its handle turns along the model's tangent: no kink. */
export function joinParts(loop: P[], trace: Seg[], parts: P[][], cuts: [P, P][], models: (Model | null)[]): Seg[] | null {
  let poly = 0;
  for (let i = 0; i < loop.length; i++) { const p = loop[i], q = loop[(i + 1) % loop.length]; poly += p[0] * q[1] - q[0] * p[1]; }
  const along = (segs: Seg[]) => (Math.sign(signedArea(segs)) === Math.sign(poly) ? segs : reversed(segs));
  const tr = along(trace), outl = models.map((m) => (m ? along(m.segs) : null));
  // each loop point: the part whose model draws it, or -1 (the trace)
  const key = (p: P) => `${p[0]},${p[1]}`, owner = new Map<string, number>();
  parts.forEach((part, k) => {
    if (!models[k]) return;
    const zs = partZones(part, cuts);
    for (const q of part) if (zs.every((z) => Math.hypot(q[0] - z.p[0], q[1] - z.p[1]) > z.r)) owner.set(key(q), k);
  });
  const own = loop.map((q) => owner.get(key(q)) ?? -1), n = loop.length;
  // runs of one owner, starting where the owner changes; a model run of a few points stays on the trace
  const start = own.findIndex((o, i) => o !== own[(i - 1 + n) % n]);
  if (start < 0) return null;
  let runs: { o: number; a: number; b: number }[] = [];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n, last = runs[runs.length - 1];
    if (last && last.o === own[i]) last.b = i; else runs.push({ o: own[i], a: i, b: i });
  }
  runs = runs.map((r) => (r.o >= 0 && ((r.b - r.a + n) % n) < 4 ? { ...r, o: -1 } : r));
  runs = runs.reduce<typeof runs>((acc, r) => { const l = acc[acc.length - 1]; if (l && l.o === r.o) l.b = r.b; else acc.push({ ...r }); return acc; }, []);
  if (runs.length > 1 && runs[0].o === runs[runs.length - 1].o) { runs[0].a = runs[runs.length - 1].a; runs.pop(); }
  const mods = runs.filter((r) => r.o >= 0);
  if (!mods.length) return null;
  // each model run's ends moved in to where the model and the trace meet: a model leaves the points near a junction
  // (a stem drawn as a leaf turns to its tip there), and a joint where they have parted is a bump
  for (const r of mods) {
    const len = (r.b - r.a + n) % n, m = outl[r.o]!;
    r.a = joint(m, tr, loop, r.a, 1, Math.floor(len / 3));
    r.b = joint(m, tr, loop, r.b, -1, Math.floor(len / 3));
  }
  // the model runs, then the trace from each one's end to the next one's start
  const drawn = mods.map((r) => runOf(outl[r.o]!, loop[r.a], loop[r.b]));
  const out: Seg[] = [];
  drawn.forEach((m, k) => {
    const next = drawn[(k + 1) % drawn.length], end = m[m.length - 1][3], to = next[0][0];
    const gap = runOf(tr, end, to).map((c) => c.map((p) => [p[0], p[1]] as P) as Seg);
    if (!gap.length) gap.push([end, end, to, to]);
    const g0 = gap[0], g1 = gap[gap.length - 1];
    const tOut = [end[0] - m[m.length - 1][2][0], end[1] - m[m.length - 1][2][1]], tIn = [next[0][1][0] - to[0], next[0][1][1] - to[1]];
    const h0 = Math.hypot(g0[1][0] - g0[0][0], g0[1][1] - g0[0][1]) || Math.hypot(g0[3][0] - g0[0][0], g0[3][1] - g0[0][1]) / 3;
    const h1 = Math.hypot(g1[3][0] - g1[2][0], g1[3][1] - g1[2][1]) || Math.hypot(g1[3][0] - g1[0][0], g1[3][1] - g1[0][1]) / 3;
    const l0 = Math.hypot(tOut[0], tOut[1]) || 1, l1 = Math.hypot(tIn[0], tIn[1]) || 1, u0: P = [tOut[0] / l0, tOut[1] / l0], u1: P = [tIn[0] / l1, tIn[1] / l1];
    g0[0] = end; g0[1] = [end[0] + h0 * u0[0], end[1] + h0 * u0[1]];
    g1[3] = to; g1[2] = [to[0] - h1 * u1[0], to[1] - h1 * u1[1]];
    // the junction as one cubic on its edge points, leaving and arriving along the models, when it follows them as
    // closely as the trace's stretch there (a fillet, a notch's U-turn): one anchor per joint
    const chain: P[] = [];
    for (let i = mods[k].b; ; i = (i + 1) % n) { chain.push(loop[i]); if (i === mods[(k + 1) % mods.length].a) break; }
    if (gap.length > 1 && chain.length >= 4) {
      const one = cubicT(chain, end, to, u0, u1), a = missStats([one], chain), b = missStats(gap, chain);
      if (a.mean <= b.mean + 0.05 && a.p95 <= b.p95 + 0.2) { out.push(...m, one); return; }
    }
    out.push(...m, ...gap);
  });
  return out;
}

/** the parts drawn as one outline (joinParts) when at least one part has a model, it fills like the trace, and it
 * has fewer anchors than the trace or as many and no further off (as pickModel) */
export function finishParts({ loop, trace, bbox }: PieceIn, tr: { mean: number; p95: number }, parts: P[][], cuts: [P, P][], found: (Model[] | null)[]): Drawn {
  if (found.every((o) => !o)) return null;
  const segs = joinParts(loop, trace, parts, cuts, found.map((o) => o?.[0] ?? null));
  if (!segs || segs.length > trace.length) return null;
  const ms = missStats(segs, loop);
  if (segs.length === trace.length && ms.mean > tr.mean) return null;
  if (ms.mean > Math.max(0.3, tr.mean + 0.05) || ms.p95 > Math.max(1, tr.p95 + 0.4) || fillOffset([segs], [trace], bbox) > Math.max(0.35, tr.mean + 0.1)) return null;
  return { loops: [segs], kind: found.map((o) => o?.[0].kind ?? 'trace').join('+') };
}

/** a piece no model fits as a whole: cut at its necks into parts drawn as one joined outline, or null */
export function fitPieceParts(inp: PieceIn, tr: { mean: number; p95: number }): Drawn {
  const sp = splitPiece(inp);
  if (!sp) return null;
  const options = sp.parts.map((part) => partOptions(part, sp.cuts, inp.trace));
  return finishParts(inp, tr, sp.parts, sp.cuts, options);
}

/** the model drawn for a piece instead of its trace, or null (models.ts pickModel; parts at necks, joinParts) — what
 * analyze's models() computes in two pooled rounds */
export function fitPiece(inp: PieceIn): Drawn {
  const { kinds, tr } = pieceKinds(inp), n = inp.trace.length;
  const pick = kinds.length ? pickModel(fitModels(inp.loop, inp.area, kinds, inp.full, Math.max(0.3, tr.mean + 0.05)), { anchors: n, miss: tr.mean, p95: tr.p95 }, inp.vis, inp.full) : null;
  return pick ? drawnOf(pick) : fitPieceParts(inp, tr);
}

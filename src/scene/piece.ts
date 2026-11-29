// scene: one piece's shape model (analyze.ts models()), a pure function of plain data so the worker pool can run it
// on another thread (pool.ts). Input: the piece's sub-pixel edge loop, the part of it that shows, its trace.
import { bez, type Seg, type P } from '../fitcurve.js';
import { rasterize } from './raster.js';
import { candidates, combineParts, fitModels, missStats, partOptions, pickModel, splitParts, type Model, type ModelKind } from './models.js';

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
export interface PartIn { part: P[]; cuts: [P, P][]; trace: { miss: number; p95: number } }
export const partOptionsTask = (x: PartIn): Model[] | null => partOptions(x.part, x.cuts, x.trace);

/** the parts' options drawn as one compound shape, when it has fewer anchors than the trace and fills like it */
export function finishParts({ trace, bbox }: PieceIn, tr: { mean: number; p95: number }, cuts: [P, P][], options: (Model[] | null)[]): Drawn {
  if (options.some((o) => !o)) return null;
  const fp = combineParts(options as Model[][], cuts);
  if (fp && fp.loops.reduce((a, l) => a + l.length, 0) < trace.length && fillOffset(fp.loops, [trace], bbox) <= Math.max(0.35, tr.mean + 0.1)) return { loops: fp.loops, kind: fp.kinds.join('+') };
  return null;
}

/** a piece no model fits as a whole: cut at its necks into parts drawn as one compound shape, or null */
export function fitPieceParts(inp: PieceIn, tr: { mean: number; p95: number }): Drawn {
  const sp = splitPiece(inp);
  if (!sp) return null;
  const options: (Model[] | null)[] = [];
  for (const part of sp.parts) { const o = partOptions(part, sp.cuts, { miss: tr.mean, p95: tr.p95 }); options.push(o); if (!o) return null; }
  return finishParts(inp, tr, sp.cuts, options);
}

/** the model drawn for a piece instead of its trace, or null (models.ts pickModel; parts at necks, fitParts) — what
 * analyze's models() computes in two pooled rounds */
export function fitPiece(inp: PieceIn): Drawn {
  const { kinds, tr } = pieceKinds(inp), n = inp.trace.length;
  const pick = kinds.length ? pickModel(fitModels(inp.loop, inp.area, kinds, inp.full, Math.max(0.3, tr.mean + 0.05)), { anchors: n, miss: tr.mean, p95: tr.p95 }, inp.vis, inp.full) : null;
  return pick ? drawnOf(pick) : fitPieceParts(inp, tr);
}

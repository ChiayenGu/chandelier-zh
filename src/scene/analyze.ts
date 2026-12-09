// scene analyze: the whole pixel pipeline in one call — rectify, Lab, smooth, quantize, regions, planar map, fits,
// z order, own render and error. recompute() redoes the geometry after edits.
import { createHash } from 'node:crypto';
import { fitLongest, crop, type Img } from '../image.js';
import { rgbToLab, labToRgb, de76, type Lab } from './color.js';
import { planeStats, fitPlane, findRamps, rampOf } from './ramps.js';
import { rectify } from './rectify.js';
import { bilateral } from './smooth.js';
import { quantize, type Quant } from './quantize.js';
import { segment, regionStats, compact } from './regions.js';
import { blur, borderSoftness, softAreas, creasePieces, spans as spansOf } from './soft.js';
import { planarMap, type PlanarMap } from './planar.js';
import { fitEdges } from './fitedges.js';
import { zOrder, stacked, fillers, inkGroups, cutHidden, type Shape } from './stack.js';
import { partPts } from './planar.js';
import { detectPrimitive, primSegs, fitCircleRobust, type Prim } from './primitives.js';
import { bez, type Seg } from '../fitcurve.js';
import { rasterize, rmse, type RShape } from './raster.js';
import { subpixelEdges } from './subpixel.js';
import { centreline, strokeOutline } from './stroke.js';
import { drawnOf, finishParts, fitModelsTask, inKindOrder, kindGroups, partOptionsTask, pieceKinds, splitPiece, type Drawn, type ModelsIn, type PartIn, type PieceIn } from './piece.js';
import { pickModel } from './models.js';
import { runAll } from './pool.js';
import { DETAIL, type Params, type Scene } from './types.js';

let counter = 0;
export const nextId = () => `s${++counter}`;

/** quantizer centres sorted by pixel count (c0 = the commonest ink), labels remapped */
function sortInks(q: Quant): Quant {
  const order = q.counts.map((_, i) => i).sort((a, b) => q.counts[b] - q.counts[a]), to = new Uint8Array(256).fill(255);
  order.forEach((c, n) => { to[c] = n; });
  const centres = new Float32Array(q.k * 3);
  order.forEach((c, n) => centres.set(q.centres.subarray(c * 3, c * 3 + 3), n * 3));
  return { k: q.k, centres, counts: order.map((c) => q.counts[c]), labels: q.labels.map((v) => to[v]) };
}

/** Dark quantizer clusters (both centres L < 25) within maxDe join the larger, before regions (0.8 step 10,
 * 2026-12-02): JPEG noise spreads a dark outline over several near-black clusters (fox: L 13, 11, 6 at ΔE 8–11), so its
 * thin parts broke into one-cluster pieces too small to keep, and the fill round them took them (gaps in lines,
 * owner). ΔE 9 / 11 / 12: match 98.74 / 98.73 / 98.73 %, anchors 7 639 / 7 540 / 7 540.
 * sameInks folds such inks later, after the pieces are gone */
export function foldDark(q: Quant, maxDe: number): Quant {
  const C = q.centres, to = new Int32Array(q.k).map((_, i) => i), find = (i: number): number => (to[i] === i ? i : (to[i] = find(to[i])));
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < q.k; i++) for (let j = i + 1; j < q.k; j++) {
    if (!q.counts[i] || !q.counts[j] || C[i * 3] >= 25 || C[j * 3] >= 25) continue;
    const d = de76(C[i * 3], C[i * 3 + 1], C[i * 3 + 2], C[j * 3], C[j * 3 + 1], C[j * 3 + 2]);
    if (d < maxDe) pairs.push([d, i, j]);
  }
  if (!pairs.length) return q;
  pairs.sort((a, b) => a[0] - b[0]);
  const counts = q.counts.slice(), centres = new Float32Array(C);
  for (const [, i, j] of pairs) {
    const a = find(i), b = find(j);
    if (a === b) continue;
    const [big, small] = counts[a] >= counts[b] ? [a, b] : [b, a];
    // the larger keeps its centre: a mean would pull the ink toward the noise cluster, and the sub-pixel edge, placed
    // between the two inks' colours, would move (bakery: a stem edge 3 px into the navy)
    counts[big] += counts[small]; counts[small] = 0; to[small] = big;
  }
  // the folded clusters go: k shrinks, labels renumbered (an empty ink left behind broke later steps)
  const keep: number[] = [];
  for (let i = 0; i < q.k; i++) if (find(i) === i) keep.push(i);
  const idx = new Map(keep.map((c, n) => [c, n] as const)), map = new Uint8Array(256).map((_, v) => (v < q.k ? idx.get(find(v))! : v));
  const out = new Float32Array(keep.length * 3);
  keep.forEach((c, n) => out.set(centres.subarray(c * 3, c * 3 + 3), n * 3));
  return sortInks({ k: keep.length, centres: out, counts: keep.map((c) => counts[c]), labels: q.labels.map((v) => map[v]) });
}

/** the deterministic part before regions: working image, Lab, inks (a saved scene reloads through this) */
export function prepare(src: Img, p: Params) {
  const d = DETAIL[p.detail];
  // a crop is read with a margin around it (F25, F51): a shape that crosses the crop edge and ends near it is kept whole
  const c = p.crop && !p.map && !p.size ? p.crop : null, mf = p.margin ?? 0.2;
  let crop = p.crop, maxPx = p.maxPx, ext: number[] | null = null;
  if (c && mf > 0) {
    const m = Math.round(mf * Math.max(c[2], c[3]));
    const x0 = Math.max(0, Math.round(c[0]) - m), y0 = Math.max(0, Math.round(c[1]) - m);
    const x1 = Math.min(src.w, Math.round(c[0] + c[2]) + m), y1 = Math.min(src.h, Math.round(c[1] + c[3]) + m);
    if (x0 < c[0] || y0 < c[1] || x1 > c[0] + c[2] || y1 > c[1] + c[3]) {
      ext = [x0, y0, x1 - x0, y1 - y0]; crop = ext;
      maxPx = p.maxPx * Math.max(ext[2], ext[3]) / Math.max(c[2], c[3]); // the crop itself keeps its resolution
    }
  }
  const r = rectify(src, { crop, map: p.map, bilinear: p.bilinear, size: p.size, maxPx, upscale: p.upscale });
  const work = r.img, raw = rgbToLab(work), lab = bilateral(raw, { passes: d.passes });
  const skip = work.a ? work.a.map((v) => (v < 128 ? 1 : 0)) : undefined;
  let quant = sortInks(quantize(lab, { colors: p.colors, minDe: p.minDe, skip }));
  // P4′: flat areas whose colour no ink matches (over 1 % of the inside pixels more than 2 × min_de from their ink) mean
  // the cap merged real colours — a still life's light bush went into the dark green (1.5 %; PerfectVector writes 26
  // inks) — so it is quantized again with twice as many; inks that are one colour fold later (sameInks). Only when
  // the agent did not set colors. Flat art without the problem stays under 0.8 %
  if (p.moreColors && p.colors < 32 && misfit(lab, quant, 2 * p.minDe) > 0.01) quant = sortInks(quantize(lab, { colors: Math.min(32, p.colors * 2), minDe: p.minDe, skip }));
  quant = foldDark(quant, 11);
  // noise measured at ≤ 600 px: a full-resolution JPEG of flat art has pixel noise too, a photo keeps its grain
  const small = fitLongest(work, 600), sl = rgbToLab(small);
  // the crop in working px (when read with a margin)
  let inner: number[] | undefined;
  if (ext && c) {
    const sx = work.w / ext[2], sy = work.h / ext[3];
    const ix = Math.round((c[0] - ext[0]) * sx), iy = Math.round((c[1] - ext[1]) * sy);
    inner = [ix, iy, Math.min(work.w - ix, Math.round(c[2] * sx)), Math.min(work.h - iy, Math.round(c[3] * sy))];
  }
  return { work, toSource: r.toSource, lab, quant, photo: p.photo ?? isPhoto(sl, bilateral(sl)), inner };
}

/** share of inside pixels (the 3 × 3 around them one ink) more than de from their ink's centre */
export function misfit(lab: Lab, q: { labels: Uint8Array; centres: Float32Array }, de: number): number {
  const { w, h } = lab, L = q.labels, c = q.centres;
  let inner = 0, mis = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, l = L[i];
    if (l === 255 || L[i - 1] !== l || L[i + 1] !== l || L[i - w] !== l || L[i + w] !== l || L[i - w - 1] !== l || L[i - w + 1] !== l || L[i + w - 1] !== l || L[i + w + 1] !== l) continue;
    inner++;
    if (de76(lab.L[i], lab.A[i], lab.B[i], c[l * 3], c[l * 3 + 1], c[l * 3 + 2]) > de) mis++;
  }
  return inner ? mis / inner : 0;
}

/** a crop read with a margin: what lies outside the crop goes, except the pieces of a region that cross the crop edge
 * and end within the margin (a swoosh's tip, a strand of hair): those are kept whole. A piece that runs on to the
 * margin's outer edge (a background, a long line) is cut at the crop as before. Pieces are 4-connected per region. */
export function cutToCrop(map: Int32Array, w: number, h: number, inner: number[]): void {
  const [ix, iy, iw, ih] = inner, n = w * h;
  const isIn = (x: number, y: number) => x >= ix && x < ix + iw && y >= iy && y < iy + ih;
  const outerEdge = (x: number, y: number) => (x === 0 && ix > 0) || (y === 0 && iy > 0) || (x === w - 1 && ix + iw < w) || (y === h - 1 && iy + ih < h);
  const seen = new Uint8Array(n), stack: number[] = [], piece: number[] = [];
  for (let s0 = 0; s0 < n; s0++) {
    const r = map[s0];
    if (r < 0 || seen[s0] || isIn(s0 % w, (s0 / w) | 0)) continue;
    let touchesCrop = false, reachesEdge = false;
    piece.length = 0; seen[s0] = 1; stack.push(s0);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i / w) | 0;
      piece.push(i);
      if (outerEdge(x, y)) reachesEdge = true;
      for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (map[j] !== r) continue;
        if (isIn(xx, yy)) { touchesCrop = true; continue; }
        if (!seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (!touchesCrop || reachesEdge) for (const i of piece) map[i] = -1;
  }
}

export function analyze(src: Img, p: Params, o: { id?: string; dir: string; path: string; bytes?: Buffer }): Scene {
  const t0 = performance.now(), d = DETAIL[p.detail];
  const { work, toSource, lab, quant, photo, inner } = prepare(src, p);
  const r = { toSource };
  const area = inner ? inner[2] * inner[3] : work.w * work.h;
  const minArea = Math.max(4, Math.round(Math.max(12, area * 5e-5) * d.area));
  const seg = segment(lab, quant.labels, { minDe: p.minDe, minArea, centres: quant.centres });
  if (inner) { cutToCrop(seg.map, work.w, work.h, inner); seg.regions = regionStats(seg.map, work.w, work.h, seg.regions.length, lab, quant.labels); }
  // soft-shaded areas (F38): bands cut along creases instead, one gradient per piece (artwork only)
  const softPx = photo || p.soft === false ? null : softSplit(seg, work, lab, quant.labels, p.minDe, minArea, area);
  const softIds = new Set<number>();
  if (softPx) for (let i = 0; i < softPx.length; i++) if (softPx[i] && seg.map[i] >= 0) softIds.add(seg.map[i]);
  // ramps: bands of one gradient. A photo's are lighting: merged into one flat region; artwork's: a hint (soft pieces
  // already have their own)
  const st = planeStats(seg.map, work.w, work.h, lab, seg.regions.length);
  const rampGroups = findRamps(seg.regions.map((r) => (softIds.has(r.id) ? { ...r, area: 0 } : r)), st, p.minDe, Math.max(minArea, area * 5e-4)).map((ids) => {
    const L = ids.map((i) => seg.regions[i].L);
    return { ids, dL: Math.round(Math.max(...L) - Math.min(...L)), merged: photo };
  });
  if (photo) {
    const to = new Int32Array(seg.regions.length).map((_, i) => i);
    for (const g of rampGroups) for (const i of g.ids.slice(1)) to[i] = g.ids[0];
    for (let i = 0; i < seg.map.length; i++) if (seg.map[i] >= 0) seg.map[i] = to[seg.map[i]];
  }
  const colours = Array.from({ length: quant.k }, (_, i) => ({ L: quant.centres[i * 3], a: quant.centres[i * 3 + 1], b: quant.centres[i * 3 + 2] }));
  const s: Scene = {
    id: o.id ?? nextId(), dir: o.dir, params: p,
    source: { path: o.path, sha1: o.bytes ? createHash('sha1').update(o.bytes).digest('hex') : '', w: src.w, h: src.h },
    work, toSource: r.toSource, lab, photo, rampGroups, quant, seg, colours, ...(inner ? { inner } : {}),
    meta: seg.regions.map((g) => ({ colour: Math.max(0, g.group) })),
    zMoves: [], tile: false, tol: d.tol, edits: [], textBoxes: [], fillers: new Map(),
    pm: null as never, fits: [], z: [], prims: [], ramps: [], shapes: [], render: work, iou: [], estRmse: 0, ms: 0,
  };
  if (p.ownInks !== false) ownInks(s, Math.max(minArea, 20));
  if (p.minorInks !== false && !photo) minorInks(s);
  if (p.minorInks !== false && !photo) sameInks(s, Math.max(minArea, 20));
  // a soft piece whose colour changes across it is a gradient (the rest stay flat)
  if (softIds.size) {
    for (const id of softIds) {
      const rp = seg.regions[id].area ? rampOf(seg.map, work.w, work.h, lab, id) : null;
      if (rp && de76(rp.c0[0], rp.c0[1], rp.c0[2], rp.c1[0], rp.c1[1], rp.c1[2]) >= p.minDe) s.meta[id].ramp = true;
    }
    s.soft = [...softIds].sort((x, y) => x - y);
  }
  s.initial = snapshot(s);
  recompute(s);
  s.ms = Math.round(performance.now() - t0);
  return s;
}

/** F38: soft areas of artwork cut along their creases. Replaces seg's map and regions; returns 1 per pixel of a soft area */
function softSplit(seg: ReturnType<typeof segment>, work: Img, lab: Lab, labels: Uint8Array, minDe: number, minArea: number, area: number): Uint8Array | null {
  const { w, h } = work, raw = rgbToLab(work);
  const fine = { w, h, L: blur(raw.L, w, h, 1), A: blur(raw.A, w, h, 1), B: blur(raw.B, w, h, 1) };
  const spans = spansOf(seg.map, fine, seg.regions.length);
  // a gradient quantizes into several bands: an area needs 3 or more of a piece's size (a flat ink with two noise
  // fragments next to it is not one)
  const minPiece = Math.max(minArea * 4, area * 0.002);
  const areas = softAreas(seg.regions, borderSoftness(seg.map, fine), minDe, area * 0.005, spans).filter((ids) => ids.filter((i) => seg.regions[i].area >= minPiece).length >= 3);
  if (!areas.length) return null;
  const flag = new Uint8Array(w * h);
  let next = seg.regions.length;
  for (const ids of areas) {
    const { piece, count } = creasePieces(seg.map, raw.L, w, h, ids, minPiece);
    for (let i = 0; i < piece.length; i++) if (piece[i] >= 0) { seg.map[i] = next + piece[i]; flag[i] = 1; }
    next += count;
    // what lies far off its piece's gradient is a detail of its own (a flower's dark centre, a deep crease): its own
    // flat region, drawn on the piece
    next = detailsOff(seg.map, piece, count, lab, 2 * minDe, minArea, next, flag);
  }
  const c = compact(seg, lab, labels);
  seg.map = c.map; seg.regions = c.regions;
  return flag;
}

/** pixels of a soft area more than `de` from their piece's colour plane, in 4-connected blobs of minArea or more,
 * become regions (ids from `next`, flag cleared); returns the next free id */
function detailsOff(map: Int32Array, piece: Int32Array, count: number, lab: Lab, de: number, minArea: number, next: number, flag: Uint8Array): number {
  const { w, h } = lab, n = w * h, fits = planeStats(piece, w, h, lab, count).map((q) => (q.n >= 3 ? fitPlane(q).k : null));
  const off = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const k = piece[i] >= 0 ? fits[piece[i]] : null;
    if (!k) continue;
    const X = (i % w) + 0.5 - w / 2, Y = ((i / w) | 0) + 0.5 - h / 2;
    const dL = lab.L[i] - (k[0][0] + k[0][1] * X + k[0][2] * Y), dA = lab.A[i] - (k[1][0] + k[1][1] * X + k[1][2] * Y), dB = lab.B[i] - (k[2][0] + k[2][1] * X + k[2][2] * Y);
    if (dL * dL + dA * dA + dB * dB > de * de) off[i] = 1;
  }
  const stack: number[] = [], blob: number[] = [];
  for (let s0 = 0; s0 < n; s0++) {
    if (off[s0] !== 1) continue;
    blob.length = 0; off[s0] = 2; stack.push(s0);
    while (stack.length) {
      const i = stack.pop()!, x = i % w;
      blob.push(i);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && off[j] === 1) { off[j] = 2; stack.push(j); }
    }
    if (blob.length < minArea) continue;
    for (const i of blob) { map[i] = next; flag[i] = 0; }
    next++;
  }
  return next;
}

/** a region's colour inside, 2 px or more from its outline (an outline mixes with its neighbours: a small region's
 * plain mean is pulled towards them); n = 0 when it has no such pixels */
export function interiorMeans(map: Int32Array, w: number, h: number, nReg: number, lab: Lab): { n: number; L: number; a: number; b: number; spread: number }[] {
  const acc = new Float64Array(nReg * 5), R = 2;
  // rows first: run of the same region ≥ 2R+1 around x, then the same over columns of that mask
  const row = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let start = 0;
    for (let x = 1; x <= w; x++) {
      if (x < w && map[y * w + x] === map[y * w + start]) continue;
      for (let k = start + R; k <= x - 1 - R; k++) row[y * w + k] = 1;
      start = x;
    }
  }
  for (let y = R; y < h - R; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, r = map[i];
    if (r < 0 || !row[i]) continue;
    let ok = true;
    for (let k = -R; k <= R && ok; k++) ok = row[i + k * w] === 1 && map[i + k * w] === r;
    if (!ok) continue;
    const o = r * 5;
    acc[o]++; acc[o + 1] += lab.L[i]; acc[o + 2] += lab.A[i]; acc[o + 3] += lab.B[i];
    acc[o + 4] += lab.L[i] ** 2 + lab.A[i] ** 2 + lab.B[i] ** 2;
  }
  // spread: rms ΔE of the inside pixels from their mean (one colour: small; two inks in one region: large)
  return Array.from({ length: nReg }, (_, r) => {
    const o = r * 5, n = acc[o];
    if (!n) return { n: 0, L: 0, a: 0, b: 0, spread: 0 };
    const L = acc[o + 1] / n, a = acc[o + 2] / n, b = acc[o + 3] / n;
    return { n, L, a, b, spread: Math.sqrt(Math.max(0, acc[o + 4] / n - L * L - a * a - b * b)) };
  });
}

/** the inks come from a colour histogram, which has no sense of space: a small region of its own colour (lips, a
 * button) loses its centre to a bigger ink 15–35 ΔE away. A region whose inside sits more than 2 × min_de (≥ 10)
 * from its ink moves to an ink near its colour — an existing one, or a new one shared by regions of that colour.
 * Only one-colour insides (spread < 1.5 × that): a region that took in pieces of two inks (letters merged into a ring)
 * would get their average, a third colour that is in neither */
export function ownInks(s: Scene, minInner: number): number {
  const { w, h } = s.work, T = Math.max(10, 2 * s.params.minDe), R = s.seg.regions;
  const inner = interiorMeans(s.seg.map, w, h, R.length, s.lab);
  const far = R.map((_, i) => i).filter((i) => {
    const m = inner[i], c = s.colours[s.meta[i].colour];
    return R[i].area && m.n >= minInner && m.spread < T * 1.5 && de76(m.L, m.a, m.b, c.L, c.a, c.b) > T;
  }).sort((x, y) => inner[y].n - inner[x].n);
  const first = s.colours.length;
  let moved = 0;
  for (const i of far) {
    const m = inner[i];
    let best = -1, bd = Infinity;
    s.colours.forEach((c, ci) => { const d = de76(m.L, m.a, m.b, c.L, c.a, c.b); if (d < bd) { bd = d; best = ci; } });
    // a new ink only while the scene has fewer than `colors` (bug #29: colors 2 came back with 11 inks); at the cap the
    // region still moves to an existing ink nearer than its own
    if (bd > (best >= first ? s.params.minDe * 1.5 : T) && s.colours.length < Math.min(64, s.params.colors)) {
      s.colours.push({ L: m.L, a: m.a, b: m.b }); best = s.colours.length - 1;
    }
    if (best !== s.meta[i].colour) { s.meta[i].colour = best; moved++; }
  }
  // a new ink is the weighted mean of its regions' insides
  for (let ci = first; ci < s.colours.length; ci++) {
    let n = 0, L = 0, a = 0, b = 0;
    for (const i of far) if (s.meta[i].colour === ci) { const m = inner[i]; n += m.n; L += m.L * m.n; a += m.a * m.n; b += m.b * m.n; }
    if (n) s.colours[ci] = { L: L / n, a: a / n, b: b / n };
  }
  // at the `colors` cap no ink can be added: an old ink whose regions' insides all sit far from it (a crop's margin
  // took in a grey pasteboard and k-means averaged it into the logo blue, case 05) moves to them instead. Only when
  // they agree (each within T of their mean) and the regions without an inside of their own (n = 0) don't count.
  // Artwork only: a photo's insides carry its lighting (case 06 got worse)
  for (let ci = 0; ci < (s.photo ? 0 : first); ci++) {
    const ids = R.map((_, i) => i).filter((i) => R[i].area && s.meta[i].colour === ci && inner[i].n >= minInner);
    let n = 0, L = 0, a = 0, b = 0;
    for (const i of ids) { const m = inner[i]; n += m.n; L += m.L * m.n; a += m.a * m.n; b += m.b * m.n; }
    if (!n) continue;
    const mean = { L: L / n, a: a / n, b: b / n }, c = s.colours[ci];
    if (de76(mean.L, mean.a, mean.b, c.L, c.a, c.b) <= T) continue;
    if (ids.every((i) => de76(inner[i].L, inner[i].a, inner[i].b, mean.L, mean.a, mean.b) <= T)) { s.colours[ci] = mean; moved++; }
  }
  return moved;
}

/** P1 (2026-11-28): an ink none of whose regions reaches 0.05 % of the image, within ΔE 2.5 × min_de of an ink that
 * has a larger region, is a JPEG / anti-aliasing variant of it (PerfectVector's benchmark: bakery 15 inks vs 4 in the
 * clean art, five of them navy; coffee 6 vs 4). Each of its regions joins the touching region of that ink it shares
 * most border with, or takes that ink when none touches. Gradient regions keep theirs. Returns the regions changed. */
export function minorInks(s: Scene): number {
  const { w, h } = s.work, R = s.seg.regions, small = w * h * 5e-4, k = s.colours.length, map = s.seg.map;
  const largest = new Float64Array(k);
  for (const r of R) if (r.area) largest[s.meta[r.id].colour] = Math.max(largest[s.meta[r.id].colour], r.area);
  const major = [...largest.keys()].filter((c) => largest[c] >= small);
  const to = new Int32Array(k).fill(-1);
  for (let c = 0; c < k; c++) {
    if (!largest[c] || largest[c] >= small) continue;
    const C = s.colours[c];
    let best = -1, bd = Infinity;
    for (const m of major) { const M = s.colours[m], d = de76(C.L, C.a, C.b, M.L, M.a, M.b); if (d < bd) { bd = d; best = m; } }
    if (best >= 0 && bd < 2.5 * s.params.minDe) to[c] = best;
  }
  const into = new Int32Array(R.length).map((_, i) => i);
  let n = 0;
  for (const r of R) {
    const m = s.meta[r.id];
    if (!r.area || m.ramp || to[m.colour] < 0) continue;
    const c = to[m.colour];
    let best = -1, bl = 0;
    for (const [id, len] of r.nbrs) if (R[id].area && s.meta[id].colour === c && !s.meta[id].ramp && len > bl) { bl = len; best = id; }
    if (best >= 0) into[r.id] = best;
    m.colour = c;
    n++;
  }
  if (!n) return 0;
  const root = (i: number) => { for (let q = 0; into[i] !== i && q < 64; q++) i = into[i]; return i; };
  for (let i = 0; i < map.length; i++) if (map[i] >= 0) map[i] = root(map[i]);
  s.seg.regions = regionStats(map, w, h, R.length, s.lab, s.quant.labels);
  return n;
}

/** P4′ (2026-11-29): two inks whose regions look the same inside (area-weighted means 2 px or more from their
 * outlines, ΔE < 5) are one colour split by JPEG noise at a high ink count: the smaller takes the larger's ink. Their
 * centres can sit ΔE 7–8 apart (k-means places a centre between a colour and its edge mixes), as far as two real
 * colours; the insides tell them apart (PerfectVector's clean originals: a fox's outline brown split in two at 24
 * inks, inside ΔE 3.7; a real white and cream, 5.9). Returns the inks folded. */
export function sameInks(s: Scene, minInner: number): number {
  const { w, h } = s.work, R = s.seg.regions, inner = interiorMeans(s.seg.map, w, h, R.length, s.lab), k = s.colours.length;
  const acc = Array.from({ length: k }, () => [0, 0, 0, 0]);
  for (const r of R) {
    const m = inner[r.id];
    if (!r.area || m.n < minInner || s.meta[r.id].ramp) continue;
    const a = acc[s.meta[r.id].colour]; a[0] += m.L * m.n; a[1] += m.a * m.n; a[2] += m.b * m.n; a[3] += m.n;
  }
  const to = new Int32Array(k).map((_, i) => i), find = (i: number): number => (to[i] === i ? i : (to[i] = find(to[i])));
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
    if (!acc[i][3] || !acc[j][3]) continue;
    const d = de76(acc[i][0] / acc[i][3], acc[i][1] / acc[i][3], acc[i][2] / acc[i][3], acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]);
    // two dark inks (both interiors L < 25) up to ΔE 8: ΔE 76 overstates differences in the darks, and a fox outline or
    // a badge's navy split in two left wedges of the other ink stacked apart (0.8 step 4, 2026-12-02)
    const dark = acc[i][0] / acc[i][3] < 25 && acc[j][0] / acc[j][3] < 25;
    if (d < 5 || (dark && d < 8)) pairs.push([d, i, j]);
  }
  pairs.sort((x, y) => x[0] - y[0]);
  let n = 0;
  for (const [, i, j] of pairs) {
    const a = find(i), b = find(j);
    if (a === b) continue;
    const [big, small] = acc[a][3] >= acc[b][3] ? [a, b] : [b, a];
    to[small] = big; n++;
  }
  if (n) for (const m of s.meta) m.colour = find(m.colour);
  return n;
}

export const colourRgb = (s: Scene, id: number) => { const c = s.colours[s.meta[id].colour]; return labToRgb(c.L, c.a, c.b); };

/** An edge's fit tolerance (px): one set for the pair (refine) or a region (edit) as given; else the scene's, which
 * follows the edge's contrast unless a `tolerance` edit set it (0.8 step 5, 2026-12-02). A 0.5 px miss between black
 * and paper is a visible grey seam, between two near tones it is not; since the sub-pixel points are within ~0.2 px
 * (step 3), the loose fit was the larger error: 0.55 × the tolerance where the inks differ by 128 or more in a
 * channel (0.4 × along a line under 6 px wide, step 9), twice it where they differ less */
export function fitTol(s: Scene, e: { left: number; right: number }): number {
  const pair = s.edgeTol?.[e.left < e.right ? `${e.left},${e.right}` : `${e.right},${e.left}`];
  if (pair !== undefined) return pair;
  const own = [e.left, e.right].filter((r) => r >= 0 && s.meta[r].tol !== undefined).map((r) => s.meta[r].tol!);
  if (own.length) return Math.min(...own, s.tol);
  if (s.tolSet) return s.tol;
  // 0.8 step 9 (2026-12-02): a strong edge of a thin shape (a line, under 6 px wide) tighter than one of a wide shape:
  // a line has two edges close together, so a miss shows twice (lemon 96.96 → 97.10 %); the wide shapes' 0.55 pays for it
  const c = edgeContrast(s, e);
  return s.tol * (c >= 128 ? (thinSide(s, e) < 6 ? 0.4 : 0.55) : 2);
}

/** mean width (2 × area / outline) of the thinner region of an edge's two; Infinity for the outside */
function thinSide(s: Scene, e: { left: number; right: number }): number {
  const w = (r: number) => { const g = r >= 0 ? s.seg.regions[r] : null; return g && g.perim ? (2 * g.area) / g.perim : Infinity; };
  return Math.min(w(e.left), w(e.right));
}

/** largest channel difference (0–255) of an edge's two inks; 255 against the outside */
export function edgeContrast(s: Scene, e: { left: number; right: number }): number {
  if (e.left < 0 || e.right < 0) return 255;
  const a = colourRgb(s, e.left), b = colourRgb(s, e.right);
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

/** apply z moves to the automatic order */
export function applyZ(s: Scene, auto: number[]): number[] {
  const order = auto.map((_, i) => i).sort((a, b) => auto[a] - auto[b]);
  for (const m of s.zMoves) {
    const i = order.indexOf(m.id);
    if (i < 0) continue;
    order.splice(i, 1);
    if (m.how === 'top') order.push(m.id);
    else if (m.how === 'bottom') order.unshift(m.id);
    else { const j = order.indexOf(m.ref!); order.splice(m.how === 'over' ? j + 1 : j, 0, m.id); }
  }
  const z = new Array<number>(auto.length);
  order.forEach((id, n) => { z[id] = n; });
  return z;
}

/** regions not drawn (dropped, left for text) */
export const skipped = (s: Scene) => new Set(s.meta.map((m, i) => (m.drop || m.text || m.placeholder ? i : -1)).filter((i) => i >= 0));
/** regions not filled: skipped ones and strokes (drawn on top as a centreline; what lies under them fills their place) */
const unfilled = (s: Scene) => { const k = skipped(s); s.meta.forEach((m, i) => { if (m.stroke && s.seg.regions[i]?.area) k.add(i); }); return k; };

/** the label map the shapes are built from. A crop read with a margin (F25): a region not drawn (dropped, text, a
 * placeholder) without a fill given leaves its pieces outside the crop empty — otherwise what it sits on would be
 * stretched over them, out past the build rect (bug #30: frame lines through a part crop came back as background-
 * coloured bars outside it) */
function geometryMap(s: Scene): Int32Array {
  if (!s.inner) return s.seg.map;
  const skip = skipped(s), [ix, iy, iw, ih] = s.inner, { w, h } = s.work;
  if (![...skip].some((r) => s.meta[r].fill === undefined)) return s.seg.map;
  const gm = new Int32Array(s.seg.map);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= ix && x < ix + iw && y >= iy && y < iy + ih) continue;
    const i = y * w + x, r = gm[i];
    if (r >= 0 && skip.has(r) && s.meta[r].fill === undefined) gm[i] = -1;
  }
  return gm;
}

/** a small dot inside one shape (under the minimum area, 0.8 step 14: a watering can's holes) is drawn at the area its
 * ink covers, not at its half-contrast edge: JPEG blur keeps a dot ~4 px across from reaching its ink, so that edge
 * traced only its core (2 px). Coverage = Σ over the pixels round it of how far each lies from the ground towards the
 * ink (0–1, along the ground→ink line in Lab); the outline is scaled about its centre to that area (≤ 2.5 ×). */
function dotByCoverage(s: Scene, sh: Shape): void {
  const r = s.seg.regions[sh.region], { w, h } = s.work, minArea = Math.max(4, Math.round(Math.max(12, w * h * 5e-5) * DETAIL[s.params.detail].area));
  if (!r?.area || r.area >= minArea || r.nbrs.size !== 1 || sh.stroke || sh.loops.length !== 1 || s.meta[sh.region].ramp) return;
  const [n] = [...r.nbrs.keys()], g = s.seg.regions[n], ink = s.colours[s.meta[sh.region].colour];
  const v = [ink.L - g.L, ink.a - g.a, ink.b - g.b], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  if (vv < 40 * 40) return;
  const pad = 3, x0 = Math.max(0, r.bbox[0] - pad), y0 = Math.max(0, r.bbox[1] - pad), x1 = Math.min(w - 1, r.bbox[2] + pad), y1 = Math.min(h - 1, r.bbox[3] + pad);
  let cov = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x, m = s.seg.map[i];
    if (m !== sh.region && m !== n) continue;
    const t = ((s.lab.L[i] - g.L) * v[0] + (s.lab.A[i] - g.a) * v[1] + (s.lab.B[i] - g.b) * v[2]) / vv;
    cov += Math.max(0, Math.min(1, t));
  }
  // the outline sampled along its curves (a dot is often two cubics: its end points alone enclose nothing)
  const loop = sh.loops[0], pts: number[][] = [];
  for (const c of loop) for (let j = 0; j < 8; j++) { const t = j / 8, u = 1 - t; pts.push([0, 1].map((d) => u * u * u * c[0][d] + 3 * u * u * t * c[1][d] + 3 * u * t * t * c[2][d] + t * t * t * c[3][d])); }
  let A = 0, cx = 0, cy = 0;
  for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length], c = p[0] * q[1] - q[0] * p[1]; A += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c; }
  if (Math.abs(A) < 1e-6) return;
  cx /= 3 * A; cy /= 3 * A; A = Math.abs(A) / 2;
  const f = Math.sqrt(cov / A);
  if (!(f > 1.05)) return;
  const k = Math.min(2.5, f), sc = (p: number[]) => [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k];
  sh.loops = [loop.map((c) => c.map(sc) as Seg)];
}

/** geometry and checks from the current labels and meta */
/** anchors a shape's build writes: a stroke's centreline (one more for an open line), else its loops' segments */
export const shapeAnchors = (sh: { loops: Seg[][]; stroke?: { segs: Seg[]; closed: boolean } }) => (sh.stroke ? sh.stroke.segs.length + (sh.stroke.closed ? 0 : 1) : sh.loops.reduce((x, l) => x + l.length, 0));

/** the scene's shapes as our renderer (and the SVG writer) draw them: colour, gradient, blend, even-odd */
export function renderShapes(s: Scene): RShape[] {
  return s.shapes.map((sh) => {
    const rp = s.ramps[sh.region];
    return { loops: sh.loops, rgb: colourRgb(s, sh.region), evenodd: sh.holes, id: sh.region, blend: sh.blend, ...(sh.stroke ? { stroke: sh.stroke } : {}), grad: rp ? { ...rp, c0: labToRgb(rp.c0[0], rp.c0[1], rp.c0[2]), c1: labToRgb(rp.c1[0], rp.c1[1], rp.c1[2]) } : undefined };
  });
}

export function recompute(s: Scene): void {
  const { w, h } = s.work;
  s.seg.regions = regionStats(s.seg.map, w, h, s.seg.regions.length, s.lab, s.quant.labels);
  const gm = geometryMap(s);
  s.pm = planarMap(gm, w, h);
  // P2: fitted to the sub-pixel edge between the two inks (a gradient's or the outside's edges keep their cracks)
  const sub = s.params.subpixel === false ? s.pm : { ...s.pm, edges: subpixelEdges(s.pm, s.work, (r) => (s.meta[r] && !s.meta[r].ramp ? colourRgb(s, r) : null)) };
  // a curve may miss its points by the tolerance, but not by a third of it on one side for over 15 px (2026-12-02)
  s.fits = fitEdges(sub, { tolOf: (e) => fitTol(s, e), run: { tol: 1 / 3, len: 15 }, merge: true });
  // P3: same-ink pieces linked through what lies on them are one shape — not a gradient, a translucent layer, a logo,
  // a forced primitive, a named region, one not drawn, one given a z edit: those stay their own
  // strokes (F18) are fitted first: a region with no single centreline (branches, a loop round a hole of another
  // shape) goes back to a fill, else it would be left out of the fills and drawn by nothing
  const lines = new Map<number, ReturnType<typeof centreline>>();
  for (const [i, m] of s.meta.entries()) {
    if (!m.stroke || !s.seg.regions[i]?.area || skipped(s).has(i)) continue;
    const st = centreline(gm, w, h, i, s.seg.regions[i].bbox, m.tol ?? s.tol);
    if (st) lines.set(i, st); else m.stroke = false;
  }
  const moved = new Set(s.zMoves.map((m) => m.id)), skipNow = unfilled(s);
  // the background (bottom of the plain order) stays alone: grouped, a paper-coloured dot on a disc would join it and
  // turn the disc (a live shape) into a ring path
  const z0 = zOrder(s.pm, s.seg.regions), bg = z0.indexOf(0);
  const groups = s.params.inkGroups === false || s.tile ? undefined : inkGroups(s.seg.regions, (i) => (i === bg || s.meta[i].ramp || s.meta[i].multiply || s.meta[i].logo || s.meta[i].prim || s.meta[i].name || skipNow.has(i) || moved.has(i) ? -1 : s.meta[i].colour));
  if (groups) for (const i of moved) groups[i] = i;
  s.z = applyZ(s, groups ? zOrder(s.pm, s.seg.regions, groups) : z0);
  const exact = new Map(s.meta.map((m, i) => [i, m.multiply] as const).filter(([i, m]) => m && s.seg.regions[i].area) as [number, number[]][]);
  const skip = unfilled(s), given = new Map(s.meta.map((m, i) => [i, m.fill] as const).filter(([, f]) => f !== undefined) as [number, number][]);
  s.fillers = fillers(s.seg.regions, s.z, skip, given);
  const shapes = stacked(s.pm, s.seg.regions, s.z, s.fits, { tile: s.tile, skip, exact, filler: s.fillers, groups });
  // strokes (F18): one centreline each, slotted into the stack at the region's z
  for (const [i, st] of lines) {
    if (!st) continue;
    const at = shapes.findIndex((sh) => s.z[sh.region] > s.z[i]);
    shapes.splice(at < 0 ? shapes.length : at, 0, { region: i, loops: strokeOutline(st), raw: [], holes: st.closed, stroke: st });
  }
  s.prims = primitives(s, shapes, sub);
  for (const sh of shapes) { const p = s.prims[sh.region]; if (p) { sh.loops = [primSegs(p)]; sh.holes = false; } }
  s.models = models(s, shapes, sub);
  // under the shapes above it, a shape's outline cuts across them instead of tracing their edges again (0.8 step 6)
  cutHidden(shapes, s.pm, s.seg.regions, s.z, s.fits, { tile: s.tile, skip, exact, filler: s.fillers, groups }, { map: s.seg.map, w, h, margin: 1 }, (sh: Shape) => !!(s.prims[sh.region] || s.models?.[sh.region]));
  for (const sh of shapes) dotByCoverage(s, sh);
  s.shapes = shapes;
  s.ramps = s.seg.regions.map((r, id) => (r.area && s.meta[id].ramp ? rampOf(s.seg.map, w, h, s.lab, id) : null));
  const out = rasterize(renderShapes(s), w, h, { ids: true, bg: [255, 255, 255] });
  // a group shape is drawn under its first member's id: its other members' pixels are theirs (IoU, refine, conf)
  if (groups && out.ids) for (let i = 0; i < w * h; i++) { const d = out.ids[i], r = s.seg.map[i]; if (d >= 0 && r >= 0 && d !== r && groups[r] === groups[d]) out.ids[i] = r; }
  s.render = out.img;
  s.drawn = out.ids;
  s.estRmse = Math.round((s.inner ? rmse(crop(s.work, ...(s.inner as [number, number, number, number])), crop(out.img, ...(s.inner as [number, number, number, number]))) : rmse(s.work, out.img)) * 1000) / 1000;
  // IoU of each region's visible pixels in the render vs its labels
  const inter = new Float64Array(s.seg.regions.length), uni = new Float64Array(s.seg.regions.length);
  for (let i = 0; i < w * h; i++) {
    const a = s.seg.map[i], b = out.ids![i];
    if (a >= 0) uni[a]++;
    if (b >= 0 && b !== a) uni[b]++;
    if (a >= 0 && a === b) inter[a]++;
  }
  s.iou = s.seg.regions.map((_, i) => (uni[i] ? Math.round((inter[i] / uni[i]) * 100) / 100 : 0));
}

/** S2a: primitive per drawn shape — in stacked mode the region plus what it runs under (the background is the whole
 * image: a rectangle) — when it is one boundary loop without holes and 60 px or more */
export function primitives(s: Scene, shapes: Shape[], sub: PlanarMap = s.pm): (Prim | null)[] {
  const out: (Prim | null)[] = s.seg.regions.map(() => null);
  if (s.tile) return out;
  for (const sh of shapes) {
    const m = s.meta[sh.region], r = s.seg.regions[sh.region];
    if (m.prim === 'free' || !sh.raw.length || (r.area < 60 && !m.prim)) continue;
    // automatic: one clean outline; forced: the largest outer loop (holes and pieces drawn on it don't matter)
    const outer = sh.raw.filter((l) => l.outer).sort((a, b) => a.area - b.area)[0];
    if (!outer || (!m.prim && (sh.raw.length !== 1))) continue;
    const pts: number[][] = [];
    for (const p of outer.parts) { const q = partPts(s.pm, p); pts.push(...(pts.length ? q.slice(1) : q)); }
    const pr = detectPrimitive(pts, m.prim);
    if (!pr || sub === s.pm) { out[sh.region] = pr; continue; }
    // fitted to where the region itself shows (P3): the parts of its stacked outline that run along shapes above it
    // are hidden (a badge's inner disc carried the rolling pin's handles: its circle sat 4 px off)
    const own: number[][] = [], all: number[][] = [];
    for (const p of outer.parts) {
      const e = s.pm.edges[p.edge], q = partPts(sub, p), inner = p.reversed ? e.right : e.left;
      all.push(...q);
      if (inner === sh.region || (p.reversed ? e.left : e.right) < 0) own.push(...q);
    }
    const vis = own.length >= Math.max(24, all.length * 0.3) ? own : all, rp = refinePrim(pr, vis);
    // P5: an automatic primitive only where it follows the edge about as closely as the fitted outline (within 0.1 px
    // mean): since sub-pixel edges and tangent tuning, a badge's outer ring as a circle missed by 1.9 px (fit 0.46)
    const pm_ = missOf(primSegs(rp), vis), fm_ = missOf(sh.loops[0] ?? [], vis);
    out[sh.region] = m.prim || pm_ <= fm_ + 0.1 ? rp : null;
  }
  return out;
}

const modelCache = new WeakMap<Scene, Map<string, Drawn>>();

/** Shape models (2026-11-29): a piece that is one clean outline — no primitive, no holes, nothing forced — is drawn
 * as the simplest model (leaf with corners only at its two tips, quad, band, capsule, rounded rect, knob, a centreline
 * stroke) that follows its sub-pixel edge within 0.05 px of the traced outline (models.ts pickModel): fewer anchors,
 * no wobble or spurs. A piece no model fits that is several shapes joined at narrow necks (a stem with leaves on it)
 * is cut there and drawn as one outline joined from its parts' models and the trace at the junctions
 * (leaf+leaf+quad, piece.ts joinParts), when it stays as close to the piece as its trace. Replaces the shape's loops in place; returns the model kind per region. The pieces
 * not fitted before are fitted together on the worker pool (piece.ts, pool.ts). */
export function models(s: Scene, shapes: Shape[], sub: PlanarMap): (string | null)[] {
  const out: (string | null)[] = s.seg.regions.map(() => null);
  if (s.tile || s.photo || s.params.models === false) return out;
  let cache = modelCache.get(s);
  if (!cache) modelCache.set(s, (cache = new Map()));
  const todo: { sh: Shape; key: string; got?: Drawn }[] = [], fresh: { key: string; inp: PieceIn }[] = [];
  for (const sh of shapes) {
    const m = s.meta[sh.region], r = s.seg.regions[sh.region];
    if (s.prims[sh.region] || sh.stroke || m.prim || m.ramp || sh.raw.length !== 1 || !sh.raw[0].outer || sh.loops.length !== 1 || r.area < 200) continue;
    // its sub-pixel edge, and where it shows (hidden where the shape on the other side is drawn above it)
    const all: number[][] = [], own: number[][] = [];
    for (const p of sh.raw[0].parts) {
      const e = s.pm.edges[p.edge], q = partPts(sub, p), other = p.reversed ? e.left : e.right;
      all.push(...(all.length ? q.slice(1) : q));
      if (other < 0 || s.z[other] < s.z[sh.region]) own.push(...q);
    }
    if (all.length < 24 || all.length > 4000) continue;
    const full = own.length >= all.length - 2, vis = (full ? all : own) as [number, number][], loop = all as [number, number][];
    if (vis.length < 24) continue;
    // recompute runs on every edit and refine step: an unchanged piece (same edge points, same trace) is not refitted
    let h = 0;
    for (const q of all) h = (h * 31 + Math.round(q[0] * 64) * 7 + Math.round(q[1] * 64)) | 0;
    for (const c of sh.loops[0]) h = (h * 31 + Math.round(c[3][0] * 64) * 7 + Math.round(c[3][1] * 64)) | 0;
    const key = `${sh.region}:${all.length}:${own.length}:${h}`;
    if (!cache.has(key) && !fresh.some((f) => f.key === key)) fresh.push({ key, inp: { loop, vis, full, trace: sh.loops[0], area: r.area, bbox: r.bbox } });
    todo.push({ sh, key });
  }
  // cost ~ points × candidate fits (the trace's segments stand in for how many models are tried)
  // round 1: every piece's model kinds as separate tasks (a large piece's leaf, quad, band… fit side by side), picked
  // here in the order one fitModels call would return them; round 2: the pieces no model fits, cut into parts
  const plan = fresh.map((f) => { const k = pieceKinds(f.inp); return { ...k, groups: kindGroups(k.kinds) }; });
  const tasks: ModelsIn[] = [], owner: number[] = [];
  plan.forEach((p, i) => { for (const g of p.groups) { tasks.push({ loop: fresh[i].inp.loop, area: fresh[i].inp.area, kinds: g, full: fresh[i].inp.full, budget: Math.max(0.3, p.tr.mean + 0.05) }); owner.push(i); } });
  // fits run on ≤ 240 points: cost by kind (Nelder–Mead iterations; a stroke and band restart), not by loop length
  const weight: Record<string, number> = { stroke: 6, band: 3, knob: 4, leaf: 3, quad: 2, capsule: 1, rounded: 1.5 };
  const fitted = runAll('models', tasks, fitModelsTask, (x) => 240 * x.kinds.reduce((a, k) => a + (weight[k] ?? 1), 0), 4000);
  const rest: { i: number; x: { inp: PieceIn; tr: { mean: number; p95: number } } }[] = [];
  plan.forEach((p, i) => {
    const inp = fresh[i].inp, mine = fitted.filter((_, t) => owner[t] === i);
    const pick = p.kinds.length ? pickModel(inKindOrder(p.kinds, p.groups, mine), { anchors: inp.trace.length, miss: p.tr.mean, p95: p.tr.p95 }, inp.vis, inp.full) : null;
    if (pick) cache.set(fresh[i].key, drawnOf(pick));
    else rest.push({ i, x: { inp, tr: p.tr } });
  });
  // round 2: where those pieces are cut at their necks; round 3: each part's models, combined here
  const splits = runAll('split', rest.map((r) => r.x.inp), splitPiece, (x) => (x.full && x.trace.length > 8 ? x.loop.length : 1), 4000);
  const partIn: PartIn[] = [], partOf: number[] = [];
  splits.forEach((sp, k) => { if (sp) for (const part of sp.parts) { partIn.push({ part, cuts: sp.cuts, trace: rest[k].x.inp.trace }); partOf.push(k); } });
  const opts = runAll('part', partIn, partOptionsTask, (x) => 240 * x.part.length / 20, 4000);
  rest.forEach((r, k) => { const sp = splits[k]; cache.set(fresh[r.i].key, sp ? finishParts(r.x.inp, r.x.tr, sp.parts, sp.cuts, opts.filter((_, t) => partOf[t] === k)) : null); });
  for (const { sh, key } of todo) {
    const got = cache.get(key);
    if (!got) continue;
    sh.loops = got.loops;
    sh.holes = false;
    if (got.stroke) sh.stroke = { segs: got.stroke.segs, closed: false, width: Math.round(got.stroke.width * 100) / 100 };
    out[sh.region] = got.kind;
  }
  return out;
}

/** P5: a rectangle's sides moved onto the sub-pixel points: each point goes to the side it lies nearest (in the
 * rectangle's own frame, away from the corners), each side to its points' mean; angle and corner radius kept. Found
 * on the crack outline a rectangle sat 0.2–0.3 px further from the edge than the fitted outline (lighthouse windows) */
export function refineRect(pr: Prim, pts: number[][]): Prim {
  const cs = Math.cos(pr.angle), sn = Math.sin(pr.angle), corner = Math.max(2, pr.kind === 'rounded' ? (pr.r ?? 0) + 2 : 2);
  const side = [[0, 0], [0, 0], [0, 0], [0, 0]]; // right, left, bottom, top: [sum, count]
  for (const [x, y] of pts) {
    const X = x - pr.cx, Y = y - pr.cy, u = X * cs + Y * sn, v = -X * sn + Y * cs;
    const du = Math.abs(Math.abs(u) - pr.a), dv = Math.abs(Math.abs(v) - pr.b);
    if (du < dv && Math.abs(v) < pr.b - corner) { const k = u > 0 ? 0 : 1; side[k][0] += u; side[k][1]++; }
    else if (dv < du && Math.abs(u) < pr.a - corner) { const k = v > 0 ? 2 : 3; side[k][0] += v; side[k][1]++; }
  }
  if (side.some((s) => s[1] < 3)) return pr;
  const [r, l, b, t] = side.map((s) => s[0] / s[1]);
  const a = (r - l) / 2, bb = (b - t) / 2, du = (r + l) / 2, dv = (b + t) / 2;
  if (!(a > 0 && bb > 0) || Math.abs(a - pr.a) > 3 || Math.abs(bb - pr.b) > 3 || Math.hypot(du, dv) > 3) return pr;
  return { ...pr, a, b: bb, cx: pr.cx + du * cs - dv * sn, cy: pr.cy + du * sn + dv * cs };
}

/** mean distance (px) of points (every 4th) from segments sampled about 1 px apart (nearest sample through a 4 px
 * grid, exact up to the sampling) */
function missOf(segs: Seg[], pts: number[][]): number {
  if (!segs.length || !pts.length) return Infinity;
  const G = 4, grid = new Map<number, number[][]>(), key = (x: number, y: number) => Math.floor(x / G) * 100003 + Math.floor(y / G);
  for (const c of segs) {
    const n = Math.max(4, Math.ceil(Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]) + Math.hypot(c[3][0] - c[2][0], c[3][1] - c[2][1])));
    for (let k = 0; k < n; k++) { const q = bez(c, k / n), kk = key(q[0], q[1]); let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(q); }
  }
  let sum = 0, cnt = 0;
  for (let i = 0; i < pts.length; i += 4) {
    const [x, y] = pts[i];
    let bd = Infinity;
    for (let r = 1; r <= 8 && bd === Infinity; r *= 2) // look in a growing ring of cells until something is found
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (const q of grid.get(key(x + dx * G, y + dy * G)) ?? []) bd = Math.min(bd, Math.hypot(q[0] - x, q[1] - y));
    sum += Number.isFinite(bd) ? bd : 32; cnt++;
  }
  return sum / cnt;
}

/** P2: a circle or ellipse found on the crack outline, moved onto the sub-pixel outline (the same loop's points
 * after subpixelEdges): the circle refitted by least squares, an ellipse's centre and radii by radial projection
 * (angle kept). A badge's rings sat 0.3–0.7 px inside their edges on the cracks (JPEG). Other kinds stay as found. */
export function refinePrim(pr: Prim, pts: number[][]): Prim {
  if (pr.kind === 'rect' || pr.kind === 'rounded') return refineRect(pr, pts);
  if (pr.kind !== 'circle' && pr.kind !== 'ellipse') return pr;
  if (pts.length < 12) return pr;
  if (pr.kind === 'circle') {
    const [cx, cy, r] = fitCircleRobust(pts);
    // a sanity bound (3 px, or 3 % on a large circle: a bump in the outline pulls the moments' centre that far)
    const lim = Math.max(3, 0.03 * pr.a);
    return Number.isFinite(r) && Math.abs(r - pr.a) < lim && Math.hypot(cx - pr.cx, cy - pr.cy) < lim ? { ...pr, cx, cy, a: r, b: r } : pr;
  }
  let q = { ...pr };
  const cs = Math.cos(pr.angle), sn = Math.sin(pr.angle);
  for (let it = 0; it < 4; it++) {
    let ma = 0, mb = 0, na = 0, nb = 0, dx = 0, dy = 0;
    for (const [x, y] of pts) {
      const X = x - q.cx, Y = y - q.cy, u = X * cs + Y * sn, v = -X * sn + Y * cs, rho = Math.hypot(u / q.a, v / q.b);
      if (!rho) continue;
      // the radial projection onto the ellipse; its miss feeds the centre, the ratio along each axis the radii
      const pu = u / rho, pv = v / rho, wu = (pu / q.a) ** 2, wv = (pv / q.b) ** 2;
      ma += wu * Math.abs(u) / (Math.abs(pu) || 1); na += wu; mb += wv * Math.abs(v) / (Math.abs(pv) || 1); nb += wv;
      dx += (u - pu) * cs - (v - pv) * sn; dy += (u - pu) * sn + (v - pv) * cs;
    }
    const a = na ? q.a * (ma / na) : q.a, b = nb ? q.b * (mb / nb) : q.b;
    q = { ...q, a, b, cx: q.cx + dx / pts.length, cy: q.cy + dy / pts.length };
  }
  return Math.abs(q.a - pr.a) < 3 && Math.abs(q.b - pr.b) < 3 && Math.hypot(q.cx - pr.cx, q.cy - pr.cy) < 3 ? q : pr;
}

/** a photo or rendered mockup: inside flat areas (no edge nearby in the smoothed image) pixels still differ from their
 * smoothed selves (grain, sensor noise); flat artwork is clean there, JPEG noise sits only near its edges */
export function isPhoto(raw: Lab, smooth: Lab): boolean {
  const { w, h } = raw, d: number[] = [];
  for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) {
    const i = y * w + x;
    let g = 0;
    for (const j of [i - 2, i + 2, i - 2 * w, i + 2 * w]) g = Math.max(g, Math.abs(smooth.L[j] - smooth.L[i]) + Math.abs(smooth.A[j] - smooth.A[i]) + Math.abs(smooth.B[j] - smooth.B[i]));
    if (g < 3) d.push(Math.hypot(raw.L[i] - smooth.L[i], raw.A[i] - smooth.A[i], raw.B[i] - smooth.B[i]));
  }
  d.sort((a, b) => a - b);
  return d.length > 100 && d[d.length >> 1] > 0.25;
}

/** the state right after analyze (edits `undo` / `reset` replay from here) */
export function snapshot(s: Scene): Scene['initial'] {
  return { map: new Int32Array(s.seg.map), colours: JSON.parse(JSON.stringify(s.colours)), meta: JSON.parse(JSON.stringify(s.meta)), tol: s.tol };
}

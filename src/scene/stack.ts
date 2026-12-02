// scene build geometry. Stacked (default, owner 2026-11-26): each region is drawn as itself plus every higher region
// it connects to, so a lower fill always runs on under the anti-aliased edge of the one above — no hairline seams on
// screen, an overlap against misregistration in print, whole layered shapes as a designer draws them. A dropped or
// text region stays in the stack and is filled by the shape below. Tiling: one shape per region, edges abutting.
import { loopsOf, partPts, OUT, type PlanarMap, type Loop } from './planar.js';
import { reverseSegs, type Seg } from './fitedges.js';
import { bez, type P } from '../fitcurve.js';
import type { Region } from './regions.js';

/** z per region id (0 = bottom): the ink that covers most of the image border is the background (a design touching
 * the edges splits it into pieces), then enclosing regions below what they enclose (filled area descending), lighter
 * below darker on ties. */
export function zOrder(pm: PlanarMap, regions: Region[], groups?: Int32Array): number[] {
  const filled = regions.map((r) => loopsOf(pm, new Set([r.id])).filter((l) => l.outer).reduce((a, l) => a - l.area, 0));
  const border = new Map<number, number>(), outside = new Set<number>();
  let total = 0;
  for (const e of pm.edges) {
    const r = e.left === OUT ? e.right : e.right === OUT ? e.left : -1;
    if (r < 0 && !(e.left === OUT || e.right === OUT)) continue;
    total += e.pts.length;
    if (r >= 0) { border.set(regions[r].group, (border.get(regions[r].group) ?? 0) + e.pts.length); outside.add(r); }
  }
  let bg = -2, most = 0;
  for (const [g, n] of border) if (n > most) { most = n; bg = g; }
  if (most < total * 0.5) bg = -2;
  // on the image border, or on what is left empty (a crop read with a margin is cut at the crop: F25)
  const isBg = (id: number) => (regions[id].group === bg && (regions[id].touchesBorder || outside.has(id)) ? 0 : 1);
  // P3 (2026-11-29): regions of one ink linked through a common neighbour (an outline cut into pieces by what lies
  // on it: a scarf, patches, inner lines) are ordered as one group, by what the group encloses — the outline goes
  // under the fills as one silhouette, as a designer layers it. Any order gives the same picture (stacked shapes);
  // the order decides which outlines are drawn twice.
  const gf = groupFilled(pm, regions, filled, groups);
  const order = regions.map((r) => r.id).sort((a, b) => isBg(a) - isBg(b) || gf.of[b] - gf.of[a] || gf.key[a] - gf.key[b] || filled[b] - filled[a] || regions[b].L - regions[a].L || a - b);
  const z = new Array<number>(regions.length);
  order.forEach((id, n) => { z[id] = n; });
  return z;
}

/** P3: same-ink regions linked through a common neighbour of another ink (an outline cut into pieces by what lies on
 * it). inkOf(id) = the colour it is drawn in, or -1 to keep it alone (a gradient, a region not drawn). Returns the
 * group root per region (itself when alone). */
export function inkGroups(regions: Region[], inkOf: (id: number) => number): Int32Array {
  const parent = new Int32Array(regions.length).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (const c of regions) {
    if (!c.area) continue;
    const ci = inkOf(c.id), byInk = new Map<number, number>();
    for (const n of c.nbrs.keys()) {
      const k = regions[n].area ? inkOf(n) : -1;
      if (k < 0 || k === ci) continue;
      const first = byInk.get(k);
      if (first === undefined) byInk.set(k, n); else { const a = find(first), b = find(n); if (a !== b) parent[b] = a; }
    }
  }
  return parent.map((_, i) => find(i));
}

/** order keys for groups: the area the group's members enclose together, and the group's id */
function groupFilled(pm: PlanarMap, regions: Region[], filled: number[], groups?: Int32Array): { key: Int32Array; of: number[] } {
  const of = regions.map((r) => filled[r.id]), key = new Int32Array(regions.length).map((_, i) => i);
  if (!groups) return { key, of };
  const members = new Map<number, number[]>();
  for (const r of regions) if (r.area) { const g = groups[r.id]; let l = members.get(g); if (!l) members.set(g, (l = [])); l.push(r.id); }
  for (const [g, ids] of members) {
    if (ids.length < 2) continue;
    const area = loopsOf(pm, new Set(ids)).filter((l) => l.outer).reduce((a, l) => a - l.area, 0);
    for (const i of ids) { of[i] = Math.max(filled[i], area); key[i] = g; }
  }
  return { key, of };
}

export interface Shape {
  region: number;
  loops: Seg[][];
  /** the planar-map loops behind it (raw boundary points: primitive detection) */
  raw: Loop[];
  /** any hole loop → even-odd fill */
  holes: boolean;
  blend?: 'multiply';
  /** drawn as a stroke along this centreline (F18); loops are its outline, for our own render */
  stroke?: import('./stroke.js').Stroke;
}

export interface StackOpts {
  tile?: boolean;
  /** regions drawn as their own outline (a primitive) instead of the stacked set */
  own?: Map<number, Seg[]>;
  /** regions drawn as exactly this set of regions (translucent layers: the region plus its overlaps), multiply */
  exact?: Map<number, number[]>;
  /** regions not drawn (dropped, text, placeholder) */
  skip?: Set<number>;
  /** for each region not drawn: the region whose shape covers it (default: its lower neighbour with the longest
   * shared boundary) — a dropped speck is filled by what it sits on, not by whatever runs under it */
  filler?: Map<number, number>;
  /** P3: group root per region (inkGroups): a group is drawn as one shape at its lowest member's z */
  groups?: Int32Array;
}

/** P→Q as one segment that stays inside what `ok(pixel)` covers (`margin` px clear of anything else), past `free` px
 * from either end, and cuts off only what it covers (pixels within 1.5 px of the run `along` excepted: its sub-pixel
 * edge may sit that far off the pixel labels). It leaves P and meets Q along the run's own directions (a straight cut
 * made a corner there: +65 kinks): a curve with handles of a third of the chord, else one with 2 px handles, nearly
 * straight. Null when neither fits */
export function shortcut(P: P, Q: P, t0: number[], t1: number[], ok: (x: number, y: number) => boolean, margin = 1, free = 1.5, along: P[] = []): Seg | null {
  const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  if (L < 1e-6) return null;
  const n0 = Math.hypot(t0[0], t0[1]) || 1, n1 = Math.hypot(t1[0], t1[1]) || 1;
  const cands: Seg[] = [
    [P, [P[0] + (t0[0] / n0) * (L / 3), P[1] + (t0[1] / n0) * (L / 3)] as P, [Q[0] - (t1[0] / n1) * (L / 3), Q[1] - (t1[1] / n1) * (L / 3)] as P, Q],
    // nearly straight, but leaving and meeting the run along its own directions: no corner where it joins the outline
    [P, [P[0] + (t0[0] / n0) * Math.min(L / 3, 2), P[1] + (t0[1] / n0) * Math.min(L / 3, 2)] as P, [Q[0] - (t1[0] / n1) * Math.min(L / 3, 2), Q[1] - (t1[1] / n1) * Math.min(L / 3, 2)] as P, Q],
  ];
  const r = Math.ceil(margin);
  const k = Math.max(4, Math.ceil(L / 0.5) * 2);
  next: for (const c of cands) {
    for (let j = 0; j <= k; j++) {
      const p = bez(c, j / k);
      if (Math.hypot(p[0] - P[0], p[1] - P[1]) < free || Math.hypot(p[0] - Q[0], p[1] - Q[1]) < free) continue;
      const x = Math.floor(p[0]), y = Math.floor(p[1]);
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!ok(x + dx, y + dy)) continue next;
    }
    // and everything it cuts off (between it and the run it replaces) is covered too: no pocket of another ink
    if (along.length) {
      const poly: P[] = [...along];
      for (let j = k; j >= 0; j--) poly.push(bez(c, j / k));
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of poly) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
        const cy = y + 0.5, xs: number[] = [];
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[j], b = poly[i];
          if ((a[1] > cy) !== (b[1] > cy)) xs.push(a[0] + ((cy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
        xs.sort((u, v) => u - v);
        for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i] - 0.5); x + 0.5 < xs[i + 1]; x++) if (!ok(x, y) && !near(along, x + 0.5, y + 0.5, 1.5)) continue next;
      }
    }
    return c;
  }
  return null;
}

/** within d of the polyline (its sub-pixel edge may sit off the pixel labels by that much) */
function near(pl: P[], x: number, y: number, d: number): boolean {
  for (let i = 1; i < pl.length; i++) {
    const a = pl[i - 1], b = pl[i], ux = b[0] - a[0], uy = b[1] - a[1], uu = ux * ux + uy * uy || 1;
    const s = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / uu));
    if (Math.hypot(x - a[0] - s * ux, y - a[1] - s * uy) < d) return true;
  }
  return false;
}

/** a run of hidden segments → as few as cut across what covers it: from its start, the longest stretch one shortcut
 * replaces (binary search over the joints), then on from there; a stretch no shortcut replaces keeps its first segment */
export function cutRun(run: Seg[], ok: (x: number, y: number) => boolean, margin = 1, tIn?: number[], tOut?: number[]): Seg[] {
  const one = (i: number, j: number): Seg | null => { // run[i..j] (inclusive) as one segment
    if (j < i || (j === i && !((i === 0 && tIn) || (j === run.length - 1 && tOut)))) return null;
    const a = run[i], b = run[j], along: P[] = [];
    for (let k = i; k <= j; k++) for (let t = along.length ? 1 : 0; t <= 8; t++) along.push(bez(run[k], t / 8));
    const t0 = [a[1][0] - a[0][0], a[1][1] - a[0][1]], t1 = [b[3][0] - b[2][0], b[3][1] - b[2][1]];
    // where the run meets the visible outline, leaving along that outline's own direction keeps the joint smooth
    const s0 = i === 0 && tIn ? tIn : t0, s1 = j === run.length - 1 && tOut ? tOut : t1;
    if (s0 !== t0 || s1 !== t1) { const c = shortcut(a[0], b[3], s0, s1, ok, margin, 1.5, along); if (c) return c; }
    return j > i ? shortcut(a[0], b[3], t0, t1, ok, margin, 1.5, along) : null;
  };
  const out: Seg[] = [];
  for (let i = 0; i < run.length; ) {
    let best: Seg | null = null, bj = i, lo = i + 1, hi = run.length - 1;
    const all = one(i, hi);
    if (all) { best = all; bj = hi; } else {
      hi--;
      while (lo <= hi) { const m = (lo + hi) >> 1, c = one(i, m); if (c) { best = c; bj = m; lo = m + 1; } else hi = m - 1; }
    }
    if (best) { out.push(best); i = bj + 1; } else { out.push(run[i]); i++; }
  }
  smoothJoints(out, ok);
  return out;
}

/** joints inside a hidden run made smooth (handles turned to their mean direction, up to 90°): under what covers it
 * a corner is no shape, only a kink in the path. Kept where every point that moves over 0.25 px stays on covered
 * pixels */
export function smoothJoints(segs: Seg[], ok: (x: number, y: number) => boolean): void {
  const unit = (x: number, y: number) => { const l = Math.hypot(x, y); return l > 1e-9 ? [x / l, y / l] : null; };
  for (let j = 0; j + 1 < segs.length; j++) {
    const a = segs[j], b = segs[j + 1], u = unit(a[3][0] - a[2][0], a[3][1] - a[2][1]), v = unit(b[1][0] - b[0][0], b[1][1] - b[0][1]);
    if (!u || !v || u[0] * v[0] + u[1] * v[1] > 0.999 || u[0] * v[0] + u[1] * v[1] < 0) continue;
    const d = unit(u[0] + v[0], u[1] + v[1]);
    if (!d) continue;
    const la = Math.hypot(a[3][0] - a[2][0], a[3][1] - a[2][1]), lb = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]);
    const na: Seg = [a[0], a[1], [a[3][0] - d[0] * la, a[3][1] - d[1] * la], a[3]], nb: Seg = [b[0], [b[0][0] + d[0] * lb, b[0][1] + d[1] * lb], b[2], b[3]];
    let fine = true;
    for (const [o, nw] of [[a, na], [b, nb]] as [Seg, Seg][]) for (let t = 0.05; t < 1 && fine; t += 0.05) {
      const p = bez(nw, t), q = bez(o, t);
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.25 && !ok(Math.floor(p[0]), Math.floor(p[1]))) fine = false;
    }
    if (fine) { segs[j] = na; segs[j + 1] = nb; }
  }
}


/** the region that fills each skipped region: given, else the lower drawn neighbour with the longest shared edge */
export function fillers(regions: Region[], z: number[], skip: Set<number>, given: Map<number, number> = new Map()): Map<number, number> {
  const out = new Map<number, number>();
  for (const x of skip) {
    if (!regions[x]?.area) continue;
    const g = given.get(x);
    if (g === -1) continue; // "fill none": left empty
    if (g !== undefined && regions[g]?.area && !skip.has(g)) { out.set(x, g); continue; }
    let best = -1, bl = -1, any = -1, al = -1;
    for (const [n, len] of regions[x].nbrs) {
      if (!regions[n].area || skip.has(n)) continue;
      if (len > al) { al = len; any = n; }
      if (z[n] < z[x] && len > bl) { bl = len; best = n; }
    }
    const f = best >= 0 ? best : any;
    if (f >= 0) out.set(x, f);
  }
  // a skipped region surrounded only by skipped ones (a letter's counter inside a text box, a speck on a dropped
  // patch) takes the filler of the one it sits on — otherwise it would be a hole in what lies under it
  for (let changed = true; changed; ) {
    changed = false;
    for (const x of skip) {
      if (!regions[x]?.area || out.has(x) || given.get(x) === -1) continue;
      let best = -1, bl = -1, any = -1, al = -1;
      for (const [n, len] of regions[x].nbrs) {
        if (!out.has(n)) continue;
        if (len > al) { al = len; any = n; }
        if (z[n] < z[x] && len > bl) { bl = len; best = n; }
      }
      const via = best >= 0 ? best : any;
      if (via >= 0) { out.set(x, out.get(via)!); changed = true; }
    }
  }
  return out;
}

/** loop → its segments (shared edges reversed where the loop runs against them). With `hidden(part)` and `ok`:
 * runs of hidden copies are cut across what covers them (cutRun) */
export function loopSegs(pm: PlanarMap, fits: Seg[][], l: Loop, hidden?: (p: Loop['parts'][number]) => boolean, ok?: (x: number, y: number) => boolean, margin = 1): Seg[] {
  const segsOf = (p: Loop['parts'][number]) => (p.reversed ? reverseSegs(fits[p.edge]) : fits[p.edge]);
  const parts = l.parts, n = parts.length, hid = hidden && ok ? parts.map(hidden) : [];
  const out: Seg[] = [];
  if (!hid.some(Boolean)) { for (const p of parts) out.push(...segsOf(p)); return out; }
  // start after a visible part, so no run wraps (a loop wholly hidden stays as it is: nothing to anchor a cut to)
  if (hid.every(Boolean)) { for (const p of parts) out.push(...segsOf(p)); return out; }
  const k0 = (hid.findIndex((x) => !x) + 1) % n;
  for (let k = 0; k < n; ) {
    const i = (k0 + k) % n;
    if (!hid[i]) { out.push(...segsOf(parts[i])); k++; continue; }
    const run: Seg[] = [];
    while (k < n && hid[(k0 + k) % n]) { run.push(...segsOf(parts[(k0 + k) % n])); k++; }
    const prev = out[out.length - 1], next = segsOf(parts[(k0 + k) % n])[0];
    const tIn = prev ? [prev[3][0] - prev[2][0], prev[3][1] - prev[2][1]] : undefined, tOut = next ? [next[1][0] - next[0][0], next[1][1] - next[0][1]] : undefined;
    out.push(...cutRun(run, ok!, margin, tIn, tOut));
  }
  return out;
}

/** shapes bottom to top */
export function stacked(pm: PlanarMap, regions: Region[], z: number[], fits: Seg[][], o: StackOpts = {}): Shape[] {
  const ids = regions.map((r) => r.id).sort((a, b) => z[a] - z[b]);
  const out: Shape[] = [];
  // members of a group, and the member each group is drawn at (its lowest)
  const members = new Map<number, number[]>(), rep = new Map<number, number>();
  if (o.groups && !o.tile) for (const id of ids) {
    if (o.skip?.has(id) || !regions[id].area || o.own?.has(id) || o.exact?.has(id)) continue;
    const g = o.groups[id];
    let l = members.get(g);
    if (!l) { members.set(g, (l = [])); rep.set(g, id); }
    l.push(id);
  }
  for (const id of ids) {
    if (o.skip?.has(id) || !regions[id].area) continue;
    const g = o.groups?.[id], mine = g !== undefined && rep.get(g) !== undefined ? members.get(g)! : null;
    if (mine && rep.get(g!) !== id) continue; // drawn with its group
    const own = o.own?.get(id);
    if (own) { out.push({ region: id, loops: [own], raw: [], holes: false }); continue; }
    let set: Set<number>;
    const exact = o.exact?.get(id);
    if (exact) set = new Set([id, ...exact]);
    else if (o.tile) set = new Set([id]);
    else {
      // the connected group of drawn regions at or above this one, reached from it
      set = new Set(mine ?? [id]);
      const q = [...set];
      // a region not drawn is crossed only by the shape that fills it (and then what lies beyond it is reached too)
      const ok = (n: number) => !o.skip?.has(n) || (o.filler?.get(n) !== undefined && set.has(o.filler.get(n)!));
      while (q.length) for (const n of regions[q.pop()!].nbrs.keys()) if (!set.has(n) && z[n] >= z[id] && ok(n)) { set.add(n); q.push(n); }
    }
    // regions not drawn go with their filler
    if (!exact && o.filler) for (const [x, f] of o.filler) if (set.has(f)) set.add(x);
    const loops = loopsOf(pm, set);
    // a group whose pieces lie apart (an ink's leaves, a drawing's lines): one shape per piece — its outer loop and
    // the holes inside it — named after a member in it, so each piece is its own path (owner, 2026-11-29)
    if (mine && mine.length > 1 && !exact && loops.filter((l) => l.outer).length > 1) {
      for (const piece of splitPieces(pm, loops, mine, regions)) out.push({ region: piece.region, loops: piece.loops.map((l) => loopSegs(pm, fits, l)), raw: piece.loops, holes: piece.loops.some((l) => !l.outer) });
      continue;
    }
    out.push({ region: id, loops: loops.map((l) => loopSegs(pm, fits, l)), raw: loops, holes: loops.some((l) => !l.outer), ...(exact ? { blend: 'multiply' as const } : {}) });
  }
  return out;
}

/** a loop's boundary points (crack coordinates) */
const loopPts = (pm: PlanarMap, l: Loop): number[][] => { const out: number[][] = []; for (const p of l.parts) { const q = partPts(pm, p); out.push(...(out.length ? q.slice(1) : q)); } return out; };
const inside = (poly: number[][], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** a group's loops → pieces: each outer loop with the holes it holds most tightly, and a member region inside it
 * (members in z order; a piece with no member inside keeps the first member) */
export function splitPieces(pm: PlanarMap, loops: Loop[], members: number[], regions: Region[]): { region: number; loops: Loop[] }[] {
  const outers = loops.filter((l) => l.outer).map((l) => ({ l, poly: loopPts(pm, l), area: -l.area, holes: [] as Loop[], region: -1 }));
  const holder = (x: number, y: number) => { let best = -1; for (let k = 0; k < outers.length; k++) if (inside(outers[k].poly, x, y) && (best < 0 || outers[k].area < outers[best].area)) best = k; return best; };
  for (const h of loops.filter((l) => !l.outer)) { const q = loopPts(pm, h)[0]; const k = q ? holder(q[0], q[1]) : -1; if (k >= 0) outers[k].holes.push(h); else if (outers.length) outers[0].holes.push(h); }
  const used = new Set<number>();
  for (const m of members) {
    const r = regions[m], pole = r.pole?.length ? r.pole : [r.cx, r.cy];
    const k = holder(pole[0] + 0.5, pole[1] + 0.5);
    if (k >= 0 && outers[k].region < 0 && !used.has(m)) { outers[k].region = m; used.add(m); }
  }
  return outers.map((o) => ({ region: o.region >= 0 ? o.region : members.find((m) => !used.has(m) && used.add(m)) ?? members[0], loops: [o.l, ...o.holes] }));
}

export { partPts };

/** 0.8 step 6 (2026-12-02): a stacked shape runs on under the shapes above it and so traces their outer edges again,
 * exactly, where they hide it (a band of shading under the bands above traces their whole silhouette: still-life
 * edges were drawn up to 13 times). Under them the outline may run anywhere they cover: runs of such hidden copies
 * are cut across them (cutRun), at least `margin` px inside what is drawn above. Run after primitives and models
 * (they judge a shape by its full trace) on the shapes they left as traced (`keep(shape)` false for the others). */
export function cutHidden(shapes: Shape[], pm: PlanarMap, regions: Region[], z: number[], fits: Seg[][], o: StackOpts, cover: { map: Int32Array; w: number; h: number; margin?: number }, keep: (sh: Shape) => boolean): void {
  if (o.tile) return;
  const ids = regions.map((r) => r.id).sort((a, b) => z[a] - z[b]), rep = new Map<number, number>();
  if (o.groups) for (const id of ids) {
    if (o.skip?.has(id) || !regions[id].area || o.own?.has(id) || o.exact?.has(id)) continue;
    if (!rep.has(o.groups[id])) rep.set(o.groups[id], id);
  }
  // the z a region is drawn at (a group's: its lowest member's); what covers a shape is drawn above it as itself
  const drawZ = (r: number) => { const rp = o.groups ? rep.get(o.groups[r]) : undefined; return rp !== undefined ? z[rp] : z[r]; };
  const covers = (r: number, at: number) => r >= 0 && !o.skip?.has(r) && !o.exact?.has(r) && drawZ(r) > at;
  const { map, w, h } = cover, margin = cover.margin ?? 1;
  for (const sh of shapes) {
    if (keep(sh) || sh.blend || sh.stroke || !sh.raw.length || sh.raw.length !== sh.loops.length) continue;
    const at = drawZ(sh.region);
    const hidden = (p: Loop['parts'][number]) => { const e = pm.edges[p.edge]; return covers(p.reversed ? e.right : e.left, at); };
    const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && covers(map[y * w + x], at);
    sh.loops = sh.raw.map((l) => loopSegs(pm, fits, l, hidden, ok, margin));
  }
}

// scene build geometry. Stacked (default, owner 2026-11-26): each region is drawn as itself plus every higher region
// it connects to, so a lower fill always runs on under the anti-aliased edge of the one above — no hairline seams on
// screen, an overlap against misregistration in print, whole layered shapes as a designer draws them. A dropped or
// text region stays in the stack and is filled by the shape below. Tiling: one shape per region, edges abutting.
import { loopsOf, partPts, OUT, type PlanarMap, type Loop } from './planar.js';
import { reverseSegs, type Seg } from './fitedges.js';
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

/** loop → its segments (shared edges reversed where the loop runs against them) */
export function loopSegs(pm: PlanarMap, fits: Seg[][], l: Loop): Seg[] {
  const out: Seg[] = [];
  for (const p of l.parts) out.push(...(p.reversed ? reverseSegs(fits[p.edge]) : fits[p.edge]));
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

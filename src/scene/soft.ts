// scene: soft-shaded areas (F38). A smooth gradient quantizes into contour bands, and on shaded art (petals, folds of a
// hat) those bands cut across the shapes, so the build is a patchwork. Here the bands are found by their borders (a
// border inside a gradient has the same slope beside it as across it; an outline's slope peaks at the border), joined
// into soft areas, and each area is cut again along its creases: a watershed of its lightness, flooded from the
// highlights down, where two basins meet only at a valley deeper than DEPTH (a crease between petals, not noise on a
// slope). Each piece then gets its own linear gradient.
import { de76, type Lab } from './color.js';
import type { Region } from './regions.js';

/** border pairs: a soft border's beside / across slope ratio (measured 2026-11-27 on 09's hat: outlines 0.04–0.27,
 * bands of one gradient 0.5–1.1, creases 0.3–0.45) */
export const SOFT_RATIO = 0.5;
/** a valley this deep (L, after a σ 1.5 blur within the area) separates two basins, or NOISE_DEPTH × the area's own
 * pixel noise (robust σ of L minus its blur) when that is more: 2 kept the petals of case 09 apart (3–4 joined
 * neighbours; its noise σ 0.7), grain of σ 1.2–2.4 needs 3–6 (2026-11-28) */
export const DEPTH = 2, NOISE_DEPTH = 2.5;

/** separable Gaussian blur of one plane (edges clamped) */
export function blur(src: Float32Array, w: number, h: number, sig: number): Float32Array {
  const r = Math.ceil(sig * 3), k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sig * sig)); sum += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let a = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; a += k[i + r] * src[row + xx]; }
      t[row + x] = a;
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (let i = -r; i <= r; i++) { const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i; a += k[i + r] * t[yy * w + x]; }
    o[y * w + x] = a;
  }
  return o;
}

/** blur of src over the pixels where mask is set only (normalized convolution): what lies outside an area (a white
 * background) does not bleed into its rim and make a false highlight there */
export function maskedBlur(src: Float32Array, mask: Uint8Array, w: number, h: number, sig: number): Float32Array {
  const v = new Float32Array(w * h), m = new Float32Array(w * h);
  for (let i = 0; i < v.length; i++) if (mask[i]) { v[i] = src[i]; m[i] = 1; }
  const bv = blur(v, w, h, sig), bm = blur(m, w, h, sig);
  for (let i = 0; i < v.length; i++) bv[i] = mask[i] && bm[i] > 1e-6 ? bv[i] / bm[i] : src[i];
  return bv;
}

/** median beside / across slope ratio of each region pair's border (key "a,b", a < b); pairs with < 8 samples left out */
export function borderSoftness(map: Int32Array, lab: Lab): Map<string, number> {
  const { w, h } = lab, samples = new Map<string, number[]>();
  const d = (i: number, j: number) => de76(lab.L[i], lab.A[i], lab.B[i], lab.L[j], lab.A[j], lab.B[j]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = map[i];
    if (a < 0) continue;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      // positions -4 … 5 along the step; all inside the image, -4…0 in a, 1…5 in b
      if (x - 4 * dx < 0 || y - 4 * dy < 0 || x + 5 * dx >= w || y + 5 * dy >= h) continue;
      const s = dx + dy * w, b = map[i + s];
      if (b < 0 || b === a) continue;
      let ok = true;
      for (let k = -4; k <= 0 && ok; k++) ok = map[i + k * s] === a;
      for (let k = 1; k <= 5 && ok; k++) ok = map[i + k * s] === b;
      if (!ok) continue;
      const across = d(i - s, i + 2 * s) / 3;
      if (across < 0.3) continue;
      const beside = (d(i - 4 * s, i - 2 * s) + d(i + 3 * s, i + 5 * s)) / 4;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let v = samples.get(key);
      if (!v) samples.set(key, (v = []));
      v.push(beside / across);
    }
  }
  const out = new Map<string, number>();
  for (const [k, v] of samples) if (v.length >= 8) { v.sort((p, q) => p - q); out.set(k, v[v.length >> 1]); }
  return out;
}

/** how much each region's colour changes inside it (ΔE): p10–p90 range per channel over its pixels 2 px or more from
 * its edge (an edge mixes with the neighbour). A band of a gradient (straight or a ring round a highlight) changes
 * about a band step; a flat ink with JPEG noise next to none */
export function spans(map: Int32Array, lab: Lab, count: number): number[] {
  const { w, h } = lab, vals: number[][][] = Array.from({ length: count }, () => [[], [], []]), ch = [lab.L, lab.A, lab.B];
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, r = map[i];
    if (r < 0 || r >= count) continue;
    if (map[i - 1] !== r || map[i + 1] !== r || map[i - w] !== r || map[i + w] !== r || map[i - 2] !== r || map[i + 2] !== r || map[i - 2 * w] !== r || map[i + 2 * w] !== r) continue;
    for (let k = 0; k < 3; k++) vals[r][k].push(ch[k][i]);
  }
  return vals.map((v) => {
    if (v[0].length < 10) return 0;
    // a typed sort (numeric, no comparator calls): the same order, several times faster on a large region
    return Math.hypot(...v.map((c) => { const t = Float64Array.from(c).sort(); return t[Math.floor(t.length * 0.9)] - t[Math.floor(t.length * 0.1)]; }));
  });
}

/** groups of ≥ 2 regions joined by soft borders (neighbours within 3 × min_de, both changing colour across themselves
 * by min_de / 2 or more), each ≥ minArea in all */
export function softAreas(regions: Region[], soft: Map<string, number>, minDe: number, minArea: number, spans: number[]): number[][] {
  const parent = regions.map((_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const [k, r] of soft) {
    if (r < SOFT_RATIO) continue;
    const [a, b] = k.split(',').map(Number), A = regions[a], B = regions[b];
    if (!A?.area || !B?.area || de76(A.L, A.a, A.b, B.L, B.a, B.b) > 3 * minDe) continue;
    if (spans[a] < minDe / 2 || spans[b] < minDe / 2) continue;
    parent[find(a)] = find(b);
  }
  const g = new Map<number, number[]>();
  regions.forEach((r, i) => { if (r.area) { const p = find(i); if (!g.has(p)) g.set(p, []); g.get(p)!.push(i); } });
  return [...g.values()].filter((ids) => ids.length > 1 && ids.reduce((s, i) => s + regions[i].area, 0) >= minArea);
}

/** cut the pixels of `ids` along creases of L (persistence watershed from the highlights down; L blurred within the
 * area by `sig`), then join pieces under
 * minPiece px into the neighbour piece they share most border with. Returns a piece number per pixel (-1 outside) */
export function creasePieces(map: Int32Array, rawL: Float32Array, w: number, h: number, ids: number[], minPiece: number, depth?: number, sig = 1.5): { piece: Int32Array; count: number } {
  const n = w * h, inArea = new Set(ids), px: number[] = [], mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (inArea.has(map[i])) { px.push(i); mask[i] = 1; }
  const L = sig > 0 ? maskedBlur(rawL, mask, w, h, sig) : rawL;
  if (depth === undefined) {
    const d = px.map((i) => Math.abs(rawL[i] - L[i])).sort((a, b) => a - b);
    depth = Math.max(DEPTH, NOISE_DEPTH * 1.4826 * (d[d.length >> 1] ?? 0));
  }
  px.sort((a, b) => L[b] - L[a]);
  const lab = new Int32Array(n).fill(-1), parent: number[] = [], peak: number[] = [];
  const find = (a: number) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const nb = (i: number) => { const x = i % w, y = (i / w) | 0; return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]; };
  for (const i of px) {
    const roots: number[] = [];
    for (const j of nb(i)) if (j >= 0 && lab[j] >= 0) { const r = find(lab[j]); if (!roots.includes(r)) roots.push(r); }
    if (!roots.length) { lab[i] = parent.length; parent.push(parent.length); peak.push(L[i]); continue; }
    roots.sort((a, b) => peak[b] - peak[a]);
    lab[i] = roots[0];
    // a basin whose peak rises less than `depth` above this meeting level is a bump on its neighbour's slope
    for (const r of roots.slice(1)) if (peak[r] - L[i] < depth) parent[r] = roots[0];
  }
  for (const i of px) lab[i] = find(lab[i]);
  // small pieces join the neighbour piece with the longest shared border (smallest first, a few passes)
  for (let pass = 0; pass < 8; pass++) {
    const area = new Map<number, number>(), border = new Map<number, Map<number, number>>();
    for (const i of px) area.set(lab[i], (area.get(lab[i]) ?? 0) + 1);
    for (const i of px) for (const j of nb(i)) {
      if (j < 0 || lab[j] < 0 || lab[j] === lab[i]) continue;
      let b = border.get(lab[i]);
      if (!b) border.set(lab[i], (b = new Map()));
      b.set(lab[j], (b.get(lab[j]) ?? 0) + 1);
    }
    const to = new Map<number, number>();
    for (const [id, a] of [...area].sort((x, y) => x[1] - y[1])) {
      if (a >= minPiece || to.has(id)) continue;
      let best = -1, bl = 0;
      for (const [q, l] of border.get(id) ?? []) if (l > bl && !to.has(q)) { bl = l; best = q; }
      if (best >= 0) to.set(id, best);
    }
    if (!to.size) break;
    for (const i of px) { let v = lab[i]; while (to.has(v)) v = to.get(v)!; lab[i] = v; }
  }
  // a cut must lie in a valley: along a crease the border is darker than both pieces (their median L) by depth / 2; a
  // cut where two fronts met on a slope (grain, JPEG blocks) lies between the two, and its pieces join
  const vals = new Map<number, number[]>();
  for (const i of px) { let v = vals.get(lab[i]); if (!v) vals.set(lab[i], (v = [])); v.push(L[i]); }
  const med = new Map([...vals].map(([k, v]) => { v.sort((p, q) => p - q); return [k, v[v.length >> 1]] as const; }));
  const edge = new Map<string, number[]>();
  for (const i of px) for (const j of [i % w < w - 1 ? i + 1 : -1, i + w < n ? i + w : -1]) {
    if (j < 0 || lab[j] < 0 || lab[j] === lab[i]) continue;
    const key = lab[i] < lab[j] ? `${lab[i]},${lab[j]}` : `${lab[j]},${lab[i]}`;
    let v = edge.get(key);
    if (!v) edge.set(key, (v = []));
    v.push((L[i] + L[j]) / 2);
  }
  const join = new Map<number, number>(), root = (q: number) => { while (join.has(q)) q = join.get(q)!; return q; };
  for (const [key, v] of edge) {
    v.sort((p, q) => p - q);
    const [p, q] = key.split(',').map(Number);
    if (Math.min(med.get(p)!, med.get(q)!) - v[v.length >> 1] >= depth / 2) continue;
    const ra = root(p), rb = root(q);
    if (ra !== rb) join.set(rb, ra);
  }
  for (const i of px) lab[i] = root(lab[i]);
  const ren = new Map<number, number>(), piece = new Int32Array(n).fill(-1);
  for (const i of px) { let v = ren.get(lab[i]); if (v === undefined) ren.set(lab[i], (v = ren.size)); piece[i] = v; }
  return { piece, count: ren.size };
}

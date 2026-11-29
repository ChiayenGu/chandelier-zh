#!/usr/bin/env node
// Shape models (roadmap "Shape models fitted offline, built once", 2026-11-29): `scene` without models (old flow:
// traced pieces) vs `scene` as it is (new flow: leaf, quad, capsule, rounded where as accurate) on the
// bakery badge's wheat and rolling pin, as the real job analysed it (crop of the inner disc, 4 inks). Measured
// against PerfectVector's clean original: anchors, corner anchors (tangent turn > 15°), pixel match (all and within
// 3 px of an edge), edge miss on the JPEG's sub-pixel points; close-ups clean | old | new with anchors in red.
//
//   node bench/shape-models.mjs [--out dir]      needs bench/pv-fetch.sh data (tmp/perfectvector)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { decodeImage, encodePng, crop } from '../dist/image.js';
import { analyze, renderShapes, shapeAnchors } from '../dist/scene/analyze.js';
import { subpixelEdges } from '../dist/scene/subpixel.js';
import { partPts } from '../dist/scene/planar.js';
import { rasterize } from '../dist/scene/raster.js';
import { colourRgb } from '../dist/scene/analyze.js';
import { fitModels, missStats, candidates } from '../dist/scene/models.js';
import { shapesSvg } from '../dist/scene/svg.js';

const args = process.argv.slice(2), oi = args.indexOf('--out'), out = oi >= 0 ? args[oi + 1] : 'tmp/shape-models';
mkdirSync(out, { recursive: true });
const root = 'tmp/perfectvector/bench/bakery-badge';
const src = decodeImage(readFileSync(`${root}/input.jpg`)), clean = decodeImage(readFileSync(`${root}/clean.png`));
const CROP = [210, 190, 580, 620];
// old flow: scene without models; new flow: scene as it is (models on), same regions and stack
const P = { image: 'bakery', crop: CROP, colors: 4, minDe: 6, detail: 'normal', maxPx: 1000 };
const s = analyze(src, { ...P, models: false }, { dir: '/dev/null', path: 'bakery' });
const s2 = analyze(src, P, { dir: '/dev/null', path: 'bakery' });
const [ix, iy, iw, ih] = s.inner, { w, h } = s.work;
// work px → source px (scale 1 at maxPx 1000: the margin crop is 828 × 868 source px)
const ox = CROP[0] - ix, oy = CROP[1] - iy;
if (Math.abs(s.work.w - (iw + 2 * ix)) > 1) throw new Error('unexpected work scale');
const ref = crop(clean, CROP[0], CROP[1], iw, ih);

// the JPEG's sub-pixel edges, as the scene fits them
const sub = { ...s.pm, edges: subpixelEdges(s.pm, s.work, (r) => (s.meta[r] && !s.meta[r].ramp ? colourRgb(s, r) : null)) };
const bg = s.z.indexOf(0);
// the truth: the same edges' sub-pixel positions in the clean original (no JPEG noise) — the evaluation, never the fit
const cleanWork = crop(clean, ox, oy, w, h);
const truth = { ...s.pm, edges: subpixelEdges(s.pm, cleanWork, (r) => (s.meta[r] && !s.meta[r].ramp ? colourRgb(s, r) : null)) };

/** a piece's edge points: its outer loop, all of it and the parts where the piece itself shows */
function pointsOf(sh, edges = sub) {
  const outer = sh.raw.filter((l) => l.outer).sort((a, b) => a.area - b.area)[0];
  const own = [], all = [];
  for (const p of outer.parts) {
    // hidden where the shape on the other side is drawn above this one
    const e = s.pm.edges[p.edge], q = partPts(edges, p), other = p.reversed ? e.left : e.right;
    all.push(...(all.length ? q.slice(1) : q));
    if (other < 0 || s.z[other] < s.z[sh.region]) own.push(...q);
  }
  return { all, own, full: own.length >= all.length - 2 };
}

const anchorsOf = (loops) => loops.reduce((a, l) => a + l.length, 0);
const modelCorners = (pick) => (pick.kind === 'stroke' ? 0 : corners(pick.loops ?? [pick.segs]));
/** anchors where the outline turns more than 15° (corners; a smooth join turns 0) */
function corners(loops) {
  let n = 0;
  for (const l of loops) for (let i = 0; i < l.length; i++) {
    const a = l[(i - 1 + l.length) % l.length], b = l[i];
    const tin = [a[3][0] - (a[2][0] !== a[3][0] || a[2][1] !== a[3][1] ? a[2][0] : a[0][0]), a[3][1] - (a[2][0] !== a[3][0] || a[2][1] !== a[3][1] ? a[2][1] : a[0][1])];
    const tout = [(b[1][0] !== b[0][0] || b[1][1] !== b[0][1] ? b[1][0] : b[3][0]) - b[0][0], (b[1][0] !== b[0][0] || b[1][1] !== b[0][1] ? b[1][1] : b[3][1]) - b[0][1]];
    const c = (tin[0] * tout[0] + tin[1] * tout[1]) / (Math.hypot(...tin) * Math.hypot(...tout) || 1);
    if (Math.acos(Math.max(-1, Math.min(1, c))) > (15 * Math.PI) / 180) n++;
  }
  return n;
}

// pixels within 3 px of an edge in the clean original (where the two flows differ)
const near = new Uint8Array(iw * ih);
{
  const d = (i, j) => Math.abs(ref.rgb[i * 3] - ref.rgb[j * 3]) + Math.abs(ref.rgb[i * 3 + 1] - ref.rgb[j * 3 + 1]) + Math.abs(ref.rgb[i * 3 + 2] - ref.rgb[j * 3 + 2]) > 60;
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
    const i = y * iw + x;
    if ((x + 1 < iw && d(i, i + 1)) || (y + 1 < ih && d(i, i + iw))) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < iw && Y < ih) near[Y * iw + X] = 1; }
  }
}
const okPx = (a, i, j) => Math.abs(a.rgb[i * 3] - ref.rgb[j * 3]) <= 32 && Math.abs(a.rgb[i * 3 + 1] - ref.rgb[j * 3 + 1]) <= 32 && Math.abs(a.rgb[i * 3 + 2] - ref.rgb[j * 3 + 2]) <= 32;
/** pixel match of a render (work px) on the inner crop: all, and near edges; optionally within a box (work px) */
function score(img, box) {
  let ok = 0, n = 0, eok = 0, en = 0;
  const [x0, y0, x1, y1] = box ?? [ix, iy, ix + iw, iy + ih];
  for (let y = Math.max(iy, y0); y < Math.min(iy + ih, y1); y++) for (let x = Math.max(ix, x0); x < Math.min(ix + iw, x1); x++) {
    const i = y * w + x, j = (y - iy) * iw + (x - ix), g = okPx(img, i, j);
    n++; ok += g; if (near[j]) { en++; eok += g; }
  }
  return { all: (100 * ok) / n, edge: (100 * eok) / en, bad: n - ok };
}
const render = (shapes) => rasterize(shapes, w, h, { bg: [255, 255, 255] }).img;

// ---------- per piece: old vs models ----------
const base = renderShapes(s), chosen = base.map((r) => ({ ...r }));
const rows = [], picks = [];
const t0 = performance.now();
s.shapes.forEach((sh, k) => {
  const r = s.seg.regions[sh.region], [bx0, by0, bx1, by1] = r.bbox;
  if (sh.region === bg || sh.stroke || !sh.raw.length || sh.raw.length !== 1 || r.area < 200 || s.prims[sh.region]) return;
  if (bx0 < ix || by0 < iy || bx1 > ix + iw || by1 > iy + ih) return; // only pieces inside the crop (letters, ring: no)
  const { all, own, full } = pointsOf(sh), pts = full ? all : own;
  if (pts.length < 24) return;
  const tp = pointsOf(sh, truth).own, tm = (segs) => missStats(segs, tp).mean;
  const old = missStats(sh.loops[0], pts), box = [bx0 - 4, by0 - 4, bx1 + 5, by1 + 5];
  const oldLocal = score(render(base), box);
  const t = performance.now(), models = fitModels(all, r.area, args.includes('--all-kinds') ? undefined : candidates(all), full), ms = performance.now() - t;
  // what scene picked (src/scene/analyze.ts models: candidates, fit, pickModel on the JPEG's points)
  const kind = s2.models[sh.region], sh2 = s2.shapes.find((x) => x.region === sh.region), m = kind ? { kind, loops: sh2.loops, segs: sh2.loops.flat(), stroke: sh2.stroke } : null;
  // a piece of parts: its points' miss to the nearest part outline that runs along them (parts overlap inside)
  if (m) { const st = missStats(m.segs, pts); Object.assign(m, { anchors: shapeAnchors(sh2), miss: st.mean, p95: st.p95 }); }
  let pick = null;
  if (m) {
    const vis = full ? m : { ...m, ...((st) => ({ miss: st.mean, p95: st.p95 }))(missStats(m.segs, own)) };
    pick = { ...vis, kind: m.kind, anchors: m.anchors, segs: m.segs, loops: m.loops, stroke: m.stroke, loc: score(render(base.map((x, i) => (i === k ? { ...x, loops: m.loops, evenodd: false } : x))), box) };
  }
  if (pick) { chosen[k] = { ...chosen[k], loops: pick.loops, evenodd: false, ...(pick.stroke ? { stroke: pick.stroke } : {}) }; picks.push({ k, pick }); }
  const badOf = (m) => (args.includes('--tried') ? '/' + score(render(base.map((x, i) => (i === k ? { ...x, loops: [m.segs], evenodd: false } : x))), box).bad : '');
  rows.push({ id: sh.region, area: r.area, full, oldA: anchorsOf(sh.loops), oldC: corners(sh.loops), oldMiss: old.mean, oldP95: old.p95, oldBad: oldLocal.bad, oldTrue: tm(sh.loops[0]), newTrue: pick ? tm(pick.segs) : null, pick, ms,
    tried: models.filter((m) => m.miss < 2).map((m) => `${m.kind} ${m.miss.toFixed(2)}${badOf(m)} t${tm(m.segs).toFixed(2)}`).join(', ') });
});
const fitMs = performance.now() - t0;
if (args.includes('--tried')) for (const r of rows) console.log(r.id, r.full ? 'all ' : 'part', 'old', r.oldMiss.toFixed(2) + '/' + r.oldBad + ' t' + r.oldTrue.toFixed(2), '|', r.tried);

const f2 = (v) => v.toFixed(2);
console.log('piece  area vis   | old: anchors corners miss  p95  badpx true | new: model     anchors corners miss  p95  badpx true | fit ms');
for (const r of rows) {
  const p = r.pick;
  console.log(`${String(r.id).padStart(5)} ${String(r.area).padStart(5)} ${r.full ? 'all ' : 'part'}  |      ${String(r.oldA).padStart(4)} ${String(r.oldC).padStart(7)} ${f2(r.oldMiss)} ${f2(r.oldP95)} ${String(r.oldBad).padStart(5)} ${f2(r.oldTrue)} | ` +
    (p ? `${p.kind.padEnd(14)} ${String(p.anchors).padStart(7)} ${String(modelCorners(p)).padStart(7)} ${f2(p.miss)} ${f2(p.p95)} ${String(p.loc.bad).padStart(5)} ${f2(r.newTrue)}` : `(kept)`.padEnd(53)) + ` | ${Math.round(r.ms)}`);
}

// ---------- totals over the inner crop ----------
const inCrop = (sh) => { const b = s.seg.regions[sh.region].bbox; return sh.region !== bg && b[0] >= ix && b[1] >= iy && b[2] <= ix + iw && b[3] <= iy + ih; };
const sum = (list) => s.shapes.reduce((acc, sh, k) => (inCrop(sh) ? { a: acc.a + anchorsOf(list[k].loops), c: acc.c + corners(list[k].loops), n: acc.n + 1 } : acc), { a: 0, c: 0, n: 0 });
const so = sum(base), sn = sum(chosen);
// a stroke or model replaces the outline; the anchors a build writes: a model's own count
const newAnchors = so.a - picks.reduce((a, { k, pick }) => a + anchorsOf(base[k].loops) - pick.anchors, 0);
const newCorners = so.c - picks.reduce((a, { k, pick }) => a + corners(base[k].loops) - modelCorners(pick), 0);
const ro = render(base), rn = render(chosen), mo = score(ro), mn = score(rn);
const pieces = rows.length, modelled = picks.length;
console.log(`\npieces inside the crop: ${so.n}; eligible ${pieces} (one outline, ≥ 200 px, no primitive), modelled ${modelled}: ${Object.entries(picks.reduce((a, { pick }) => ((a[pick.kind] = (a[pick.kind] ?? 0) + 1), a), {})).map(([k, v]) => `${k} ${v}`).join(', ')}`);
console.log(`                 anchors  corners  match %  near-edge match %`);
console.log(`old (trace)      ${String(so.a).padStart(7)}  ${String(so.c).padStart(7)}  ${f2(mo.all).padStart(7)}  ${f2(mo.edge).padStart(17)}`);
console.log(`new (models)     ${String(newAnchors).padStart(7)}  ${String(newCorners).padStart(7)}  ${f2(mn.all).padStart(7)}  ${f2(mn.edge).padStart(17)}`);
console.log(`analyze ${s.ms} ms, model fitting ${Math.round(fitMs)} ms (all candidates, with local renders)`);

// ---------- outputs: SVGs and close-ups ----------
writeFileSync(`${out}/old.svg`, shapesSvg(base, w, h));
writeFileSync(`${out}/new.svg`, shapesSvg(chosen, w, h));
const Z = 3;
function window(shapes, [x, y, ww, hh], marks) {
  const tr = shapes.map((sh) => ({ ...sh, loops: sh.loops.map((l) => l.map((c) => c.map((p) => [(p[0] - x) * Z, (p[1] - y) * Z]))) }));
  const img = rasterize(tr, ww * Z, hh * Z, { bg: [255, 255, 255] }).img;
  if (marks) for (const sh of tr) for (const l of sh.loops) for (const c of l) {
    const [px, py] = c[0].map(Math.round);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = px + dx, Y = py + dy; if (X >= 0 && Y >= 0 && X < ww * Z && Y < hh * Z) img.rgb.set([230, 20, 20], (Y * ww * Z + X) * 3); }
  }
  return img;
}
function cleanWindow([x, y, ww, hh]) {
  const img = { w: ww * Z, h: hh * Z, rgb: new Uint8Array(ww * Z * hh * Z * 3) };
  for (let Y = 0; Y < hh * Z; Y++) for (let X = 0; X < ww * Z; X++) { const sx = x + ox + Math.floor(X / Z), sy = y + oy + Math.floor(Y / Z); img.rgb.set(clean.rgb.subarray((sy * clean.w + sx) * 3, (sy * clean.w + sx) * 3 + 3), (Y * img.w + X) * 3); }
  return img;
}
function sideBySide(imgs) {
  const W = imgs.reduce((a, i) => a + i.w + 8, -8), H = imgs[0].h, o = { w: W, h: H, rgb: new Uint8Array(W * H * 3).fill(128) };
  let x0 = 0;
  for (const im of imgs) { for (let y = 0; y < H; y++) o.rgb.set(im.rgb.subarray(y * im.w * 3, (y + 1) * im.w * 3), (y * W + x0) * 3); x0 += im.w + 8; }
  return o;
}
// marked = only the pieces that were tried, so the dots show what changed
const marked = (list) => list.map((sh, k) => (rows.some((r) => s.shapes[k].region === r.id) ? sh : { ...sh, loops: sh.loops }));
const views = { 'left-stalk': [194, 214, 190, 250], 'pin-handle': [124, 474, 130, 80], 'tie-stems': [354, 554, 120, 190], 'top-kernels': [354, 124, 130, 140] };
for (const [name, box] of Object.entries(views)) {
  writeFileSync(`${out}/${name}.png`, encodePng(sideBySide([cleanWindow(box), window(marked(base), box, true), window(marked(chosen), box, true)])));
}
console.log(`SVGs and close-ups (clean | old | new, anchors red): ${out}/`);

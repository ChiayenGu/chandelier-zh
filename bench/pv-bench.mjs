#!/usr/bin/env node
// PerfectVector's public tracer benchmark (perfectvector.com/vtracer-alternative): 8 images, scored with their metrics
// and their renderer (resvg) — anchors (one per segment end), elements, fill colours, pixel match = share of pixels
// within 32/255 in every RGB channel of the clean original — and our defect count (kinks, spurs, specks, slivers,
// error blobs: bench/pv-defects.mjs) for ours and PerfectVector's SVGs. `node bench/pv-bench.mjs --check` reproduces their
// figures.json from their own SVGs (exact on all 24, 2026-11-28). Data: bench/pv-fetch.sh → git-ignored
// tmp/perfectvector/; plan and findings: docs/research/perfectvector.md.
//
//   node bench/pv-bench.mjs [ids…] [--colors 16] [--detail normal] [--out dir] [--no-models] [--threads n]   scene analyze → SVG (no Illustrator)
//   node bench/pv-bench.mjs --svg <dir> [ids…]     score <dir>/<id>.svg (e.g. Illustrator exports of scene builds)
//   … --causes                                    also sort the error patches by cause, ours and PerfectVector's
//   node bench/pv-bench.mjs --check                score their SVGs (perfectvector, vtracer-tuned, vtracer)
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { decodeImage } from '../dist/image.js';
import { analyze } from '../dist/scene/analyze.js';
import { sceneSvg } from '../dist/scene/svg.js';
import { setThreads } from '../dist/scene/pool.js';
import { renderSvg, match, svgStats } from './pv-svg.mjs';
import { defects, blobCauses } from './pv-defects.mjs';

const root = 'tmp/perfectvector', args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const flag = (k) => { const i = args.indexOf(k); return i >= 0 ? (args.splice(i, 1), true) : false; };
const colorsArg = opt('--colors'), colors = +(colorsArg ?? 16), detail = opt('--detail', 'normal'), svgDir = opt('--svg'), check = flag('--check'), noModels = flag('--no-models');
const outDir = opt('--out', `${root}/out/scene`), threadsArg = opt('--threads'), causesOn = flag('--causes');
if (threadsArg) setThreads(+threadsArg);
if (!existsSync(`${root}/dl/figures.json`)) { console.error('no data: run bench/pv-fetch.sh first'); process.exit(1); }
const fig = JSON.parse(readFileSync(`${root}/dl/figures.json`, 'utf8'));
const ids = args.length ? args : fig.samples.map((s) => s.id);
const clean = (id) => decodeImage(readFileSync(`${root}/bench/${id}/clean.png`));
const score = (file, ref, id) => { const r = renderSvg(file, ref.w); return { ...svgStats(file), match: match(r, ref), def: defects(file, r, ref), ...(causesOn ? { causes: blobCauses(r, ref, decodeImage(readFileSync(`${root}/bench/${id}/input.jpg`))) } : {}) }; };
const causeKinds = ['input', 'missing', 'extra', 'junction', 'edge', 'bulge', 'ink'], causeTot = {}, causePv = {}, causeRows = [];
for (const k of causeKinds) { causeTot[k] = { n: 0, area: 0 }; causePv[k] = { n: 0, area: 0 }; }
const pvDef = new Map(); // PerfectVector's own SVG, same defect counts (cached per run)
const pvDefects = (id, ref) => { if (!pvDef.has(id)) { const f = `${root}/bench/${id}/perfectvector.svg`; pvDef.set(id, defects(f, renderSvg(f, ref.w), ref)); } return pvDef.get(id); };
const f2 = (v) => v.toFixed(2);

if (check) {
  let bad = 0;
  for (const id of ids) {
    const ref = clean(id), s = fig.samples.find((x) => x.id === id);
    for (const t of ['perfectvector', 'vtracer-tuned', 'vtracer']) {
      const r = score(`${root}/bench/${id}/${t}.svg`, ref), p = s.results[t];
      const ok = Math.abs(r.match - p.matchPercent) < 0.006 && r.anchors === p.anchors && r.elements === p.elements && r.fillColors === p.fillColors;
      if (!ok) bad++;
      console.log(`${ok ? 'ok  ' : 'DIFF'} ${id.padEnd(17)} ${t.padEnd(14)} match ${f2(r.match)}/${p.matchPercent} anchors ${r.anchors}/${p.anchors} elements ${r.elements}/${p.elements} fills ${r.fillColors}/${p.fillColors}`);
    }
  }
  console.log(bad ? `${bad} differ from figures.json` : 'all equal to figures.json');
  process.exit(bad ? 1 : 0);
}

if (!svgDir) mkdirSync(outDir, { recursive: true });
const tot = { a: 0, pa: 0, c: 0, pc: 0, e: 0, pe: 0, m: 0, pm: 0 }, kinds = ['kinks', 'spurs', 'specks', 'slivers', 'blobs'], dt = {}, dp = {};
for (const x of [...kinds, 'total']) { dt[x] = 0; dp[x] = 0; }
const ot = { kinks: 0, spurs: 0, specks: 0, slivers: 0, total: 0 }, op = { ...ot };
console.log(`${'image'.padEnd(17)} ${'anchors'.padStart(7)} ${'PV'.padStart(5)}  ${'elems'.padStart(5)} ${'PV'.padStart(4)}  ${'fills'.padStart(5)} ${'PV'.padStart(3)}  ${'match%'.padStart(6)} ${'PV'.padStart(6)}${svgDir ? '' : '     ms'}`);
for (const id of ids) {
  const ref = clean(id), pv = fig.samples.find((x) => x.id === id).results.perfectvector;
  let file = `${svgDir}/${id}.svg`, ms = '';
  if (!svgDir) {
    const src = decodeImage(readFileSync(`${root}/bench/${id}/input.jpg`)), t = performance.now();
    const s = analyze(src, { image: id, colors, ...(colorsArg ? {} : { moreColors: true }), minDe: 6, detail, maxPx: Math.max(src.w, src.h), ...(noModels ? { models: false } : {}) }, { dir: '/dev/null', path: id });
    ms = String(Math.round(performance.now() - t)).padStart(7);
    file = `${outDir}/${id}.svg`;
    writeFileSync(file, sceneSvg(s));
  }
  const r = score(file, ref, id);
  const pd = pvDefects(id, ref);
  if (r.causes) {
    const f = `${root}/bench/${id}/perfectvector.svg`, pc = blobCauses(renderSvg(f, ref.w), ref, decodeImage(readFileSync(`${root}/bench/${id}/input.jpg`))).causes;
    for (const k of causeKinds) { causeTot[k].n += r.causes.causes[k].n; causeTot[k].area += r.causes.causes[k].area; causePv[k].n += pc[k].n; causePv[k].area += pc[k].area; }
    causeRows.push(`${id.padEnd(17)} ${causeKinds.map((k) => `${k} ${r.causes.causes[k].n}/${r.causes.causes[k].area}`).join(' · ')}\n${' '.repeat(18)}largest: ${r.causes.largest.slice(0, 6).map((b) => `${b.kind} ${b.area}@${b.box.join(',')}`).join('  ')}`);
  }
  for (const x of [...kinds, 'total']) { dt[x] += r.def[x]; dp[x] += pd[x]; }
  for (const x of ['kinks', 'spurs', 'specks', 'slivers', 'total']) { ot[x] += r.def.own[x]; op[x] += pd.own[x]; }
  tot.a += r.anchors; tot.pa += pv.anchors; tot.e += r.elements; tot.pe += pv.elements; tot.c += r.fillColors; tot.pc += pv.fillColors; tot.m += r.match; tot.pm += pv.matchPercent;
  console.log(`${id.padEnd(17)} ${String(r.anchors).padStart(7)} ${String(pv.anchors).padStart(5)}  ${String(r.elements).padStart(5)} ${String(pv.elements).padStart(4)}  ${String(r.fillColors).padStart(5)} ${String(pv.fillColors).padStart(3)}  ${f2(r.match).padStart(6)} ${f2(pv.matchPercent).padStart(6)}  ${String(r.def.total).padStart(7)} ${String(pd.total).padStart(4)}${ms}`);
}
const k = ids.length;
console.log(`${'total / mean'.padEnd(17)} ${String(tot.a).padStart(7)} ${String(tot.pa).padStart(5)}  ${String(tot.e).padStart(5)} ${String(tot.pe).padStart(4)}  ${String(tot.c).padStart(5)} ${String(tot.pc).padStart(3)}  ${f2(tot.m / k).padStart(6)} ${f2(tot.pm / k).padStart(6)}  ${String(dt.total).padStart(7)} ${String(dp.total).padStart(4)}`);
console.log(`defects ${kinds.map((x) => `${x} ${dt[x]}/${dp[x]}`).join(' · ')} (ours/PV; bench/pv-defects.mjs)`);
console.log(`own path on top: total ${ot.total}/${op.total} · ${['kinks', 'spurs', 'specks', 'slivers'].map((x) => `${x} ${ot[x]}/${op[x]}`).join(' · ')}`);
if (causesOn) {
  console.log('\nerror patches by cause (count/pixels; bench/pv-defects.mjs blobCauses):');
  for (const row of causeRows) console.log(row);
  console.log(`${'total'.padEnd(17)} ${causeKinds.map((k) => `${k} ${causeTot[k].n}/${causeTot[k].area}`).join(' · ')}`);
  console.log(`${'PerfectVector'.padEnd(17)} ${causeKinds.map((k) => `${k} ${causePv[k].n}/${causePv[k].area}`).join(' · ')}`);
}
if (!svgDir) console.log(`SVGs: ${outDir}/`);

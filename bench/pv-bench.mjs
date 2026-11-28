#!/usr/bin/env node
// PerfectVector's public benchmark (perfectvector.com/vtracer-alternative), scored offline with their metrics:
// anchors (one per segment end), fill colours, pixel match = share of pixels within 32/255 per RGB channel of the
// clean original. Our side uses scene's own rasterizer (no Illustrator). Data: tmp/perfectvector/bench/<id>/
// {input.jpg, clean.png} + tmp/perfectvector/dl/figures.json (git-ignored; bench/pv-fetch.sh downloads them; docs/research/perfectvector.md).
// usage: node bench/pv-bench.mjs [ids…] [--colors 16] [--detail normal]
import { readFileSync, readdirSync } from 'node:fs';
import { decodeImage, resize } from '../dist/image.js';
import { analyze } from '../dist/scene/analyze.js';

const root = 'tmp/perfectvector', args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const colors = +opt('--colors', 16), detail = opt('--detail', 'normal');
const fig = JSON.parse(readFileSync(`${root}/dl/figures.json`, 'utf8'));
const ids = args.length ? args : readdirSync(`${root}/bench`);
const match = (a, b) => { let ok = 0; const n = a.w * a.h; for (let i = 0; i < n; i++) { const j = i * 3; if (Math.abs(a.rgb[j] - b.rgb[j]) <= 32 && Math.abs(a.rgb[j + 1] - b.rgb[j + 1]) <= 32 && Math.abs(a.rgb[j + 2] - b.rgb[j + 2]) <= 32) ok++; } return 100 * ok / n; };
const tot = { a: 0, pa: 0, c: 0, pc: 0, m: 0, pm: 0 };
console.log('id                 ours: anchors colours match%   PV: anchors colours match%   ms');
for (const id of ids) {
  const src = decodeImage(readFileSync(`${root}/bench/${id}/input.jpg`)), clean = decodeImage(readFileSync(`${root}/bench/${id}/clean.png`));
  const t = performance.now();
  const s = analyze(src, { image: id, colors, minDe: 6, detail, maxPx: Math.max(src.w, src.h) }, { dir: '/dev/null', path: id });
  const ms = Math.round(performance.now() - t);
  const anchors = s.shapes.reduce((a, sh) => a + sh.loops.reduce((x, l) => x + l.length, 0), 0);
  const drawn = s.seg.regions.filter((r) => r.area > 0 && !s.meta[r.id].drop);
  const cols = new Set(drawn.map((r) => s.meta[r.id].colour)).size;
  const ref = clean.w === s.render.w ? clean : resize(clean, s.render.w, s.render.h);
  const m = match(s.render, ref), pv = fig.samples.find((x) => x.id === id).results.perfectvector;
  Object.assign(tot, { a: tot.a + anchors, pa: tot.pa + pv.anchors, c: tot.c + cols, pc: tot.pc + pv.fillColors, m: tot.m + m, pm: tot.pm + pv.matchPercent });
  console.log(`${id.padEnd(18)} ${String(anchors).padStart(12)} ${String(cols).padStart(7)} ${m.toFixed(2).padStart(7)}   ${String(pv.anchors).padStart(11)} ${String(pv.fillColors).padStart(7)} ${pv.matchPercent.toFixed(2).padStart(7)}  ${ms}`);
}
const n = ids.length;
console.log(`${'total / mean'.padEnd(18)} ${String(tot.a).padStart(12)} ${String(tot.c).padStart(7)} ${(tot.m / n).toFixed(2).padStart(7)}   ${String(tot.pa).padStart(11)} ${String(tot.pc).padStart(7)} ${(tot.pm / n).toFixed(2).padStart(7)}`);

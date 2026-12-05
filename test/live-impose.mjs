#!/usr/bin/env node
// Live checks for export {impose: "saddle"} (needs a running Illustrator; works only in a document it creates): an
// 8-page A5 booklet (3 mm bleed, a background and a big page number per page) → 4 sheet sides of two pages in
// imposition order, sheet trim = two A5 trims, with printer's marks too. SHOW=1 prints the PDF path.
//   npm run build && node test/live-impose.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, assert } from './live-lib.mjs';

const dir = mkdtempSync(join(tmpdir(), 'aia-live-impose-'));
const { call, done } = await connect('aia-live-impose');
await call('documents', { action: 'new', width: 148, height: 210, units: 'mm', artboards: 8, bleed: 3, title: 'aia-impose' });
await call('run_script', { code: `
  for (var i = 0; i < 8; i++) (function (k) { AIA.at(k, function () {
    AIA.rect(-3, -3, 154, 216, { fill: k % 2 ? 'cmyk(10,0,40,0)' : 'cmyk(0,20,0,0)', stroke: 'none' });
    AIA.text(String(k + 1), { x: 74, y: 130, size: 160, align: 'center', color: 'cmyk(0,0,0,100)' });
  }); })(i);
  return true;` });
const pdf = join(dir, 'booklet.pdf');
await call('export', { format: 'pdf', path: pdf, impose: 'saddle', marks: true }, { check: (v) => {
  if (process.env.SHOW) console.log('pdf', pdf, JSON.stringify(v.imposed));
  const f = v.files[0], bx = f.boxes[0], mm = (pt) => Math.round(pt * 25.4 / 72 * 10) / 10;
  assert(f.pages === 4 && v.imposed?.sheets === 2 && v.imposed?.blanks === 0, '4 sheet sides ' + JSON.stringify(v.imposed));
  assert(mm(bx.trim[2]) === 296 && mm(bx.trim[3]) === 210, 'sheet trim = two A5 ' + JSON.stringify(bx));
  assert(mm(bx.bleed[2]) === 302, 'bleed only outside ' + JSON.stringify(bx));
} });
await call('preview', { image: pdf, page: 1, max_px: 300 }, { check: (v) => assert(v.pages === 4, 'four pages') });
await call('documents', { action: 'close', discard: true });
await done();

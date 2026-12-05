#!/usr/bin/env node
// Live checks for preview {plate} (separations; needs a running Illustrator; works only in a document it creates):
// a cyan square half under an overprinting black bar and a spot swatch. The C plate keeps its ink under the black
// (overprint), the K plate has only the bar, the spot is named and shown as process; coverage numbers follow the
// geometry. SHOW=1 saves the images and prints their paths.
//   npm run build && node test/live-plates.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, assert, txt } from './live-lib.mjs';

const dir = mkdtempSync(join(tmpdir(), 'aia-live-plates-'));
const { call, done } = await connect('aia-live-plates');
await call('documents', { action: 'new', width: 200, height: 100, units: 'pt', title: 'aia-plates' });
await call('run_script', { code: `
  AIA.rect(0, 0, 100, 100, { fill: 'cmyk(100,0,0,0)', stroke: 'none' });
  var k = AIA.rect(50, 25, 100, 50, { fill: 'cmyk(0,0,0,100)', stroke: 'none' }); k.fillOverprint = true;
  var sp = AIA.doc().spots.add(); sp.name = 'PANTONE 185 C'; var c = new CMYKColor(); c.magenta = 91; c.yellow = 76; sp.color = c; sp.colorType = ColorModel.SPOT;
  var sc = new SpotColor(); sc.spot = sp; sc.tint = 100;
  var s = AIA.rect(160, 0, 40, 100, { fill: 'none', stroke: 'none' }); s.filled = true; s.fillColor = sc;
  return true;` });

const json = (r) => JSON.parse(r.content.find((c) => c.type === 'text').text);
await call('preview', { plate: 'all', ...(process.env.SHOW ? { save_to: join(dir, 'all.png') } : {}) }, { check: (v, r) => {
  const j = json(r), cv = j.coverage;
  if (process.env.SHOW) console.log('all', join(dir, 'all.png'), txt(r));
  assert(r.content[0].type === 'image', 'an image');
  assert(Math.abs(cv.C.inked_pct - 50) < 3, 'cyan covers half the artboard, also under the overprinting black ' + JSON.stringify(cv));
  assert(Math.abs(cv.K.inked_pct - 25) < 3, 'black bar: a quarter ' + JSON.stringify(cv));
  assert(Math.abs(cv.M.inked_pct - 20) < 3 && cv.M.mean_pct < 20, 'spot as process magenta: a fifth ' + JSON.stringify(cv));
  assert(j.max_ink_pct >= 195, 'overprint: C 100 + K 100 ' + j.max_ink_pct);
  assert(j.spots?.names?.includes('PANTONE 185 C'), 'spot named ' + JSON.stringify(j.spots));
} });
await call('preview', { plate: 'K', max_px: 400 }, { check: (v, r) => {
  const j = json(r);
  assert(j.px[0] >= 390 && j.px[0] <= 410, 'size from max_px ' + j.px);
} });
await call('documents', { action: 'close', discard: true });
await done();

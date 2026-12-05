#!/usr/bin/env node
// Live checks for trapping (needs a running Illustrator; works only in a document it creates): preflight {trap}
// finds untrapped edges, black_knockout and rich_black; path_ops trap (Illustrator's Trap on a copy, quirk C36) puts
// overprinting bands on layer "Traps", leaves the art (live text included) as it was, skips process bridges and
// overprinting black, replaces its own traps on a re-run; trap_stroke stays the manual spread; black sets 100 K text
// and strokes to overprint and puts a keep-away under light items inside rich black; a PDF export of a document with
// traps is marked /Trapped True.
//   npm run build && node test/live-trap.mjs   (SHOW=1 prints the preflight findings)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, assert, txt } from './live-lib.mjs';

const dir = mkdtempSync(join(tmpdir(), 'aia-live-trap-'));

const { call, done } = await connect('aia-live-trap');

await call('documents', { action: 'new', width: 300, height: 200, title: 'aia-trap' });
await call('create_shape', { items: [
  { x: 10, y: 10, w: 90, h: 60, fill: 'cmyk(100,0,0,0)', stroke: 'none', name: 'cyan bg' },
  { shape: 'ellipse', x: 30, y: 20, w: 40, h: 40, fill: 'cmyk(0,0,100,0)', stroke: 'none', name: 'yellow dot' }, // spread
  { x: 110, y: 10, w: 90, h: 60, fill: 'cmyk(0,0,100,0)', stroke: 'none', name: 'yellow bg' },
  { shape: 'ellipse', x: 130, y: 20, w: 40, h: 40, fill: 'cmyk(100,80,0,40)', stroke: 'none', name: 'navy dot' }, // choke
  { x: 210, y: 10, w: 80, h: 60, fill: 'cmyk(100,0,0,0)', stroke: 'none', name: 'bridge bg' },
  { shape: 'ellipse', x: 230, y: 20, w: 40, h: 40, fill: 'cmyk(60,0,100,0)', stroke: 'none', name: 'green dot' }, // shares cyan: none
  { x: 10, y: 90, w: 140, h: 100, fill: 'cmyk(0,30,100,0)', stroke: 'none', name: 'orange bg' },
] });
// stacking: create_shape items go on top in order, so the dots are above their backgrounds; texts above all
await call('create_text', { items: [
  { text: 'small black', x: 20, y: 120, font: 'Arial', size: 9, fill: 'cmyk(0,0,0,100)', name: 'k text' },
  { text: 'rich black', x: 20, y: 140, font: 'Arial', size: 8, fill: 'cmyk(60,40,40,100)', name: 'rich text' },
  { text: 'overprinted', x: 20, y: 160, font: 'Arial', size: 9, fill: 'cmyk(0,0,0,100)', name: 'op text' },
  { text: 'Live', x: 80, y: 175, font: 'Arial Bold', size: 30, fill: 'cmyk(100,0,0,0)', name: 'cyan word' },
] });
await call('run_script', { code: 'var t = AIA.find("op text").textRange.characterAttributes; t.overprintFill = true; return 1;' });

// preflight: untrapped edges + black checks
let before = 0;
await call('preflight', { trap: true }, { check: (v) => {
  const c = v.checks;
  if (process.env.SHOW) console.log(JSON.stringify({ trap: c.trap, black_knockout: c.black_knockout, rich_black: c.rich_black, trap_note: c.trap_note }, null, 1));
  assert(c.trap && c.trap.count >= 3, 'preflight trap finds edges ' + JSON.stringify(c.trap));
  before = c.trap.count;
  const det = c.trap.items.map((i) => i.detail).join(' | ');
  assert(/spread/.test(det) && /choke/.test(det), 'both directions reported ' + det);
  assert(!c.trap.items.some((i) => i.name === 'green dot'), 'process bridge not reported ' + det);
  assert(c.black_knockout && c.black_knockout.items.some((i) => i.name === 'k text'), 'black_knockout: 9 pt 100 K on orange ' + JSON.stringify(c.black_knockout));
  assert(!c.black_knockout.items.some((i) => i.name === 'op text'), 'overprinting black not reported');
  assert(c.rich_black && c.rich_black.items.some((i) => i.name === 'rich text'), 'rich_black: 8 pt rich black ' + JSON.stringify(c.rich_black));
} });
await call('find_items', { name: 'Chandelier trap scratch' }, { check: (v) => assert(!v.total, 'preflight leaves no scratch behind') });
await call('layers', { action: 'list' }, { check: (v) => assert(!JSON.stringify(v).includes('trap scratch') && !JSON.stringify(v).includes('"Traps"'), 'no scratch or Traps layer after preflight ' + JSON.stringify(v).slice(0, 300)) });

await call('export', { format: 'pdf', path: join(dir, 'before.pdf') }, { check: (v) => assert(!v.files[0].trapped, 'no traps: PDF not marked trapped ' + JSON.stringify(v.files[0])) });

// path_ops trap over the artboard
let n = 0;
await call('path_ops', { op: 'trap', refs: 'artboard:0', distance: 0.3 }, { check: (v) => {
  n = v.count;
  assert(n >= before, `traps made (${n}) cover the edges preflight found (${before})`);
} });
await call('run_script', { code: [
  'var L = AIA.doc().layers.getByName("Traps"), r = [], i;',
  'for (i = 0; i < L.pageItems.length; i++) { var p = L.pageItems[i]; p = p.typename === "CompoundPathItem" ? p.pathItems[0] : p; r.push(p.fillOverprint ? 1 : 0); }',
  'var tf = 0; AIA.walk(function (it) { if (it.typename === "TextFrame") tf++; });',
  'return { traps: L.pageItems.length, overprint: r.join(""), texts: tf, top: AIA.doc().layers[0].name, layers: AIA.doc().layers.length };',
].join('\n') }, { check: (v) => {
  const r = v.result;
  assert(r.traps === n && !/0/.test(r.overprint), 'every trap overprints ' + JSON.stringify(r));
  assert(r.texts === 4, 'texts stay live ' + r.texts);
  assert(r.top === 'Traps', 'Traps layer on top ' + r.top);
} });
await call('export', { format: 'pdf', path: join(dir, 'after.pdf') }, { check: (v) => assert(v.files[0].trapped === true && v.files[0].pdfx, 'Traps layer: PDF/X marked /Trapped True ' + JSON.stringify(v.files[0]).slice(0, 200)) });
await call('preflight', { trap: true }, { check: (v) => assert(!v.checks.trap, 'after trapping, preflight finds nothing to trap ' + JSON.stringify(v.checks.trap)) });
// a re-run replaces, doesn't stack
await call('path_ops', { op: 'trap', refs: 'artboard:0', distance: 0.3 }, { check: (v, r) => {
  assert(v.count === n, 're-run makes the same traps ' + v.count);
  assert(/replaced/.test(txt(r)), 'earlier traps replaced ' + txt(r).slice(0, 300));
} });
await call('run_script', { code: 'return AIA.doc().layers.getByName("Traps").pageItems.length;' }, { check: (v) => assert(v.result === n, 'no doubled traps ' + v.result) });
// nothing to trap
await call('path_ops', { op: 'trap', refs: 'name:green dot' }, { check: (v, r) => assert(v.count === 0 && /No traps needed/.test(txt(r)), 'a lone item: no traps') });
// trap_stroke is the manual spread
await call('path_ops', { op: 'trap_stroke', refs: 'name:yellow dot', distance: 0.3 }, { check: (v) => assert(v.count === 1, 'trap_stroke') });
await call('get_items', { refs: 'name:yellow dot' }, { check: (v) => assert(/0\.6/.test(JSON.stringify(v.items[0])), 'trap_stroke stroke 2 × width ' + JSON.stringify(v.items[0])) });

// black: 100 K text overprints, white text inside rich black gets a keep-away; then nothing left for the checks
await call('create_shape', { x: 160, y: 90, w: 130, h: 100, fill: 'cmyk(60,40,40,100)', stroke: 'none', name: 'rich bg' });
await call('create_text', { text: 'WHITE', x: 175, y: 150, font: 'Arial Bold', size: 30, fill: 'cmyk(0,0,0,0)', name: 'white word' });
await call('path_ops', { op: 'black', refs: 'artboard:0', distance: 0.3 }, { check: (v, r) => {
  assert(/1 item\(s\) set to overprint black, 1 keep-away/.test(txt(r)), 'k text overprints, one keep-away ' + txt(r).slice(0, 300));
} });
await call('run_script', { code: [
  'var k = AIA.find("k text").textRange.characterAttributes, w = AIA.find("white word"), ka = AIA.find("keep-away");',
  'var kc = ka.textRange.characterAttributes;',
  'return [k.overprintFill, ka.zOrderPosition === w.zOrderPosition - 1, AIA.colorStr(kc.fillColor), kc.strokeWeight, kc.overprintStroke];',
].join('\n') }, { check: (v) => assert(JSON.stringify(v.result) === '[true,true,"cmyk(0,0,0,100)",0.6,false]', 'keep-away right under the word, 100 K, 2 × width, knocks out ' + JSON.stringify(v.result)) });
await call('preflight', { ignore: ['trap'] }, { check: (v) => assert(!v.checks.black_knockout, 'no black_knockout after black ' + JSON.stringify(v.checks.black_knockout)) });
await call('path_ops', { op: 'black', refs: 'artboard:0' }, { check: (v, r) => assert(/0 item\(s\) set to overprint black, 1 keep-away.*1 earlier replaced/.test(txt(r)), 'a re-run replaces its keep-away ' + txt(r).slice(0, 200)) });
await call('find_items', { name: 'keep-away' }, { check: (v) => assert(v.total === 1, 'one keep-away after the re-run ' + v.total) });

await call('documents', { action: 'close', discard: true });
await done();

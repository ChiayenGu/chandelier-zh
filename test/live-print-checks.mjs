#!/usr/bin/env node
// Live checks for the print checks beyond trapping (needs a running Illustrator; works only in a document it creates):
// preflight ink_limit (total ink, limits.ink; global swatch tints); special_plate (die / varnish / foil swatches and
// layers: spot, 100 %, overprint, die lines as strokes) and modify_items {overprint} as its fix.
//   npm run build && node test/live-print-checks.mjs   (SHOW=1 prints the findings)
import { connect, assert } from './live-lib.mjs';

const { call, done } = await connect('aia-live-print-checks');
const show = (v, k) => { if (process.env.SHOW) console.log(k, JSON.stringify(v.checks[k] ?? null)); };

await call('documents', { action: 'new', width: 300, height: 200, title: 'aia-print-checks' });

// ── ink_limit ──
await call('batch', { steps: [
  { tool: 'swatches', args: { action: 'add', name: 'Heavy', color: 'cmyk(100,100,100,100)' } },
  { tool: 'create_shape', args: { items: [
    { x: 10, y: 10, w: 40, h: 30, fill: 'cmyk(100,100,100,100)', stroke: 'none', name: 'ink 400' },
    { x: 60, y: 10, w: 40, h: 30, fill: 'cmyk(75,68,67,90)', stroke: 'none', name: 'ink 300' },
    { x: 110, y: 10, w: 40, h: 30, fill: 'cmyk(60,40,40,100)', stroke: 'none', name: 'ink 240' },
    { x: 160, y: 10, w: 40, h: 30, fill: 'swatch:Heavy@50', stroke: 'none', name: 'heavy tint 200' },
    { x: 210, y: 10, w: 40, h: 30, fill: 'none', stroke: 'cmyk(100,90,80,70)', stroke_width: 4, name: 'stroke 340' },
  ] } },
] });
await call('preflight', {}, { check: (v) => {
  show(v, 'ink_limit');
  const names = (v.checks.ink_limit?.items ?? []).map((i) => i.name).sort();
  assert(JSON.stringify(names) === '["ink 400","stroke 340"]', 'default 300 %: only above it ' + JSON.stringify(v.checks.ink_limit));
  assert(/= 400 % > 300 %/.test(JSON.stringify(v.checks.ink_limit)), 'detail names the total');
} });
await call('preflight', { limits: { ink: 260 } }, { check: (v) => {
  const names = (v.checks.ink_limit?.items ?? []).map((i) => i.name).sort();
  assert(JSON.stringify(names) === '["ink 300","ink 400","stroke 340"]', 'limits.ink 260 (uncoated) ' + JSON.stringify(names));
} });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => assert(!v.checks.ink_limit, 'ink 0 turns it off') });

// ── special_plate ──
await call('batch', { steps: [
  { tool: 'swatches', args: { action: 'add', kind: 'spot', name: 'CutContour', color: 'cmyk(0,100,0,0)' } },
  { tool: 'swatches', args: { action: 'add', kind: 'spot', name: 'Varnish', color: 'cmyk(0,0,20,0)' } },
  { tool: 'swatches', args: { action: 'add', name: 'Foil Gold', color: 'cmyk(0,20,60,20)' } }, // global process: wrong
  { tool: 'swatches', args: { action: 'add', name: 'White', color: 'cmyk(0,0,0,0)' } }, // a process "White" is fine
  { tool: 'create_shape', args: { items: [
    { x: 10, y: 60, w: 40, h: 30, fill: 'none', stroke: 'swatch:CutContour', stroke_width: 0.25, name: 'die knocks out' },
    { x: 60, y: 60, w: 40, h: 30, fill: 'swatch:CutContour', stroke: 'none', name: 'die filled' },
    { x: 110, y: 60, w: 40, h: 30, fill: 'swatch:Varnish@50', stroke: 'none', name: 'varnish 50' },
    { x: 160, y: 60, w: 40, h: 30, fill: 'swatch:Foil Gold', stroke: 'none', name: 'foil process' },
    { x: 210, y: 60, w: 40, h: 30, fill: 'swatch:White', stroke: 'none', name: 'white process' },
    { x: 10, y: 100, w: 40, h: 30, fill: 'none', stroke: 'cmyk(0,100,0,0)', stroke_width: 0.25, name: 'die in cmyk', layer: 'Dieline' },
  ] } },
  { tool: 'modify_items', args: { refs: ['name:die filled', 'name:varnish 50'], overprint: 'both' } },
] });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
  show(v, 'special_plate');
  const c = v.checks.special_plate, by = Object.fromEntries((c?.items ?? []).map((i) => [i.name, i.detail]));
  assert(/knocks out/.test(by['die knocks out'] ?? ''), 'die line that knocks out ' + JSON.stringify(by));
  assert(/stroke, not a fill/.test(by['die filled'] ?? ''), 'filled die line ' + JSON.stringify(by));
  assert(/tint 50 %/.test(by['varnish 50'] ?? ''), 'varnish at 50 % ' + JSON.stringify(by));
  assert(/not a spot/.test(by['foil process'] ?? ''), 'foil as a process swatch ' + JSON.stringify(by));
  assert(/layer "Dieline"/.test(by['die in cmyk'] ?? ''), 'process die line on a die layer ' + JSON.stringify(by));
  assert(!by['white process'], 'a process "White" is not a plate');
} });
await call('modify_items', { refs: 'name:die knocks out', overprint: 'stroke' });
await call('run_script', { code: 'var p = AIA.find("die knocks out"); return [p.strokeOverprint, p.fillOverprint];' }, { check: (v) => assert(JSON.stringify(v.result) === '[true,false]', 'overprint stroke set ' + JSON.stringify(v.result)) });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => assert(!(v.checks.special_plate?.items ?? []).some((i) => i.name === 'die knocks out'), 'fixed die line passes') });

await call('documents', { action: 'close', discard: true });
await done();

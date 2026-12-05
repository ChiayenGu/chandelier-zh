#!/usr/bin/env node
// Live checks for the print checks beyond trapping (needs a running Illustrator; works only in a document it creates):
// preflight ink_limit (total ink, limits.ink; global swatch tints).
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

await call('documents', { action: 'close', discard: true });
await done();

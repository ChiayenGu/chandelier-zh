#!/usr/bin/env node
// Live checks for the print checks beyond trapping (needs a running Illustrator; works only in a document it creates):
// preflight ink_limit (total ink, limits.ink; global swatch tints); special_plate (die / varnish / foil swatches and
// layers: spot, 100 %, overprint, die lines as strokes) and modify_items {overprint} as its fix; reversed (light
// small text and thin strokes on >= 100 % ink, limits.reversed / reversed_line); unsafe (safe areas and folds of
// the print-product guides; without guides limits.safe from the trim); tint (inks under limits.tints[0] drop out, one
// ink over tints[1] prints solid); multi_ink (small text and thin strokes in 3+ inks, CMY greys).
//   npm run build && node test/live-print-checks.mjs   (SHOW=1 prints the findings)
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { deflateSync, crc32 } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, assert, txt } from './live-lib.mjs';

const dir = mkdtempSync(join(tmpdir(), 'aia-live-print-checks-'));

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

// ── reversed ──
await call('create_shape', { x: 10, y: 140, w: 280, h: 55, fill: 'cmyk(100,80,0,40)', stroke: 'none', name: 'navy ground', layer: 'Reversed' });
await call('create_text', { layer: 'Reversed', items: [
  { text: 'tiny white', x: 15, y: 155, font: 'Arial', size: 6, fill: 'cmyk(0,0,0,0)', name: 'white 6' },
  { text: 'white nine', x: 15, y: 175, font: 'Arial', size: 9, fill: 'cmyk(0,0,0,0)', name: 'white 9' },
  { text: 'on paper', x: 15, y: 198 - 60, font: 'Arial', size: 5, fill: 'cmyk(0,0,0,0)', name: 'white on paper' },
] });
await call('create_shape', { layer: 'Reversed', items: [
  { shape: 'line', x1: 120, y1: 150, x2: 220, y2: 150, stroke: 'cmyk(0,0,0,0)', stroke_width: 0.2, name: 'hairline white' },
  { shape: 'line', x1: 120, y1: 170, x2: 220, y2: 170, stroke: 'cmyk(0,0,0,0)', stroke_width: 0.5, name: 'line white' },
] });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
  show(v, 'reversed');
  const names = (v.checks.reversed?.items ?? []).map((i) => i.name).sort();
  assert(JSON.stringify(names) === '["hairline white","white 6"]', 'reversed at the defaults (7 pt, 0.3 pt) ' + JSON.stringify(v.checks.reversed));
} });
await call('preflight', { limits: { ink: 0, reversed: 10, reversed_line: 0.6 } }, { check: (v) => {
  const names = (v.checks.reversed?.items ?? []).map((i) => i.name).sort();
  assert(JSON.stringify(names) === '["hairline white","line white","white 6","white 9"]', 'flexo limits (10 pt, 0.6 pt) ' + JSON.stringify(names));
} });

// ── tint ──
await call('create_shape', { layer: 'Tints', items: [
  { x: 10, y: 250, w: 30, h: 20, fill: 'cmyk(2,0,0,0)', stroke: 'none', name: 'tint 2' },
  { x: 50, y: 250, w: 30, h: 20, fill: 'cmyk(0,0,0,97)', stroke: 'none', name: 'k 97' },
  { x: 90, y: 250, w: 30, h: 20, fill: 'cmyk(10,0,0,0)', stroke: 'none', name: 'tint 10' },
  { x: 130, y: 250, w: 30, h: 20, fill: 'cmyk(97,80,0,0)', stroke: 'none', name: 'mix 97' },
] });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
  show(v, 'tint');
  const names = (v.checks.tint?.items ?? []).map((i) => i.name).sort();
  assert(JSON.stringify(names) === '["k 97","tint 2"]', 'tints at the defaults (3 %, 95 %) ' + JSON.stringify(v.checks.tint));
} });
await call('preflight', { limits: { ink: 0, tints: [15, 100] } }, { check: (v) => {
  const names = (v.checks.tint?.items ?? []).map((i) => i.name).sort();
  assert(JSON.stringify(names) === '["tint 10","tint 2"]', 'screen printing (15 %, high off) ' + JSON.stringify(names));
} });
await call('delete_items', { refs: 'layer:Tints' });

// ── multi_ink ──
await call('create_text', { layer: 'Inks', items: [
  { text: 'four inks', x: 10, y: 290, font: 'Arial', size: 8, fill: 'cmyk(60,50,40,20)', name: 'text 4 inks' },
  { text: 'two inks', x: 80, y: 290, font: 'Arial', size: 8, fill: 'cmyk(100,60,0,0)', name: 'text 2 inks' },
  { text: 'big four', x: 150, y: 290, font: 'Arial', size: 24, fill: 'cmyk(60,50,40,20)', name: 'big 4 inks' },
] });
await call('create_shape', { layer: 'Inks', items: [
  { x: 10, y: 300, w: 30, h: 20, fill: 'cmyk(40,38,35,0)', stroke: 'none', name: 'cmy grey' },
  { x: 50, y: 300, w: 30, h: 20, fill: 'gray(40)', stroke: 'none', name: 'k grey' },
] });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
  show(v, 'multi_ink');
  const names = (v.checks.multi_ink?.items ?? []).map((i) => i.name).sort();
  assert(JSON.stringify(names) === '["cmy grey","text 4 inks"]', 'multi_ink ' + JSON.stringify(v.checks.multi_ink));
} });
await call('delete_items', { refs: 'layer:Inks' });

// ── spot_duplicate ──
await call('batch', { steps: [
  { tool: 'swatches', args: { action: 'add', kind: 'spot', name: 'PANTONE 185 C', color: 'cmyk(0,91,76,0)' } },
  { tool: 'swatches', args: { action: 'add', kind: 'spot', name: 'PANTONE 185 CV', color: 'cmyk(0,91,76,0)' } },
  { tool: 'create_shape', args: { x: 10, y: 330, w: 20, h: 20, fill: 'swatch:PANTONE 185 C', stroke: 'none', name: 'red spot', layer: 'Spots' } },
] });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
  show(v, 'spot_duplicate');
  const d = JSON.stringify(v.checks.spot_duplicate ?? null);
  assert(v.checks.spot_duplicate?.count === 1 && /PANTONE 185 C \/ PANTONE 185 CV \(not used\)/.test(d), 'two names, one ink ' + d);
} });
await call('delete_items', { refs: 'layer:Spots' });
await call('swatches', { action: 'remove', names: ['PANTONE 185 C', 'PANTONE 185 CV'] });

// ── PDF/X-1a with transparency ──
await call('create_shape', { x: 10, y: 360, w: 20, h: 20, fill: 'cmyk(0,100,0,0)', stroke: 'none', opacity: 50, name: 'half', layer: 'Glass' });
await call('export', { format: 'pdf', preset: '[PDF/X-1a:2001]', path: join(dir, 'x1a.pdf') }, { check: (v, r) => assert(/flattens transparency/.test(txt(r)), 'X-1a + opacity warns ' + txt(r).slice(0, 300)) });
await call('export', { format: 'pdf', path: join(dir, 'x4.pdf') }, { check: (v, r) => assert(!/flattens/.test(txt(r)), 'X-4 does not warn') });
await call('delete_items', { refs: 'layer:Glass' });

// ── image_profile: a CMYK TIFF in "Generic CMYK Profile" placed linked in a FOGRA39 document ──
const generic = '/System/Library/ColorSync/Profiles/Generic CMYK Profile.icc';
if (process.platform === 'darwin' && existsSync(generic)) {
  const w = 32, rows = [];
  for (let y = 0; y < w; y++) { const r = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) r.set([x * 8, y * 8, 128], 1 + x * 3); rows.push(r); }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([Buffer.from(t), d]))); return Buffer.concat([l, Buffer.from(t), d, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(w, 4); ihdr[8] = 8; ihdr[9] = 2;
  writeFileSync(join(dir, 'rgb.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]));
  execFileSync('sips', ['-m', generic, '-s', 'format', 'tiff', join(dir, 'rgb.png'), '--out', join(dir, 'generic.tif')], { stdio: 'ignore' });
  await call('place', { path: join(dir, 'generic.tif'), x: 10, y: 380, name: 'generic cmyk' });
  await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
    show(v, 'image_profile');
    assert(/Generic CMYK Profile.*Coated FOGRA39/.test(JSON.stringify(v.checks.image_profile ?? null)), 'image made for another profile ' + JSON.stringify(v.checks.image_profile ?? null));
    // regression (0.8.4): placed images in CMYK documents skipped low_res / broken_link / rgb_in_cmyk
    assert((v.checks.low_res?.items ?? []).some((i) => i.name === 'generic cmyk'), 'a 72 ppi placed image is low_res ' + JSON.stringify(v.checks.low_res ?? null));
  } });
  await call('delete_items', { refs: 'name:generic cmyk' });
}

// ── export {marks}: printer's marks outside the bleed ──
await call('export', { format: 'pdf', path: join(dir, 'marks.pdf'), bleed: 9, marks: true }, { check: (v) => {
  const bx = v.files[0].boxes[0];
  if (process.env.SHOW) console.log('marks', join(dir, 'marks.pdf'), JSON.stringify(bx));
  assert(bx.media[2] === bx.bleed[2] + 60 && bx.trim[2] === 300, 'media grown by the marks margin ' + JSON.stringify(bx));
} });

// ── unsafe, no guides: limits.safe (default 3 mm) from the trim ──
await call('create_text', { text: 'edge', x: 4, y: 20, font: 'Arial', size: 10, fill: 'cmyk(0,0,0,100)', name: 'edge text' });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
  show(v, 'unsafe');
  const names = (v.checks.unsafe?.items ?? []).map((i) => i.name);
  assert(names.includes('edge text') && !names.includes('white 9'), 'text 4 pt from the trim is unsafe ' + JSON.stringify(v.checks.unsafe));
} });
await call('preflight', { limits: { ink: 0, safe: 0 } }, { check: (v) => assert(!(v.checks.unsafe?.items ?? []).some((i) => i.name === 'edge text'), 'safe 0 turns the fallback off') });
await call('documents', { action: 'close', discard: true });

// ── unsafe with the print-product guides: a tri-fold ──
await call('documents', { action: 'new', width: 297, height: 210, units: 'mm', title: 'aia-print-checks-fold' });
await call('run_script', { recipe: 'print-product', args: [{ product: 'trifold-a4' }] });
await call('create_text', { items: [
  { text: 'inside', x: 12, y: 40, font: 'Arial', size: 12, fill: 'cmyk(0,0,0,100)', name: 'safe text' },
  { text: 'across the fold here', x: 80, y: 80, font: 'Arial', size: 14, fill: 'cmyk(0,0,0,100)', name: 'fold text' },
  { text: 'near trim', x: 1, y: 120, font: 'Arial', size: 12, fill: 'cmyk(0,0,0,100)', name: 'trim text' },
] });
await call('preflight', { limits: { ink: 0 } }, { check: (v) => {
  show(v, 'unsafe');
  const by = Object.fromEntries((v.checks.unsafe?.items ?? []).map((i) => [i.name, i.detail]));
  assert(!by['safe text'], 'text inside a panel is fine ' + JSON.stringify(by));
  assert(/crosses the fold/.test(by['fold text'] ?? ''), 'text across the fold ' + JSON.stringify(by));
  assert(/safe area/.test(by['trim text'] ?? ''), 'text over the safe line ' + JSON.stringify(by));
} });
await call('documents', { action: 'close', discard: true });
await done();

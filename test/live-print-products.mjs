#!/usr/bin/env node
// Live checks for the print-product recipe (needs a running Illustrator; works only in documents it creates, closes
// them unsaved): artboards, guides, CutContour, booklet rounding, folds, calendar, big banner at 1:10, contour cut,
// sticker sheet, preflight clean. Renders kept in the temp folder for a look.
//   npm run build && node test/live-print-products.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, assert } from './live-lib.mjs';

const { call, done } = await connect('aia-live-print-products');
const dir = mkdtempSync(join(tmpdir(), 'aia-print-products-'));
const rp = (args, check, extra = {}) => call('run_script', { recipe: 'print-product', args: [args], ...extra }, check ? { check } : undefined);
const fresh = (w, h, bleed, title) => call('documents', { action: 'new', width: w, height: h, units: 'mm', color: 'cmyk', bleed, title });
const close = () => call('documents', { action: 'close', discard: true });
const names = (v) => v.artboards.map((a) => a.name);

await rp({ product: 'list' }, (v) => assert(v.result.products.length >= 28 && v.result.products.includes('trifold-a4'), 'products listed'));
await call('run_script', { recipe: 'print-product', args: [{ product: 'nope' }] }, { expectError: true });

// business card: front and back, safe and bleed guides, Artwork active
await fresh(85, 55, 3, 'aia-pp-card');
await rp({ product: 'business-card-eu' }, (v) => assert(v.result.artboards === 2 && v.result.safe_mm === 4 && v.result.layers.join() === 'Artwork,Print guides', 'card ' + JSON.stringify(v.result)));
await call('document_info', {}, { check: (v) => assert(names(v).join() === 'Front,Back', 'card artboards ' + JSON.stringify(names(v))) });
await call('layers', { action: 'list' }, { check: (v) => {
  const g = v.layers.find((l) => l.name === 'Print guides');
  assert(g && g.locked && g.printable === false, 'guides locked and non-printing ' + JSON.stringify(v.layers));
} });
await call('create_shape', { items: [{ x: -3, y: -3, w: 91, h: 61, fill: 'cmyk(100,85,35,30)', stroke: 'none', name: 'bg' }] });
await call('preflight', {}, { check: (v) => assert(v.summary.errors === 0, 'card preflight clean ' + JSON.stringify(v.summary)) });
await call('export', { format: 'png', path: join(dir, 'card.png'), artboards: [0] });
await close();

// booklet: 10 pages rounded to 12, spine guides
await fresh(148, 210, 3, 'aia-pp-booklet');
await rp({ product: 'booklet-a5', pages: 10 }, (v) => {
  assert(v.result.pages === 12, '10 pages rounded to 12 ' + JSON.stringify(v.result));
  assert((v.warnings ?? []).some((w) => /multiple of 4/.test(w)), 'rounding warned');
});
await call('find_items', { name: 'Spine' }, { check: (v) => assert(v.total === 12, 'a spine guide per page ' + v.total) });
await close();

// tri-fold: outside and inside, two folds each
await fresh(297, 210, 3, 'aia-pp-trifold');
await rp({ product: 'trifold-a4' }, (v) => assert(v.result.artboards === 2 && v.result.panels_mm.outside.join() === '97,100,100', 'tri-fold ' + JSON.stringify(v.result)));
await call('find_items', { name: 'Fold' }, { check: (v) => assert(v.total === 4, 'four folds ' + v.total) });
await call('export', { format: 'png', path: join(dir, 'trifold.png'), artboards: [0] });
// bug #36 (field test D): a PDF without artboards holds every artboard (both sides), not just the active one
await call('export', { format: 'pdf', path: join(dir, 'trifold.pdf') }, { check: (v) => assert(v.files.length === 1 && v.files[0].artboards.length === 2, 'tri-fold PDF has both sides ' + JSON.stringify(v.files)) });
await close();

// calendar: cover + 12 months, wire-o zone and hanger
await fresh(297, 420, 3, 'aia-pp-calendar');
await rp({ product: 'calendar-wall-a3' }, (v) => assert(v.result.artboards === 13, 'calendar 13 pages ' + JSON.stringify(v.result)));
await call('document_info', {}, { check: (v) => assert(names(v)[0] === 'Cover' && names(v)[12] === 'December', 'calendar names ' + JSON.stringify(names(v))) });
await call('find_items', { name: 'Hanger*' }, { check: (v) => assert(v.total === 13, 'hanger marks ' + v.total) });
await close();

// banner bigger than an artboard: built at 1:10, grommets
await fresh(600, 100, 1, 'aia-pp-banner');
await rp({ product: 'banner', w: 6000, h: 1000 }, (v) => {
  assert(v.result.scale === '1:10', 'banner at 1:10 ' + JSON.stringify(v.result));
  assert((v.warnings ?? []).some((w) => /1:10/.test(w)), 'scale warned');
});
await call('find_items', { name: 'Grommet' }, { check: (v) => assert(v.total === 28, 'grommets at most 500 mm apart: 13 on each long edge, 1 more on each short side ' + v.total) });
await close();

// sticker: contour cut around the art, CutContour spot
await fresh(70, 70, 2, 'aia-pp-sticker');
await call('create_shape', { items: [{ shape: 'ellipse', x: 10, y: 15, w: 50, h: 40, fill: 'cmyk(0,60,100,0)', stroke: 'none', name: 'art' }] });
await rp({ product: 'sticker', shape: 'contour', art: 'name:art', offset: 2 }, (v) => assert(v.result.cut_paths === 1, 'contour cut ' + JSON.stringify(v.result)));
await call('get_items', { refs: 'name:CutContour', fields: ['stroke', 'box'] }, { check: (v) => {
  const it = v.items[0];
  assert(/CutContour/.test(JSON.stringify(it)), 'cut stroked with the CutContour spot ' + JSON.stringify(it));
  assert(Math.abs(it.box[2] - 54) < 0.5, 'cut 2 mm outside the 50 mm art ' + JSON.stringify(it.box));
} });
await call('swatches', { action: 'list' }, { check: (v) => assert(JSON.stringify(v).includes('CutContour'), 'CutContour swatch') });
await close();

// sticker sheet: A4 of 50 x 50 kiss-cuts
await fresh(210, 297, 0, 'aia-pp-sheet');
await rp({ product: 'sticker-sheet' }, (v) => assert(v.result.stickers === 15 && v.result.grid.join() === '3,5', 'sheet 3 x 5 ' + JSON.stringify(v.result)));
await call('export', { format: 'png', path: join(dir, 'sheet.png'), artboards: [0] });
await close();

// regression (field test 2026-12-03): a PDF with bleed (MediaBox not at 0,0) previews aligned, background to every edge
await fresh(85, 55, 3, 'aia-pp-pdfbox');
await call('create_shape', { items: [{ x: -3, y: -3, w: 91, h: 61, fill: 'cmyk(0,10,30,0)', stroke: 'none', name: 'bg' }] });
const pdf = join(dir, 'bleed.pdf');
await call('documents', { action: 'save', path: join(dir, 'bleed.ai'), export: [{ format: 'pdf', preset: '[PDF/X-4:2008]', path: pdf }] });
await close();
// bug #38: a document this session opened and then changed is the session's: run_script works on it (still refused
// for a document the user opened: unit/long-session)
await call('documents', { action: 'open', path: join(dir, 'bleed.ai') });
await call('create_shape', { items: [{ x: 10, y: 10, w: 5, h: 5, fill: 'gray(50)', stroke: 'none' }] });
await call('run_script', { code: 'return AIA.doc().saved;' }, { check: (v) => assert(v.result === false, 'run_script on an opened, changed document ' + JSON.stringify(v)) });
await close();
await call('preview', { image: pdf }, { check: (v) => {
  // filled edge to edge: the background is the fill (no white margin) and nothing else stands out
  assert(v.page_size[0] === 91 && v.background !== '#ffffff' && !v.content_box, 'bleed PDF preview fills the page ' + JSON.stringify({ bg: v.background, cb: v.content_box }));
} });

// door hanger: outline + hole on CutContour, front and back
await fresh(100, 210, 3, 'aia-pp-hanger');
await rp({ product: 'door-hanger' }, (v) => assert(v.result.artboards === 2 && v.result.cut_paths === 4, 'hanger: 2 sides, outline + hole each ' + JSON.stringify(v.result)));
await call('find_items', { name: 'CutContour hole' }, { check: (v) => assert(v.total === 2 && Math.abs(v.items[0].box[2] - 34) < 0.1 && Math.abs(v.items[0].box[1] - 23) < 0.1, 'hole 34 mm, centre 40 from the top ' + JSON.stringify(v.items?.[0])) });
await call('export', { format: 'png', path: join(dir, 'hanger.png'), artboards: [0] });
await close();

// table tent: one artboard, a fold across the middle
await fresh(105, 296, 3, 'aia-pp-tent');
await rp({ product: 'table-tent-a6' }, (v) => assert(v.result.artboards === 1 && v.result.panels === 2 && /upside down/.test(v.result.note), 'tent ' + JSON.stringify(v.result)));
await call('find_items', { name: 'Fold' }, { check: (v) => assert(v.total === 1 && Math.abs(v.items[0].box[1] - 148) < 0.1, 'fold at 148 mm ' + JSON.stringify(v.items?.[0])) });
await close();

// perfect-bound cover: 2 x page + spine from pages and paper, odd pages rounded, explicit spine wins
await fresh(148, 210, 3, 'aia-pp-cover');
await rp({ product: 'cover-perfect-a5', pages: 119 }, (v) => {
  assert(v.result.spine_mm === 6 && v.result.pages === 120 && v.result.cover_mm[0] === 302, 'cover 148 + 6 + 148 ' + JSON.stringify(v.result));
  assert((v.warnings ?? []).some((w) => /rounded up to 120/.test(w)) && (v.warnings ?? []).some((w) => /ask the printer/.test(w)), 'cover warnings ' + JSON.stringify(v.warnings));
});
await call('document_info', {}, { check: (v) => assert(Math.abs(v.artboards[0].rect[2] - 302) < 0.01, 'artboard 302 mm wide ' + JSON.stringify(v.artboards[0])) });
await call('find_items', { name: 'Spine*' }, { check: (v) => assert(v.total === 2, 'two spine folds ' + v.total) });
await call('export', { format: 'png', path: join(dir, 'cover.png'), artboards: [0] });
await rp({ product: 'cover-perfect-a5', pages: 40, spine: 3.2 }, (v) => assert(v.result.spine_mm === 3.2 && (v.warnings ?? []).some((w) => /too thin for text/.test(w)), 'given spine, thin warning ' + JSON.stringify(v)));
await close();

// field test D detours: a variable font shows in preflight (before the export warns), a missing font names installed ones
await fresh(100, 50, 3, 'aia-pp-fonts');
const vf = await call('run_script', { code: `var L = Math.min(app.textFonts.length, 3000);
  for (var i = 0; i < L; i++) { var f = app.textFonts[i]; try { var av = f.axisVector; if (av && av.length) { AIA.text('Variable', {x: 10, y: 20, font: f.name, size: 14}); return f.name; } } catch (e) {} }
  return null;` });
if (JSON.parse(vf.content[0].text).result) {
  await call('preflight', {}, { check: (v) => assert(v.checks.variable_font && v.summary.warnings >= 1, 'variable font warned ' + JSON.stringify(v.summary)) });
} else console.log('skip: no variable font installed');
await call('run_script', { code: `AIA.font('Zzqx Imaginary Sans Bold'); return 1;` }, { expectError: true, check: (v) => assert(/Installed families to choose from: \S/.test(v.error), 'missing font names installed families ' + v.error) });
await close();

console.log('renders:', dir);
process.exit((await done()) ? 1 : 0);

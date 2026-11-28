// Regression tests for the scene findings fixed 2026-11-27 (docs/research/scene-plan.md § 9): F28, F31, F37, F42,
// F44/F50, F45, F47, F48.
import { describe, it, expect } from 'vitest';
import { analyze } from '../../src/scene/analyze.js';
import { applyEdits } from '../../src/scene/edits.js';
import { measure, refine } from '../../src/scene/refine.js';
import { buildSteps } from '../../src/scene/build.js';
import { paint, rect, ellipse, type RGB } from './scene-fixtures.js';

const P = { image: 'x', colors: 16, minDe: 6, detail: 'normal' as const, maxPx: 1000 };
const BG: RGB = [240, 230, 210], DARK: RGB = [30, 30, 30], BLUE: RGB = [40, 90, 170], GREY: RGB = [90, 90, 90], WHITE: RGB = [252, 252, 252];

describe('scene text boxes (F44, F47, F50)', () => {
  it('the ink is the text, not the paper around it, and cap is the letters\' height', () => {
    // a white label (wholly inside the box, larger than the letters) with grey letters of two heights on it
    const im = paint(300, 200, [rect(10, 10, 200, 80, WHITE), rect(20, 30, 10, 30, GREY), rect(40, 30, 10, 30, GREY), rect(60, 30, 10, 30, GREY), rect(80, 42, 10, 18, GREY)], { bg: BG, noise: 1 });
    const s = analyze(im, P, { dir: '/tmp', path: 'x' });
    applyEdits(s, ['text 5 5 210 90']);
    const tb = buildSteps(s, { rect: [0, 0, 300, 200] }).textBoxes[0];
    expect(tb.colour).toMatch(/^#5[89a]5[89a]5[89a]$/);
    expect(tb.cap).toBeGreaterThan(28);
    expect(tb.cap).toBeLessThan(32);
  });
});

describe('scene drop in a box (F48)', () => {
  it('nothing wholly inside: an error naming the regions it cuts; with fill rF their part is repainted', () => {
    const im = paint(300, 200, [rect(0, 100, 300, 100, DARK), rect(140, 90, 20, 20, DARK)], { bg: BG, noise: 1 });
    const s = analyze(im, P, { dir: '/tmp', path: 'x' });
    const dark = s.seg.regions.find((r) => r.area > 0 && r.L < 20)!.id, bg = s.seg.regions.find((r) => r.area > 0 && r.L > 80)!.id;
    expect(() => applyEdits(s, ['drop in 135 85 30 15'])).toThrow(new RegExp(`cuts .*r${dark}.*fill rF`));
    const before = s.seg.regions[dark].area;
    applyEdits(s, [`drop in 135 85 30 15 fill r${bg}`]);
    expect(s.seg.regions[dark].area).toBeLessThanOrEqual(before - 190);
    expect(s.seg.map[95 * s.work.w + 150]).toBe(bg);
  });
});

describe('scene refine (F31, F42, F45)', () => {
  const two = () => paint(300, 200, [rect(10, 10, 120, 180, [217, 130, 43]), ellipse(220, 100, 50, 50, BLUE)], { bg: BG, noise: 1 });
  it('a single region far off its ink is reported, not moved', () => {
    const s = analyze(two(), P, { dir: '/tmp', path: 'x' });
    const id = s.seg.regions.findIndex((r) => r.area > 0 && r.b < -20), c = s.meta[id].colour, was = { ...s.colours[c] };
    s.colours[c] = { ...was, L: was.L + 25 };
    applyEdits(s, ['tolerance 1']);
    const rep = refine(s, measure(s, s.render));
    expect(rep.fixed.some((f) => f.what === `c${c}`)).toBe(false);
    expect(rep.left.some((x) => /too far for a conversion shift/.test(x.why))).toBe(true);
  });
  it('one ink: no darkest / lightest pair (they would be one region)', () => {
    const s = analyze(paint(200, 200, [rect(0, 0, 200, 200, [217, 130, 43])], { noise: 1 }), P, { dir: '/tmp', path: 'x' });
    const rep = refine(s, measure(s, s.render));
    expect(rep.checks.darkest).toBeUndefined();
    expect(rep.checks.max_segments).toBeDefined();
  });
  it('when all fixes together are worse, the helping kind is kept instead of reverting everything', () => {
    const s = analyze(two(), P, { dir: '/tmp', path: 'x' });
    const id = s.seg.regions.findIndex((r) => r.area > 0 && r.b < -20), c = s.meta[id].colour, was = { ...s.colours[c] };
    s.colours[c] = { ...was, L: was.L + 10 };
    applyEdits(s, ['tolerance 1']);
    const m = measure(s, s.render);
    // an edge that "misses" by a lot, whose tightening can't help: forces a mixed fix set
    m.edges.push({ e: m.edges[0].e, left: m.edges[0].left, right: m.edges[0].right, dev: 50 });
    const rep = refine(s, m);
    expect(rep.reverted).not.toBe(true);
    expect(Math.abs(s.colours[c].L - was.L)).toBeLessThan(3);
  });
});

describe('scene analyze options (F28, F37)', () => {
  it('photo: false keeps ramp hints on a noisy image; max_px upscales a small crop only when given', () => {
    const im = paint(120, 80, [rect(10, 10, 50, 50, BLUE)], { bg: BG, noise: 6 });
    expect(analyze(im, { ...P, photo: false }, { dir: '/tmp', path: 'x' }).photo).toBe(false);
    expect(analyze(im, { ...P, photo: true }, { dir: '/tmp', path: 'x' }).photo).toBe(true);
    // the crop's own px (inner); the working image adds a margin (F25)
    expect(analyze(im, { ...P, crop: [0, 0, 60, 40] }, { dir: '/tmp', path: 'x' }).inner![2]).toBe(60);
    expect(analyze(im, { ...P, crop: [0, 0, 60, 40], maxPx: 240, upscale: true }, { dir: '/tmp', path: 'x' }).inner![2]).toBe(240);
    expect(analyze(im, { ...P, crop: [0, 0, 60, 40], margin: 0 }, { dir: '/tmp', path: 'x' }).work.w).toBe(60);
  });
});

describe('an ink pulled off its colour by the crop margin (05 v4, 2026-11-28)', () => {
  it('colors 2: the logo blue stays the blue when the margin takes in a grey pasteboard', () => {
    // white panel with a blue mark, a wide grey pasteboard round it; the crop is the mark, its margin reaches the grey
    const im = paint(400, 300, [rect(100, 80, 200, 140, WHITE), ellipse(200, 150, 40, 40, [0, 109, 182])], { bg: [150, 150, 150], noise: 1 });
    const s = analyze(im, { ...P, colors: 2, photo: false, crop: [140, 95, 120, 110] }, { dir: '/tmp', path: 'x' });
    const [ix, iy, iw, ih] = s.inner!, id = s.seg.map[Math.round(iy + ih / 2) * s.work.w + Math.round(ix + iw / 2)], c = s.colours[s.meta[id].colour];
    // #006db6 is L 45, a 3, b −46
    expect(Math.hypot(c.L - 45, c.a - 3, c.b + 46)).toBeLessThan(6);
  });
});

// pv-bench P0 (2026-11-28): scene build parses batch's reply as JSON; on a large scene (bakery 270 regions) the
// reply passed the 20 000-character budget, was clipped, and the build failed after its items were made.
describe('batch reply for an inner caller', () => {
  it('is not clipped when ctx.unclipped (scene build), is clipped otherwise', async () => {
    const { TOOLS } = await import('../../src/tools/index.js');
    const { defaultSettings } = await import('../../src/settings.js');
    const tools = new Map(TOOLS.map((t) => [t.name, t]));
    const big = { results: [{ ok: true, data: { items: Array.from({ length: 2000 }, (_, i) => ({ uuid: String(100000 + i), name: 'Scene r' + i })) } }], completed: 1, total: 1 };
    const rt = { cmd: async () => ({ ok: true, data: JSON.parse(JSON.stringify(big)) }) };
    const ctx = { T: { call: async () => ({}) }, rt, tmp: '/tmp', created: new Set<string>(), settings: { ...defaultSettings(), reply: 'full' as const }, tools } as never;
    const args = { steps: [{ tool: 'create_shape', args: { items: [{ type: 'rect', rect: [0, 0, 10, 10] }] } }] };
    const plain = await tools.get('batch')!.run!(args, ctx);
    expect((plain.content[0] as { text: string }).text).toContain('[truncated');
    const inner = await tools.get('batch')!.run!(args, { ...(ctx as object), unclipped: true } as never);
    const d = JSON.parse((inner.content[0] as { text: string }).text);
    expect(d.results[0].data.items).toHaveLength(2000);
  });
});

// P1 (2026-11-28, docs/research/perfectvector.md § 6): JPEG artefacts on borders and the inks only they use
describe('P1: border artefacts and minor inks', () => {
  it('a small patch between two shapes joins its neighbour when near in colour; a contrasting detail stays', async () => {
    const { mergeRegions } = await import('../../src/scene/regions.js');
    const reg = (id: number, area: number, L: number, a: number, b: number, nbrs: [number, number][]) => ({ id, area, L, a, b, nbrs: new Map(nbrs) }) as never;
    // 0, 1: two large shapes; 2: a patch ΔE ~7 from 0 on their border; 3: a detail ΔE ~50 from both
    const R = [reg(0, 100000, 20, 10, -40, [[1, 400], [2, 20], [3, 20]]), reg(1, 100000, 95, 0, 5, [[0, 400], [2, 20], [3, 20]]),
      reg(2, 60, 25, 12, -36, [[0, 20], [1, 20]]), reg(3, 60, 55, 60, 40, [[0, 20], [1, 20]])];
    const root = mergeRegions(R, 12, 3);
    expect(root[2]).toBe(0);
    expect(root[3]).toBe(3);
  });
  it('an ink used only by small specks near a major ink is folded into it', () => {
    // a navy panel on white with small specks of a violet navy (ΔE 13 from the panel, off the navy–white line) on its top edge: they touch
    // both, so neither the one-neighbour merge nor the ΔE 10 border rule takes them
    const specks = Array.from({ length: 40 }, (_, i) => rect(66 + (i % 20) * 23, i < 20 ? 55 : 415, 10, 10, [30, 30, 110] as RGB));
    const img = paint(600, 480, [rect(60, 60, 480, 360, [10, 30, 90]), ...specks], { ss: 2 });
    const inks = (s: ReturnType<typeof analyze>) => new Set(s.seg.regions.filter((r) => r.area).map((r) => s.meta[r.id].colour)).size;
    const p = { image: 't', colors: 16, minDe: 6, detail: 'normal' as const, maxPx: 600 };
    const on = analyze(img, p, { dir: '/dev/null', path: 't' }), off = analyze(img, { ...p, minorInks: false }, { dir: '/dev/null', path: 't' });
    expect(inks(off)).toBeGreaterThan(2);
    expect(inks(on)).toBe(2);
    expect(on.seg.regions.filter((r) => r.area).length).toBeLessThan(off.seg.regions.filter((r) => r.area).length);
  }, 30_000); // two analyses: ~3 s alone, more under the parallel suite
});

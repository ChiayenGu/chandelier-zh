// P3 (2026-11-29, docs/research/perfectvector.md § 6): same-ink pieces linked through what lies on them are one shape
// at their group's place in the stack.
import { describe, it, expect } from 'vitest';
import { analyze, refinePrim } from '../../src/scene/analyze.js';
import { sceneSvg } from '../../src/scene/svg.js';
import { paint, rect, ring, ellipse, type RGB } from './scene-fixtures.js';

const P = { image: 't', colors: 8, minDe: 6, detail: 'normal' as const, maxPx: 300 };
const DARK: RGB = [40, 20, 10], ORANGE: RGB = [250, 110, 10], TEAL: RGB = [30, 170, 160];
// a cartoon: an orange disc in a dark outline ring, a teal band across the ring (cutting the outline in two pieces)
const cartoon = () => paint(300, 300, [ellipse(150, 150, 110, 110, DARK), ellipse(150, 150, 96, 96, ORANGE), rect(20, 140, 260, 22, TEAL)], { ss: 4 });
const anchors = (svg: string) => (svg.match(/[CL]/g) ?? []).length;

describe('P3 ink groups', () => {
  it('an outline cut in two by a band on it is one shape, and the picture keeps its estimate', () => {
    const on = analyze(cartoon(), P, { dir: '/dev/null', path: 't' }), off = analyze(cartoon(), { ...P, inkGroups: false }, { dir: '/dev/null', path: 't' });
    const darkShapes = (s: typeof on) => s.shapes.filter((sh) => s.meta[sh.region].colour === s.meta[s.shapes.map((x) => x.region).find((r) => { const c = s.colours[s.meta[r].colour]; return c.L < 20; })!].colour).length;
    expect(darkShapes(off)).toBe(2);
    expect(darkShapes(on)).toBe(1);
    expect(anchors(sceneSvg(on))).toBeLessThan(anchors(sceneSvg(off)));
    expect(on.estRmse).toBeLessThanOrEqual(off.estRmse + 0.002);
  });
  it('the background and a paper-coloured dot on a disc stay apart (both live shapes)', () => {
    const img = paint(300, 200, [ellipse(150, 100, 60, 60, DARK), ellipse(150, 100, 20, 20, [255, 255, 255])], { ss: 4 });
    const s = analyze(img, P, { dir: '/dev/null', path: 't' });
    expect(s.prims.filter(Boolean).map((p) => p!.kind).sort()).toEqual(['circle', 'circle', 'rect']);
  });
  it('a ring under a disc on top: the ring shape is one simple outline under it', () => {
    const img = paint(300, 300, [ring(150, 150, 60, 100, TEAL), ellipse(150, 150, 80, 80, ORANGE)], { ss: 4 });
    const s = analyze(img, P, { dir: '/dev/null', path: 't' });
    expect(s.shapes.length).toBe(3);
  });
});

describe('P3 primitives on the visible outline', () => {
  it('a circle with a bump (a handle drawn on it) is refitted round the circle, not the bump', () => {
    const pts: number[][] = [];
    for (let i = 0; i < 400; i++) { const a = (i / 400) * 2 * Math.PI; const r = 320 + (a > 1.4 && a < 1.75 ? 16 : 0); pts.push([500 + r * Math.cos(a), 500 + r * Math.sin(a)]); }
    const pr = refinePrim({ kind: 'circle', cx: 500, cy: 504, a: 322, b: 322, angle: 0, err: 1 }, pts);
    expect(pr.cy).toBeCloseTo(500, 0);
    expect(pr.a).toBeCloseTo(320, 0);
  });
});

// P4′ (2026-11-29): the ink count follows the image when colors is not given; one colour split in two folds back
describe('P4′ inks', () => {
  it('flat areas no ink matches → quantized again with more inks (only when colors was not given)', async () => {
    const { misfit, prepare } = await import('../../src/scene/analyze.js');
    // 20 flat patches of distinct colours: more than a cap of 8 can hold
    const cs: RGB[] = Array.from({ length: 20 }, (_, i) => [(i * 53) % 256, (i * 97 + 40) % 256, (i * 151 + 80) % 256] as RGB);
    const img = paint(500, 400, cs.map((c, i) => rect((i % 5) * 100, Math.floor(i / 5) * 100, 100, 100, c)), { ss: 1 });
    const base = { image: 't', colors: 8, minDe: 6, detail: 'normal' as const, maxPx: 500 };
    const a = prepare(img, base), b = prepare(img, { ...base, moreColors: true });
    expect(misfit(a.lab, a.quant, 12)).toBeGreaterThan(0.01);
    expect(b.quant.k).toBeGreaterThan(a.quant.k);
  });
  it('two inks whose regions look the same inside fold into one; a real second colour stays', async () => {
    const { sameInks } = await import('../../src/scene/analyze.js');
    // two orange patches apart (two regions, one ink) and a teal one
    const s = analyze(paint(400, 200, [rect(20, 20, 100, 160, ORANGE), rect(150, 20, 100, 160, ORANGE), rect(280, 20, 100, 160, TEAL)], { ss: 2 }), P, { dir: '/dev/null', path: 't' });
    const oranges = s.seg.regions.filter((g) => g.area && s.colours[s.meta[g.id].colour].b > 40).map((g) => g.id);
    expect(oranges).toHaveLength(2);
    // as a high ink count does: the second patch on its own ink, its centre a little off (ΔE 6)
    const c = s.colours[s.meta[oranges[1]].colour];
    s.colours.push({ L: c.L + 6, a: c.a, b: c.b });
    s.meta[oranges[1]].colour = s.colours.length - 1;
    const teal = s.seg.regions.find((g) => g.area && s.colours[s.meta[g.id].colour].a < -10)!.id, tealInk = s.meta[teal].colour;
    expect(sameInks(s, 20)).toBe(1);
    expect(s.meta[oranges[0]].colour).toBe(s.meta[oranges[1]].colour);
    expect(s.meta[teal].colour).toBe(tealInk);
  });
});

describe('P5 pieces and primitives', () => {
  it('a group whose pieces lie apart is one path per piece, each named after a member inside it', () => {
    // two dark discs on one orange panel: one ink, linked through the panel under them, drawn apart
    const img = paint(300, 200, [rect(20, 20, 260, 160, ORANGE), ellipse(90, 100, 40, 40, DARK), ellipse(210, 100, 40, 40, DARK)], { ss: 4 });
    const on = analyze(img, P, { dir: '/dev/null', path: 't' });
    const dark = on.shapes.filter((sh) => on.colours[on.meta[sh.region].colour].L < 20);
    expect(dark.length).toBe(2);
    expect(new Set(dark.map((sh) => sh.region)).size).toBe(2);
    expect(dark.every((sh) => sh.loops.length === 1)).toBe(true);
  });
  it('a rectangle found on cracks takes the sides of the given points', async () => {
    const { refineRect } = await import('../../src/scene/analyze.js');
    const pts: number[][] = [];
    for (let i = 0; i <= 100; i++) { const t = i / 100; pts.push([10.4 + 80 * t, 20.3], [10.4 + 80 * t, 60.7], [10.4, 20.3 + 40.4 * t], [90.4, 20.3 + 40.4 * t]); }
    const r = refineRect({ kind: 'rect', cx: 50, cy: 40, a: 40, b: 20, angle: 0, err: 0.4 }, pts);
    expect(r.cx).toBeCloseTo(50.4, 1); expect(r.cy).toBeCloseTo(40.5, 1);
    expect(r.a).toBeCloseTo(40, 1); expect(r.b).toBeCloseTo(20.2, 1);
  });
});

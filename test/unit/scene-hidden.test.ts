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

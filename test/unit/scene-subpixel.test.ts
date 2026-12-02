// P2 (2026-11-28, docs/research/perfectvector.md § 6): sub-pixel edges, the fit polish, tips as corners, primitives
// refined onto the sub-pixel outline.
import { describe, it, expect } from 'vitest';
import { analyze, colourRgb, refinePrim } from '../../src/scene/analyze.js';
import { subpixelEdges } from '../../src/scene/subpixel.js';
import { corners } from '../../src/scene/fitedges.js';
import { fitCurve, bez } from '../../src/fitcurve.js';
import { paint, ellipse, type RGB } from './scene-fixtures.js';

const P = { image: 't', colors: 8, minDe: 6, detail: 'normal' as const, maxPx: 400 };
const meanR = (pts: number[][], cx: number, cy: number) => pts.reduce((a, q) => a + Math.hypot(q[0] - cx, q[1] - cy), 0) / pts.length;

describe('P2 sub-pixel edges', () => {
  it('a JPEG disc: the sub-pixel edge sits on the true radius', () => {
    const cx = 200.3, cy = 199.6, R = 150.4;
    const img = paint(400, 400, [ellipse(cx, cy, R, R, [252, 250, 237] as RGB)], { ss: 8, bg: [3, 30, 68], jpeg: 45 });
    const s = analyze(img, P, { dir: '/dev/null', path: 't' });
    const k = s.pm.edges.findIndex((e) => e.left >= 0 && e.right >= 0 && Math.abs(meanR(e.pts, cx, cy) - R) < 5);
    const sub = subpixelEdges(s.pm, s.work, (r) => colourRgb(s, r))[k];
    // (the crack edge was 0.15+ px off here until 0.8 step 10 folded the navy's noise clusters into one ink: its
    // bias depended on which cluster the anti-aliased ring fell into)
    expect(Math.abs(meanR(sub.pts, cx, cy) - R)).toBeLessThan(0.08);
  });
  it('a gradient region keeps its crack points', () => {
    const img = paint(200, 200, [ellipse(100, 100, 60, 60, [20, 40, 90] as RGB)], { ss: 4 });
    const s = analyze(img, { ...P, maxPx: 200 }, { dir: '/dev/null', path: 't' });
    const sub = subpixelEdges(s.pm, s.work, () => null);
    expect(sub.every((e, i) => e.pts === s.pm.edges[i].pts)).toBe(true);
  });
});

describe('P2 fit polish', () => {
  it('a fit accepted at once is still pulled onto its points (no more segments)', () => {
    const f = (x: number) => 30 * Math.sin(x / 47);
    const pts = Array.from({ length: 361 }, (_, i) => [i, f(i)]);
    const segs = fitCurve(pts, { tolerance: 1.5 });
    let err = 0, n = 0;
    for (const sg of segs) for (let t = 0.05; t < 1; t += 0.1) { const p = bez(sg, t); err += Math.abs(p[1] - f(p[0])); n++; }
    expect(segs.length).toBeLessThanOrEqual(5);
    expect(err / n).toBeLessThan(0.15);
  });
});

describe('P2 tips', () => {
  it('a leaf point between curved arms is a corner; a small dot is not', () => {
    // a lens (two arcs) 120 px long: tips at both ends
    const lens: number[][] = [];
    for (let i = 0; i <= 60; i++) { const t = i / 60, x = 120 * t; lens.push([x, -25 * Math.sin(Math.PI * t)]); }
    for (let i = 59; i > 0; i--) { const t = i / 60, x = 120 * t; lens.push([x, 25 * Math.sin(Math.PI * t)]); }
    const c = corners(lens, true);
    expect(c.length).toBe(2);
    const dot = Array.from({ length: 24 }, (_, i) => [3 * Math.cos((i / 24) * 2 * Math.PI), 3 * Math.sin((i / 24) * 2 * Math.PI)]);
    expect(corners(dot, true)).toEqual([]);
  });
});

describe('P2 primitives onto the sub-pixel outline', () => {
  it('a circle found on cracks takes the radius of the given points', () => {
    const pts = Array.from({ length: 200 }, (_, i) => [100 + 50.4 * Math.cos(i / 32), 80 + 50.4 * Math.sin(i / 32)]);
    const pr = refinePrim({ kind: 'circle', cx: 100.4, cy: 79.8, a: 49.8, b: 49.8, angle: 0, err: 0.3 }, pts);
    expect(pr.a).toBeCloseTo(50.4, 2);
    expect(pr.cx).toBeCloseTo(100, 2);
    const el = Array.from({ length: 200 }, (_, i) => [100 + 60.5 * Math.cos(i / 32), 80 + 30.5 * Math.sin(i / 32)]);
    const pe = refinePrim({ kind: 'ellipse', cx: 100.3, cy: 80.2, a: 60, b: 30, angle: 0, err: 0.3 }, el);
    expect(pe.a).toBeCloseTo(60.5, 1);
    expect(pe.b).toBeCloseTo(30.5, 1);
  });
});

describe('P5 tangent tuning', () => {
  it('turning the split joints’ directions brings the curve closer with the same segments', () => {
    // a wave with noise (as sub-pixel points of a JPEG edge carry), long enough to need several segments
    const f = (x: number) => 40 * Math.sin(x / 60) + 12 * Math.sin(x / 23);
    const pts = Array.from({ length: 601 }, (_, i) => [i, f(i) + 0.3 * Math.sin(i * 1.7)]);
    const err = (segs: ReturnType<typeof fitCurve>) => { let e = 0, n = 0; for (const sg of segs) for (let t = 0.05; t < 1; t += 0.05) { const p = bez(sg, t); e += Math.abs(p[1] - f(p[0])); n++; } return e / n; };
    const on = fitCurve(pts, { tolerance: 1.5 }), off = fitCurve(pts, { tolerance: 1.5, tune: false });
    expect(on.length).toBe(off.length);
    expect(err(on)).toBeLessThan(err(off));
  });
});

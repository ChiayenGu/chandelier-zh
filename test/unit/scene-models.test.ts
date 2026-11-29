import { describe, it, expect } from 'vitest';
import { fitLeaf, fitRounded, fitModels, pickModel, candidates, missStats, knobSegs, fitKnob, bandSegs, splitParts, strokeSegs, partOptions } from '../../src/scene/models.js';
import { joinParts } from '../../src/scene/piece.js';
import { sceneSvg } from '../../src/scene/svg.js';
import { buildSteps } from '../../src/scene/build.js';
import { analyze } from '../../src/scene/analyze.js';
import { applyEdits } from '../../src/scene/edits.js';
import { kindOf } from '../../src/scene/summary.js';
import { bez, type Seg, type P } from '../../src/fitcurve.js';
import { paint, type RGB } from './scene-fixtures.js';

const sample = (segs: Seg[], n = 60): P[] => segs.flatMap((c) => Array.from({ length: n }, (_, i) => bez(c, i / n)));
const BG: RGB = [10, 30, 70], INK: RGB = [250, 200, 30];
const P0 = { image: 'x', colors: 4, minDe: 6, detail: 'normal' as const, maxPx: 1000 };
/** a filled closed outline (even-odd point-in-polygon of its samples) */
const outline = (segs: Seg[], c: RGB) => {
  const q = sample(segs, segs.length > 20 ? 2 : 80); // a polygon of many straight pieces: their ends are enough
  return { inside: (x: number, y: number) => { let k = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < q[j][0] + ((y - q[j][1]) / (q[i][1] - q[j][1])) * (q[i][0] - q[j][0])) k = !k; return k; }, c };
};
/** an asymmetric leaf (one side flatter, tips off the axes): traced with more than two anchors */
const LEAF: Seg[] = [[[30, 160], [60, 40], [170, 20], [215, 45]], [[215, 45], [180, 110], [110, 175], [30, 160]]];

describe('shape models', () => {
  it('a leaf of two cubics between pointed tips is recovered within 0.12 px', () => {
    const leaf: Seg[] = [[[10, 50], [30, 10], [70, 15], [90, 40]], [[90, 40], [70, 70], [35, 80], [10, 50]]];
    const got = fitLeaf(sample(leaf));
    expect(got).toHaveLength(2);
    expect(missStats(got, sample(leaf, 200)).mean).toBeLessThan(0.12);
  });
  it('a capsule is recovered as a capsule; candidates follow the piece (box-filling vs pointed)', () => {
    const cap = fitRounded(sample(fitRounded(sample([[[0, 0], [1, 0], [2, 0], [3, 0]]]), 'capsule')), 'capsule'); // smoke: no throw on a degenerate line
    expect(cap.length).toBeGreaterThan(0);
    const pts: P[] = [];
    for (let i = 0; i < 100; i++) pts.push([20 + i, 10]);
    for (let i = 0; i < 50; i++) { const t = -Math.PI / 2 + (Math.PI * i) / 50; pts.push([120 + 15 * Math.cos(t), 25 + 15 * Math.sin(t)]); }
    for (let i = 0; i < 100; i++) pts.push([120 - i, 40]);
    for (let i = 0; i < 50; i++) { const t = Math.PI / 2 + (Math.PI * i) / 50; pts.push([20 + 15 * Math.cos(t), 25 + 15 * Math.sin(t)]); }
    const models = fitModels(pts, 0, candidates(pts));
    const c = models.find((m) => m.kind === 'capsule')!;
    expect(c.miss).toBeLessThan(0.1);
    expect(candidates(pts)).not.toContain('leaf');
    expect(candidates(sample([[[10, 50], [30, 10], [70, 15], [90, 40]], [[90, 40], [70, 70], [35, 80], [10, 50]]]))).toContain('leaf');
  });
  it('pickModel: fewest anchors near the best, never more than 0.05 px worse than the trace', () => {
    const m = (kind: 'leaf' | 'quad', anchors: number, miss: number) => ({ kind, segs: [], anchors, miss, p95: miss * 2 });
    expect(pickModel([m('leaf', 2, 0.32), m('quad', 4, 0.3)], { anchors: 6, miss: 0.3, p95: 0.8 }, [], true)!.kind).toBe('leaf');
    expect(pickModel([m('leaf', 2, 0.45)], { anchors: 6, miss: 0.3, p95: 0.8 }, [], true)).toBeNull();
    // near the best: a 2-anchor model 0.3 px behind a 4-anchor one is not taken
    expect(pickModel([m('leaf', 2, 0.4), m('quad', 4, 0.1)], { anchors: 6, miss: 0.38, p95: 1 }, [], true)!.kind).toBe('quad');
    // as many anchors: taken when no further off (a clean shape), else kept traced
    expect(pickModel([m('quad', 4, 0.29)], { anchors: 4, miss: 0.3, p95: 0.8 }, [], true)!.kind).toBe('quad');
    expect(pickModel([m('quad', 4, 0.33)], { anchors: 4, miss: 0.3, p95: 0.8 }, [], true)).toBeNull();
  });
  it('from pixels: a painted leaf becomes a 2-anchor leaf; models: false and "rN free" keep the trace', () => {
    const img = paint(240, 200, [outline(LEAF, INK)], { bg: BG, jpeg: 85 }); // (noise σ 2 reads as a photo: no models there)
    const s = analyze(img, P0, { dir: '/tmp', path: 'x' });
    const id = s.models!.findIndex((k) => k === 'leaf');
    expect(id).toBeGreaterThanOrEqual(0);
    expect(kindOf(s, id)).toBe('leaf');
    const off = analyze(img, { ...P0, models: false }, { dir: '/tmp', path: 'x' });
    expect(s.shapes.find((sh) => sh.region === id)!.loops[0]).toHaveLength(2);
    expect(off.shapes.find((sh) => sh.region === id)!.loops[0].length).toBeGreaterThan(2);
    expect(off.models!.every((k) => !k)).toBe(true);
    applyEdits(s, [`r${id} free`]);
    expect(s.models![id]).toBeNull();
  });
  it('a knob on a neck and a tapered band are recovered', () => {
    const knob = knobSegs([100, 60, 0.3, 20, 16, 70, 6, 20, 15]);
    expect(missStats(fitKnob(sample(knob, 40)), sample(knob, 200)).mean).toBeLessThan(0.2);
    expect(candidates(sample(knob, 40))).toContain('knob');
    const band = bandSegs([[20, 20], [60, 30], [100, 60], [130, 110]], 14, 9);
    const got = fitModels(sample(band, 60), 0, ['band'])[0];
    expect(got.anchors).toBe(4);
    expect(missStats(got.segs, sample(band, 200)).mean).toBeLessThan(0.2);
  });
  it('a leaf joined to a stem at a narrow neck is cut there into two parts', () => {
    const stem = bandSegs([[100, 200], [100, 160], [100, 120], [100, 80]], 12, 12);
    // a leaf off the stem's side, joined by a short neck at (106, 140)
    const outline = (q: P[]) => q;
    // walked from the neck's lower end (106, 144) round the leaf back to (106, 136), as the outline goes up the stem
    const leaf: Seg[] = [[[106, 144], [135, 150], [175, 135], [190, 110]], [[190, 110], [175, 95], [130, 100], [106, 136]]];
    // the union outline: stem's right side up to the neck, round the leaf, on up the stem
    const s0 = sample([stem[0]], 80), left = sample([stem[2]], 80), pts: P[] = [];
    const right = sample([stem[0]], 80); // x 106 side, y 200 → 80
    for (const q of right) if (q[1] > 144) pts.push(q);
    pts.push(...sample(leaf, 60));
    for (const q of right) if (q[1] < 136) pts.push(q);
    pts.push(...sample([stem[1]], 10), ...left, ...sample([stem[3]], 10));
    void s0; void outline;
    const { parts, cuts } = splitParts(pts, 150);
    expect(parts.length).toBe(2);
    expect(cuts).toHaveLength(1);
    expect(Math.hypot(cuts[0][0][0] - cuts[0][1][0], cuts[0][0][1] - cuts[0][1][1])).toBeLessThan(12);
    // drawn as one closed outline: the parts' models away from the neck, the trace (here a polyline) through it
    const corners = pts.filter((_, i) => i % 3 === 0), trace: Seg[] = corners.map((a, i) => { const b = corners[(i + 1) % corners.length]; return [a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + (2 * (b[0] - a[0])) / 3, a[1] + (2 * (b[1] - a[1])) / 3], b]; });
    const models = parts.map((part) => partOptions(part, cuts, trace)?.[0] ?? null);
    expect(models.every(Boolean)).toBe(true);
    const segs = joinParts(pts, trace, parts, cuts, models)!;
    expect(segs.length).toBeLessThan(trace.length / 4);
    expect(missStats(segs, pts).mean).toBeLessThan(0.3);
    segs.forEach((c, i) => { const nx = segs[(i + 1) % segs.length]; expect(Math.hypot(c[3][0] - nx[0][0], c[3][1] - nx[0][1])).toBeLessThan(1e-9); });
  });
  it('a thin constant-width curve is drawn as a stroke: a stroked centreline in the SVG and the build', () => {
    const curve: Seg = [[20, 150], [70, 40], [170, 40], [220, 150]];
    // a 10 px band with butt ends, painted from its outline
    const img = paint(240, 200, [outline(strokeSegs(curve, 10), INK)], { bg: BG, jpeg: 90 });
    const s = analyze(img, P0, { dir: '/tmp', path: 'x' });
    const id = s.models!.findIndex((k) => k === 'stroke');
    expect(id).toBeGreaterThanOrEqual(0);
    const sh = s.shapes.find((x) => x.region === id)!;
    expect(sh.stroke!.width).toBeGreaterThan(8);
    expect(sh.stroke!.width).toBeLessThan(12);
    expect(sceneSvg(s)).toMatch(/fill="none" stroke="#[0-9a-f]{6}" stroke-width="\d/);
    const steps = buildSteps(s, { rect: [0, 0, 240, 200] }).batches.flat().flatMap((b) => (b.args.items as { stroke_width?: number }[] | undefined) ?? []);
    expect(steps.some((it) => it.stroke_width && it.stroke_width > 8)).toBe(true);
  });
});

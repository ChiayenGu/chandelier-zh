// Tracer items (2026-12-02, docs/research/vectorizers.md): a long one-sided miss splits a curve, neighbouring segments
// merge when one fits, junctions move onto their edges' lines, a double line keeps its gap, and the drop edits that
// real jobs missed (drop < % fill none, drop in|out circle, drop out box).
import { describe, it, expect } from 'vitest';
import { fitCurve, bez, mergeJoints, type P, type Seg } from '../../src/fitcurve.js';
import { moveJunctions } from '../../src/scene/subpixel.js';
import type { Edge } from '../../src/scene/planar.js';
import { analyze } from '../../src/scene/analyze.js';
import { applyEdits } from '../../src/scene/edits.js';
import { paint, rect, ellipse, ring, type RGB } from './scene-fixtures.js';
import type { Params } from '../../src/scene/types.js';

/** largest distance of the curve from f over x in [a, b] */
const missOf = (segs: Seg[], f: (x: number) => number) => {
  let m = 0;
  for (const c of segs) for (let t = 0; t <= 1; t += 0.02) { const p = bez(c, t); m = Math.max(m, Math.abs(p[1] - f(p[0]))); }
  return m;
};

describe('fitCurve run: a long one-sided miss inside the tolerance', () => {
  // a shallow bump the tolerance alone lets one cubic cut across: off by ~1 px on one side for tens of px
  const f = (x: number) => 1.4 * Math.exp(-(((x - 60) / 18) ** 2)) + 0.004 * x;
  const pts = Array.from({ length: 121 }, (_, i) => [i, f(i)]);
  it('without run, one segment and a miss near the tolerance; with run, split and close', () => {
    const plain = fitCurve(pts, { tolerance: 1.5 }), split = fitCurve(pts, { tolerance: 1.5, run: { tol: 0.5, len: 15 } });
    expect(missOf(plain, f)).toBeGreaterThan(0.5);
    expect(split.length).toBeGreaterThan(plain.length);
    expect(missOf(split, f)).toBeLessThan(0.5);
  });
  it('JPEG-like noise (alternating sides) does not split', () => {
    const noisy = Array.from({ length: 121 }, (_, i) => [i, 0.4 * (i % 2 ? 1 : -1)]);
    expect(fitCurve(noisy, { tolerance: 1.5, run: { tol: 0.5, len: 15 } })).toHaveLength(1);
  });
});

describe('mergeJoints', () => {
  it('two segments one cubic fits within tolerance become one; a corner stays', () => {
    const pts: P[] = Array.from({ length: 101 }, (_, i) => [i, 20 * Math.sin((i / 100) * Math.PI)] as P);
    // split at a non-extreme joint by hand: both halves of the arch, sharing the tangent at x = 30
    const fit = (q: P[]) => fitCurve(q, { tolerance: 0.5, tune: false });
    const two = [...fit(pts.slice(0, 31)), ...fit(pts.slice(30))];
    const n = two.length;
    mergeJoints(two, pts, 1, new Set([50]));
    expect(two.length).toBeLessThan(n);
    const corner: P[] = [...Array.from({ length: 30 }, (_, i) => [i, 0] as P), ...Array.from({ length: 30 }, (_, i) => [29, i + 1] as P)];
    const segs: Seg[] = [[corner[0], [10, 0], [19, 0], corner[29]], [corner[29], [29, 10], [29, 20], corner[59]]];
    mergeJoints(segs, corner, 1, new Set());
    expect(segs).toHaveLength(2);
  });
});

describe('moveJunctions', () => {
  const edge = (id: number, j0: number, j1: number, pts: number[][]): Edge => ({ id, left: 0, right: 1, j0, j1, pts, closed: false });
  const line = (x0: number, y0: number, dx: number, dy: number, n: number) => Array.from({ length: n }, (_, i) => [x0 + dx * i, y0 + dy * i]);
  it('a Y junction on the pixel lattice moves to where its three lines cross; every edge gets the same point', () => {
    // true crossing at (50.4, 50.3); the planar map put the junction at (50, 50)
    const c = [50.4, 50.3];
    const arms = [[1, 0], [-0.6, 0.8], [-0.6, -0.8]].map(([dx, dy], k) => edge(k, 7, 100 + k, [[50, 50], ...line(c[0] + dx * 2, c[1] + dy * 2, dx, dy, 14)]));
    const out = moveJunctions(arms, 200, 200);
    for (const e of out) {
      expect(Math.hypot(e.pts[0][0] - c[0], e.pts[0][1] - c[1])).toBeLessThan(0.1);
      expect(e.pts.length).toBe(15); // shapes address an edge's points by index
    }
  });
  it('a junction on the image border, or one that would move more than 1.5 px, stays', () => {
    const arms = [[1, 0], [-0.6, 0.8], [-0.6, -0.8]].map(([dx, dy], k) => edge(k, 7, 100 + k, [[50, 50], ...line(53 + dx * 2, 53 + dy * 2, dx, dy, 14)]));
    expect(moveJunctions(arms, 200, 200)).toBe(arms);
    const border = [[1, 0], [0, 1], [0, 1]].map(([dx, dy], k) => edge(k, 7, 100 + k, [[0, 50], ...line(0.4 + dx, 50.2 + dy, dx, dy, 10)]));
    expect(moveJunctions(border, 200, 200)).toBe(border);
  });
});

const BG: RGB = [250, 248, 244], INK: RGB = [20, 20, 22], ORANGE: RGB = [217, 130, 43], BLUE: RGB = [40, 90, 170];
const P0: Params = { image: 'x.png', colors: 16, minDe: 6, detail: 'normal', maxPx: 1000 };

describe('dissolveThin: the gap of a double line', () => {
  it('a 3 px white gap between two black lines stays a region (it touches the paper only at its ends)', () => {
    const img = paint(300, 120, [rect(20, 50, 260, 5, INK), rect(20, 55, 260, 3, BG), rect(20, 58, 260, 5, INK)], { bg: BG, ss: 4, jpeg: 70 });
    const s = analyze(img, P0, { dir: '/dev/null', path: 'x' });
    const at = (x: number, y: number) => s.seg.map[y * s.work.w + x];
    expect(at(150, 56)).not.toBe(at(150, 52)); // the gap is not the line's
  });
});

describe('drop edits (2026-12-02)', () => {
  const img = () => paint(300, 300, [ellipse(150, 150, 80, 80, ORANGE), ellipse(150, 150, 20, 20, BLUE), rect(10, 10, 20, 12, INK), rect(268, 270, 22, 14, INK), ring(150, 150, 110, 116, INK)], { bg: BG, noise: 1 });
  const fresh = () => analyze(img(), P0, { dir: '/tmp/x', path: 'x.png' });
  const idAt = (s: ReturnType<typeof fresh>, x: number, y: number) => s.seg.map[y * s.work.w + x];
  it('drop out circle: everything wholly outside it (the corner marks), not the ring it cuts', () => {
    const s = fresh(), a = idAt(s, 20, 16), b = idAt(s, 278, 276), disc = idAt(s, 150, 150), rg = idAt(s, 150, 37);
    applyEdits(s, ['drop out circle 150 150 113']);
    expect(s.meta[a].drop && s.meta[b].drop).toBe(true);
    expect(s.meta[disc].drop || s.meta[rg].drop).toBeFalsy();
  });
  it('drop in circle: only what lies wholly inside; drop out box', () => {
    const s = fresh(), dot = idAt(s, 150, 150), disc = idAt(s, 150, 100), a = idAt(s, 20, 16);
    applyEdits(s, ['drop in circle 150 150 40']);
    expect(s.meta[dot].drop).toBe(true);
    expect(s.meta[disc].drop).toBeFalsy();
    applyEdits(s, ['reset', 'drop out 30 30 240 240']);
    expect(s.meta[a].drop).toBe(true);
    expect(s.meta[dot].drop).toBeFalsy();
    expect(() => applyEdits(s, ['drop out circle 150 150'])).toThrow(/circle cx cy r/);
  });
  it('drop < % takes fill none and fill rF', () => {
    const s = fresh(), a = idAt(s, 20, 16);
    applyEdits(s, ['drop < 0.5 fill none']);
    expect(s.meta[a].drop).toBe(true);
    expect(s.meta[a].fill).toBe(-1);
    expect(() => applyEdits(s, ['drop < 0.5 fill none r3'])).toThrow(/fill/);
  });
});

describe('text lines hint', () => {
  it('a row of letter-like pieces of one ink is boxed; a slanted chain (kernels up an ear) is not', async () => {
    const { textLines } = await import('../../src/scene/summary.js');
    const letters = Array.from({ length: 6 }, (_, i) => rect(30 + i * 16, 40, 10, 22, INK));
    const chain = Array.from({ length: 6 }, (_, i) => ellipse(60 + i * 6, 220 - i * 18, 9, 7, BLUE));
    const s = analyze(paint(300, 300, [...letters, ...chain], { bg: BG, ss: 4 }), P0, { dir: '/dev/null', path: 'x' });
    const boxes = textLines(s);
    expect(boxes).toHaveLength(1);
    const [x, y, w, h] = boxes[0];
    expect(Math.abs(x - 30) + Math.abs(y - 40)).toBeLessThan(3);
    expect(w).toBeGreaterThan(80);
    expect(h).toBeLessThan(26);
  });
});

describe('sameInks: two dark inks', () => {
  it('two dark browns ΔE ~7 apart (the quantizer keeps them apart) become one ink; a dark and a mid tone stay two', () => {
    const P1: Params = { image: 'x.png', colors: 16, minDe: 6, detail: 'normal', maxPx: 1000 };
    const DARK1: RGB = [40, 22, 12], DARK2: RGB = [55, 30, 18], MID: RGB = [120, 70, 40];
    const s = analyze(paint(300, 200, [rect(20, 20, 120, 160, DARK1), rect(160, 20, 120, 75, DARK2), rect(160, 105, 120, 75, MID)], { bg: BG, ss: 2 }), P1, { dir: '/dev/null', path: 'x' });
    const ink = (x: number, y: number) => s.meta[s.seg.map[y * s.work.w + x]].colour;
    expect(ink(80, 100)).toBe(ink(220, 50));
    expect(ink(220, 140)).not.toBe(ink(80, 100));
  });
});

describe('fit tolerance by edge contrast (0.8 steps 5, 9)', () => {
  it('black on paper fits at 0.55 × the tolerance (a thin line at 0.4 ×), two near tones at twice it; a tolerance edit or a region tol is kept', async () => {
    const { fitTol, edgeContrast } = await import('../../src/scene/analyze.js');
    const NEAR: RGB = [235, 225, 210];
    const s = analyze(paint(300, 200, [ellipse(90, 100, 50, 50, INK), ellipse(210, 100, 50, 50, NEAR), rect(20, 180, 260, 3, INK)], { bg: BG, ss: 2 }), P0, { dir: '/dev/null', path: 'x' });
    const id = (x: number, y: number) => s.seg.map[y * s.work.w + x], bg = id(5, 5), dark = id(90, 100), near = id(210, 100), line = id(150, 181);
    expect(edgeContrast(s, { left: dark, right: bg })).toBeGreaterThanOrEqual(128);
    expect(fitTol(s, { left: dark, right: bg })).toBeCloseTo(s.tol * 0.55);
    expect(line).not.toBe(dark);
    expect(fitTol(s, { left: line, right: bg })).toBeCloseTo(s.tol * 0.4);
    expect(fitTol(s, { left: near, right: bg })).toBeCloseTo(s.tol * 2);
    s.meta[dark].tol = 1.2;
    expect(fitTol(s, { left: dark, right: bg })).toBeCloseTo(1.2);
    applyEdits(s, ['tolerance 1.5']);
    expect(s.tolSet).toBe(true);
    expect(fitTol(s, { left: near, right: bg })).toBeCloseTo(1.5);
  });
});

describe('hidden copies cut across what covers them (0.8 step 6)', () => {
  // a U-shaped run from (10,10) down round (10,30)–(30,30) up to (30,10), under a covered square 8–32
  const seg = (a: P, b: P): Seg => [a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + (2 * (b[0] - a[0])) / 3, a[1] + (2 * (b[1] - a[1])) / 3], b];
  const run: Seg[] = [seg([10, 10], [10, 30]), seg([10, 30], [30, 30]), seg([30, 30], [30, 10])];
  it('a run under a covered square becomes one segment; one round an uncovered pocket is not cut off', async () => {
    const { cutRun } = await import('../../src/scene/stack.js');
    const square = (x: number, y: number) => x >= 8 && x < 32 && y >= 8 && y < 32;
    expect(cutRun(run, square)).toHaveLength(1);
    const pocket = (x: number, y: number) => square(x, y) && !(x >= 19 && x <= 21 && y >= 19 && y <= 21);
    const cut = cutRun(run, pocket);
    expect(cut.length).toBeGreaterThan(1);
    expect(cut[0][0]).toEqual([10, 10]);
    expect(cut[cut.length - 1][3]).toEqual([30, 10]);
  });
  it('a disc under a smaller one on its rim: the lower outline has fewer segments, the picture keeps its estimate', async () => {
    const { loopSegs } = await import('../../src/scene/stack.js');
    const s = analyze(paint(300, 300, [ellipse(140, 150, 90, 90, ORANGE), ellipse(215, 150, 45, 45, BLUE)], { bg: BG, ss: 2 }), P0, { dir: '/dev/null', path: 'x' });
    const orange = s.seg.map[150 * s.work.w + 100], sh = s.shapes.find((q) => q.region === orange)!;
    if (s.prims[orange] || s.models?.[orange]) return; // drawn as a primitive or model: nothing to cut
    const traced = sh.raw.reduce((n, l) => n + loopSegs(s.pm, s.fits, l).length, 0), now = sh.loops.reduce((n, l) => n + l.length, 0);
    expect(now).toBeLessThan(traced);
    expect(s.estRmse).toBeLessThan(0.03);
  });
});

describe('dissolveThin: a thin outline in pieces of several dark inks (0.8 step 7)', () => {
  it('stays dark: its pieces do not dissolve into each other and then into the fill round it', async () => {
    const { dissolveThin } = await import('../../src/scene/regions.js');
    const { regionStats } = await import('../../src/scene/regions.js');
    const { rgbToLab } = await import('../../src/scene/color.js');
    // a 3 px stroke on orange: alternating 12 px pieces of two dark inks (mean width 2.4: thin, yet solid enough to
    // absorb), each its own component
    const w = 120, h = 40, map = new Int32Array(w * h), rgb = new Uint8Array(w * h * 3), labels = new Uint8Array(w * h);
    const paintPx = (i: number, c: number[]) => { rgb[i * 3] = c[0]; rgb[i * 3 + 1] = c[1]; rgb[i * 3 + 2] = c[2]; };
    let next = 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; map[i] = 0; paintPx(i, [240, 110, 20]); }
    for (let x0 = 4; x0 < 112; x0 += 12) { const id = next++, c = id % 2 ? [40, 22, 12] : [55, 30, 18]; for (let y = 19; y < 22; y++) for (let x = x0; x < x0 + 12; x++) { const i = y * w + x; map[i] = id; paintPx(i, c); labels[i] = id % 2 ? 1 : 2; } }
    const lab = rgbToLab({ w, h, rgb });
    const seg = { w, h, map, regions: regionStats(map, w, h, next, lab, labels, true) };
    dissolveThin(seg, lab, 12, undefined, 6);
    let dark = 0;
    for (let x = 4; x < 112; x++) for (let y = 19; y < 22; y++) if (seg.map[y * w + x] !== 0) dark++;
    expect(dark).toBeGreaterThan(0.9 * 108 * 3);
  });
});

describe('owner verdicts on the step 9 live build (0.8 step 10)', () => {
  it('dark quantizer clusters within ΔE 11 fold into the larger before regions; a light one and a far dark one stay', async () => {
    const { foldDark } = await import('../../src/scene/analyze.js');
    // 0: paper, 1: outline brown L13, 2: same outline L11 (ΔE ~8), 3: dark green L14 (far), 4: near-black L6 (ΔE ~11 from 2)
    const centres = new Float32Array([99, 0, 0, 13, 20, 17, 11, 14, 12, 14, -10, 8, 6, 9, 4]);
    const labels = new Uint8Array([0, 1, 2, 3, 4, 1, 2]);
    const q = foldDark({ k: 5, centres, counts: [100, 50, 40, 30, 10], labels }, 11);
    expect(q.k).toBe(3);
    // the outline's three clusters are one label now; paper and the green keep theirs
    expect(new Set([q.labels[1], q.labels[2], q.labels[4], q.labels[5], q.labels[6]]).size).toBe(1);
    expect(q.labels[0]).not.toBe(q.labels[1]);
    expect(q.labels[3]).not.toBe(q.labels[1]);
    // the larger cluster keeps its centre (a mean would move the ink)
    const ink = q.labels[1];
    expect([q.centres[ink * 3], q.centres[ink * 3 + 1], q.centres[ink * 3 + 2]]).toEqual([13, 20, 17]);
  });
  it('a side with nearly parallel end tangents gets handles no longer than itself', async () => {
    const { cubicT } = await import('../../src/scene/models.js');
    const chain: P[] = Array.from({ length: 30 }, (_, i) => [i, Math.sin(i / 5) * 0.2]);
    const c = cubicT(chain, chain[0], chain[29], [1, 0], [1, 1e-9]);
    const h = Math.max(Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), Math.hypot(c[3][0] - c[2][0], c[3][1] - c[2][1]));
    expect(h).toBeLessThanOrEqual(30);
  });
  it('a thin line of a large region\'s ink, alone on the paper and under the minimum area, is kept', async () => {
    const { mergeRegions } = await import('../../src/scene/regions.js');
    // the lemon's numbers: the line's mean is lightened by its anti-aliased rim (L 32 vs the ink's 8), so by colour it is
    // nearer the paper than any large region and used to join it
    const reg = (id: number, area: number, perim: number, L: number, group: number, bbox: number[], nbrs: [number, number][]) =>
      ({ id, area, perim, L, a: 0, b: 0, group, bbox, nbrs: new Map(nbrs), cx: 0, cy: 0, homog: 0, pole: [0, 0], depth: 0, touchesBorder: false });
    const regions = [
      reg(0, 900000, 8000, 99, 0, [0, 0, 999, 999], [[1, 4000], [2, 44]]),
      reg(1, 60000, 4000, 8, 1, [10, 10, 990, 990], [[0, 4000]]),
      reg(2, 40, 44, 32, 1, [400, 499, 419, 500], [[0, 44]]),
      // a speck of the same ink, not line-shaped: joins the paper as before
      reg(3, 30, 22, 32, 1, [600, 600, 605, 605], [[0, 22]]),
      // a light line-shaped speck of the paper's ink inside the black (the lemon's branch): joins the black
      reg(4, 22, 26, 60, 0, [799, 128, 807, 140], [[1, 26]]),
    ];
    regions[0].nbrs.set(3, 22);
    regions[1].nbrs.set(4, 26);
    const root = mergeRegions(regions as never, 50, 3);
    expect(root[2]).toBe(2);
    expect(root[3]).toBe(0);
    expect(root[4]).toBe(1);
  });
});

describe('JPEG fringe strips along a dark ground (0.8 step 11, bakery)', () => {
  it('yellow leaves and stems on navy at JPEG 40 come back in two inks, no fringe ones', () => {
    const NAVY: RGB = [3, 30, 68], GOLD: RGB = [252, 200, 27];
    const img = paint(400, 400, [ellipse(130, 150, 40, 80, GOLD), ellipse(270, 150, 40, 80, GOLD), rect(196, 60, 6, 300, GOLD)], { bg: NAVY, ss: 4, jpeg: 40 });
    const s = analyze(img, { ...P0, maxPx: 400 }, { dir: '/dev/null', path: 'x' });
    const inks = new Set(s.seg.regions.filter((r) => r.area).map((r) => s.meta[r.id].colour));
    expect(inks.size).toBe(2);
  });
  it('a navy line 3.4 px wide inside the yellow, touching the navy at its top, is the navy itself, not an ink of its own (step 12)', () => {
    const NAVY: RGB = [3, 30, 68], GOLD: RGB = [252, 200, 27];
    const img = paint(400, 400, [rect(100, 150, 200, 200, GOLD), rect(198.3, 140, 3.4, 120, NAVY)], { bg: NAVY, ss: 4, jpeg: 25 });
    const s = analyze(img, { ...P0, maxPx: 400 }, { dir: '/dev/null', path: 'x' });
    const navy = s.seg.map[20 * s.work.w + 20];
    for (const y of [180, 220, 250]) expect(s.meta[s.seg.map[y * s.work.w + 200]].colour).toBe(s.meta[navy].colour);
  });
});

describe('a stem cut by JPEG into pieces of several dark greens (0.8 step 13, still life)', () => {
  it('stays whole: each piece goes to the green it is near as a whole, not pixel by pixel to the cream round it', () => {
    const CREAM: RGB = [250, 243, 221], G1: RGB = [47, 79, 41], G2: RGB = [36, 70, 50], G3: RGB = [58, 88, 38];
    const parts = Array.from({ length: 12 }, (_, k) => rect(198, 60 + k * 10, 5, 10, [G1, G2, G3][k % 3]));
    const img = paint(400, 400, [rect(50, 200, 300, 150, G1), ...parts], { bg: CREAM, ss: 4, jpeg: 30 });
    const s = analyze(img, { ...P0, maxPx: 400 }, { dir: '/dev/null', path: 'x' });
    let lost = 0;
    for (let y = 62; y < 178; y++) if (s.seg.regions[s.seg.map[y * s.work.w + 200]].L > 60) lost++;
    expect(lost).toBe(0);
  });
});

describe('small dots inside a shape (0.8 step 14, the still life\'s watering-can rose)', () => {
  it('a dark dot ~5 px across on a yellow shape at JPEG 40 is kept, at the area its ink covers', () => {
    const SAGE: RGB = [94, 125, 90], GOLD: RGB = [246, 182, 52], HOLE: RGB = [75, 60, 34];
    for (const r of [2.4, 3]) {
      const img = paint(1000, 1000, [rect(0, 800, 1000, 200, HOLE), ellipse(500, 400, 200, 150, GOLD), ellipse(470, 390, r, r * 1.3, HOLE)], { bg: SAGE, ss: 2, jpeg: 40 });
      const s = analyze(img, { ...P0, maxPx: 1000 }, { dir: '/dev/null', path: 'x' });
      const id = s.seg.map[390 * s.work.w + 470];
      expect(id).not.toBe(s.seg.map[300 * s.work.w + 500]);
      const P: number[][] = [];
      for (const c of s.shapes.find((x) => x.region === id)!.loops[0]) for (let j = 0; j < 8; j++) P.push(bez(c, j / 8));
      let A = 0;
      for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }
      const truth = Math.PI * r * r * 1.3;
      expect(Math.abs(Math.abs(A) / 2 - truth) / truth).toBeLessThan(0.2);
    }
  }, 60_000); // two analyses at 1 000 px
});

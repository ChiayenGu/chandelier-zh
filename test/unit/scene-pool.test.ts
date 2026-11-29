// The scene worker pool (src/scene/pool.ts): repacked copies, and the compiled analyze giving the same scene on one
// thread and on several (vitest runs the TypeScript sources, where the pool runs inline; the worker path needs dist/).
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { repack } from '../../src/scene/pool.js';
import { paint, ellipse, rect, type RGB } from './scene-fixtures.js';

const DIST = fileURLToPath(new URL('../../dist/scene/', import.meta.url));
const built = existsSync(DIST + 'worker.js');

describe('scene worker pool', () => {
  it('repack makes an equal deep copy of plain arrays and objects', () => {
    const x = { pts: [[1.5, 2], [3, -0.25]], closed: true, t0: undefined, name: 'e', n: 3 };
    const y = repack(x);
    expect(y).toEqual(x);
    expect(y.pts).not.toBe(x.pts);
    expect(y.pts[0]).not.toBe(x.pts[0]);
  });

  it.skipIf(!built)('the compiled analyze gives the same scene on 1 and 4 threads', async () => {
    const pool = await import(pathToFileURL(DIST + 'pool.js').href);
    const { analyze } = await import(pathToFileURL(DIST + 'analyze.js').href);
    const { sceneSvg } = await import(pathToFileURL(DIST + 'svg.js').href);
    // enough pieces and edge points that the pool is used (leaves, capsules, bands)
    const ink: RGB[] = [[200, 40, 40], [30, 120, 60], [240, 190, 20], [40, 60, 160]];
    const shapes = [];
    for (let k = 0; k < 12; k++) shapes.push(ellipse(60 + (k % 4) * 110, 60 + Math.floor(k / 4) * 120, 44, 16, ink[k % 4], 0.3 + k * 0.4));
    shapes.push(rect(20, 380, 420, 18, ink[1]));
    const img = paint(480, 420, shapes, { ss: 2, noise: 2, seed: 3 });
    const P = { image: 'x', colors: 6, minDe: 6, detail: 'normal', maxPx: 1000 };
    const run = (n: number) => { pool.setThreads(n); return sceneSvg(analyze(img, P, { dir: '/dev/null', path: 'x' })); };
    try {
      const one = run(1), before = pool.pooledRuns(), four = run(4);
      expect(pool.pooledRuns()).toBeGreaterThan(before);
      expect(four).toBe(one);
    } finally {
      pool.stopPool();
    }
  }, 60_000);
});

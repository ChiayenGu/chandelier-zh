// scene: a pool worker (pool.ts) — runs chunks of one stage's items and answers on its port, then bumps the shared
// counter the main thread sleeps on.
import { workerData, type MessagePort } from 'node:worker_threads';
import { fitModelsTask, partOptionsTask, splitPiece } from './piece.js';
import { fitEdgeTask, type EdgeIn } from './fitedges.js';
import { repack } from './pool.js';

const { port, flag: sab } = workerData as { port: MessagePort; flag: SharedArrayBuffer };
const flag = new Int32Array(sab);
const tasks: Record<string, (x: never) => unknown> = { models: fitModelsTask, split: splitPiece, part: partOptionsTask, edge: (x: EdgeIn) => fitEdgeTask(x) } as Record<string, (x: never) => unknown>;

port.on('message', (m: { id: number; kind: string; items: never[] }) => {
  try {
    port.postMessage({ id: m.id, out: m.items.map((x) => tasks[m.kind](repack(x))) });
  } catch (e) {
    port.postMessage({ id: m.id, error: String(e) });
  }
  Atomics.add(flag, 0, 1);
  Atomics.notify(flag, 0);
});

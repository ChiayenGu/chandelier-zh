// scene: a worker-thread pool that runs a stage's independent items (shape models per piece, edge fits) on every
// core and still returns synchronously — recompute() runs on every edit and refine step and stays a plain function.
// The main thread posts chunks over MessageChannels, sleeps in Atomics.wait on a shared counter the workers bump, and
// reads results with receiveMessageOnPort. Results come back in item order: the same output as one thread (speed,
// 2026-11-29). Falls back to running inline when there is little work, inside a worker, or when the compiled worker
// is missing (vitest runs the TypeScript sources).
import { Worker, MessageChannel, receiveMessageOnPort, isMainThread, type MessagePort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type TaskKind = 'models' | 'split' | 'part' | 'edge';
interface Slot { w: Worker; port: MessagePort }
interface Reply { id: number; out?: unknown[]; error?: string }

const workerFile = fileURLToPath(new URL('./worker.js', import.meta.url));
let threads = Math.min(8, Math.max(1, availableParallelism()));
let slots: Slot[] | null = null, flag: Int32Array | null = null, broken = false;
/** workers stop after a minute without work (the MCP server lives on between jobs); the next stage starts them again */
let idle: ReturnType<typeof setTimeout> | null = null;
const IDLE_MS = 60_000;

/** a deep copy built from literals. Arrays that come through structured clone hold boxed numbers (generic elements,
 * not packed doubles): the fits ran 10× slower on them (bakery edges 19.5 s vs 2.0 s, 2026-11-29). Both sides repack
 * what they receive. */
export function repack<T>(x: T): T {
  if (Array.isArray(x)) {
    const n = x.length, out = new Array(n);
    let nums = true;
    for (let i = 0; i < n && nums; i++) nums = typeof x[i] === 'number';
    if (nums) { const a: number[] = []; for (let i = 0; i < n; i++) a.push(+x[i]); return a as T; }
    for (let i = 0; i < n; i++) out[i] = repack(x[i]);
    return out as T;
  }
  if (x && typeof x === 'object') {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(x)) o[k] = repack((x as Record<string, unknown>)[k]);
    return o as T;
  }
  return x;
}

/** worker count (1: everything inline); for benchmarks and tests. Changing it stops the running workers. */
export function setThreads(n: number): void {
  const want = Math.max(1, Math.floor(n));
  if (want === threads) return;
  threads = want;
  stopPool();
}

export const getThreads = () => threads;

/** stage runs that went to the workers so far (tests) */
let pooled = 0;
export const pooledRuns = () => pooled;

export function stopPool(): void {
  if (idle) { clearTimeout(idle); idle = null; }
  for (const s of slots ?? []) { s.port.close(); void s.w.terminate(); }
  slots = null;
}

function start(): Slot[] | null {
  if (slots) return slots;
  if (broken || threads < 2 || !isMainThread || !existsSync(workerFile)) return null;
  try {
    const sab = new SharedArrayBuffer(4);
    flag = new Int32Array(sab);
    slots = Array.from({ length: threads }, () => {
      const { port1, port2 } = new MessageChannel();
      const w = new Worker(workerFile, { workerData: { port: port2, flag: sab }, transferList: [port2] });
      w.unref(); port1.unref();
      return { w, port: port1 };
    });
    return slots;
  } catch {
    broken = true;
    return null;
  }
}

/** run `inline` over every item — on the pool when it pays: items cut into chunks of about equal cost (largest
 * first, so a long one doesn't finish last), at most `threads × 4` of them. `minCost`: below it everything runs
 * inline (a worker round trip costs ~0.1 ms plus copying). */
export function runAll<I, O>(kind: TaskKind, items: I[], inline: (x: I) => O, cost: (x: I) => number, minCost = 2000): O[] {
  const costs = items.map(cost), total = costs.reduce((a, b) => a + b, 0);
  const pool = items.length > 1 && total >= minCost ? start() : null;
  if (!pool) return items.map(inline);
  pooled++;
  if (idle) { clearTimeout(idle); idle = null; }
  // chunks: items by cost, descending, dealt into chunks of ~total / (threads × 4)
  const order = items.map((_, i) => i).sort((a, b) => costs[b] - costs[a]), target = total / (pool.length * 4);
  const chunks: number[][] = [];
  let cur: number[] = [], acc = 0;
  for (const i of order) {
    cur.push(i); acc += costs[i];
    if (acc >= target) { chunks.push(cur); cur = []; acc = 0; }
  }
  if (cur.length) chunks.push(cur);
  const out = new Array<O>(items.length);
  let next = 0, done = 0, quiet = 0;
  const send = (s: Slot) => { if (next < chunks.length) { const c = next++; s.port.postMessage({ id: c, kind, items: chunks[c].map((i) => items[i]) }); } };
  for (const s of pool) send(s);
  while (done < chunks.length) {
    const seen = Atomics.load(flag!, 0);
    let got = false;
    for (const s of pool) {
      for (let m = receiveMessageOnPort(s.port); m; m = receiveMessageOnPort(s.port)) {
        const r = m.message as Reply, idx = chunks[r.id];
        // a worker's error is redone here, so it throws (or not) exactly as one thread would
        if (r.error !== undefined) for (const i of idx) out[i] = inline(items[i]);
        else idx.forEach((i, k) => { out[i] = repack(r.out![k]) as O; });
        done++; got = true;
        send(s);
      }
    }
    if (got) { quiet = 0; continue; }
    // a worker that died never answers: after 2 minutes without any reply the rest runs here and the pool is dropped
    if (Atomics.wait(flag!, 0, seen, 1000) === 'timed-out' && ++quiet >= 120) {
      broken = true; stopPool();
      for (let i = 0; i < items.length; i++) if (!(i in out)) out[i] = inline(items[i]);
      return out;
    }
  }
  idle = setTimeout(stopPool, IDLE_MS);
  idle.unref();
  return out;
}

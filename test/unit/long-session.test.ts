// Bug #33 follow-up (crash reports, Illustrator 29.1, macOS): both crashes were in run_script code, hours into one
// Illustrator session. run_script refuses a document with unsaved changes the session did not make; the runtime counts
// the session (kept across runtime reloads) and the server suggests a restart past LONG_SESSION.
import { describe, it, expect } from 'vitest';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { loadRuntime } from './shim.mjs';
import { longSessionHint, LONG_SESSION } from '../../src/server.js';

describe('run_script unsaved guard (runtime)', () => {
  it('refuses an unsaved document not made in the session, with no line number; runs otherwise', () => {
    const { dispatch, doc } = loadRuntime();
    (doc as any).saved = false;
    const r = dispatch({ cmd: 'script', args: { code: 'return 1', guard: true, own: [] } });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/"Fake" has unsaved changes[\s\S]*unsaved_ok: true/);
    expect(r.line).toBeUndefined();
    expect(r.where).toBeUndefined();
    expect(dispatch({ cmd: 'script', args: { code: 'return 1', guard: true, own: ['Fake'] } })).toMatchObject({ ok: true, data: 1 });
    expect(dispatch({ cmd: 'script', args: { code: 'return 2' } })).toMatchObject({ ok: true, data: 2 }); // unsaved_ok
    (doc as any).saved = true;
    expect(dispatch({ cmd: 'script', args: { code: 'return 3', guard: true, own: [] } })).toMatchObject({ ok: true, data: 3 });
  });

  it('runs on a document the session opened or saved, then changed (bug #38)', () => {
    const { A, dispatch, doc } = loadRuntime();
    (doc as any).saved = false;
    expect(dispatch({ cmd: 'script', args: { code: 'return 1', guard: true, own: [] } }).ok).toBe(false);
    A.savedSeen.Fake = true; // what documents open / save / save_as record
    expect(dispatch({ cmd: 'script', args: { code: 'return 1', guard: true, own: [] } })).toMatchObject({ ok: true, data: 1 });
  });

  it('counts the session in every envelope and keeps it across a runtime reload', () => {
    const { A, ctx, dispatch } = loadRuntime();
    dispatch({ cmd: 'ping' });
    const e = dispatch({ cmd: 'ping' });
    expect(e.session).toEqual({ min: 0, calls: 2 });
    A.since -= 90 * 60_000; // started 1.5 h ago
    const dir = new URL('../../src/runtime/', import.meta.url);
    const mods = readdirSync(dir).filter((f) => f.endsWith('.jsx') && f !== 'core.jsx').sort();
    vm.runInContext(['core.jsx', ...mods].map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n').replace('__AIA_VERSION__', 'test2'), ctx);
    const B = ctx.$.global.AIA;
    expect(B).not.toBe(A);
    const after = JSON.parse(B.dispatch(vm.runInContext('({cmd: "ping"})', ctx)).slice(1));
    expect(after.session).toEqual({ min: 90, calls: 3 });
  });
});

describe('long-session hint (server)', () => {
  it('appears past 4 h or 1000 calls, then at most every 30 minutes', () => {
    const rt: any = { session: { min: 30, calls: 200 } };
    expect(longSessionHint({ rt })).toBeNull();
    rt.session = { min: LONG_SESSION.min + 30, calls: 400 };
    expect(longSessionHint({ rt }, 1_000_000)).toMatch(/4\.5 h \(400 calls\)[\s\S]*status \{restart\}/);
    expect(longSessionHint({ rt }, 1_000_000 + 29 * 60_000)).toBeNull();
    expect(longSessionHint({ rt }, 1_000_000 + 31 * 60_000)).toMatch(/restart/);
    const many: any = { session: { min: 10, calls: LONG_SESSION.calls } };
    expect(longSessionHint({ rt: many })).toMatch(/1000 calls/);
    expect(longSessionHint({ rt: { session: null } as any })).toBeNull();
  });
});

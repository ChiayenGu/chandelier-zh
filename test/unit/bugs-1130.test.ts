// Regression tests for the bugs fixed 2026-11-30 (docs/bugs.md): #31 analyze overlay: false, #32 long scene layer
// names + rollback of a failed build, #33 run_script refuses reading a style's attributes (crash, quirk B1).
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { styleAttrReads } from '../../src/tools/run_script.js';
import { analyze } from '../../src/scene/analyze.js';
import { applyEdits } from '../../src/scene/edits.js';
import { buildSteps, nameTag } from '../../src/scene/build.js';
import { encodePng } from '../../src/image.js';
import { paint, rect, ellipse } from './scene-fixtures.js';

const P = { image: 'x', colors: 16, minDe: 6, detail: 'normal' as const, maxPx: 1000 };

describe('#33 run_script: reading a style\'s attributes is refused', () => {
  const bad = [
    'var st = app.activeDocument.paragraphStyles.getByName("Body"); return st.characterAttributes.size;',
    'return doc.paragraphStyles[2].characterAttributes.textFont.name;',
    'var ps = doc.paragraphStyles; for (var i = 0; i < ps.length; i++) out.push(ps[i].characterAttributes.size);',
    'var n = 3, st = doc.characterStyles[0]; var f = st.characterAttributes.fillColor;',
    'var s = doc.paragraphStyles.getByName(x); var j = s.paragraphAttributes.justification;',
    'var pst = tf.paragraphs[0].paragraphStyles; var sz = pst[0].characterAttributes.size;',
    'var st = doc.paragraphStyles[0]; var ca = st.characterAttributes; return ca.size;',
  ];
  for (const code of bad) it('refuses: ' + code.slice(0, 60), () => expect(styleAttrReads(code).length).toBeGreaterThan(0));
  const ok = [
    // writing is fine (C24: through the style held in a variable)
    'var st = doc.paragraphStyles.getByName("Body"); st.characterAttributes.size = 12; st.paragraphAttributes.spaceBefore = 4;',
    'var st = doc.paragraphStyles.add("X"); AIA.setCharAttrs(st.characterAttributes, {size: 9});',
    // text ranges are not styles
    'var tf = doc.textFrames[0]; return tf.textRanges[0].characterAttributes.size + tf.paragraphs[0].paragraphAttributes.leftIndent;',
    'var name = doc.paragraphStyles[0].name; return tf.textRange.characterAttributes.textFont.name;',
    // only named in a comment or a string
    '// never read st.characterAttributes.size\nreturn "paragraphStyles[0].characterAttributes.size";',
    'var x = st == doc.paragraphStyles[0]; return 1;',
  ];
  for (const code of ok) it('allows: ' + code.slice(0, 60), () => expect(styleAttrReads(code)).toEqual([]));

  it('the tool refuses before anything reaches Illustrator', async () => {
    const { run_script } = await import('../../src/tools/run_script.js');
    let sent = 0;
    const ctx = { rt: { script: async () => { sent++; return { ok: true, data: 1 }; } } } as never;
    const r = await run_script.run!({ code: 'return doc.paragraphStyles[0].characterAttributes.size;' }, ctx);
    expect(r.isError).toBe(true);
    expect((r.content[0] as { text: string }).text).toMatch(/crashes Illustrator/);
    expect(sent).toBe(0);
  });
});

describe('#32 scene build with a long layer name', () => {
  it('swatch and gradient names use a short tag; items keep the full layer name', () => {
    expect(nameTag('Scene')).toBe('Scene');
    const t = nameTag('09-flat-illustration new');
    expect(t.length).toBeLessThanOrEqual(16);
    expect(t).not.toBe(nameTag('09-flat-illustration old'));
    const im = paint(300, 200, [rect(20, 20, 160, 160, [200, 120, 40]), ellipse(240, 100, 30, 30, [40, 90, 170])], { bg: [240, 240, 240] });
    const s = analyze(im, { ...P, photo: false }, { dir: '/tmp', path: 'x' });
    const big = s.seg.regions.map((r, i) => ({ i, a: r.area })).sort((a, b) => b.a - a.a)[1].i;
    applyEdits(s, [`ramp r${big}`]);
    const layer = '09-flat-illustration new', plan = buildSteps(s, { rect: [0, 0, 300, 200], layer });
    const steps = plan.batches.flat();
    const sw = steps.filter((x) => x.tool === 'swatches').map((x) => String(x.args.name));
    expect(sw.length).toBeGreaterThan(0);
    for (const n of sw) expect(n.length).toBeLessThanOrEqual(26);
    const grad = steps.find((x) => x.tool === 'swatches' && x.args.kind === 'gradient');
    expect(grad).toBeTruthy();
    const fills = steps.flatMap((x) => (x.args.items as { fill?: string }[] | undefined) ?? []).map((x) => x.fill);
    expect(fills.some((f) => f?.startsWith(`gradient:${grad!.args.name}@`))).toBe(true);
    const names = steps.flatMap((x) => (x.args.items as { name?: string }[] | undefined) ?? []).map((x) => x.name);
    expect(names.some((n) => n?.startsWith(layer + ' r'))).toBe(true);
  });

  it('a failed build removes its new layer and the swatches it added', async () => {
    const { TOOLS } = await import('../../src/tools/index.js');
    const { defaultSettings } = await import('../../src/settings.js');
    const { put } = await import('../../src/scene/store.js');
    const tools = new Map(TOOLS.map((t) => [t.name, t]));
    const s = analyze(paint(200, 120, [rect(20, 20, 80, 80, [200, 40, 40])], { bg: [240, 240, 240] }), P, { dir: mkdtempSync(join(tmpdir(), 'b32-')), path: 'x' });
    put(s);
    const calls: { cmd: string; args: any }[] = [];
    let swatchLists = 0;
    const rt = {
      cmd: async (cmd: string, args: any) => {
        calls.push({ cmd, args });
        if (cmd === 'find_items') return { ok: false, error: { message: 'no layer' } };
        if (cmd === 'swatches' && args.action === 'list') return { ok: true, data: { swatches: swatchLists++ ? [{ name: '[None]' }, { name: 'Old' }, { name: 'L c0' }] : [{ name: '[None]' }, { name: 'Old' }] } };
        if (cmd === 'batch') return { ok: true, data: { results: [{ ok: true }, { ok: false, error: 'the name was not found' }], failed_step: 1, completed: 1, total: 2 } };
        return { ok: true, data: {} };
      },
    };
    const ctx = { T: { call: async () => ({}) }, rt, tmp: tmpdir(), created: new Set<string>(), settings: defaultSettings(), tools } as never;
    const r = await tools.get('scene')!.run!({ action: 'build', id: s.id, rect: [0, 0, 200, 120], layer: 'L' }, ctx);
    expect(r.isError).toBe(true);
    expect(calls).toContainEqual({ cmd: 'layers', args: { action: 'remove', name: 'L', force: true } });
    expect(calls).toContainEqual({ cmd: 'swatches', args: { action: 'remove', names: ['L c0'] } });
    expect((r.content[0] as { text: string }).text).toMatch(/cleaned_up/);
  });
});

describe('#31 scene analyze overlay: false', () => {
  it('replies with the summary text only', async () => {
    const { TOOLS } = await import('../../src/tools/index.js');
    const { defaultSettings } = await import('../../src/settings.js');
    const tools = new Map(TOOLS.map((t) => [t.name, t]));
    const dir = mkdtempSync(join(tmpdir(), 'b31-')), file = join(dir, 'in.png');
    writeFileSync(file, encodePng(paint(200, 120, [rect(20, 20, 80, 80, [200, 40, 40])], { bg: [240, 240, 240] })));
    const ctx = { rt: {}, tmp: dir, settings: defaultSettings(), tools } as never;
    const sc = tools.get('scene')!;
    const off = await sc.run!({ action: 'analyze', image: file, dir, overlay: false }, ctx);
    expect(off.isError).toBeFalsy();
    expect(off.content.map((c) => c.type)).toEqual(['text']);
    const on = await sc.run!({ action: 'analyze', image: file, dir }, ctx);
    expect(on.content.map((c) => c.type)).toEqual(['image', 'text']);
  }, 20_000);
});

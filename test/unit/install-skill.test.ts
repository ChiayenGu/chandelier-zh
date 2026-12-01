// npx chandelier-mcp install-skill: copies the Illustrator skill into an agent's skills folder, with a version marker.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installSkill, staleSkills, MARKER } from '../../src/install-skill.js';
import { staleNote } from '../../src/server.js';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'aia-skill-'));
  const src = join(root, 'skill');
  mkdirSync(src);
  writeFileSync(join(src, 'SKILL.md'), '---\nname: illustrator\n---\n# x\n');
  writeFileSync(join(src, 'recreate.md'), '# r\n');
  mkdirSync(join(src, '.claude'));
  return { root, src, home: join(root, 'home') };
}
const run = (f: ReturnType<typeof fixture>, args: string[], version = '1.0.0') => {
  const lines: string[] = [];
  const code = installSkill({ args, src: f.src, home: f.home, env: {}, log: (l) => lines.push(l), version });
  return { code, out: lines.join('\n') };
};

describe('install-skill', () => {
  it('finds Codex (~/.codex), copies the skill with a version marker, reinstalls and uninstalls', () => {
    const f = fixture();
    expect(run(f, []).code).toBe(1); // no agent found: says how to name one
    mkdirSync(join(f.home, '.codex'), { recursive: true });
    const r = run(f, []);
    expect(r.code).toBe(0);
    const target = join(f.home, '.codex', 'skills', 'illustrator');
    expect(readFileSync(join(target, 'SKILL.md'), 'utf8')).toMatch(/name: illustrator/);
    expect(existsSync(join(target, 'recreate.md'))).toBe(true);
    expect(existsSync(join(target, '.claude'))).toBe(false); // the .md files only
    expect(readFileSync(join(target, MARKER), 'utf8').trim()).toBe('1.0.0');
    expect(r.out).toMatch(/Restart the agent/);
    // an older copy is reported by the server, until it is reinstalled
    expect(staleSkills(f.home, {}, '1.1.0')).toEqual([{ path: target, version: '1.0.0' }]);
    expect(staleNote(staleSkills(f.home, {}, '1.1.0'))).toMatch(/install-skill updates it/);
    expect(staleSkills(f.home, {}, '1.0.0')).toEqual([]);
    expect(run(f, ['--uninstall']).out).toMatch(/removed/);
    expect(existsSync(target)).toBe(false);
    rmSync(f.root, { recursive: true, force: true });
  });

  it('CODEX_HOME, --claude and --dir; leaves a foreign "illustrator" skill alone unless --force', () => {
    const f = fixture();
    const codexHome = join(f.root, 'codex-home');
    mkdirSync(codexHome);
    expect(installSkill({ args: ['--codex'], src: f.src, home: f.home, env: { CODEX_HOME: codexHome }, log: () => {} })).toBe(0);
    expect(existsSync(join(codexHome, 'skills', 'illustrator', 'SKILL.md'))).toBe(true);
    const c = run(f, ['--claude']);
    expect(c.out).toMatch(/plugin already has this skill/);
    expect(existsSync(join(f.home, '.claude', 'skills', 'illustrator', 'SKILL.md'))).toBe(true);
    const other = join(f.root, 'agent-skills', 'illustrator');
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'SKILL.md'), 'mine');
    const refused = run(f, ['--dir', join(f.root, 'agent-skills')]);
    expect(refused.code).toBe(1);
    expect(readFileSync(join(other, 'SKILL.md'), 'utf8')).toBe('mine');
    expect(run(f, ['--dir', join(f.root, 'agent-skills'), '--uninstall']).code).toBe(1); // not removed either
    expect(run(f, ['--dir', join(f.root, 'agent-skills'), '--force']).code).toBe(0);
    expect(readFileSync(join(other, 'SKILL.md'), 'utf8')).toMatch(/name: illustrator/);
    rmSync(f.root, { recursive: true, force: true });
  });

  it('refuses unknown options and a bare --dir; --help changes nothing', () => {
    const f = fixture();
    expect(run(f, ['--cursor']).out).toMatch(/Unknown option: --cursor[\s\S]*Usage/);
    expect(run(f, ['--dir']).code).toBe(1);
    expect(run(f, ['--help']).code).toBe(0);
    expect(existsSync(f.home)).toBe(false);
    expect(staleNote([])).toBe('');
    rmSync(f.root, { recursive: true, force: true });
  });
});

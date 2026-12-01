// npx chandelier-mcp install-skill [--codex] [--claude] [--dir <skills folder>] [--uninstall] [--force]
// Copies the Illustrator skill (dist/skill = plugin/skills/illustrator) into an agent's own skills folder, so the
// agent picks it up by itself (Codex: ~/.codex/skills). Without it, any client still reads the skill through
// status {guide} or the chandelier://skill/ resources. Run by the user only: the server never writes these folders.
// A marker file (.chandelier) holds the version; the server warns when an installed copy is from another version.
import { cpSync, rmSync, existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from './version.js';

export const SKILL = 'illustrator';
export const MARKER = '.chandelier';
const USAGE = `Usage: npx chandelier-mcp install-skill [--codex] [--claude] [--dir <skills folder>] [--uninstall] [--force]
  (no target)  every agent found on this machine (Codex: $CODEX_HOME or ~/.codex)
  --codex      Codex: <CODEX_HOME or ~/.codex>/skills/${SKILL}
  --claude     Claude Code without the plugin: ~/.claude/skills/${SKILL} (the plugin already has the skill)
  --dir <p>    any agent that reads SKILL.md folders: <p>/${SKILL}
  --uninstall  remove the copies this command installed
  --force      replace a folder named ${SKILL} that this command did not install`;

export interface SkillInstallOptions {
  args: string[];
  /** the skill files (default: dist/skill next to this file) */
  src?: string;
  home?: string;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
  version?: string;
}

/** Skills folders of the agents this command knows: [agent, skills folder, found on this machine]. */
export function knownTargets(home = homedir(), env: Record<string, string | undefined> = process.env): { agent: string; dir: string; found: boolean }[] {
  const codex = env.CODEX_HOME || join(home, '.codex');
  return [
    { agent: 'Codex', dir: join(codex, 'skills'), found: existsSync(codex) },
    { agent: 'Claude Code', dir: join(home, '.claude', 'skills'), found: false }, // only on request: the plugin covers it
  ];
}

/** Version written by install-skill in a skill folder, or null when this command did not install it. */
export function installedVersion(skillDir: string): string | null {
  try { return readFileSync(join(skillDir, MARKER), 'utf8').trim() || null; } catch { return null; }
}

/** Copies installed by this command whose version differs from the running server's. */
export function staleSkills(home = homedir(), env: Record<string, string | undefined> = process.env, version = VERSION): { path: string; version: string }[] {
  const out: { path: string; version: string }[] = [];
  for (const t of knownTargets(home, env)) {
    const p = join(t.dir, SKILL), v = installedVersion(p);
    if (v && v !== version) out.push({ path: p, version: v });
  }
  return out;
}

/** Returns the exit code. */
export function installSkill(o: SkillInstallOptions): number {
  const log = o.log ?? ((l: string) => console.log(l));
  const home = o.home ?? homedir(), env = o.env ?? process.env, version = o.version ?? VERSION;
  const src = o.src ?? join(dirname(fileURLToPath(import.meta.url)), 'skill');
  const args = [...o.args];
  const flags = new Set<string>(), dirs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--dir') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) { log('--dir needs a folder'); log(USAGE); return 1; }
      dirs.push(resolve(args[++i]));
    } else if (['--codex', '--claude', '--uninstall', '--force'].includes(a)) flags.add(a);
    else if (a === '--help' || a === '-h') { log(USAGE); return 0; }
    else { log(`Unknown option: ${a}`); log(USAGE); return 1; }
  }
  const known = knownTargets(home, env);
  const chosen: { agent: string; dir: string }[] = [];
  if (flags.has('--codex')) chosen.push(known[0]);
  if (flags.has('--claude')) chosen.push(known[1]);
  for (const d of dirs) chosen.push({ agent: 'folder', dir: d });
  if (!chosen.length) chosen.push(...known.filter((t) => t.found));
  if (!chosen.length) {
    log('No agent found (looked for Codex at ' + known[0].dir.replace(/[\\/]skills$/, '') + '). Name one: --codex, --claude or --dir <skills folder>.');
    log(USAGE);
    return 1;
  }

  let code = 0;
  for (const t of chosen) {
    const target = join(t.dir, SKILL), ours = installedVersion(target) !== null, there = existsSync(target);
    if (flags.has('--uninstall')) {
      if (!there) log(`${t.agent}: not installed (${target})`);
      else if (!ours && !flags.has('--force')) { log(`${t.agent}: ${target} was not installed by install-skill; left alone (--force removes it)`); code = 1; }
      else { rmSync(target, { recursive: true, force: true }); log(`${t.agent}: removed ${target}`); }
      continue;
    }
    if (!existsSync(join(src, 'SKILL.md'))) { log(`The skill files are missing (${src}): run "npm run build" first.`); return 1; }
    if (there && !ours && !flags.has('--force')) { log(`${t.agent}: ${target} exists and was not installed by install-skill; left alone (--force replaces it)`); code = 1; continue; }
    rmSync(target, { recursive: true, force: true }); // no stale files from an older version
    mkdirSync(t.dir, { recursive: true });
    cpSync(src, target, { recursive: true, filter: (f) => f === src || (!basename(f).startsWith('.') && (f.endsWith('.md') || statSync(f).isDirectory())) });
    writeFileSync(join(target, MARKER), version + '\n');
    log(`${t.agent}: copied the Illustrator skill (${version}) to ${target}`);
  }
  if (!flags.has('--uninstall') && code === 0) {
    log('Restart the agent to load it. After upgrading chandelier-mcp, run install-skill again: the server says when a copy is out of date.');
    if (chosen.some((t) => t.agent === 'Claude Code')) log('Claude Code with the Chandelier plugin already has this skill: keep only one of them.');
  }
  return code;
}

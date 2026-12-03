// The Illustrator skill (plugin/skills/illustrator) for clients without the Claude Code plugin: served by
// status {guide} and as MCP resources chandelier://skill/<name>. Built into dist/skill by scripts/copy-assets.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// dist/skill.js → dist/skill; src/skill.ts (tests) → plugin/skills/illustrator
const DIR = [join(HERE, 'skill'), join(HERE, '..', 'plugin', 'skills', 'illustrator')].find((d) => existsSync(join(d, 'SKILL.md')));

/** Section names: "main" (SKILL.md) and each other file without .md (recreate, recreate-scene…). */
export function guideNames(): string[] {
  if (!DIR) return [];
  const rest = readdirSync(DIR).filter((f) => f.endsWith('.md') && f !== 'SKILL.md').map((f) => f.slice(0, -3)).sort();
  return ['main', ...rest];
}

/** The section a name means: exact, without ".md", or the only section that starts with it ("print" → print-products). */
function resolveGuide(asked: string): string | null {
  const names = guideNames();
  const n = asked.trim().toLowerCase().replace(/\.md$/, '');
  if (n === 'skill') return 'main';
  if (names.includes(n)) return n;
  const hits = n ? names.filter((x) => x.startsWith(n)) : [];
  return hits.length === 1 ? hits[0] : null;
}

/** One section's text without front matter, with a note on how to fetch the files it links to; null if unknown. */
export function guideText(asked: string): string | null {
  const name = DIR ? resolveGuide(asked) : null;
  if (!DIR || !name) return null;
  const raw = readFileSync(join(DIR, name === 'main' ? 'SKILL.md' : name + '.md'), 'utf8');
  const body = raw.replace(/^---\n[\s\S]*?\n---\n+/, '');
  return `${body.trimEnd()}\n\n(Chandelier guide "${name}". A linked file such as recreate-scene.md is status {guide: "recreate-scene"}; sections: ${guideNames().join(', ')}.)`;
}

/** The description line of SKILL.md (what the skill is for). */
export function guideSummary(): string {
  if (!DIR) return '';
  return /^description:\s*(.+)$/m.exec(readFileSync(join(DIR, 'SKILL.md'), 'utf8'))?.[1] ?? '';
}

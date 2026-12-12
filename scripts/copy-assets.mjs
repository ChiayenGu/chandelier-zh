// Copy non-TypeScript assets (the JXA and PowerShell bridges, the ExtendScript runtime, the recipes, the CEP panel, the skill) into dist/.
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// a dev install with --link --debug points Illustrator at dist/cep: keep its .debug (DevTools port) across builds
const DEBUG = join(ROOT, 'dist/cep/.debug');
const debug = existsSync(DEBUG) ? readFileSync(DEBUG) : null;
const LAUNCHER = join(ROOT, 'dist/cep/bridge-launch.json');
const launcher = existsSync(LAUNCHER) ? readFileSync(LAUNCHER) : null;
for (const f of ['bridge/bridge-mac.js', 'bridge/bridge-win.ps1', 'runtime', 'recipes', 'cep']) {
  rmSync(join(ROOT, 'dist', f), { recursive: true, force: true }); // no stale files (the runtime loads every .jsx in the folder)
  mkdirSync(dirname(join(ROOT, 'dist', f)), { recursive: true });
  cpSync(join(ROOT, 'src', f), join(ROOT, 'dist', f), { recursive: true });
}
// the panel shows which server version it belongs to
writeFileSync(join(ROOT, 'dist/cep/version.json'), JSON.stringify({ version: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version }) + '\n');
if (debug) writeFileSync(DEBUG, debug);
if (launcher) writeFileSync(LAUNCHER, launcher);
// the Illustrator skill, for clients without the Claude Code plugin (status {guide}, resources chandelier://skill/…)
rmSync(join(ROOT, 'dist/skill'), { recursive: true, force: true });
cpSync(join(ROOT, 'plugin/skills/illustrator'), join(ROOT, 'dist/skill'), { recursive: true, filter: (f) => !basename(f).startsWith('.') }); // the .md files only

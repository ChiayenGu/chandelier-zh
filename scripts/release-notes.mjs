#!/usr/bin/env node
// Print the release notes of one version: its row in CHANGELOG.md's releases table, plus install lines.
// Used by .github/workflows/release.yml (GitHub release body) and by hand: node scripts/release-notes.mjs 0.8.1
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = (process.argv[2] || JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version).replace(/^v/, '');
const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
const row = changelog.split('\n').find((l) => l.startsWith(`| **${version}** |`));
if (!row) {
  console.error(`No row for ${version} in CHANGELOG.md's releases table.`);
  process.exit(1);
}
const what = row.split(' | ').slice(2).join(' | ').replace(/ \|$/, '').trim();
console.log(`${what}

**Install:** \`/plugin install chandelier --marketplace acidka/chandelier\` (Claude Code) · \`npx -y chandelier-mcp@${version}\` (any MCP client) · \`chandelier-${version}.mcpb\` below (Claude Desktop).

All releases: [CHANGELOG](https://github.com/acidka/chandelier/blob/main/CHANGELOG.md).`);

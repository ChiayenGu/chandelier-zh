// Bridge integration test without Illustrator and without a real Codex run:
//   panel-core (fake evalScript)  <--socket-->  bridge  --spawn-->  stub codex
// It proves the wiring the panel relies on: a chat message starts a run, the answer lands in the panel chat, and two
// quick messages queue instead of racing.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const core = require(join(ROOT, 'src', 'cep', 'panel-core.js'));
const entry = join(ROOT, 'dist', 'index.js');

const home = mkdtempSync(join(tmpdir(), 'chandelier-panel-'));
const SNAPSHOT = '/* fake snapshot */';
const state = {
  doc: 'Test.ai', path: 'C:\\jobs\\Test.ai', docs: 1, saved: true, count: 1,
  items: [{ uuid: 683, name: 'Headline', type: 'TextFrame' }],
};

const panel = core.createPanel({
  home,
  agent: 'codex',
  snapshot: SNAPSHOT,
  pollMs: 100,
  version: 'test',
  evalScript(code, cb) { cb(code === SNAPSHOT ? JSON.stringify(state) : 'ok'); },
});

const env = {
  ...process.env,
  CODEX_JS: join(HERE, 'unit', 'stub-codex.mjs'),
  CHANDELIER_PANEL_FILE: panel.file,
  CHANDELIER_DIST: '',
  CHANDELIER_CODEX_HOME: join(home, 'codex-home'),
  CHANDELIER_CODEX_BASE: join(home, 'base'),
  CODEX_IDLE_SAY: '',
  CODEX_YOLO: '',
  STUB_MODE_FILE: join(home, 'stub-modes.txt'),
};
const baseConfig = 'model = "stub"\n[mcp_servers.chandelier]\ncommand = "old"\n[mcp_servers.other]\ncommand = "other"\n';
mkdirSync(env.CHANDELIER_CODEX_BASE);
writeFileSync(join(env.CHANDELIER_CODEX_BASE, 'config.toml'), baseConfig);
const invoke = (option) => execFileSync(process.execPath, [entry, 'codex-bridge', option], { env, encoding: 'utf8' });
const bridge = spawn(process.execPath, [entry, 'codex-bridge'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
const bridgeClosed = once(bridge, 'close');
let log = '';
bridge.stdout.on('data', (d) => { log += d; });
bridge.stderr.on('data', (d) => { log += d; });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(100);
  }
  throw new Error(`timeout waiting for ${what}\n--- bridge log ---\n${log}`);
}
const replies = () => panel.info().chat.filter((e) => e.type === 'agent').map((e) => e.text);

try {
  await until('the bridge to start with the panel closed', () => log.includes('bridge started'), 10000);
  assert.equal(JSON.parse(invoke('--status')).panelConnected, false);
  await panel.start();
  await until('the bridge to connect as Codex', () => panel.info().agentClients.codex === 1, 20000);
  assert.equal(JSON.parse(invoke('--status')).pid, bridge.pid);
  const duplicate = spawnSync(process.execPath, [entry, 'codex-bridge'], { env, encoding: 'utf8', timeout: 5000 });
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /already starting or running/);

  assert.equal(panel.message('把这个标题改成红色'), true, 'panel accepted the message');
  const first = await until('the first answer', () => replies().length >= 1 && replies()[0], 30000);
  assert.match(first, /收到：把这个标题改成红色/);
  assert.equal(readFileSync(env.STUB_MODE_FILE, 'utf8').trim(), 'approve', 'approvals and sandbox stay on unless CODEX_YOLO=1');
  const config = readFileSync(join(env.CHANDELIER_CODEX_HOME, 'config.toml'), 'utf8');
  assert.ok(config.includes(`args = [${JSON.stringify(entry)}]`));
  assert.ok(config.includes(`CHANDELIER_PANEL_FILE = ${JSON.stringify(panel.file)}`));
  assert.match(config, /CHANDELIER_TRANSPORT = "panel"/);
  assert.match(config, /\[mcp_servers.other\]/);
  assert.equal(readFileSync(join(env.CHANDELIER_CODEX_BASE, 'config.toml'), 'utf8'), baseConfig);

  // two messages back to back: one run at a time, both answered, in order
  assert.equal(panel.message('第一条'), true);
  assert.equal(panel.message('第二条'), true);
  await until('two more answers', () => replies().length >= 3, 60000);
  const all = replies();
  assert.match(all[1], /收到：第一条/);
  assert.match(all[2], /收到：第二条/);
  assert.doesNotMatch(all[1], /第二条/);
  assert.match(all[2], /收到：第一条/);

  const original = panel.info().chatKey;
  const second = panel.newChat();
  assert.equal(panel.message('另一会话'), true);
  panel.selectChat(original);
  assert.equal(panel.message('接着说'), true);
  await until('the continued answer', () => replies().length === 4, 30000);
  assert.match(replies().at(-1), /把这个标题改成红色/);
  assert.doesNotMatch(replies().at(-1), /另一会话/);
  panel.selectChat(second);
  assert.deepEqual(replies(), ['收到：另一会话']);

  const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=';
  assert.equal(panel.message('', { name: '批注.png', bytes: Buffer.from(image, 'base64') }), true);
  await until('the image-only answer', () => replies().length === 2, 30000);
  assert.ok(replies()[1].endsWith(`\nIMAGE ${image}`));

  // the panel is left idle again
  await until('activity to clear', () => panel.info().activity === '', 10000);

  console.log('PASS  packaged bridge: status, single instance, isolated config, queued replies, conversation history, image-only input');
} finally {
  bridge.kill();
  await bridgeClosed;
  panel.stop();
  rmSync(home, { recursive: true, force: true });
}

// The opt-in `chandelier-mcp codex-bridge` entry point.
//
// The Chandelier panel inside Illustrator can only hand a message to an agent that is already listening: the MCP server
// exposes `events {since, wait}` and a panel message is read on the agent's next call. Claude Code has channels to wake a
// session; Codex has no such push channel. So this bridge stays connected to the panel as an ordinary client (the same
// PanelTransport the MCP server uses), and whenever the designer writes in the panel it starts a Codex run itself:
//
//   panel message  ->  bridge  ->  `codex exec` (Chandelier MCP server in panel mode)  ->  answer  ->  panel chat
//
// Everything Codex changes in Illustrator goes through the MCP server, so the panel still shows "working"; announcements
// and answers are written with the panel's own `say`/`activity` ops.
import { spawn, type ChildProcess } from 'node:child_process';
import {
  appendFileSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PanelTransport, panelFile, type PanelChat } from './transport/panel.js';

const PANEL_FILE = resolve(process.env.CHANDELIER_PANEL_FILE || panelFile());
const CHANDELIER_DIR = dirname(PANEL_FILE);
const SCRATCH = join(CHANDELIER_DIR, 'codex-scratch');
const BRIDGE_HOME = resolve(process.env.CHANDELIER_CODEX_HOME || join(homedir(), '.codex-chandelier'));
const LOG_FILE = join(CHANDELIER_DIR, 'codex-bridge.log');
const PID_FILE = join(CHANDELIER_DIR, 'codex-bridge.pid');
const STATE_FILE = join(CHANDELIER_DIR, 'codex-bridge.json');
const LAST_MESSAGE = join(CHANDELIER_DIR, 'codex-last-message.md');
const MAX_LOG = 2 * 1024 * 1024;

const CHANDELIER_DIST = resolve(process.env.CHANDELIER_DIST || fileURLToPath(new URL('./index.js', import.meta.url)));
const configuredTimeout = Number(process.env.CODEX_TIMEOUT_MS);
const TIMEOUT_MS = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 20 * 60 * 1000;
// YOLO by default (the panel is unattended, nobody can answer an approval prompt): MCP tool calls and shell commands run
// without asking. CODEX_YOLO=0 falls back to `--approve-for-me` (a review model approves each call; slower).
const APPROVAL_ARGS = process.env.CODEX_YOLO === '0' ? ['--approve-for-me'] : ['--dangerously-bypass-approvals-and-sandbox'];
const IDLE_SAY = process.env.CODEX_IDLE_SAY || '';

const USAGE = `Usage: chandelier-mcp codex-bridge [--help | --status | --prepare]
  Start the local bridge from the Chandelier panel to Codex CLI. Stop it with Ctrl+C.
  --status   Show whether the bridge is running and connected.
  --prepare  Regenerate the bridge's private Codex configuration and exit.`;

function log(message: string) {
  const line = `${new Date().toISOString()} ${message}\n`;
  process.stdout.write(line);
  try {
    if (existsSync(LOG_FILE) && statSync(LOG_FILE).size > MAX_LOG) renameSync(LOG_FILE, `${LOG_FILE}.1`);
    appendFileSync(LOG_FILE, line, { encoding: 'utf8', mode: 0o600 });
  } catch { /* logging never stops the bridge */ }
}

/** Use the npm entry point or an executable on PATH. Windows npm shims need no shell. */
function findCodex(): { command: string; args: string[] } | null {
  const dirs = [dirname(process.execPath), join(dirname(process.execPath), '..', 'lib')];
  if (process.env.APPDATA) dirs.push(join(process.env.APPDATA, 'npm'));
  if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, 'Programs', 'nodejs'));
  const pathDirs = (process.env.PATH || '').split(delimiter).filter(Boolean);
  dirs.push(...pathDirs);
  const candidates = dirs.map((dir) => join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'));
  if (process.env.CODEX_JS) candidates.unshift(resolve(process.env.CODEX_JS));
  const script = candidates.find(existsSync);
  if (script) return { command: process.execPath, args: [script] };
  const executable = process.platform === 'win32' ? 'codex.exe' : 'codex';
  const command = pathDirs.map((dir) => resolve(dir, executable)).find(existsSync);
  return command ? { command, args: [] } : null;
}

/** Drop one TOML table (and its sub-tables) from the user's config, so the copy can define its own. */
function stripTable(toml: string, name: string) {
  const lines = toml.split(/\r?\n/);
  const out = [];
  let skipping = false;
  for (const line of lines) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header) skipping = header[1] === name || header[1].startsWith(`${name}.`);
    if (!skipping) out.push(line);
  }
  return out.join('\n');
}

/**
 * Codex is started with CODEX_HOME pointing at a private home: the user's provider and model settings plus exactly one
 * MCP server (Chandelier over the panel). The user's own ~/.codex/config.toml is left untouched, so a normal `codex`
 * session does not grow a second copy of the tool list.
 */
function prepareCodexHome() {
  const base = resolve(process.env.CHANDELIER_CODEX_BASE || join(homedir(), '.codex'));
  const sameHome = process.platform === 'win32' ? base.toLowerCase() === BRIDGE_HOME.toLowerCase() : base === BRIDGE_HOME;
  if (sameHome) throw new Error('CHANDELIER_CODEX_HOME must be separate from CHANDELIER_CODEX_BASE.');
  mkdirSync(BRIDGE_HOME, { recursive: true, mode: 0o700 });
  const srcAuth = join(base, 'auth.json');
  const dstAuth = join(BRIDGE_HOME, 'auth.json');
  if (existsSync(srcAuth) && !existsSync(dstAuth)) {
    try { linkSync(srcAuth, dstAuth); } catch { copyFileSync(srcAuth, dstAuth); }
  }
  let config = '';
  try { config = readFileSync(join(base, 'config.toml'), 'utf8'); } catch { /* no user config: defaults are fine */ }
  config = stripTable(config, 'mcp_servers.chandelier').trimEnd();
  const tomlString = (s: string) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const panelOverride = process.env.CHANDELIER_PANEL_FILE ? `, CHANDELIER_PANEL_FILE = ${tomlString(PANEL_FILE)}` : '';
  config += `

# Added by chandelier-mcp codex-bridge: the panel-mode Chandelier server for panel-driven runs.
[mcp_servers.chandelier]
command = ${tomlString(process.execPath)}
args = [${tomlString(CHANDELIER_DIST)}]
env = { CHANDELIER_TRANSPORT = "panel", CHANDELIER_TOOLS = "lean"${panelOverride} }
startup_timeout_sec = 90
tool_timeout_sec = 300
`;
  writeFileSync(join(BRIDGE_HOME, 'config.toml'), config, { encoding: 'utf8', mode: 0o600 });
  log(`codex home ${BRIDGE_HOME} ready`);
}

type Selection = { doc?: string; count?: number; items?: { name?: string; text?: string; type?: string; uuid?: string | number }[]; text?: { text?: string } };

function describeSelection(state: Selection | null) {
  if (!state) return '（面板还没有发送过文档状态）';
  const doc = state.doc ? String(state.doc) : '（没有打开的文档）';
  const count = Number(state.count || 0);
  const items = (state.items || []).slice(0, 10)
    .map((i) => [i.name || i.text || i.type, i.type, i.uuid && `uuid ${i.uuid}`].filter(Boolean).join(', '));
  const cursor = state.text && state.text.text ? `；光标处文字：「${String(state.text.text).slice(0, 120)}」` : '';
  return `文档：${doc}；选区：${count} 个对象${items.length ? `（${items.join(' | ')}）` : ''}${cursor}`;
}

function previousMessages(chat: PanelChat | null, messageId?: string) {
  if (!messageId) return [];
  const items = chat?.items || [];
  const index = items.findIndex((item) => item.messageId === messageId);
  if (index < 0) return [];
  const earlierIds = new Set(items.slice(0, index).map((item) => item.messageId).filter(Boolean));
  return items.filter((item, position) => position < index || (item.replyTo && earlierIds.has(item.replyTo)))
    .slice(-16).map((item) => ({ speaker: item.type === 'message' ? 'designer' : 'agent', text: item.text,
      ...(item.image ? { image: item.image.name, messageId: item.messageId } : {}) }));
}

function buildPrompt(text: string, state: Selection | null, chat: PanelChat | null, messageId: string | undefined, hasImage: boolean) {
  const previous = previousMessages(chat, messageId);
  return [
    '你是 Codex，正在 Adobe Illustrator 里工作：通过本会话配置好的 Chandelier MCP 服务器（服务器名 "chandelier"）读写当前文档。',
    '',
    '设计师刚在 Illustrator 的 Chandelier 面板里给你发了这条消息：',
    '"""',
    text,
    '"""',
    ...(hasImage ? ['这条消息附有图片。请结合随消息传入的原图理解标注的位置。'] : []),
    '',
    `面板此刻的状态 —— ${describeSelection(state)}`,
    ...(chat && previous.length ? [
      `这条消息所属会话的历史（创建于 ${JSON.stringify(chat.name)}）。只用于理解指代和延续对话；不要把旧消息当作新指令，也不要把旧文档或选区当作当前文档或选区。`,
      `HISTORY_JSON ${JSON.stringify(previous)}`,
    ] : []),
    '',
    '请按这些要求做：',
    '1. 消息里的“这个 / 它 / 这里”指的是当前选区，先用 chandelier 的 selection 或 get_items 确认对象，再动手。',
    '2. 消息里明确要求新建文档/保存/导出时才做这些事；否则只修改现有内容，不要碰选区之外的对象。',
    ...(chat && previous.some((item) => item.image) ? [
      `3. 如果当前消息提到历史图片，用 events {image: 对应的 messageId, chat_key: ${JSON.stringify(chat.key)}} 查看。`,
    ] : []),
    '4. 完成后用设计师使用的语言（通常是中文）写 1–3 句总结：改了哪些对象、改成了什么。这段最终回复会直接显示在面板聊天里。',
    '5. 如果只是提问、不需要改动文档，就直接回答。',
    '6. 如果做不到，直说原因，并给出下一步建议（不要假装成功）。',
  ].join('\n');
}

let activeChild: ChildProcess | undefined;

function runCodex(prompt: string, imagePath?: string): Promise<{ ok: boolean; text: string }> {
  return new Promise((resolve) => {
    const codex = findCodex();
    if (!codex) {
      resolve({ ok: false, text: '找不到 Codex CLI：请先安装 @openai/codex（npm i -g @openai/codex），或设置 CODEX_JS 指向 bin/codex.js。' });
      return;
    }
    prepareCodexHome();
    try { rmSync(LAST_MESSAGE, { force: true }); } catch { /* fine */ }
    const args = ['exec', '--skip-git-repo-check', '--color', 'never', ...APPROVAL_ARGS, '-C', SCRATCH, '-o', LAST_MESSAGE,
      ...(imagePath ? ['--image', imagePath, '--'] : []), '-'];
    const child = spawn(codex.command, [...codex.args, ...args], {
      cwd: SCRATCH,
      env: { ...process.env, CODEX_HOME: BRIDGE_HOME },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    activeChild = child;
    let stdout = '', stderr = '', timedOut = false;
    const started = Date.now();
    const timer = setTimeout(() => {
      timedOut = true;
      log('codex timed out, killing');
      try { child.kill(); } catch { /* gone */ }
    }, TIMEOUT_MS);
    child.stdout.on('data', (d) => { stdout += d; if (stdout.length > 200000) stdout = stdout.slice(-100000); });
    child.stderr.on('data', (d) => { stderr += d; if (stderr.length > 200000) stderr = stderr.slice(-100000); });
    child.stdin.on('error', () => { /* codex exited before reading stdin */ });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, text: `无法启动 Codex：${e.message}` });
    });
    child.on('close', (code) => {
      if (activeChild === child) activeChild = undefined;
      clearTimeout(timer);
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      let text = '';
      try { text = readFileSync(LAST_MESSAGE, 'utf8').trim(); } catch { /* no last message written */ }
      if (!text) {
        // fall back to the last non-empty stdout block (plain `codex exec` prints the final message)
        const blocks = stdout.split(/\r?\n\r?\n/).map((s) => s.trim()).filter(Boolean);
        text = blocks.length ? blocks[blocks.length - 1] : '';
      }
      log(`codex exit=${code} ${secs}s reply=${text.length}B${stderr ? ' stderr=' + stderr.slice(-400).replace(/\s+/g, ' ') : ''}`);
      if (timedOut) resolve({ ok: false, text: `Codex 超过 ${Math.round(TIMEOUT_MS / 60000)} 分钟没有完成，已中断。可以在 ~/.chandelier/codex-bridge.log 查看原因。` });
      else if (code !== 0 || !text) resolve({ ok: false, text: `Codex 执行未完成（退出码 ${code}）。日志：~/.chandelier/codex-bridge.log` });
      else resolve({ ok: true, text });
    });
    child.stdin.end(prompt, 'utf8');
  });
}

function savedPid(): number {
  try { return Number(readFileSync(PID_FILE, 'utf8')); } catch { return 0; }
}

function pidIsRunning(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}

function claimPid() {
  try {
    writeFileSync(PID_FILE, String(process.pid), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const pid = savedPid();
    // An empty file can mean another bridge has just created it and is about to write its PID.
    if (!pid || pidIsRunning(pid)) throw new Error(`Chandelier Codex bridge is already starting or running${pid ? ` (PID ${pid})` : ''}.`);
    unlinkSync(PID_FILE);
    writeFileSync(PID_FILE, String(process.pid), { flag: 'wx', mode: 0o600 });
  }
}

interface Job {
  text: string;
  state: Selection | null;
  chatKey?: string;
  messageId?: string;
  imageId?: string;
}

function startBridge() {
  claimPid();
  const transport = new PanelTransport({ file: PANEL_FILE, retryMs: 3000 });
  const queue: Job[] = [];
  let busy = false;
  let stopping = false;
  let done = 0;
  let lastError: string | null = null;
  let lastJobAt = 0;
  const seen = new Map<string, number>();

  function writeState() {
    if (savedPid() !== process.pid) return;
    const info = {
      pid: process.pid, panelConnected: transport.connected, panelVersion: transport.panelVersion,
      queue: queue.length, running: busy, done, lastJobAt: lastJobAt ? new Date(lastJobAt).toISOString() : null,
      lastError, updatedAt: new Date().toISOString(),
    };
    try { writeFileSync(STATE_FILE, JSON.stringify(info, null, 2), { mode: 0o600 }); } catch { /* best effort */ }
  }

  async function work() {
    if (busy || stopping) return;
    busy = true;
    writeState();
    let job;
    while (!stopping && (job = queue.shift())) {
      lastJobAt = Date.now();
      lastError = null;
      writeState();
      let imageDir: string | undefined;
      let imagePath: string | undefined;
      try {
        await transport.activity('thinking', job.chatKey);
        const chat = job.chatKey === undefined ? null : await transport.history(job.chatKey);
        if (job.imageId) {
          const image = await transport.chatImage(job.imageId, job.chatKey);
          if (!image) throw new Error('无法读取附图，请重新发送图片。');
          imageDir = mkdtempSync(join(SCRATCH, 'attachment-'));
          imagePath = join(imageDir, image.mimeType === 'image/png' ? 'image.png' : 'image.jpg');
          writeFileSync(imagePath, Buffer.from(image.data, 'base64'), { mode: 0o600 });
        }
        if (stopping) break;
        log(`job from panel${job.imageId ? ' with image' : ''}`);
        const prompt = buildPrompt(job.text, job.state, chat, job.messageId, Boolean(job.imageId));
        const result = await runCodex(prompt, imagePath);
        if (stopping) break;
        if (!result.ok) lastError = result.text;
        const said = await transport.say(result.text.slice(0, 2000), job.chatKey, job.messageId);
        log(`answer ${said ? 'shown' : 'not shown (panel closed)'}`);
        done += 1;
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        log(`job failed: ${lastError}`);
        if (!stopping) await transport.say(`Codex 处理失败：${lastError.slice(0, 300)}`, job.chatKey, job.messageId).catch(() => false);
      } finally {
        if (imagePath) try { unlinkSync(imagePath); } catch { /* gone */ }
        if (imageDir) try { rmdirSync(imageDir); } catch { /* gone */ }
      }
      writeState();
    }
    busy = false;
    if (!stopping) await transport.activity('listening').catch(() => false);
    writeState();
  }

  transport.messageSink = (message) => {
    const text = String(message.text || '').trim();
    const imageId = message.image ? message.messageId : undefined;
    if (!text && !imageId) return;
    const now = Date.now();
    const key = message.messageId || `${message.t || 0}|${text}`;
    for (const [id, received] of seen) if (now - received > 10 * 60 * 1000) seen.delete(id);
    if (seen.has(key)) return;
    seen.set(key, now);
    queue.push({ text, imageId, state: transport.state as Selection | null, chatKey: message.chatKey, messageId: message.messageId });
    writeState();
    void work();
  };

  // A referenced timer keeps the bridge running while Illustrator is closed.
  const heartbeat = setInterval(writeState, 5000);
  const idleSay = IDLE_SAY ? setInterval(() => {
    if (!transport.connected || busy) return;
    clearInterval(idleSay);
    void transport.say(IDLE_SAY).catch(() => false);
  }, 2000) : undefined;

  function shutdown() {
    if (stopping) return;
    stopping = true;
    queue.length = 0;
    clearInterval(heartbeat);
    clearInterval(idleSay);
    transport.messageSink = null;
    transport.stop();
    activeChild?.kill();
    log('bridge stopping');
    busy = false;
    writeState();
    try { if (savedPid() === process.pid) unlinkSync(PID_FILE); } catch { /* gone */ }
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  log(`bridge started pid=${process.pid} dist=${CHANDELIER_DIST}`);
  writeState();
}

export function runCodexBridge(args: string[]): number {
  const option = args[0];
  if (args.length > 1 || (option && !['--help', '-h', '--status', '--prepare'].includes(option))) {
    console.error(USAGE);
    return 1;
  }
  if (option === '--help' || option === '-h') {
    console.log(USAGE);
    return 0;
  }
  if (option === '--status') {
    const pid = savedPid();
    if (!pidIsRunning(pid)) {
      console.log('Chandelier Codex bridge is not running.');
      return 1;
    }
    let snapshot;
    try { snapshot = JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch { /* starting */ }
    console.log(JSON.stringify(snapshot?.pid === pid ? snapshot : { pid, starting: true }, null, 2));
    return 0;
  }
  try {
    if (!existsSync(CHANDELIER_DIST)) throw new Error(`Missing Chandelier MCP entry point: ${CHANDELIER_DIST}`);
    mkdirSync(CHANDELIER_DIR, { recursive: true, mode: 0o700 });
    if (option === '--prepare') prepareCodexHome();
    else {
      mkdirSync(SCRATCH, { recursive: true, mode: 0o700 });
      startBridge();
    }
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

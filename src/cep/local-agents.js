// CommonJS so the CEP panel and the standalone Codex bridge use the same CLI lookup.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const win = process.platform === 'win32';

function isFile(file, executable = false) {
  try {
    if (!fs.statSync(file).isFile()) return false;
    if (executable && !win) fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch { return false; }
}

function searchDirs(node) {
  const env = process.env;
  const home = os.homedir();
  return [...new Set([
    ...(node ? [path.dirname(node), path.resolve(path.dirname(node), '..', 'lib')] : []),
    ...(env.PATH || '').split(path.delimiter),
    env.APPDATA && path.join(env.APPDATA, 'npm'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'nodejs'),
    env.ProgramFiles && path.join(env.ProgramFiles, 'nodejs'),
    env.NVM_SYMLINK,
    path.join(home, '.local', 'bin'), path.join(home, '.volta', 'bin'),
    '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin',
  ].map(dir => dir && dir.replace(/^"(.*)"$/, '$1')).filter(dir => dir && path.isAbsolute(dir)))];
}

function nativeCommand(name, dirs) {
  return dirs.map(dir => path.join(dir, win ? name + '.exe' : name)).find(file => isFile(file, true));
}

function npmEntry(dirs, entry) {
  return dirs.map(dir => path.join(dir, 'node_modules', entry)).find(file => isFile(file));
}

function findCodex(node) {
  const dirs = searchDirs(node);
  const override = process.env.CODEX_JS;
  const script = override && isFile(path.resolve(override)) ? path.resolve(override)
    : npmEntry(dirs, '@openai/codex/bin/codex.js');
  if (script && node) return { command: node, args: [script] };
  const command = nativeCommand('codex', dirs);
  return command ? { command, args: [] } : null;
}

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

function createLocalAgents({ extensionDir }) {
  const manifest = path.join(extensionDir, 'bridge-launch.json');
  function runtime() {
    let saved = {};
    let dir = extensionDir;
    try { saved = JSON.parse(fs.readFileSync(manifest, 'utf8')) || {}; } catch {}
    try { dir = fs.realpathSync(dir); } catch {}
    const node = typeof saved.node === 'string' && path.isAbsolute(saved.node) && isFile(saved.node, true)
      ? saved.node : nativeCommand('node', searchDirs());
    const candidates = [path.resolve(dir, '..', 'index.js'), saved.entry];
    const entry = candidates.find(file => typeof file === 'string' && path.isAbsolute(file)
      && isFile(file) && isFile(path.join(path.dirname(file), 'codex-bridge.js')))
      || npmEntry(searchDirs(node), 'chandelier-mcp/dist/index.js');
    return { node, entry };
  }

  function bridgeRunning() {
    const file = process.env.CHANDELIER_PANEL_FILE || path.join(os.homedir(), '.chandelier', 'panel.json');
    try {
      const pid = Number(fs.readFileSync(path.join(path.dirname(path.resolve(file)), 'codex-bridge.pid'), 'utf8'));
      if (!Number.isInteger(pid) || pid <= 0) return false;
      process.kill(pid, 0);
      return true;
    } catch (error) { return error.code === 'EPERM'; }
  }

  let starting;
  return {
    detect() {
      const { node } = runtime();
      const dirs = searchDirs(node);
      const claudePackage = '@anthropic-ai/claude-code/';
      const claude = nativeCommand('claude', dirs)
        || npmEntry(dirs, claudePackage + (win ? 'bin/claude.exe' : 'bin/claude'))
        || npmEntry(dirs, claudePackage + 'cli.js');
      return { codex: Boolean(findCodex(node)), claude: Boolean(claude) };
    },
    startCodex() {
      if (starting) return starting;
      if (bridgeRunning()) return Promise.resolve();
      const { node, entry } = runtime();
      if (!node || !entry) return Promise.reject(failure('bridgeRuntimeMissing', 'Chandelier and Node are needed to start the Codex bridge.'));
      if (!findCodex(node)) return Promise.reject(failure('codexMissing', 'Codex CLI was not found.'));
      const child = spawn(node, [entry, 'codex-bridge'], { detached: true, windowsHide: true, stdio: 'ignore' });
      starting = new Promise((resolve, reject) => {
        child.once('error', error => reject(failure('bridgeLaunchFailed', error.message)));
        child.once('spawn', () => { child.unref(); resolve(); });
      }).finally(() => { starting = null; });
      return starting;
    },
  };
}

module.exports = { createLocalAgents, findCodex };

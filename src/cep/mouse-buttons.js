'use strict';
const { spawn } = require('child_process');
const { createInterface } = require('readline');
const { join } = require('path');

// Use one helper for the panel's lifetime. It reads the OS state on demand
// without running code in Illustrator or listening for input events.
function createMouseButtons() {
  const host = join(__dirname, 'host');
  const win = process.platform === 'win32';
  const mac = process.platform === 'darwin';
  let child, pending, timeout, closed = false;

  function finish(pressed) {
    clearTimeout(timeout);
    const reply = pending;
    pending = null;
    if (reply) reply(pressed);
  }

  function stop() {
    if (closed) return;
    closed = true;
    if (child) child.kill();
    finish(false);
  }

  function failed(error) {
    if (closed) return;
    console.warn('Chandelier could not read the mouse button state:', error);
    stop();
  }

  function start() {
    const args = win
      ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(host, 'mouse-win.ps1')]
      : ['-l', 'JavaScript', join(host, 'mouse-mac.js')];
    child = spawn(win ? 'powershell.exe' : '/usr/bin/osascript', args, {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    child.on('error', failed);
    child.on('exit', (code) => failed('helper exited with code ' + code));
    child.stdin.on('error', failed);
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (line === '0' || line === '1') finish(line === '1');
      else failed('unexpected helper reply');
    });
  }

  return {
    // The panel serializes its reads. The first read also waits for helper startup.
    pressed() {
      if (closed || (!win && !mac)) return false;
      try { if (!child) start(); } catch (error) { failed(error); return false; }
      return new Promise((resolve) => {
        pending = resolve;
        timeout = setTimeout(() => failed('helper timed out'), 5000);
        child.stdin.write(win ? '\n' : '?');
      });
    },
    stop,
  };
}

module.exports = { createMouseButtons };

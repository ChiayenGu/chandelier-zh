import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync(new URL('../../src/cep/panel-ime.js', import.meta.url), 'utf8');

function composer(platform = 'Win32') {
  const window = new EventTarget();
  const body = {};
  const chat = { hidden: false };
  const frames: (() => void)[] = [];
  let focused = true;
  const message = {
    value: '已有草稿',
    selectionStart: 1,
    selectionEnd: 2,
    blur: vi.fn(() => { document.activeElement = body; }),
    focus: vi.fn(() => { document.activeElement = message; }),
  };
  const document = {
    body,
    activeElement: message as object,
    hasFocus: () => focused,
    getElementById: (id: string) => id === 'msg' ? message : chat,
  };
  runInNewContext(source, {
    document,
    window: Object.assign(window, {
      navigator: { platform },
      requestAnimationFrame: (callback: () => void) => frames.push(callback),
    }),
  });
  return {
    chat, document, message,
    switchAway() { focused = false; window.dispatchEvent(new Event('blur')); },
    switchBack() { focused = true; window.dispatchEvent(new Event('focus')); },
    render() { for (const callback of frames.splice(0)) callback(); },
  };
}

describe('Windows CEP composer IME focus', () => {
  it('releases the text client on window blur and restores it with the existing draft and selection', () => {
    const panel = composer();
    panel.switchAway();
    expect(panel.message.blur).toHaveBeenCalledOnce();
    expect(panel.document.activeElement).toBe(panel.document.body);
    panel.switchBack();
    expect(panel.message.focus).not.toHaveBeenCalled();
    panel.render();
    expect(panel.document.activeElement).toBe(panel.message);
    expect(panel.message).toMatchObject({ value: '已有草稿', selectionStart: 1, selectionEnd: 2 });
  });

  it('leaves focus on the control the user clicked when returning to the panel', () => {
    const panel = composer();
    panel.switchAway();
    panel.switchBack();
    const button = {};
    panel.document.activeElement = button;
    panel.render();
    expect(panel.document.activeElement).toBe(button);
    expect(panel.message.focus).not.toHaveBeenCalled();
  });

  it('waits for the panel to regain keyboard focus after rapid switches', () => {
    const panel = composer();
    panel.switchAway();
    panel.switchBack();
    panel.switchAway();
    panel.render();
    expect(panel.message.focus).not.toHaveBeenCalled();
    panel.switchBack();
    panel.render();
    expect(panel.message.focus).toHaveBeenCalledOnce();
  });

  it('leaves focus alone when the composer is hidden, another control was active, or the host is macOS', () => {
    for (const scenario of ['hidden', 'other control', 'macOS']) {
      const panel = composer(scenario === 'macOS' ? 'MacIntel' : 'Win32');
      if (scenario === 'other control') panel.document.activeElement = {};
      panel.switchAway();
      panel.switchBack();
      if (scenario === 'hidden') panel.chat.hidden = true;
      panel.render();
      expect(panel.message.focus).not.toHaveBeenCalled();
      if (scenario !== 'hidden') expect(panel.message.blur).not.toHaveBeenCalled();
    }
  });
});

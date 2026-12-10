import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const root = new URL('../../src/cep/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, root), 'utf8');
const sandbox = { window: {} as { ChandelierI18n: { resolve: (...values: string[]) => string; text: (locale: string, key: string, values?: Record<string, unknown>) => string } } };
runInNewContext(read('panel-i18n.js'), sandbox);
const locale = sandbox.window.ChandelierI18n;

describe('CEP localization', () => {
  it('prefers a valid saved language and otherwise uses the host language', () => {
    expect(locale.resolve('en', 'zh_CN', 'zh-CN')).toBe('en');
    expect(locale.resolve('', 'zh_CN', 'en-US')).toBe('zh-CN');
    expect(locale.resolve('toString', '', 'zh-Hans')).toBe('zh-CN');
    expect(locale.resolve('', 'fr_FR', 'zh-CN')).toBe('en');
  });

  it('translates static controls, dynamic strings, and placeholders in both languages', () => {
    const markup = Array.from(read('index.html').matchAll(/data-(?:text|label|title)="(\w+)"/g), (match) => match[1]);
    const dynamic = Array.from(read('panel.js').matchAll(/translate\('(\w+)'/g), (match) => match[1]);
    for (const key of [...markup, ...dynamic]) {
      expect(locale.text('en', key)).not.toBe(key);
      expect(locale.text('zh-CN', key)).toMatch(/[\u3400-\u9fff]/);
    }
    expect(locale.text('zh-CN', 'agentCount', { count: 3 })).toBe('已连接 3 个客户端');
    expect(locale.text('en', 'activeDocument', { doc: '$&' })).toBe('Active: $&');
  });
});

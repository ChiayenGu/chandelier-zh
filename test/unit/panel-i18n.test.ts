import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const root = new URL('../../src/cep/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, root), 'utf8');
const sandbox = { window: {} as { ChandelierI18n: { locales: string[]; resolve: (...values: string[]) => string; text: (locale: string, key: string, values?: Record<string, unknown>) => string } } };
runInNewContext(read('panel-i18n.js'), sandbox);
const locale = sandbox.window.ChandelierI18n;

describe('CEP localization', () => {
  it('prefers a valid saved language and otherwise uses the host language', () => {
    expect(locale.resolve('en', 'zh_CN', 'zh-CN')).toBe('en');
    expect(locale.resolve('', 'zh_CN', 'en-US')).toBe('zh-CN');
    expect(locale.resolve('toString', '', 'zh-Hans')).toBe('zh-CN');
    expect(locale.resolve('', 'fr_FR', 'zh-CN')).toBe('fr');
    expect(locale.resolve('', 'uk_UA', '')).toBe('uk');
    expect(locale.resolve('', 'pt_BR', '')).toBe('pt-BR');
    expect(locale.resolve('', 'ja_JP', '')).toBe('ja');
    expect(locale.resolve('', 'it_IT', 'it-IT')).toBe('en');
    expect(locale.resolve('de', 'ko_KR', '')).toBe('de');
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

  it('has every string in all nine languages, with the same placeholders', () => {
    expect(locale.locales.sort()).toEqual(['de', 'en', 'es', 'fr', 'ja', 'ko', 'pt-BR', 'uk', 'zh-CN']);
    const source = read('panel-i18n.js');
    const keys = Array.from(source.slice(source.indexOf('en: {'), source.indexOf("'zh-CN': {")).matchAll(/(\w+): '/g), (m) => m[1]);
    expect(keys.length).toBeGreaterThan(40);
    const placeholders = (t: string) => (t.match(/\{\w+\}/g) || []).sort().join();
    const menu = read('index.html');
    for (const l of locale.locales) {
      expect(menu).toContain(`<option value="${l}"`);
      for (const key of keys) {
        const t = locale.text(l, key, {});
        expect(t, `${l}.${key}`).not.toBe(key);
        expect(placeholders(t), `${l}.${key}`).toBe(placeholders(locale.text('en', key, {})));
        if (l !== 'en' && !['chat', 'status', 'message', 'error', 'agent', 'afterAgent'].includes(key)) expect(t, `${l}.${key} translated`).not.toBe(locale.text('en', key));
      }
    }
  });
});

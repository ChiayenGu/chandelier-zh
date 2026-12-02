// The print-product recipe's catalogue and the print-products guide state the same numbers.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const jsx = readFileSync(new URL('../../src/recipes/print-product.jsx', import.meta.url), 'utf8');
const md = readFileSync(new URL('../../plugin/skills/illustrator/print-products.md', import.meta.url), 'utf8');

interface Spec { kind: string; trim: number[]; bleed: number; safe: number; ppi: number; outside?: number[]; inside?: number[] }
const block = /\/\/ BEGIN PRODUCTS[^\n]*\n([\s\S]*?)\/\/ END PRODUCTS/.exec(jsx)?.[1] ?? '';
const PRODUCTS = new Function(block + '\nreturn PRODUCTS;')() as Record<string, Spec>;

// | `name` | W × H | bleed | safe | ppi | notes |
const rows = new Map<string, { trim: number[]; bleed: number; safe: number; ppi: number; notes: string }>();
for (const m of md.matchAll(/^\| `([a-z0-9-]+)` \| ([\d.]+) × ([\d.]+) \| ([\d.]+) \| ([\d.]+) \| (\d+) \|(.*)\|$/gm)) {
  rows.set(m[1], { trim: [+m[2], +m[3]], bleed: +m[4], safe: +m[5], ppi: +m[6], notes: m[7] });
}

describe('print products', () => {
  it('the catalogue parses', () => expect(Object.keys(PRODUCTS).length).toBeGreaterThanOrEqual(28));

  it('every product has a guide row with the same trim, bleed, safe and ppi', () => {
    for (const [name, p] of Object.entries(PRODUCTS)) {
      const r = rows.get(name);
      expect(r, name).toBeDefined();
      expect([r!.trim, r!.bleed, r!.safe, r!.ppi], name).toEqual([p.trim, p.bleed, p.safe, p.ppi]);
    }
    expect([...rows.keys()].filter((n) => !PRODUCTS[n])).toEqual([]);
  });

  it('folded panels add up to the sheet width and match the guide', () => {
    for (const [name, p] of Object.entries(PRODUCTS)) {
      if (p.kind !== 'fold') continue;
      for (const side of [p.outside!, p.inside!]) expect(side.reduce((s, v) => s + v, 0), name).toBeCloseTo(p.trim[0], 3);
      if (p.outside!.length === 3) expect(rows.get(name)!.notes, name).toContain(p.outside!.map(String).join(' · '));
    }
  });
});

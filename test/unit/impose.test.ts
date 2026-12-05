// export {impose: "saddle"}: printer spreads of a booklet PDF.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { saddleOrder, imposeSaddle } from '../../src/pdf.js';

describe('saddle imposition', () => {
  it('order: outer sheet first, front then back', () => {
    expect(saddleOrder(8)).toEqual([[8, 1], [2, 7], [6, 3], [4, 5]]);
    expect(saddleOrder(4)).toEqual([[4, 1], [2, 3]]);
    expect(saddleOrder(6)).toEqual([[null, 1], [2, null], [6, 3], [4, 5]]);
  });
  it('sheets: two trims wide, bleed only outside, blanks padded', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 6; i++) { // A5 + 3 mm bleed (8.504 pt)
      const p = doc.addPage([419.53 + 17.008, 595.28 + 17.008]);
      p.setBleedBox(0, 0, p.getWidth(), p.getHeight()); p.setTrimBox(8.504, 8.504, 419.53, 595.28);
      if (i !== 3) p.drawRectangle({ x: 0, y: 0, width: 50 + i, height: 50 }); // page 4 empty
    }
    const f = join(mkdtempSync(join(tmpdir(), 'aia-impose-')), 'b.pdf');
    writeFileSync(f, await doc.save());
    expect(await imposeSaddle(f)).toEqual({ pages: 6, blanks: 2, sheets: 2 });
    const d = await PDFDocument.load(readFileSync(f));
    expect(d.getPageCount()).toBe(4);
    const s = d.getPage(0);
    expect(s.getWidth()).toBeCloseTo(2 * 419.53 + 17.008, 2);
    expect(s.getTrimBox()).toEqual({ x: 8.504, y: 8.504, width: 2 * 419.53, height: 595.28 });
  });
});

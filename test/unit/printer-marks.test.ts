// export {marks}: printer's marks drawn into the PDF outside the bleed (pdf-lib), boxes kept.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream, PDFArray } from 'pdf-lib';
import { addPrinterMarks, MARK } from '../../src/pdf.js';

describe('printer marks', () => {
  it('grows MediaBox/CropBox around the bleed, keeps TrimBox/BleedBox, draws in /All', async () => {
    const doc = await PDFDocument.create();
    const p = doc.addPage([255, 172]); // 85 × 55 mm + 3 mm bleed (8.5 pt)
    p.setBleedBox(0, 0, 255, 172); p.setTrimBox(8.5, 8.5, 238, 155);
    p.drawRectangle({ x: 0, y: 0, width: 255, height: 172 });
    // Illustrator writes Contents as one stream, not an array (pdf-lib's wrapContentStreams ignores that case)
    const arr = p.node.Contents() as PDFArray;
    p.node.set(PDFName.of('Contents'), arr.get(0));
    const f = join(mkdtempSync(join(tmpdir(), 'aia-marks-')), 'm.pdf');
    writeFileSync(f, await doc.save());
    await addPrinterMarks(f);
    const d = await PDFDocument.load(readFileSync(f));
    const q = d.getPage(0), m = MARK.margin;
    expect(q.getMediaBox()).toEqual({ x: -m, y: -m, width: 255 + 2 * m, height: 172 + 2 * m });
    expect(q.getCropBox()).toEqual(q.getMediaBox());
    expect(q.getTrimBox()).toEqual({ x: 8.5, y: 8.5, width: 238, height: 155 });
    expect(q.getBleedBox()).toEqual({ x: 0, y: 0, width: 255, height: 172 });
    const contents = q.node.Contents() as PDFArray;
    expect(contents.size()).toBe(3); // q, the art, Q + marks
    const last = d.context.lookup(contents.get(contents.size() - 1)) as PDFRawStream;
    const ops = inflateSync(Buffer.from(last.contents)).toString('latin1');
    expect(ops).toMatch(/\/CSReg CS 1 SCN/);
    expect(ops.match(/ l S/g)!.length).toBe(8 + 8); // 8 trim marks + 4 targets × 2 hairs
    expect(ops.match(/ re f/g)!.length).toBe(10); // colour bar
    const cs = q.node.Resources()!.lookup(PDFName.of('ColorSpace')) as any;
    expect(String(cs.lookup(PDFName.of('CSReg')).get(1))).toBe('/All');
  });
});

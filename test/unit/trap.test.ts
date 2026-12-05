// Trapping, the parts that need no Illustrator: what counts as pure or rich black (black_knockout, rich_black,
// path_ops black) and /Trapped in exported PDFs (Info dictionary and XMP agree).
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, PDFName } from 'pdf-lib';
import { setTrapped, pdfInfo } from '../../src/pdf.js';
import { loadRuntime } from './shim.mjs';

const XMP = '<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
  '<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Trapped>False</pdf:Trapped></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';

async function pdfLikeIllustrators(): Promise<string> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage([200, 100]);
  doc.context.trailerInfo.Info = doc.context.register(doc.context.obj({ Trapped: PDFName.of('False') }));
  const meta = doc.context.stream(Buffer.from(XMP, 'utf8'), { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(meta));
  const f = join(mkdtempSync(join(tmpdir(), 'aia-trap-')), 'x.pdf');
  writeFileSync(f, await doc.save({ useObjectStreams: false }));
  return f;
}

describe('/Trapped', () => {
  it('reads False as Illustrator writes it, sets True in Info and XMP', async () => {
    const f = await pdfLikeIllustrators();
    expect((await pdfInfo(f)).trapped).toBe('False');
    await setTrapped(f, true);
    expect((await pdfInfo(f)).trapped).toBe('True');
    const s = readFileSync(f).toString('latin1');
    expect(s).toContain('<pdf:Trapped>True</pdf:Trapped>');
    expect(s).not.toContain('<pdf:Trapped>False</pdf:Trapped>');
  });
});

describe('black kinds', () => {
  const { A } = loadRuntime();
  const cmyk = (c: number, m: number, y: number, k: number) => ({ typename: 'CMYKColor', cyan: c, magenta: m, yellow: y, black: k });
  it('100 K alone is pure; K >= 80 with >= 30 % C+M+Y is rich; others are not black', () => {
    expect(A.blackKind(cmyk(0, 0, 0, 100))).toBe('pure');
    expect(A.blackKind({ typename: 'GrayColor', gray: 100 })).toBe('pure');
    expect(A.blackKind(cmyk(60, 40, 40, 100))).toBe('rich');
    expect(A.blackKind(cmyk(30, 0, 0, 80))).toBe('rich');
    expect(A.blackKind(cmyk(10, 0, 0, 100))).toBe(null); // a hint of cyan: neither
    expect(A.blackKind(cmyk(0, 0, 0, 90))).toBe(null);
    expect(A.blackKind(cmyk(100, 80, 0, 40))).toBe(null);
    expect(A.blackKind({ typename: 'RGBColor', red: 0, green: 0, blue: 0 })).toBe(null);
    expect(A.blackKind(null)).toBe(null);
  });
});

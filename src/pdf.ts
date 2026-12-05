// PDF post-processing with pdf-lib: merge per-artboard PDFs, set TrimBox/BleedBox after a bleed export, measure boxes.
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFString, PDFArray, PDFDict, PDFHexString, PDFRef } from 'pdf-lib';
import { conditionId, type Icc } from './icc.js';
import type { Bleed } from './aifile.js';

export type Box = [number, number, number, number]; // x, y, w, h (PDF points, origin bottom-left)
export interface PageBoxes { media: Box; trim: Box; bleed: Box }

const box = (r: { x: number; y: number; width: number; height: number }): Box =>
  [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 1000) / 1000) as Box;

/** Append the pages of the other files to the first one (its catalog, incl. PDF/X OutputIntents, is kept). */
export async function mergePdfs(files: string[], out: string): Promise<void> {
  const first = await PDFDocument.load(readFileSync(files[0]), { updateMetadata: false });
  for (const f of files.slice(1)) {
    const src = await PDFDocument.load(readFileSync(f), { updateMetadata: false });
    const pages = await first.copyPages(src, src.getPageIndices());
    for (const p of pages) first.addPage(p);
  }
  writeFileSync(out, await first.save({ useObjectStreams: false, updateFieldAppearances: false }));
}

/**
 * Normalise the page boxes after an export where every artboard was grown by the bleed b.
 * Illustrator's TrimBox is the (grown) artboard; presets may add the DOCUMENT bleed around it (PDF/X-4 does).
 * Result: MediaBox = CropBox = BleedBox = grown artboard (artboard + b), TrimBox = original artboard.
 * Works whatever the document bleed is, known or not.
 */
export async function setBleedBoxes(file: string, b: Bleed): Promise<void> {
  const doc = await PDFDocument.load(readFileSync(file), { updateMetadata: false });
  for (const p of doc.getPages()) {
    const t = p.getTrimBox();
    p.setMediaBox(t.x, t.y, t.width, t.height);
    p.setCropBox(t.x, t.y, t.width, t.height);
    p.setBleedBox(t.x, t.y, t.width, t.height);
    p.setTrimBox(t.x + b.left, t.y + b.bottom, t.width - b.left - b.right, t.height - b.top - b.bottom);
  }
  writeFileSync(file, await doc.save({ useObjectStreams: false, updateFieldAppearances: false }));
}

/** Saddle-stitch printer spreads: reader pages 1..n (padded with blanks to a multiple of 4) placed two per sheet side
 * in imposition order (n|1, 2|n-1, n-2|3, …). Each page is cut at its trim on the spine side and keeps its bleed on the
 * outer sides; the sheet's TrimBox is the two trims, its BleedBox all of it. The catalog (PDF/X output intent) stays.
 * No creep (the printer adds it for thick booklets). */
export function saddleOrder(n: number): [number | null, number | null][] {
  const N = Math.ceil(n / 4) * 4, at = (i: number) => (i <= n ? i : null), out: [number | null, number | null][] = [];
  for (let i = 0; i < N / 2; i++) out.push(i % 2 === 0 ? [at(N - i), at(i + 1)] : [at(i + 1), at(N - i)]);
  return out;
}
export async function imposeSaddle(file: string): Promise<{ pages: number; blanks: number; sheets: number }> {
  const doc = await PDFDocument.load(readFileSync(file), { updateMetadata: false });
  const pages = doc.getPages(), n = pages.length;
  if (n < 2) throw new Error('saddle imposition needs at least 2 pages in one PDF (pages: "one_file").');
  const t = pages[0].getTrimBox(), b = pages[0].getBleedBox();
  const bl = t.x - b.x, br = b.x + b.width - (t.x + t.width), bb = t.y - b.y, bt = b.y + b.height - (t.y + t.height);
  const W = bl + 2 * t.width + br, H = b.height;
  const order = saddleOrder(n);
  const boxOf = (p: (typeof pages)[number], side: 'L' | 'R') => {
    const pt = p.getTrimBox(), pb = p.getBleedBox();
    return side === 'L' ? { left: pb.x, bottom: pb.y, right: pt.x + pt.width, top: pb.y + pb.height }
      : { left: pt.x, bottom: pb.y, right: pb.x + pb.width, top: pb.y + pb.height };
  };
  const sides: { L: number | null; R: number | null }[] = order.map(([L, R]) => ({ L, R }));
  for (const s of sides) {
    const sheet = doc.addPage([W, H]);
    sheet.setTrimBox(bl, bb, 2 * t.width, t.height); sheet.setBleedBox(0, 0, W, H);
    // an empty page (no Contents) can't be embedded: it stays blank
    if (s.L && pages[s.L - 1].node.Contents()) { const p = pages[s.L - 1], e = await doc.embedPage(p, boxOf(p, 'L')); sheet.drawPage(e, { x: 0, y: 0 }); }
    if (s.R && pages[s.R - 1].node.Contents()) { const p = pages[s.R - 1], e = await doc.embedPage(p, boxOf(p, 'R')); sheet.drawPage(e, { x: bl + t.width, y: 0 }); }
  }
  for (let i = 0; i < n; i++) doc.removePage(0);
  writeFileSync(file, await doc.save({ useObjectStreams: false, updateFieldAppearances: false }));
  return { pages: n, blanks: order.length * 2 - n, sheets: order.length / 2 };
}

/** Printer's marks outside the bleed (for printers who don't impose): trim marks and registration targets in the
 * Registration colour (Separation /All: every plate), a CMYK colour bar. MediaBox and CropBox grow around the BleedBox;
 * TrimBox and BleedBox stay. No page-info text: PDF/X wants every font embedded. */
export const MARK = { gap: 3, len: 18, margin: 30 };
export async function addPrinterMarks(file: string): Promise<void> {
  const doc = await PDFDocument.load(readFileSync(file), { updateMetadata: false });
  const ctx = doc.context, { gap, len, margin } = MARK;
  const allFn = ctx.obj({ FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: [1, 1, 1, 1], N: 1 });
  const reg = ctx.obj([PDFName.of('Separation'), PDFName.of('All'), PDFName.of('DeviceCMYK'), allFn]);
  const f = (n: number) => String(Math.round(n * 1000) / 1000);
  for (const p of doc.getPages()) {
    const t = p.getTrimBox(), b = p.getBleedBox();
    const L = b.x - margin, B = b.y - margin, W = b.width + 2 * margin, H = b.height + 2 * margin;
    p.setMediaBox(L, B, W, H); p.setCropBox(L, B, W, H);
    const ops: string[] = ['q', '/CSReg CS 1 SCN 0.25 w 0 J [] 0 d'];
    const line = (x1: number, y1: number, x2: number, y2: number) => ops.push(`${f(x1)} ${f(y1)} m ${f(x2)} ${f(y2)} l S`);
    const tx = [t.x, t.x + t.width], ty = [t.y, t.y + t.height], bx = [b.x, b.x + b.width], by = [b.y, b.y + b.height];
    // trim marks: at each trim edge, from gap outside the bleed outwards
    for (const y of ty) { line(bx[0] - gap, y, bx[0] - gap - len, y); line(bx[1] + gap, y, bx[1] + gap + len, y); }
    for (const x of tx) { line(x, by[0] - gap, x, by[0] - gap - len); line(x, by[1] + gap, x, by[1] + gap + len); }
    // registration targets: mid of each side
    const target = (cx: number, cy: number) => {
      const r = 4, k = r * 0.5523;
      ops.push(`${f(cx + r)} ${f(cy)} m ${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c ${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r)} ${f(cy)} c ${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c ${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r)} ${f(cy)} c S`);
      line(cx - 7, cy, cx + 7, cy); line(cx, cy - 7, cx, cy + 7);
    };
    const mid = gap + len / 2, cx = t.x + t.width / 2, cy = t.y + t.height / 2;
    target(cx, by[1] + mid); target(cx, by[0] - mid); target(bx[0] - mid, cy); target(bx[1] + mid, cy);
    // colour bar: bottom margin, right of the bottom target; solids, overprints, black tints
    const patches = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [1, 1, 0, 0], [1, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 0.75], [0, 0, 0, 0.5], [0, 0, 0, 0.25]];
    const s = 7, y0 = by[0] - gap - len / 2 - s / 2;
    let x0 = cx + 14;
    if (x0 + patches.length * s > bx[1] + gap) x0 = bx[0] - gap - len - 2 - patches.length * s >= L ? bx[0] - gap - len - 2 - patches.length * s : x0;
    ops.push('0 w');
    patches.forEach((c, i) => ops.push(`${c.map(f).join(' ')} k ${f(x0 + i * s)} ${f(y0)} ${s} ${s} re f`));
    ops.push('Q');
    const res = p.node.Resources() ?? ctx.obj({});
    if (!p.node.Resources()) p.node.set(PDFName.of('Resources'), res);
    let cs = res.lookup(PDFName.of('ColorSpace'));
    if (!(cs instanceof PDFDict)) { cs = ctx.obj({}); res.set(PDFName.of('ColorSpace'), cs); }
    (cs as PDFDict).set(PDFName.of('CSReg'), reg);
    const start = ctx.register(ctx.flateStream('q\n')), end = ctx.register(ctx.flateStream('Q\n' + ops.join('\n') + '\n'));
    // wrapContentStreams needs Contents as an array; Illustrator writes a single stream
    const cur = p.node.get(PDFName.of('Contents'));
    const arr = cur instanceof PDFArray ? cur : ctx.obj(cur ? [cur] : []);
    arr.insert(0, start); arr.push(end);
    p.node.set(PDFName.of('Contents'), arr);
  }
  writeFileSync(file, await doc.save({ useObjectStreams: false, updateFieldAppearances: false }));
}

/** Replace the PDF/X output intent with an ICC profile (0.4). The colour numbers are not converted: the intent tells
 * the printer which press condition the CMYK values were made for. */
export async function setOutputIntent(file: string, icc: Icc): Promise<void> {
  const doc = await PDFDocument.load(readFileSync(file), { updateMetadata: false });
  const bytes = readFileSync(icc.path);
  const n = icc.space === 'CMYK' ? 4 : icc.space === 'GRAY' ? 1 : 3;
  const profile = doc.context.register(doc.context.flateStream(bytes, { N: n }));
  const intent = doc.context.obj({
    Type: 'OutputIntent', S: 'GTS_PDFX',
    OutputConditionIdentifier: PDFString.of(conditionId(icc.name)), OutputCondition: PDFString.of(icc.name),
    RegistryName: PDFString.of('http://www.color.org'), Info: PDFString.of(icc.name), DestOutputProfile: profile,
  });
  doc.catalog.set(PDFName.of('OutputIntents'), doc.context.obj([intent]));
  writeFileSync(file, await doc.save({ useObjectStreams: false, updateFieldAppearances: false }));
}

/** Mark a PDF as trapped (or not): the Info dictionary's /Trapped and the XMP pdf:Trapped, which PDF/X wants to agree.
 * Illustrator writes False even when the document has traps. */
export async function setTrapped(file: string, trapped: boolean): Promise<void> {
  const doc = await PDFDocument.load(readFileSync(file), { updateMetadata: false });
  const v = trapped ? 'True' : 'False';
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  if (info instanceof PDFDict) info.set(PDFName.of('Trapped'), PDFName.of(v));
  const ref = doc.catalog.get(PDFName.of('Metadata'));
  const meta = ref ? doc.context.lookup(ref) : undefined;
  if (meta && 'getContents' in (meta as any) && !(meta as any).dict.get(PDFName.of('Filter'))) {
    const xml = Buffer.from((meta as any).getContents()).toString('utf8');
    let out = xml.replace(/<pdf:Trapped>[^<]*<\/pdf:Trapped>/, `<pdf:Trapped>${v}</pdf:Trapped>`).replace(/pdf:Trapped="[^"]*"/, `pdf:Trapped="${v}"`);
    if (out === xml && !/pdf:Trapped/.test(xml)) out = xml.replace(/(<rdf:Description[^>]*xmlns:pdf="[^"]*"[^>]*>)/, `$1<pdf:Trapped>${v}</pdf:Trapped>`);
    const stream = doc.context.stream(Buffer.from(out, 'utf8'), { Type: 'Metadata', Subtype: 'XML' });
    if (ref instanceof PDFRef) doc.context.assign(ref, stream); // same object: no stale copy left in the file
    else doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream));
  }
  writeFileSync(file, await doc.save({ useObjectStreams: false, updateFieldAppearances: false }));
}

/** The /Trapped value of a PDF (Info dictionary), or null. */
function trappedOf(doc: PDFDocument): string | null {
  try {
    const info = doc.context.lookup(doc.context.trailerInfo.Info);
    const t = info instanceof PDFDict ? info.get(PDFName.of('Trapped')) : undefined;
    return t ? String(t).replace(/^\//, '') : null;
  } catch { return null; }
}

function outputIntentOf(doc: PDFDocument): string | null {
  const arr = doc.catalog.lookupMaybe(PDFName.of('OutputIntents'), PDFArray);
  const d = arr?.size() ? arr.lookupMaybe(0, PDFDict) : undefined;
  if (!d) return null;
  for (const k of ['Info', 'OutputCondition', 'OutputConditionIdentifier']) {
    const v = d.get(PDFName.of(k));
    if (v instanceof PDFString || v instanceof PDFHexString) { const t = v.decodeText().trim(); if (t) return t; }
  }
  return null;
}

export async function pdfInfo(file: string): Promise<{ pages: number; version: string; pdfx: string | null; output_intent: string | null; trapped: string | null; boxes: PageBoxes[] }> {
  const bytes = readFileSync(file);
  const s = bytes.subarray(0, Math.min(bytes.length, 4_000_000)).toString('latin1');
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return {
    pages: doc.getPageCount(),
    version: s.slice(5, 8),
    pdfx: /GTS_PDFXVersion\s*\(([^)]*)\)/.exec(s)?.[1] ?? /GTS_PDFXVersion>([^<]*)</.exec(s)?.[1] ?? null,
    output_intent: outputIntentOf(doc),
    trapped: trappedOf(doc),
    boxes: doc.getPages().map((p) => ({ media: box(p.getMediaBox()), trim: box(p.getTrimBox()), bleed: box(p.getBleedBox()) })),
  };
}

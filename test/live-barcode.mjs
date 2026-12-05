#!/usr/bin/env node
// Live checks for the barcode recipe and preflight `barcode` (needs a running Illustrator; works only in a document it
// creates): QR (two versions), EAN-13 and UPC-A drawn as vectors, exported as PNG and read back by Apple Vision (macOS
// with swift; skipped elsewhere); preflight warns on a magenta QR, a QR with modules under 0.33 mm and an EAN under
// magnification 0.8, and stays quiet on the good ones.
//   npm run build && node test/live-barcode.mjs   (SHOW=1 prints the findings)
import { mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, assert } from './live-lib.mjs';

const dir = mkdtempSync(join(tmpdir(), 'aia-live-barcode-'));
const { call, done } = await connect('aia-live-barcode');
const code = (args) => call('run_script', { recipe: 'barcode', args: [args] });

await call('documents', { action: 'new', width: 200, height: 120, units: 'mm', title: 'aia-barcode' });
const good = [
  { type: 'qr', data: 'https://example.com/chandelier', x: 10, y: 10, size: 25 },
  { type: 'qr', data: 'Привіт, Chandelier! ' + 'x'.repeat(80), ecc: 'Q', x: 45, y: 10, size: 35 },
  { type: 'ean13', data: '400638133393', x: 90, y: 10 },
  { type: 'upca', data: '03600029145', x: 90, y: 50, size: 1.2 },
];
for (const g of good) await code(g);

// ── read back: export PNG, decode with Vision ──
let swift = true;
try { execFileSync('swift', ['--version'], { stdio: 'ignore' }); } catch { swift = false; }
if (process.platform === 'darwin' && swift) {
  await call('export', { format: 'png', path: join(dir, 'codes.png'), dpi: 300, background: 'white' });
  writeFileSync(join(dir, 'decode.swift'), `import Vision
import AppKit
let img = NSImage(contentsOfFile: CommandLine.arguments[1])!
let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil)!
let req = VNDetectBarcodesRequest()
try! VNImageRequestHandler(cgImage: cg).perform([req])
for r in req.results ?? [] { print(r.payloadStringValue ?? "?") }
`);
  const found = execFileSync('swift', [join(dir, 'decode.swift'), join(dir, 'codes.png')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n');
  if (process.env.SHOW) console.log('decoded', found);
  for (const want of ['https://example.com/chandelier', good[1].data, '4006381333931', '0036000291452'])
    assert(found.includes(want), 'scanned ' + want + ' (got ' + JSON.stringify(found) + ')');
} else console.log('skip: decoding needs macOS with swift');

await call('preflight', {}, { check: (v) => {
  if (process.env.SHOW) console.log('barcode', JSON.stringify(v.checks.barcode ?? null));
  assert(!v.checks.barcode, 'good codes pass ' + JSON.stringify(v.checks.barcode ?? null));
} });

// ── bad ones ──
await code({ type: 'qr', data: 'https://example.com/magenta', x: 140, y: 10, size: 20, color: 'cmyk(0,100,0,0)', name: 'qr magenta' });
await code({ type: 'qr', data: 'https://example.com/a-rather-long-address/that-needs-a-bigger-code?ref=print', x: 140, y: 40, size: 10, name: 'qr tiny' });
await code({ type: 'ean13', data: '400638133393', x: 140, y: 60, name: 'barcode small' });
await call('transform_items', { refs: 'name:barcode small', scale: 70 });
await call('preflight', {}, { check: (v) => {
  const c = v.checks.barcode, d = JSON.stringify(c ?? null);
  if (process.env.SHOW) console.log('barcode', d);
  assert(c?.count === 3, 'three bad codes ' + d);
  assert(/qr magenta[^}]*red light/.test(d), 'magenta bars ' + d);
  assert(/qr tiny[^}]*module 0\.\d+ mm/.test(d), 'tiny modules ' + d);
  assert(/barcode small[^}]*magnification 0\.7/.test(d), 'EAN at 70 % ' + d);
} });

await call('documents', { action: 'close', discard: true });
await done();

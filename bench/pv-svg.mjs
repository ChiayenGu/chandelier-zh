// PerfectVector benchmark metrics for any SVG (bench/pv-bench.mjs): resvg render at the input size, pixel match
// against the clean original, anchors / elements / fill colours counted the way their figures.json says
// ("one per segment end, closing duplicates removed; circles and ellipses 4, rectangles 4, rounded rectangles 8").
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

/** SVG file → { w, h, rgb } at width w, composited over white */
export function renderSvg(file, w) {
  const r = new Resvg(readFileSync(file), { fitTo: { mode: 'width', value: w }, background: 'white' }).render();
  const n = r.width * r.height, px = r.pixels, rgb = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = px[i * 4 + 3] / 255;
    for (let k = 0; k < 3; k++) rgb[i * 3 + k] = Math.round(px[i * 4 + k] * a + 255 * (1 - a));
  }
  return { w: r.width, h: r.height, rgb };
}

/** share (%) of pixels within 32/255 in every RGB channel */
export function match(a, b) {
  if (a.w !== b.w || a.h !== b.h) throw new Error(`size ${a.w}×${a.h} vs ${b.w}×${b.h}`);
  let ok = 0;
  const n = a.w * a.h;
  for (let i = 0; i < n; i++) {
    const j = i * 3;
    if (Math.abs(a.rgb[j] - b.rgb[j]) <= 32 && Math.abs(a.rgb[j + 1] - b.rgb[j + 1]) <= 32 && Math.abs(a.rgb[j + 2] - b.rgb[j + 2]) <= 32) ok++;
  }
  return 100 * ok / n;
}

const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** anchors of one path's d: per subpath its points (segment ends + start), the closing duplicate removed */
export function pathAnchors(d) {
  const toks = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, pts = 0, total = 0, open = false;
  const close = (closed) => {
    if (!open) return;
    // a closed subpath whose last segment already ends on its start: that end is the start anchor
    if (closed && Math.abs(x - sx) < 1e-6 && Math.abs(y - sy) < 1e-6 && pts > 1) pts--;
    total += pts; pts = 0; open = false;
  };
  const num = () => +toks[i++];
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    else if (!cmd) { i++; continue; }
    const C = cmd.toUpperCase(), rel = cmd !== C;
    if (C === 'Z') { close(true); x = sx; y = sy; if (/[a-zA-Z]/.test(toks[i] ?? 'M')) continue; cmd = rel ? 'm' : 'M'; continue; }
    if (i + ARGS[C] > toks.length) break;
    if (C === 'M') {
      close(false);
      x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); sx = x; sy = y; pts = 1; open = true;
      cmd = rel ? 'l' : 'L';
      continue;
    }
    const a = [];
    for (let k = 0; k < ARGS[C]; k++) a.push(num());
    if (C === 'H') x = (rel ? x : 0) + a[0];
    else if (C === 'V') y = (rel ? y : 0) + a[0];
    else { x = (rel ? x : 0) + a[a.length - 2]; y = (rel ? y : 0) + a[a.length - 1]; }
    pts++;
  }
  close(false);
  return total;
}

const attr = (tag, n) => { const m = tag.match(new RegExp(`\\s${n}="([^"]*)"`)); return m ? m[1] : undefined; };

/** { anchors, elements, fillColors, bytes } of an SVG file */
export function svgStats(file) {
  const src = readFileSync(file, 'utf8');
  let anchors = 0, elements = 0;
  const fills = new Set(), inherited = ['#000000']; // fill inherits through <g>; SVG's initial fill is black
  const fillOf = (tag) => attr(tag, 'fill') ?? (attr(tag, 'style') ?? '').match(/fill:\s*([^;]+)/)?.[1];
  let hidden = 0; // inside <clipPath>, <defs>, <mask>, <symbol>, <pattern>: not drawn, not counted
  for (const m of src.matchAll(/<(\/?)(path|circle|ellipse|rect|polygon|polyline|line|g|clipPath|defs|mask|symbol|pattern)\b[^>]*>/g)) {
    const tag = m[0], kind = m[2];
    if (/^(clipPath|defs|mask|symbol|pattern)$/.test(kind)) { if (!tag.endsWith('/>')) hidden += m[1] ? -1 : 1; continue; }
    if (hidden > 0) continue;
    if (kind === 'g') {
      if (m[1]) inherited.pop();
      else if (!tag.endsWith('/>')) inherited.push(fillOf(tag) ?? inherited[inherited.length - 1]);
      continue;
    }
    if (m[1]) continue;
    elements++;
    if (kind === 'path') anchors += pathAnchors(attr(tag, 'd') ?? '');
    else if (kind === 'circle' || kind === 'ellipse') anchors += 4;
    else if (kind === 'rect') anchors += +(attr(tag, 'rx') ?? attr(tag, 'ry') ?? 0) > 0 ? 8 : 4;
    else if (kind === 'line') anchors += 2;
    else anchors += ((attr(tag, 'points') ?? '').match(/[-+]?(?:\d+\.?\d*|\.\d+)/g) ?? []).length / 2;
    const f = (fillOf(tag) ?? inherited[inherited.length - 1]).trim().toLowerCase();
    if (f !== 'none') fills.add(f);
  }
  return { anchors, elements, fillColors: fills.size, bytes: Buffer.byteLength(src) };
}

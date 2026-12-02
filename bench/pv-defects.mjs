// Defect count for a traced SVG (roadmap "Visual defects the pixel metric hides", 2026-11-29): the pixel match of
// bench/pv-bench.mjs counts pixels, so a few kinks, spurs and specks cost almost nothing there while the eye finds them
// at once. These counts make a fix measurable, and score any SVG the same way (ours, PerfectVector's, VTracer's).
//
//   kinks    joints whose direction turns 12°–60° with both neighbouring segments longer than 1.5 px: neither a smooth
//            joint nor a corner a designer draws (steps at junctions, pieces meeting at an angle)
//   spurs    joints that turn back by 150° or more with a neighbouring segment shorter than 4 px (needles, one-pixel
//            spikes at three-way junctions)
//   specks   filled subpaths with area under 9 px² (a 3 × 3 square)
//   slivers  filled subpaths of 9 px² or more whose mean width (2 × area / perimeter) is under 1.5 px and that are not
//            a stroke the image has (a sliver between two neighbours, a broken thin line)
//   blobs    places where the render misses the clean original (32/255 in a channel) by a patch 2 × 2 px or thicker and
//            6 px² or larger, after a 2 × 2 opening that drops the one-pixel halo along every edge: steps, wobbles and
//            gaps the eye sees, counted once each
//   own path on top (2026-12-02): the same counts with joints, specks and slivers only where their own path is on top
//            nearby (topIds: every element drawn one flat colour); `shown` alone counts a joint of a lower stacked path
//            that lies on the edge of the shape covering it
//
// A joint or a small subpath counts only where the render shows an edge within 2 px (one hidden under shapes stacked
// above it is no defect). Geometry works on the paths' own coordinates (both ours and PerfectVector's are in image pixels; arcs are converted
// to cubics). Elements inside <clipPath>, <defs>, <mask>, <symbol>, <pattern> are skipped; rect, circle and ellipse
// count as clean shapes.
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** endpoint arc → cubics (SVG implementation notes F.6) */
function arcToCubics(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
  if (!rx || !ry) return [[[x1, y1], [x1, y1], [x2, y2], [x2, y2]]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const r = (phi * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = cs * dx + sn * dy, yp = -sn * dx + cs * dy;
  const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * yp) / ry, cyp = (-k * ry * xp) / rx;
  const cx = cs * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI;
  if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2))), d = dt / n, out = [];
  const pt = (t) => [cx + rx * Math.cos(t) * cs - ry * Math.sin(t) * sn, cy + rx * Math.cos(t) * sn + ry * Math.sin(t) * cs];
  const dv = (t) => [-rx * Math.sin(t) * cs - ry * Math.cos(t) * sn, -rx * Math.sin(t) * sn + ry * Math.cos(t) * cs];
  const h = (4 / 3) * Math.tan(d / 4);
  for (let i = 0; i < n; i++) {
    const a = t1 + i * d, b = a + d, p0 = pt(a), p3 = pt(b), d0 = dv(a), d3 = dv(b);
    out.push([p0, [p0[0] + h * d0[0], p0[1] + h * d0[1]], [p3[0] - h * d3[0], p3[1] - h * d3[1]], p3]);
  }
  out[0][0] = [x1, y1]; out[out.length - 1][3] = [x2, y2];
  return out;
}

/** path data → subpaths, each { segs: [p0, c1, c2, p3][], closed } in absolute coordinates */
export function parsePath(d) {
  const toks = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const subs = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cur = null, lc = null, lq = null;
  const num = () => +toks[i++];
  const line = (nx, ny) => { cur.segs.push([[x, y], [x, y], [nx, ny], [nx, ny]]); x = nx; y = ny; };
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    else if (!cmd) { i++; continue; }
    const C = cmd.toUpperCase(), rel = cmd !== C, ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') {
      if (cur) { if (Math.hypot(x - sx, y - sy) > 1e-6) line(sx, sy); cur.closed = true; }
      x = sx; y = sy; lc = lq = null; cur = null;
      continue;
    }
    if (i + ARGS[C] > toks.length) break;
    const a = [];
    for (let k = 0; k < ARGS[C]; k++) a.push(num());
    if (C === 'M') {
      x = ox + a[0]; y = oy + a[1]; sx = x; sy = y; cur = { segs: [], closed: false }; subs.push(cur);
      cmd = rel ? 'l' : 'L'; lc = lq = null;
      continue;
    }
    if (!cur) { cur = { segs: [], closed: false }; subs.push(cur); sx = x; sy = y; }
    let nlc = null, nlq = null;
    if (C === 'L') line(ox + a[0], oy + a[1]);
    else if (C === 'H') line(ox + a[0], y);
    else if (C === 'V') line(x, oy + a[0]);
    else if (C === 'C' || C === 'S') {
      const c1 = C === 'C' ? [ox + a[0], oy + a[1]] : lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y];
      const c2 = C === 'C' ? [ox + a[2], oy + a[3]] : [ox + a[0], oy + a[1]], p = C === 'C' ? [ox + a[4], oy + a[5]] : [ox + a[2], oy + a[3]];
      cur.segs.push([[x, y], c1, c2, p]); nlc = c2; x = p[0]; y = p[1];
    } else if (C === 'Q' || C === 'T') {
      const q = C === 'Q' ? [ox + a[0], oy + a[1]] : lq ? [2 * x - lq[0], 2 * y - lq[1]] : [x, y], p = C === 'Q' ? [ox + a[2], oy + a[3]] : [ox + a[0], oy + a[1]];
      cur.segs.push([[x, y], [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)], [p[0] + (2 / 3) * (q[0] - p[0]), p[1] + (2 / 3) * (q[1] - p[1])], p]); nlq = q; x = p[0]; y = p[1];
    } else if (C === 'A') {
      const nx = ox + a[5], ny = oy + a[6];
      if (Math.hypot(nx - x, ny - y) > 1e-9) cur.segs.push(...arcToCubics(x, y, a[0], a[1], a[2], a[3] ? 1 : 0, a[4] ? 1 : 0, nx, ny));
      x = nx; y = ny;
    }
    lc = nlc; lq = nlq;
  }
  return subs.filter((s) => s.segs.length);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const hyp = (a) => Math.hypot(a[0], a[1]);
/** direction leaving a segment's start / arriving at its end (a degenerate handle falls back to the next point) */
const outDir = (c) => { for (const q of [c[1], c[2], c[3]]) { const v = sub(q, c[0]); if (hyp(v) > 1e-6) return v; } return null; };
const inDir = (c) => { for (const q of [c[2], c[1], c[0]]) { const v = sub(c[3], q); if (hyp(v) > 1e-6) return v; } return null; };
const bez = (c, t) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * c[0][k] + 3 * u * u * t * c[1][k] + 3 * u * t * t * c[2][k] + t * t * t * c[3][k]); };
function segLen(c) { let L = 0, p = c[0]; for (let i = 1; i <= 8; i++) { const q = bez(c, i / 8); L += hyp(sub(q, p)); p = q; } return L; }
function areaPerim(segs) {
  let A = 0, P = 0;
  for (const c of segs) {
    let p = c[0];
    for (let i = 1; i <= 8; i++) { const q = bez(c, i / 8); A += p[0] * q[1] - q[0] * p[1]; P += hyp(sub(q, p)); p = q; }
  }
  return { area: Math.abs(A) / 2, perim: P };
}

/** geometric counts of one SVG source */
/** Which element is on top at each pixel (2026-12-02): the SVG drawn by resvg with every element one flat colour of its
 * own (gradients, opacity and blending off, no anti-aliasing) → Int32Array of element indices in document order (the
 * order ELEMENT matches them), −1 for none. `shown` sees that some edge is near a joint, not whose: in a stacked SVG a
 * lower path's joint under the shapes above it sits on their edges */
const ELEMENT = /<(path|rect|circle|ellipse|polygon|polyline|line)\b([^>]*?)(\/?)>/g;
export function topIds(src, w) {
  let k = 0;
  const flat = src
    .replace(/<svg\b/, '<svg shape-rendering="crispEdges"')
    .replace(ELEMENT, (m, tag, attrs, sl) => {
      const id = ++k, col = `#${(id & 255).toString(16).padStart(2, '0')}${((id >> 8) & 255).toString(16).padStart(2, '0')}01`;
      const stroked = /\sstroke="(?!none)[^"]+"/.test(attrs), filled = !/\sfill="none"/.test(attrs);
      const rest = attrs.replace(/\s(fill|stroke|style|opacity|fill-opacity|stroke-opacity|mix-blend-mode)="[^"]*"/g, '');
      return `<${tag}${rest} fill="${filled ? col : 'none'}"${stroked ? ` stroke="${col}"` : ''}${sl}>`;
    });
  const r = new Resvg(flat, { fitTo: { mode: 'width', value: w }, background: 'white', shapeRendering: 0 }).render();
  const n = r.width * r.height, px = r.pixels, ids = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) if (px[i * 4 + 3] === 255 && px[i * 4 + 2] === 1) ids[i] = px[i * 4] + (px[i * 4 + 1] << 8) - 1;
  return { w: r.width, h: r.height, ids };
}

/** sink (optional array): each counted kink / spur as { kind, at, deg, la, lb, el } */
export function geometryDefects(src, render, top, sink) {
  // a joint hidden under shapes stacked above it is no defect: it counts only where the render shows an edge near it
  const shown = (q) => {
    if (!render) return true;
    const { w, h, rgb } = render, x0 = Math.round(q[0]), y0 = Math.round(q[1]);
    let lo = [255, 255, 255], hi = [0, 0, 0];
    for (let y = y0 - 2; y <= y0 + 1; y++) for (let x = x0 - 2; x <= x0 + 1; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      for (let k = 0; k < 3; k++) { const v = rgb[(y * w + x) * 3 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
    }
    return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) >= 24;
  };
  // with `top`: the joint's own path is on top within that window too
  const own = (q, id) => {
    if (!top) return true;
    const x0 = Math.round(q[0]), y0 = Math.round(q[1]);
    for (let y = y0 - 2; y <= y0 + 1; y++) for (let x = x0 - 2; x <= x0 + 1; x++) if (x >= 0 && y >= 0 && x < top.w && y < top.h && top.ids[y * top.w + x] === id) return true;
    return false;
  };
  const elIndex = new Map();
  { let k = 0; for (const m of src.matchAll(ELEMENT)) elIndex.set(m.index, k++); }
  const out = { kinks: 0, spurs: 0, specks: 0, slivers: 0 };
  let hidden = 0;
  for (const m of src.matchAll(/<(\/?)(path|clipPath|defs|mask|symbol|pattern)\b[^>]*>/g)) {
    const tag = m[0], kind = m[2], el = elIndex.get(m.index);
    if (kind !== 'path') { if (!tag.endsWith('/>')) hidden += m[1] ? -1 : 1; continue; }
    if (hidden > 0 || m[1]) continue;
    const d = tag.match(/\sd="([^"]*)"/)?.[1] ?? '';
    const filled = !/\sfill="none"/.test(tag);
    for (const s of parsePath(d)) {
      const segs = s.segs, n = segs.length, L = segs.map(segLen);
      const joints = s.closed ? n : n - 1;
      for (let j = 0; j < joints; j++) {
        const a = segs[j], b = segs[(j + 1) % n], u = inDir(a), v = outDir(b);
        if (!u || !v) continue;
        const cos = (u[0] * v[0] + u[1] * v[1]) / (hyp(u) * hyp(v)), deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
        const la = L[j], lb = L[(j + 1) % n];
        if (deg < 12 || !shown(a[3]) || !own(a[3], el)) continue;
        if (deg >= 150 && Math.min(la, lb) < 4) { out.spurs++; sink?.push({ kind: 'spur', at: a[3], deg, la, lb, el }); }
        else if (deg >= 12 && deg <= 60 && la > 1.5 && lb > 1.5) { out.kinks++; sink?.push({ kind: 'kink', at: a[3], deg, la, lb, el }); }
      }
      if (!filled || !s.closed) continue;
      const { area, perim } = areaPerim(segs);
      if (!segs.some((c) => shown(c[0]) && own(c[0], el))) continue;
      if (area < 9) out.specks++;
      else if (perim > 0 && (2 * area) / perim < 1.5) out.slivers++;
    }
  }
  return out;
}

/** error patches of a render against the clean original (both { w, h, rgb }) */
export function blobDefects(a, b) {
  const { w, h } = a, n = w * h, bad = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 3;
    if (Math.abs(a.rgb[j] - b.rgb[j]) > 32 || Math.abs(a.rgb[j + 1] - b.rgb[j + 1]) > 32 || Math.abs(a.rgb[j + 2] - b.rgb[j + 2]) > 32) bad[i] = 1;
  }
  // 2 × 2 opening: keep a bad pixel only when it lies in some fully bad 2 × 2 square
  const core = new Uint8Array(n), keep = new Uint8Array(n);
  for (let y = 0; y + 1 < h; y++) for (let x = 0; x + 1 < w; x++) { const i = y * w + x; if (bad[i] && bad[i + 1] && bad[i + w] && bad[i + w + 1]) core[i] = 1; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (core[i] || (x && core[i - 1]) || (y && core[i - w]) || (x && y && core[i - w - 1])) keep[i] = 1;
  }
  let blobs = 0, area = 0;
  const stack = [];
  for (let s = 0; s < n; s++) {
    if (keep[s] !== 1) continue;
    let k = 0;
    keep[s] = 2; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      k++;
      for (const j of [x ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && keep[j] === 1) { keep[j] = 2; stack.push(j); }
    }
    if (k >= 6) { blobs++; area += k; }
  }
  return { blobs, blobArea: area };
}

/** every count for one SVG file; render = its raster, ref = the clean original */
export function defects(file, render, ref) {
  const src = readFileSync(file, 'utf8'), g = geometryDefects(src, render), v = geometryDefects(src, render, topIds(src, render.w));
  const r = blobDefects(render, ref);
  return { ...g, ...r, total: g.kinks + g.spurs + g.specks + g.slivers + r.blobs, own: { ...v, total: v.kinks + v.spurs + v.specks + v.slivers + r.blobs } };
}

/** Error patches by cause (2026-12-02, roadmap 0.8 step 1). Each blob (as blobDefects finds them) gets one cause, tried
 * in this order:
 *   input     on half its pixels or more the JPEG input (3 × 3 mean) shows what we drew and misses the clean original:
 *             we followed the input faithfully (a blurred edge, between both, counts for neither)
 *   missing   the clean original shows a colour the render has nowhere within 3 px (a thin line, a small part lost)
 *   extra     the render shows a colour the clean original has nowhere within 3 px (a shape that should not be there)
 *   junction  three or more colours of the clean original meet in or round it (a wedge at a three-way junction)
 *   edge      the right colours shifted across one edge, the patch at most 4 px thick (an edge 1–2 px off)
 *   bulge     the same, thicker (a curve that cuts a corner or bulges out)
 *   ink       the rest: the right shape, a wrong colour
 * Returns per cause { n, area } and the largest patches with their box. */
export function blobCauses(render, ref, input) {
  const { w, h } = render, n = w * h;
  const off = (a, i, b, j) => Math.abs(a[i] - b[j]) > 32 || Math.abs(a[i + 1] - b[j + 1]) > 32 || Math.abs(a[i + 2] - b[j + 2]) > 32;
  const bad = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (off(render.rgb, i * 3, ref.rgb, i * 3)) bad[i] = 1;
  const core = new Uint8Array(n), keep = new Uint8Array(n);
  for (let y = 0; y + 1 < h; y++) for (let x = 0; x + 1 < w; x++) { const i = y * w + x; if (bad[i] && bad[i + 1] && bad[i + w] && bad[i + w + 1]) core[i] = 1; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (core[i] || (x && core[i - 1]) || (y && core[i - w]) || (x && y && core[i - w - 1])) keep[i] = 1; }
  // input, smoothed 3 × 3 (JPEG noise is not the point)
  let jm = null;
  if (input) {
    jm = new Float32Array(n * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s0 = 0, s1 = 0, s2 = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const k = (yy * w + xx) * 3; s0 += input.rgb[k]; s1 += input.rgb[k + 1]; s2 += input.rgb[k + 2]; c++; }
      const k = (y * w + x) * 3; jm[k] = s0 / c; jm[k + 1] = s1 / c; jm[k + 2] = s2 / c;
    }
  }
  /** does img have a colour within 32 of (other, i) within r px of pixel p */
  const near = (img, other, p, r = 3) => {
    const x0 = p % w, y0 = (p / w) | 0, i = p * 3;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      if (!off(img.rgb, (y * w + x) * 3, other.rgb, i)) return true;
    }
    return false;
  };
  const kinds = ['input', 'missing', 'extra', 'junction', 'edge', 'bulge', 'ink'], out = {};
  for (const k of kinds) out[k] = { n: 0, area: 0 };
  const list = [], stack = [], seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (keep[s] !== 1 || seen[s]) continue;
    const px = [];
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      px.push(i);
      for (const j of [x ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && keep[j] === 1 && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    if (px.length < 6) continue;
    let kind;
    const share = (f) => px.filter(f).length / px.length;
    // the input shows what we drew, not what the clean original has (a blurred edge, between both, counts for neither)
    const jOff = (i, img) => Math.abs(jm[i * 3] - img.rgb[i * 3]) > 32 || Math.abs(jm[i * 3 + 1] - img.rgb[i * 3 + 1]) > 32 || Math.abs(jm[i * 3 + 2] - img.rgb[i * 3 + 2]) > 32;
    if (jm && share((i) => jOff(i, ref) && !jOff(i, render)) >= 0.5) kind = 'input';
    else if (share((i) => !near(render, ref, i)) >= 0.3) kind = 'missing';
    else if (share((i) => !near(ref, render, i)) >= 0.3) kind = 'extra';
    else {
      // colours of the clean original in and 2 px round the patch: clusters (32 per channel) with ≥ 5 % of its flat pixels
      const inSet = new Set(px), ring = new Set();
      for (const i of px) { const x0 = i % w, y0 = (i / w) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = x0 + dx, y = y0 + dy; if (x >= 0 && y >= 0 && x < w && y < h) ring.add(y * w + x); } }
      // flat pixels only (all four neighbours within 16): an anti-aliased edge's mix is not a third colour
      const flat = (i) => { const x = i % w; for (const j of [x ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i - w, i + w]) { if (j < 0 || j >= n) continue; for (let c = 0; c < 3; c++) if (Math.abs(ref.rgb[j * 3 + c] - ref.rgb[i * 3 + c]) > 16) return false; } return true; };
      const cl = [];
      for (const i of ring) {
        if (!flat(i)) continue;
        const k = i * 3; let c = cl.find((q) => Math.abs(q.r - ref.rgb[k]) <= 32 && Math.abs(q.g - ref.rgb[k + 1]) <= 32 && Math.abs(q.b - ref.rgb[k + 2]) <= 32);
        if (!c) cl.push((c = { r: ref.rgb[k], g: ref.rgb[k + 1], b: ref.rgb[k + 2], n: 0 }));
        c.n++;
      }
      const nFlat = cl.reduce((a, q) => a + q.n, 0), colours = cl.filter((q) => q.n >= Math.max(3, nFlat * 0.05)).length;
      // thickness: 4-neighbour erosions until nothing is left
      let cur = inSet, t = 0;
      while (cur.size) { const nx = new Set(); for (const i of cur) { const x = i % w; if (x && cur.has(i - 1) && x + 1 < w && cur.has(i + 1) && cur.has(i - w) && cur.has(i + w)) nx.add(i); } cur = nx; t++; }
      // the render shows what the clean original shows close by (a shift), or another colour where both are flat
      const shifted = share((i) => near(ref, render, i, 2)) >= 0.7;
      kind = colours >= 3 ? 'junction' : shifted ? (2 * t <= 4 ? 'edge' : 'bulge') : 'ink';
    }
    out[kind].n++; out[kind].area += px.length;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (const i of px) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    list.push({ kind, area: px.length, box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1] });
  }
  return { causes: out, largest: list.sort((a, b) => b.area - a.area).slice(0, 12) };
}

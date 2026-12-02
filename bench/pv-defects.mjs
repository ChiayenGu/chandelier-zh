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
//
// A joint or a small subpath counts only where the render shows an edge within 2 px (one hidden under shapes stacked
// above it is no defect). Geometry works on the paths' own coordinates (both ours and PerfectVector's are in image pixels; arcs are converted
// to cubics). Elements inside <clipPath>, <defs>, <mask>, <symbol>, <pattern> are skipped; rect, circle and ellipse
// count as clean shapes.
import { readFileSync } from 'node:fs';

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
export function geometryDefects(src, render) {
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
  const out = { kinks: 0, spurs: 0, specks: 0, slivers: 0 };
  let hidden = 0;
  for (const m of src.matchAll(/<(\/?)(path|clipPath|defs|mask|symbol|pattern)\b[^>]*>/g)) {
    const tag = m[0], kind = m[2];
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
        if (deg < 12 || !shown(a[3])) continue;
        if (deg >= 150 && Math.min(la, lb) < 4) out.spurs++;
        else if (deg >= 12 && deg <= 60 && la > 1.5 && lb > 1.5) out.kinks++;
      }
      if (!filled || !s.closed) continue;
      const { area, perim } = areaPerim(segs);
      if (!segs.some((c) => shown(c[0]))) continue;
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
  const g = geometryDefects(readFileSync(file, 'utf8'), render);
  const r = blobDefects(render, ref);
  return { ...g, ...r, total: g.kinks + g.spurs + g.specks + g.slivers + r.blobs };
}

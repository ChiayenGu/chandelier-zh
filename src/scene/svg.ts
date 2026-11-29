// scene → SVG without Illustrator: the shapes exactly as our renderer draws them (cubic outlines, even-odd holes,
// linear ramps, multiply layers), in work pixels; the background is the scene's own lowest region (no extra rect,
// so anchors and colours count only what the build writes). Used by bench/pv-bench.mjs to score `scene` with the
// renderer and metrics PerfectVector's public benchmark uses (resvg; anchors = segment ends).
import type { Seg } from '../fitcurve.js';
import type { RShape } from './raster.js';
import type { Scene } from './types.js';
import { renderShapes } from './analyze.js';

const n = (v: number) => String(Math.round(v * 100) / 100);
const hex = (c: number[]) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** closed loops → path data: one M per loop, one C per segment (a straight segment as L), Z closing on the start */
export function loopsD(loops: Seg[][]): string {
  let d = '';
  for (const l of loops) {
    if (!l.length) continue;
    d += `M${n(l[0][0][0])},${n(l[0][0][1])}`;
    for (const [p0, c1, c2, p3] of l) {
      const straight = c1[0] === p0[0] && c1[1] === p0[1] && c2[0] === p3[0] && c2[1] === p3[1];
      d += straight ? ` L${n(p3[0])},${n(p3[1])}` : ` C${n(c1[0])},${n(c1[1])} ${n(c2[0])},${n(c2[1])} ${n(p3[0])},${n(p3[1])}`;
    }
    d += ' Z';
  }
  return d;
}

export function shapesSvg(shapes: RShape[], w: number, h: number): string {
  const defs: string[] = [], body: string[] = [];
  shapes.forEach((sh, i) => {
    const d = loopsD(sh.loops);
    if (!d) return;
    let fill = hex(sh.rgb);
    if (sh.grad) {
      const g = sh.grad, id = `g${i}`;
      defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(g.cx + g.ux * g.t0)}" y1="${n(g.cy + g.uy * g.t0)}" x2="${n(g.cx + g.ux * g.t1)}" y2="${n(g.cy + g.uy * g.t1)}"><stop offset="0" stop-color="${hex(g.c0)}"/><stop offset="1" stop-color="${hex(g.c1)}"/></linearGradient>`);
      fill = `url(#${id})`;
    }
    if (sh.stroke) {
      // a centreline stroke, as the build writes it (butt caps, mitred)
      const st = sh.stroke, c0 = st.segs[0][0];
      const sd = `M${n(c0[0])},${n(c0[1])}` + st.segs.map(([, c1, c2, p3]) => ` C${n(c1[0])},${n(c1[1])} ${n(c2[0])},${n(c2[1])} ${n(p3[0])},${n(p3[1])}`).join('') + (st.closed ? ' Z' : '');
      body.push(`<path d="${sd}" fill="none" stroke="${fill}" stroke-width="${n(st.width)}" stroke-linecap="butt" stroke-linejoin="miter"/>`);
      return;
    }
    body.push(`<path d="${d}" fill="${fill}"${sh.evenodd ? ' fill-rule="evenodd"' : ''}${sh.blend === 'multiply' ? ' style="mix-blend-mode:multiply"' : ''}/>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body.join('')}</svg>`;
}

/** the analysed scene as SVG (work pixels) */
export function sceneSvg(s: Scene): string {
  return shapesSvg(renderShapes(s), s.work.w, s.work.h);
}

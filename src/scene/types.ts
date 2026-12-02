// scene: the model kept between analyze, edit, build and refine.
import type { Img } from '../image.js';
import type { Lab } from './color.js';
import type { Quant } from './quantize.js';
import type { Segmentation } from './regions.js';
import type { PlanarMap } from './planar.js';
import type { Seg } from '../fitcurve.js';
import type { Prim, PrimKind } from './primitives.js';
import type { Shape } from './stack.js';
import type { Ramp } from './ramps.js';

export type Detail = 'low' | 'normal' | 'high';

export interface Params {
  image: string;
  crop?: number[];
  map?: number[][];
  bilinear?: boolean;
  size?: number[];
  colors: number;
  /** colors was not given: when the image fills the cap (every ink distinct), quantize again with up to 32 (P4′) */
  moreColors?: boolean;
  minDe: number;
  detail: Detail;
  maxPx: number;
  /** maxPx was given: a smaller crop or face is upscaled to it (F37); default: never above the source's own px */
  upscale?: boolean;
  /** photo mode forced on / off (F28); default: detected from the image's noise */
  photo?: boolean;
  /** regions far from their ink get one near their own colour (default on) */
  ownInks?: boolean;
  /** internal: inks used only by small regions near a major ink join it (P1); false = off */
  minorInks?: boolean;
  /** internal: edges fitted to their sub-pixel position between the two inks (P2); false = crack points */
  subpixel?: boolean;
  /** internal: same-ink pieces linked through what lies on them are one shape (P3); false = one shape per region */
  inkGroups?: boolean;
  /** soft-shaded areas of artwork cut along their creases, one gradient each (F38; default on, false = off) */
  soft?: boolean;
  /** internal: pieces drawn as shape models where as accurate as the trace (default on; false = off) */
  models?: boolean;
  /** a crop is read with this margin around it (fraction of its longer side, default 0.2; 0 = off) */
  margin?: number;
}

/** an ink: one global swatch at build */
export interface Colour { L: number; a: number; b: number; swatch?: string; name?: string }

/** what edits changed about a region (by id; ids never change after analyze) */
export interface RegionMeta { colour: number; name?: string; drop?: boolean; text?: boolean; tol?: number; /** force a primitive, or 'free' = never */ prim?: PrimKind | 'free'; /** linear gradient from the region's colour plane */ ramp?: boolean; /** a translucent layer: drawn over these overlap regions too, multiply */ multiply?: number[]; /** grouped as a logo with what lies on it */ logo?: boolean; /** not drawn: a named empty box instead */ placeholder?: boolean; /** a dropped region is covered by this one; -1 = left empty (lost transparency) */ fill?: number; /** drawn as a stroke along its centreline (thin constant-width band, F18) */ stroke?: boolean }

export interface Scene {
  id: string;
  dir: string;
  params: Params;
  source: { path: string; sha1: string; w: number; h: number };
  work: Img;
  /** a crop read with a margin: the crop in working px [x, y, w, h]; build places this part on the rect */
  inner?: number[];
  toSource: (x: number, y: number) => [number, number];
  lab: Lab;
  /** looks like a photo (noise): ramps are lighting and get flattened */
  photo: boolean;
  /** ramp groups found at analyze: merged (photo) or offered as a hint */
  rampGroups: { ids: number[]; dL: number; merged: boolean }[];
  /** regions cut from soft-shaded areas along their creases (F38) */
  soft?: number[];
  quant: Quant;
  seg: Segmentation;
  colours: Colour[];
  meta: RegionMeta[];
  /** z overrides from edits: ids moved, in order (applied after the automatic order) */
  zMoves: { id: number; how: 'top' | 'bottom' | 'over' | 'under'; ref?: number }[];
  tile: boolean;
  /** global tolerance (px) */
  tol: number;
  /** the tolerance was set by a `tolerance` edit: fitted as given, not by edge contrast */
  tolSet?: boolean;
  /** tolerance per region pair "a,b" (refine tightens edges that miss) */
  edgeTol?: Record<string, number>;
  edits: string[];
  /** boxes left for live text (working px) and the regions in them */
  textBoxes: { rect: number[]; ids: number[] }[];
  /** the state after analyze, for undo / reset */
  initial?: { map: Int32Array; colours: Colour[]; meta: RegionMeta[]; tol: number };
  /** region not drawn → the region covering it */
  fillers: Map<number, number>;
  // derived (recompute)
  pm: PlanarMap;
  fits: Seg[][];
  z: number[];
  /** primitive per region (null: drawn from its fitted outline) */
  prims: (Prim | null)[];
  /** shape model per region (leaf, quad, band, capsule, rounded, knob, stroke, or parts "leaf+leaf+quad", "leaf+trace+leaf"; null: traced
   * or a primitive) */
  models?: (string | null)[];
  ramps: (Ramp | null)[];
  /** drawn shapes, bottom to top */
  shapes: Shape[];
  render: Img;
  /** region drawn at each pixel of render (-1 = none), from the last recompute; not saved */
  drawn?: Int32Array;
  /** per region: rendered vs labelled IoU */
  iou: number[];
  estRmse: number;
  ms: number;
  built?: { doc?: string; layer: string; rect: number[]; artboard?: number; bleed?: number; units?: string; items: Record<string, string> };
}

export const DETAIL: Record<Detail, { passes: number; area: number; tol: number }> = {
  low: { passes: 2, area: 4, tol: 2.5 },
  normal: { passes: 1, area: 1, tol: 1.5 },
  high: { passes: 0, area: 0.25, tol: 0.8 },
};

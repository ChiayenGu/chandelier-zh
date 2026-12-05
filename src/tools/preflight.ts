import { z } from 'zod';
import type { ToolDef } from './types.js';
import { text } from './types.js';
import { errorText, clip } from './respond.js';
import { readAiBleed } from '../aifile.js';
import { imageColorMode, embeddedIcc } from '../imagefile.js';
import { iccInfo } from '../icc.js';
import { J } from './types.js';
import { refSchema } from './common.js';

const CATS = ['missing_font', 'broken_link', 'rgb_in_cmyk', 'overset_text', 'white_overprint', 'registration_color', 'low_res', 'empty_text', 'default_text',
  'off_artboard', 'small_text', 'variable_font', 'hairline', 'no_bleed', 'low_contrast', 'off_token', 'trap', 'black_knockout', 'rich_black', 'ink_limit', 'special_plate', 'reversed', 'unsafe', 'tint', 'multi_ink', 'spot_duplicate', 'image_profile', 'barcode', 'spot_color', 'overprint', 'transparency', 'live_text', 'empty_group'] as const;

export const preflight: ToolDef = {
  name: 'preflight',
  description: `Print checks of the active document in one pass; hidden items and hidden/non-printing layers are skipped (skipped_non_printing) unless include_non_printing.
errors: missing_font, broken_link, rgb_in_cmyk (paths, text, images), overset_text, white_overprint ·
warnings: registration_color, low_res (< min_dpi 300), empty_text, default_text (unnamed 12 pt Myriad), off_artboard, small_text (< min_text_pt 5), variable_font (PDFs misname its instances: swap or outline), hairline (< hairline_pt 0.25), no_bleed (art at the edge, no bleed), low_contrast (WCAG AA; RGB documents or contrast:true), off_token (outside tokens {colors, fonts, sizes}), black_knockout (100 K text/strokes knocking out of colour), rich_black (small), ink_limit (C+M+Y+K > limits.ink, default 300), special_plate (die/white/varnish/foil: spot, 100 %, overprint), reversed (light text < limits.reversed 7 pt, strokes < reversed_line 0.3 on ≥ 100 % ink), unsafe (text/logo* off "Print guides" safe areas, across folds; else < limits.safe 3 mm from trim), tint (an ink < limits.tints[0] 3 %; one ink > tints[1] 95 %), multi_ink (text < 12 pt / strokes < 1 pt in 3+ inks, CMY greys), spot_duplicate (one ink, two spot names), image_profile (linked CMYK image made for another profile), barcode (groups named barcode*/qr*: ink, size), trap (trap: true|width: untrapped edges; runs Trap on a copy) ·
info: spot_color (real spots only), overprint, transparency, live_text, empty_group.
Also inks (plates, spots) and the bleed. ignore: categories; max_items per category (20); artboard or refs: only those items.`,
  shape: {
    ignore: z.array(z.enum(CATS)).optional(),
    artboard: z.number().min(0).optional(),
    refs: refSchema.optional(),
    include_non_printing: z.boolean().optional(),
    min_dpi: z.number().positive().optional(),
    min_text_pt: z.number().min(0).optional(),
    hairline_pt: z.number().min(0).optional(),
    max_items: z.number().min(0).max(500).optional(),
    contrast: z.boolean().optional(),
    trap: z.union([z.boolean(), z.number().positive()]).optional(),
    limits: z.object({ ink: z.number().min(0).optional(), reversed: z.number().min(0).optional(), reversed_line: z.number().min(0).optional(), safe: z.number().min(0).optional(), tints: z.array(z.number().min(0).max(100)).length(2).optional() }).optional(),
    tokens: z.object({ colors: z.array(z.string()).optional(), fonts: z.array(z.string()).optional(), sizes: z.array(z.number()).optional() }).optional(),
  },
  step: (a) => ({ cmd: 'preflight', args: a }),
  async run(a, { rt }) {
    const env = await rt.cmd<any>('preflight', a);
    if (!env.ok) return { content: [{ type: 'text', text: errorText(env) }], isError: true };
    const d = env.data;
    let bleed = d.bleed, source = bleed ? 'xmp' : 'unknown';
    if (!bleed && d.path && /\.ai$/i.test(d.path)) {
      try { bleed = await readAiBleed(d.path); if (bleed) source = d.saved ? 'file' : 'file (unsaved changes not included)'; } catch { /* unknown */ }
    }
    const hasBleed = bleed && (bleed.left || bleed.top || bleed.right || bleed.bottom);
    if (!hasBleed && d.edge_items > 0 && !(a.ignore ?? []).includes('no_bleed')) {
      d.checks.no_bleed = { severity: 'warning', count: d.edge_items, items: [], note: `${d.edge_items} item(s) reach past an artboard edge but the document bleed is ${bleed ? 0 : 'unknown'}: export with bleed (export {bleed}) or the edge will show white after trimming` };
      d.summary.warnings += d.edge_items;
    }
    // linked raster images: Illustrator can't tell their colour mode, the file header can
    if (!(a.ignore ?? []).includes('rgb_in_cmyk')) {
      for (const l of d.linked as { uuid: string; name?: string; path: string }[]) {
        let mode = 'unknown';
        try { mode = imageColorMode(l.path); } catch { /* unreadable */ }
        if (mode === 'cmyk' && d.profile && !(a.ignore ?? []).includes('image_profile')) imageProfile(l, d);
        if (mode !== 'rgb' && mode !== 'indexed') continue;
        const c = (d.checks.rgb_in_cmyk ??= { severity: 'error', count: 0, items: [] });
        c.count++; d.summary.errors++; d.ok = false;
        if (c.items.length < d.max) c.items.push({ uuid: l.uuid, name: l.name, type: 'placed', detail: `linked ${mode.toUpperCase()} image ${l.path}` });
      }
    }
    if ((a.ignore ?? []).includes('rgb_in_cmyk')) for (const l of d.linked as { uuid: string; name?: string; path: string }[]) {
      try { if (imageColorMode(l.path) === 'cmyk' && d.profile && !(a.ignore ?? []).includes('image_profile')) imageProfile(l, d); } catch { /* unreadable */ }
    }
    d.bleed_pt = bleed ? { ...bleed, source } : { source };
    delete d.path; delete d.saved; delete d.bleed; delete d.profile; delete d.edge_items; delete d.linked; delete d.max;
    return text(clip(J(d)));
  },
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
/** A linked CMYK image whose embedded profile is not the document's: its CMYK numbers were made for another press. */
function imageProfile(l: { uuid: string; name?: string; path: string }, d: any) {
  let name: string | null = null;
  try { const buf = embeddedIcc(l.path); name = buf ? iccInfo(buf)?.name ?? null : null; } catch { /* unreadable */ }
  if (!name || norm(name) === norm(d.profile)) return;
  const c = (d.checks.image_profile ??= { severity: 'warning', count: 0, items: [] });
  c.count++; d.summary.warnings++;
  if (c.items.length < d.max) c.items.push({ uuid: l.uuid, name: l.name, type: 'placed', detail: `CMYK image made for "${name}", the document is "${d.profile}": its numbers print unchanged; convert it to the document's profile (Photoshop: Convert to Profile) or ask the printer` });
}

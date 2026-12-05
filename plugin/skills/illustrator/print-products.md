# Print products: requirements and set-up

Common print-shop specs for each product, and how to set one up in two calls. These are sensible defaults; **the
printer's own spec sheet always wins** — when the user names a printer or gives a spec, use its numbers (pass them to
the recipe as `w`, `h`, `bleed`, `safe`, `pages`, panel widths…).

## Set-up in two calls

1. `documents new` at the trim size with the product's bleed, CMYK, units mm:
   `{width: 85, height: 55, units: "mm", color: "cmyk", bleed: 3, title}` (one artboard is enough).
2. `run_script {recipe: "print-product", args: [{product: "business-card-eu"}]}` — it lays out and names the
   artboards (front/back, pages, outside/inside, months), draws the non-printing, locked layer **Print guides**
   (safe area, bleed, folds, spine, wire-o zone, hanger, grommets, hidden zones), a **CutContour** die line for
   stickers and labels, and leaves the **Artwork** layer active. It returns the specs (trim, bleed, safe, ppi, export).
   `{product: "list"}` names every product.

Build the design on Artwork: backgrounds to the bleed line, text and logos inside the safe area. Finish with
`preview {preflight: true}` and `documents save {export: [{format: "pdf", preset: "[PDF/X-4:2008]", path}]}`.

## Requirements for every product

- **Colour:** CMYK document; global process swatches; spot colours only when the job is printed with them. Rich black
  for large areas `cmyk(60,40,40,100)`; small text and thin lines 100 K only. Total ink ≤ 300 % (uncoated ≤ 260 %).
- **Images:** the ppi in the tables at final size (preflight's low-res check); CMYK or let the PDF/X output intent
  convert; no RGB in a CMYK job unless the printer accepts it.
- **Type and lines:** fonts embedded (PDF/X does it) or outlined; no text under 6 pt; lines at least 0.25 pt
  (0.1 mm); white must not overprint (preflight checks). `preview {plate: "all"}` shows the four process plates
  (overprint kept) to see where each ink goes; `plate: "K"` one plate larger.
- **Bleed and safe:** anything that touches the trim extends to the bleed; nothing important within the safe margin
  of the trim; no frames close to the trim (a 1 mm cutting tolerance shows them uneven).
- **File:** PDF/X-4 (or PDF/X-1a if the printer asks) with the bleed included; one page per artboard, in order.
  Crop marks only when the printer wants them: then `export {format: "pdf", bleed, marks: true}` (trim and
  registration marks, colour bar, outside the bleed).
- **Preflight limits:** before the export run `preflight {limits: {…}}` with the row for the printing process (the
  printer's figures win). It reports `ink_limit` (C+M+Y+K above `ink`: darken with less CMY, e.g. rich black
  `cmyk(60,40,40,100)` = 240 %) and `special_plate`: a die line (CutContour, die, crease, score, perf) or another
  finishing plate (white ink, varnish, spot UV, foil, emboss) that isn't a spot swatch, isn't 100 %, knocks out, or
  (die lines) is filled; also art in process colour on a layer named like one. Fix with
  `modify_items {refs, overprint: "stroke"}` (or "fill"/"both") and the printer's spot swatch name. `reversed`: light
  text under `reversed` pt or strokes under `reversed_line` pt on a ground of ≥ 100 % ink fill in and fringe: make
  them larger or bolder, or the ground one ink. `unsafe`: text and items named `logo*`, `qr*`, `barcode*` outside the
  safe areas or across a fold or spine of the "Print guides" layer, or in a keep-clear zone (wire-o, hinge, hidden
  base, hanger, grommet); without guides, closer than `limits.safe` (session units, default 3 mm) to the trim. Name
  logos `logo …` so they are checked. `tint`: an ink above 0 and under `tints[0]` drops out on press (a "2 %
  background" vanishes); a single ink or spot tint over `tints[1]` (under 100) prints solid: use 0 or a stronger
  tint, and 100 or a clearly lighter one.

  `multi_ink`: small text or thin lines in 3+ inks, and C+M+Y greys: use K or 1–2 inks. `spot_duplicate`: one ink
  under two spot names (e.g. `185 C` and `185 CV`): merge them. `image_profile`: a linked CMYK image made for
  another press profile than the document's: convert it or ask the printer. Barcodes and QR codes: draw them with
  `run_script {recipe: "barcode", args: [{type: "ean13"|"upca"|"qr", data, x, y, size}]}` (vector, K 100, white quiet
  zone); `preflight` `barcode` warns on several or warm inks and on sizes scanners can't resolve. Never on a red or
  yellow ground; QR at least ~15–20 mm, EAN at least 80 %.

  Example, flexo labels: `preflight {limits: {ink: 280, reversed: 10, reversed_line: 0.6, tints: [10, 90]}}`.

  | Process / paper | `ink` (%) | `reversed` (pt) | `reversed_line` (pt) | `tints` (%) |
  |---|---|---|---|---|
  | Sheet-fed offset, coated (FOGRA39) | 320 (default check: 300) | 7 (default) | 0.3 (default) | [3, 95] (default) |
  | Sheet-fed offset, uncoated | 260 | 8 | 0.4 | [5, 90] |
  | Web offset (magazines) | 280 | 8 | 0.4 | [5, 90] |
  | Newsprint | 230 | 9 | 0.5 | [8, 85] |
  | Flexo (labels, packaging) | 280 | 10 | 0.6 | [10, 90] |
  | Digital (toner) | 280 | 6 | 0.25 | [2, 98] |
  | Large-format inkjet | 260 | 6 | 0.25 | [2, 98] |
  | Screen printing | 0 (off: separate inks) | 12 | 1 | [15, 100] |

- **Black and traps:** always run `path_ops {op: "black"}` (small 100 K text and lines overprint; keep-away under light
  items in rich black). Traps only after asking the printer "do you trap in the RIP?": most offset and digital
  printers do, or need none, and a file trapped twice prints thick edges. When they want the file trapped, use their
  width, else (in mm, `distance` is in session units):

  | Process | Trap width |
  |---|---|
  | Digital, toner, inkjet (large format) | none |
  | Sheet-fed offset | 0.05–0.1 mm (0.15–0.3 pt) |
  | Web offset (newspapers, magazines) | 0.1–0.15 mm |
  | Flexo (labels, packaging) | 0.1–0.25 mm (film, rough board: the upper end) |
  | Screen printing (textiles, signs) | 0.25–0.5 mm |

  `preflight {trap: width}` lists what needs it, `path_ops {op: "trap", refs: "artboard:N", distance}` adds it per
  artboard (layer "Traps"); tell the printer the file is trapped.

## Cards and stationery

| Product | Trim (mm) | Bleed | Safe | ppi | Notes |
|---|---|---|---|---|---|
| `business-card-eu` | 85 × 55 | 3 | 4 | 300 | Front, Back |
| `business-card-us` | 88.9 × 50.8 | 3.175 | 3.175 | 300 | 3.5 × 2 in |
| `business-card-jp` | 91 × 55 | 3 | 4 | 300 | |
| `postcard-a6` | 148 × 105 | 3 | 5 | 300 | Back: address side, keep the postal area free |
| `postcard-us` | 152.4 × 101.6 | 3.175 | 3.175 | 300 | 6 × 4 in |
| `invitation-5x7` | 127 × 177.8 | 3.175 | 3.175 | 300 | 5 × 7 in |
| `flyer-a5` | 148 × 210 | 3 | 5 | 300 | |
| `flyer-a4` | 210 × 297 | 3 | 5 | 300 | |
| `flyer-us-letter` | 215.9 × 279.4 | 3.175 | 6.35 | 300 | 8.5 × 11 in |
| `letterhead-a4` | 210 × 297 | 3 | 12 | 300 | One side; office printers can't print near the edge, keep 12 mm for what is typed later |
| `envelope-dl` | 220 × 110 | 0 | 10 | 300 | Printed on made envelopes: no bleed; keep off the flap and the window |
| `door-hanger` | 100 × 210 | 3 | 5 | 300 | Front, Back; die-cut: rounded corners 3, hole Ø 34 centred 40 from the top |
| `door-hanger-us` | 88.9 × 279.4 | 3.175 | 6.35 | 300 | 3.5 × 11 in; hole Ø 34 centred 44 from the top |
| `table-tent-a6` | 105 × 296 | 3 | 5 | 300 | Two A6 panels on one sheet, folded across the middle into an A-frame |
| `table-tent-dl` | 99 × 420 | 3 | 5 | 300 | Two DL panels (99 × 210) |

Thin paper cards (≥ 350 g/m²) take no fine white text on dark grounds under 8 pt. Spot UV, foil or emboss: a
separate spot layer per finish, 100 % of a spot swatch named as the printer asks, set to overprint.

- **Door hangers:** the `CutContour` holds the outline and the hole; nothing important within 5 mm of the hole (the
  recipe marks the zone). Hole and slit sizes vary: use the printer's die if they have one (`hole`, `hole_top` in mm).
- **Table tents:** one sheet, two panels, folded across the middle; the top panel is printed upside down (rotate its
  art 180°) so both faces read upright on the table. Keep text off the fold.

## Booklets and brochures

| Product | Trim (mm) | Bleed | Safe | ppi | Notes |
|---|---|---|---|---|---|
| `booklet-a5` | 148 × 210 | 3 | 5 | 300 | Saddle stitch: pages × 4; gutter 8 at the spine |
| `booklet-a4` | 210 × 297 | 3 | 5 | 300 | Pages × 4; gutter 10 |
| `booklet-us-letter` | 215.9 × 279.4 | 3.175 | 6.35 | 300 | Pages × 4; gutter 9.5 |
| `trifold-a4` | 297 × 210 | 3 | 5 | 300 | Roll fold to DL; outside 97 · 100 · 100, inside 100 · 100 · 97 |
| `trifold-us-letter` | 279.4 × 215.9 | 3.175 | 6.35 | 300 | Outside 92.075 · 93.6625 · 93.6625, inside 93.6625 · 93.6625 · 92.075 |
| `bifold-a4` | 297 × 210 | 3 | 5 | 300 | Folds to A5; outside Back · Front, inside left · right |
| `cover-perfect-a5` | 148 × 210 | 3 | 5 | 300 | Perfect-bound cover: back · spine · front on one artboard; spine = pages ÷ 2 × paper (default 96 pages, 0.1 mm a leaf → 4.8) |
| `cover-perfect-a4` | 210 × 297 | 3 | 5 | 300 | Same; trim is one page |

- **Saddle stitch:** single pages in reading order (page 1 = cover, a right-hand page); the page count is a multiple
  of 4 (the recipe rounds up and says so). Over 32 pages ask about creep. Thicker booklets are perfect bound: spine
  width from the printer (pages × paper thickness), cover as one spread with the spine. Send single pages unless the
  printer asks for printer spreads: then `export {format: "pdf", impose: "saddle"}` (sheet sides n|1, 2|n−1, …; blanks
  padded; cut at the spine, bleed outside; no creep).
- **Perfect-bound covers:** `{product: "cover-perfect-a5", pages: 120, paper: 0.1}` builds back · spine · front at
  2 × page + spine and draws the spine folds, a 6 mm hinge on each side (glue score: no text) and a spine safe area
  from 5 mm up; `spine: 7.2` sets the printer's exact width. Spine text reads top to bottom (English) — ask the
  printer; under ~5 mm keep the spine plain. Inner pages are a separate PDF of single pages in reading order (any
  even count; `documents new` with that many artboards).
- **Folded leaflets:** the panel that folds in is 2–3 mm narrower so it doesn't buckle; the outside's right panel is
  the front. Keep text off the folds (safe area per panel). Heavy paper (≥ 170 g/m²) needs creasing — the printer's
  job, but no fine lines along a fold.

## Large format and calendars

| Product | Trim (mm) | Bleed | Safe | ppi | Notes |
|---|---|---|---|---|---|
| `poster-a3` | 297 × 420 | 3 | 10 | 300 | |
| `poster-a2` | 420 × 594 | 3 | 10 | 200 | |
| `poster-a1` | 594 × 841 | 3 | 10 | 150 | |
| `poster-50x70` | 500 × 700 | 3 | 10 | 150 | |
| `rollup-85x200` | 850 × 2000 | 5 | 30 | 150 | Bottom 150 hidden in the base; top rail 30 |
| `rollup-100x200` | 1000 × 2000 | 5 | 30 | 150 | Same zones |
| `banner` | 2000 × 1000 | 10 | 40 | 100 | Any size (`w`, `h`); grommets every 500, 25 from the edge |
| `calendar-wall-a3` | 297 × 420 | 3 | 5 | 300 | Cover + 12 months; wire-o zone 12 at the top, hanger cut-out |
| `calendar-wall-a4` | 210 × 297 | 3 | 5 | 300 | Same |
| `calendar-desk` | 210 × 148 | 3 | 5 | 300 | Tent calendar; wire-o zone 10, no hanger |

- **Big sizes:** Illustrator's artboard ends at 5779 mm; bigger products are built at 1:10 (the recipe does it and
  says so) — images then need 10 × the ppi, and the printer must be told the scale. Images 100–150 ppi at full size
  are enough for anything seen from a metre away.
- **Roll-ups and banners:** nothing important in the hidden base or within the hem; logos and contact at eye level
  (upper half). Black on a banner: rich black. Vinyl prints have visible colour shifts on large flat areas — avoid
  big pastel gradients.
- **Calendars:** keep the wire-o zone clear (holes punch through it); dates start below it. Weekends and holidays in
  a colour, ISO week numbers if asked (`calendar-month` recipe builds a month grid). Pages in order: cover, then the
  months.

## Boxes, folders and other die-cut shapes

Packaging (folding boxes, sleeves) and presentation folders are cut with the printer's own die: ask for its dieline
(PDF/AI), `place` it, release it to paths and move its cut lines onto a `CutContour` layer (crease lines on a
`Crease` spot layer, both overprint), then build the art on Artwork with 3 mm bleed past every cut edge. Don't draw
a box die yourself: glue flaps, tuck locks and board thickness are the printer's numbers.

## Stickers and labels

| Product | Trim (mm) | Bleed | Safe | ppi | Notes |
|---|---|---|---|---|---|
| `sticker` | 70 × 70 | 2 | 3 | 300 | Die-cut; shape rect, rounded (radius 3), circle, ellipse or contour |
| `sticker-sheet` | 210 × 297 | 2 | 2 | 300 | Kiss-cut 50 × 50 stickers, gap 6, sheet margin 10 |
| `roll-label` | 100 × 50 | 2 | 2 | 300 | Rounded corners 3; ask for the core size and unwind direction |

- **CutContour:** the die line is a 0.25 pt stroke in a spot swatch named exactly `CutContour` (100 % magenta, set to
  overprint), no fill, on its own layer above the art — what cutting plotters and RIPs look for. Some printers name it
  `Thru-cut`, `Kiss-cut` or `Die`: rename the swatch to theirs.
- **Contour cut:** give the art as one path or compound path (`path_ops unite` on a copy) and
  `{product: "sticker", shape: "contour", art: "<ref>", offset: 2}`: the cut runs 2 mm outside the art; extend a
  background 2 mm (the bleed) past the cut line. Keep the shape simple — no inner corners tighter than 1 mm, no thin
  necks.
- **White and clear stickers:** a white underprint is a separate spot swatch `White` (100 %, overprint) on its own
  layer, drawn where the white ink goes; ask the printer for its name.
- **Sheets:** the gap between stickers is at least twice the bleed; the sheet margin is for the printer's grip.

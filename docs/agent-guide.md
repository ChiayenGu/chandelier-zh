# Working with Illustrator through Chandelier: a guide for AI agents

For any agent (Claude Code, Cursor, Codex…) that creates, changes, checks or exports Illustrator files with the
`chandelier` MCP server. Adapted from the maintainer's earlier field guide, which was
written for ExtendScript files and the ie3 MCP; most of its workarounds are now built into the tools.

The server's own instructions (sent once per session) carry the conventions; this guide explains the choices.

## 1. How Chandelier works

One persistent connection to Illustrator (~5 ms per call). Three ways to make things, all through MCP:

| Way | Use it for | Cost |
|-----|-----------|------|
| **Typed tools** (`create_text`, `modify_items`, `swatches`, …) | Anything; validated arguments, clear errors | One call each |
| **`batch`** of typed-tool steps | Building a whole page or document | **One call** for up to 1 000 steps; `@n` refers to step n |
| **`run_script`** (ExtendScript + `AIA.*` helpers) | Logic that is easier in code (loops, data, dates), rebuilds with other values | One call; a `.jsx` file can be re-run with `args` |

Measured on benchmark M2 (rebuild a one-page calendar from an image, MVP build, 2026-11-22): typed tools + batch
only: 1.5 min, 10 calls; all tools: 1.2 min, 11 calls; both 10/10. The old advice "build with a script, check with
the MCP" is no longer needed: a batch or one `run_script` builds, and the same server checks.

**Load only the tools a job needs.** Every tool you load is re-read on every request (the whole list is
~17 k tokens; `CHANDELIER_TOOLS=lean` cuts it to ~5 k for clients that load every schema). Replies are brief by
default for the same reason: created items list the first 20, `get_items` and `document_info` a short head —
ask for more with `fields`, or `configure {reply: "full"}`. A typical build needs `documents`, `batch` (or `run_script`) and `preview`: `preview {preflight: true}` checks
and `documents save {export}` exports, so `preflight` and `export` need not be loaded.

## 2. Before you start

1. No `status` call is needed: any tool says when Illustrator is not running. `status` shows the version, open
   documents (yours are marked `created_here`) and the session settings.
2. Font names match fuzzily; when unsure, `fonts {query}` or `fonts {resolve: "Montserrat SemiBold"}` shows what a
   name becomes.
3. `documents new {units: "mm"}` also sets the session units (no separate `configure`).
4. Decide where files go (product files vs scratch); never save over files you weren't asked to change.

## 3. Building a document

1. `documents new` — size, `units`, `bleed` (really set, and recorded so it can be read back), `artboards`
   (+ `columns`, `artboard_names`), `title`.
2. **One batch of design tokens**: `swatches add` one **global** swatch per colour role, `styles create` one
   **paragraph style per text role** (title, header, body, weekend…). Files must be restylable: a designer changes
   one swatch or style, not 300 objects.
3. **One batch of content**: `create_text` / `create_shape` / `create_path` with `items:[…]` (shared props at the
   top level) or `create_text {grid}` for tables and calendars (`col_props` colours weekend columns).
   Give every text its `paragraph_style`. Build one artboard, then `duplicate_items {to_artboards: "all"}` for
   what repeats. For content that differs per artboard, give each batch step `artboard: k`: its coordinates then
   start at artboard k's top-left (no offsets to add).
4. Or a **builder script**: `run_script {file: "build.jsx", args: [2027], retries: 2}`. Start it with
   `var L = AIA.fresh("Calendar")` so a re-run replaces the content instead of adding a copy; draw page k inside
   `AIA.at(k, function () { … })`.
5. Name layers and groups (`layer` on create calls, `arrange_items group {name}`).

Coordinates everywhere: `[x, y, w, h]` from the top-left of the active artboard, y down, in session units
(`configure {units: "mm"}`). Point text: `y` is the **baseline** (or `y_ref: "top"`). Artboard rects use artboard 0's
top-left as their frame.

## 4. Recreating a design from an image

The full method, including smooth free-form shapes and the compare loop, starts in
[plugin/skills/illustrator/recreate.md](../plugin/skills/illustrator/recreate.md) (the core every job reads), whose table
names the one or two `recreate-*.md` files a design needs (type, marks, scene, free-form, shading). The short version:

1. Read the image; note the page's pixel box (exclude any background around a photographed page).
2. Page format from the aspect ratio: 1.414 A-series (landscape if wider), 1.294 US Letter, 1.25 8×10 in, 1.0 square.
3. List the parts and roles. **Copy the structure, not the artwork**: no photos, logos, brand names or their text;
   leave a named placeholder. Fix obvious mistakes in the reference and say so.
4. Measure in pixels; convert with one factor `S = page width in pt ÷ page width in px`. Font size ≈ cap height
   in px ÷ 0.7 × S. Generate coordinates in a script (or `create_text {grid}`), never by hand.
5. Build (section 3), then **compare**: `preview {reference: "<image>", reference_crop: [x, y, w, h]}` returns
   one image [reference | yours | difference], `content_box.shift/scale` (everything offset or too big?) and up to
   6 `differences`: `{rect, kind, shift?, items}` — `shifted` comes with the measured `shift` [dx, dy] (move the
   listed items by minus that), `missing` (in the reference only), `extra` (yours only), `changed` (colour, size,
   wording). Fix (`modify_items`, `edit_text`, `styles update` — a style change moves every
   text using it), compare once more. One or two rounds are normal.
6. **Proofread the text against the reference** word by word: on a client's job the words are theirs, and a typo
   (or a "correction" of their wording) is the worst error a rebuild can have.
7. If the reference font isn't installed, pick the closest installed one (`fonts`) and match **widths**, not only
   heights: set the style's `hscale` until the lines break where the reference breaks; body text goes in area text so
   it re-flows.

For organic artwork (illustrations, detailed silhouettes, many flat-colour shapes) `scene` does the pixel work in
one call: `analyze` (inks, regions, shared edges) → `edit` → `build` (one undo step) → `refine`; layouts, geometry and
text are still built from measurements as above. How: [recreate-scene.md](../plugin/skills/illustrator/recreate-scene.md).

The `recreate_design` MCP prompt walks through these steps.

## 5. Checking (always)

- `document_info` — artboards, bleed, swatches, styles, fonts (frames per font), `issues` (RGB, empty or
  unstyled text, overset, empty groups).
- `preflight` — must show **0 errors**. In RGB documents it also warns about text below WCAG AA contrast
  (`low_contrast`) against the shape under it. Hidden and non-printing content is skipped; only real spot inks are
  listed; live text is one info line. `ignore` drops categories you accept. `contrast: true` runs the contrast check
  in CMYK documents too. For brand work give `tokens {colors: ["swatch:Navy", "cmyk(…)"], fonts: ["Arial"], sizes: [9, 12, 28]}`:
  every item with another colour, font or size comes back under `off_token` (tints of an allowed swatch pass).
  CMYK documents: `black_knockout` = 100 K text ≤ 24 pt or strokes ≤ 2 pt that knock out of colour below (a white
  halo when the plates shift: set them to overprint); `rich_black` = rich black on text < 12 pt or strokes < 1 pt.
  `trap: true` adds `trap` (see Prepress). `ink_limit` = fills, strokes, text or gradient stops whose C+M+Y+K is above
  `limits.ink` (default 300 %; 0 = off; per process in the `print-products` guide; images are not measured).
  `special_plate` = a die line or finishing plate by swatch name (CutContour, die, crease, score, perf, white ink,
  varnish, spot UV, foil, emboss) that is not a spot, not 100 %, knocks out, or (die lines) is filled, and process
  colour on a layer named like one. `modify_items {refs, overprint: "fill" | "stroke" | "both" | "none"}` sets
  overprint on paths and text (groups: everything inside). `reversed` = light text (≤ 30 % ink) under
  `limits.reversed` pt (default 7) or light strokes under `limits.reversed_line` pt (0.3) on the filled shape below
  them with ≥ 100 % ink. `unsafe` = text and items named `logo*` / `qr*` / `barcode*` outside the safe areas, across a
  fold or spine, or in a keep-clear zone of the `print-product` recipe's "Print guides" layer; without that layer,
  closer than `limits.safe` (session units, default 3 mm; 0 = off) to the trim. `tint` = an ink above 0 and under
  `limits.tints[0]` (3 %: drops out), or a single ink / spot tint over `tints[1]` (95 %) and under 100 (prints solid).
  The values per printing process are in the `print-products` guide's table. `multi_ink` = text under 12 pt or
  strokes under 1 pt in 3+ process inks (blurs when plates shift; rich black is `rich_black`), and greys built from
  C+M+Y without K (shift colour: use K). `spot_duplicate` = spot swatches that name one ink twice (`PANTONE 185 C` /
  `PANTONE 185 CV` / `pms185u`: case, spaces, PANTONE/PMS and the paper suffix ignored): two plates for one ink;
  `swatches {action: "recolor", map}` onto one and remove the other. An `export` with a PDF/X-1a or X-3 preset
  warns when items have opacity or a blend mode (those versions flatten; text near them may be rasterised); keep
  PDF/X-4 unless the printer asks. `image_profile` = a linked CMYK image (JPEG, TIFF, PSD) whose embedded ICC
  profile is not the document's (`Coated FOGRA39` …): its CMYK numbers were made for another press and print
  unchanged; convert it in Photoshop or ask the printer. Linked TIFFs are now read for `rgb_in_cmyk` too. `barcode` =
  a group named `barcode …` / `qr …` with bars in several inks (registration blurs them) or light / warm (scanners
  read with red light), a QR module under 0.33 mm, or an EAN under magnification 0.8 (29.83 mm incl. quiet zone).
  Draw codes with the `barcode` recipe; keep other art out of the white quiet zone.
- `preview` shows what prints: non-printing layers (e.g. a photo placeholder) are hidden while it renders.
- `preview` the hardest artboards (most rows, longest title, the last one), not only the first.
- **One check call:** `preview {artboard: 0, reference, more: [7, 11], preflight: true, info: true}` returns the
  comparison, small renders of the other artboards, the preflight result and `document_info`.

## 6. Print export

**One finish call:** `documents save {path: "x.ai", export: [{format: "png", path: "x.png", artboards: [0]},
{format: "pdf", path: "x.pdf", artboards: "all"}]}` saves and runs each export (same args as `export`). Leave the
document open for the user to look at; add `close: true` only when they ask or when a job goes through many files
(`batch {files}` closes each itself). If an export fails the document stays open and the result says what was done.

`export {format: "pdf", artboards: "all", path}` makes a PDF/X-4 with the document's bleed (or `bleed: 3` in
session units) and returns the measured trim and bleed boxes of every page. It never rebinds the document to the
PDF. PNG/JPG/SVG/WebP the same way. Crop marks: `artboards {action: "crop_marks"}`. The `print_export` prompt
does preflight + export.
- **Variants:** `export {format: "pdf", path, variants: [{name: "print", hide: ["Dieline"]}, {name: "dieline", show: ["Dieline"], hide: ["Art"]}]}`
  writes one file per layer set and restores the layers.
- **Screen assets:** `export {format: "png", refs: "layer:Icons", each: true, scales: [1, 2, 3], path: <folder>}` → `name.png`,
  `name@2x.png`, `name@3x.png` per item (name the items first).

## 7. When something goes wrong

| What you see | What to do |
|---|---|
| `MRAP` (1346458189) | Transient Illustrator error. Swatches, styles, text styling and reads already retry inside Illustrator (`status` shows `mrap`); if one still reaches you, retry once (`run_script {retries}` does it). If it repeats, save your documents and call `status {restart: true}`: it quits and relaunches Illustrator and reopens them (refused while one is unsaved); the runtime reloads by itself |
| "Timed out …" | The error says whether Illustrator answers again (the call probably finished) or not (a dialog may be open, or it is still busy). Call `status`: `last_call` shows whether call #n finished and the uuids it created. Never repeat non-idempotent work before that |
| "not running" | `status {launch: true}` |
| "… has unsaved changes and was not made in this session" (`run_script`) | A crash inside a script would lose the user's edits ([quirk C35](research/illustrator-quirks.md)). Ask the user to save; save it yourself only if they agree; or `unsaved_ok: true` once they accept the risk |
| "Illustrator has taken scripts for N h …" | Long sessions crash more often (quirks C30, C35): at the next pause save the documents, then `status {restart}` |
| `preview {region}` comes back blank | Without `artboard`, `region` is measured from the active artboard, which a script that adds or activates artboards changes: give `preview {artboard: k, region}` |
| "Closed …: the failed call created it" | A failed call (or a `batch` with `rollback`) closed the empty document it had made: start again with `documents new` |
| A batch step failed | Earlier steps stayed (unless `rollback: true`); read `failed_step` and resend from there — `swatches add` and `styles create` are safe to repeat |
| "No layer named Layer 1" in a non-English UI | Use `@first` / `@active`; "Layer 1" also finds the localised default layer |
| A script error | The message has the line in **your** code, or says it came from an `AIA` helper |
| `preflight` RGB on a linked image | Convert the image to CMYK, or embed it (Illustrator converts on embed) |
| Windows: "Path too long for Illustrator" | Illustrator can't save or open a path of 260+ characters (it would open a dialog and wait): save to a shorter folder. Exports to long paths work |
| Windows: calls hang after the user clicks into Illustrator | A dialog is waiting, often "Some files are missing or modified in the Links panel" (a document with a broken or changed link). Ask the user to answer it; then `status` |
| Windows: "An Illustrator process exists but does not answer" | Illustrator is still starting (retry in a few seconds), or it crashed and Windows Error Reporting holds a frozen copy: ask the user to close the error report (or end Illustrator and "Windows Error Reporting" in Task Manager), then `status {launch: true}` |
| Windows: "Illustrator runs as another user or elevated" | Illustrator and the MCP client run at different levels (one "as administrator"): restart one so both match |

## 8. What to tell the user when done

Where the file is and its artboards; what preflight found (errors fixed, warnings accepted); differences from any
reference and why; how to rebuild (the builder file and its args); anything skipped.

## Recipes: ready builders

`run_script {recipe: "list"}` names the built-in builders and their options; run one with
`run_script {recipe: "calendar-month", args: [{year: 2027, month: 1, lang: "uk", week_numbers: true, x: 10, y: 10, w: 180, h: 120}]}`.
Positions and sizes are in session units, type sizes in pt; each recipe builds into the active document as one named
group and returns what it made.

| Recipe | Builds |
|--------|--------|
| `print-product` | Sets up a print product (28: cards, postcards, flyers, letterhead, envelope, booklets, tri-/bi-folds, posters, roll-ups, banner, calendars, stickers, sticker sheet, roll label): artboards at trim size and named (front/back, pages ×4, outside/inside, months), a locked non-printing **Print guides** layer (safe area, bleed, folds, spine gutter, wire-o zone, hanger, grommets, hidden base), a `CutContour` spot die line (shape or a contour around the art), 1:10 above 5 779 mm; returns trim, bleed, safe, ppi and the export. Requirements per product: [print-products.md](../plugin/skills/illustrator/print-products.md) |
| `calendar-month` | Month + year title, weekday row, date grid with weekends coloured, optional ISO week numbers; paragraph styles per role, named by size and any non-default font or colour (`Cal Title 38pt`, `Cal Title 38pt Month 07`, `Cal Date 24.8pt` …): months with the same look share styles, a month in another colour gets its own; `lang` en / uk, Monday or Sunday first |
| `labels-sheet` | A cols × rows grid of labels with centred or left text (`\n` = new line) and optional borders; warns when there are more texts than labels |
| `business-card` | One card: colour band (left or top) running into the bleed, company, name, title, contact lines; 85 × 55 mm by default |
| `color-chips` | Chips with name and colour values, from given colours or the document's global and spot swatches |
| `barcode` | EAN-13 / UPC-A (check digit added, magnification 0.8–2.0, OCR-B digits) or QR (byte mode, UTF-8, ECC L–Q–M–H, versions 1–10) as vector rects in K 100 with a white quiet zone; named `barcode …` / `qr …` so `preflight` `barcode` checks it |
| `style-guide` | The document's global/spot swatches as chips and every paragraph style as a sample line, fitted to the width |

Use a recipe as a starting point, then adjust with the normal tools (swatches, styles, `modify_items`).

## Effects and prepress (0.4)

`effects {refs, add: [...], clear?}` applies live effects (they stay editable in the Appearance panel). Types and
their options (lengths in session units, opacity 0–100, colours as everywhere — CMYK, RGB, gray or a swatch of one):
`drop_shadow {x, y, blur, color, opacity, blend}` · `outer_glow` / `inner_glow {blur, color, opacity, blend, from}` ·
`round_corners {radius}` · `feather {radius}` · `blur {radius}` · `offset {distance, joins}` · `roughen {size, detail,
smooth}` · `zigzag {size, ridges, smooth}` · `pucker_bloat {amount}` · `transform {x, y, scale, rotate, copies}` ·
`{xml}` for anything else. Illustrator can't report effects back, so `get_items` doesn't show them; the returned `box`
includes them. `clear: true` resets the appearance to the item's fill and stroke. `path_ops {op: "expand"}` turns
them into plain art (needed by some print shops; raster effects become images).

Prepress: traps only when the printer asks for them (many trap in their RIP; trapping twice is wrong).
`preflight {trap: true | width}` lists untrapped edges, one line per pair of items with spread or choke and the band
count (it runs Illustrator's Trap on a scratch copy and removes it). `path_ops {op: "trap", refs, distance, tint}` runs
Illustrator's Trap (quirk C36) on a copy of `refs` (e.g. "artboard:0") and puts overprinting bands on a top layer
"Traps": only where inks meet, the lighter one spread or choked under the darker; process bridges (a shared ink),
overprinting items, white and paper get none; text stays live; a re-run replaces the bands in that area; delete the
layer to undo. `distance` = band width (default 0.25 pt), `tint` = share of the lighter ink in the band (0–1, default
0.4). Gradients, patterns and images are left out (warning): `path_ops {op: "trap_stroke", refs, distance}` gives
those a manual spread (an overprinting stroke of the item's own fill: trap the lighter colour into the darker).
`path_ops {op: "black", refs, distance}` fixes what `black_knockout` finds: 100 K text ≤ 24 pt and 100 K strokes are
set to overprint; a light text or shape lying wholly inside a rich-black shape gets a keep-away right under it (a
100 K copy with a stroke 2 × `distance`, default 0.25 pt, named "keep-away"), so C, M and Y stop that far from its
edge and a plate shift shows no colour fringe; a re-run replaces its keep-aways. Run it before `trap` (overprinting
black needs no trap). Trap widths per process (digital none, sheet-fed offset 0.05–0.1 mm, web offset 0.1–0.15 mm, flexo
0.1–0.25 mm, screen 0.25–0.5 mm) are in the `print-products` guide; ask the printer first. `preview` shows overprint
as printed (a yellow overprinting cyan renders green), so traps and overprinting black can be checked by eye.
`preview {plate: "C"|"M"|"Y"|"K"|"all"}` shows the separations of an artboard (CMYK document): one plate in grey (ink =
dark) or all four tinted in their inks (C M / Y K), from a CMYK raster export, so overprint is kept (cyan stays
solid under an overprinting black), with `coverage` per plate (`inked_pct`, `mean_pct`) and `max_ink_pct`. Spot
inks show as their process mix and are listed under `spots` (no spot plates). A PDF
export of a document with a printing "Traps" layer is marked `/Trapped True` (Info and XMP; Illustrator always writes
False) and its result says `trapped: true`; `swatches {action: "convert", mode: "cmyk" | "rgb" | "gray", refs?}`
converts colours through the document's profiles (no refs: the whole document, and its colour mode for cmyk / rgb);
`export {format: "pdf", output_intent: "FOGRA39"}` sets the PDF/X output intent to an installed CMYK profile (name or
part of it, or an .icc path; an ambiguous name lists the candidates). The CMYK numbers are not converted: the intent
tells the press what they were made for. `export {format: "pdf", marks: true}` adds printer's marks outside the
bleed: trim marks and registration targets in the Registration colour (`/All`, every plate) and a CMYK colour bar;
MediaBox and CropBox grow 30 pt around the BleedBox, TrimBox and BleedBox stay. Only when the printer asks (most
impose and add their own); no page-info text (PDF/X needs embedded fonts). `export {format: "pdf", impose: "saddle"}`
turns a one-file booklet into printer spreads: sheet sides of two pages in saddle-stitch order (n|1, 2|n−1, …, padded
with blanks to a multiple of 4), each page cut at its trim on the spine and keeping its bleed outside; the reply
says `imposed {pages, blanks, sheets}`. No creep (the printer's job). With `marks` the marks go around the sheets.

Visual diff: `preview {reference}` lists `differences` — `shifted` (with `shift` [dx, dy]: move the `items` by the
opposite), `missing`, `extra`, `changed` — so fixes go straight to the right items.

## Production runs (0.3)

**Variable data** — `data_merge`. Build one template (artboard 0, or give `refs`):

| In the template | Gets |
|---|---|
| `{{field}}` anywhere in a text | the value, in the placeholder's style (several per text are fine) |
| item named `{{field}}`: text frame | the whole contents |
| item named `{{field}}`: linked image | relinked to the value (a file path, relative to the data file), fit inside the old box, centred; empty → hidden |
| item named `{{field}}`: symbol instance | the symbol with that name |
| item named `{{field}}`: path, compound path, group | fill colour (any colour spec, e.g. `swatch:Gold`) |
| item named `{{?field}}` | shown only when the value is non-empty and not `0` / `false` / `no` / `off` |

Always `dry_run: true` first: it lists the template's fields, `missing_in_data` and `unused_columns`. Modes:
`artboards` (default; one per row, laid out right of the existing ones; `name` pattern, `columns`, `spacing`), `grid`
(n-up; `grid {cols, rows, dx, dy}`: copies per artboard, the first where the template sits), `files` (one export per
row; `export {format, path: "out/{Name}.pdf", …}`; the document ends as it was). `remove_template: true` deletes the
template and its artboard afterwards. A row with a missing image is reported in `problems` and the run goes on.
Illustrator's canvas (227 in square) and its 1000-artboard limit cap one document: use `offset`/`limit` per document,
or `files`.

**Many files** — `batch {files, steps, …}`: paths, folders (their .ai/.pdf/.eps/.svg) or `*.ai` globs. Each file:
open → steps → save → `export` (`{name}` in the path = the file's stem) → close. `save: "copy"` (default) writes into
`out_dir` and refuses the originals' folder; `"in_place"` overwrites (only when the user asked); `"none"`. Files open
in Illustrator are skipped. Run `dry_run: true` first: it opens, runs and reports, then closes without saving.

**Recolour** — `swatches {action: "recolor"}`: every fill, stroke, text run and gradient stop goes to the nearest
target swatch (`to`: names or `"group:Name"`; default all global and spot swatches) if it lies within `tolerance` (CIE76
ΔE without a colour profile, default 20), or follows an explicit `map {"cmyk(0,90,80,5)": "swatch:Red"}`. Tints of a
swatch match by the swatch's colour and stay tints. Gradients are recoloured once per gradient (they are document-wide).
`dry_run` reports `colors` and `unmatched` first. Brand libraries: `swatches {action: "import", path: "brand.ase"}`.

**Lean tool list** — with `CHANDELIER_TOOLS=lean` only `status`, `documents`, `batch`, `run_script`, `preview`,
`export`, `find_items`, `get_items` and `tools` are listed. `tools {}` lists the rest, `tools {query}` searches,
`tools {name}` returns a schema, `tools {call, args}` runs one; step tools also work inside `batch`.

## Working from the Chandelier panel (0.5, experimental)

Only when the `events` tool is listed (server started with `CHANDELIER_TRANSPORT=panel`; the designer opened Window >
Extensions > Chandelier). Design and trials: [panel plan](panel-plan.md).

- **Requests** from the designer come as `message` events — or, in channel mode (`CHANDELIER_CHANNEL=1`), straight into
  the conversation as `<channel source="…" doc="…" selection="1: Headline (TextFrame, uuid 683)">make this red</channel>`.
  "This"/"it" = the selection: its uuids are refs, no search needed.
- **Attachments** can clarify where the designer wants an edit. For an event with `image`, call `events {image: messageId, chat_key: chatKey}` before acting. For a channel message, use its `image_message_id` and `chat_key`.
- **Loop** (listening mode): `events {since, wait: 300, types: ["message"]}` → do the request → check briefly →
  `events {since: next, say: "Done: … (what changed)", wait: 300, types: ["message"]}`. Messages written before your
  first call are not lost: unread ones are always returned. In channel mode don't wait: act, then `events {say}`.
- **Answers** with `say` are short: what changed (before → after), or one question when the request is ambiguous. Stop
  listening when the designer says they're done; mention unsaved changes.
- **Watching the designer:** `events {types: ["selection"], wait}` waits for a selection ("select the headline and
  I'll fix it"); `after_agent: true` marks changes that followed your own call; `state` is the current document and
  selection. Don't change the designer's documents beyond what they asked.

## Reference: `AIA.*` helpers in `run_script`

Positions and sizes in session units (default pt, artboard top-left, y down); font size, leading, tracking and
stroke width always pt. Options are the **last** argument, an object.

| Helper | Does |
|--------|------|
| `AIA.doc()` | active Document (error if none) |
| `AIA.layer(name)` / `AIA.fresh(name)` | get/create a layer and make it active / the same, emptied first |
| `AIA.group(name, parent?)` | new group in a Layer or GroupItem |
| `AIA.swatch(name, color)` | global process swatch (create/update) → use `"swatch:Name"` |
| `AIA.pstyle(name, {font, size, color, leading, tracking, hscale, align})` | paragraph style (create/update); `hscale` = horizontal scale in % |
| `AIA.text(str, {x, y, font, size, color, align, style, leading, tracking, hscale, name, parent})` | point text, y = baseline, `\n` = new paragraph; removed again if styling fails |
| `AIA.rect / ellipse(x, y, w, h, {fill, stroke, sw, name, parent})` | shapes |
| `AIA.line(x1, y1, x2, y2, {stroke, sw, cap, dash, …})` · `AIA.path([[x, y], …], {closed, …})` | lines and polylines |
| `AIA.svgPath(d)` | parse SVG path data (create_path uses it) |
| `AIA.font(name)` | TextFont by fuzzy name ("Arial Bold" → Arial-BoldMT) |
| `AIA.color(spec)` / `AIA.colorStr(color)` | colour string ⇄ Illustrator colour |
| `AIA.find(name)` / `AIA.refs(ref)` / `AIA.walk(fn, root?)` | find by name / resolve a ref / visit every item fast |
| `AIA.box(item)` | `[x, y, w, h]` visible bounds (clipping groups: the mask) |
| `AIA.at(k, fn)` | run `fn` with coordinates from artboard k's top-left |
| `AIA.P(x, y)` · `AIA.u(v)` · `AIA.mm(v)` | session point → document coordinates · session units → pt · mm → pt |
| `AIA.json(v)` / `AIA.parse(s)` | JSON in ES3 |
| `AIA.warn(msg)` | add a warning to the call's result |

ExtendScript is ES3: `var` only; no arrow functions, `let/const`, template strings, `Array#map/forEach/indexOf`,
`JSON`. Never read a paragraph or character style's attributes (crashes Illustrator; `run_script` refuses such
code): read a text range's `characterAttributes` instead, or `styles list` (a `sample` from a text using the style). To change a style's paragraph
attributes in raw code, keep the style in a variable first: `var st = doc.paragraphStyles.getByName(n);
st.paragraphAttributes.spaceBefore = 5` (a chained `getByName(n).paragraphAttributes.… =` fails, quirk C24), or use
`styles update`.

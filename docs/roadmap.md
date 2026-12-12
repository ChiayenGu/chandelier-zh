# Roadmap

Last updated: 2026-12-09 · Legend: ✅ done · 🔄 in progress · ⏳ to do · ❓ needs decision · 🧊 later · ❌ rejected

Current release: **0.8.5** (2026-12-05). What each release added and the dated log of every change:
[CHANGELOG](../CHANGELOG.md). Known bugs and unverified parts: [bugs.md](bugs.md).

This page keeps what is open and what is next; finished phases and milestones are one row each below; their
checklists are in git history (before 2026-11-27 this file held them in full) and in the changelog.

## Open

### More print checks (owner 2026-12-05: all five high ones, one by one, through the skill) — high ones done

What printers' preflight rejects beyond trapping: [research/print-requirements.md](research/print-requirements.md).

- [x] ✅ Total ink coverage (2026-12-05): `preflight` `ink_limit` on fills, strokes, text, gradient stops and global
  swatch tints above `limits.ink` (default 300 %, 0 = off); per-process table in the `print-products` guide; images
  not measured (Illustrator can't read their pixels); live `test/live-print-checks.mjs`
- [x] ✅ Finishing plates (2026-12-05): `preflight` `special_plate` (die / crease / score / perf / white ink / varnish /
  spot UV / foil / emboss by swatch name: spot, 100 %, overprint, die lines stroked; process colour on such a layer);
  fix: new `modify_items {overprint}`; live `test/live-print-checks.mjs`
- [x] ✅ Reversed (2026-12-05): `preflight` `reversed`: light text < `limits.reversed` (7 pt) and strokes <
  `reversed_line` (0.3 pt) on a ≥ 100 % ink shape below; per-process values in the `print-products` table; live
- [x] ✅ Safe area (2026-12-05): `preflight` `unsafe`: text and `logo*` / `qr*` / `barcode*` items outside the recipe's
  safe areas, across folds or spines, in keep-clear zones; without guides `limits.safe` (3 mm) from the trim; live
- [x] ✅ Tint limits (2026-12-05): `preflight` `tint`: an ink under `limits.tints[0]` (3 %) drops out, one ink or a spot
  tint over `tints[1]` (95 %) prints solid; per-process values in the `print-products` table; unit + live
- [x] ✅ Four-colour text and greys (2026-12-05): `preflight` `multi_ink` (text < 12 pt / strokes < 1 pt in 3+ inks;
  C+M+Y greys without K); unit + live
- [x] ✅ Duplicate spot names (2026-12-05): `preflight` `spot_duplicate` (case, spaces, PANTONE/PMS, paper suffix
  ignored); unit + live
- [x] ✅ PDF/X-1a or X-3 export with transparency (2026-12-05): `export` warns (count of items with opacity or a blend;
  live effects can't be read); live
- [x] ✅ Image profile mismatches (2026-12-05): `preflight` `image_profile` (embedded ICC of linked CMYK JPEG / TIFF /
  PSD vs `doc.colorProfileName`); TIFF colour mode read for `rgb_in_cmyk` too; unit (synthetic files) + live (sips);
  found and fixed bug #42 on the way
- [x] ✅ Barcode / QR (2026-12-05): `barcode` recipe (EAN-13, UPC-A, QR v1–10, K, quiet zone) + `preflight` `barcode`
  (inks, red-light, module / magnification); unit + live (`test/live-barcode.mjs` reads the PNG export back with
  Apple Vision)
- [x] ✅ Printer's marks (2026-12-05): `export {marks: true}` draws trim + registration marks (`/All`) and a CMYK
  colour bar outside the bleed with pdf-lib; no page info (PDF/X fonts); unit + live
- [x] ✅ Separations view (2026-12-05): `preview {plate}` (C/M/Y/K or all four; CMYK TIFF export split in Node,
  overprint kept; coverage per plate; spots shown as process, named); unit + live `test/live-plates.mjs`
- [x] ✅ Saddle-stitch imposition (2026-12-05): `export {impose: "saddle"}` (printer spreads with pdf-lib: order,
  blanks, cut at the spine, bleed outside; no creep); unit + live `test/live-impose.mjs`

### Trapping (owner, 2026-12-05) — high priority

Print trapping: overlap abutting inks slightly so press misregistration shows no white gaps. Today only a manual
spread exists (`path_ops {op: "trap"}`: an overprinting stroke all round, direction picked by the agent). Research
and gaps: [research/trapping.md](research/trapping.md).

- [x] ✅ Spike (2026-12-05): Illustrator's Trap runs from a script as the live effect "Adobe Pathfinder" command 12
  on a duplicate + `expandStyle`, no dialog; it picks spread/choke, skips process bridges, overprint, white and
  paper; not gradients or stroke edges; 301 objects in 153 ms. Decision: build on it
  ([trapping.md § Spike](research/trapping.md), quirk C36)
- [x] ✅ `preflight` (2026-12-05): `trap: true | width` = untrapped edges, one line per item pair with spread / choke
  and band count (Illustrator's Trap on a scratch copy; bands already on "Traps" count as done); `black_knockout`
  (100 K text ≤ 24 pt / strokes ≤ 2 pt knocking out of colour); `rich_black` (text < 12 pt / strokes < 1 pt);
  `test/live-trap.mjs`
- [x] ✅ Automatic traps (2026-12-05): `path_ops {op: "trap", refs, distance, tint}` = Illustrator's Trap on a copy,
  bands on a top layer "Traps" (unlocked, so it can be deleted), strokes outlined in the copy, overprinting items
  left out, a re-run replaces the bands in its area; text stays live; the old stroke spread is `trap_stroke`
  (gradients, images)
- [x] ✅ Black (2026-12-05): `path_ops {op: "black", refs, distance}`: 100 K text ≤ 24 pt and 100 K strokes overprint;
  a light text or shape inside rich black gets a "keep-away" (100 K copy with a 2 × width stroke right under it); a
  re-run replaces them; live in `test/live-trap.mjs`
- [x] ✅ Trap widths per process (2026-12-05): table in the `print-products` guide (digital none, sheet-fed offset
  0.05–0.1 mm, web 0.1–0.15, flexo 0.1–0.25, screen 0.25–0.5) and the agent guide; ask the printer whether they trap
  in the RIP first; `black` always. Presets as tool values dropped: the schema budget is nearly spent and a table
  the agent reads does the same
- [x] ✅ See and mark (2026-12-05): `preview` (imageCapture) already renders overprint as printed (yellow overprinting
  cyan → `#009640`), no separate view needed; Illustrator writes `/Trapped /False` in every PDF/X, so `export` sets
  Info `/Trapped /True` + XMP `pdf:Trapped` when a printing "Traps" layer has bands (`trapped: true` in the result);
  unit `trap.test.ts`, live `test/live-trap.mjs`
- [x] ✅ Tests and docs (2026-12-05): live `test/live-trap.mjs` (preflight trap / black_knockout / rich_black, trap →
  Traps layer, re-run, black + keep-away, `/Trapped`), unit `trap.test.ts` (black kinds, `/Trapped`); neutral density
  and bridges are Illustrator's (checked live, not re-implemented); agent guide, skill, print-products guide, plan,
  README and its 8 translations

### Recreation quality and cost (from milestone 0.6)
- [x] ✅ `scene` runs use more calls than the manual method on flat art (F23): measured on the suite (finished
  2026-12-03, [benchmarks § 2i](research/benchmarks.md)): every case where the scene was tried took more calls (09,
  05, 07), only 09 (illustration) gained; layout cases skip it and are fastest. The guide now sends small flat logos
  from small JPEGs to construction (recreate-scene § 5.0)
- [x] ✅ Suite pairs on the F38 build (2026-11-28, [benchmarks § 2i](research/benchmarks.md)): all runs done (07 v2, 01 Run 4, 02 Run 2 on 2026-12-03: owner, all three perfect)
  ([recreate-testing.md](recreate-testing.md))
- [ ] ⏳ Recreate suite: case 03 waits for a better reference; the owner adds a logo, an illustration, a poster and a
  label (cases live in the git-ignored `tmp/recreate-suite/`)
- [x] ✅ Fresh subagent on a second free-form image; target a few minutes in 3–4 rounds (the ribbons job: ~12 min,
  67 calls, 202 k tokens): met by the suite's free-form cases (2026-11-27 … 12-03): 09 illustration v8 4.0 min / 33
  calls, 06 foil logo v4 5.7 min / 40 calls, 05 sign panel v3 4.3 min / 29 calls ([benchmarks § 2i](research/benchmarks.md))
- [x] ✅ Fresh-agent trial on a machine without Pillow (2026-12-09): suite case 08 v5 on this Mac (no PIL) used only
  `preview {image}` and `scene` for image work, no Python ([benchmarks § 2i](research/benchmarks.md))
- [ ] 🧊 Scene speed and quality ideas (analyze is ≤ 2.3 s of 5–11 min runs, so fewer calls first; region-step and
  fitting ideas, ramp hints, render-and-compare) — [scene-plan § 10](research/scene-plan.md#10-future-ideas-speed-and-quality-2026-11-27)

### Vectorization parity with PerfectVector (owner, 2026-11-28)

Goal: `scene` on flat art as clean as PerfectVector, no settings — on their public 8-image benchmark mean match
≥ 99.0 % (2026-12-02: 98.67, 0.7.0: 98.04, baseline 96.82, theirs 99.13), total anchors ≤ 8 000 (2026-12-02:
8 034, 0.7.0: 8 324, baseline 19 118, theirs 7 751); defects 2 101 vs theirs 652 (`pv-bench` prints both). Findings, baseline and the
plan: [perfectvector.md](research/perfectvector.md); data `bench/pv-fetch.sh`, score `node bench/pv-bench.mjs`.

- [x] ✅ P0 harness (2026-11-28): their scorer reproduced exactly (`pv-bench --check`), scene → SVG offline, live
  build → export → `--svg` equals the offline score; fixed `scene build` on large scenes (clipped batch reply)
- [x] ✅ P1 (2026-11-28): border patches join a near neighbour, fringe-only inks fold into their major ink — anchors
  19 118 → 13 774, fills 82 → 65 (= theirs), match 96.82 → 96.91 %; suite est_rmse equal or better on all nine
- [x] ✅ P2 (2026-11-29): sub-pixel edge points, fit polish (no new anchors), tips as corners, primitives on sub-pixel
  points — match 96.91 → 97.44 %, anchors 13 774 → 13 464; suite est_rmse better on 8 of 9, equal on 1
- [x] ✅ P3 (2026-11-29): same-ink pieces linked through what lies on them drawn as one shape at the group's place
  in the stack (an outline under its fills, as one silhouette) — anchors 13 464 → 7 292 (theirs 7 751), match
  97.44 → 97.59 %; suite anchors −3 to −36 %, est_rmse equal on 7, better on 1, 01 +0.006 (counters are holes now)
- [x] ✅ one path per piece of a group (owner, 2026-11-29); automatic primitives kept only within 0.1 px of the fit,
  rectangles refined onto sub-pixel points — match 97.93 → 98.01 %, elements 131 → 488 (theirs 748)
- [x] ✅ P4′ (2026-11-29, owner chose it over arcs): inks follow the image — `sameInks` folds a colour split in two,
  more inks when flat areas match none (`colors` not given) — match 97.59 → 97.76 % (still life 94.73 → 96.02), anchors
  7 292 → 8 324; leaf veins measured at < 0.1 point (not built)
- [x] ✅ P5 (2026-11-29): tangent tuning in `fitCurve` (same anchors, match 97.76 → 97.93 %, analyze +41 %);
  `normal` tolerance stays 1.5 (1.0 would add +0.20 for +16 % anchors); suite est_rmse better on 8 of 9
- [x] ✅ Shape models and the worker pool (2026-11-29, 0.7.0; row in [Done](#done)) — match 98.01 → 98.04 %
- [x] ❌ Bakery stalk 11 (2026-12-02, closed): its middle part stays traced (`leaf+trace+quad`, 14 anchors); the gain
  is 2–3 anchors on one stalk, and the bakery now draws 446 anchors to PerfectVector's 698 — not worth a new model
  kind or a looser gate
- [x] ✅ Defect count next to pixel match (2026-12-02): `bench/pv-defects.mjs`, printed by `pv-bench` for ours and
  PerfectVector's SVG — kinks, spurs, specks, slivers, error blobs ([vectorizers.md § Results](research/vectorizers.md#results-2026-12-02))
- [x] ✅ Visual defects the pixel metric hides (owner, 2026-11-29, live P5 run): (1) kinks and steps at junctions; (2)
  lumpy bands; (3) spurs and slivers at three-way junctions; (4) thin lines broken into dashes and specks. 0.8 steps
  1–15 (2026-12-02), own path on top, ours / PerfectVector: kinks 302 / 308, spurs 11 / 10, specks 36 / 30, slivers
  75 / 62, all 1 583 / 641 — what is left is error blobs (edges 1–3 px off), the 0.8 targets met; lumpy bands are the
  models' `stroke` / `band` (an automatic stroke measured in step 13, nothing to add)
- [x] ✅ Scene edit gaps found on the bakery real job (2026-11-29; done 2026-12-02): `drop < % fill none | fill rF`;
  `drop in|out circle cx cy r` and `drop out x y w h` (every region wholly inside / outside)
- [x] ✅ Smoother outlines on JPEG artwork (the bakery job's wheat kernel edges followed its wobble; the job's image
  is the benchmark's bakery JPEG): looked at again 2026-12-02 — the kernel edges are smooth (sub-pixel search ±4.5 px,
  step 3; strong-edge tolerance, step 9; fringe strips gone, steps 11–15); bakery 98.96 %, 4 inks as PerfectVector
- [x] ✅ Text in the benchmark: pv-bench runs defaults, so letters come back as traced shapes (as PerfectVector's do);
  real jobs box text for live text. The summary hint `text? "text x y w h"` (2026-12-02) checked on the recreate
  suite: it fires on the four text-heavy cases (wall and desk calendars, packaging, business card), its first boxes
  on a title and a contact line — real text lines
- [x] ✅ P6 gate: recreate suite owner verdicts — owner: good (2026-12-03), on the 05 and 09 runs without one (labels and benchmarks § 2i)

### Print products (owner, 2026-12-03)

- [x] ✅ Requirements and set-up for print products: guide `print-products` (general rules; trim, bleed, safe, ppi and
  notes for 28 products in four groups) and the `print-product` recipe (artboards, Print guides layer, folds, spine,
  wire-o, hanger, grommets, hidden base, `CutContour` die line incl. contour around the art, 1:10 above 5 779 mm);
  unit test keeps guide and recipe equal; `test/live-print-products.mjs` passes (Illustrator 29.1.0, macOS 27.2)
- [x] ✅ Field test with fresh agents (guide from `status {guide}`, briefs in git-ignored `tmp/print-field/briefs.md`,
  one labelled document per case): A booklet ✅ 1.7 min · 8 calls, found bugs #34 (PDF preview offset) and #35
  (export key in the guide), both fixed; B contour sticker ✅ 1.3 min · 11 calls (one detour: recoloured a compound
  path with raw ExtendScript instead of `modify_items`); C roll-up ✅ 1.6 min · 10 calls (2 failed: guessed the guide
  name "print", now resolved to the only section it starts; Illustrator was not running, owner started it), base and
  rail zones empty, PDF/X-4 860 × 2010 mm, preflight 0/0; D tri-fold ✅ 2.2 min · 17 calls, panels 97/100/100 and
  100/100/97 in the right order, text off the folds, found bug #36 (a PDF export held only the active artboard,
  fixed) and two detours, both fixed: a missing font's error now names installed families to pick from, and
  preflight warns `variable_font` before the export does. Owner's verdict on all four: approved (2026-12-03)
- [x] ✅ More products (2026-12-03): perfect-bound covers (`cover-perfect-a5|a4`: back · spine · front, spine from
  pages × paper or the printer's width, hinges), door hangers (`door-hanger`, `-us`: outline and hole on CutContour),
  table tents (`table-tent-a6|dl`: fold across the middle, top panel upside down); boxes and presentation folders:
  the guide says to place the printer's own die (glue flaps, locks and board thickness are theirs), no generator.
  Live `test/live-print-products.mjs`

### 0.8 — fewer visible defects (proposed 2026-12-02; released as 0.8.0, 2026-12-03)

Targets on the 8-image benchmark: match ≥ 98.6 % (now 98.81 ✅), anchors ≤ 8 000 (7 399 ✅), defects ≤ 1 800 counting only joints where their own path shows (1 583 ✅; 1 820 all);
recreate suite est_rmse equal or better; the owner's look at a live build.

- [x] ✅ Live check of the 2026-12-02 build (no release): `live-scene` passes, the fox built live scores as offline
- [x] ✅ Step 1: error patches sorted by cause (`pv-bench --causes`): edge 1 183 patches / 16 704 px (PerfectVector
  108 / 1 114), missing 422 / 18 442 (63 / 2 139), extra 67 / 3 118, bulge 51 / 3 042, junction 49 / 2 512, input
  133 / 2 069, ink 43 / 1 832 ([perfectvector.md](research/perfectvector.md))
- [x] ✅ Missing: thin lines kept and rejoined, light bands inside soft shading. Steps 10, 13 and 14 (2026-12-02):
  lemon lines kept, still-life stems whole, small dots kept and sized by ink coverage (the watering can's holes); the
  still life's missing pixels 9 692 → 5 163. The pot rim's light band (ΔE ~10 from the pot) left: within the merge
  distance that keeps one ink's JPEG blocks together ([perfectvector.md](research/perfectvector.md))
- [x] ✅ Edge (2026-12-02): the sub-pixel estimate could not reach edges whose crack is over 1 px off (14–17 % of
  points on bakery and fox); search ±4.5 px with a 3 px cap — match 98.23 → 98.37 %, anchors 8 214 → 8 074, defects
  2 918 → 2 666. The lemon's "edge" patches are hairlines beside thicker lines (the thin-line item above)
- [x] ✅ Extra, bulge, junction (2026-12-02): the largest patches (the fox wedge, the bakery pin) were one dark colour
  split into two inks stacked apart; two dark inks (L < 25) now fold up to ΔE 8 — match 98.37 → 98.39 %, anchors
  8 074 → 7 600, defects 2 666 → 2 535. Bulge and junction left: 30 and 39 small patches
- [x] ✅ Anchors back under 8 000 (7 600, 2026-12-02) — spent again by step 5 (8 413)
- [x] ✅ Step 5, the lemon's lines (2026-12-02): its edges sit right on average (moving the threshold, coverage-placed
  thin strokes and gap keeping measured, not taken); the loss was fit precision. The default fit tolerance follows
  the edge's contrast: half on edges whose inks differ by ≥ 128 in a channel, twice on the rest — match 98.39 →
  98.60 %, defects 2 535 → 2 256, anchors 7 600 → 8 413 (lemon 96.33 → 96.96)
- [x] ✅ Step 6, anchors under 8 000 again (2026-12-02): a stacked shape traced the edges of the shapes above it
  again, underneath them (still-life edges drawn up to 13 times); those hidden runs now cut across what covers them
  (`cutHidden`) — anchors 8 413 → 7 971, match 98.60 → 98.62 %, defects 2 256 → 2 228
- [x] ✅ Step 7, kinks (2026-12-02): hidden joints smoothed (−53 kinks); a visible-only count (own path on top:
  `topIds`, both SVGs — PerfectVector 652 → 641, ours 2 172 → 1 938); and the fox outline / bakery "1" holes fixed
  (thin dark pieces dissolved into each other, then into the fill) — match 98.62 → 98.67 %, defects 2 228 → 2 101,
  anchors 7 971 → 8 034
- [x] ✅ Step 8, junction kinks (2026-12-02): a JPEG fringe whose contact with one side was split by specks now
  dissolves (share against solid neighbours), and edges turning up to 40° at a junction share a tangent (was 30°) —
  visible kinks 364 → 317 (PerfectVector 308), anchors 8 034 → 7 904, match 98.68 %, defects 2 101 → 2 058 (own
  path on top 1 874 → 1 827). Kinks inside an edge are corners the original has
- [x] ✅ Step 9, error patches (2026-12-02): strong edges of a shape under 6 px wide (a line) fit at 0.4 × the
  tolerance, other strong edges at 0.55 × (was 0.5 for both) — match 98.68 → 98.70 %, anchors 7 946, defects
  2 058 → 2 014 (own path on top 1 827 → 1 782: under the target); lemon 96.96 → 97.10 %. Hairlines under 1 px and
  the still life's pale veins measured, not the lever
- [x] ✅ Live build of the step 9 code (2026-12-02, `tmp/perfectvector/out/pv-bench-live-step9.ai`): live = offline
  (98.70 %, 7 940 anchors, 1 784 defects own path on top)
- [x] ✅ The owner's look at that live build (2026-12-02): "fox — some gaps in lines; bakery — some pixel artifacts;
  lemon — loses some elements"
- [x] ✅ Step 10 (2026-12-02): fox gaps — near-black quantizer clusters fold before regions (`foldDark`); lemon — thin
  lines alone on the paper kept (`mergeRegions`); a `cubicT` handle blow-up (suite 07 out of memory) fixed. Match
  98.73 %, anchors 7 661, defects own path on top 1 726; fox 99.13 %, 8 fills
- [x] ✅ Step 11, bakery fringe artifacts (2026-12-02): dark strips at a dark shape's lightness join it (JPEG chroma
  blur); a quantizer ink made only of strips is not "an ink of its own" — its strips go by lightness between two
  shapes, its dark ones at any contact. Bakery 9 → 4 inks (= PerfectVector), defects 207 → 161; benchmark 98.74 %,
  7 545 anchors, own-path defects 1 683
- [x] ✅ Step 12, the bakery stem's navy line (2026-12-02): a strip nearly one side's colour goes to that side whole (it
  had been flooded by the yellow round it); lone dark inks and much larger dark shapes take dark strips at any
  contact — bakery 98.77 %, defects 139; benchmark 98.75 %, 7 609 anchors, own-path defects 1 673
- [x] ✅ Step 13, broken lines (2026-12-02): near-colour pieces go whole to their neighbour — still life 97.17 →
  97.45 %, bakery 98.92 %; benchmark 98.81 %, 7 290 anchors, own-path defects 1 535; suite better on six of nine
- [x] ✅ Step 14, missing details (2026-12-02): small dots inside a shape kept and drawn at the area their ink covers —
  the rose's holes back; benchmark 98.81 %, 7 419 anchors, own-path defects 1 592; suite better on five, 02 +0.003
  (more of its small text kept)
- [x] ✅ Step 15, the bakery's last black wedges (2026-12-02): a fringe ink is one with no region 3 px wide *and*
  200 px; its strips up to 5 px join a dark neighbour at any contact — bakery 4 inks (= PerfectVector), 98.96 %;
  benchmark 98.81 %, 7 399 anchors, own-path defects 1 583
- [x] ✅ The owner's look at the live build of the step 15 code (artboards 24–31 of `tmp/perfectvector/out/pv-bench-live-step9.ai`; live = offline: 98.81 %, 7 395 anchors): "perfect — only a few artifacts on the fox's eyes" (2026-12-03)
- [ ] 🧊 Fox eyes (owner: "not critical"): a brownish JPEG fringe sliver in an ink of its own (`#d5783b`) under each eye,
  and the dark lower eyelid line drawn thinner than the original; already so at step 9
- [x] ✅ Owner (2026-12-02): "lemon missed part of branch" — the step 10 line rule kept a light speck inside the black; fixed (the kept line must be darker than its ground), lemon 97.16 %
- [ ] 🧊 The lemon's lines are drawn thinner than the original (too light 16 699 px vs PerfectVector's 9 931) and lose
  their faint tapered tails (its "missing" patches: 1 692 px). Measured 2026-12-02: an edge at half the profile's own
  peak (not half the ink) for bands that never reach it — lemon −0.04 %, not taken; the thinning has another cause
  too. A variable-width stroke model; later
- [x] ✅ The owner's look at the live build of the step 10 code (artboards 16–23 of `tmp/perfectvector/out/pv-bench-live-step9.ai`; live = offline): "better but not ideal" (2026-12-02)

### From open-source tracers (2026-11-30)

Potrace, VTracer, Vecto 0.4.2 and AutoTrace, read against the current fitter. `scene` already shares each boundary,
places sub-pixel points along an edge, and sharpens a corner that sits in the middle of one edge. The six items are
what they still do and we skip; each is scored on `pv-bench` and on the defect count above. Sources, what is already
in the pipeline, and what was not taken (vendoring, arcs, speckle deletion, a learned model):
[vectorizers.md](research/vectorizers.md).

Results of all six (2026-12-02): [vectorizers.md § Results](research/vectorizers.md#results-2026-12-02).

- [x] ✅ Junctions off the pixel grid (defect 1; 2026-12-02, `subpixel.ts` `moveJunctions`): a junction of three or
  more edges moves onto the least-squares lines of its edges (≤ 1.5 px), every edge gets that point — kinks 967 → 867
- [x] ❌ A near-straight cubic becomes a line (2026-12-02): tried at 0.5 and 0.3 px, no gain (match −0.02, defects
  +68 at 0.5); not taken
- [x] ✅ Price a wobble by its length (2026-12-02, `fitCurve` `run`): a curve off its points by over a third of the
  tolerance on one side for over 15 px is split — match 98.04 → 98.20 %. The cut at inflections was not tried
  (extremes already cut most S-bends; it adds anchors)
- [x] ❌ Resolve a 2×2 checker before the boundary walk: measured 0–7 checkers per image after segmentation, so nothing
  to resolve; the spurs had other causes
- [x] ✅ Rejoin a broken thin line, then the existing `stroke` model with no hand edit (dashes and specks, defect 4;
  F18). 2026-12-02: a double line's white gap no longer dissolves into the black (specks 95 → 34); 0.8 step 13: the
  still life's stems cut by JPEG into pieces of three greens stay whole (pieces go whole to the green they are near)
  — match 98.75 → 98.81 %, anchors −319. An automatic stroke measured, not taken: the benchmark's constant-width
  bands are already the models' `stroke` / `band` ([perfectvector.md](research/perfectvector.md))
- [x] ✅ Join two neighbouring cubics when one stays inside tolerance (2026-12-02, `fitcurve.ts` `mergeJoints`):
  anchors 8 936 → 8 727, match −0.02; extremes keep their anchors

### The skill for other agents (owner, 2026-12-01)

Plain MCP carries no skills: Codex, Cursor and other clients get the tools, the server instructions (~1 KB) and two
prompts, but not `plugin/skills/illustrator/` (`SKILL.md` + `recreate-*.md`, ~55 KB), which only the Claude Code
plugin brings. Found when the owner installed Chandelier on Codex and found no skill.

- [x] ✅ **Skill through a tool** (2026-12-01): `status {guide: "main" | "recreate" | "recreate-scene" | …}` returns
  one file of the skill (front matter stripped, a note on fetching linked files); the skill ships in the npm package
  (`dist/skill/`); one line in the server instructions says to read it when no skill is loaded. Paid for by a shorter
  `status` description: tool list 59 961 → 59 943 chars
- [x] ✅ The same files as MCP resources `chandelier://skill/<name>` (Claude Code, Codex and other clients whose agents
  read resources)
- [x] ✅ Opt-in installer (2026-12-01): `npx chandelier-mcp install-skill [--codex] [--claude] [--dir <p>]
  [--uninstall] [--force]` copies the skill's `.md` files into `<CODEX_HOME or ~/.codex>/skills/illustrator`,
  `~/.claude/skills/illustrator` (only with `--claude`: the plugin already has it) or any `<p>/illustrator`; with no
  target, every agent found (Codex). A `.chandelier` marker holds the version: a folder without it is left alone
  (`--force` replaces it), and the server's instructions name a copy from another version. Cursor rules and Copilot
  instructions are not SKILL.md folders: `--dir` covers agents that read them, the rest use `status {guide}`
- [x] ✅ README Quick start: a "Codex, Cursor and other agents" paragraph

### Platforms and panel

- [x] Chandelier CEP: aligned chat and status layout, icon to send, nine interface languages (0.8.8; Chinese and English from PR #1), and non-destructive new chats with a resumable sessions list ([panel plan](panel-plan.md)).
- [x] Chandelier CEP chat attachments: select a PNG/JPEG or paste a screenshot, review it in the draft and transcript, and deliver it to the agent ([panel plan](panel-plan.md)).
- [x] Package the optional Codex bridge with Chandelier and run its CLI integration test in CI ([panel plan](panel-plan.md#codex-bridge)).
- [x] Detect local assistants, route panel messages by selection, and start the Codex bridge from the panel ([panel plan](panel-plan.md#codex-bridge)).
- [x] ✅ GitHub Packages (owner, 2026-11-29): publishing a GitHub release runs `.github/workflows/github-packages.yml`,
  which publishes `@acidka/chandelier-mcp` to GitHub's npm registry (the scoped name only there; npmjs keeps
  `chandelier-mcp`); 0.7.0 published through it; in the release order in AGENTS.md
- [ ] ⏳ Windows W1: what a modal dialog (e.g. from `menu_command`) does to the bridge — needs the owner at the VM
  ([windows-plan § 12](windows-plan.md), bug list V2)
- [ ] ⏳ Panel: a test on x64 Windows (V3), the hidden-panel check (V4, owner), a signed ZXP (needs Adobe's
  ZXPSignCmd and a certificate) — [panel plan](panel-plan.md)
- [ ] ⏳ `CHANDELIER_APP` on a machine with two Illustrator versions installed at once (checked against one install
  per platform)
- [ ] 🧊 macOS bridge: a pre-compiled AppleScript handler (~1 ms per call) — not needed while the MCP round trip is
  ~5 ms

### Constraints

- ❓ **Tool-list budget:** 60.1 of 61 KB (unit test; raised from 60 KB by the owner on 2026-12-01 for `run_script
  {unsaved_ok}` and `status {guide}`). A new tool option needs a trimmed description elsewhere or an owner decision on
  the budget; `CHANDELIER_TOOLS=lean` stays the answer for clients that load every
  schema.

## Future 🧊

- [ ] 🧊 UXP plugin transport when Illustrator UXP opens to third parties (~Q2 2027 beta, ~Q4 2027 GA)
- [ ] 🧊 Recording: turn a session's tool calls into a reproducible `.jsx` build script. On hold (owner, 2026-12-05)
- [ ] 🧊 Graphs from data; editing symbol contents. Graphs on hold (owner, 2026-12-05)
- [ ] 🧊 Arm D in the benchmarks: Adobe's official MCP when it ships in the stable app
- [ ] 🧊 **Plan-then-run approval mode** — the agent sends a whole job as one plan, the designer approves it once, it
  runs as one undo step ([proposal](research/plan-then-run.md)). On hold (owner, 2026-11-27; again 2026-12-05): built on branch
  `future/plan-then-run`, not merged; open before a merge: a Windows live run (C31), elicitation in real clients, a
  panel card review, scene build / data_merge in approval mode, fingerprint cost at 5 000 items, bug #27

## Done

| Phase / milestone | Finished | Exit result |
|-------------------|----------|-------------|
| Phase 0 — research and transport spike | 2026-11-22 | Persistent JXA bridge 0.7–5.8 ms per call vs 366 ms for ie3; plan, research, benchmark harness |
| Phase 1 — foundation | 2026-11-22 | MCP round trip p50 5.7 ms; 100 `batch` steps in one call (158 ms); `preview` images; Illustrator restart survived; uuids renumber on reopen, one call = one undo step ([verify-assumptions](../test/verify-assumptions.mjs)) |
| Phase 2 — create and edit | 2026-11-22 | Competitor parity for every core tool ([parity map](research/competitors.md#tool-parity-map)); 12-page calendar in 8 calls, 1.3 s, no `run_script` |
| Phase 3 — print and prepress | 2026-11-22 | PDF/X-4 with exact Trim/Bleed boxes (pdf-lib measured); preflight on a real price list without false spot or non-printing warnings; bleed really set on new documents (C18) |
| Phase 4 — agent efficiency | 2026-11-22 | Calendar macro C2: 2.0 min, 17 calls, 0.78 M tokens; server instructions, agent guide, short build loop, slim schemas |
| 🎯 MVP | 2026-11-22 | M2 (design from an image): C2 1.2 min / 11 calls / 0.42 M / 10 of 10, C1 1.5 min / 10 calls / 10 of 10; a client's desk-calendar page approved by the owner |
| Phase 5 — robustness | 2026-11-27 | MRAP retries, crash and hang detection with hints, `status.last_call`, safe restart, Node version guard, debug log, live suites with a document guard, ru_RU tests, the working document |
| 🎯 0.1 release | 2026-11-23 | v0.1.1: npm, Claude Code plugin (M2 through the plugin: 1.1 min, 10 calls, 10 of 10), Claude Desktop bundle |
| Phase 6 — distribution | 2026-11-27 | npm, plugin + marketplace, `.mcpb`, MCP Registry (0.4.1), brand, the owner's production workflow switched over, `CHANDELIER_APP` |
| Phase 7 — Windows ([plan](windows-plan.md)) | 2026-11-24 | 0.2.0: PowerShell/COM bridge, all live suites green on Windows 11 ARM64 + Illustrator 2027; M2 C2w-1 1.5 min, 11 calls, 10 of 10. Open: W1 modal dialog (above) |
| 🎯 0.2.1 — quick wins | 2026-11-24 | Safe restart, debug log, brand/contrast checks, export variants and screen assets, `symbols`, image trace, recipes |
| 🎯 0.3 — production automation | 2026-11-24 | `data_merge` ([D12](plan.md#d12--data-merge-template-copies-not-illustrator-variables--decided-03)), `batch {files}`, `swatches {recolor, import}`, tool profiles ([D13](plan.md#d13--tool-profiles-full-by-default-lean-on-request--decided-03)) |
| 🎯 0.4 — look and print depth | 2026-11-24 | `effects` ([D14](plan.md#d14--live-effects-through-liveeffect-xml--decided-04)), spread traps, output intents, colour conversion, `preview` `differences` |
| 🎯 0.5 — Chandelier panel ([plan](panel-plan.md)) | 2026-11-24 | Experimental CEP panel: chat, events, channel wake-up; live suite 23/23 through it, fresh agent 3/3. Open: x64 Windows, hidden panel, signing (above) |
| 🎯 0.5.2 — no extra installs | 2026-11-25 | `preview {image}` (no Python/PIL), the recreate method; 0.5.3 added `profile`, `create_path {fit, shade}` |
| 🎯 0.6 — faster free-form recreation | 2026-11-27 | `scene` tool ([D15](plan.md#d15--image--scene-node-side-pipeline-stacked-shapes-batch-build--decided-06-owner-2026-11-26), [scene-plan](research/scene-plan.md)), brief replies by default ([D16](plan.md#d16--smaller-replies-field-projection-brief-by-default--decided-2026-11-27)), fewer turns, the recreate guide split per kind of job; 0.6.1: better `analyze`, working document, reply image budget. Open items above |
| 🎯 0.7 — cleaner `scene` vectors ([perfectvector.md](research/perfectvector.md)) | 2026-11-29 | PerfectVector benchmark (8 images): anchors 19 118 → 8 324, match 96.82 → 98.04 % (theirs 7 751, 99.13 %); sub-pixel edges, one shape per ink group, tuned joints, shape models (leaf, quad, band, capsule, rounded, knob, stroke; parts as one joined outline — bakery crop 260 → 209 anchors); analyze on a worker pool, 30.6 s for the 8 images as before the models ([benchmarks § 2l](research/benchmarks.md#2l-scene-analyze-time-worker-pool--2026-11-29)). Open: parity goal, stalk 11, visual defects (above) |

## Rejected ❌

- ❌ **Forking the competitor** — its per-call design is the bottleneck; see [plan D8](plan.md#d8--fork-the-competitor-or-build-fresh--decided-build-fresh-borrow-knowledge)
- ❌ **Native C++ plugin** for v1 — too heavy for the gain; ExtendScript covers almost everything
- ❌ **GPU compute via gpu.js** (2026-11-27) — native `gl` dependency (fails on Node 23+), float32 kernels, slower than plain JS for simple per-pixel passes; the scene's analyze is ≤ 2.3 s of a 5–11 min run — [scene-plan § 10](research/scene-plan.md#10-future-ideas-speed-and-quality-2026-11-27)
- ❌ **Temp files for params/results** — inline JSON in the Apple event is faster and leaves nothing behind
- ❌ **TOON reply encoding** (2026-11-27) — can be larger than minified JSON on nested replies and needs a format note in every request; brief replies drop data instead ([plan D16](plan.md#d16--smaller-replies-field-projection-brief-by-default--decided-2026-11-27))

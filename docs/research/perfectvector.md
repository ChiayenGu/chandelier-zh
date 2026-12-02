# PerfectVector parity: what it does, where `scene` stands, the plan (2026-11-28)

Goal (owner, 2026-11-28): `scene` results close to PerfectVector's on flat artwork — few anchors, few colours, edges
where the artwork's edges are — with no settings. Roadmap: "Vectorization parity with PerfectVector".

Status: P0–P5 and shape models shipped in **0.7.0** (2026-11-29): benchmark 8 324 anchors, 98.04 % (baseline 19 118,
96.82 %; theirs 7 751, 99.13 %); the goal (≥ 99.0 %, ≤ 8 000 anchors) is still open.

## 1. Sources

- Pages read 2026-11-28: `perfectvector.com/vtracer-alternative`, `/`, `/about`, `/faq`, `/potrace-vs-vtracer`,
  `/potrace-alternative`, `/blog/svg-too-many-nodes`, `/docs/api`, `/api`, `/llms.txt`.
- **No source code, papers or libraries are published.** "We combine deep learning and classical computer vision in
  the core vectorization models and algorithms we develop in-house" (/about); "it estimates the shapes the artwork was
  drawn with and writes curves, circles and rectangles into the SVG" instead of "clustering pixels and following their
  edges" (/vtracer-alternative FAQ). Weak by their own list: photos, gradient-heavy art, very low-res or blurry
  sources, fur/grain/watercolour textures. No upscaling, gradient or anti-aliasing method is described.
- **Their benchmark is public and reproducible:** 8 AI-generated images (1000 px, wordmark 1200 × 292), JPEG q45 4:2:0
  inputs, clean PNG originals, the PerfectVector / VTracer default / VTracer tuned (best of 174 settings) SVGs, and
  `figures.json` with the metrics. `bench/pv-fetch.sh` downloads it into the git-ignored `tmp/perfectvector/` (their
  images stay out of git); `bench/pv-bench.mjs` scores `scene` on it.
- Their metrics: **anchors** as Illustrator shows them (one per segment end; circle/ellipse/rect 4, rounded rect 8);
  **fill colours** in the file; **pixel match** = share of pixels within 32/255 in every RGB channel of the clean
  original, SVG rendered with resvg at input size.

## 2. What their SVGs show (read from the 8 files, 2026-11-28)

| Observation | Evidence | What it tells us |
|---|---|---|
| Every `<path>` is one closed contour, no holes, no compound paths | `M` count = path count in all 8 files (fox 29/29, lemon 326/326) | Pure stacking: holes are made by shapes drawn on top |
| Lower shapes are whole silhouettes | fox: the first path is the full dark outline of the fox, everything else sits on it | The hidden part of a lower outline is free to be simple |
| Segments are mostly elliptical arcs | arcs : cubics : quads : lines — fox 287 : 89 : 33 : 36, bakery 332 : 77 : 37 : 187, coffee 59 : 18 : 16 : 1 | Fitting with arc/conic pieces: fewer, rounder pieces than free cubics |
| Corners are tiny arcs (r 0.2–1 px) between pieces | e.g. `A0.47 0.47 0 0 0 184.74,719.24` | Their fitter rounds every corner; we keep sharp corners (designer convention) |
| Real primitives | `<circle>`, `<ellipse>`, `<rect>` in 7 of 8 files (lemon 13 ellipses, 12 rects) | Same idea as our S2a primitives |
| Small palettes | 4 colours on coffee, bakery, weather, wordmark; 8 fox; 13 lighthouse; 26 still life | JPEG/anti-aliasing fringes never become inks |
| Background is one `<rect>` | first element in every file | — |

## 3. Where `scene` stands (baseline, 2026-11-28)

`node bench/pv-bench.mjs` — `scene analyze` defaults (`colors` 16, `min_de` 6, `detail` normal, `max_px` = image
size), our own anti-aliased rasterizer (resvg after P0: 96.82 %, the same), anchors = segments of the
stacked shapes the build would write. macOS 27.2, Node 22.23.3, commit cc5a72d, no Illustrator.

| Image | ours: anchors | colours | match % | PerfectVector: anchors | colours | match % | VTracer tuned: anchors | match % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| bakery-badge | 6 357 | 15 | 94.82 | 698 | 4 | 99.17 | 1 316 | 96.25 |
| coffee-icon | 108 | 7 | 98.78 | 98 | 4 | 99.71 | 157 | 98.34 |
| fox-mascot | 2 864 | 12 | 97.17 | 473 | 8 | 99.29 | 1 247 | 97.11 |
| lemon-lineart | 1 260 | 2 | 94.44 | 3 152 | 2 | 97.83 | 893 | 92.55 |
| lighthouse-scene | 354 | 13 | 98.81 | 282 | 13 | 99.55 | 669 | 98.42 |
| still-life | 7 647 | 16 | 93.76 | 2 662 | 26 | 98.24 | 5 170 | 94.08 |
| weather-icons | 404 | 8 | 98.50 | 221 | 4 | 99.67 | 596 | 98.27 |
| wordmark | 124 | 5 | 98.35 | 165 | 4 | 99.57 | 159 | 98.35 |
| **total / mean** | **19 118** | **78** | **96.83** | **7 751** | **65** | **99.13** | **10 207** | **96.7** |

So: match at VTracer-tuned level, 2.5× PerfectVector's anchors. Where it is lost:

- **Match: almost all off pixels lie on edges.** Share of off pixels within 2 px of an edge of the clean original:
  83 % (still life), 95–100 % on the other seven. Colours inside regions are right; boundaries sit off by about a
  pixel. Our boundaries run along pixel cracks of the quantized map, so every anti-aliased pixel goes wholly to one
  side.
- **Anchors (1): fringe regions.** Regions under 0.05 % of the image: fox 83 of 129 (509 anchors), bakery 203 of 270
  (1 745 anchors). PerfectVector writes 35 and 68 elements. Most are JPEG/anti-aliasing slivers between two inks; they
  also bring the extra inks (bakery 15 vs 4).
- **Anchors (2): stacking repeats edges.** Fox: 702 fitted edge segments become 2 864 anchors in the stacked shapes,
  because a lower shape's outline follows every edge of the shapes above it. PerfectVector's lower shapes run under
  their occluders with a few simple curves.

## 4. Targets

On the 8 images, default settings, no edits: mean match ≥ 99.0 %, total anchors ≤ 8 000, colours ≤ 70 — and no
image worse than today. On our recreate suite: no case worse by the owner's eye (quality first, then calls).

## 5. Plan (in order; each step: unit tests, `pv-bench` before/after, suite check, CHANGELOG row)

**P0 — Harness (done 2026-11-28, journal below).** `bench/pv-fetch.sh` downloads the data; `bench/pv-bench.mjs`
writes `scene`'s shapes as SVG (`src/scene/svg.ts`) and scores any SVG with resvg and their counting rules
(`bench/pv-svg.mjs`); `--check` reproduces their figures exactly; `--svg <dir>` scores Illustrator exports.

**P1 — Fringes are not regions (done 2026-11-28, journal § 6: border patches + minor inks).** A pixel or thin run whose colour lies on
the line between the two inks beside it (mix t in 0.1–0.9, small residual) is an edge mix: it joins the side its t is
nearer to, instead of forming a region or an ink. Tell a real thin stroke by its own plateau across the run (scene-plan
§ 10 idea: a halo is a smooth mix, a stroke has a flat middle). Inks used only by fringes are dropped. Expected: fox
~40 regions, bakery ~80, colours near theirs; anchors −20–30 %. Check lemon line art and small text don't lose strokes.

**P2 — Sub-pixel edges (done 2026-11-29, journal § 6).** For each planar-map edge, sample the unsmoothed image along the normal at
each crack point, project the colours onto the line between the two side inks and take the t = 0.5 crossing as the
edge point (sub-pixel); fit to those points instead of crack midpoints. Corners and junctions stay where the map puts
them. This targets the 83–100 % of off pixels on edges; also lets the fitter smooth less (scene-plan § 10: "fit to
sub-pixel edge positions"). Expected: match +1.5–2 points on bakery, lemon, still life.

**P3 — Occlusion-aware outlines (done 2026-11-29 as ink groups, journal § 6).** In the stacked build, a run of a lower shape's outline that lies under
a higher shape it continues under is free: replace it by the simplest curve that stays inside the occluder (a 1 px
margin keeps the print overlap): a straight chord, or a smooth bridge continuing the tangents at both ends, or the
lower shape's fitted primitive (an eye white under its pupil becomes a whole ellipse). A hole whose inside is wholly
drawn by higher shapes is dropped, so most shapes become one contour like theirs. Expected: anchors ÷ 2–3 on fox,
bakery, still life; match unchanged (hidden parts don't render). Risk: a designer moving a top shape sees the
simplified part — that is the point (whole shapes), but check with the owner.

**P4 — Arc and conic pieces (`fitcurve.ts`).** Before a free cubic, try a circular/elliptical arc for each piece
between corners (algebraic conic fit, accepted within tolerance); an arc up to 90° is one cubic in Illustrator, so
anchors fall where the outline is round and curves look drawn, not traced. With P3, a partly hidden circle is a full
`ellipse` primitive. We keep sharp corners (their tiny corner arcs are not copied).

**P5 — Palette and defaults (tolerance done 2026-11-29: tangent tuning, `normal` stays 1.5; journal § 6).** After P1, merge small inks that are mixes of two others; check whether `colors` 16 /
`min_de` 6 are still the right defaults (their 4-colour images should come out at 4–5). The aim is no settings: a
default analyze + build reaches § 4 without edits, which also cuts agent calls (F23).

**P6 — Gate and docs.** Recreate suite pass on the new build (owner verdicts, labelled artboards),
`test/live-scene.mjs`, benchmarks.md row with the final `pv-bench` table; README only if the numbers go there (from
benchmarks.md).

**Not adopted:** a learned model (no training data or GPU on users' machines; would not ship in the npm package);
rounding every corner with tiny arcs; text as paths only (we keep live text through `text` edits). What the
open-source tracers still do that this plan does not is in [vectorizers.md](vectorizers.md) (2026-11-30): junctions
off the pixel grid, line reversion, inflection cuts, ambiguous diagonals, rejoined thin strokes, merging cubics.
Arc pieces stay closed here; that note says when they would be reopened.

## 6. Journal — what was changed, why, and what it did

One entry per step, newest last. Numbers: `node bench/pv-bench.mjs` (8 images, mean match %, total anchors), macOS
27.2, Node 22.23.3, Illustrator 29.1.0 where a live build is involved.

### 2026-11-28 · P0 harness

- **Scorer = theirs.** `bench/pv-svg.mjs` renders an SVG with `@resvg/resvg-js` 2.6.2 (new dev dependency; the
  renderer their benchmark names) at the clean original's width and counts anchors (segment ends per subpath, the
  closing duplicate removed; circle/ellipse/rect 4, rounded rect 8), elements and fills (inherited through `<g>`,
  black when unset; nothing inside `<clipPath>`/`<defs>`). `node bench/pv-bench.mjs --check` on their 24 SVGs
  (PerfectVector, VTracer tuned, VTracer default × 8): match %, anchors, elements and fills **all equal to their
  `figures.json`** — so our numbers and theirs are on one scale.
- **Our side offline.** `src/scene/svg.ts` writes the analysed scene as SVG (the shapes our own renderer draws:
  cubic outlines, even-odd holes, linear ramps, multiply layers); `renderShapes()` moved out of `recompute()` in
  `analyze.ts` so the renderer and the writer share it. Scored with resvg: 96.82 % (our own rasterizer said 96.83 %),
  so `est_rmse`-style internal checks are a fair proxy.
- **Live check.** One document, 8 labelled artboards (`tmp/perfectvector/out/pv-bench-live.ai`), `scene analyze` +
  `scene build` per image (2 calls each), SVG export, scored with `--svg`: on the 5 images that built, anchors 3 850
  vs 3 854 offline, match equal to two decimals. **The offline loop predicts the Illustrator result**; later steps are
  measured offline and checked live at the end.
- **Bug found and fixed:** `scene build` failed on the three largest scenes (bakery 270 regions, still life 269,
  lemon 262) with "not valid JSON": it runs `batch` with full replies and parses the text, but `batch` clips any reply
  at 20 000 characters. Worse, the items were already made (the build is recorded only after the parse). Fix: an
  inner caller sets `ctx.unclipped` (new optional `Ctx` field) and `batch` returns the whole JSON; unit test in
  `scene-bugs.test.ts`. The running MCP server needs a reconnect to load it; the leftovers on those three layers are
  found by name on the rebuild.
- Baseline stays: **96.82 % match, 19 118 anchors, 82 fills** (PerfectVector 99.13 %, 7 751, 65). Fills count a
  gradient as one fill, so ramps raise ours slightly over the earlier 78 inks.

### 2026-11-28 · P1 border artefacts and minor inks

**Diagnosis first.** The rim dissolve (`dissolveThin`) already removes 1–2 px rims; what stayed were different. Ground
truth from the clean originals: of the 717 regions under 0.05 % on the 8 images, 337 are real (their clean colour
differs from every neighbour's: lemon hatching, bakery lettering, eye highlights) and 337 are JPEG artefacts (clean
colour = a neighbour's). Artefacts: width 3–4 px, 2–4 neighbours, ΔE 4–13 from the nearest neighbour. Real details:
mostly one neighbour, ΔE 44–80. The only near-colour merge in `mergeRegions` required **exactly one** neighbour, so
an artefact on a border between two shapes was never merged.

**Change 1 — border patches (`regions.ts` `mergeRegions`).** A patch under 0.05 % with two or more neighbours joins
its closest one when that one is within ΔE 10/3 × lim (10 at `min_de` 6). On the ground truth: 221 of 337 artefacts
go, 2 of 337 real details are lost. Tried ΔE 12: 2 % fewer anchors, but 5 real details lost — kept 10 (quality first).
On lighthouse anchors went up (354 → 442): the rule moved 142 px that were wrongly sky into the white stripe (clean
colour off-white, so the region is now right); the new stripe/top junctions cost anchors, which is P3/P4's job.

**Change 2 — minor inks (`analyze.ts` `minorInks`, after `ownInks`).** An ink none of whose regions reaches 0.05 %,
within ΔE 2.5 × `min_de` of an ink that has a larger region, is a JPEG variant: each of its regions joins the touching
region of that ink it shares most border with, or takes the ink. Gradients keep theirs; photos are skipped.
`Params.minorInks: false` turns it off (internal). Two wrong turns on the way: doing it inside `segment()` with the
quantizer's centres (a centre can sit ΔE 25 from what its regions look like, so bakery's navy variants were missed)
and with region-mean colours (a small region's mean is pulled to its neighbours: worse, 71 fills). The inks the build
draws (`s.colours`, after `ownInks` and the soft split) are the right ones.

| step | anchors | fills | mean match | notes |
|---|---:|---:|---:|---|
| baseline (P0) | 19 118 | 82 | 96.82 % | |
| + border patches | 14 314 | 77 | 96.90 % | −25 % anchors |
| + minor inks | **13 774** | **65** | **96.91 %** | coffee and wordmark at PerfectVector's 4 colours; total fills = theirs |
| PerfectVector | 7 751 | 65 | 99.13 % | |

**Our recreate suite** (`bench/scene-bench.mjs` on the 9 references, before → after): est_rmse equal or better on all
nine (01 0.090 → 0.086, 03 0.106 → 0.103, 06 0.065 → 0.062, 08 0.084 → 0.082; others equal), fewer regions and edges
everywhere (06: 312 → 266 regions). Case 07 (business card, small text) checked by eye: same quality, the phone number
more complete. Unit tests: two in `scene-bugs.test.ts`.

**What it tells us for the next steps.** The anchors now sit mostly in stacking: 13 774 drawn vs 4 644 fitted edge
pieces (each edge once). The small regions still hold 2 722 anchors, but most are real detail (lemon 596, bakery
lettering). So P3 (occlusion-aware outlines) is the big anchor lever, P2 (sub-pixel edges) the match lever.

### 2026-11-29 · P2 sub-pixel edges and a tighter fit

**Where the match is lost, by stage** (mean of the 8, PerfectVector's metric against the clean originals): the JPEG
input itself 98.73 % · quantized pixels 97.48 · region map, pixel-exact 97.58 · fitted curves 96.92. So even perfect
hard pixel labels can't reach their 99.13 (every anti-aliased pixel is wrong), and the fit loses another 0.66 on top
(bakery −1.8, still life −1.1). PerfectVector beats the JPEG itself: its edges sit at sub-pixel positions.

**What the error is.** A high-contrast edge fails their check once it is ~0.13 px off (32/245 of a pixel's
coverage). Measured on synthetic anti-aliased shapes painted at 8× (`scene-fixtures`): on clean images the crack
points are unbiased (±0.01 px); after a JPEG q45 round trip they are biased −0.16 to +0.29 px (ringing, half-resolution
colour); and the fitted curves sat ~0.3 px from their points on average — Schneider's fitter accepts a segment once its
*largest* miss is under the tolerance (1.5 px) and never improves it.

**Changes**
1. `src/scene/subpixel.ts` (new): across each crack point, sample the unsmoothed image (bilinear, ±1.5 px along the
   normal), project the colours onto the line between the two regions' inks, move the point to the 0.5 crossing;
   offsets median- and mean-smoothed along the edge, capped at 1 px; junctions stay. Gradient regions and the image
   border keep their cracks. On the JPEG discs: −0.16/+0.29 px → 0.00/+0.04 px. `Params.subpixel: false` turns it off.
2. `fitcurve.ts` `fitPiece`: a segment accepted at once still gets up to 20 Newton reparameterisation steps while
   they lower its squared error (no new anchors). Where the points have a long gap (> 8 × the median spacing and
   > 4 px) it may move at most tol / 2, or it wanders in the gap (unit test "a long gap"). Also improves
   `create_path {fit}`.
3. `fitedges.ts` `corners`: a turn of 100° or more is a corner even between curved arms (leaf tips were rounded off,
   leaving wedges of error), not on loops under 60 points (dots).
4. `analyze.ts` `refinePrim`: a circle or ellipse primitive (found on the crack outline) is refitted to the same
   loop's sub-pixel points. Bakery's rings: true radius 439.50 / 464.49, cracks 439.46 / 463.83, now 439.53 / 464.18.
   (First try refitted to the *fitted* curves: worse, they drift ±0.5–1.1 px on long arcs.)

| step | anchors | mean match |
|---|---:|---:|
| after P1 | 13 774 | 96.91 % |
| + sub-pixel points | 13 751 | 97.06 % |
| + fit polish (6 steps) | 13 751 | 97.33 % |
| + polish up to 20 steps | 13 751 | 97.43 % |
| + tips as corners | 13 464 | 97.43 % |
| + primitives on sub-pixel points | **13 464** | **97.44 %** |
| PerfectVector | 7 751 | 99.13 % |

**Tried and not kept**
- Lighter point smoothing before the fit (±2 or ±3 instead of ±4): +0.05 points for +2.5–8 % anchors.
- A tighter tolerance only for thin shapes (width / 4 under 4 px wide): lemon +0.4–0.8, but no better overall than a
  global tolerance step, so tolerance stays one decision for P5 (after P3 frees anchors). Today's trade-off: tol 1.5
  → 13 464 anchors / 97.44 %, 1.2 → 14 376 / 97.56, 1.0 → 15 106 / 97.66, 0.8 → 16 577 / 97.74.
- A global sub-pixel shift: none (0 is best on every image).
- JPEG decoding: `jpeg-js` repeats each colour sample over 2×2 pixels; macOS's decoder (libjpeg's smooth upsampling)
  matches the clean art up to 0.2 points better (bakery 97.69 → 97.84, still life 98.10 → 98.30). An idea for later.

**Recreate suite** (est_rmse, P1 → P2): 01 0.086 → 0.080, 02 0.095 → 0.090, 03 0.103 → 0.100, 04 = 0.043, 05 0.045 →
0.041, 06 0.062 → 0.058, 07 0.109 → 0.104, 08 0.082 → 0.077, 09 0.056 → 0.048; fewer segments in every case.

**What is left of the gap** (bakery error maps): thin dotted lines along edges (theirs are similar, sparser), wedges
in narrow gaps between shapes (thin navy gaps between leaves, JPEG ringing) and leftover fit error at tol 1.5.

### 2026-11-29 · P3 one shape per ink group, at the group's place in the stack

**Where the anchors were.** In stacked mode each region is drawn as itself plus every connected region above it, so
a lower shape's outline also follows the edges of the shapes above. Fox: of 1 929 anchors, 584 lie on edges a shape
shows itself and 1 343 on runs hidden under shapes above. Most hidden runs follow the dark outline's outer edge: the
outline is not one region but several (the scarf, patches and inner lines lie on it and cut it into pieces), each
piece sits above the fills, so every fill under it traces the outline's edge again. PerfectVector draws the outline
first, as one silhouette, and the fills on top.

**The change.** In stacked mode *any* z-order gives the same picture (each region is inside its own shape; higher
shapes paint over), so the order and the grouping are free to choose for the fewest anchors:
1. `stack.ts` `inkGroups`: regions of one drawn ink linked through a common neighbour of another ink are one group.
   Left out: the background (bottom of the plain order — grouped, a paper-coloured dot on a disc joined it and the
   disc lost its live shape), gradients, translucent layers, logos, forced primitives, named regions, regions not
   drawn, regions given a z edit.
2. `zOrder` orders a group by the area its members enclose together (largest lowest) and keeps its members together.
3. `stacked` draws a group as **one shape** at its lowest member's z (its set grows from all members); the other
   members are not drawn alone. A group's pixels in the render's id map are given back to their members (IoU, refine,
   the summary's conf column). `Params.inkGroups: false` turns it off (internal).
4. Primitives (from P2) are refitted to the **visible** part of their outline, by a robust circle fit; the sanity
   bound grows with size (3 px or 3 %). Bakery's inner disc carried the rolling pin's handles in its stacked outline:
   its circle sat 4 px low (now 319.48 vs a true 319.40).

| step | anchors | elements | mean match |
|---|---:|---:|---:|
| after P2 | 13 464 | 855 | 97.44 % |
| + straight lines for hidden runs | 13 345 | 855 | 97.44 % |
| + ink groups as one shape, group order | 7 280 | 105 | 97.56 % |
| + background kept alone | **7 277** | **116** | **97.59 %** |
| − straight hidden lines (removed: −15 anchors only) | 7 292 | 116 | 97.59 % |
| PerfectVector | 7 751 | 748 | 99.13 % |

**Dead ends on the way** (all measured, all reverted)
- *Straight lines under higher shapes* (`hiddenSegs`: each hidden run replaced by the fewest lines ≥ 1 px inside the
  regions above): 13 464 → 13 345. Under a thin band (an outline ~8 px wide) lines need more vertices than one cubic
  needs. With groups it saved 15 anchors, so it was removed.
- *"A region mostly wrapped by one neighbour goes above it"*: no effect (the outline is several regions, none wraps
  alone). *The same by ink* (all neighbours of one ink): anchors 13 345 → 19 870 — small fragments went low, and a low
  shape is its region plus everything connected above it: ten outline fragments became ten whole-fox silhouettes.
- *Group order without one shape per group*: 75 862 anchors (lemon 33 999: every line a silhouette). The order alone
  is not enough; the group must be one shape.
- Bakery's match jumped to 97.03 % in the "by ink" variant: traced to its inner disc being a poor circle primitive
  (fixed in 4 above; the badge's remaining gap is elsewhere).

**Recreate suite** (anchors / elements / est_rmse, P2 → P3): 01 1 494/321/0.080 → 1 450/10/0.086 (letters' counters
are now holes in the digits, as in a font, instead of paper ellipses on them; looks the same at screen scale), 02
1 476/410/0.090 → 1 461/16/0.089, 03 4 271/597/0.100 → 3 257/82/0.100, 04 1 290/37/0.043 → 1 249/24/0.042, 05
606/138/0.041 → 566/11/0.041, 06 1 720/266/0.058 → 1 328/22/0.058, 07 1 659/321/0.104 → 1 260/35/0.104, 08
1 650/235/0.077 → 1 050/24/0.077, 09 771/92/0.048 → 683/22/0.048.

**Open question for the owner:** a group is now one compound path (all of bakery's yellow leaves one path, lemon's
black lines one path: 116 elements vs PerfectVector's 748). Splitting a group shape into one path per piece (same
anchors, same picture) is a small change if separate paths are easier to edit.

### 2026-11-29 · P4 measured before building: arcs would not pay; colours and thin detail would

Before writing an arc / conic fitter, three measurements on the P3 build:
- **The fit is not the ceiling.** Fitting the current points almost exactly (tol 0.3, P2 numbers) reached ~97.9 %;
  arcs could at best reach the same accuracy with fewer segments, and anchors are already under PerfectVector's (7 292
  vs 7 751). A cubic already follows a circular arc of ≤ 90° to 0.03 % of its radius.
- **Anchors at x/y extremes** (the designer convention in `fitCurve`): 3 % of anchors (7 292 → 7 079 without them,
  match −0.04). Not a lever.
- **Tolerance now:** 1.5 → 7 292 / 97.59 %, 1.0 → 8 332 / 97.84 %, 0.7 → 9 824 / 97.99 %.

**Where still life loses (94.7 vs 98.2 %, the largest gap), from its error map:** whole areas in the wrong colour,
not edges. At the `colors` cap of 16 k-means merges the light bush (#8caa88) into the darker green (#6e8d66) and the
pink tulips into orange; the light veins in the dark leaves are dissolved by the region step. `--colors 24`: still
life 94.73 → 95.94 % (anchors 2 851 → 3 986), but fox 1 044 → 1 963 anchors and lemon −0.4; `--colors 32`: still life
96.00 %. So the cap should follow the image (more inks only where they are distinct colours with real area), not
just rise.

Proposed instead of P4 as planned: **P4′ palette** (an adaptive ink count; inks kept apart when each has large
regions) and **thin detail** (veins: a thin region inside one shape whose colour is its own is a stroke, not a rim),
then P5 decides the tolerance with anchors to spare. Waiting for the owner.

### 2026-11-29 · P4′ inks that follow the image (owner chose this over arcs)

**Ink count.** At 24 inks fox's outline brown split into two inks with large regions (centres ΔE 7.2 apart, clean
colours under them ΔE 3.7) — the ink groups broke up and anchors doubled — while still life's inks at 24 were nearly
all real (clean ΔE 6–30). Centres can't tell the two cases apart (real pairs also sit ΔE 7–8 apart); the colour
*inside* the regions (2 px from their outlines) follows the clean art.
1. `sameInks` (analyze, after `minorInks`): inks whose regions' insides are within ΔE 5 fold into the larger.
   Keeps fox's white vs cream (5.9), still life's pairs at 6.6+.
2. `misfit` + `Params.moreColors`: when `colors` is not given and over 1 % of the flat inside pixels (3 × 3 of one
   label) are more than 2 × `min_de` from their ink, the image is quantized again with twice the cap (≤ 32). Measured
   misfit at 16 inks: still life 1.50 %, suite 03 1.88 %; every other benchmark and suite image ≤ 0.76 %. A plain cap
   test (`k ≥ colors`) never fires: the quantizer drops specks, still life came back with 15.

| step | anchors | fills | mean match | still life |
|---|---:|---:|---:|---:|
| after P3 | 7 292 | 65 | 97.59 % | 94.73 % |
| + sameInks | 7 051 | 64 | 97.59 % | 94.73 % |
| + more inks when misfit > 1 % | **8 324** | **71** | **97.76 %** | **96.02 %** |
| PerfectVector | 7 751 | 65 | 99.13 % | 98.24 % |

Anchors pass theirs again (still life has 23 inks now, theirs 26); quality first. Recreate suite: est_rmse equal on
eight, 03 0.100 → 0.096 (it re-quantizes; 3 257 → 4 187 anchors).

**Thin detail (leaf veins): measured, not built.** Vein pixels 1–2 px wide are 888 in still life (0.09 % of the
image): even all of them would add < 0.1 point. Quantizing loses 23 % of them (blended pixels), the region merges 15 %.

**What the remaining gap is.** With colours right, our wrong pixels sit within 1 px of an edge: 2–4.5 % of the image
vs PerfectVector's 0.7–2.2 %; edge pixels' coverage is off by 0.13–0.19 (theirs 0.05–0.10, the JPEG itself 0.045).
Tried and dropped (each ≈ 0): reading the crossing from brightness only (JPEG keeps luma at full resolution), local
side colours instead of inks, pre-smoothed crack points; an rms split rule in the fitter (+0.31 for +2 886 anchors,
half as efficient as a plain tolerance step: tol 1.0 → +0.23 for +1 066). Traced on coffee's cup: the sub-pixel point
0.24 px from the truth, the fitted curve 0.66 px (one cubic over a 320 px S-curve, tolerance 1.5). So the match gap is
now a trade of anchors for accuracy — the tolerance decision of P5 — unless a better fitter (anchors and tangents
optimised together) gets more accuracy per anchor.

### 2026-11-29 · Live re-check on the P4′ build

After the MCP server was reconnected (it now runs the branch's `dist/`): one new document, 8 labelled artboards
(`tmp/perfectvector/out/pv-bench-live-p4.ai`), `scene analyze` + `scene build` per image with defaults (2 calls each),
SVG export of all artboards, `node bench/pv-bench.mjs --svg tmp/perfectvector/out/live-p4`. Illustrator 29.1.0,
macOS 27.2, Node 22.23.3.

| | anchors | elements | fills | mean match |
|---|---:|---:|---:|---:|
| live (Illustrator build → SVG) | 8 245 | 131 | 71 | 97.75 % |
| offline (same code) | 8 324 | 131 | 71 | 97.76 % |
| PerfectVector | 7 751 | 748 | 65 | 99.13 % |

Per image live = offline to ±0.01 points; anchors equal except still life (4 051 live vs 4 129: Illustrator drops
degenerate segments). The three large scenes that failed in P0 (bakery, still life, lemon) now build in one call each.
Fox against its clean original in `preview {reference}`: rmse 0.051, outline drawn as one silhouette. Found on the way:
`scene analyze` returns its overlay image even with `overlay: false` (bugs.md #31).

### 2026-11-29 · P5 tangent tuning, and the tolerance decision

**The change (`fitcurve.ts` `tuneTangents`).** The direction at each joint where the fitter split a curve (not an
extreme with its axis-aligned handles, not a forced anchor, not a corner) and at a free end came from the
neighbouring points only and was never revisited. Now it is turned in steps (6°, 3°, 1.5°, 0.8°, 0.4°) while that
lowers the squared miss of the two segments beside it and keeps both within tolerance; one pass. Same anchors.
Skipped where the points have a long gap (unit test "a long gap": the curve wandered 6.3 px inside it).
`FitOpts.tune: false` turns it off; it also improves `create_path {fit}`.

| variant | anchors | mean match | analyze, 8 images |
|---|---:|---:|---:|
| after P4′ | 8 324 | 97.76 % | 19.8 s |
| tuning, 2 passes × 8 Newton steps | 8 324 | 97.96 % | 34.2 s |
| **tuning, 1 pass × 8 (kept)** | **8 324** | **97.93 %** | **27.9 s** |
| tuning, 1 pass × 4 | 8 324 | 97.87 % | 24.6 s |

Every benchmark image better (coffee 99.26 → 99.45, wordmark 98.90 → 99.13, lemon 95.46 → 96.03 with 2 passes).
Recreate suite est_rmse: better on eight, equal on 04 (01 0.086 → 0.080, 05 0.041 → 0.038, 07 0.104 → 0.100, 09
0.048 → 0.044).

**Tolerance (P5's decision): `normal` stays at 1.5.** With tuning: 1.25 → 8 883 anchors / 98.02 %, 1.0 → 9 646 /
98.13 %, 0.8 → 10 468 / 98.20 %. Tuning gave as much as tolerance 1.0 did before (+0.20) for no anchors; a further
+0.20 would cost +16 % anchors, past PerfectVector's 7 751 — few, clean anchors are half the goal. `detail: "high"`
(tol 0.8) stays the way to ask for accuracy.

### 2026-11-29 · One path per piece (owner) and primitives only where they are accurate

**One path per piece** (owner chose it over one compound path per ink group). `stack.ts` `splitPieces`: a group shape
with several outer loops becomes one shape per outer loop with the holes it holds most tightly, each named after a
group member whose pole lies inside it — so build names, records and rebuilds stay one per region, and a one-loop
piece can be a live primitive again. Benchmark elements 131 → 488 (PerfectVector 748), anchors 8 324 → 8 337, match
unchanged at first — except that pieces now went through primitive detection, and that cost 0.01–0.10 on four images.

**Primitives only where accurate.** With primitives switched off for pieces the mean rose to 98.01 % (bakery +0.56):
since sub-pixel edges and tangent tuning, a fitted outline is often closer to the edge than a detected primitive.
Measured on the visible sub-pixel points (mean distance): bakery's outer ring as a circle 1.905 px vs its fit 0.456;
lighthouse windows as rectangles 0.49–0.61 vs 0.23–0.41 (rectangles were never moved onto the sub-pixel points).
1. `refineRect`: a rectangle's (or rounded rectangle's) sides move to the mean of the points nearest each side, away
   from the corners (lighthouse windows: 0.5–0.6 → 0.31–0.38 px).
2. An automatic primitive is kept only when its mean miss is within 0.1 px of the fitted outline's (`missOf`, nearest
   sample through a 4 px grid; a first version searched along the ring and overestimated a rectangle's miss by 1 px).
   Forced primitives (`rN ellipse` …) are always kept.

| step | anchors | elements | mean match |
|---|---:|---:|---:|
| after P5 tuning | 8 324 | 131 | 97.93 % |
| + one path per piece | 8 337 | 488 | 97.92 % |
| + primitives only within 0.1 px of the fit, rectangles refined | **8 379** | **488** | **98.01 %** |
| PerfectVector | 7 751 | 748 | 99.13 % |

Recreate suite (P5 → now): est_rmse 01 0.080 → 0.076, 02 0.086 → 0.085, 05 0.038 → 0.036, 08 0.075 → 0.074, others
equal; separate paths instead of compound ones (01 10 → 249 elements, 03 123 → 508).

### 2026-11-29 · Live run on the P5 build (end of day)

MCP server restarted after the P5 build (`/mcp`); new document with 8 labelled artboards
(`tmp/perfectvector/out/pv-bench-live-p5.ai`), `scene analyze` + `scene build` per image with defaults (2 calls
each), SVG export, `node bench/pv-bench.mjs --svg tmp/perfectvector/out/live-p5`. Illustrator 29.1.0, macOS 27.2,
Node 22.23.3.

| | anchors | paths | fills | mean match |
|---|---:|---:|---:|---:|
| start of the day (P0 baseline, offline) | 19 118 | 1 048 | 82 | 96.82 % |
| **live, P5 build** | **8 308** | **439** | **71** | **98.01 %** |
| offline, same code | 8 379 | 488 | 71 | 98.01 % |
| PerfectVector | 7 751 | 748 | 65 | 99.13 % |

Per image live = offline on match (coffee 99.45, bakery 97.48, wordmark 99.07, weather 98.98, fox 97.94, lighthouse
99.04, still life 96.22, lemon 95.91). Still life has 173 paths live vs 222 offline: the build leaves out 49 one-segment
specks ("no drawable segments"), with no change in match. All eight built in one call each.

**Where the gap is now (98.0 vs 99.1):** within 1 px of edges on the harder images (bakery 1.7, still life 2.0, lemon
1.9, fox 1.4 points behind). Next levers, in order of measured headroom: a fitter that also moves the anchors (not
only their directions), better sub-pixel points (ours 0.12 px off on average vs the JPEG's own 0.045), and the
P6 owner pass on the recreate suite.

### 2026-11-29 · Owner review of the live P5 artboards

"Bakery has awful text … other artboards also have a lot of artifacts." Text: by design in this benchmark — defaults,
no edits, letters traced as shapes like PerfectVector's; a real job boxes text and sets it live (curved text on a
path). Artifacts, seen on the artboards: kinks/steps at junctions (vertices on the pixel grid, no smooth continuation),
lumpy constant-width bands (two independently traced edges following JPEG wobble), spurs and wrong-colour slivers at
three-way junctions, thin lines broken into dashes and specks. Pixel match barely counts these: the next step is a
defect count beside it, then fixes measured by it (roadmap).

### 2026-11-29 · Bakery badge by the real-job flow (owner asked to see it)

`tmp/perfectvector/out/bakery-real-job.ai`, 100 × 100 mm RGB, reference artboard on the left, ~30 calls. Following
recreate.md / recreate-marks.md / recreate-type.md / recreate-scene.md: **constructed** — page, outer ring, cream band
and inner disc as circles from radii measured off the image (464.5 / 439.5 / 319.4 px), two dots; **live text on
paths** — "HONEYCRUST BAKERY" (Montserrat ExtraBold 31.2 pt, horizontal scale 90 %, tracking 11; its span measured
from the letters' angles: reference 174–364.5°, ours 176–363.5°, 15 letters each) and "EST. 2019" (17.4 pt, tracking
78; 65–115.5° vs 65–115°); swatches Navy / Cream / Gold / Paper, paragraph styles per text role; **scene part** for
the wheat and rolling pin (crop of the inner disc, band and disc dropped, letters and dots dropped by id / box, noise
inks folded into the three swatches). rmse 0.169 vs the JPEG, preflight 0 errors.

What a real job showed:
- `detail: "high"` on the part brought 1 579 specks; `drop < 0.05` then took the thin navy lines between the kernels
  too and filled them **yellow** (what they sit on) — the wheat became blobs. `drop < %` has no `fill none` (the id
  form has): a tool gap. Re-analysed at normal detail instead (a second analyze of the part).
- Box drops (`drop in`) only take regions wholly inside a box; letters straddling any box that doesn't swallow the
  wheat can't be taken that way — `show c0` and ids did it.
- The wheat stays rough (kernel edges follow the JPEG's wobble; tolerance 2.5 did not smooth it: the roughness is in
  the region boundaries). The guide's next step would be drawing it by hand (§ 5); two builds is its limit.
- Letterforms: Montserrat is close, not the original face (its C and R differ); the original's font is unknown.

### 2026-11-29 · Shape models prototype: old flow (trace) vs new flow (models), measured

Roadmap's top item. `src/scene/models.ts` fits simple models to a piece's sub-pixel edge points, offline: **leaf**
(two cubics between pointed tips: least squares per side, then tips and handles polished together), **lens** (two
circular arcs), **constant-width stroke** on one cubic centreline, **ellipse / circle**, **rect**, **quad** (straight
band with cut ends), **capsule**, **rounded rect** — each by Nelder–Mead on the mean distance to the outline, both
ways when the whole piece shows, plus the enclosed area kept equal to the edge points' (a 0.12 px outward bias cost a
leaf 25 % more bad pixels: the 32/255 threshold flips every anti-aliased edge pixel). Not wired into `scene` yet.

`node bench/shape-models.mjs`: the bakery badge as the real job analysed it (crop of the inner disc, 4 inks), each
piece with one outline ≥ 300 px inside the crop tried. **Pick** (JPEG-only, as a real job would): the fewest anchors
among models within 0.15 px of the best model's miss, with miss ≤ max(0.5, trace + 0.15), p95 ≤ max(1.5, trace + 0.5),
and bad pixels in the piece's box not more than the trace's + 10 % of its points. **Evaluated** against the clean
original: pixel match (all, and within 3 px of an edge) and the **true miss** — distance to the clean image's own
sub-pixel edges (equal to the JPEG's to ±0.02 px here: the JPEG points are a fair guide). Node 22.23.3, macOS 27.2.

| | anchors | corner anchors (> 15°) | match % | near-edge match % |
|---|---:|---:|---:|---:|
| old flow (trace), 64 pieces in the crop | 260 | 148 | 97.97 | 91.67 |
| **new flow (models where picked)** | **227** (−13 %) | **137** | **98.09** | **92.16** |

16 of 30 tried pieces modelled — per kind, old → new (true miss, px):
- **capsule** — the two tie bands: 8 → 6 and 5 → 6 anchors, 0.33 → 0.10 and 0.46 → 0.08 px, bad pixels −37 % / −40 %.
  The "lumpy bands" defect gone (close-up `tie-stems.png`).
- **rounded rect** — the pin body: 8 → 8, 0.23 → 0.19 px.
- **quad** — straight stems: 7 → 4, 8 → 4, 4 → 4 anchors; miss 0.30 → 0.26, 0.39 → 0.39, 0.23 → 0.26 px.
- **stroke** — the short stems between pin and tie: 4 → 2 anchors, 0.45 → 0.28 and 0.08 → 0.08 px.
- **leaf** — 8 of 15 kernels: 2 anchors each (from 2–7), miss within ±0.08 px of the trace except two at +0.12 / +0.14;
  bad pixels better on 4 (−12 to −22 %), worse on 4 (+3 to +11 %).
- **kept** — 7 kernels (no leaf within the gate: their sides are not one cubic — S-curves, a blunt base), the two pin
  handles (a knob on a neck: no model of that kind), two lower stems (quad 0.5 vs trace 0.31–0.37 px), and the three
  stems with their lower kernels, which are one region (11, 12, 13; 14–15 anchors). Those need a piece split into a
  stroke and leaves before any model fits.

Cost: fitting all nine models per piece is 0.25–1.3 s for a kernel-size piece and up to 15 s for the pin body (the
12-parameter leaf polish and full-size local renders dominate; 61 s for the crop). Too slow for `scene analyze` as
is: next, pick candidate kinds from cheap descriptors (elongation, convexity, tip count) and score on the piece's
box only. (Done the same day — next section.)

What the prototype says about the plan: models clearly win where the art is geometric (bands, handles, straight
or constant-width stems); the gain on organic kernels is cleaner tips (no spur anchors) at about equal accuracy, not
a better match. Before a `scene` feature: candidate preselection (speed), a leaf with one more anchor per side for
S-shaped kernels, splitting stem + kernel pieces, then the 8-image benchmark and the suite.

### 2026-11-29 · Shape models in `scene` (default on)

The prototype became part of `scene analyze` / `recompute` (`analyze.ts models()`, after primitives): a piece with one
outline, no holes, no primitive, no forced kind, ≥ 200 px, not a photo, gets the candidates its shape allows
(`candidates`: a leaf when pointed — box fill < 0.8, convex > 0.8; quad / capsule / rounded when it fills its box —
fill > 0.74, convex > 0.93) with fewer anchors than its trace, fitted, and the pick rule (`pickModel`, JPEG points
only): the fewest anchors among models within 0.15 px of the best one, mean miss ≤ max(0.3, trace + 0.05) px, p95 ≤
max(1, trace + 0.4) px, fewer anchors or 0.1 px closer. `rN free` keeps a piece traced; `models: false` (internal)
switches it off. The region list shows the kind (`leaf`, `quad`, `capsule`, `rounded`).

What made it work, measured against the clean original and a painted Bézier leaf (true outline known):
- **The gate:** a model > 0.05 px worse than the trace on the JPEG points loses pixels on the clean image (bakery
  kernels); 0.15 px let 4 of 8 leaves lose.
- **Pointed tips:** pixels round a sharp tip, so tips on the edge points sit inside the true tip and bend the sides.
  The leaf's polish lets the outline run up to 5 px past the points at a tip, without the area term (the area is
  matched after, by scaling the handles): painted leaf vs its true outline 0.15–0.21 → 0.12–0.15 px.
- **Speed:** a signed distance field of the edge points per piece (outline → points in O(samples), exact at the
  zero crossing), 48 points for the way back, preselection, polish skipped when the least-squares leaf is far off;
  a pick cached per piece across recomputes (refine and edits re-run recompute). Least squares per side: 20 Newton
  re-parameterisations (5 left the leaf 0.24 px off on exact data).

Results (macOS 27.2, Node 22.23.3, Illustrator 29.1.0):

| | old flow (models off) | new flow (scene default) |
|---|---:|---:|
| bakery crop (wheat + pin, 4 inks; `bench/shape-models.mjs`): anchors | 260 | **219** (−16 %) |
| — corner anchors (> 15°) | 148 | **140** |
| — pixel match / near-edge match vs clean | 97.97 / 91.67 % | **98.11 / 92.26 %** |
| — pieces as models | — | 13 of 15 kernels `leaf` (2 anchors), tie band `capsule`, stem `quad` |
| 8-image benchmark (`pv-bench`, `--no-models` for old): anchors | 8 379 | **8 336** |
| — mean match | 98.01 % | **98.03 %** |
| — analyze time, 8 images (interleaved, best of 2) | 26.9 s | 30.2 s (+12 %) |
| recreate suite, est_rmse (9 cases, defaults) | — | equal on 8, 01 0.076 → 0.077; anchors −0 to −7 per case |

Leaf kernels with fewer bad pixels than the trace: 10 of 13 (e.g. 161 → 86, 172 → 91); more on 3, by 3–13 %. The owner
accepted the analyze time (2026-11-29: "better we lose in timings vs more MCP tool calls to Illustrator"). Live: both
flows built with `scene` in Illustrator (`tmp/shape-models/bakery-shape-models.ai`: reference | old flow — the same
analysis with `rN free` on the modelled pieces | new flow; labelled), 465 → 422 anchors for the whole build, one
build call each; `test/live-scene.mjs` passes.

Left (roadmap): a stem and its lowest kernels in one region stay traced (`split` them, or an automatic split);
the pin handles (a knob on a neck: no model); `stroke` models are fitted but not picked (a stroke builds as a stroked
path, which the offline SVG does not write); lens never beat the leaf.

### 2026-11-29 · Shape models: the follow-ups (checkpoint)

What the first version left, done the same day (owner: "go with all fixes"):
- **Strokes built and exported:** a `stroke` model sets the shape's centreline (`sh.stroke`); the build already writes
  it as a stroked path, and the offline SVG now does too (`stroke-width`, butt caps) — anchors counted on the
  centreline everywhere (`shapeAnchors`). Fit from a midline start (one cubic through four midpoints) with one restart,
  outline chords every 6 px while fitting (24 chords sagged 0.2 px on a tight curve). Candidates by thinness
  (half-perimeter over mean width > 5), so a curved band qualifies.
- **`band`:** a filled stem — two cubic sides offset from one centreline, tapered (4 anchors); a part of a compound piece.
- **`knob`:** a half ellipse with level S-flanks to a straight neck end (5 anchors, symmetric) — the bakery's left pin
  handle (0.24 vs trace 0.25 px); the right one stays traced (+0.07 px).
- **Pieces of parts:** a piece no model fits is cut at its necks (a neck = a local minimum of width: the chord widens
  on one side; across a plain band it doesn't) and drawn as one compound shape of its parts' models — each part free
  past its cut, scored away from it, and the combination with fewest anchors whose union fills the middle of every cut
  (two pointed tips at a junction left a visible notch). Bakery: one stalk 15 → 8 anchors as leaf + leaf + band, bad
  pixels 766 → 631. A stem in this crop is not thin enough for `band` since the candidate rule was narrowed for speed,
  so at this checkpoint the stalks stay traced; the suite's round emblem got one `leaf+band+band`.
- `pickModel` takes a model with as many anchors as the trace when it is no further off (a symmetric, clean shape).

Numbers at the checkpoint (macOS 27.2, Node 22.23.3):

| | models off | models on |
|---|---:|---:|
| bakery crop: anchors / match / near-edge match | 260 / 97.97 % / 91.67 % | **215 / 98.11 % / 92.28 %** |
| 8-image benchmark: anchors / mean match | 8 379 / 98.01 % | **8 323 / 98.04 %** |
| recreate suite est_rmse | 01 0.076 | **01 0.071**, others equal; anchors equal or fewer on all nine |
| analyze, 8 images (interleaved best of 2) | 27.4 s | **50.5 s (+85 %)** |
| same after the speed-up (2026-11-29, interleaved best of 3, M1 8 cores) | 29.4 s | **30.6 s (+4 %)**, 51.5 s on 1 thread |

The time is the open item: stroke / band / knob fits and the neck search on every eligible piece. The unit-test limit
went from 5 to 15 s (scene tests analyze several times). Speed-up (2026-11-29): the model objective's capped edge
distance looks only at outline segments within the 4 px cap (a grid; same numbers), and model fits, the parts fallback
and edge fitting run on a worker pool (`src/scene/pool.ts`), byte-identical output — analyze back to the pre-models
time ([benchmarks.md § 2l](benchmarks.md#2l-scene-analyze-time-worker-pool--2026-11-29)).

**Live, the recreate suite in Illustrator** (2026-11-29, Illustrator 29.1.0; `tmp/shape-models/suite-shape-models.ai`,
27 labelled artboards: per case reference | old flow — the same analysis with `rN free` on the pieces that got a model,
built with `scene` | new flow — `scene` analyze + build; rmse = `preview {reference}` of the artboard):

| case | old anchors · rmse | new anchors · rmse | models |
|---|---|---|---|
| 01 wall calendar | 1 446 · 0.083 | **1 423 · 0.081** | stroke 5, band 2 |
| 02 desk calendar | 1 576 · 0.074 | **1 563 · 0.073** | band 1, stroke 2 |
| 03 packaging front | 4 181 · 0.086 | 4 181 · 0.086 | — |
| 04 ribbons photo | 1 249 · 0.039 | 1 249 · 0.039 | — (photo) |
| 05 sign panel | 621 · 0.035 | **589 · 0.035** | leaf 1, band 1, stroke 3 |
| 06 foil logo mockup | 1 374 · 0.054 | 1 374 · 0.054 | — |
| 07 business card | 1 274 · 0.086 | **1 254 · 0.086** | leaf 4, stroke 3, band 2 |
| 08 round emblem | 993 · 0.068 | **975 · 0.068** | leaf 3, stroke 2, leaf+band+band 1 |
| 09 flat illustration | 672 · 0.044 | **666 · 0.043** | leaf 4 |

Never worse in rmse (better on 01, 02, 09), fewer anchors on 6 of 9, every build one call. Found on the way: bug #32
(a long layer name breaks gradient swatch lookup at build).

**Live, the 8-image benchmark with shape models** (2026-11-29, Illustrator 29.1.0, macOS 27.2, Node 22.23.3;
`tmp/perfectvector/out/pv-bench-live-models.ai`, 8 labelled artboards; script `tmp/perfectvector/out/live-models.mjs`:
`scene` analyze + build with defaults, 2 calls per image, SVG export, PerfectVector's scorer):

| | anchors | paths | fills | mean match |
|---|---:|---:|---:|---:|
| live, P5 build (before shape models) | 8 308 | 439 | 71 | 98.01 % |
| **live, shape models** | **8 261** | 441 | 71 | **98.04 %** |
| offline, same code | 8 323 | — | 70 | 98.04 % |
| PerfectVector | 7 751 | 748 | 65 | 99.13 % |

Per image: coffee 99.45, bakery 97.49, wordmark 99.12, weather 99.08, fox 97.96, lighthouse 99.06, still life 96.27,
lemon 95.91 %. Analyze + build 63 s for the eight (script timing, MCP round trips included).

### 2026-11-29 · Pieces of parts drawn as one joined outline (the bakery stalks)

The checkpoint left the three stalks (a stem with two kernels, one region each) traced: each part had a passing model
but no union of them filled the cuts. Making parts reach across their cuts (a coverage term) got the union through
the check, but close-ups showed what the pixel metric hid: the stem's straight end stuck out past the kernels and
filled the notch between them, and the fillets where a kernel flows into the stem were lost — a union of convex
models makes a sharp crossing where the art has a smooth concave curve. So the union was replaced:

- **One joined outline** (`piece.ts joinParts`): each modelled part's own curves where its edge points lie away from
  the junctions, the piece's trace through the junctions (around each cut, and a short stretch from one cut to the
  next — the notch). A joint moves into the model's run to the first point where model and trace pass within 0.2 px
  and run within 8° (a stem drawn as a leaf turns to its tip near the junction: a joint there was a bump); there the
  trace's end moves onto the model and its handle turns along the model's tangent. A junction becomes one cubic on
  its edge points with both tangents fixed (`cubicT`) when it follows them as closely as the trace's stretch.
- **A part with no model keeps the trace** (a blunt-tipped kernel); at least one part must have a model.
- **Parts gated against the trace on their own points**, not the whole piece's miss (0.40 px from the wobbly kernels
  let a pointed leaf pass for a square-ended stem), and within 0.3 px of the best model's p95.
- A joined piece with as many anchors as the trace is taken when it is no further off (as `pickModel`).

Bakery crop (`bench/shape-models.mjs`, clean original; macOS 27.2, Node 22.23.3):

| stalk | trace: anchors · bad px · miss | joined: kind · anchors · bad px · miss |
|---|---|---|
| 11 (top) | 14 · 1 113 · 0.32 | leaf+trace+quad · 14 · 1 081 · 0.26 |
| 12 (left) | 15 · 766 · 0.40 | leaf+leaf+quad · 12 · 583 · 0.31 |
| 13 (right) | 15 · 758 · 0.40 | leaf+trace+leaf · 12 · 576 · 0.33 |

Crop: 215 → **209** anchors, match 98.11 → **98.23 %**, near-edge 92.28 → **92.74 %**. 8-image benchmark 8 323 →
8 324 anchors, 98.04 % (bakery 97.49 → 97.50). Recreate suite (defaults): est_rmse equal on all eight cases with a
reference; anchors equal except 08 975 → 978 (its curved band joined is no better than its trace — the union had
drawn it as leaf+band+band); 01 gets one trace+band. Analyze, 8 images, interleaved best of 3 (before the
one-cubic junctions): 28.8 → 29.4 s.

**The right pin handle stays traced, by the numbers:** its trace is already a clean 5-anchor outline (2 corners)
and beats the best knob (130 vs 153 bad pixels, true miss 0.22 vs 0.24 px). The knob fit was in a local minimum
(0.22 or 0.28 px on the same points); it now tries three flank-handle starts — the left handle 0.24 → 0.22 px, bad
pixels 138 → 127.

### 2026-12-02 · Defect count and the open-source tracer items

A **defect count** next to pixel match (`bench/pv-defects.mjs`, printed by `pv-bench` for ours and PerfectVector's
SVG): kinks, spurs, specks, slivers and error blobs — definitions and the full table in
[vectorizers.md § Results](vectorizers.md#results-2026-12-02). Then items 1, 3, 5 (part) and 6 of that list, and a
fix in `dissolveThin` (the gap of a double line). macOS 27.2, Node 22.23.3, no Illustrator:

| | anchors | match | defects |
|---|---:|---:|---:|
| 0.7.3 | 8 324 | 98.04 % | 3 505 |
| now | **8 214** | **98.23 %** | **2 918** |
| PerfectVector | 7 751 | 99.13 % | 652 |

Per image now: coffee 99.58 %, bakery 97.70, wordmark 99.23, weather 99.09, fox 98.21, lighthouse 99.15, still
life 96.55, lemon 96.34. Still life has 140 elements (222 before, theirs 222): fewer rims kept apart, same match.

Live check (2026-12-02, Illustrator 29.1.0, macOS 27.2, Node 22.23.3; MCP server reconnected on this build):
`node test/live-scene.mjs` passes; fox built with `scene analyze` + `scene build` (defaults, 2 calls), SVG export,
`pv-bench --svg`: 1 113 anchors, 98.21 %, 390 defects — offline 1 119, 98.21 %, 395
(`tmp/perfectvector/out/pv-bench-live-1202.ai`, artboard labelled).

### 2026-12-02 · Error patches by cause (0.8 step 1)

`node bench/pv-bench.mjs --causes` gives each error patch (the defect count's blobs) one cause — `blobCauses` in
`bench/pv-defects.mjs`, tried in order: **input** (on half its pixels the JPEG input shows what we drew and misses the
clean original), **missing** (the original shows a colour the render has nowhere within 3 px), **extra** (the
reverse), **junction** (three or more flat colours meet there), **edge** (the right colours shifted across one edge,
≤ 4 px thick), **bulge** (the same, thicker), **ink** (the rest). Two first versions were wrong and fixed: "input" as
"the JPEG misses the clean original" took every blurred edge (1 537 patches, PerfectVector 156); "junction" counted an
anti-aliased edge's mix as a third colour (now flat pixels only). Count / pixels, 8 images, SVGs of the 2026-12-02 build:

| cause | ours | PerfectVector | where ours sit |
|---|---:|---:|---|
| edge | 1 183 / 16 704 | 108 / 1 114 | lemon 568, still life 207, bakery 167, fox 132 |
| missing | 422 / 18 442 | 63 / 2 139 | still life 9 692 px (a pot rim's light band and the shading inside it), lemon 3 552, bakery 2 388, fox 2 045 |
| extra | 67 / 3 118 | 12 / 175 | bakery 2 412 (the rolling pin's top edge ~2 px high over 336 px) |
| bulge | 51 / 3 042 | 1 / 106 | still life, bakery, weather |
| junction | 49 / 2 512 | 2 / 439 | fox 857 (one wedge of 457 px where the outline meets the cream fur) |
| input | 133 / 2 069 | 41 / 373 | lighthouse 654 (thin lines the JPEG blurred out) |
| ink | 43 / 1 832 | 4 / 113 | bakery, fox |

Lemon line art: 21 906 pixels too light and 14 478 too dark (luma off by more than 32); PerfectVector 10 058 and
11 296 — our surplus is hatch lines lost or thinned. Whole-image darkness ours / clean: lemon 0.976, fox 0.989,
others within 0.1 %.

Order for 0.8 (by pixels, then by how many images): **missing** (thin lines kept and rejoined, light bands inside
soft shading), **edge** (stretches 1–3 px off; thin strokes, where both edges are inside the sub-pixel search), then
**extra / bulge / junction** (shape fits: the pin, the fox wedge).

### 2026-12-02 · 0.8 step 2 (missing detail): measured, nothing taken

Where the lemon's thin dark pixels (dark in the clean original, light within 2 px on both sides: 10 260) are lost:
quantized dark 99.0 %, after the mode filter 98.0 %, after the region merges 86.5 %, drawn 76.3 %. The merge loss is
145 hatch dashes (1 775 px, 102 of them under 13 px) alone on the paper: `mergeRegions` keeps a far-coloured small
patch only when a large region is near its *mean*, and a dash's mean is lightened by its anti-aliased rim (L 32 vs its
ink's 8). The labelling threshold itself is balanced (clean luma 101–128 → 60 % dark, 128–155 → 31 %); the dark
pixels lost are ones the JPEG blurred to mid-grey. The inks are right (black 8 vs clean 4, paper 253 vs 254). Whole
lemon: darkness 0.976 of the clean original; the raw label map already 0.981, without sub-pixel edges 0.973.

| try | mean match | anchors | defects | verdict |
|---|---:|---:|---:|---|
| now | 98.23 % | 8 214 | 2 918 | |
| keep small pieces of a large region's ink (≥ 12 px) | 98.22 % | 8 554 | 2 987 | worse (still life −0.13) |
| same, ≥ 6 px | 98.22 % | 9 084 | 3 235 | worse |
| only line-shaped dashes (≤ 3 px wide, ≥ 8 px long, ≥ 12 px) | 98.24 % | 8 418 | lemon 867 → 948 | lemon +0.09, rest equal: not worth +204 anchors |
| unsharp mask (3 × 3) before labelling, amount 0.25 / 0.35 / 0.5 / 1 | 98.20 / 98.14 / 98.25 / 98.13 % | | | erratic: bakery 97.70 → 98.19 and −384 anchors at 0.5, but lighthouse, wordmark, fox, coffee −0.05…0.2; it changes which inks the quantizer finds |
| more inks on the still life (colors 24 / 32) | 96.40 / 96.53 % (now 96.55) | | | no gain |

So "missing" is mostly not segmentation: of the lemon's 3.7 % missed pixels, lost dashes are ~0.2 %; the rest is
line edges (both sides of every stroke) and lines the input blurred. The bakery's response to sharpening says its
two navies / yellow edge are where labelling loses most; that is a lead for step 3 (edges), not a default change.

### 2026-12-02 · 0.8 step 3 (edges): a wider sub-pixel search — taken

Edge error by stage against the clean original's own sub-pixel edge (`edgeOffsets` on `clean.png` along each crack
point's normal, ±2.5 px: ground truth), every second point of every edge between two flat inks, mean distance and
share over 0.5 / 1 px:

| image | crack | sub-pixel (±1.5, cap 1) | fitted curve |
|---|---|---|---|
| bakery | 0.53 · 38 % · 17 % | 0.29 · 15 % · 5 % | 0.31 · 15 % · 5 % |
| fox | 0.50 · 37 % · 14 % | 0.29 · 14 % · 4 % | 0.31 · 16 % · 5 % |
| lemon | 0.24 · 9 % · 1 % | 0.18 · 3 % · 0 % | 0.26 · 12 % · 2 % |
| coffee | 0.45 · 33 % · 12 % | 0.21 · 8 % · 1 % | 0.18 · 2 % · 0 % |

The fit follows the sub-pixel points; what is left is the sub-pixel estimate, where the crack is over 1 px off (14–17 %
of points on bakery and fox) and a 1 px cap and ±1.5 px search cannot reach the true edge. Search ±2.5 / cap 2: over
1 px 5 % → 1 % on both. Benchmark (8 images):

| reach / cap | match | anchors | defects |
|---|---:|---:|---:|
| 1.5 / 1 (before) | 98.23 % | 8 214 | 2 918 |
| 2.5 / 2 | 98.32 % | 8 053 | |
| 3 / 2.5 | 98.34 % | 8 040 | 2 710 |
| 3.5 / 3 | 98.35 % | | |
| **4.5 / 3 (kept)** | **98.37 %** | **8 074** | **2 666** |
| 6 / 4 | 98.38 % | 8 119 | 2 656 |

Per image: bakery 97.70 → 98.10, fox 98.21 → 98.45, still life 96.55 → 96.81, weather 99.09 → 99.29, the rest within
±0.04. Error patches: edge 16 704 → 13 707 px, missing 18 442 → 16 496, junction 2 512 → 1 727. The search still takes
the crossing nearest the crack, so a thin stroke's far edge is not taken for its own. Recreate suite est_rmse: equal
on four, better on four (08 0.071 → 0.066), 09 0.042 → 0.043. Analyze time unchanged within noise.

Lemon: its "edge" patches (591) did not move — its sub-pixel points were already within 0.18 px. They are hairlines
1–2 px beside a thicker line whose white gap is absorbed: the thin-line problem of step 2, not edge placement.

### 2026-12-02 · 0.8 step 4 (shape fits): two dark inks become one — taken

The largest non-edge patches after step 3 were not shape fits. The fox wedge (junction, 298 px at 708,205) and the
bakery "extra" (138 px at 604,417) are both one dark colour split into two inks: the fox outline into two dark browns,
the badge's navy into two navies. The two inks' shapes are stacked apart, and the lower ink shows through as a wedge
along the outline. `sameInks` folds inks whose interiors are under ΔE 5. ΔE 76 overstates differences in the darks,
and these pairs are 6–8 apart. Now two inks whose interiors are both under L 25 fold up to ΔE 8.

| dark fold | match | anchors | defects | bakery | fox |
|---|---:|---:|---:|---|---|
| none (before) | 98.37 % | 8 074 | 2 666 | 98.10 · 1 148 · 10 inks | 98.45 · 1 112 · 11 |
| ΔE 6, L < 25 | | | | 98.25 · 840 · 9 | 98.45 · 1 112 · 11 |
| ΔE 7, L < 20 | | | | 98.25 · 840 · 9 | 98.48 · 946 · 10 |
| **ΔE 8, L < 25 (kept)** | **98.39 %** | **7 600** | **2 535** | 98.25 · 840 · 9 | 98.48 · 946 · 10 |
| ΔE 10, L < 25 / L < 30 | 98.39 % | 7 600 | | same | same |

The other six images are unchanged (no second dark ink). Error patches: extra 3 118 → 1 428 px since step 2. Recreate
suite est_rmse unchanged on all nine (09: 395 → 394 segments). Kinks 772 → 687, spurs 42 → 20. Anchors are under
the 0.8 target (8 000) for the first time. What is left in shape fits is small (bulge 30 patches, junction 39).

### 2026-12-02 · 0.8 step 5 (the lemon's lines): fit tolerance by edge contrast — taken

Where the lemon loses to PerfectVector, by error pixel (clean vs render, a channel off by over 32), ours / theirs:
too light on strokes up to 3 px 4 232 / 466; light in both but off by over 32 (anti-aliased edge pixels) 14 312 /
8 459; dark in both 10 045 / 9 127; overall too light 22 029 / 10 157, too dark 14 667 / 11 513. Tried and not taken:

| try | result |
|---|---|
| the edge at 0.4 / 0.3 of the mix instead of 0.5 (strokes thicker) | every image worse: mean 98.14 / 97.55 %, lemon 95.85 / 94.77 |
| the edge at 0.57 (thinner) | mean down, lemon 96.00 |
| thin strokes placed by ink coverage (the ink across a stroke sums to its width and centres on its middle), per region (width < 2.5–3.5 px) | no change: the lemon's hairlines are part of its one line network, 4.3 px wide on average |
| the same per point (the profile crosses back within 3 / 4.5 px) | lemon 96.31 / 96.30 (from 96.33), rest equal |
| thin light gaps between lines | 2 584 gap pixels in the clean lemon; 6.5 % lost in segmentation and 10 % in drawing: ~420 px, not the gap |

So the edges are in the right place on average: 0.5 is the best threshold. What the lemon spends is
precision: PerfectVector uses 3 152 anchors on it to our 1 232, and the fit (tolerance 1.5 px) moved the curve 0.26 px
on average from sub-pixel points that were within 0.18 (§ step 3 table). The whole benchmark by tolerance:

| tolerance × | match | anchors | defects |
|---|---:|---:|---:|
| 1 (before) | 98.39 % | 7 600 | 2 535 |
| 0.8 | 98.49 % | 8 098 | 2 401 |
| 0.7 | 98.53 % | 8 389 | 2 333 |
| 0.6 | 98.58 % | 8 779 | 2 313 |
| 0.5 | 98.62 % | 9 277 | 2 247 |
| 0.5 where the inks differ by ≥ 128 in a channel, else 1 | 98.61 % | 8 707 | 2 258 |
| same, ≥ 96 / ≥ 160 | 98.61 / 98.59 % | 8 857 / 8 568 | |
| 0.5 at ≥ 128, else 1.4 | 98.61 % | 8 552 | 2 269 |
| **0.5 at ≥ 128, else 2 (kept)** | **98.60 %** | **8 413** | **2 256** |
| 0.55 at ≥ 128, else 2 | 98.58 % | 8 253 | 2 264 |
| 90 / contrast, clamped 0.5–2 | 98.61 % | 8 545 | 2 251 |

A 0.5 px miss between black and paper is a grey seam; between two near tones it stays under the benchmark's 32 and
under the eye. Per image (before → after): lemon 96.33 → 96.96, fox 98.48 → 98.74, bakery 98.25 → 98.45, still life
96.81 → 96.92, weather 99.29 → 99.43, wordmark 99.26 → 99.40, coffee 99.59 → 99.66, lighthouse 99.15 → 99.16. Error
patches: edge 13 852 → 9 575 px. Recreate suite est_rmse better on eight of nine (01 0.071 → 0.068, 09 0.043 → 0.040),
03 equal; segments +2 % (calendars +16 %, packaging and ribbons fewer). CPU per analysis +6–14 %.

Only the default tolerance follows contrast (`fitTol`): one set by a `tolerance` edit (scene-wide, flag `tolSet`, kept
in the store), per region, or per edge by refine is used as given, and refine halves the tolerance the edge was
actually fitted at. Anchors are now over the 0.8 target (8 413 > 8 000): the trade is match + 0.21 and defects −279
for +813 anchors.

### 2026-12-02 · 0.8 step 6 (anchors): hidden copies cut across what covers them — taken

Where the anchors go after step 5: the still life has 1 334 fitted edge segments but 4 485 in its shapes. A stacked
shape is its region plus every higher region it touches, so its outline traces their outer edges again, exactly,
underneath them; a band of shading under the bands above traces their whole silhouette (still-life edges drawn up to
13 times, fox up to 5). Under the shapes above it, the outline may run anywhere they cover.

| try | anchors | match | defects |
|---|---:|---:|---:|
| before (step 5) | 8 413 | 98.60 % | 2 256 |
| hidden runs inset into the cover and refitted looser | ~8 400 | 98.60 % | | runs short, fits no shorter |
| shortcut (one segment per run, halves where it fails), checked along the cut only | 8 014 | 98.56 % | 2 286 | cut off pockets of other inks |
| + every pixel cut off must be covered | 8 404 | 98.60 % | | sub-pixel edges sit off the labels: almost nothing passes |
| + pixels within 1.5 px of the run excepted (3 px: still life −0.14) | 8 194 | 98.61 % | 2 285 | kinks +33 |
| + greedy longest stretch per cut | 7 765 | 98.57 % | 2 308 | shape models judged the cut trace: the wordmark's apex rounded (−0.29) |
| cut after primitives and models, on the shapes they left | 7 828 | 98.64 % | 2 319 | kinks +65: straight cuts meet the outline at an angle |
| only curves along the run's end directions | 8 349 | 98.60 % | 2 254 | few fit |
| **+ a nearly straight curve, 2 px handles along those directions (kept)** | **7 971** | **98.62 %** | **2 228** | |
| same + straight lines | 7 796 | 98.64 % | 2 292 | kinks +66 |

Per image: still life 3 935 → 3 606 anchors (96.92 → 96.98 %), lighthouse 470 → 401 (99.16 → 99.26), fox 1 055 →
1 016 (98.74 → 98.77), bakery 931 → 926; lemon, wordmark, coffee, weather unchanged (two inks, or nothing stacked).
Recreate suite est_rmse equal on all nine. A cut stays 1 px inside regions drawn above the shape as themselves (not
dropped, not translucent), cuts off nothing else, and leaves a loop wholly hidden as it is. `cutHidden` (stack.ts)
runs on each recompute, after primitives and models.

### 2026-12-02 · 0.8 step 7 (kinks): hidden joints, a visible-only count, and a lost outline — taken

Kinks by where they sit (path joints turning 12–60°, `shown` as pv-defects counts them): still life 382, of them 284
at junctions between edges, 86 inside an edge's fit, 12 on models; fox 90 (62 junction), bakery 92 (58). The still
life's 382 sit at only 168 points: a junction drawn by several stacked shapes counts once per shape. 210 of the 382 lie
where the shape itself does not show within 1.5 px (covered by shapes above); `shown` only sees that *some* edge is
near.

Taken, in `cutHidden`: a cut leaves and meets the visible outline along that outline's own direction where it fits
(−8 kinks), and joints inside a hidden run that keep their segments are made smooth where every point moving over
0.25 px stays on covered pixels (−45 kinks, match +0.01). The rest of the covered kinks are notches round a lower
region: smoothing them would paint over it.

New count (`pv-defects.mjs` `topIds`): the SVG drawn by resvg with every element one flat colour of its own, so each
pixel knows which element is on top; a joint, speck or sliver counts only where its own path is on top within the
same window. pv-bench prints it as "own path on top" next to the old count, for both. PerfectVector's barely moves
(kinks 316 → 308, total 652 → 641): its shapes hardly stack. Ours: kinks 598 → 376.

Looking at visible junction kinks found two large holes: the fox's outline at 712–730, 231–257 and the bakery's "1"
drawn as background. JPEG noise cut the dark outline into thin pieces of several dark inks (2–3 px wide, 27–477 px);
`dissolveThin` dissolves a thin piece into a neighbour of near colour, so the pieces dissolved into each other until
none was kept, and the fill round them took every pixel. A piece now dissolves only into a larger one (ties: the
lower id), so one piece of each chain stays and takes the rest.

| | anchors | match | defects | own path on top |
|---|---:|---:|---:|---:|
| step 6 | 7 971 | 98.62 % | 2 228 | |
| + smooth cut joins and hidden joints | 7 925 | 98.63 % | 2 172 | 1 938 |
| + a thin piece dissolves only into a larger one | **8 034** | **98.67 %** | **2 101** | **1 874** |
| same, low-contrast tolerance ×3 (not taken: suite mixed, match −0.01) | 7 974 | 98.66 % | 2 106 | 1 893 |

Per image: fox 98.77 → 98.97 % and 1 015 → 798 anchors, bakery 98.45 → 98.53, still life 96.98 → 97.08 (3 606 → 3 932
anchors: the pieces kept are drawn). Recreate suite est_rmse better on five (08 0.064 → 0.053, 06 0.053 → 0.047, 01,
03, 07 −0.001), equal on four. Anchors are 34 over the 0.8 target again.

### 2026-12-02 · 0.8 step 8 (junction kinks): a fringe split by specks, wider through-pairs — taken

Visible kinks (own path on top) sorted by where they sit (`pv-defects.mjs` `geometryDefects` takes an optional sink
that lists each kink and spur): on still life, fox, bakery and lemon, 245 of 349 at junctions of three or more edges,
86 at joints inside one edge's fit, 8 at a closed loop's seam. The joints inside an edge are corners the clean
original has too (fox 615,136 and 680,527: 40–60° turns PerfectVector draws the same way); not chased.

Two causes at junctions, taken:

- **A JPEG fringe kept because specks split its contact** (still life: a column of 12 kinks along x 921). A cream ribbon
  2 px wide and 645 px long runs between the white and a brown shape (ΔE 12.04 to the white, just over 2 × minDe).
  `dissolveThin` dissolves such a ribbon up to 3 × minDe when it runs *between* two shapes, 20 % of its outline along
  each; small darker slivers along the brown side took part of that contact and left the brown at 19.75 %. The
  between test now measures the share against the outline the ribbon shares with solid shapes (2 px wide or more)
  only. Using the same share in the looser mix test as well (all widths, or under 2.5 px) dissolved more: still life
  −426 anchors and +0.14 %, but bakery −0.16 % and fox −0.11 %, defects up; not taken.
- **Two edges that continue each other at a junction got free tangents when they turned by 30–40°**. `fitEdges` pairs
  them (one shared tangent) when their directions leaving the junction are over 140° apart (was 150°). 130° gave
  little more (own-path total 1 823 vs 1 827); 140° kept.

| | anchors | match | defects | own path on top | visible kinks |
|---|---:|---:|---:|---:|---:|
| step 7 | 8 034 | 98.67 % | 2 101 | 1 874 | 364 |
| + fringe share against solid neighbours (between test) | 7 885 | 98.69 % | 2 090 | 1 846 | 336 |
| same, also in the mix test, all widths (not taken) | 7 652 | 98.65 % | 2 101 | 1 897 | 357 |
| same, mix test under 2.5 px (not taken) | 7 982 | 98.66 % | 2 076 | 1 837 | 323 |
| + through-pairs at 140° | **7 904** | **98.68 %** | **2 058** | **1 827** | **317** |
| through-pairs at 130° (not taken) | 7 923 | 98.68 % | 2 045 | 1 823 | 315 |

PerfectVector: 7 751 anchors, 99.13 %, 652 defects, 641 own path on top, 308 visible kinks. Per image: bakery 897 → 755
anchors (98.53 → 98.54 %), fox 798 → 775 (98.97 → 98.96), still life 3 932 → 3 957 (97.08 → 97.14 %). Recreate suite
est_rmse: 03 0.093 → 0.092; 07 0.093 → 0.094 (the fringe test) and 08 0.053 → 0.054 (the pairing), both 0.001; equal on
six. Unit test F17 (refine keeps a tolerance on a noisy edge) needed noise 30 instead of 25: at 25 the disc's fringe
ring now dissolves, and the edge it missed by 1 px is gone.

Where the rest is: visible kinks are at PerfectVector's level (317 vs 308); the defect gap is the error blobs (1 434 vs
231): edges 1–2 px off and missing thin lines (step 1's causes). The 0.8 defect target (≤ 1 800 own path on top) is 27
away.

### 2026-12-02 · 0.8 step 9 (error patches): a tighter fit along thin lines — taken

Error patches by cause on the step 8 build (`pv-bench --causes`), ours / PerfectVector, count: edge 857 / 108, missing
339 / 63, input 100 / 41, extra 55 / 12, junction 41 / 2, ink 23 / 4, bulge 19 / 1. Edge patches are the most, and the
lemon has half of them (436). Looked at (diff overlay: clean, input, ours, our misses in red, PerfectVector):

- The lemon's "edge" patches are a hairline 1–2 px beside a thicker line, and both sides of every stroke. Some
  hairlines are under 1 px in the clean original (darkest pixel 129): with two inks they quantize to paper, and
  drawing one needs a sub-pixel-wide shape. Error pixels on such faint lines (the clean's local darkest under 75 % of
  the way to black): lemon 1 329 vs PerfectVector's 747. About 600 px of a 8 000 px too-light gap, so not the lever.
- The still life's misses are pale veins on dark leaves and the tulip's two oranges (missing 6 487 px); its 1 300 extra
  anchors over PerfectVector are spread over the large leaves, with no single waste.

What pays is precision on strong edges again (step 5's finding). Tried (high-contrast factor; the low-contrast one ×2):

| strong edges × | match | anchors | defects | own path on top |
|---|---:|---:|---:|---:|
| 0.5 (step 8) | 98.68 % | 7 904 | 2 058 | 1 827 |
| 0.4 | 98.73 % | 8 232 | 1 990 | 1 762 |
| 0.35 | 98.76 % | 8 545 | 1 981 | 1 746 |
| 0.4 where the inks differ by ≥ 192, else 0.5 | 98.72 % | 8 150 | 2 003 | 1 774 |
| same, ≥ 224 | 98.71 % | 8 089 | 2 011 | 1 780 |
| same, low contrast × 2.5 / × 3 | 98.72 / 98.71 % | 8 104 / 8 048 | 2 033 / 2 013 | 1 783 / 1 793 |
| 0.4 on a shape under 6 px wide, else 0.5 | 98.70 % | 8 030 | 2 014 | 1 784 |
| same, under 4 px | 98.69 % | 7 969 | 2 036 | 1 805 |
| **0.4 on a shape under 6 px wide, else 0.55 (kept)** | **98.70 %** | **7 946** | **2 014** | **1 782** |
| same, else 0.6 | 98.69 % | 7 851 | 2 023 | 1 793 |

A line has two edges close together, so a miss shows twice; the wide shapes' looser 0.55 pays for the anchors
(step 5 had 0.55 at −0.02 % against 0.5 everywhere). Per image: lemon 96.96 → 97.10 % (1 536 → 1 624 anchors,
defects 725 → 685), bakery 98.54 → 98.55, still life 97.14 → 97.16 (3 957 → 3 898 anchors), fox equal. Error patches:
edge 857 → 828 (lemon 436 → 404). Recreate suite est_rmse better on three (01 0.067 → 0.066, 07 0.094 → 0.093, 08
0.054 → 0.053: step 8's two losses back), equal on six; segments +1–5 %.

All four 0.8 targets on the benchmark are met: match 98.70 % (≥ 98.6), anchors 7 946 (≤ 8 000), defects own path on top
1 782 (≤ 1 800), suite est_rmse equal or better than at step 7. The margins are small (54 anchors, 18 defects). What
is left against PerfectVector is the error patches (1 402 vs 231): edges and missing thin detail.

### 2026-12-02 · Live build of the step 9 code (for the owner's look)

MCP server reconnected after the step 9 build (`/mcp`). New document `tmp/perfectvector/out/pv-bench-live-step9.ai`:
16 artboards, per image the input on the left (embedded, layer "Reference") and the `scene` build on the right
(`scene analyze` + `scene build` with defaults, one layer per image; the wordmark analysed at `max_px 1200`, its own
size, as the offline bench does), each labelled on the locked, non-printing layer "Version labels". SVG export of the
eight builds, `node bench/pv-bench.mjs --svg tmp/perfectvector/out/live-step9`. Illustrator 29.1.0, macOS 27.2, Node 22.23.3.

| | anchors | paths | fills | match | defects | own path on top |
|---|---:|---:|---:|---:|---:|---:|
| **live, step 9** | **7 940** | **374** | **66** | **98.70 %** | **2 013** | **1 784** |
| offline, same code | 7 946 | 375 | 66 | 98.70 % | 2 014 | 1 782 |
| PerfectVector | 7 751 | 748 | 65 | 99.13 % | 652 | 641 |

Per image live = offline on match; anchors differ on the fox (768 vs 773) and the still life (3 897 vs 3 898, one
one-segment speck the build leaves out). Analyze 1.2–8.5 s per image, 2 calls each (the wordmark 3: re-analysed at
its size).

### 2026-12-02 · 0.8 step 10: the owner's look at the live build — gaps in lines, fringe artifacts, lost elements

Owner, on the step 9 live artboards: "fox — some gaps in lines; bakery — some pixel artifacts; lemon — loses some
elements" (now on the artboards' labels). What each was, and what was taken:

- **Fox: gaps in lines — taken.** The thin tapered strokes (fur lines on the body) ended short. JPEG noise spreads a
  dark outline over several near-black quantizer clusters (fox: L 13, 11, 6, ΔE 8–11 apart); where the stroke is
  thin, the clusters alternate in pieces too small to keep, and the orange round them took them. `sameInks` already
  folds such inks (step 4), but after the pieces are gone. `foldDark` (analyze.ts) now folds dark clusters (both
  centres L < 25) within ΔE 11 into the larger *before* regions; the larger keeps its centre (a count-weighted mean
  moved the bakery navy toward its fringe, and the sub-pixel edge between yellow and navy with it). ΔE 9 / 11 / 12:
  match 98.74 / 98.73 / 98.73 %, anchors 7 639 / 7 540 / 7 540. Fox 98.96 → 99.13 %, 768 → 570 anchors, 8 fills (=
  PerfectVector), defects 178 → 109; bakery 98.55 → 98.62 %, defects 273 → 207.
- **Lemon: lost elements — taken.** Whole hatch lines and leaf veins alone on the paper (2 px wide, 30–45 px long,
  under the 50 px minimum area) joined the paper in `mergeRegions`: a small far-coloured patch stays only when a
  large region is near its *mean*, and a thin line's mean is lightened by its anti-aliased rim (step 2: L 32 vs the
  ink's 8). Such a patch now stays when it is line-like (≤ 3 px wide, ≥ 8 px long, ≥ 12 px), has one neighbour (alone
  on its ground: a fringe sliver along an edge has two — without this rule the lighthouse kept 9 orange-brown slivers
  round its windows, defects 46 → 72) and its quantized ink is a large region's. Step 2 measured this rule (+0.09 %
  lemon) and left it for its anchors; the owner's verdict and the anchor margin change that trade. Lemon: 59 → 68
  paths, 1 624 → 1 729 anchors, 97.10 → 97.11 %; defects 685 → 765, mostly slivers (the kept lines are under 1.5 px
  wide on average, as the defect count defines a sliver). Their faint tapered tails are still lost (grey, quantized to
  paper): the lines come back shorter and thinner than the original — a stroke-width model's job.
- **Bakery: pixel artifacts — partly.** Thin strips 1–2 px wide in fringe colours (olive `#1f260c`, grey `#9e9679`,
  near-black, light yellow) along the yellow / navy edges, often two layers deep (yellow | grey | black | navy), so no
  strip runs between two solid shapes and `dissolveThin` keeps them; the bakery draws 9 inks, PerfectVector 4. Tried,
  not taken: protecting an ink of its own only when it forms a solid shape somewhere (no change), and letting a
  neighbouring thin strip count toward the far side (weather and still life better, fox −0.03, lemon −0.05, bakery 10
  inks). Open.
- **A crash found on the way — fixed.** Recreate-suite case 07 ran out of memory (4 GB) once the fold changed its
  shapes: in `cubicT` (leaf+ fit), two nearly parallel end tangents leave the 2 × 2 system almost singular, a handle
  came out ~1e15 px long and `sampleSegs` sampled it every 0.25 px. A handle longer than the side's own arc is
  replaced by the default third of the chord, and sampling is capped at 20 000 points per segment.

| | anchors | match | defects | own path on top | fills |
|---|---:|---:|---:|---:|---:|
| step 9 | 7 946 | 98.70 % | 2 014 | 1 782 | 66 |
| + dark fold before regions (ΔE 11) | 7 554 | 98.73 % | 1 873 | 1 645 | 65 |
| + thin lines alone on their ground kept | **7 661** | **98.73 %** | **1 954** | **1 726** | 66 |

Recreate suite est_rmse: 06 0.047 → 0.040, 07 0.093 → 0.084 (it ran out of memory before the `cubicT` guard), 02
0.082 → 0.081, six equal. Unit tests: the P2 disc test no longer requires the crack edge to be biased (with the navy's
noise clusters folded it sits on the radius already); new tests for `foldDark`, the `cubicT` guard and a thin line
kept by `mergeRegions` (fails without the rule).

Live build of the step 10 code (2026-12-02, after `/mcp`): 8 more artboards (16–23, "<image> step 10") in the same
document `tmp/perfectvector/out/pv-bench-live-step9.ai`, to the right of each row, labelled; SVG export scored with
`pv-bench --svg tmp/perfectvector/out/live-step10`: match 98.73 %, 7 660 anchors, 1 953 defects (1 728 own path on
top) — offline 98.73 %, 7 661, 1 954 (1 726). Illustrator 29.1.0, macOS 27.2.
Owner on the step 10 artboards (2026-12-02): "better but not ideal" (on the fox, bakery and lemon labels).
Owner on the fox step 10 artboard (2026-12-02): "almost perfect now"; work on the images paused there. Lead for the
bakery strips, not yet measured: of its 22 thin regions, the dark ones (teal `#0b262f`, near-black, olive) have the
navy's lightness (L 12–23 vs 13, ΔE 18–38 all in hue: JPEG chroma blur), three lie wholly inside the navy; a rule
"a strip < 3 px, L < 30, ≥ 35 % of its outline on a larger dark shape within ΔL 10 joins it" would remove them, after
which the light strips (L 47–65) run between yellow and navy and pass the mix test.

### 2026-12-02 · 0.8 step 10 fix: the lemon's branch (owner: "lemon missed some part — part of branch")

The step 10 thin-line rule also kept a light line-shaped speck (L 60, the paper's ink) inside the black branch where
it meets the fruit; with it kept, the branch outline round it (≈ 440 px) went missing behind straight white cuts. The
rule is for a dark line on a lighter ground, so the kept line must now be darker than its one neighbour. Lemon
97.11 → 97.16 %, 68 → 63 paths, 1 729 → 1 717 anchors; benchmark match 98.73 %, anchors 7 649, defects 1 950 (own
path on top 1 722); recreate suite equal (02 0.081 → 0.082). Unit test: such a speck joins the black. Not rebuilt live.

### 2026-12-02 · 0.8 step 11: the bakery's fringe strips (owner: "pixel artifacts")

Owner approved finishing every vectorizer item that needs no owner input. First the bakery strips. Its 22 thin regions
were JPEG fringes in five inks of their own; two causes, two rules in `dissolveThin`:

- **Chroma blur in the dark.** JPEG blurs colour about 2 px past an edge, wider than lightness; in the dark a little
  chroma is a large ΔE. The dark strips (teal `#0b262f`, near-black, olive) had the navy's lightness (L 12–23 vs 13,
  ΔE 18–38), three lay wholly inside it. A strip < 3 px, L < 30, touching a larger dark shape within ΔL 10 along
  ≥ 25 % of its outline (35 % and ΔL 15, L 40 measured: within 0.01 %) joins it.
- **Inks made only of strips.** A strip whose colour matches its quantizer cluster stayed as "an ink of its own"; the
  bakery's grey `#9e9679` and light yellow `#e2cc67` clusters had no region 2.5 px wide or more anywhere. Such a
  *fringe ink* gets no protection; its strips between two shapes they run along (≥ 30 % each, ≥ 30 apart in L) go
  when their lightness lies between those shapes' (the grey stem sides: L 49–61 between 13 and 82, 60+ off the
  straight RGB mix), and its dark strips join a dark neighbour at any contact (a navy channel under 3 px between
  two grains had come out near-black, a black blot).

| | anchors | match | defects | own path on top | fills |
|---|---:|---:|---:|---:|---:|
| step 10 + lemon fix | 7 649 | 98.73 % | 1 950 | 1 722 | 66 |
| + dark strips join their ground | 7 549¹ | 98.74 % | 1 912¹ | 1 698¹ | 64 |
| + fringe inks: lightness between, dark at any contact | **7 545** | **98.74 %** | **1 896** | **1 683** | **61** |

¹ with the fringe-ink protection lifted. Bakery: 9 → 4 inks (PerfectVector 4), 595 → 477 anchors, 98.62 →
98.69 %, defects 207 → 161; lighthouse 46 → 43. Recreate suite equal but 08 0.053 → 0.054. Seen on the way, not
changed: a 3 px yellow line on navy at JPEG 40 splits into three rows of three yellow inks (a synthetic case; none
on the benchmark), and the bakery's stem still fills its 4 px navy gap under the V (as in step 10).
Unit test: yellow leaves and a stem on navy at JPEG 40 come back in two inks (four without these rules).

### 2026-12-02 · 0.8 step 12: the bakery stem's navy line

Seen after step 11 (and already in step 10): the 4 px navy line between the wheat's V and its stem filled yellow. In
the JPEG it is a 3.4 px strip of its own (L 18) in a layer of grey and near-black strips, touching the navy only at
its top. The mix test dissolved it rightly ("nearly one side": t ≈ 0.1, the navy's), but the pixels then went one by
one to whichever kept region touched them first — the yellow round it. Taken, in `dissolveThin`:

- a strip within 0.15 of one side of the mix goes to that side whole (chained through other dissolving strips to a
  region that stays); 0.05 / 0.15 / 0.3 measured: 98.74 / 98.75 / 98.74 %;
- a dark ink with one region of ≤ 400 px is drift on one patch (the line came out saturated blue `#091761`, the
  channel blot near-black): its strip up to 5 px wide joins a dark neighbour at any contact;
- a dark strip may join a dark shape 20 × its size at any contact; strip width 3 px for a fringe ink (was 2.5: a
  2.58 px strip kept its ink), ΔL 12 (was 10: two strips 11 apart).

| | anchors | match | defects | own path on top | fills |
|---|---:|---:|---:|---:|---:|
| step 11 | 7 545 | 98.74 % | 1 896 | 1 683 | 61 |
| + nearly one side: whole | 7 602 | 98.75 % | 1 910 | 1 679 | 61 |
| + chains, lone inks, width 3, ΔL 12, 20 × larger | **7 609** | **98.75 %** | **1 917** | **1 673** | **62** |

Bakery 98.69 → 98.77 %, defects 161 → 139, 5 inks (one 98 px near-black strip in a channel left); its stem line is
back in navy but for its lowest third (still yellow). Still life +85 anchors, +0.01 %. Recreate suite: all nine as
before step 11. Unit test: a 3.4 px navy line in the yellow is the navy's ink, not one of its own (fails without).

### 2026-12-02 · 0.8 step 13: broken lines — a stem in pieces went to the cream

The thin-lines item (rejoin dashes, an automatic stroke). Measured first:

- **Automatic stroke — measured, not taken.** Every region 1.5–8 px wide, 4 × as long as wide, whose centreline
  stroke covers its pixels at IoU ≥ 0.85 (0.75 / 0.9 measured) drawn as a stroke without an edit: it picks one
  region on the lemon and none that the shape models don't already draw as strokes elsewhere; at a 1 px minimum it
  turned the lighthouse's JPEG fringe into an orange hairline (+0.05 %, but a visible line that isn't there). No
  gain: the benchmark's constant-width bands are already the models' `stroke` and `band`.
- **The lemon's gaps — none left to rejoin.** Its largest missing patch is now 25 px; line edges, not dashes.
- **The still life's stems — the lever.** Its largest misses (265, 157, 99 px) were dark-green stems 4–6 px wide
  with cream through them. JPEG splits a stem into pieces of three dark greens under 3 px; each piece rightly
  dissolves toward a larger green it is near (`dissolveThin`, ΔE < 2 × minDe), but its pixels then went one by one
  to whichever kept region touched them first — the cream on both sides. Each piece now goes whole to the green it
  was near (the step 12 mechanism, chained through pieces that dissolve too; the chain's end must stay near the
  first target's colour, or both dark within ΔL 12).
- On the way, a 4 px navy strip beside the bakery's navy took on a saturated blue (`#091761`) from pieces given to
  it: a dark strip 3–5 px wide now joins a dark shape 20 × its size it touches along 25 % of its outline.

| | anchors | match | defects | own path on top | fills |
|---|---:|---:|---:|---:|---:|
| step 12 | 7 609 | 98.75 % | 1 917 | 1 673 | 62 |
| + near-colour pieces go whole | 7 305 | 98.81 % | 1 780 | 1 543 | 62 |
| + dark strips 3–5 px beside a 20 × larger dark shape | **7 290** | **98.81 %** | **1 772** | **1 535** | **61** |

Still life 97.17 → 97.45 %, 4 015 → 3 707 anchors, defects 784 → 691; bakery 98.77 → 98.92 %, defects 139 → 98;
fox 99.15 → 99.12 %, wordmark 99.35 → 99.33 %. Recreate suite better on six of nine: 01 0.066 → 0.065, 02 0.082 →
0.081, 05 0.033 → 0.032, 06 0.040 → 0.038, 08 0.053 → 0.049, 09 0.040 → 0.038; three equal. Unit tests: a 5 px stem
of three dark greens in 10 px pieces at JPEG 30 keeps all its rows (19 went to the cream before); F17's fixture
noise 30 → 35 (cleaner segmentation again) and a 40 s limit (7 s alone, over 15 s at load 21).

### 2026-12-02 · 0.8 step 14: the still life's missing details — the rose's holes, the pot rim

The 0.8 "missing" item's other half: light bands inside soft shading. The still life's missing pixels are 5 163 now
(9 692 at step 1); its largest misses:

- **The watering can's rose lost all seven holes** (dark dots ~4 × 5 px on yellow) — taken. JPEG blur leaves each
  hole ~15 px of its own ink, under the minimum area (50); a small patch far from its neighbour is kept only in a large
  region's colour within ΔE 10, and the blur had lightened its mean past that. A dot (one neighbour, ΔE > 40 from it,
  ≥ 5 px) in a large region's colour within ΔE 20 is kept; and since the blur also keeps it from reaching its ink, its
  half-contrast edge traced only its core (~2 px): a small dot (under the minimum area, one neighbour, ink ≥ ΔE 40
  from it) is now scaled about its centre to the area its ink covers (Σ of each pixel's place between the ground and
  the ink, 0–1, `dotByCoverage`). Five of the seven holes come back at their size; a synthetic dot of radius 2.4 /
  3 px at JPEG 40: 22.0 / 35.7 px² against 23.5 / 36.8 (lost / 18 before).
- **The pot rim** (786 px: a lighter band along the rim and its shadow, ΔE ~10 from the pot's orange) — left: the
  inks are within the merge distance, and the same distance keeps JPEG blocks of one ink together.

| | anchors | match | defects | own path on top |
|---|---:|---:|---:|---:|
| step 13 | 7 290 | 98.81 % | 1 772 | 1 535 |
| + dots kept and sized by coverage | **7 419** | **98.81 %** | **1 829** | **1 592** |

Defects rise with the kept dots (specks 13 → 36; PerfectVector 30): the lemon keeps 11 more of its own dots (+119
anchors, 97.16 → 97.17 %). Recreate suite: 01 0.065 → 0.064, 03 0.092 → 0.091, 05 0.032 → 0.031, 06 0.038 → 0.037,
07 0.084 → 0.082, three equal; **02 0.081 → 0.084**: the desk calendar's small gold text keeps 258 more pieces (i-dots,
glyph parts, a thin gauge circle) — its render reads better (looked at, `svg02.mjs`), the score counts their crisp
edges against the soft reference. Unit test: the dot is kept at its area (lost without). Two timing tests timed out
in the full run at load 18 and pass alone.

### 2026-12-02 · 0.8 step 15 and the items closed

- **The bakery's last black wedges** — taken. Two narrow navy channels (3.2–3.4 px) between grains came out
  near-black: the near-black ink had one region 3.22 px wide, so it was no fringe ink by width alone, and its dark
  neighbours were small navy pieces of the channel, none 20 × its size. A fringe ink is now one with no region 3 px wide
  *and* 200 px; its strips up to 5 px join a dark neighbour at any contact. Bakery 98.92 → 98.96 %, 5 → 4 inks (=
  PerfectVector), anchors 472 → 446; benchmark 98.81 %, 7 425 → 7 399 anchors, own-path defects 1 592 → 1 583; suite
  equal. A lower contact share (0.15) for 3–5 px strips alone: no change.
- **The lemon's thin lines** — measured, not taken. Too light 16 699 px against PerfectVector's 9 931 (mean +0.39 grey
  levels): its lines are drawn thinner. An edge at half the profile's own peak, not half the ink, for a band that
  never reaches its ink (search 3 / 2 / 1.5 px): too light −926 px but too dark +1 310, lemon 97.17 → 97.13 / 97.14 /
  97.15 %; defects −70 to −110, anchors +50 to +125. Left as a later item (a variable-width stroke).
- **Smoother JPEG outlines** — the bakery job's kernels, looked at: smooth now. **Text hint** — fires on the four
  text-heavy suite cases on real text lines. **Stalk 11** — closed (≤ 3 anchors; the bakery draws 446 to PerfectVector's
  698). **Visual defects (P5)** — closed with the counts above; what is left is error blobs.

Live build of the step 15 code (2026-12-02, after `/mcp`): artboards 24–31 ("<image> step 15") in
`tmp/perfectvector/out/pv-bench-live-step9.ai`, to the right of the step 10 ones, labelled; SVG export scored with
`pv-bench --svg tmp/perfectvector/out/live-step15`: match 98.81 %, 7 395 anchors, 1 819 defects (1 584 own path on
top) — offline 98.81 %, 7 399, 1 820 (1 583). Illustrator 29.1.0, macOS 27.2.
Owner on the step 15 artboards (2026-12-03): "perfect — I can see only a few artifacts on the fox's eyes; not critical"
(on the labels). Looked at: a brownish fringe sliver in an ink of its own (`#d5783b`) under each eye and a thinner
lower eyelid line, both already in the step 9 build; left as a later item.

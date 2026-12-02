# Open-source tracers: what `scene` can still take (2026-11-30)

Read 2026-11-30. Sources are the projects' own docs and papers, plus one published comparison of the open engines.
No code was copied. Potrace and AutoTrace are GPL, so an idea is reimplemented in TypeScript or it is not used.
Roadmap: "From open-source tracers".

`scene` is already the same kind of pipeline these projects converged on: quantize, regions, one shared boundary
between two regions, curves on those boundaries, shapes stacked. The PerfectVector gap left after 0.7.0 (match
98.04 % vs 99.13, anchors 8 324 vs 7 751) and the four visual defects on the roadmap sit in the steps below, which
they do and we skip. Swapping `scene` for one of these engines is not the idea: a build still has to be swatches,
live text, gradients and shape models inside Illustrator.

## What was read

| Project | Licence | What it actually does | For us |
|---|---|---|---|
| [Potrace](https://potrace.sourceforge.net/potrace.pdf) 1.16 (Selinger, 2003) | GPL | Binary only. Turn policy on a 2×2 checker; an optimal polygon (fewest segments, then length × deviation); each vertex moved off the integer lattice onto the crossing of the two flanks' least-squares lines; optional join of adjacent Béziers (`--opttolerance`, § 2.4) | Junction position, ambiguous diagonals, merging cubics. Do not link the library |
| [VTracer](https://www.visioncortex.org/vtracer-docs/) (visioncortex, MIT; algorithm write-up 2020-11-01) | MIT | Colour. Hierarchical clustering, then a stack (or, in 1.0, a mosaic where each shared boundary is fitted once). Staircase removal by signed area, a penalty that grows with both the height and the length of a wobble, corner-preserving smoothing, cuts at inflection points, then one cubic per piece | The penalty and the inflection cut. The mosaic and the stack are already how `scene` is built |
| [Vecto](https://github.com/danielmevit/vecto) 0.4.2 | MIT through 0.4.3; AGPL-3.0-only from 0.4.4 | Flat colour. The same planar graph as `scene`. Line, then exact circular arc, then Bézier. Sub-pixel edges. Release 2026-07-19 (0.4.2, then MIT): a corner moves to the intersection of least-squares lines of its flanks (mean colour error −1 to −7 %, large-error tail −4 to −10 % on their ground-truth bench). Three-or-more-region junctions stay on the pixel lattice — listed as still open | That remaining junction case is our case too. Arc pieces stay closed (below). Do not vendor: current code is AGPL |
| [AutoTrace](https://github.com/autotrace/autotrace) | GPL program, LGPL library | Outline or centreline (`-centerline`, width kept). Despeckle. A near-straight spline is put back to a line (`-line-threshold`, `-line-reversion-threshold`) | Line reversion. Centreline is our `stroke` model; despeckle deletes the veins we want to keep. Do not link the library |
| ImageTracer.js 1.2.6 | public domain | Per-colour outlines, no shared boundary | A published counter-example, not a source. Vectorizely's bench (2026-10-05, 20 images, defaults): 9.9 % of the artwork left see-through, median 5 972 anchors. VTracer 1.0.0-alpha.4 on the same set: under 0.01 % see-through, median 1 441 anchors. AutoTrace 0.40.0: 2.1 % see-through, median 12 522 anchors |
| LIVE (CVPR 2022), DiffVG | code published | Gradient descent on path parameters against a rendered image. StarVector's SVG-Bench (arXiv 2312.11556): LIVE leads on pixels and takes over 10 minutes a picture | The bounded render-and-compare already in [scene-plan § 10](scene-plan.md#10-future-ideas-speed-and-quality-2026-11-27). Not a fitter replacement |
| StarVector and other learned SVG models | weights + code | A model writes SVG tokens | Already out of scope ([perfectvector.md](perfectvector.md): no training set, no GPU on the user's machine, would not ship in the npm package) |

## Already in `scene`

- One fitted boundary, used by both regions (`planar.ts`). This is VTracer's mosaic and Vecto's whole pitch. ImageTracer's separate outlines are why its files have gaps.
- Sub-pixel points along an edge, from the 0.5 colour crossing (P2, `subpixel.ts`). The endpoints are left where the map put them: "junction vertices are shared: they stay."
- A corner that lies in the middle of one edge is moved to where its two arms cross (`sharpen` in `fitedges.ts`), from two samples a few points out, and only if the move is under 2 px. A junction, where the edge ends, is not moved. `relax` will not average an endpoint either.
- Short edges (≤ 5 points) become the chord when they bow by under half a pixel (F32). Longer near-straight runs still go through `fitCurve`, which emits a cubic.
- Fringe patches and minor inks folded away (P1), instead of VTracer's `filter_speckle`, which deletes any small region. P1's count on the clean originals: half of the small regions are real detail (lemon hatching, lettering).
- Stacking and ink groups (P3). Shape models, including a constant-width stroke (F18, `rN stroke`). Tangent tuning (P5).

## Ideas

Each one is scored with `node bench/pv-bench.mjs` (match must not fall, anchors should) and with the defect count
on the roadmap (kinks, spurs, specks, width wobble), plus the recreate suite. None of them adds a setting: the
goal stays a default analyze.

1. **Junctions off the pixel grid.** The defect behind the fox ears and the scarf step. Potrace § 2.3.1 and Vecto's
   2026-07-19 corner move: each flank becomes a least-squares line, the vertex sits on their crossing. At a junction
   of three or more regions every incident edge has to agree on that one point (Vecto's open item; our `sharpen`
   never sees it, because it runs inside one edge). Re-detect corners on the sub-pixel points: Vecto found that a
   right angle whose anti-aliasing chamfers it is missed by an angle test on the pixel chain and comes out round.
2. **A near-straight cubic becomes a line.** AutoTrace's line reversion and Vecto's line-before-curve. After
   `fitCurve`, a segment whose points lie within about half a pixel of the chord is one line. This is the wheat
   kernel that follows JPEG wobble (the edit gap on the roadmap), on edges longer than the 5-point special case.
3. **Cut at an inflection, and price a wobble by its length.** VTracer splits a chain where the turn changes sign,
   then fits, so one cubic cannot S-bend through an inflection (the lumpy outline). Its simplification penalty is
   proportional to height and to length, and Potrace's polygon penalty is length × the deviation of the points: a
   long 1 px JPEG wave costs more than a short real nick. Our tolerance is a flat maximum miss (1.5 px at
   `normal`), so a long edge may keep a wave that never exceeds it.
4. **Ambiguous diagonals before the walk.** A 2×2 checker is a spur or a sliver where three regions meet (fox head,
   the orange under an eye). Potrace's default turn policy (`minority`) connects the colour that is rarer nearby;
   Kopf and Lischinski, "Depixelizing Pixel Art" (SIGGRAPH 2011), resolve the same square with a similarity graph.
   `mergeRegions` decides this by size and ΔE, after the pixels already formed the spur.
5. **Rejoin a broken thin line, then the stroke model.** Still-life veins come back as dashes and specks. AutoTrace's
   despeckle and VTracer's speckle filter delete them; the vein wants the opposite, a weak pixel kept when it bridges
   two strong ones along a ridge, and then the existing `stroke` model (F18) without a hand edit. The lumpy
   constant-width band is the same model, taken automatically when the width barely changes. Stalk 11 stays the
   separate open item: no model passes its gate, and the gain is 2–3 anchors.
6. **Join two neighbouring cubics when one will do.** Potrace § 2.4. `tuneTangents` turns handles and does not
   change the segment count (P5: same anchors, match 97.76 → 97.93 %). The anchor gap left against PerfectVector is
   8 324 vs 7 751, so a merge that stays inside tolerance is the compacting step, and it changes the shape very little.

## Results (2026-12-02)

Measured with `node bench/pv-bench.mjs` (8 images, defaults; macOS 27.2, Node 22.23.3, no Illustrator), which now
also prints a **defect count** (`bench/pv-defects.mjs`) for ours and for PerfectVector's own SVG, so a fix is
measured, not only seen:

- **kinks**: joints turning 12°–60° between segments over 1.5 px (neither smooth nor a drawn corner)
- **spurs**: joints turning back 150° or more next to a segment under 4 px
- **specks** (filled subpaths under 9 px²) and **slivers** (mean width under 1.5 px)
- **blobs**: patches where the render misses the clean original, 2 × 2 px or thicker and 6 px² or larger (a 2 × 2
  opening drops the one-pixel halo along every edge)

A joint or subpath counts only where the render shows an edge within 2 px (one hidden under shapes stacked above it is
no defect). PerfectVector's arcs are converted to cubics for the count.

| step | anchors | match | defects (kinks · spurs · specks · slivers · blobs) |
|---|---:|---:|---|
| 0.7.0 / 0.7.3 | 8 324 | 98.04 % | 3 505 (965 · 59 · 94 · 65 · 2 322) |
| + run rule (item 3) | 8 960 | 98.20 % | 3 233 (967 · 59 · 94 · 67 · 2 046) |
| + junctions off the grid (item 1) | 8 936 | 98.23 % | 3 043 (867 · 75 · 95 · 67 · 1 939) |
| + joined cubics (item 6) | 8 727 | 98.21 % | 3 054 (867 · 76 · 95 · 67 · 1 949) |
| + double-line gap kept (item 5, part) — **now** | **8 214** | **98.23 %** | **2 918 (826 · 47 · 34 · 63 · 1 948)** |
| PerfectVector | 7 751 | 99.13 % | 652 (316 · 10 · 31 · 64 · 231) |

The blob count is the gap that is left: ours 1 948, theirs 231. Most of ours are edge stretches 1–2 px off and
wedges at junctions; some come from the JPEG inputs themselves (the bakery stalk junction is drawn fatter in
`input.jpg` than in `clean.png`). Recreate suite `est_rmse` (offline, `bench/scene-bench.mjs`): equal on 01, better
on the other eight (03 0.099 → 0.095, 07 0.100 → 0.097, 08 0.074 → 0.071); segments +0–8 % (03 most).
Analyze time unchanged within noise (38 s vs 42 s for the 8 images under the same load).

1. **Junctions off the pixel grid — taken** (`subpixel.ts` `moveJunctions`). Where three or more edges meet, each
   edge's first 10 sub-pixel points give a least-squares line (a curved run gives none); the junction moves to the
   point nearest all of them, with a weak pull to where it was (a T's two through-edges are one line), at most 1.5 px,
   never on the image border, and every incident edge gets that point. Points the move left behind the junction go
   onto the line from it to the first point kept: removing them broke shapes that address an edge's points by index
   (still life 96.59 → 94.35 % until fixed). Two junctions of one short edge that would meet stay. Kinks 967 → 867.
   Reach 4 / 6 / 10 points and cap 1 / 1.5 / 2 px tried on fox and bakery: 10 and 1.5 had the fewest defects and anchors.
2. **A near-straight cubic becomes a line — tried, not taken.** A segment whose points lie within 0.5 px of its chord
   drawn straight (only where no kink appears: the neighbour's handle turned onto the chord within 4°): match −0.02,
   defects +68; at 0.3 px no change. The benchmark has few long straight edges and the JPEG wobble is already
   smoothed out before the fit (`relax`); the wheat-kernel wobble of the real job stays open.
3. **Price a wobble by its length — taken as the run rule** (`fitCurve` `run`, scene only). The flat 1.5 px tolerance
   let a coffee steam edge sit 1.8 px inside its points over 15 px. Now a curve within tolerance is still split at
   its worst point when it stays more than a third of the tolerance off on one side for over 15 px; noise (alternating
   sides) does not split. Coffee blobs 53 → 15. Tried 0.33 × tol / 8 px (more anchors, same match), 0.25 / 20 px
   (same). The cut at inflection points was not tried: extremes already cut most S-bends, and it would add anchors.
4. **2 × 2 checkers — not needed.** The label maps after segmentation hold 0 (fox, lemon, bakery) and 7 (still life)
   checkered 2 × 2 squares: `mergeRegions` and the mode filter already resolve them. The spurs come from elsewhere
   (most were made by item 1's junction move and fixed there).
5. **Broken thin lines — one cause fixed.** The lemon's double lines (two black strokes, a 2–3 px white gap) came
   back as one thick stroke: `dissolveThin` took the gap for a halo because it is near the paper's colour, though it
   touches the paper only at its ends (2 % of its outline), and its pixels went to the black round it. The near
   neighbour now has to run along 5 % of the region's outline or more (20 % kept more real rims: +7 % anchors). This
   also cut specks 95 → 34 and anchors 8 727 → 8 214. Rejoining dashes into one line, and the automatic stroke for
   a constant-width band, stay open.
6. **Join two neighbouring cubics — taken** (`fitcurve.ts` `mergeJoints`, scene only). A joint the fitter split at
   (not an extreme, not a forced anchor, not a corner) is dropped when one segment over both pieces, with their outer
   directions, stays within tolerance and passes the run rule: anchors 8 936 → 8 727 for −0.02 % match. Extremes keep
   their anchors (a designer's horizontal and vertical handles).

Also from the roadmap, same day: `drop < % fill none | fill rF`, `drop in|out circle cx cy r`, `drop out x y w h`
(scene edits), and a summary hint `text? "text x y w h"` for straight rows of letter-like pieces (4 or more of one
ink, similar height, side by side; on the benchmark it finds none: the bakery's lettering follows the badge's circle,
the wordmark's letters are logo-sized).

## Not taken

- **Vendoring any of these engines**, or shelling out to them. GPL (Potrace, AutoTrace) and AGPL (Vecto since
  0.4.4) cannot ship in this package. VTracer is MIT and could, and it would still drop swatches, text boxes,
  gradients and the shape models.
- **Elliptical-arc pieces.** The owner chose tangent tuning over arcs (P4 in perfectvector.md). Vecto fits an exact
  circular arc before a cubic, and PerfectVector's fox is 287 arcs against 89 cubics, so arcs still explain part of
  the anchor gap. Reopen only if items 1–6 leave the benchmark above 8 000 anchors.
- **Deleting small regions** (VTracer `filter_speckle`, AutoTrace despeckle) as a default. P1 already measured that
  half of them are real.
- **A learned tracer** (StarVector and the rest) and **full LIVE / DiffVG optimisation.** Same reasons as before;
  the cheap version of "move a vertex and re-render" is item 1, which is least squares, not a training loop.
- **VTracer's hierarchical palette** (`gradient_step`, walk the cluster tree). Fills on the benchmark already equal
  PerfectVector's 65 after P1. The match that is left is on the edges (perfectvector.md § 6, P2: off pixels sit on
  edges). Palette work is not the next lever.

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

# Trapping: what exists, what's missing, plan (2026-12-05)

Owner, 2026-12-05: high priority. This page is the research behind the roadmap section
[Trapping](../roadmap.md#trapping-owner-2026-12-05--high-priority). Items marked *to verify* have not been tried
live yet.

## What trapping is

Plates on a press never register perfectly. Where two inks meet edge to edge (one knocks out the other), a shift of
a fraction of a millimetre shows a white gap of paper, or a dark line where the inks overlap. A trap is a thin
overlap added on purpose: the lighter colour is extended slightly under the darker one. Then a misregistration
shows up as a slightly darker edge, not a white gap. The usual cases:

- **Spread**: the lighter object grows into the darker background.
- **Choke**: the lighter background grows into the darker object, so the object seems to shrink. This is
  the same rule ("lighter goes under darker") applied when the object is the darker one.
- **No trap needed**:
  - Both colours share enough of one process ink, a "process bridge". A common rule of thumb is ≥ ~20 % of the same
    ink in both. The gap then shows that ink, not paper.
  - The object overprints, e.g. 100 % K text and thin lines over colour.
  - The colour meets bare paper.
- **"Lighter" means lower neutral density.** Neutral density is computed from each ink's density, not from how bright
  the colour looks on screen. Yellow is almost always the lighter one. Black is almost always the darker one.
- **Special cases:**
  - Rich black: add a CMY hold-back or keep-away from the edge, so the colour doesn't peek out.
  - Thin type and fine lines: a trap would thicken them visibly, so use a smaller width or overprint them.
  - Gradients and images: use a centreline or sliding trap.
  - Metallic and opaque spot inks: trap the other inks under them.
- **Trap widths:** typical ranges, always to be confirmed with the printer:
  - Sheet-fed offset: ~0.05–0.1 mm (0.15–0.3 pt).
  - Web offset: ~0.1–0.15 mm.
  - Flexo: ~0.1–0.25 mm, depending on press and substrate.
  - Screen printing: ~0.25–0.5 mm.
  - Digital and toner: usually none.
- **In-RIP trapping:** many printers trap in their RIP. Trapping the file as well gives double traps. So the first
  question for the printer is "do you trap?". PDF/X files carry a `/Trapped` key (`True` / `False`) that tells them
  whether the file already has traps.

## What Chandelier has today (0.4, 2026-11-24)

- `path_ops {op: "trap", refs, distance}` (`src/runtime/pathops.jsx`): a spread built as an overprinting stroke of each
  item's own fill, 2 × distance wide, round joins. Text gets an overprinting stroke per character. Items it skips,
  with a warning: gradient or pattern fills, items that are already stroked, items with no fill. Live test in
  `test/live-look.mjs`.
- `preflight` reports `overprint` (info) and `white_overprint` (error).
- The guide (`docs/agent-guide.md`, skill) says to trap the lighter colour into the darker one. The agent picks the
  items and the direction by eye.

**Gaps:**

1. **The agent must find the pairs and the direction itself.** Nothing reports which edges touch, which inks meet
   there, whether there's a process bridge, or which side is lighter.
2. **The stroke goes all the way round.** It overprints onto paper and onto neighbours that don't need a trap. It
   also grows the object on every side. A real trap covers only the shared boundary.
3. **Only spread.** No choke for a light background around a dark object, unless the agent works it out and traps
   the background by hand. Strokes can't be trapped at all.
4. **No black overprint and no rich-black hold-back.** Small 100 % K text that knocks out of colour is the most
   common real defect. Preflight doesn't flag it.
5. **No per-process widths.** The default is 0.25 pt for every process, and nothing asks whether the printer traps
   in-RIP.
6. **No way to look at the traps.** `preview` renders without overprint simulation, so an overprinting trap stroke
   can't be checked visually (*to verify*: whether Illustrator's PNG export honours Overprint Preview).
7. **`/Trapped` in PDF/X exports** is not set or checked (*to verify* what Illustrator writes).
8. **Illustrator's own Trap is unused.** Pathfinder panel → Trap (destructive) and Effect → Pathfinder → Trap (live)
   take height/width, tint reduction, "traps with process colour" and "reverse traps". They work out the direction
   from luminance and apply only on overlaps between the selected objects. *To verify* for scripting:
   - `app.executeMenuCommand("Live Pathfinder Trap")`.
   - The Pathfinder panel command.
   - A LiveEffect XML through `effects {xml}`.
   - Whether either one opens a modal dialog (risk, roadmap W1) and whether its options can be set without it.

## Plan (proposed order)

1. **Spike: script access to Illustrator's Trap.** Try the menu commands and the LiveEffect XML on a scratch
   document. Check whether a dialog appears, whether options can be set, and what the result looks like (separate
   trap objects or an appearance). Decide whether to build on Illustrator's trap, on our own geometry, or both.
   Record quirks in `illustrator-quirks.md`.
2. **Trap analysis in `preflight`.** A new category `trap` covering:
   - Abutting or overlapping flat-colour pairs with no process bridge and no overprint, each with the suggested
     direction (spread or choke, by neutral density) and a width.
   - `black_knockout`: small 100 % K text and lines that knock out of colour.
   - Rich black without a hold-back.

   Scope: paths, compound paths and text. Gradients and images are reported, not trapped.
3. **Automatic traps.** `path_ops {op: "trap", auto: true, refs?, distance?}` (or the whole artboard):
   - Builds per-boundary traps from the analysis: the lighter fill, clipped to a band along the shared edge, set to
     overprint.
   - Puts them on a locked `Traps` layer, so they can be removed or redone in one step.
   - Spreads or chokes by neutral density, and skips process bridges.
   - Keeps the current manual mode for hand picks.
4. **Black and rich black.** An `overprint_black` option (100 % K text and strokes below a size → overprint) and a
   rich-black keep-away.
5. **Process presets.** Trap widths per process (offset sheet/web, flexo, screen, digital = none) in the
   print-products guide and as `distance` presets. The guide tells the agent to ask whether the printer traps in-RIP.
6. **See it.** Overprint simulation in `preview` (or a separations view: one plate at a time), so the agent can check
   the traps, then `/Trapped` set correctly on PDF/X export.
7. **Tests and docs.**
   - Live test with a labelled document: abutting pairs, a process bridge, text over colour, rich black, a spot ink.
   - Unit tests for the neutral-density and bridge rules.
   - Agent guide, skill, plan table, README feature line and its translations.

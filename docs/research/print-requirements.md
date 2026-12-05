# Print requirements beyond trapping: what prepress checks for (2026-12-05)

Owner, 2026-12-05: "discover if there is more like trapping that is required for printing". This page lists what
printers' preflight (PitStop- or Acrobat-style profiles, printer upload checkers) usually rejects or fixes. For each
item it says what Chandelier does today, then the gaps, by priority. The thresholds are common industry rules of
thumb, not one standard: the printer's own figures win.

## Already covered

| Requirement | Where |
|---|---|
| CMYK document, no RGB/Lab objects or images | `preflight` `rgb_in_cmyk` (also linked files) |
| Fonts present; variable fonts named right; text outlined if asked | `missing_font`, `variable_font`, `path_ops outline_text` |
| Image resolution | `low_res` (300 ppi; large format per the print-products guide) |
| Bleed: art to the bleed, bleed in the PDF | `no_bleed`; `export` sets TrimBox and BleedBox |
| Thin lines | `hairline` (< 0.25 pt) |
| Small text | `small_text` (< 5 pt default) |
| White set to overprint (disappears) | `white_overprint` (error) |
| Registration colour used as art | `registration_color` |
| Spot inks listed, plates in use | `inks`, `spot_color` |
| Transparency (flattening risk on PDF/X-1a) | `transparency` (info) |
| Overprint shown as printed; separations | `preview`; `preview {plate}` (2026-12-05) |
| Small black knocking out of colour; small rich black | `black_knockout`, `rich_black`, `path_ops black` (0.8.4) |
| Trapping | `preflight {trap}`, `path_ops trap`, `/Trapped` (0.8.4) |
| PDF/X-4 / X-1a, output intent | `export {preset, output_intent}` |
| Saddle-stitch printer spreads | `export {impose: "saddle"}` (2026-12-05) |
| Crop marks; printer's marks | `artboards {action: "crop_marks"}`; `export {marks: true}` (2026-12-05) |
| Barcodes and QR codes: vector, K, quiet zone, ink and size checked | `barcode` recipe, `preflight` `barcode` (2026-12-05) |
| Die line as a spot `CutContour`, white underprint as a spot `White` | the `print-product` recipe and guide (built, not checked) |

## Gaps

### High: printers reject or remake files for these

1. **Total ink coverage (TAC).** The sum C+M+Y+K above the paper's limit makes ink set-off, slow drying and muddy
   shadows. Typical limits:
   - Coated sheet-fed: 300–330 %
   - Uncoated: 260–280 %
   - Newsprint: 220–240 %
   - Matching profile limits: FOGRA39 330 %, FOGRA51 300 %, PSO Uncoated 300 %, GRACoL 320 %, SWOP 300 %.

   Today the guide states the rule but nothing measures it. For vector fills, strokes, text and gradient stops, it's
   a simple sum. A rich black like `cmyk(75,68,67,90)` = 300 % is the usual offender, and so is RGB black converted
   to CMYK. Images need their pixels read: CMYK JPEG/TIFF or the PDF render. Proposal: `preflight` `ink_limit`, with
   the limit taken from the output intent or `ink_limit: 300`, and a fix through `swatches` / `modify_items`.
2. **Safe area.** Text and logos too close to the trim (a ~1 mm cut tolerance), or on a fold. Today only the guide
   says so. The `print-product` recipe already knows each product's safe margin and folds. Proposal: `preflight`
   `unsafe` checks text and named important items within the safe margin of the trim and across fold lines on the
   "Print guides" layer.
3. **Finishing and special plates.** A die line, white ink, spot UV or varnish, foil, emboss, perforation or score
   must be:
   - a spot swatch (exact name the printer gives),
   - 100 %,
   - set to overprint (so it doesn't knock out the art),
   - usually on its own layer.

   A die line that knocks out leaves a white line on the print. Proposal: `preflight` `special_plate` checks spots
   named like `CutContour|Die|Dieline|Cut|Crease|Score|Perf|White|Varnish|Spot ?UV|Foil|Emboss`: the colour type,
   100 % tint, stroke/fill overprint, and fills on a die line (die lines are strokes only).
4. **Reversed (white or light) small text and thin lines on dark or multi-ink grounds.** Ink spread fills them in,
   and a plate shift fringes them. Typical minimums:
   - Offset: reversed text ≥ 7–8 pt and not light weights; reversed lines ≥ 0.3 pt.
   - Flexo: ≥ 8–10 pt, lines ≥ 0.5 pt.

   `low_contrast` only works in RGB, and `small_text` ignores the background. Proposal: `preflight` `reversed_text`:
   light text (or a stroke) over a ground with ≥ 2 inks or ≥ 80 % total, below a minimum size.
5. **Tints that don't print.**
   - Below ~3–5 % a tint drops out on press, or 10 % in flexo: a "2 % background" disappears.
   - Above ~95 % it fills in: a 97 % tint looks solid.
   - A gradient over a long distance with a small range bands.

   Proposal: `preflight` `tint_limits` on fills, strokes and gradient stops (min / max per process, from the
   print-products table).

### Medium: quality problems the printer may not catch

6. **Greys and black text built from four inks.**
   - Grey text in CMY+K shifts colour and fringes. Text and fine lines should be K only.
   - A grey from CMY without K varies on press. Use K, or a balanced grey.

   Proposal: extend `rich_black` to `four_colour_text` (small text with 3–4 inks).
7. **Spot hygiene.**
   - Spots that differ only by name (`PANTONE 185 C` and `PANTONE 185 CV`, "Pantone 185C") print as two plates.
   - A spot in a job printed CMYK only should become process (`swatches convert` exists).
   - An unused spot still makes an empty plate in some RIPs.

   Proposal: `preflight` `spot_duplicates` (normalised names, close alternates) and a `spot_in_process_job` note when
   the job is marked CMYK-only.
8. **Barcodes and QR codes.**
   - K only (or one dark spot).
   - Not on a red or warm-colour ground (scanners use red light).
   - A quiet zone around them.
   - Minimum size (EAN-13 at 80 % = 29.83 × 20.74 mm incl. quiet zone).

   Not covered. Proposal: a recipe that draws EAN/QR as vectors (QR math in the server), plus a `preflight` check on
   items named `barcode*`.
9. **Transparency with a PDF/X-1a or PDF/X-3 export.** Those versions flatten, so text near transparency can be
   rasterised or stitched. Proposal: `export` warns when the preset is X-1a/X-3 and the document has transparency,
   effects or blends (preflight already counts them).
10. **Images:** CMYK images with an embedded profile different from the output intent, images scaled above ~120 %
    (low effective ppi is covered), and spot channels in PSD/TIFF. *To verify* what Illustrator reports through
    scripting.

### Low: the printer usually adds these

11. **Printer's marks:** registration marks, colour bars, page information, beyond crop marks. Most printers impose
    and add their own; PDF/X files for them should carry none. Only for direct-to-plate jobs; the export could add
    Illustrator's printer's marks through the PDF preset (*to verify* whether `exportForScreens` presets with marks
    keep them).
12. **Separations view:** one plate at a time, to see where each ink goes (a die line on Magenta? white ink
    missing?). Illustrator's Separations Preview panel is not scriptable (*to verify*); a render with every other
    ink hidden by temporarily recolouring is possible but heavy.
13. **Imposition** (n-up sheets, booklet signatures, creep): `batch` grid n-up exists. Signatures and creep are the
    printer's job in almost every workflow.

## Suggested order

1. Total ink coverage.
2. Finishing plates.
3. Reversed small text and lines.
4. Safe area.
5. Tint limits.

These five are cheap: one pass over the colours preflight already walks, plus the safe and fold lines the
`print-product` recipe already draws. They catch what printers most often send back. Then:

6. Four-colour text.
7. Spot duplicates.
8. The barcode recipe.
9. The X-1a transparency warning.

The schema budget (60 957 of 61 000 characters) means the new checks have to share options:
- One `limits {ink, tint_min, tint_max, reversed_pt}` object on `preflight`, with defaults by process.
- Check names in the description without explanations; the explanations go in the guide.
- Make room by shortening another tool's description.

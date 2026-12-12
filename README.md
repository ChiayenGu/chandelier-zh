<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/hero-dark.svg">
    <img alt="Chandelier — light up Illustrator for AI agents" src="docs/assets/brand/hero-light.svg" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-0F1B2D"></a>
  <a href="https://www.npmjs.com/package/chandelier-mcp"><img alt="npm" src="https://img.shields.io/npm/v/chandelier-mcp?color=0F1B2D"></a>
  <img alt="macOS and Windows" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-0F1B2D">
  <img alt="Adobe Illustrator 2025+" src="https://img.shields.io/badge/Illustrator-2025%2B-0F1B2D">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-0F1B2D">
  <a href="https://glama.ai/mcp/servers/acidka/chandelier"><img alt="Chandelier MCP server on Glama" src="https://glama.ai/mcp/servers/acidka/chandelier/badges/score.svg"></a>
  <a href="https://mcpservers.org/servers/acidka/chandelier"><img alt="Listed on mcpservers.org" src="https://mcpservers.org/badge.svg"></a>
  <a href="https://ko-fi.com/acidka"><img alt="Support on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.uk.md">Українська</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="#features"><b>Features</b></a> ·
  <a href="#what-you-can-ask"><b>What you can ask</b></a> ·
  <a href="#tools"><b>Tools</b></a> ·
  <a href="#how-it-works"><b>How it works</b></a> ·
  <a href="#status"><b>Status</b></a>
</p>

**Chandelier** is an [MCP](https://modelcontextprotocol.io) server that lets AI agents — Claude Code, Claude Desktop,
Cursor and other MCP clients — work in **Adobe Illustrator**: build print-ready documents, edit them, look at the
result and export. It keeps **one persistent connection** to Illustrator, so a call costs **~5 ms instead of
~330 ms**, and a whole page is built in **one call**. `scene` turns an image into editable vector shapes (inks,
regions, smooth shared edges, leaves and stems drawn as clean shapes) in one call; new in 0.8: cleaner tracing of JPEG
artwork, close to PerfectVector on its own benchmark (98.81 % vs 99.13 % pixel match, with fewer anchors). Also there: an experimental [panel inside Illustrator](#chandelier-panel-experimental) where you chat with
the agent about what you have selected.

> *Chandelier* is *люстра* in Ukrainian, and «люстра» is what Ukrainian designers call Illustrator. A project that
> hangs over Illustrator and lights it up for AI agents.

<p align="center">
  <img alt="Demo: Claude builds a 12-page 2027 wall calendar in Illustrator through Chandelier, checks it, fixes the title colours and exports a PDF/X-4" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

## Why

Driving Illustrator from an agent used to mean a choice: write ExtendScript files (fast, but blind and fiddly) or
call an MCP server tool by tool (convenient, but hundreds of slow calls). Chandelier is both: typed tools, batches and
a full scripting escape hatch over one fast connection, plus the print features real jobs need.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

Measured with fresh Claude agents on the same jobs (2026-11-22, Illustrator 29.1, Apple M1):

| Job | ExtendScript files | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **Recreate a design from an image** — time | 2.5 min | 5.0 min | **1.2 min** |
| tool calls · input tokens | 16 · 0.81 M | 103 · 3.21 M | **11 · 0.42 M** |
| **12-page calendar from a screenshot** — time | 2.7 min | 21.4 min | **2.0 min** |
| tool calls · input tokens | 17 · 0.94 M | 365 · 13.3 M | **17 · 0.78 M** |
| **Overhead per call** | ~150 ms | ~330 ms | **~5 ms** |

All Chandelier files scored 9–10 of 10 on the quality checklists, with global swatches, paragraph styles and a real
bleed. On the 0.6 build (2026-11-27, one run each) the same jobs took 2.4 min / 0.84 M tokens (design) and 3.4 min /
1.10 M (calendar, the closest match to the reference so far): agents now measure the reference more before they build.
Methods, every run and the caveats (one run per arm for the latest numbers): [benchmarks](docs/research/benchmarks.md).

## Quick start

**Needs:** macOS or Windows 11, Adobe Illustrator 2025 or later, running (tested on 29.1 on macOS and 2027 / 31.0 on
Windows 11 ARM64), and Node.js 22.15 or later for the Claude Code and `npx` routes.

**Claude Code — plugin (recommended):** the MCP server, an Illustrator skill and the `/ai-preview` and `/ai-preflight`
commands.

```
/plugin install chandelier --marketplace acidka/chandelier
```

On Claude Code older than 2.1.275: `/plugin marketplace add acidka/chandelier`, then `/plugin install chandelier@chandelier`.

**Claude Desktop:** download `chandelier-<version>.mcpb` from the [releases](https://github.com/acidka/chandelier/releases)
and open it (or **Settings → Extensions → Install extension**). It brings its own dependencies and runs on Claude
Desktop's built-in Node.

**Any MCP client — server only:**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

On Windows use `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]`: Windows has only `npx.cmd`, no `npx`
executable. The plugin and the Claude Desktop bundle handle this themselves.

**Codex, Cursor and other agents:** the server alone brings the Illustrator skill too — the agent reads it with
`status {guide: "main"}` (the server instructions say so) or as the resources `chandelier://skill/<name>`. Codex
example: `codex mcp add chandelier -- npx -y chandelier-mcp`. For an agent to pick the skill up by itself, copy it into
its skills folder with `npx chandelier-mcp install-skill` (Codex found automatically; `--dir <skills folder>` for
others; run it again after an upgrade — the server says when a copy is out of date).

Chandelier is also listed in the official [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)
as `io.github.acidka/chandelier`, for clients that install servers from it.

Then ask your agent for something (see [what you can ask](#what-you-can-ask)).

<details>
<summary><b>Setup notes</b>: permissions, Node version, smaller tool list, debug log, from source</summary>

- **macOS:** on the first call macOS asks whether your terminal (or app) may control Illustrator. Allow it, or later in
  **System Settings → Privacy & Security → Automation**.
- **Windows:** nothing to allow. Run Illustrator and your MCP client at the same level (both normal, or both "Run as
  administrator"). The first start compiles a small helper (a few seconds); later starts reuse it. Illustrator can't
  save or open files whose path is 260 characters or longer; the server refuses those with a message.
- **Node version:** the plugin and `npx` start the server with the first `node` on your PATH. If that is older than
  22.15 (an old nvm default, for example), the server says so through its `status` tool instead of starting. Install a
  current Node and make it the default (`nvm install 22 && nvm alias default 22`, or `brew install node`), or give the
  full path of a newer `node` as the command, then restart your MCP client.
- **Smaller tool list:** clients that load every tool schema up front can set `CHANDELIER_TOOLS=lean`: the eight tools
  a build uses plus a `tools` tool that lists, explains and calls the rest — about 4.9 k tokens per request instead of
  16.2 k ([benchmarks](docs/research/benchmarks.md#tool-list-size)). A design-from-image run with it scored 10 of 10
  with no extra tool calls ([run](docs/research/benchmarks.md#m2-with-the-lean-tool-profile--2026-11-24-arm-c2-1-run-040)).
  A comma-separated list of tool names works too.
- **Short replies:** every tool result is re-read on each later request, so replies are brief by default. A create
  step lists its first 20 items (2 178 → 271 tokens for 100), `get_items` and `document_info` return a short head, and
  `fields` asks for more ([benchmarks](docs/research/benchmarks.md#reply-size)). `configure {reply: "full"}` or
  `CHANDELIER_REPLY=full` brings back every key.
- **Several Illustrator versions installed:** `CHANDELIER_APP` sends every call to one install — macOS: the app,
  `CHANDELIER_APP="/Applications/Adobe Illustrator 2025/Adobe Illustrator.app"`; Windows: its `Illustrator.exe`.
- **Debug log:** `CHANDELIER_LOG=debug` writes one JSON line per tool call (tool, action, time, result, reply size) to stderr;
  `CHANDELIER_LOG_FILE=/path/to/file` appends them to a file.
- **From source:**

  ```sh
  git clone https://github.com/acidka/chandelier.git && cd chandelier
  npm install && npm run build      # then point your client at node /absolute/path/to/chandelier/dist/index.js
  ```

</details>

## Features

- **Fast.** One long-lived bridge process and a helper runtime loaded into Illustrator once; each call sends only a
  command and its arguments. `batch` runs up to 1 000 tool steps in one round trip.
- **Short build loop.** Create a document, one batch for swatches and styles, one for content, one check
  (`preview {reference, preflight: true}`), one finish (`documents save {export: [...]}`) — about eight
  calls to Illustrator for a page.
- **Full power when tools aren't enough.** `run_script` runs ExtendScript with a helper library (`AIA.text`,
  `AIA.swatch`, `AIA.at(artboard, …)` …), re-runnable `.jsx` builders with arguments, and ready recipes (print
  product, calendar month, labels sheet, business card, style guide, colour chips, scannable EAN-13 / QR codes).
- **It looks at its work.** `preview` returns an image of an artboard, items or a region. Given a reference image, it
  reports how far the content is shifted or scaled and lists each difference — moved (by how much), missing, extra or
  changed — with the items there. It also looks at image and PDF files itself (size, zoom with a coordinate grid,
  colour samples), so agents don't stop to install Python imaging libraries first.
- **Images to vectors.** `scene` reads an image (or a part of it), finds its inks and regions, fits each shared edge
  once and builds stacked, editable shapes with global swatches in one undo step; edits (merge, recolour, drop, text,
  gradients) and a `refine` pass that compares the build with the image. Edges sit on sub-pixel positions, and shapes
  that look like a leaf, stem, capsule, rounded box or handle are drawn as that shape with few anchors. On
  [PerfectVector's public tracer benchmark](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  (8 images, 2026-12-02): 7 399 anchors and 98.81 % pixel match in 0.8, from 19 118 and 96.82 % in 0.6
  (PerfectVector: 7 751, 99.13 %). Meant for organic artwork; layouts and type are still built from measurements.
- **Print-ready.** CMYK documents with real bleed, global process and spot swatches, paragraph and character styles,
  PDF/X-4 export with exact trim and bleed boxes and output intents (FOGRA39, GRACoL…), automatic traps (Illustrator's Trap: spread or
  choke where inks meet) and black overprint, colour conversion. `preflight` checks what matters (RGB in CMYK, missing fonts, overset text, hairlines, low-res images,
  white overprint, small black knocking out of colour, untrapped edges, total ink, die lines and finishing plates, small reversed text, the safe area and folds, tints that don't print…), skips non-printing layers, and can check brand rules (allowed colours, fonts, sizes; contrast).
- **Print products, set up right.** Requirements for 34 products — business cards, postcards, flyers, letterhead,
  booklets, tri- and bi-folds, posters, roll-ups, banners, calendars, stickers, sticker sheets, roll labels, door hangers, table tents, perfect-bound covers: trim, bleed,
  safe area, ppi, folds, page counts — and one call that sets each up: named artboards, non-printing guides (safe area,
  folds, spine, wire-o zone, grommets, hidden base) and a `CutContour` die line, a contour around the art if wanted.
- **Production runs.** `data_merge` fills a template from CSV or JSON (`{{name}}` in any text, swapped photos,
  colours, optional parts) into one artboard per row, n-up sheets, or one PDF/PNG per row. `batch {files}` runs the
  same steps over a folder and saves copies. `swatches {recolor}` snaps every colour to a brand palette, also from an
  `.ase` library. Exports per layer set (with and without the dieline) and screen assets at 1x/2x/3x.
- **Effects and more.** Live, editable effects (drop shadow, glows, round corners, feather, blur, offset, roughen,
  zigzag, transform copies…), symbols, image trace.
- **Safe by design.** Never launches Illustrator unless asked, never touches documents it didn't create or wasn't
  asked to change, removes what a failed call created, retries Illustrator's transient errors, and explains crashes
  and timeouts in plain words (and whether the timed-out call finished).
- **Side by side with you** *(experimental, 0.5)*. The [Chandelier panel](#chandelier-panel-experimental) puts a
  chat inside Illustrator: select something, write "make this red", and the agent changes exactly that; it can also
  watch your selection and wait for you.
- **Agent-friendly.** Compact responses, conventions sent once in the server instructions, errors that say what to do
  next, and two ready prompts: `recreate_design` and `print_export`.

## What you can ask

> Recreate the poster in `poster.png` as an editable CMYK A3 document with a 3 mm bleed, using global swatches and
> paragraph styles, and export a PDF/X-4.

> Make a 2027 wall calendar: 12 A4 landscape pages, Monday first, ISO week numbers, weekends in red.

> Set up a 16-page A5 booklet and a die-cut round sticker for our logo, ready for the print shop.

> Preflight the open document, fix every error, and tell me what you changed.

> Change the brand colour everywhere to `cmyk(100, 60, 0, 10)` and export PNG previews of every artboard.

> Make a certificate for every row of `attendees.csv` and export one PDF per person, named after them.

> Give the product cards a soft drop shadow and rounded corners, then export a PDF/X-4 for a FOGRA39 press.

> Open every `.ai` in `~/jobs/spring`, snap all colours to the swatches in `brand.ase`, and save copies to `~/jobs/out`.

## Tools

36 tools (37 with the panel: `events`); every tool that changes a document can also be a step inside `batch`.

| Group | Tools |
|-------|-------|
| Session and documents | `status` · `configure` · `documents` · `document_info` · `history` |
| Inspect | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| Create | `create_text` · `create_shape` · `create_path` · `place` · `scene` (image → vector shapes) |
| Edit | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| Structure, colour and effects | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| Build | `batch` (also over many files) · `run_script` · `data_merge` · `menu_command` · `symbols` |
| Look, check, output | `preview` · `preflight` · `export` |
| Panel mode only | `events` — what you select and write in the [panel](#chandelier-panel-experimental); answers in the panel |

Coordinates in every tool: `[x, y, w, h]` from the artboard's top-left, y down, in the session's units (pt, mm, in
or px). Full catalogue: [plan § 6](docs/plan.md#6-tool-catalogue); how agents should use them:
[agent guide](docs/agent-guide.md).

## Chandelier panel (experimental)

A panel inside Illustrator, so you and the agent work on the same document side by side. macOS; on Windows it needs
x64 Illustrator (Illustrator on Windows ARM loads only Adobe's own panels).

- **Chat** — write to the agent from Illustrator. With something selected, "make this red" means the selection: the
  agent gets the item ids with your message and changes exactly those. It answers in the panel; a line under the chat
  shows whether it has read your message, is thinking, or is working in Illustrator. Send with the arrow or ⌘/Ctrl+Enter.
- **Image attachments** — click the image button or paste a screenshot into the message box. Preview it before sending and see it again in the conversation history.
- **Sessions / language** — use `+` to start a separate conversation or **Sessions** to continue an earlier one.
  The panel speaks the README's nine languages (Illustrator's language by default; change it under **Status**).
- **Events** — the agent can see what you select, which document is in front and when you save, and wait for you
  ("select the headline and I'll fix it").
- **Wake-up** — with Claude Code [channels](https://code.claude.com/docs/en/channels) (research preview), a message in
  the panel wakes an idle session; no need to ask the agent to listen first.
- **Codex** — with Codex CLI installed, choose Codex in the panel’s Status tab to start the local bridge. Panel messages
  start a Codex run with the current selection and any attached image. [Codex bridge setup](docs/panel-plan.md#codex-bridge).

**Set up** (Claude Code):

1. `npx chandelier-mcp install-panel`, restart Illustrator, then **Window → Extensions → Chandelier**.
2. Add the server in panel mode — pick one:
   - *Listening* (any MCP client): `claude mcp add chandelier-panel -e CHANDELIER_TRANSPORT=panel -- npx -y chandelier-mcp`,
     then tell the agent: "I'll write to you from the Chandelier panel."
   - *Wake-up* (Claude Code channels): add `-e CHANDELIER_CHANNEL=1` to that command and always start Claude Code with
     `claude --dangerously-load-development-channels server:chandelier-panel`. Started without that flag, the session
     doesn't receive panel messages (the panel then keeps showing "waiting for the agent").
3. Write in the panel's **Chat** tab. The **Status** tab shows the connection and lets you pause sharing your selection.

The panel is unsigned, so the installer allows unsigned panels for your user (Adobe's `PlayerDebugMode`);
`npx chandelier-mcp install-panel --uninstall` removes the panel. Without `CHANDELIER_TRANSPORT=panel` nothing
changes. How it was tested and its limits: [panel plan](docs/panel-plan.md).

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

Each tool call becomes one Apple event (macOS) or COM call (Windows) that runs one runtime command; the runtime
reloads itself after Illustrator restarts. In panel mode the same commands go through the panel (~1.6 ms per call,
[benchmarks](docs/research/benchmarks.md#2f-chandelier-panel-05--2026-11-24)),
and the panel pushes what you select and write back to the server. Architecture, decisions with their pros and cons, and the measurements
behind them: [plan](docs/plan.md).

## Status

Current release: **0.8.8** (2026-12-11) on macOS and Windows — npm, MCP Registry, Claude Code plugin and Claude Desktop bundle.

| Release | Date | What it added |
|---------|------|---------------|
| **0.8.8** | 2026-12-11 | The panel in nine languages: Ukrainian, Japanese, Korean, Spanish, Brazilian Portuguese, German and French join English and Simplified Chinese; Illustrator's language is the default. Tab names no longer overlap on a narrow panel. |
| **0.8.7** | 2026-12-11 | Panel (contributed by ChiayenGu, PR #1): follows Illustrator's light or dark skin, Chinese/Japanese/Korean input on Windows, several conversations per document with a Sessions list, image attachments (`events {image}`, `history`, `chat_key`), English and Simplified Chinese. New opt-in `chandelier-mcp codex-bridge`: a panel message starts a Codex CLI run (approvals and sandbox on by default). |
| **0.8.6** | 2026-12-09 | Fixes. `scene`: `rN stroke` on a band with no single centreline no longer makes the region vanish — it stays a fill and the reply says why (#43). A smaller tool list (62.4 → 61.7 KB per request: schema keywords that allow anything are left out). Recreate guide: text on a circle from a three-point baseline fit, `colors` on a part crop, refine rebuilds only when it fixed something. |
| **0.8.5** | 2026-12-05 | More print checks. `preflight`: total ink (`ink_limit`), finishing plates (`special_plate`: die lines, white, varnish, foil as overprinting 100 % spots; `modify_items {overprint}` fixes them), reversed small text and thin lines, text and logos in the safe area or on a fold (`unsafe`), tints that drop out or print solid (`tint`), small text and greys in several inks (`multi_ink`), one ink under two spot names (`spot_duplicate`), linked CMYK images made for another press profile (`image_profile`), barcodes in the wrong ink or too small (`barcode`); limits per printing process in the print-products guide. `barcode` recipe: EAN-13, UPC-A and QR as vectors in K with a quiet zone (read back by a scanner in the tests). `export`: printer's marks (`marks`), saddle-stitch printer spreads (`impose: "saddle"`), a warning when PDF/X-1a or X-3 would flatten transparency. `preview {plate}`: separations with ink coverage. Fixes #42: since 0.8.4 placed images in CMYK documents skipped the resolution, link and RGB checks |
| **0.8.4** | 2026-12-05 | Print trapping. `path_ops {op: "trap"}` runs Illustrator's own Trap on a copy of the art and puts the bands on a "Traps" layer: only where inks meet, spread or choke chosen by lightness, none for inks that share a colour, overprinting items, white or paper; text stays live, a re-run replaces them (the old overprinting-stroke spread is `trap_stroke`). `path_ops {op: "black"}` sets small 100 K text and strokes to overprint and puts a keep-away under light items inside rich black. `preflight` gains `black_knockout`, `rich_black` and, with `trap: true`, untrapped edges; a PDF export of a trapped document is marked `/Trapped True`. Trap widths per printing process in the print-products guide |
| **0.8.3** | 2026-12-05 | The `calendar-month` recipe names its paragraph styles by size and any non-default font or colour, so a calendar with a colour per month keeps each month's colour (#41; before, every month took the last one's). The README opens with a demo GIF: an agent builds a 12-page wall calendar, checks it, fixes what it finds and exports a PDF/X-4 |
| **0.8.2** | 2026-12-03 | Fixes from the recreate suite's last runs: `preview {region, reference, sample}` reads samples outside the region too (#39); `differences` no longer calls a part in place "shifted" when it only resembles a neighbour (#40). Recreate guide: screenshots that show the bleed, small flat JPEG logos constructed instead of traced, black JPEG text is K100, gradient wordmarks outlined, font substitutes for rendered mockups, tracked and small text sized by width, print products take their specs from the print-products guide |
| **0.8.1** | 2026-12-03 | Six more print products (34 in all): door hangers with a die-cut hole, table tents, perfect-bound covers with the spine from the page count; the guide says how to use a printer's die for boxes and folders. Fixes from a field test of print products with fresh agents: a PDF export holds every artboard unless `artboards` is given, so two-sided and multi-page jobs no longer come out as one page (#36); a missing font's error names installed families to pick from, and `preflight` warns about variable fonts before the export (#37); `status {guide}` accepts a name without `.md` or the start of one guide's name (`"print"`). Also: `run_script` works on documents the session opened or saved (#38); `batch {results: "errors"}` keeps read steps' data; the recreate guide learned from three more suite runs (all rated perfect) |
| **0.8.0** | 2026-12-03 | Cleaner `scene` tracing: JPEG fringe strips and stray dark inks dissolve into their neighbours, thin lines and stems stay whole, small dots (holes, highlights) are kept at their size, edges fit by contrast with a wider sub-pixel search, hidden joints are smoothed and covered copies cut. PerfectVector's 8-image benchmark: anchors 8 324 → 7 399, match 98.04 → 98.81 %, visible defects 3 505 → 1 819 (theirs: 7 751, 99.13 %, 652). New edits `drop in\|out circle cx cy r`, `drop out x y w h`, `drop < % fill none`; the summary hints at text boxes; fix: an out-of-memory crash fitting some shapes. Print products: requirements for 28 products (cards, booklets and folds, posters, roll-ups, banners, calendars, stickers and labels) in the guide `print-products`, and the `print-product` recipe that sets each up (named artboards, non-printing guides, folds, `CutContour` die line). README in 8 more languages |
| **0.7.3** | 2026-12-01 | Protects unsaved work from Illustrator crashes (bug #33): `run_script` refuses a document with unsaved changes it did not make (`unsaved_ok: true` overrides); `status` shows how long Illustrator has been taking scripts, and after 4 h or 1 000 calls replies suggest saving and `status {restart}` |
| **0.7.2** | 2026-12-01 | The Illustrator skill for Codex, Cursor and other MCP clients: `status {guide}` and the resources `chandelier://skill/…` serve it with no plugin, `npx chandelier-mcp install-skill` copies it into an agent's skills folder (Codex found automatically), and the server says when an installed copy is out of date |
| **0.7.1** | 2026-11-30 | Fixes: `run_script` refuses code that reads a style's attributes (crashes Illustrator, bug #33) and `styles list` samples a paragraph style from a text using it instead; `scene build` works with long layer names and cleans up after a failed build (#32); `scene analyze {overlay: false}` sends no image (#31) |
| **0.7.0** | 2026-11-29 | Cleaner `scene` vectors: edges on sub-pixel positions, one shape per ink, smoother curve joints, and shape models (leaf, quad, band, capsule, rounded box, knob, stroke; a piece cut at its necks drawn as one joined outline). On PerfectVector's 8-image benchmark: anchors 19 118 → 8 324, match 96.82 → 98.04 %. Soft-shaded artwork is cut along its creases with one gradient per piece; analysis runs on up to 8 cores (as fast as before the models); fix: `scene build` of large scenes |

<details>
<summary>Earlier releases (0.6.2 and before)</summary>

| Release | Date | What it added |
|---------|------|---------------|
| **0.6.2** | 2026-11-27 | Documentation: a `CHANGELOG.md`, a shorter roadmap of what's open, the README and plan brought up to 0.6 (`scene`, 36 tools, the 0.6 benchmark runs); no code changes |
| **0.6.1** | 2026-11-27 | `scene` analyze: small parts of their own colour keep it (lips, buttons), a `crop` is read with a margin so shapes crossing its edge stay whole, a size `drop` names the detail it took, ~10 % faster on flat art; calls go to the document you work in even if another window was brought to the front; large `preview` replies no longer drop the connection; bugs #28–#30 |
| **0.6.0** | 2026-11-27 | `scene` tool: an image turned into an editable vector scene (inks, regions, smooth shared edges, one undo step); smaller replies by default; fewer turns (several zooms per `preview`, `run_script {recipe: "help"}`, units in replies, unknown arguments refused with a hint); curve fitting with matched joints, forced anchors and ends on other curves; `preflight {artboard}`; `CHANDELIER_APP` for one of several installed Illustrators; the recreate guide split per kind of job; bugs #16–#26 |

</details>

Every release and the dated log of changes: [CHANGELOG](CHANGELOG.md). What's open and next: [roadmap](docs/roadmap.md).

## Documentation

| | |
|---|---|
| [Agent guide](docs/agent-guide.md) | How an agent should build, check and export with Chandelier |
| [Plan](docs/plan.md) | Goals, architecture, decisions with pros and cons, tool catalogue, risks |
| [Roadmap](docs/roadmap.md) | What's open and next; finished phases and milestones |
| [Changelog](CHANGELOG.md) | Every release and the dated log of changes |
| [Panel plan](docs/panel-plan.md) | The Chandelier panel: design, protocol, live trials, limits |
| [Benchmarks](docs/research/benchmarks.md) | Every measurement, method and run |
| [Illustrator quirks](docs/research/illustrator-quirks.md) | Known Illustrator failures and how Chandelier handles them |
| [All docs](docs/README.md) | The full index |

## Develop

```sh
npm test            # unit tests, no Illustrator needed
npm run lint:jsx    # ES3 lint of the ExtendScript runtime
npm run typecheck
npm run test:live   # live suites: need Illustrator running; work only in documents they create
npm run bench       # micro benchmark (ExtendScript files / ie3 MCP / Chandelier)
npm run build:mcpb  # Claude Desktop bundle in build/
node scripts/cep/install.mjs --link --debug        # the panel from this checkout (DevTools on :8098)
CHANDELIER_TRANSPORT=panel npm run test:live       # the live suites through the panel
claude plugin validate plugin   # the Claude Code plugin (plugin/) and its marketplace (.claude-plugin/)
```

Rules for contributors and coding agents: [AGENTS.md](AGENTS.md).

## Contributors

Thanks to [ChiayenGu](https://github.com/ChiayenGu) for the panel redesign, sessions, image attachments, CJK input, light/dark skin,
Simplified Chinese and the Codex bridge ([#1](https://github.com/acidka/chandelier/pull/1)).

## Support

Chandelier is free and open source, built in spare time. If it saves you time in Illustrator, you can buy me a
coffee on Ko-fi:

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

## Licence

Code: [MIT](LICENSE). The logo and hero images are not covered by the MIT licence: see [brand](docs/brand.md#licence).
Adobe and Illustrator are trademarks of Adobe Inc.; this project is not affiliated with or endorsed by Adobe.

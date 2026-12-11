# Rules for agents working in this repo

## What this is
**Chandelier** (люстра — Ukrainian slang for Illustrator): an MCP server that drives Adobe Illustrator fast: a persistent bridge (JXA `src/bridge/bridge-mac.js` on macOS, PowerShell/COM `src/bridge/bridge-win.ps1` on Windows, picked in `src/platform.ts`), an
ExtendScript runtime loaded once into Illustrator (`src/runtime/core.jsx` + one module per tool family, sent as one source; `$.global.AIA`), ready builders in `src/recipes/` (`run_script {recipe}`), and a
TypeScript MCP server (`src/`, built to `dist/`), an experimental CEP panel for events and chat (`src/cep/`, opt-in `CHANDELIER_TRANSPORT=panel`; `codex-bridge`
runs Codex CLI on panel messages, `src/codex-bridge.ts`), packaged for npm (`chandelier-mcp`), as a Claude Code plugin
(`plugin/`) and as a Claude Desktop bundle (`scripts/build-mcpb.mjs`). Plan and decisions: `docs/plan.md`. Open work: `docs/roadmap.md`. History: `CHANGELOG.md`.

## Commands
Use Node ≥ 22.15 (if `node` on your PATH is older, run a newer one by its full path).

```sh
npm run build       # tsc + copy bridge/runtime into dist/
npm test            # unit tests (no Illustrator needed)
npm run lint:jsx    # ES3 lint of the runtime and the recipes
npm run typecheck
npm run test:live   # needs a running Illustrator; works only in a document it creates
npm run test:codex-bridge  # after npm run build; fake panel and Codex process, no Illustrator needed
node test/live-layout.mjs         # multi-artboard spacing/bleed, batch step artboard, AIA.at, non-printing renders
node test/live-finish.mjs         # documents new {units}, preview {more, preflight, info}, documents save {export, close}
node test/live-release.mjs        # 0.1: preview region from an artboard, SVG clipped to the artboard, low_contrast (also in test:live)
node test/live-bugs-1127.mjs      # bugs #16-#26: step frames + note, preview frame/grid, preflight scope, layers, gradients, issueItems
node test/live-look.mjs           # 0.4: effects, trap_stroke, convert, output intent, preview differences (ONLY=effects|print|diff)
node test/live-trap.mjs           # trapping: preflight {trap}, black_knockout, rich_black, path_ops trap → Traps layer (SHOW=1)
node test/live-print-checks.mjs   # print checks: ink_limit, special_plate + modify_items overprint, reversed, unsafe, tint, multi_ink, spot_duplicate, X-1a warning, image_profile, export marks (SHOW=1)
node test/live-barcode.mjs         # barcode recipe: QR/EAN/UPC drawn, PNG export read back by Apple Vision; preflight barcode
node test/live-plates.mjs          # preview {plate}: separations (overprint kept, spot as process), coverage (SHOW=1)
node test/live-impose.mjs          # export {impose: "saddle", marks}: 8-page booklet → 4 sheet sides (SHOW=1)
node test/live-production.mjs     # 0.3: data_merge, batch {files}, swatches recolor/import (temp files only)
node test/live-print-products.mjs # print-product recipe: cards, booklet ×4, tri-fold, calendar, banner 1:10, contour sticker, sheet
node test/live-restart.mjs        # quits (Windows: kills mid-call) + relaunches Illustrator (refuses if documents are open)
node test/live-safe-restart.mjs   # status {restart}: refused while unsaved, else relaunch + reopen (refuses if documents are open)
node test/verify-assumptions.mjs  # uuid / undo / 5 000-object scan checks (roadmap 1.6)
npm run bench       # micro benchmark A/B/C
npm run build:mcpb  # Claude Desktop bundle → build/chandelier-<version>.mcpb
scripts/windows/make-x86-vm.sh <iso>  # on the Mac: unattended Windows 10 x64 VM (Parallels x86 emulation) for live tests
scripts/windows/connect-vm.sh     # on the Mac, once: Parallels VM → SSH for the agent (key in tmp/windows-vm/; runs setup-vm.ps1 in the VM)
ssh -F tmp/windows-vm/ssh_config win  # into the Windows VM (docs/windows-plan.md § 11)
node test/live-w1-bridge.mjs      # Windows, desktop session (run-interactive.ps1): bridge latency, script size, Unicode, errors (W1)
node test/live-w1-activate.mjs    # Windows, desktop session: save/export with Illustrator in the background (W1)
node test/live-activate-mac.mjs   # macOS: save/export with another app in front (A10); shows which calls bring Illustrator up
node test/live-working-doc.mjs    # macOS: the user switches documents between calls → the next call goes back to the working one
scripts/windows/run-interactive.ps1  # over SSH: run a command in the VM's desktop session (live tests need it)
node test/live-scene.mjs           # scene tool: analyze → build → undo/redo → rebuild with hand work → refine → part crop (own document); REPLY=brief for the default reply mode
node bench/scene-bench.mjs <image>  # scene timings and payload; bench/scene-headroom.mjs <image> [crop] [roi]: error per pipeline stage
claude plugin validate plugin     # Claude Code plugin (plugin/: manifest, skill, commands); marketplace in .claude-plugin/
node scripts/schema-size.mjs      # size of the tool list agents re-read on every request (budget: unit test)
node scripts/reply-size.mjs       # reply sizes, configure reply "full" vs "brief" (after npm run build; exit 1 if a brief shape drifts)
node dist/index.js install-skill --dir <p>  # copy the Illustrator skill into an agent's skills folder (Codex by default; --uninstall)
node scripts/cep/install.mjs --link  # dev-install the Chandelier panel (CEP) into Illustrator; --debug (DevTools :8098), --uninstall (docs/panel-plan.md)
CHANDELIER_TRANSPORT=panel npm run test:live  # the live suite through the panel (open Window > Extensions > Chandelier first)
claude --dangerously-load-development-channels server:<name>  # with CHANDELIER_CHANNEL=1 on that server: panel chat wakes the session (docs/panel-plan.md)
```

## Rules
- **Docs are always current.** Any change to design, tools or process updates the docs in the same commit
  (tick or remove the roadmap item, add a row at the end of the development log in `CHANGELOG.md`, keep tool tables
  in `docs/plan.md` true). A release adds a row to the releases table in `CHANGELOG.md` and in the README's status.
- **Release order.** Bump every manifest (package.json, `src/version.ts`, plugin.json, marketplace.json, server.json,
  the panel manifest) and the exact version in `plugin/launch.mjs` (unit test `release-meta`), push `develop`, then
 push the tag `vX.Y.Z` on the release commit: `.github/workflows/release.yml` checks the tag against the manifests,
 tests, publishes to npm (trusted publishing, no token), creates the GitHub release with the `.mcpb` (notes:
 `scripts/release-notes.mjs`, the CHANGELOG row), publishes GitHub Packages and the MCP Registry, and only then
 fast-forwards `main` to the tag — npm has the version **before** `main` does, since the plugin on `main` starts that
 exact version. By hand (fallback): the owner publishes to npm, then push `main`, tag, GitHub release with the `.mcpb`
 (that runs `github-packages.yml`), `mcp-publisher publish`.
- **The README is the project's face.** When status, numbers, tools or install steps change, update it too; every
  number in it comes from `docs/research/benchmarks.md`.
  Its translations (`README.<lang>.md`: uk, zh-CN, ja, ko, es, pt-BR, de, fr) follow it in the same commit: intro,
  why, quick start, features, examples, tools, panel, how it works, the status line (setup notes, panel set-up and
  release history link to the English README). Unit test `readme-translations`: release, badges, images, anchors.
- **Client files never enter git.** Real jobs, their reference images and outputs live in the git-ignored `tmp/`;
  docs describe them without client names, text or images.
- **Runtime is ES3.** `var` only; no arrows, `let/const`, template strings, trailing commas, `Array#map/forEach/indexOf`,
  `JSON`, `Object.keys`, `String#trim`; bracket nested `?:` (quirk B9). `npm run lint:jsx` must pass.
  Runtime regexes stay ASCII-only (B6); keep the runtime file ASCII (escape as `\uXXXX`).
- **Never read `ParagraphStyle.characterAttributes`** (crashes Illustrator, B1). Write a style's paragraph attributes
  only through the style held in a variable (`var st = …getByName(n); st.paragraphAttributes.x = v`, C24).
- Don't name runtime options `reflect`, `watch`, `unwatch` or `toSource`: every ExtendScript object already has them (C13).
- **Never touch documents you didn't create** in tests or benchmarks; close scratch documents without saving.
- Never auto-launch Illustrator (only `status {launch:true}`).
- Coordinates in every tool: artboard top-left origin, y grows down, session `units` (see `docs/plan.md` D5).
- Measurements in docs carry a date and environment (Illustrator version, macOS, Node).
- **Every artboard of a benchmark or test document is labelled** (reference, baseline, each run or arm): a point
  text just above it on a locked, non-printing layer "Version labels" — run · method · time · tool uses · tokens · rmse,
  plus the owner's verdict once given; a provisional "· running" label when the artboard is added
  ([recreate-testing.md](docs/recreate-testing.md) step 2).

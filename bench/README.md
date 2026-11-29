# Benchmarks

Compares (A) ExtendScript files via `osascript`, (B) `ie3jp/illustrator-mcp-server`, (C) this project.
Methodology, results and targets: [docs/research/benchmarks.md](../docs/research/benchmarks.md).

**Label every artboard** of a benchmark document (one per arm or run, the reference too): a point text above it on the
locked, non-printing layer "Version labels" — run · method · time · tool uses · tokens · rmse (+ the owner's verdict);
see [recreate-testing.md](../docs/recreate-testing.md) step 2.

| File | Purpose |
|------|---------|
| `micro.mjs` | Per-call latency and bulk-creation benchmark on a scratch document (closed without saving) |
| `runners.mjs` | The three runners behind one interface |
| `macro-metrics.mjs` | Agent-level metrics (time, calls, tokens, errors) from a Claude Code session transcript |
| `scenarios/` | Macro scenarios: prompt, reference image, quality checklist (`design-from-image.md` = M2, recreate design by image; `calendar.md` = 12-month calendar) |
| `compare-m2.sh` | M2: side-by-side and diff images + pixel RMSE of a run's PNG vs the reference |
| `score-calendar.mjs` | Calendar: checks K1, K2, K9, K10 automatically and saves January / July / December previews for the visual checks |
| `scene-bench.mjs` | `scene` analyze timings and sizes per image, offline (no Illustrator) |
| `pv-fetch.sh`, `pv-bench.mjs`, `pv-svg.mjs` | PerfectVector's public tracer benchmark (8 images): download into `tmp/perfectvector/`, score `scene` (offline SVG, or Illustrator exports with `--svg`) with their renderer (resvg) and metrics; `--check` reproduces their figures — [perfectvector.md](../docs/research/perfectvector.md) |
| `shape-models.mjs` | Shape models: `scene` with models off (old flow) vs on (new flow) on the bakery wheat and pin, against the clean original; close-ups in `tmp/shape-models/` — [perfectvector.md](../docs/research/perfectvector.md) |
| `scene-headroom.mjs` | `scene`: rmse after each pipeline stage, whole image or a crop — where quality is lost |
| `results/` | Saved reports (`<local timestamp>-micro.md/.json`), M2 and calendar runs (`m2/`, `calendar/`: prompt, PNGs, metrics; the `.ai` files are not committed) |

```sh
node bench/micro.mjs [--n=20] [--bulk=100] [--only=A,B,C,M] [--ie3=…/dist/index.js]   # M = full Chandelier MCP server (npm run build first)
node bench/macro-metrics.mjs <session.jsonl> [--since=ISO] [--until=ISO] [--label=name] [--json]
node bench/score-calendar.mjs <run folder>          # e.g. bench/results/calendar/C2v6-2 (npm run build first)
node bench/scene-bench.mjs <image> [more…] [--max 1000]
node bench/scene-headroom.mjs <image> [crop] [roi]
node bench/shape-models.mjs [--out dir] [--tried]   # needs pv-fetch.sh data
bench/pv-fetch.sh && node bench/pv-bench.mjs [ids…] [--colors 16] [--detail normal] [--svg dir] [--check] [--no-models]
```

Needs Node ≥ 22.15; `micro.mjs` and `score-calendar.mjs` need a running Illustrator, the `scene-*` scripts don't. Arm B needs the ie3 server built at `../illustrator-mcp-server/dist/index.js`
(or `--ie3=`).

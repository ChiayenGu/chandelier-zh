#!/bin/sh
# Downloads PerfectVector's public tracer benchmark (perfectvector.com/vtracer-alternative, tested 2026-11-17) into the
# git-ignored tmp/perfectvector/: figures.json + sweeps, the clean originals, and per sample the JPEG input and the
# PerfectVector / VTracer SVGs. Their images stay out of git. Then: node bench/pv-bench.mjs
set -e
cd "$(dirname "$0")/.."
B=https://perfectvector.com/benchmarks/open-source-tracers
D=tmp/perfectvector
mkdir -p "$D/dl"
for f in figures.json vtracer-sweep.json potrace-sweep.json clean-originals.zip; do curl -fsSL -o "$D/dl/$f" "$B/$f"; done
unzip -o -q "$D/dl/clean-originals.zip" -d "$D/originals"
for s in coffee-icon bakery-badge wordmark weather-icons fox-mascot lighthouse-scene still-life lemon-lineart; do
  mkdir -p "$D/bench/$s"
  for f in input.jpg perfectvector.svg vtracer-tuned.svg vtracer.svg; do curl -fsSL -o "$D/bench/$s/$f" "$B/$s/$f"; done
  cp "$D/originals/clean-originals/$s.png" "$D/bench/$s/clean.png"
done
shasum -a 256 "$D/dl/clean-originals.zip"   # figures.json: 77487a84…d7533

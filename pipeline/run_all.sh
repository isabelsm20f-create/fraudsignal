#!/usr/bin/env bash
# Reproduce every published data file from public sources (~5 minutes, ~0.5 GB temporary disk).
# Usage: bash pipeline/run_all.sh            (downloads, builds in build/staging, validates, publishes to docs/)
#        KEEP_RAW=1 bash pipeline/run_all.sh  (keeps data_raw/ for further exploration)
# Since Phase 6 this is a thin wrapper around pipeline/update.py, which runs steps 10-50 and 90 into a
# staging folder and replaces docs/ only if every validation and comparison check passes.
set -euo pipefail
cd "$(dirname "$0")/.."
PY=.venv/bin/python
[ -x "$PY" ] || { python3 -m venv .venv && .venv/bin/pip install -q -r pipeline/requirements.txt; }
args="--force --trigger run_all"
[ "${KEEP_RAW:-0}" = "1" ] && args="$args --keep-raw"
$PY pipeline/update.py $args

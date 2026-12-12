#!/usr/bin/env bash
# Reproduce every published data file from public sources (~5 minutes, ~0.5 GB temporary disk).
# Usage: bash pipeline/run_all.sh            (downloads, builds, validates, then deletes raw files)
#        KEEP_RAW=1 bash pipeline/run_all.sh  (keeps data_raw/ for further exploration)
set -euo pipefail
cd "$(dirname "$0")/.."
PY=.venv/bin/python
[ -x "$PY" ] || { python3 -m venv .venv && .venv/bin/pip install -q -r pipeline/requirements.txt; }
$PY pipeline/10_cfpb_extract.py
$PY pipeline/20_cfpb_aggregate.py
$PY pipeline/30_census.py
$PY pipeline/40_indicators.py
$PY pipeline/50_model_tables.py
$PY pipeline/90_validate.py          # exits non-zero if any check fails, so cleanup is skipped
[ "${KEEP_RAW:-0}" = "1" ] || $PY pipeline/99_cleanup.py

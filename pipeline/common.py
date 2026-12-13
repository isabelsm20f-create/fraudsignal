"""Shared paths and constants for the FraudSignal pipeline."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data_raw"            # gitignored, temporary
# Published, compact Parquet (served by GitHub Pages with the site). The automatic update (pipeline/update.py)
# points FRAUDSIGNAL_DATA_DIR / FRAUDSIGNAL_VALID_DIR at a staging folder so a failed run never touches docs/.
DATA = Path(os.environ.get("FRAUDSIGNAL_DATA_DIR") or ROOT / "docs")
REF = ROOT / "reference"           # hand-curated CSVs (reviewed)
VALID = Path(os.environ.get("FRAUDSIGNAL_VALID_DIR") or ROOT / "validation")   # validation reports

CFPB_ZIP_URL = "https://files.consumerfinance.gov/ccdb/complaints.csv.zip"
CFPB_API = "https://www.consumerfinance.gov/data-research/consumer-complaints/search/api/v1/"
# CFPB's bot filter rejects Python's default HTTP client but accepts curl.
USER_AGENT = "Mozilla/5.0 (FraudSignal academic research project)"

CFPB_ZIP = RAW / "complaints.csv.zip"
CFPB_SLIM = RAW / "cfpb_slim.parquet"   # temporary intermediate (deleted after validation)

# Analysis window for comparable fraud classification (CFPB issue taxonomy changed April 2017)
ANALYSIS_START = "2018-01-01"

PARQUET_OPTS = "(FORMAT parquet, COMPRESSION zstd)"


def ensure_dirs():
    for d in (RAW, DATA, REF, VALID):
        d.mkdir(parents=True, exist_ok=True)

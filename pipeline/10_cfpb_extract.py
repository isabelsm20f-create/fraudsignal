"""Step 10 — Download the CFPB bulk file and stream it into a slim temporary Parquet.

Why streaming: the zip is ~377 MB but the CSV inside is ~6 GB. Instead of extracting it,
`unzip -p` writes the CSV to a named pipe that DuckDB reads directly, so the 6 GB file never
touches the disk. Only the columns needed for aggregation are kept (ZIP codes and
free-text company responses are dropped).

Usage:  .venv/bin/python pipeline/10_cfpb_extract.py [--skip-download]
"""
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).parent))
from common import CFPB_SLIM, CFPB_ZIP, CFPB_ZIP_URL, RAW, USER_AGENT, ensure_dirs  # noqa: E402

COLUMNS = {
    "Date received": "DATE",
    "Product": "VARCHAR",
    "Sub-product": "VARCHAR",
    "Issue": "VARCHAR",
    "Sub-issue": "VARCHAR",
    "Company public response": "VARCHAR",
    "Company": "VARCHAR",
    "State": "VARCHAR",
    "ZIP code": "VARCHAR",
    "Tags": "VARCHAR",
    "Submitted via": "VARCHAR",
    "Date sent to company": "DATE",
    "Company response to consumer": "VARCHAR",
    "Timely response?": "VARCHAR",
    "Complaint ID": "BIGINT",
}


def download():
    print(f"Downloading {CFPB_ZIP_URL} ...")
    subprocess.run(
        ["curl", "-sS", "-L", "--fail", "--retry", "4", "--retry-delay", "30", "--retry-all-errors",
         "-A", USER_AGENT, "-o", str(CFPB_ZIP),
         "-D", str(RAW / "complaints.headers.txt"), CFPB_ZIP_URL],
        check=True,
    )


def check_header():
    """The CSV is read by position (auto_detect off), so a renamed, added or reordered column would silently
    shift values into the wrong fields. Stop instead: the column list below must match the file exactly."""
    out = subprocess.run(f"unzip -p '{CFPB_ZIP}' complaints.csv | head -1", shell=True,
                         capture_output=True, text=True)
    header = next(iter(__import__("csv").reader([out.stdout.strip().lstrip("\ufeff")])), [])
    if header != list(COLUMNS):
        raise SystemExit("CFPB schema changed: the bulk file's columns no longer match the expected list.\n"
                         f"  expected: {list(COLUMNS)}\n  found:    {header}")
    print(f"Header check: {len(header)} columns as expected")


def main():
    ensure_dirs()
    if "--skip-download" not in sys.argv or not CFPB_ZIP.exists():
        download()
    print(f"Zip size: {CFPB_ZIP.stat().st_size/1e6:.1f} MB")
    check_header()

    cols_sql = "{" + ", ".join(f"'{k}': '{v}'" for k, v in COLUMNS.items()) + "}"
    with tempfile.TemporaryDirectory() as tmp:
        fifo = os.path.join(tmp, "complaints.csv")
        os.mkfifo(fifo)
        unz = subprocess.Popen(f"unzip -p '{CFPB_ZIP}' complaints.csv > '{fifo}'", shell=True)
        t0 = time.time()
        con = duckdb.connect()
        con.execute("SET preserve_insertion_order = false")
        con.execute(f"""
            COPY (
              SELECT
                "Date received"                AS date_received,
                "Product"                      AS product,
                "Sub-product"                  AS sub_product,
                "Issue"                        AS issue,
                "Sub-issue"                    AS sub_issue,
                "Company"                      AS company,
                upper(trim("State"))           AS state,
                "Tags"                         AS tags,
                "Submitted via"                AS submitted_via,
                "Date sent to company"         AS date_sent_to_company,
                "Company response to consumer" AS company_response,
                "Timely response?" = 'Yes'     AS timely_response,
                "Complaint ID"                 AS complaint_id
              FROM read_csv('{fifo}', header=true, auto_detect=false, columns={cols_sql},
                            quote='"', escape='"', dateformat='%Y-%m-%d', max_line_size=10000000)
            ) TO '{CFPB_SLIM}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 500000)
        """)
        unz.wait()
        if unz.returncode != 0:
            raise SystemExit(f"unzip failed with code {unz.returncode}")
    n = con.execute(f"SELECT count(*) FROM '{CFPB_SLIM}'").fetchone()[0]
    print(f"Wrote {CFPB_SLIM.name}: {n:,} rows, {CFPB_SLIM.stat().st_size/1e6:.1f} MB "
          f"in {time.time()-t0:.0f}s")


if __name__ == "__main__":
    main()

"""Step 30 — US Census Bureau state population estimates (denominators for per-capita rates).

Sources (public domain, U.S. Census Bureau Population Estimates Program):
  2010-2019: Vintage 2020 intercensal-era file  nst-est2020-alldata.csv
  2020-2025: Vintage 2025 file                  NST-EST2025-ALLDATA.csv
Output: docs/state_population.parquet  (state x year, 50 states + DC + PR where available)

Note: two vintages are stitched at 2020 (each year comes from the newest vintage that covers it).
Years after 2025 have no estimate yet, so their per-capita rates reuse the 2025 population (flagged in
the output as is_carried_forward). The carry-forward runs to the latest year in the CFPB snapshot, so the
weekly update keeps working after a new calendar year starts. A newer Census vintage is not adopted
automatically (it revises earlier years): pipeline/update.py reports when one is published.
"""
import json
import subprocess
import sys
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).parent))
from common import DATA, RAW, USER_AGENT, ensure_dirs  # noqa: E402

LATEST_ESTIMATE_YEAR = 2025

FILES = {
    "nst-est2020-alldata.csv": ("https://www2.census.gov/programs-surveys/popest/datasets/2010-2020/state/totals/nst-est2020-alldata.csv", range(2010, 2020)),
    "NST-EST2025-ALLDATA.csv": ("https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/state/totals/NST-EST2025-ALLDATA.csv", range(2020, 2026)),
}

FIPS_TO_USPS = {
    "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC",
    "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY",
    "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT",
    "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH",
    "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT",
    "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY", "72": "PR",
}


def main():
    ensure_dirs()
    out_dir = RAW / "census"
    out_dir.mkdir(exist_ok=True)
    con = duckdb.connect()
    con.execute("CREATE TABLE fips(fips VARCHAR, state VARCHAR)")
    con.executemany("INSERT INTO fips VALUES (?, ?)", list(FIPS_TO_USPS.items()))
    parts = []
    for fname, (url, years) in FILES.items():
        dest = out_dir / fname
        if not dest.exists():
            subprocess.run(["curl", "-sS", "-L", "--fail", "-A", USER_AGENT, "-o", str(dest), url], check=True)
        cols = ", ".join(f"POPESTIMATE{y}" for y in years)
        con.execute(f"""
          CREATE OR REPLACE TABLE t_{years.start} AS
          SELECT lpad(CAST(STATE AS VARCHAR), 2, '0') AS fips, NAME AS state_name, {cols}
          FROM read_csv('{dest}', header=true, all_varchar=false)
          WHERE CAST(SUMLEV AS INT) = 40
        """)
        parts.append(f"""
          SELECT fips, state_name, CAST(regexp_extract(col, '(\\d{{4}})', 1) AS INT) AS year,
                 CAST(pop AS BIGINT) AS population, '{fname}' AS source_file
          FROM (UNPIVOT t_{years.start} ON {cols} INTO NAME col VALUE pop)
        """)
    con.execute(f"""
      CREATE TABLE pop AS
      SELECT f.state, p.state_name, p.year, p.population, p.source_file, false AS is_carried_forward
      FROM ({' UNION ALL '.join(parts)}) p JOIN fips f USING (fips)
    """)
    # carry the latest estimate forward (flagged) to every later year in the CFPB snapshot
    meta = json.loads((DATA / "cfpb_snapshot.json").read_text())
    last_year = max(int(meta["date_received_max"][:4]), LATEST_ESTIMATE_YEAR + 1)
    for y in range(LATEST_ESTIMATE_YEAR + 1, last_year + 1):
        con.execute(f"""INSERT INTO pop SELECT state, state_name, {y}, population, source_file, true
                        FROM pop WHERE year = {LATEST_ESTIMATE_YEAR}""")
    con.execute(f"COPY (SELECT * FROM pop ORDER BY state, year) TO '{DATA / 'state_population.parquet'}' (FORMAT parquet, COMPRESSION zstd)")
    print(con.sql("SELECT year, count(*) states, sum(population) total_pop FROM pop GROUP BY 1 ORDER BY 1"))
    print("Missing FIPS:", con.sql("SELECT state FROM fips EXCEPT SELECT DISTINCT state FROM pop").fetchall())


if __name__ == "__main__":
    main()

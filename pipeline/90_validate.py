"""Step 90 — Validation suite. Writes validation/validation_report.md and validation/validation_results.json.

Checks
  A. Extract integrity      row count vs live CFPB API, duplicate IDs, nulls, date range
  B. Aggregation accuracy   every aggregate table re-sums to the raw complaint counts
  C. External spot checks   yearly counts by issue and by company vs the live CFPB API
  D. Prior dataset          Hugging Face 2020-2024 money-transfer file vs this pipeline
  E. Taxonomy               coverage by class/year, unclassified fraud-like labels, Aug-2023 continuity
  F. Joins                  crosswalk names found, Census state join, issuer panel continuity
  G. No look-ahead          independent recomputation of indicators from strictly earlier months
Requires data_raw/cfpb_slim.parquet (run steps 10-40 first).
"""
import json
import math
import random
import statistics
import subprocess
import sys
import urllib.parse
from datetime import date
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).parent))
from common import ANALYSIS_START, CFPB_API, CFPB_SLIM, DATA, RAW, REF, USER_AGENT, VALID  # noqa: E402

HF_URL = ("https://huggingface.co/datasets/Isabelsmf/financial-complaints-2020-2024/resolve/main/"
          "complaints_zstd.parquet")
TOL_PCT = 0.5   # tolerance for API comparisons (the API and bulk file are refreshed at slightly different times)

results = []


def check(section, name, passed, detail):
    results.append({"section": section, "check": name, "status": "PASS" if passed else
                    ("WARN" if passed is None else "FAIL"), "detail": detail})
    print(f"[{results[-1]['status']}] {section} {name}: {detail}")


def api_count(**params):
    q = [("size", "0"), ("no_aggs", "true")] + [(k, v) for k, v in params.items()]
    url = CFPB_API + "?" + urllib.parse.urlencode(q)
    out = subprocess.run(["curl", "-sS", "--fail", "--max-time", "180", "--retry", "3", "--retry-delay", "15",
                          "--retry-all-errors", "-A", USER_AGENT, url], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)["hits"]["total"]["value"]


def within(a, b):
    return abs(a - b) <= max(5, b * TOL_PCT / 100)


def main():
    VALID.mkdir(exist_ok=True)
    con = duckdb.connect()
    con.execute(f"CREATE VIEW raw AS SELECT * FROM '{CFPB_SLIM}'")
    meta = json.loads((DATA / "cfpb_snapshot.json").read_text())
    total = con.execute("SELECT count(*) FROM raw").fetchone()[0]

    # ---------------- A. extract integrity ----------------
    api_total = api_count()
    check("A", "row count vs live API", within(total, api_total),
          f"bulk={total:,} api={api_total:,} diff={total-api_total:+,}")
    dups = con.execute("SELECT count(*) - count(DISTINCT complaint_id) FROM raw").fetchone()[0]
    check("A", "duplicate complaint IDs", dups == 0, f"{dups} duplicates")
    nulls = con.execute("""SELECT count(*) FILTER (WHERE complaint_id IS NULL), count(*) FILTER (WHERE date_received IS NULL),
                                  count(*) FILTER (WHERE company IS NULL), count(*) FILTER (WHERE product IS NULL),
                                  count(*) FILTER (WHERE issue IS NULL), count(*) FILTER (WHERE state IS NULL OR state='')
                           FROM raw""").fetchone()
    check("A", "required fields non-null", sum(nulls[:4]) == 0,
          f"null id/date/company/product={nulls[:4]}; null issue={nulls[4]:,}; missing state={nulls[5]:,} "
          f"({nulls[5]/total:.2%}, kept as 'UNKNOWN')")
    check("A", "date range", meta["date_received_min"] == "2011-12-01",
          f"{meta['date_received_min']} .. {meta['date_received_max']}; last complete month {meta['last_complete_month']}")

    # ---------------- B. aggregation accuracy ----------------
    nat = con.execute(f"SELECT sum(complaints) FROM '{DATA/'cfpb_national_month.parquet'}'").fetchone()[0]
    check("B", "national table sums to raw", nat == total, f"{nat:,} vs {total:,}")
    raw18 = con.execute(f"SELECT count(*) FROM raw WHERE date_received >= DATE '{ANALYSIS_START}'").fetchone()[0]
    st = con.execute(f"SELECT sum(complaints) FROM '{DATA/'cfpb_state_month.parquet'}'").fetchone()[0]
    check("B", "state table sums to raw (2018+)", st == raw18, f"{st:,} vs {raw18:,}")
    mism = con.execute(f"""
      WITH a AS (SELECT company, sum(complaints) n FROM '{DATA/'cfpb_company_month.parquet'}' GROUP BY 1),
           b AS (SELECT company, count(*) n FROM raw WHERE date_received >= DATE '{ANALYSIS_START}'
                 AND company IN (SELECT company FROM a) GROUP BY 1)
      SELECT count(*) FROM a FULL JOIN b USING (company) WHERE a.n IS DISTINCT FROM b.n""").fetchone()[0]
    ncomp = con.execute(f"SELECT count(DISTINCT company) FROM '{DATA/'cfpb_company_month.parquet'}'").fetchone()[0]
    check("B", "company table sums to raw per company", mism == 0, f"{ncomp} companies, {mism} mismatches")
    lc = meta["last_complete_month"]
    pm = con.execute(f"""
      WITH x AS (SELECT * FROM read_csv('{REF/'company_xwalk.csv'}', all_varchar=true)),
      raw_i AS (SELECT x.issuer_id, count(*) n FROM raw r JOIN x ON x.cfpb_company = r.company
                WHERE r.date_received >= DATE '{ANALYSIS_START}'
                  -- plain range filter: DuckDB 1.4.5 mis-evaluates date_trunc('month', d) <= DATE (lets the 1st of the next month through)
                  AND r.date_received < DATE '{lc}' + INTERVAL 1 MONTH
                  AND NOT (x.issuer_id = 'COF' AND x.cfpb_company = 'DISCOVER BANK') GROUP BY 1),
      pan AS (SELECT issuer_id, sum(total_n) n
              FROM '{DATA/'issuer_month.parquet'}' GROUP BY 1)
      SELECT list(issuer_id) FROM raw_i FULL JOIN pan USING (issuer_id) WHERE raw_i.n IS DISTINCT FROM coalesce(pan.n, 0)
    """).fetchone()[0]
    check("B", "issuer panel sums to raw per issuer", not pm,
          f"mismatched issuers: {pm or 'none'} (COF excludes legacy DISCOVER BANK rows, which are used only in pro-forma baselines)")
    fsum = con.execute(f"SELECT sum(complaints) FROM '{DATA/'fraud_taxonomy.parquet'}'").fetchone()[0]
    check("B", "taxonomy covers every complaint exactly once", fsum == total, f"{fsum:,} vs {total:,}")

    # ---------------- C. external spot checks vs live API ----------------
    bad = []
    for y in range(2018, 2026):
        a = api_count(issue="Fraud or scam", date_received_min=f"{y}-01-01", date_received_max=f"{y}-12-31")  # API max is inclusive
        b = con.execute(f"SELECT count(*) FROM raw WHERE issue='Fraud or scam' AND year(date_received)={y}").fetchone()[0]
        if not within(b, a):
            bad.append((y, b, a))
    check("C", "yearly 'Fraud or scam' counts vs API (2018-2025)", not bad, f"mismatches: {bad or 'none'}")
    targets = [r[0] for r in con.execute(f"SELECT cfpb_company FROM read_csv('{REF/'company_xwalk.csv'}', all_varchar=true) WHERE is_market_target='true'").fetchall()]
    bad, n = [], 0
    for co in targets:
        for y in (2019, 2023, 2025):
            a = api_count(company=co, date_received_min=f"{y}-01-01", date_received_max=f"{y}-12-31")  # inclusive
            b = con.execute("SELECT count(*) FROM raw WHERE company=? AND year(date_received)=?", [co, y]).fetchone()[0]
            n += 1
            if not within(b, a):
                bad.append((co, y, b, a))
    check("C", f"target company yearly totals vs API ({n} checks)", not bad, f"mismatches: {bad or 'none'}")

    # ---------------- D. prior Hugging Face dataset ----------------
    hf = RAW / "hf" / "complaints_zstd.parquet"
    hf.parent.mkdir(exist_ok=True)
    if not hf.exists():
        subprocess.run(["curl", "-sS", "-L", "--fail", "-o", str(hf), HF_URL], check=True)
    hf_n = con.execute(f"SELECT count(*) FROM '{hf}'").fetchone()[0]
    ours = con.execute("""SELECT count(*) FROM raw WHERE product='Money transfer, virtual currency, or money service'
                          AND date_received BETWEEN '2020-01-01' AND '2024-12-31'""").fetchone()[0]
    overlap = con.execute(f"""SELECT count(*) FROM '{hf}' h JOIN raw r USING (complaint_id)""").fetchone()[0]
    check("D", "HF 2020-2024 money-transfer file vs current snapshot", within(ours, hf_n),
          f"HF={hf_n:,}, current={ours:,}, IDs in both={overlap:,}; HF-only (since removed)={hf_n-overlap:,}, "
          f"new/re-attributed={ours-overlap:,}.")

    # ---------------- E. taxonomy ----------------
    cov = con.execute(f"""SELECT fraud_class, sum(complaints) n FROM '{DATA/'fraud_taxonomy.parquet'}'
                          GROUP BY 1 ORDER BY 2 DESC""").fetchall()
    check("E", "class totals (all years)", True, "; ".join(f"{c}={n:,}" for c, n in cov))
    kw = r"(fraud|scam|identity|unauthori|stolen|theft|imperson|phish|did not purchase|did not make)"
    uncl = con.execute(f"""SELECT issue, sub_issue, sum(complaints) n FROM '{DATA/'fraud_taxonomy.parquet'}'
                           WHERE fraud_class='none' AND regexp_matches(lower(issue||' '||sub_issue), ?)
                           GROUP BY 1,2 ORDER BY n DESC""", [kw]).fetchall()
    check("E", "fraud-like labels left unclassified", None if uncl else True,
          ("reviewed: " + "; ".join(f"'{i}' / '{s}' ({n:,})" for i, s, n in uncl)) if uncl else "none")
    cont = con.execute(f"""SELECT strftime(month, '%Y-%m') m, sum(complaints) FROM '{DATA/'cfpb_national_month.parquet'}'
                           WHERE fraud_class='direct_fraud' AND product_group IN ('Credit & prepaid cards','Bank accounts')
                             AND month BETWEEN '2023-05-01' AND '2023-11-01' GROUP BY 1 ORDER BY 1""").fetchall()
    vals = [v for _, v in cont]
    ratio = max(vals) / min(vals)
    check("E", "direct fraud continuity across Aug-2023 product change (cards + bank)", ratio < 1.6,
          ", ".join(f"{m}: {v:,}" for m, v in cont) + f" (max/min={ratio:.2f})")
    yr = con.execute(f"""SELECT year(month) y, sum(complaints) FILTER (WHERE fraud_class='direct_fraud') d,
                                sum(complaints) FILTER (WHERE fraud_class='direct_fraud' AND is_eligible) d_elig
                         FROM '{DATA/'cfpb_national_month.parquet'}' WHERE month >= '2018-01-01' GROUP BY 1 ORDER BY 1""").fetchall()
    check("E", "direct-fraud complaints by year (all / eligible products)", True,
          ", ".join(f"{y}: {d:,}/{e:,}" for y, d, e in yr))

    # ---------------- F. joins ----------------
    xw = con.execute(f"""SELECT cfpb_company FROM read_csv('{REF/'company_xwalk.csv'}', all_varchar=true)
                         EXCEPT SELECT DISTINCT company FROM raw""").fetchall()
    check("F", "every crosswalk name exists in CFPB data", not xw, f"missing: {xw or 'none'}")
    sj = con.execute(f"""
      SELECT s.state, sum(complaints) n FROM '{DATA/'cfpb_state_month.parquet'}' s
      LEFT JOIN (SELECT DISTINCT state FROM '{DATA/'state_population.parquet'}') p USING (state)
      WHERE p.state IS NULL GROUP BY 1 ORDER BY n DESC""").fetchall()
    unmatched = sum(n for _, n in sj)
    check("F", "CFPB states joined to Census population (2018+)", unmatched / raw18 < 0.01,
          f"unmatched {unmatched:,} ({unmatched/raw18:.2%}): " + ", ".join(f"{s}={n:,}" for s, n in sj))
    pop_years = con.execute(f"SELECT min(year), max(year), count(DISTINCT state) FROM '{DATA/'state_population.parquet'}'").fetchone()
    check("F", "population coverage", pop_years[2] == 52, f"years {pop_years[0]}-{pop_years[1]}, {pop_years[2]} states/DC/PR")
    gaps = con.execute(f"""SELECT issuer_id, count(*) n, min(month), max(month),
                                  datediff('month', min(month), max(month)) + 1 expected
                           FROM '{DATA/'issuer_month.parquet'}' GROUP BY 1 HAVING n <> expected""").fetchall()
    check("F", "issuer panel has no missing months", not gaps, f"gaps: {gaps or 'none'}")
    prod_mis = con.execute(f"""
        SELECT count(*) FROM (SELECT issuer_id, month, sum(direct_n) AS n FROM '{DATA/'issuer_product_month.parquet'}' GROUP BY ALL) p
        FULL JOIN (SELECT issuer_id, month, direct_n AS n FROM '{DATA/'issuer_month.parquet'}' WHERE direct_n > 0) m
          USING (issuer_id, month)
        WHERE p.n IS DISTINCT FROM m.n""").fetchone()[0]
    check("F", "issuer product breakdown adds up to the issuer panel", prod_mis == 0, f"{prod_mis} issuer-months differ")
    nat_m = con.execute(f"""SELECT count(DISTINCT month), datediff('month', min(month), max(month)) + 1
                            FROM '{DATA/'cfpb_national_month.parquet'}'""").fetchone()
    check("F", "national series has every month", nat_m[0] == nat_m[1], f"{nat_m[0]} of {nat_m[1]} months")

    bad_flag = sum(con.execute(f"""SELECT count(*) FROM '{DATA/f}' WHERE is_complete_month AND month > DATE '{lc}'
                                    OR NOT is_complete_month AND month <= DATE '{lc}'""").fetchone()[0]
                   for f in ("cfpb_national_month.parquet", "cfpb_state_month.parquet", "cfpb_company_month.parquet"))
    check("F", "is_complete_month flag matches cutoff in all tables", bad_flag == 0, f"{bad_flag} mislabeled rows")

    # ---------------- G. no look-ahead: independent recomputation ----------------
    panel = con.execute(f"SELECT issuer_id, month, direct_n, eligible_n, baseline_regime FROM '{DATA/'issuer_month.parquet'}'").fetchall()
    ind = {(r[0], r[1]): r for r in con.execute(f"""SELECT issuer_id, month, volume_z, share_z, reliability
                                                     FROM '{DATA/'issuer_indicators.parquet'}'""").fetchall()}
    series = {}
    for iss, m, d, e, reg in panel:
        series.setdefault(iss, {})[m] = (d, e, reg)
    random.seed(42)
    sample = random.sample([k for k, v in ind.items() if v[2] is not None and v[0] != "COF"], 40)
    worst = 0.0
    for iss, m in sample:
        prior = sorted(k for k in series[iss] if k < m)[-12:]          # strictly earlier months only
        xs = [math.log1p(series[iss][k][0]) for k in prior]
        z = (math.log1p(series[iss][m][0]) - statistics.fmean(xs)) / statistics.stdev(xs)
        worst = max(worst, abs(z - ind[(iss, m)][2]))
    check("G", "volume_z recomputed from strictly earlier months (40 random issuer-months)", worst < 1e-9,
          f"max abs difference {worst:.2e}")
    lc_ok = con.execute(f"SELECT max(month) FROM '{DATA/'issuer_indicators.parquet'}'").fetchone()[0]
    check("G", "incomplete months excluded", str(lc_ok) == meta["last_complete_month"],
          f"panel ends {lc_ok}; snapshot {meta['snapshot_date']}")
    tim = con.execute(f"""SELECT count(*) FROM '{DATA/'issuer_indicators.parquet'}'
                          WHERE first_return_month <> month + INTERVAL 2 MONTH OR signal_available_date <= month + INTERVAL 1 MONTH""").fetchone()[0]
    check("G", "timing columns (available end of t+1, returns from t+2)", tim == 0, f"{tim} violations")

    # ---------------- write report ----------------
    (VALID / "validation_results.json").write_text(json.dumps(results, indent=2, default=str))
    n_fail = sum(r["status"] == "FAIL" for r in results)
    n_warn = sum(r["status"] == "WARN" for r in results)
    lines = [f"# Validation report", "",
             f"Snapshot: CFPB bulk file last modified {meta['file_last_modified']} · generated by `pipeline/90_validate.py`", "",
             f"**{len(results)} checks: {len(results)-n_fail-n_warn} pass, {n_warn} need review, {n_fail} fail.**", "",
             "| | Section | Check | Detail |", "|---|---|---|---|"]
    names = {"A": "Extract", "B": "Aggregation", "C": "API spot checks", "D": "Prior dataset",
             "E": "Taxonomy", "F": "Joins & coverage", "G": "Look-ahead"}
    icon = {"PASS": "✅", "WARN": "⚠️", "FAIL": "❌"}
    for r in results:
        lines.append(f"| {icon[r['status']]} | {names[r['section']]} | {r['check']} | {str(r['detail']).replace('|', '/')} |")
    (VALID / "validation_report.md").write_text("\n".join(lines) + "\n")
    print(f"\n{len(results)} checks, {n_fail} fail, {n_warn} warn")
    sys.exit(1 if n_fail else 0)


if __name__ == "__main__":
    main()

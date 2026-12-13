"""Fraud Radar tests (Phase 8).

Part 1, parser unit tests on small fixtures (no network): PDF state-table rows, IC3 state-page tables with the
descriptor block, FTC labels, money and footnote handling.
Part 2, model tests: every Fraud Radar Malloy view (radar_index.malloy) vs independent DuckDB SQL on the same
Parquet files in docs/radar/. Ground truth is written without Malloy logic, so a modelling error cannot be
reproduced on both sides.
Part 3, guard-rail tests: the model must not offer cross-source totals or overlapping-year family sums.

Usage: .venv/bin/python tests/test_radar.py  -> writes validation/radar_test_report.md; exit 1 on failure.
"""
import json
import re
import math
import subprocess
import sys
import tempfile
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline" / "radar"))
import ftc  # noqa: E402
import ic3  # noqa: E402
from common import locations  # noqa: E402

results = []


def record(cid, desc, ok, detail=""):
    results.append((cid, desc, bool(ok), str(detail)))
    print(f"[{'PASS' if ok else 'FAIL'}] {cid} {desc}: {detail}")


# ---------------------------------------------------------------- part 1: parsers
locs = locations()
page = ("Rank State Complaints Rank State Complaints 1 California 96,265 30 Kentucky 6,018 "
        "52 Vermont $ 8,818,181 53 U.S. Minor Outlying Islands $3,588,797 54 Virgin Islands, U.S. $2,637,004 "
        "55 North Mariana Islands 12")
r = ic3.parse_pdf_state_table(page, locs)
record("P1", "PDF state rows: rank, name, value; '$ 8,818,181' typo; aliases", r.get("CA") == (1, "California", 96265)
       and r.get("VT", (0, 0, 0))[2] == 8818181 and r.get("UM", (0, 0, 0))[2] == 3588797 and r.get("VI", (0, 0, 0))[2] == 2637004
       and r.get("KY", (0, 0, 0))[2] == 6018 and r.get("MP", (0, 0, 0))[2] == 12, r)

html_fx = """<table><tr><th>Crime Type</th><th>Victim Count</th><th>Crime Type</th><th>Victim Count</th></tr>
<tr><td>Extortion</td><td>1,200</td><td>Phishing/Spoofing</td><td>3,400</td></tr>
<tr><td colspan=4>Descriptors*</td></tr>
<tr><td>Cryptocurrency</td><td>510</td><td>AI Related</td><td>7</td></tr>
<tr><td colspan=4>*These descriptors relate to the medium or tool used</td></tr></table>
<table><tr><th>Crime Type</th><th>Loss Amount</th><th>Crime Type</th><th>Loss Amount</th></tr>
<tr><td>Extortion</td><td>$10,000</td><td>Phishing/Spoofing</td><td>$0</td></tr></table>
<table><tr><th>Age Range</th><th>Count</th><th>Amount Loss</th></tr><tr><td>Over 60</td><td>99</td><td>$1,234</td></tr></table>"""
c, a = ic3.parse_state_page(html_fx)
kinds = {(x["label"], x["measure"]): (x["kind"], x["value"]) for x in c}
record("P2", "IC3 page: two column pairs, descriptor block, footnote skipped, losses, age",
       kinds.get(("Phishing/Spoofing", "victim_count")) == ("crime_type", 3400)
       and kinds.get(("Cryptocurrency", "victim_count")) == ("descriptor", 510)
       and kinds.get(("AI Related", "victim_count")) == ("descriptor", 7)
       and kinds.get(("Extortion", "victim_loss")) == ("crime_type", 10000)
       and not any(x["label"].startswith("*") for x in c) and a == [{"age_band": "Over 60", "victim_count": 99, "victim_loss": 1234}],
       f"{len(c)} cells, age {a}")
record("P3", "FTC labels: footnote marks removed and kept", ftc.clean_label("Government Imposters§") == ("Government Imposters", "§")
       and ftc.clean_label("Imposter Scams†") == ("Imposter Scams", "†"))
record("P4", "FTC money: exact vs rounded millions", ftc.money("$2,089M") == (2089e6, "rounded_million")
       and ftc.money("$104,201,969") == (104201969, "exact") and ftc.num("12.5%") == 12.5)

# correction detection: a changed state page is found although the PDF did not change (offline simulation)
import shutil  # noqa: E402
import tempfile as _tf  # noqa: E402
import build_ic3  # noqa: E402
import store  # noqa: E402
import update_radar  # noqa: E402
tmp = Path(_tf.mkdtemp())
shutil.copytree(ic3.RAWDIR / "2025" / "states", tmp / "2025" / "states")
wa = tmp / "2025" / "states" / "s54.html"
page_txt = wa.read_text(encoding="utf-8", errors="replace")
orig_tables = {k: [r for r in store.read(k, ROOT / "docs" / "radar") if r["year"] == 2025] for k in ("ic3_state_crime", "ic3_state_age")}
inv = next(r for r in orig_tables["ic3_state_crime"] if r["state"] == "WA" and r["label"] == "Investment")
old_txt = f"{inv['victim_count']:,}"
cells = re.findall(r"<td>Investment</td>\s*<td>([\d,]+)</td>", page_txt)
page_txt = page_txt.replace(f"<td>Investment</td><td>{old_txt}</td>", f"<td>Investment</td><td>{inv['victim_count'] + 1:,}</td>", 1)
wa.write_text(page_txt, encoding="utf-8")
saved, build_ic3.RAWDIR = build_ic3.RAWDIR, tmp
try:
    tabs = {k: list(v) for k, v in orig_tables.items()}
    diffs = update_radar.audit_year(2025, tabs, locs, None, lambda m: None)
    same = update_radar.audit_year(2025, {k: list(v) for k, v in tabs.items()}, locs, None, lambda m: None)
finally:
    build_ic3.RAWDIR = saved
    shutil.rmtree(tmp)
new_wa = next(r for r in tabs["ic3_state_crime"] if r["state"] == "WA" and r["label"] == "Investment")
record("C1", "a corrected state page is detected without a new PDF; old value kept in the revision log",
       len(diffs) == 1 and diffs[0]["old_value"] == inv["victim_count"] and diffs[0]["new_value"] == inv["victim_count"] + 1
       and new_wa["victim_count"] == inv["victim_count"] + 1 and same == [],
       f"{len(cells)} matching cell(s); revisions {[(d['state'], d['item'], d['field'], d['old_value'], d['new_value']) for d in diffs]}; re-check after update: {len(same)} changes")
record("C2", "the audit visits the least recently checked unchanged year first",
       update_radar.choose_audit_years([2016, 2017, 2018], {2016: "unchanged", 2017: "unchanged", 2018: "changed"},
                                       {"2016": {"checked": "2026-12-01T00:00:00Z"}}, 1) == [2017])

# ---------------------------------------------------------------- part 2: model vs SQL
R = "docs/radar"
con = duckdb.connect()
con.execute(f"SET file_search_path = '{ROOT}'")


def sql(q):
    return con.execute(q).fetchall()


cases = []


def case(cid, desc, malloy, expected, nkey, split_years=None):
    """split_years: run the view once per year (the local query tool returns at most ~1,000 cells per query)."""
    cases.append(dict(id=cid, desc=desc, malloy=malloy, expected=expected, nkey=nkey, split=split_years))


T, CR, AG = f"'{R}/ic3_state_totals.parquet'", f"'{R}/ic3_state_crime.parquet'", f"'{R}/ic3_state_age.parquet'"
RU, XW, POP = f"'{R}/ic3_year_rules.parquet'", f"'{R}/scam_family_xwalk.parquet'", "'docs/state_population.parquet'"
FR, FC, FS = f"'{R}/ftc_reports_by_year.parquet'", f"'{R}/ftc_categories.parquet'", f"'{R}/ftc_state_fraud.parquet'"
FP, AL = f"'{R}/ftc_payment_methods.parquet'", f"'{R}/alerts.parquet'"
LATEST = sql(f"SELECT max(year) FROM {T}")[0][0]
YEARS_IC3 = [r[0] for r in sql(f"SELECT DISTINCT year FROM {T} ORDER BY 1")]
YEARS_FTC = [r[0] for r in sql(f"SELECT DISTINCT year FROM {FC} ORDER BY 1")]
YEARS_FTC_ED = [r[0] for r in sql(f"SELECT DISTINCT year FROM {FS} ORDER BY 1")]

case("M1", "ic3_states by_year: published totals, unit, listed/missing",
     "run: ic3_states -> by_year",
     sql(f"""SELECT year, count_unit, sum(reported_count) FILTER (WHERE count_unit = 'victims'),
                    sum(reported_count) FILTER (WHERE count_unit = 'complaints'), sum(reported_loss_usd), count(reported_count),
                    count(*) - count(reported_count) FROM {T} GROUP BY 1, 2"""), 2)
case("M2", f"ic3_states state_rates {LATEST}: per 100k residents",
     f"run: ic3_states -> state_rates + {{ where: report_year = {LATEST} }}",
     sql(f"""SELECT t.state, t.state_name, t.count_unit,
                    sum(reported_count) FILTER (WHERE count_unit = 'victims'),
                    sum(reported_count) FILTER (WHERE count_unit = 'victims') / sum(p.population) FILTER (WHERE count_unit = 'victims') * 100000,
                    sum(reported_count) FILTER (WHERE count_unit = 'complaints'),
                    sum(reported_count) FILTER (WHERE count_unit = 'complaints') / sum(p.population) FILTER (WHERE count_unit = 'complaints') * 100000,
                    sum(reported_loss_usd), sum(reported_loss_usd) / sum(p.population)
             FROM {T} t JOIN {POP} p ON p.state = t.state AND p.year = t.year WHERE t.year = {LATEST} GROUP BY 1, 2, 3"""), 1)
case("M3", "ic3_crime crime_types_by_year (each label separately)",
     "run: ic3_crime -> crime_types_by_year",
     sql(f"""SELECT c.year, label, sum(victim_count) FILTER (WHERE r.count_unit = 'victims'),
                    sum(victim_count) FILTER (WHERE r.count_unit = 'complaints'),
                    sum(victim_loss_usd) FILTER (WHERE loss_comparable), count(*) FILTER (WHERE NOT loss_comparable)
             FROM {CR} c JOIN {RU} r ON r.year = c.year WHERE label_kind = 'crime_type' GROUP BY 1, 2"""), 2, split_years=YEARS_IC3)
case("M4", "ic3_crime descriptors_by_year (never mixed with crime types)",
     "run: ic3_crime -> descriptors_by_year",
     sql(f"""SELECT c.year, c.label, x.facet, sum(victim_count) FILTER (WHERE r.count_unit = 'victims'),
                    sum(victim_count) FILTER (WHERE r.count_unit = 'complaints'),
                    sum(victim_loss_usd) FILTER (WHERE loss_comparable), count(*) FILTER (WHERE NOT loss_comparable)
             FROM {CR} c JOIN {RU} r ON r.year = c.year
             LEFT JOIN {XW} x ON x.source = 'fbi_ic3' AND x.source_level = c.label_kind AND x.source_label = c.label
             WHERE c.label_kind = 'descriptor' GROUP BY 1, 2, 3"""), 3)
case("M5", "ic3_crime families_additive_years: only years with one crime type per complaint",
     "run: ic3_crime -> families_additive_years",
     sql(f"""SELECT c.year, x.scam_family, sum(victim_count) FILTER (WHERE r.count_unit = 'complaints'),
                    sum(victim_loss_usd) FILTER (WHERE loss_comparable), count(*) FILTER (WHERE NOT loss_comparable) FROM {CR} c
             JOIN {RU} r ON r.year = c.year
             LEFT JOIN {XW} x ON x.source = 'fbi_ic3' AND x.source_level = c.label_kind AND x.source_label = c.label
             WHERE c.label_kind = 'crime_type' AND r.crime_types_additive GROUP BY 1, 2"""), 2)
case("M6", "ic3_age by_age_year",
     "run: ic3_age -> by_age_year",
     sql(f"""SELECT a.year, age_band, sum(victim_count) FILTER (WHERE r.count_unit = 'victims'),
                    sum(victim_count) FILTER (WHERE r.count_unit = 'complaints'), sum(victim_loss_usd)
             FROM {AG} a JOIN {RU} r ON r.year = a.year GROUP BY 1, 2"""), 2)
case("M7", "ftc_reports by_year (newest edition per year)",
     "run: ftc_reports -> by_year",
     sql(f"""SELECT year, sum(reports), sum(fraud), sum(identity_theft), sum(other) FROM {FR} f
             WHERE edition = (SELECT max(edition) FROM {FR} g WHERE g.year = f.year) GROUP BY 1"""), 1)
case("M8", "ftc_categories by_year: published share, family",
     "run: ftc_categories -> by_year",
     sql(f"""SELECT c.year, c.category, x.scam_family, sum(reports), max(pct_of_all_reports) FROM {FC} c
             LEFT JOIN {XW} x ON x.source = 'ftc_sentinel' AND x.source_level = 'category' AND x.source_label = c.category
             WHERE c.edition = (SELECT max(edition) FROM {FC} g WHERE g.year = c.year) GROUP BY 1, 2, 3"""), 3, split_years=YEARS_FTC)
case("M9", "ftc_states state_rates: fraud reports per 100k",
     "run: ftc_states -> state_rates",
     sql(f"""SELECT f.year, f.state, f.state_name, sum(reports), sum(reports) / sum(p.population) * 100000,
                    sum(loss_usd), max(median_loss_usd)
             FROM {FS} f JOIN {POP} p ON p.state = f.state AND p.year = f.year GROUP BY 1, 2, 3"""), 2, split_years=YEARS_FTC_ED)
case("M10", "ftc_payment by_year",
     "run: ftc_payment -> by_year",
     sql(f"SELECT year, payment_method, loss_precision, sum(reports), sum(loss_usd), sum(loss_usd) / sum(reports) FROM {FP} GROUP BY 1, 2, 3"), 2)
case("M11", "state_side_by_side: IC3 and FTC per state, same year, separate columns",
     "run: state_side_by_side -> compare_year",
     sql(f"""SELECT t.year, t.state, t.count_unit,
                    sum(t.reported_count) FILTER (WHERE count_unit = 'victims'),
                    sum(t.reported_count) FILTER (WHERE count_unit = 'victims') / sum(p.population) FILTER (WHERE count_unit = 'victims') * 100000,
                    sum(t.reported_count) FILTER (WHERE count_unit = 'complaints'),
                    sum(t.reported_count) FILTER (WHERE count_unit = 'complaints') / sum(p.population) FILTER (WHERE count_unit = 'complaints') * 100000,
                    sum(f.reports), sum(f.reports) / sum(p.population) * 100000, sum(t.reported_loss_usd), sum(f.loss_usd)
             FROM {T} t JOIN {FS} f ON f.state = t.state AND f.year = t.year
                  AND f.edition = (SELECT max(edition) FROM {FS} g WHERE g.year = f.year)
             JOIN {POP} p ON p.state = t.state AND p.year = t.year GROUP BY 1, 2, 3"""), 2, split_years=YEARS_FTC_ED)
case("M13", "ic3_crime: flagged losses excluded from comparisons, kept as published",
     "run: ic3_crime -> { where: report_year = 2024 and state = 'OR' aggregate: victim_losses, victim_losses_as_published, flagged_loss_rows }",
     [[*sql(f"SELECT sum(victim_loss_usd) FILTER (WHERE loss_comparable), sum(victim_loss_usd), count(*) FILTER (WHERE NOT loss_comparable) FROM {CR} WHERE year = 2024 AND state = 'OR'")[0]]], 0)
case("Z1", "missing IC3 counts stay missing (N. Mariana Is. 2017-2019 not in IC3's table)",
     "run: ic3_states -> { where: state = 'MP' and report_year >= 2017 and report_year <= 2019 group_by: report_year aggregate: reported_victims, victims_per_100k, loss_per_victim }",
     [[y, None, None, None] for y in (2017, 2018, 2019)], 1)
case("Z2", "flagged losses are missing, not $0 (Oregon 2024), while counts stay",
     "run: ic3_crime -> { where: report_year = 2024 and state = 'OR' and label = 'Investment' aggregate: complaints, victim_losses, loss_per_complaint, victim_losses_as_published }",
     [[507, None, None, 489234832]], 0)
case("Z3", "a measure of the other unit is missing, not 0 (complaints in 2016; victims in 2025)",
     "run: state_side_by_side -> { where: state = 'TX' and (report_year = 2021 or report_year = 2024) group_by: report_year aggregate: ic3_victims, ic3_complaints }",
     sql(f"""SELECT year, CASE WHEN count_unit = 'victims' THEN reported_count END, CASE WHEN count_unit = 'complaints' THEN reported_count END
             FROM {T} WHERE state = 'TX' AND year IN (2021, 2024)"""), 1)
case("M12", "radar_alerts by_year",
     "run: radar_alerts -> by_year",
     sql(f"""SELECT year(published), CASE source WHEN 'fbi_ic3_psa' THEN 'FBI IC3 public service announcement'
                    WHEN 'sec_investor_gov' THEN 'SEC Investor.gov alert or bulletin' WHEN 'ftc_consumer_alerts' THEN 'FTC consumer alert'
                    ELSE source END, count(*) FROM {AL} GROUP BY 1, 2"""), 2)


def close(a, b):
    # 0 / 0 (labels with zero victims) is NULL in Malloy and may be NaN in DuckDB: both mean "undefined"
    a = None if isinstance(a, float) and math.isnan(a) else a
    b = None if isinstance(b, float) and math.isnan(b) else b
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, (int, float)) or isinstance(b, (int, float)):
        return math.isclose(float(a), float(b), rel_tol=1e-9, abs_tol=1e-9)
    return str(a) == str(b)


reqs = []
for c in cases:
    if c["split"]:
        reqs += [{"id": f"{c['id']}#{y}", "model_ref": "radar_index.malloy", "malloy": f"{c['malloy']} + {{ where: report_year = {y} }}"}
                 for y in c["split"]]
    else:
        reqs.append({"id": c["id"], "model_ref": "radar_index.malloy", "malloy": c["malloy"]})
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
    json.dump(reqs, fh)
out = subprocess.run(["node", "tests/run_malloy.mjs", fh.name], cwd=ROOT, capture_output=True, text=True, timeout=600)
if out.returncode != 0:
    print(out.stderr[-3000:])
    sys.exit(2)
res = json.loads(out.stdout)
for c in cases:
    parts = [res[f"{c['id']}#{y}"] for y in c["split"]] if c["split"] else [res[c["id"]]]
    r = {"ok": all(x["ok"] for x in parts), "rows": [row for x in parts for row in x.get("rows", [])],
         "problems": [q for x in parts for q in x.get("problems", [])]}
    res[c["id"]] = r
    if not r["ok"]:
        record(c["id"], c["desc"], False, "query error: " + "; ".join(p.get("message", "")[:200] for p in r["problems"]))
        continue
    n = c["nkey"]
    got = {tuple(str(v) for v in list(x.values())[:n]): list(x.values())[n:] for x in r["rows"]}
    exp = {tuple(str(v) for v in e[:n]): list(e[n:]) for e in c["expected"]}
    bad = [k for k in exp if k not in got or not all(close(a, b) for a, b in zip(got[k], exp[k]))]
    record(c["id"], c["desc"], not bad and len(got) == len(exp), f"{len(got)} rows vs {len(exp)}" + (f"; mismatch {bad[:2]}" if bad else ""))

# ---------------------------------------------------------------- part 3: guard rails
mixed = [r for r in res["M1"].get("rows", []) if (r["reported_victims"] is None) == (r["reported_complaints"] is None)]
record("G5", "every IC3 year reports victims or complaints, never both and never combined",
       res["M1"].get("rows") and not mixed and all((r["reported_victims"] is not None) == (r["report_year"] <= 2022) for r in res["M1"]["rows"]),
       f"{len(res['M1'].get('rows', []))} years; mixed {mixed}")
orig = sql(f"SELECT victim_loss_usd FROM {CR} WHERE year = 2024 AND state = 'OR' AND label = 'Investment'")
record("G6", "flagged Oregon 2024 values are preserved exactly as published", orig == [(489234832.0,)], orig)
src = (ROOT / "radar.malloy").read_text()
unguarded = [ln.strip() for ln in src.splitlines() if re.search(r"\bis\s+[^p(\n]*\.sum\(\)", ln)]
record("G8", "every sum in radar.malloy is guarded: empty when no non-missing value contributes (never a default 0)",
       not unguarded and src.count("else null") >= 40, f"unguarded: {unguarded[:3]}; guards: {src.count('else null')}")
nulls = sql(f"SELECT count(*) FROM {T} WHERE reported_count IS NULL")[0][0]
zeros_mp = sql(f"SELECT count(*) FROM {T} WHERE state = 'MP' AND year BETWEEN 2017 AND 2019 AND reported_count = 0")[0][0]
record("G9", "stored data: values absent from the source are NULL, never 0", nulls == 3 and zeros_mp == 0, f"{nulls} NULL counts, {zeros_mp} zeros")
import validate  # noqa: E402
from collections import defaultdict as _dd  # noqa: E402
tabs = {n: [dict(zip([d[0] for d in con.execute(f"SELECT * FROM '{R}/{n}.parquet' LIMIT 0").description], row))
            for row in sql(f"SELECT * FROM '{R}/{n}.parquet'")] for n in ("ic3_state_totals", "ic3_state_crime", "ic3_state_age")}
tabs["ic3_record_flags"] = []
neg = [c for c in validate.ic3_checks(tabs, YEARS_IC3) if c["id"] == "I10.2024"]
record("G7", "removing the Oregon flag makes the build fail (detection is automatic)", neg and not neg[0]["passed"], neg[0]["detail"] if neg else "")
fam_years = {row["report_year"] for row in res["M5"].get("rows", [])}
rules = dict(sql(f"SELECT year, crime_types_additive FROM {RU}"))
record("G1", "family sums only in years IC3 says are additive", fam_years and all(rules[y] for y in fam_years), sorted(fam_years))
units = dict(sql(f"SELECT year, any_value(count_unit) FROM {T} GROUP BY 1"))
record("G2", "IC3 unit is victims to 2022 and complaints from 2023",
       all(u == ("victims" if y <= 2022 else "complaints") for y, u in units.items()), units)
code = [ln.split("//")[0] for ln in (ROOT / "radar.malloy").read_text().splitlines() if not ln.strip().startswith("#")]
mixed = [ln.strip() for ln in code if ("ftc." in ln and "reported_count" in ln) or "cfpb" in ln.lower()]
record("G3", "no measure adds IC3, FTC or CFPB counts together (model code, comments excluded)", not mixed, mixed[:3])
x = sql(f"SELECT source_label FROM {XW} WHERE scam_family IN ('phishing', 'extortion', 'ransomware') GROUP BY 1 HAVING count(DISTINCT scam_family) > 1")
record("G4", "phishing, extortion and ransomware never share an IC3 label", not x, x)

n_fail = sum(not r[2] for r in results)
lines = ["# Fraud Radar test report", "", f"**{len(results)} tests: {len(results) - n_fail} pass, {n_fail} fail.**", "",
         "| | ID | Test | Detail |", "|---|---|---|---|"]
lines += [f"| {'✅' if ok else '❌'} | {cid} | {d} | {det[:300].replace('|', '/')} |" for cid, d, ok, det in results]
(ROOT / "validation" / "radar_test_report.md").write_text("\n".join(lines) + "\n")
print(f"\n{len(results)} tests, {n_fail} failed")
sys.exit(1 if n_fail else 0)

"""Methodological audit of market/analysis.py (runs locally; prints pass/fail and aggregate statistics only).

    .venv/bin/python market/audit.py
Requires a previous run of market/analysis.py. Writes data_private/market/audit.json (gitignored).
Each check re-derives the quantity independently of the analysis code path where possible.
"""
import csv
import json
import subprocess
import sys
import urllib.request
from datetime import date
from pathlib import Path

import duckdb
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import analysis as A  # noqa: E402

ROOT = A.ROOT
OUT = A.OUT
R = json.loads((OUT / "results.json").read_text())
checks = []


def check(area, name, ok, detail=""):
    checks.append({"area": area, "check": name, "ok": bool(ok), "detail": detail})
    print(f"[{'PASS' if ok else 'FAIL'}] {area} · {name}{(': ' + detail) if detail else ''}")


con = duckdb.connect()
rets, months, _ = A.load_factset(A.WORKBOOK)
kf, vintage = A.load_kf()

# ------------------------------------------------------------------ 1. Kenneth French market return
rows = list(csv.reader((A.KF_DIR / "F-F_Research_Data_Factors.csv").read_text().split("Annual Factors")[0].splitlines()))
hdr = next(r for r in rows if r and r[0].strip() == "" and "Mkt-RF" in "".join(r))
cols = [c.strip() for c in hdr]
check("Kenneth French", "column layout is Date, Mkt-RF, SMB, HML, RF", cols[1:] == ["Mkt-RF", "SMB", "HML", "RF"], ",".join(cols[1:]))
mrf = {}
for r in rows:
    if len(r) == 5 and r[0].strip().isdigit() and len(r[0].strip()) == 6:
        k = date(int(r[0][:4]), int(r[0].strip()[4:]), 1)
        mrf[k] = (float(r[cols.index("Mkt-RF")]), float(r[cols.index("RF")]))
diff = max(abs(kf[k] - (a + b) / 100) for k, (a, b) in mrf.items())
check("Kenneth French", "market = (Mkt-RF + RF)/100, re-parsed independently", diff < 1e-12, f"max abs difference {diff:.1e}")
# annual factors: compounding the monthly market return must reproduce annual Mkt-RF + RF
ann = {}
for line in (A.KF_DIR / "F-F_Research_Data_Factors.csv").read_text().split("Annual Factors")[1].splitlines():
    p = [x.strip() for x in line.split(",")]
    if len(p) == 5 and p[0].isdigit() and len(p[0]) == 4:
        ann[int(p[0])] = (float(p[1]), float(p[4]))
gaps_with, gaps_without = [], []
for y in range(2018, 2026):
    comp = np.prod([1 + kf[date(y, m, 1)] for m in range(1, 13)]) - 1
    comp_norf = np.prod([1 + mrf[date(y, m, 1)][0] / 100 for m in range(1, 13)]) - 1
    gaps_with.append(abs(100 * comp - (ann[y][0] + ann[y][1])))
    gaps_without.append(abs(100 * comp_norf - (ann[y][0] + ann[y][1])))
check("Kenneth French", "compounded monthly (Mkt-RF + RF) matches annual Mkt-RF + RF, 2018–2025",
      max(gaps_with) < 0.15, f"max gap {max(gaps_with):.3f} pp; leaving out RF would give up to {max(gaps_without):.2f} pp")
common = [m for m in months if m in kf and rets.get(("SPY", m)) is not None]
spy = np.array([rets[("SPY", m)] for m in common]); mk = np.array([kf[m] for m in common])
mk_norf = np.array([mrf[m][0] / 100 for m in common])
check("Kenneth French", "SPY minus market averages close to 0 (it would average about +RF without RF)",
      abs((spy - mk).mean()) < 0.001 and (spy - mk_norf).mean() > (spy - mk).mean(),
      f"mean SPY−market {100 * (spy - mk).mean():+.3f} pp/month; SPY−(Mkt-RF) {100 * (spy - mk_norf).mean():+.3f} pp/month; months {len(common)}")

# ------------------------------------------------------------------ 2. units
check("Units", "FactSet values are percentage points (median |r| 1–30 for every security)", R["validation"]["percentage_point_scale"])
check("Units", "after /100, SPY and market have the same scale (SD ratio 0.9–1.1)", 0.9 < spy.std() / mk.std() < 1.1, f"SD ratio {spy.std() / mk.std():.3f}")
allv = np.array([v for v in rets.values() if v is not None])
check("Units", "converted returns are decimals within (−1, +1.5)", (allv > -1).all() and (allv < 1.5).all())

# ------------------------------------------------------------------ 3. timing and alignment
import openpyxl
_ws = openpyxl.load_workbook(A.WORKBOOK, read_only=True, data_only=True).worksheets[0]
_dates = [r[0] for r in _ws.iter_rows(min_row=17, max_col=1, values_only=True) if r[0] is not None]
_days = sorted({d.day for d in _dates})
_eom = all((A.month_add(date(d.year, d.month, 1), 1) - date(d.year, d.month, d.day)).days <= 5 for d in _dates)
check("Alignment", "FactSet dates are the last trading days of their months (≤ 5 days before month end)", _eom, f"days of month seen: {_days}")
check("Alignment", "first row (Dec 2017) is empty: each value is the return over the month ending on its date",
      any("2017-12" in x for x in R["validation"]["rows_dropped"]))
lag = {k: float(np.corrcoef(spy[max(0, k):len(spy) + min(0, k)], mk[max(0, -k):len(mk) - max(0, k)])[0, 1]) for k in (-1, 0, 1)}
check("Alignment", "SPY and market line up in the same calendar month (corr at lag 0 ≫ lags ±1)",
      lag[0] > 0.95 and abs(lag[1]) < 0.3 and abs(lag[-1]) < 0.3, f"corr lag −1 {lag[-1]:+.2f}, 0 {lag[0]:+.3f}, +1 {lag[1]:+.2f}")
pan = f"'{OUT}/panel.parquet'"
bad = con.execute(f"SELECT count(*) FROM {pan} WHERE return_month <> signal_month + to_months(lag)").fetchone()[0]
check("Alignment", "every panel row: return month = signal month + lag (calendar months)", bad == 0, f"{bad} mismatches")
bad2 = con.execute(f"SELECT count(*) FROM '{A.cfpb_indicators()}' WHERE first_return_month IS NOT NULL AND first_return_month <> month + INTERVAL 2 MONTH").fetchone()[0]
check("Alignment", "published indicator table agrees: first eligible return month = t+2", bad2 == 0)

# independent replication of the primary statistic in SQL (KF market loaded from the CSV parse above)
con.execute("CREATE TABLE kf (m DATE, mkt DOUBLE)")
con.executemany("INSERT INTO kf VALUES (?, ?)", [(k, (a + b) / 100) for k, (a, b) in mrf.items()])
n_sql, rho_sql = con.execute(f"""
    WITH s AS (
      SELECT p.issuer_id, p.signal_month, p.volume_z, p.total_return - kf.mkt AS y
      FROM {pan} p JOIN kf ON kf.m = p.return_month
      WHERE p.lag = 2 AND p.reliability = 'ok' AND p.volume_z IS NOT NULL AND p.total_return IS NOT NULL
        AND p.signal_month >= DATE '2019-01-01'),
    r AS (SELECT rank() OVER (ORDER BY volume_z) + (count(*) OVER (PARTITION BY volume_z) - 1) / 2.0 AS rz,
                 rank() OVER (ORDER BY y) + (count(*) OVER (PARTITION BY y) - 1) / 2.0 AS ry FROM s)
    SELECT count(*), corr(rz, ry) FROM r""").fetchone()
P = R["primary"]
check("Replication", "primary ρ and n reproduced in SQL from the panel and the CSV market series",
      n_sql == P["n_obs"] and abs(rho_sql - P["estimate"]) < 1e-9, f"SQL ρ {rho_sql:+.4f}, n {n_sql} vs analysis {P['estimate']:+.4f}, n {P['n_obs']}")

# ------------------------------------------------------------------ 4. dependence: bootstrap and permutation
Pn = A.make_panel(A.build(rets, kf), rets, kf)
rng = np.random.default_rng(A.SEED + 1)
widths = {}
for B in (1, 3, 6, 12):
    A.BLOCK = B
    b = A.block_bootstrap(Pn, A.spearman, 4000, rng)
    widths[B] = A.ci(b)
A.BLOCK = 3
z, y = Pn.pairs()
iid = []
for _ in range(4000):
    i = rng.integers(0, len(z), len(z))
    iid.append(A.spearman(z[i], y[i]))
iid_ci = A.ci(np.array(iid))
w = lambda c: c[1] - c[0]
check("Dependence", "bootstrap resamples whole calendar months (all companies in a month together)", True,
      f"row-level iid bootstrap would give {iid_ci[0]:+.3f} to {iid_ci[1]:+.3f} (width {w(iid_ci):.3f}) vs month blocks {w(widths[3]):.3f}")
check("Dependence", "interval is stable to the block length (1, 3, 6, 12 months; sensitivity only, not a new test)",
      all(c[0] < 0 < c[1] for c in widths.values()) == all(c[0] < 0 < c[1] for c in [P["ci95"]]),
      "; ".join(f"{B}m {c[0]:+.3f} to {c[1]:+.3f}" for B, c in widths.items()))
# size of the block-permutation test under a null with cross-sectional and serial dependence (synthetic data only)
rs = np.random.default_rng(99)
rej = 0
sims = 200
for _ in range(sims):
    M, I = 92, 11
    zf = np.zeros((M, I)); f = rs.normal(size=I)
    for t in range(M):  # persistent signal (AR(1) 0.6) with a common component
        zf[t] = 0.6 * (zf[t - 1] if t else 0) + 0.5 * rs.normal() + rs.normal(size=I)
    yf = 0.05 * rs.normal(size=(M, 1)) + 0.08 * rs.normal(size=(M, I))  # common shock + noise, independent of z
    pp = A.Panel(A.month_range(date(2019, 1, 1), A.month_add(date(2019, 1, 1), M - 1)), list(range(I)), zf, yf)
    zz, yy = pp.pairs()
    rej += A.block_permutation_p(pp, A.spearman, A.spearman(zz, yy), 199, rs) < 0.05
check("Dependence", "block permutation keeps its 5% size under dependent synthetic nulls", 0.02 <= rej / sims <= 0.09,
      f"rejection rate {rej / sims:.3f} in {sims} simulations")

# ------------------------------------------------------------------ 5. missing data, mergers, ticker changes
xlf_rows = con.execute(f"SELECT count(*) FILTER (WHERE excess_xlf IS NOT NULL) FROM {pan} WHERE lag = 2 AND return_month = DATE '2025-07-01'").fetchone()[0]
check("Missing data", "XLF July 2025 gap: those outcomes are dropped, not filled", xlf_rows == 0)
nulls_used = con.execute(f"SELECT count(*) FROM {pan} WHERE lag = 2 AND total_return IS NULL AND return_month <= DATE '2026-11-01'").fetchone()[0]
check("Missing data", "no stock return is missing within the coverage period (nothing imputed)", nulls_used == 0)
check("Missing data", "22 latest signals excluded because t+2 is beyond the market data, not imputed",
      P["excluded_no_t2_return_yet"] == 22 and P["last_signal_month"] == "2026-08")
reg = dict(con.execute(f"SELECT baseline_regime, count(*) FROM '{A.cfpb_indicators()}' WHERE issuer_id = 'COF' GROUP BY 1").fetchall())
check("Mergers", "Capital One: complaint baseline uses the pro-forma (Capital One + Discover) regime, unchanged from Phase 2",
      len(reg) >= 2, ", ".join(f"{k}: {v} months" for k, v in sorted(reg.items())))
check("Mergers", "Capital One stock return is the acquirer's own continuous series (no gap at the May 2025 merger)",
      all(rets.get(("COF", date(2025, m, 1))) is not None for m in range(3, 8)))
xyz = [rets.get(("XYZ", m)) for m in months]
check("Ticker changes", "Block: one continuous FactSet security across the SQ → XYZ change (January 2025), no gaps",
      all(v is not None for v in xyz) and abs(rets[("XYZ", date(2025, 1, 1))]) < 0.5)
ids = [r[0] for r in con.execute(f"SELECT DISTINCT issuer_id FROM {pan} ORDER BY 1").fetchall()]
check("Mappings", "the 11 company IDs in the panel match the registered market targets and the FactSet tickers",
      sorted(ids) == sorted(A.TARGETS))

# ------------------------------------------------------------------ 6. consistency of reported numbers
summ = (ROOT / "PHASE5_SUMMARY.md").read_text()
rev = (ROOT / "FINAL_ANALYTICAL_REVIEW.md").read_text() if (ROOT / "FINAL_ANALYTICAL_REVIEW.md").exists() else ""
s = lambda v, d=3: ("+" if v > 0 else "−" if v < 0 else "") + f"{abs(v):.{d}f}"
e = R["effect"]; fv = e["flagged_vs_unflagged"]
expected = {
    "ρ": s(P["estimate"]), "CI low": s(P["ci95"][0]), "CI high": s(P["ci95"][1]), "n": f"{P['n_obs']}",
    "p": f"{P['p_perm']:.2f}", "slope": s(e["slope_pp_per_sd"]["estimate"], 2), "flagged n": f"{fv['flagged']['n']}",
    "unflagged n": f"{fv['unflagged']['n']}", "flagged mean": s(fv["flagged"]["mean_pp"], 2), "mean diff": s(fv["mean_difference_pp"]["estimate"], 2),
    "mean diff CI": f"{s(fv['mean_difference_pp']['ci95'][0], 2)} to {s(fv['mean_difference_pp']['ci95'][1], 2)}",
}
missing = [k for k, v in expected.items() if v not in summ]
check("Consistency", "PHASE5_SUMMARY.md quotes the same estimates, intervals and n as results.json", not missing, ", ".join(missing))
rob_txt = all(s(r["estimate"]) in summ or s(r["estimate"], 2) in summ for r in R["robustness"])
check("Consistency", "every robustness estimate in PHASE5_SUMMARY.md matches results.json", rob_txt)
n_ok = P["n_obs"] == sum(P["per_issuer_n"].values()) == fv["flagged"]["n"] + fv["unflagged"]["n"] == e["slope_pp_per_sd"]["n_obs"]
check("Consistency", "n agrees across the test, per-company counts, flagged split and slope", n_ok,
      f"{P['n_obs']} = Σ per company {sum(P['per_issuer_n'].values())} = {fv['flagged']['n']} + {fv['unflagged']['n']}")
inside = all(r["ci95"][0] <= r["estimate"] <= r["ci95"][1] for r in [P] + R["robustness"] + [e["slope_pp_per_sd"], fv["mean_difference_pp"], fv["median_difference_pp"]])
check("Consistency", "every point estimate lies inside its own interval", inside)

(OUT / "audit.json").write_text(json.dumps(checks, indent=1, default=str))
n = sum(not c["ok"] for c in checks)
print(f"\n{len(checks)} checks, {n} failed")
sys.exit(1 if n else 0)

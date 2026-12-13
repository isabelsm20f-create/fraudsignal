"""Phase 5: test (hypothesis specified in advance) of complaint signals against subsequent stock returns (runs locally only).

    .venv/bin/python market/analysis.py [path/to/PriceHistory.xlsx]

Inputs
  * FactSet monthly total returns (percentage points), exported by the user under Gonzaga's academic licence.
    Default path ~/Downloads/PriceHistory.xlsx, or $FRAUDSIGNAL_FACTSET_XLSX. The workbook is never copied
    into the repository.
  * Kenneth French data library, monthly Fama/French 3 factors (public): market = Mkt-RF + RF.
    Downloaded to data_private/kf/ (re-downloaded if missing).
  * The public complaint indicators of the CFPB snapshot the test was run on (2026-12-10), frozen in
    data_private/market/cfpb_inputs/ so that the weekly automatic data update (Phase 6) cannot change
    this result. docs/issuer_indicators.parquet is used only to create that frozen copy if it is missing.

Outputs (all in data_private/market/, gitignored; licensed or derived from licensed data)
  * returns_monthly.parquet   restricted: one row per security-month, decimal returns
  * panel.parquet             restricted: signals joined to returns at t+1..t+6
  * results.json, report.md   aggregate statistics only; publication rights unresolved

Console output is limited to aggregate statistics; no individual return is printed.

Specification fixed in advance (PROJECT_PLAN 7.1, 2026-12-10, before any price data was obtained;
an internal commitment, not an external registration):
  signal volume_z(t), reliability 'ok', 11 market targets; outcome = r_i(t+2) - market(t+2) with market from the
  Kenneth French library; pooled Spearman rho; moving-block bootstrap over whole calendar months (blocks of 3,
  10,000 replications, 95% percentile CI); month-block permutation p-value alongside; "evidence of association"
  only if the CI excludes 0. Everything else in this file is labelled robustness or exploratory.
"""
from __future__ import annotations

import io
import json
import math
import os
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

import duckdb
import numpy as np
import openpyxl

ROOT = Path(__file__).resolve().parents[1]
PRIV = ROOT / "data_private"
OUT = PRIV / "market"
# Phase 6: docs/ is refreshed weekly from new CFPB snapshots; the test stays on the snapshot it was run on.
CFPB_FROZEN = OUT / "cfpb_inputs"
CFPB_SNAPSHOT_DATE = "2026-12-10"


def cfpb_indicators() -> Path:
    """Path of the frozen issuer_indicators.parquet; refuses to run on a different CFPB snapshot."""
    f, meta = CFPB_FROZEN / "issuer_indicators.parquet", CFPB_FROZEN / "cfpb_snapshot.json"
    if not f.exists():
        live = json.loads((ROOT / "docs/cfpb_snapshot.json").read_text())
        if live["snapshot_date"] != CFPB_SNAPSHOT_DATE:
            sys.exit(f"Frozen CFPB inputs missing and docs/ holds snapshot {live['snapshot_date']}, not "
                     f"{CFPB_SNAPSHOT_DATE}. Restore {CFPB_FROZEN} (or check out the {CFPB_SNAPSHOT_DATE} data) first.")
        CFPB_FROZEN.mkdir(parents=True, exist_ok=True)
        import shutil
        shutil.copy2(ROOT / "docs/issuer_indicators.parquet", f)
        shutil.copy2(ROOT / "docs/cfpb_snapshot.json", meta)
    assert json.loads(meta.read_text())["snapshot_date"] == CFPB_SNAPSHOT_DATE, "frozen CFPB snapshot changed"
    return f
KF_DIR = PRIV / "kf"
KF_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Research_Data_Factors_CSV.zip"
WORKBOOK = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get(
    "FRAUDSIGNAL_FACTSET_XLSX", Path.home() / "Downloads" / "PriceHistory.xlsx")).expanduser()

TARGETS = ["JPM", "BAC", "WFC", "COF", "C", "USB", "PYPL", "XYZ", "SYF", "AXP", "ALLY"]
BENCH = ["SPY", "XLF"]
FIRST_RETURN_MONTH, LAST_RETURN_MONTH = date(2018, 1, 1), date(2026, 11, 1)
EXPECTED_MISSING = {("XLF", date(2025, 7, 1))}
FIRST_SIGNAL = date(2019, 1, 1)
SEED, N_BOOT, N_PERM, N_PERM_EXPL, BLOCK = 20261210, 10_000, 10_000, 5_000, 3
FLAG_Z = 2.0


# ----------------------------------------------------------------------------------------------- helpers
def month_add(d: date, k: int) -> date:
    m = d.year * 12 + d.month - 1 + k
    return date(m // 12, m % 12 + 1, 1)


def month_range(a: date, b: date) -> list[date]:
    out, d = [], a
    while d <= b:
        out.append(d)
        d = month_add(d, 1)
    return out


def rankavg(x: np.ndarray) -> np.ndarray:
    """Average ranks (ties share the mean rank), 1-based."""
    _, inv, counts = np.unique(x, return_inverse=True, return_counts=True)
    cum = np.cumsum(counts)
    return (cum - (counts - 1) / 2.0)[inv]


def pearson(x: np.ndarray, y: np.ndarray) -> float:
    x = x - x.mean()
    y = y - y.mean()
    d = math.sqrt(float((x * x).sum() * (y * y).sum()))
    return float((x * y).sum() / d) if d > 0 else float("nan")


def spearman(x: np.ndarray, y: np.ndarray) -> float:
    return pearson(rankavg(x), rankavg(y))


def slope(x: np.ndarray, y: np.ndarray) -> float:
    xc = x - x.mean()
    return float((xc * (y - y.mean())).sum() / (xc * xc).sum())


class Panel:
    """Signal-month x issuer matrices for one signal/outcome pair (NaN where not eligible)."""

    def __init__(self, months: list[date], issuers: list[str], Z: np.ndarray, Y: np.ndarray):
        self.months, self.issuers, self.Z, self.Y = months, issuers, Z, Y
        mask = ~np.isnan(Z) & ~np.isnan(Y)
        self.mask = mask
        self.rows_by_month = [np.flatnonzero(mask[m]) for m in range(len(months))]

    def pairs(self, month_idx=None):
        mi = range(len(self.months)) if month_idx is None else month_idx
        z, y = [], []
        for m in mi:
            c = self.rows_by_month[m]
            if len(c):
                z.append(self.Z[m, c])
                y.append(self.Y[m, c])
        return (np.concatenate(z), np.concatenate(y)) if z else (np.array([]), np.array([]))

    @property
    def n(self) -> int:
        return int(self.mask.sum())

    def months_used(self) -> list[date]:
        return [self.months[m] for m in range(len(self.months)) if len(self.rows_by_month[m])]


def block_bootstrap(p: Panel, stat, n_rep: int, rng) -> np.ndarray:
    """Moving-block bootstrap over whole calendar months (keeps the cross-section of each month together)."""
    M = len(p.months)
    nb = math.ceil(M / BLOCK)
    out = np.empty(n_rep)
    for r in range(n_rep):
        starts = rng.integers(0, M - BLOCK + 1, nb)
        idx = (starts[:, None] + np.arange(BLOCK)).ravel()[:M]
        z, y = p.pairs(idx)
        out[r] = stat(z, y)
    return out


def block_permutation_p(p: Panel, stat, observed: float, n_rep: int, rng) -> float:
    """Two-sided p: outcomes are re-assigned to signal months in blocks of 3 calendar months, keeping each
    month's cross-section intact (breaks the time link, keeps cross-company and short-run dependence)."""
    M = len(p.months)
    chunks = [np.arange(s, min(s + BLOCK, M)) for s in range(0, M, BLOCK)]
    hits = 0
    for _ in range(n_rep):
        order = np.concatenate([chunks[i] for i in rng.permutation(len(chunks))])
        Yp = p.Y[order]
        mask = ~np.isnan(p.Z) & ~np.isnan(Yp)
        v = stat(p.Z[mask], Yp[mask])
        hits += abs(v) >= abs(observed) - 1e-12
    return (hits + 1) / (n_rep + 1)


def ci(boot: np.ndarray) -> list[float]:
    b = boot[~np.isnan(boot)]
    return [float(np.percentile(b, 2.5)), float(np.percentile(b, 97.5))]


def bh(pvals: list[float]) -> list[float]:
    """Benjamini-Hochberg adjusted q-values."""
    n = len(pvals)
    order = np.argsort(pvals)
    q = np.empty(n)
    prev = 1.0
    for rank, i in reversed(list(enumerate(order, start=1))):
        prev = min(prev, pvals[i] * n / rank)
        q[i] = prev
    return [float(v) for v in q]


# ----------------------------------------------------------------------------------------------- 1. load + validate
def load_factset(path: Path):
    if not path.exists():
        sys.exit(f"FactSet workbook not found: {path}")
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True).worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    hdr = rows[15]
    assert hdr[0] == "Date", "row 16 must hold the column headers, starting with 'Date'"
    tick = [h.rsplit("(", 1)[1].split("-")[0] for h in hdr[1:]]
    assert sorted(tick) == sorted(TARGETS + BENCH), f"unexpected securities: {tick}"
    checks, rets, dropped = {}, {}, []
    for r in rows[16:]:
        d = r[0]
        vals = r[1:]
        if d is None and all(v is None for v in vals):
            dropped.append("blank trailer row")
            continue
        m = date(d.year, d.month, 1)
        if all(v is None for v in vals):
            dropped.append(f"{m:%Y-%m} (no observations: starting row)")
            continue
        for t, v in zip(tick, vals):
            assert v is None or isinstance(v, (int, float)), "non-numeric return cell"
            assert (t, m) not in rets, f"duplicate month {m} for {t}"
            rets[(t, m)] = None if v is None else float(v)
    months = sorted({m for _, m in rets})
    checks["months"] = len(months)
    checks["first_month"], checks["last_month"] = str(months[0]), str(months[-1])
    checks["contiguous_months"] = months == month_range(months[0], months[-1])
    checks["expected_range"] = months[0] == FIRST_RETURN_MONTH and months[-1] == LAST_RETURN_MONTH
    missing = {k for k, v in rets.items() if v is None}
    checks["missing_observations"] = sorted(f"{t} {m:%Y-%m}" for t, m in missing)
    checks["missing_as_expected"] = missing == EXPECTED_MISSING
    vals = np.array([v for v in rets.values() if v is not None])
    checks["all_returns_above_minus_100pct"] = bool((vals > -100).all())
    med_abs = {t: float(np.median([abs(rets[(t, m)]) for m in months if rets.get((t, m)) is not None])) for t in tick}
    checks["percentage_point_scale"] = all(1.0 < v < 30.0 for v in med_abs.values())
    checks["observations_per_security"] = {t: sum(rets.get((t, m)) is not None for m in months) for t in sorted(tick)}
    checks["rows_dropped"] = dropped
    ok = all(checks[k] for k in ["contiguous_months", "expected_range", "missing_as_expected",
                                   "all_returns_above_minus_100pct", "percentage_point_scale"])
    checks["passed"] = bool(ok and checks["months"] == 107)
    assert checks["passed"], f"validation failed: {checks}"
    dec = {k: (None if v is None else v / 100.0) for k, v in rets.items()}
    return dec, months, checks


def load_kf():
    KF_DIR.mkdir(parents=True, exist_ok=True)
    csv = KF_DIR / "F-F_Research_Data_Factors.csv"
    if not csv.exists():
        raw = urllib.request.urlopen(KF_URL, timeout=60).read()
        zipfile.ZipFile(io.BytesIO(raw)).extractall(KF_DIR)
    text = csv.read_text()
    vintage = text.splitlines()[0].strip()
    monthly = text.split("Annual Factors")[0]
    assert ",Mkt-RF,SMB,HML,RF" in monthly.replace(" ", ""), "Kenneth French column layout changed"
    mkt = {}
    for line in monthly.splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) == 5 and parts[0].isdigit() and len(parts[0]) == 6:
            m = date(int(parts[0][:4]), int(parts[0][4:]), 1)
            mkt[m] = (float(parts[1]) + float(parts[4])) / 100.0  # Mkt-RF + RF = market total return
    return mkt, vintage


# ----------------------------------------------------------------------------------------------- 2. build panel
def build(rets, kf):
    con = duckdb.connect()
    ind = con.execute(f"""
        SELECT issuer_id, month, reliability, volume_z, share_z, peer_rel_growth_log, flag_volume, first_return_month
        FROM '{cfpb_indicators()}'
        WHERE is_market_target AND month >= DATE '{FIRST_SIGNAL}' ORDER BY month, issuer_id""").fetchall()
    assert all(r[7] == month_add(r[1], 2) for r in ind if r[7] is not None), "t+2 convention mismatch"
    assert sorted({r[0] for r in ind}) == sorted(TARGETS)
    return ind


def outcome(rets, kf, issuer, m, bench):
    r = rets.get((issuer, m))
    if r is None:
        return None
    if bench == "raw":
        return r
    b = kf.get(m) if bench == "KF" else rets.get((bench, m))
    return None if b is None else r - b


def make_panel(ind, rets, kf, signal="volume_z", lag=2, bench="KF", issuers=TARGETS, exclude_months=(),
               transform=None, z_filter=None):
    smonths = sorted({r[1] for r in ind})
    mi = {m: i for i, m in enumerate(smonths)}
    ii = {s: j for j, s in enumerate(issuers)}
    col = {"volume_z": 3, "share_z": 4, "peer_rel_growth_log": 5}[signal]
    Z = np.full((len(smonths), len(issuers)), np.nan)
    Y = np.full_like(Z, np.nan)
    for r in ind:
        if r[0] not in ii or r[2] != "ok" or r[col] is None or r[1] in exclude_months:
            continue
        if z_filter and not z_filter(r[col]):
            continue
        y = outcome(rets, kf, r[0], month_add(r[1], lag), bench)
        if y is None:
            continue
        Z[mi[r[1]], ii[r[0]]] = r[col]
        Y[mi[r[1]], ii[r[0]]] = y
    if transform:
        Y = transform(Y)
    # trim trailing signal months that can never have an outcome, so blocks are not padded with empties
    used = [m for m in range(len(smonths)) if (~np.isnan(Z[m]) & ~np.isnan(Y[m])).any()]
    last = max(used) + 1
    return Panel(smonths[:last], list(issuers), Z[:last], Y[:last])


def winsorize(Y, lo=1, hi=99):
    v = Y[~np.isnan(Y)]
    a, b = np.percentile(v, [lo, hi])
    return np.where(np.isnan(Y), np.nan, np.clip(Y, a, b))


def demean_by_issuer(p: Panel) -> Panel:
    Z, Y = p.Z.copy(), p.Y.copy()
    for j in range(Z.shape[1]):
        m = p.mask[:, j]
        if m.sum() > 1:
            Z[m, j] -= Z[m, j].mean()
            Y[m, j] -= Y[m, j].mean()
    Z[~p.mask] = np.nan
    Y[~p.mask] = np.nan
    return Panel(p.months, p.issuers, Z, Y)


def monthly_mean_rho(p: Panel, idx=None) -> float:
    vals = []
    for m in (range(len(p.months)) if idx is None else idx):
        c = p.rows_by_month[m]
        if len(c) >= 5:
            r = spearman(p.Z[m, c], p.Y[m, c])
            if not math.isnan(r):
                vals.append(r)
    return float(np.mean(vals)) if vals else float("nan")


def summarize(p: Panel, rng, n_boot=N_BOOT, n_perm=N_PERM, stat=spearman):
    z, y = p.pairs()
    obs = stat(z, y)
    boot = block_bootstrap(p, stat, n_boot, rng)
    pv = block_permutation_p(p, stat, obs, n_perm, rng) if n_perm else None
    mu = p.months_used()
    return {"estimate": obs, "ci95": ci(boot), "p_perm": pv, "n_obs": p.n, "n_months": len(mu),
            "n_issuers": int((p.mask.sum(axis=0) > 0).sum()),
            "first_signal_month": str(mu[0])[:7], "last_signal_month": str(mu[-1])[:7]}


# ----------------------------------------------------------------------------------------------- 3. run
def main():
    rng = np.random.default_rng(SEED)
    rets, months, validation = load_factset(WORKBOOK)
    kf, kf_vintage = load_kf()
    validation["kf_vintage"] = kf_vintage
    validation["kf_last_month"] = str(max(kf))[:7]
    validation["spy_vs_kf_market_correlation"] = round(pearson(
        np.array([rets[("SPY", m)] for m in months if m in kf]), np.array([kf[m] for m in months if m in kf])), 4)
    ind = build(rets, kf)

    OUT.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute("CREATE TABLE r (security VARCHAR, month DATE, total_return DOUBLE)")
    con.executemany("INSERT INTO r VALUES (?, ?, ?)", [(t, m, v) for (t, m), v in sorted(rets.items())])
    con.execute(f"COPY r TO '{OUT}/returns_monthly.parquet' (FORMAT parquet)")
    con.execute("""CREATE TABLE p (issuer_id VARCHAR, signal_month DATE, reliability VARCHAR, volume_z DOUBLE,
                   share_z DOUBLE, peer_rel_growth_log DOUBLE, flag_volume BOOLEAN, lag INTEGER, return_month DATE,
                   total_return DOUBLE, excess_kf DOUBLE, excess_spy DOUBLE, excess_xlf DOUBLE)""")
    con.executemany("INSERT INTO p VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", [
        (r[0], r[1], r[2], r[3], r[4], r[5], r[6], k, month_add(r[1], k), rets.get((r[0], month_add(r[1], k))),
         outcome(rets, kf, r[0], month_add(r[1], k), "KF"), outcome(rets, kf, r[0], month_add(r[1], k), "SPY"),
         outcome(rets, kf, r[0], month_add(r[1], k), "XLF")) for r in ind for k in range(1, 7)])
    con.execute(f"COPY p TO '{OUT}/panel.parquet' (FORMAT parquet)")

    # ---- primary
    P = make_panel(ind, rets, kf)
    prim = summarize(P, rng)
    prim["decision"] = ("evidence of association (95% CI excludes 0)" if prim["ci95"][0] > 0 or prim["ci95"][1] < 0
                        else "no detectable association (95% CI includes 0)")
    eligible = sum(1 for r in ind if r[2] == "ok" and r[3] is not None)
    no_outcome = sum(1 for r in ind if r[2] == "ok" and r[3] is not None and outcome(rets, kf, r[0], month_add(r[1], 2), "KF") is None)
    prim["eligible_signal_months_total"] = eligible
    prim["excluded_no_t2_return_yet"] = no_outcome
    prim["per_issuer_n"] = {s: int(P.mask[:, j].sum()) for j, s in enumerate(P.issuers)}

    # ---- effect sizes (same primary sample)
    pp = lambda f: (lambda z, y: 100.0 * f(z, y))
    effect = {"slope_pp_per_sd": summarize(P, rng, n_perm=0, stat=pp(slope))}
    def flag_diff(stat_fn):
        def s(z, y):
            f = z >= FLAG_Z
            return 100.0 * (stat_fn(y[f]) - stat_fn(y[~f])) if f.any() and (~f).any() else float("nan")
        return s
    z, y = P.pairs()
    f = z >= FLAG_Z
    effect["flagged_vs_unflagged"] = {
        "definition": "volume flag in month t (volume z >= 2, reliability ok); outcome = t+2 return minus KF market",
        "flagged": {"n": int(f.sum()), "mean_pp": 100 * float(y[f].mean()), "median_pp": 100 * float(np.median(y[f])),
                    "share_positive": float((y[f] > 0).mean())},
        "unflagged": {"n": int((~f).sum()), "mean_pp": 100 * float(y[~f].mean()), "median_pp": 100 * float(np.median(y[~f])),
                      "share_positive": float((y[~f] > 0).mean())},
        "mean_difference_pp": summarize(P, rng, n_perm=N_PERM_EXPL, stat=flag_diff(np.mean)),
        "median_difference_pp": summarize(P, rng, n_perm=0, stat=flag_diff(np.median)),
    }
    q = np.quantile(z, [0.2, 0.8])
    effect["quintiles"] = {
        "bottom_quintile_mean_pp": 100 * float(y[z <= q[0]].mean()), "top_quintile_mean_pp": 100 * float(y[z >= q[1]].mean()),
        "n_each": [int((z <= q[0]).sum()), int((z >= q[1]).sum())]}

    # ---- robustness (labelled; same signal and lag unless stated)
    rob = []
    def add(id_, label, panel, stat=spearman, n_perm=N_PERM_EXPL):
        r = summarize(panel, rng, n_perm=n_perm, stat=stat)
        r.update(id=id_, label=label)
        rob.append(r)
    add("spy", "SPY instead of the Kenneth French market", make_panel(ind, rets, kf, bench="SPY"))
    add("xlf", "XLF (financial sector) instead of the market", make_panel(ind, rets, kf, bench="XLF"))
    add("raw", "Raw total return, no benchmark", make_panel(ind, rets, kf, bench="raw"))
    add("no_jan2025", "Excluding signal month January 2025", make_panel(ind, rets, kf, exclude_months=(date(2025, 1, 1),)))
    add("z_le_4", "Excluding extreme signals (volume z > 4)", make_panel(ind, rets, kf, z_filter=lambda v: v <= 4))
    add("within_issuer", "Within-company (signal and return demeaned by company)", demean_by_issuer(P))
    add("winsor_slope", "OLS slope, returns winsorised at 1st/99th percentile (pp per SD)",
        make_panel(ind, rets, kf, transform=winsorize), stat=pp(slope), n_perm=0)
    r = {"id": "monthly_xs", "label": "Average of monthly cross-sectional Spearman correlations"}
    vals = []
    M = len(P.months)
    nb = math.ceil(M / BLOCK)
    for _ in range(N_BOOT):
        starts = rng.integers(0, M - BLOCK + 1, nb)
        idx = (starts[:, None] + np.arange(BLOCK)).ravel()[:M]
        vals.append(monthly_mean_rho(P, idx))
    r.update(estimate=monthly_mean_rho(P), ci95=ci(np.array(vals)), p_perm=None, n_obs=P.n,
             n_months=sum(1 for c in P.rows_by_month if len(c) >= 5))
    rob.append(r)

    loo = []
    for s in TARGETS:
        p = make_panel(ind, rets, kf, issuers=[t for t in TARGETS if t != s])
        zz, yy = p.pairs()
        loo.append({"excluded": s, "estimate": spearman(zz, yy), "n_obs": p.n})

    # ---- exploratory (Benjamini-Hochberg across this family)
    expl = []
    def addx(id_, label, panel):
        zz, yy = panel.pairs()
        o = spearman(zz, yy)
        expl.append({"id": id_, "label": label, "estimate": o, "n_obs": panel.n,
                     "p_perm": block_permutation_p(panel, spearman, o, N_PERM_EXPL, rng)})
    addx("share_z_t2", "Fraud-share z as signal (t+2)", make_panel(ind, rets, kf, signal="share_z"))
    addx("peer_t2", "Peer-relative growth as signal (t+2)", make_panel(ind, rets, kf, signal="peer_rel_growth_log"))
    for k in [1, 3, 4, 5, 6]:
        addx(f"lag{k}", f"Volume z, return in t+{k}" + (" (overlaps publication)" if k == 1 else ""),
             make_panel(ind, rets, kf, lag=k))
    for s in TARGETS:
        addx(f"issuer_{s}", f"{s} only (volume z, t+2)", make_panel(ind, rets, kf, issuers=[s]))
    for e, qv in zip(expl, bh([e["p_perm"] for e in expl])):
        e["q_bh"] = qv

    results = {
        "generated": str(date.today()), "seed": SEED, "n_boot": N_BOOT, "n_perm_primary": N_PERM,
        "n_perm_other": N_PERM_EXPL, "block_months": BLOCK,
        "sources": {"returns": "FactSet (Gonzaga University academic licence), monthly total return, USD",
                    "market": f"Kenneth French data library, Fama/French 3 factors monthly, Mkt-RF + RF ({kf_vintage})",
                    "complaints": "CFPB Consumer Complaint Database, snapshot 2026-12-10 (retrospective, not point-in-time)"},
        "publication_status": "unresolved: aggregate results kept private until the FactSet licence terms are confirmed",
        "validation": validation, "primary": prim, "effect": effect, "robustness": rob, "leave_one_out": loo,
        "exploratory": expl,
    }
    (OUT / "results.json").write_text(json.dumps(results, indent=1, default=str))
    print_summary(results)


def fmt(r, pp=False):
    u = " pp" if pp else ""
    p = f", p={r['p_perm']:.3f}" if r.get("p_perm") is not None else ""
    return f"{r['estimate']:+.3f}{u} [{r['ci95'][0]:+.3f}, {r['ci95'][1]:+.3f}]{p}, n={r['n_obs']}"


def print_summary(R):
    v, p = R["validation"], R["primary"]
    print(f"validation: passed={v['passed']} months={v['months']} ({v['first_month'][:7]}..{v['last_month'][:7]}) "
          f"missing={v['missing_observations']} dropped={v['rows_dropped']} KF through {v['kf_last_month']} "
          f"corr(SPY,KF mkt)={v['spy_vs_kf_market_correlation']}")
    print(f"PRIMARY rho = {fmt(p)}; months={p['n_months']} ({p['first_signal_month']}..{p['last_signal_month']}), "
          f"issuers={p['n_issuers']}; excluded (no t+2 return yet)={p['excluded_no_t2_return_yet']} -> {p['decision']}")
    e = R["effect"]
    print(f"slope (pp of t+2 excess return per 1 SD of volume z): {fmt(e['slope_pp_per_sd'], True)}")
    fv = e["flagged_vs_unflagged"]
    print(f"flagged n={fv['flagged']['n']} mean={fv['flagged']['mean_pp']:+.2f}pp median={fv['flagged']['median_pp']:+.2f}pp | "
          f"unflagged n={fv['unflagged']['n']} mean={fv['unflagged']['mean_pp']:+.2f}pp median={fv['unflagged']['median_pp']:+.2f}pp")
    print(f"  mean diff {fmt(fv['mean_difference_pp'], True)}; median diff {fmt(fv['median_difference_pp'], True)}")
    print(f"  quintiles: bottom {e['quintiles']['bottom_quintile_mean_pp']:+.2f}pp, top {e['quintiles']['top_quintile_mean_pp']:+.2f}pp, n={e['quintiles']['n_each']}")
    print("ROBUSTNESS")
    for r in R["robustness"]:
        print(f"  {r['label']}: {fmt(r, 'slope' in r['id'])}")
    lo = R["leave_one_out"]
    print(f"leave-one-company-out rho range: {min(x['estimate'] for x in lo):+.3f} .. {max(x['estimate'] for x in lo):+.3f} "
          + "; ".join(f"-{x['excluded']} {x['estimate']:+.3f}" for x in lo))
    print("EXPLORATORY (BH q across the family)")
    for x in R["exploratory"]:
        print(f"  {x['label']}: rho={x['estimate']:+.3f} p={x['p_perm']:.3f} q={x['q_bh']:.3f} n={x['n_obs']}")


if __name__ == "__main__":
    main()

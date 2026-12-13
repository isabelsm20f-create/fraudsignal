"""Tests for market/analysis.py on SYNTHETIC data only (no FactSet data is used or needed).

    .venv/bin/python tests/test_market.py
"""
import sys, tempfile
from datetime import date, datetime
from pathlib import Path
import numpy as np
import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "market"))
import analysis as A  # noqa: E402

results = []
def check(name, ok, detail=""):
    results.append(ok)
    print(f"[{'PASS' if ok else 'FAIL'}] {name}{(': ' + detail) if detail else ''}")

# ranks and Spearman against hand-computed values
check("average ranks with ties", A.rankavg(np.array([10, 20, 20, 5])).tolist() == [2.0, 3.5, 3.5, 1.0])
check("spearman perfect monotone = 1", abs(A.spearman(np.arange(10.0), np.exp(np.arange(10.0))) - 1) < 1e-12)
check("spearman reversed = -1", abs(A.spearman(np.arange(10.0), -np.arange(10.0)) + 1) < 1e-12)
x = np.array([1, 2, 3, 4, 5.0]); y = np.array([5, 6, 7, 8, 7.0])
# hand: ranks y = [1,2,3.5,5,3.5]; pearson of [1..5] with that = 0.8208
check("spearman with ties (hand value 0.8208)", abs(A.spearman(x, y) - 0.820782681668123) < 1e-9, f"{A.spearman(x, y):.6f}")
check("OLS slope", abs(A.slope(np.array([0, 1, 2.0]), np.array([1, 3, 5.0])) - 2) < 1e-12)

# Benjamini-Hochberg against a textbook example
q = A.bh([0.01, 0.04, 0.03, 0.20])
check("BH q-values", np.allclose(q, [0.04, 0.0533333, 0.0533333, 0.2], atol=1e-6), str([round(v, 4) for v in q]))

# calendar arithmetic used for the t+k join
check("month_add across year end", A.month_add(date(2025, 11, 1), 2) == date(2026, 1, 1))
check("month_add negative", A.month_add(date(2025, 1, 1), -1) == date(2024, 12, 1))

# bootstrap and permutation on a synthetic panel
rng = np.random.default_rng(1)
M, I = 90, 11
Z = rng.normal(size=(M, I)); common = rng.normal(size=(M, 1)) * 0.05
Y_null = common + rng.normal(scale=0.08, size=(M, I))
Y_sig = common - 0.03 * Z + rng.normal(scale=0.03, size=(M, I))
months = A.month_range(date(2019, 1, 1), A.month_add(date(2019, 1, 1), M - 1))
pn, ps = A.Panel(months, list("ABCDEFGHIJK"), Z, Y_null), A.Panel(months, list("ABCDEFGHIJK"), Z, Y_sig)
sn = A.summarize(pn, np.random.default_rng(7), n_boot=2000, n_perm=2000)
ss = A.summarize(ps, np.random.default_rng(7), n_boot=2000, n_perm=2000)
check("null panel: CI contains 0 and p not small", sn["ci95"][0] < 0 < sn["ci95"][1] and sn["p_perm"] > 0.05, f"{sn['estimate']:+.3f} {sn['ci95']} p={sn['p_perm']:.3f}")
check("signal panel: CI excludes 0, p small, negative", ss["ci95"][1] < 0 and ss["p_perm"] < 0.01, f"{ss['estimate']:+.3f} {ss['ci95']} p={ss['p_perm']:.4f}")
r1 = A.summarize(pn, np.random.default_rng(3), n_boot=300, n_perm=300)
r2 = A.summarize(pn, np.random.default_rng(3), n_boot=300, n_perm=300)
check("fixed seed reproduces results exactly", r1 == r2)
Zm = Z.copy(); Zm[5, 3] = np.nan
check("missing outcomes/signals are dropped, not imputed", A.Panel(months, list("ABCDEFGHIJK"), Zm, Y_null).n == M * I - 1)

# validation of the workbook layout, on a synthetic workbook with the FactSet structure
with tempfile.TemporaryDirectory() as d:
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Price History"
    ws.cell(1, 1, "synthetic"); names = ["XLF", "SPY", "ALLY", "AXP", "SYF", "XYZ", "PYPL", "USB", "C", "COF", "WFC", "BAC", "JPM"]
    ws.cell(16, 1, "Date")
    for j, t in enumerate(names): ws.cell(16, j + 2, f"Company {t} ({t}-US)")
    ms = list(reversed(A.month_range(date(2018, 1, 1), date(2026, 11, 1))))
    r = 17
    for m in ms:
        ws.cell(r, 1, datetime(m.year, m.month, 28))
        for j, t in enumerate(names):
            if not (t == "XLF" and m == date(2025, 7, 1)):
                ws.cell(r, j + 2, float(rng.normal(1, 6)))
        r += 1
    ws.cell(r, 1, datetime(2017, 12, 29))
    p = Path(d) / "synthetic.xlsx"; wb.save(p)
    rets, months_, v = A.load_factset(p)
    check("synthetic workbook validates (107 months, 1 expected gap, Dec 2017 dropped)", v["passed"] and v["months"] == 107 and len(v["rows_dropped"]) == 1)
    check("returns converted from percentage points to decimals", all(abs(x) < 1 for x in rets.values() if x is not None))
    ws.cell(20, 5).value = None; wb.save(p)
    try:
        A.load_factset(p); check("unexpected missing value is rejected", False)
    except AssertionError:
        check("unexpected missing value is rejected", True)

n_fail = results.count(False)
print(f"\n{len(results)} tests, {n_fail} failed")
sys.exit(1 if n_fail else 0)

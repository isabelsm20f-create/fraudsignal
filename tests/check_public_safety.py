"""Guards against publishing licensed FactSet data or results derived from it.

    .venv/bin/python tests/check_public_safety.py
Fails if anything restricted could reach docs/ (the public site) or a git commit.
"""
import json
import subprocess, sys
from pathlib import Path
import duckdb

ROOT = Path(__file__).resolve().parents[1]
res = []
def check(name, ok, detail=""):
    res.append(ok); print(f"[{'PASS' if ok else 'FAIL'}] {name}{(': ' + detail) if detail else ''}")
git = lambda *a: subprocess.run(["git", "-C", str(ROOT), *a], capture_output=True, text=True).stdout

tracked = git("ls-files").split("\n")
candidates = tracked + git("ls-files", "--others", "--exclude-standard").split("\n")  # what `git add -A` would take
check("nothing under data_private/ is tracked or addable", not any(f.startswith("data_private/") for f in candidates))
check("no spreadsheet is tracked or addable", not any(f.lower().endswith((".xlsx", ".xls", ".xlsm", ".csv")) and not f.startswith("reference/") for f in candidates),
      ", ".join(f for f in candidates if f.lower().endswith((".xlsx", ".xls", ".xlsm"))))
for p in ["PHASE5_SUMMARY.md", "FINAL_ANALYTICAL_REVIEW.md", "data_private/market/results.json", "data_private/market/audit.json", "data_private/market/panel.parquet", "data_private/market/returns_monthly.parquet", "data_private/preview_site/index.html"]:
    check(f"git ignores {p}", subprocess.run(["git", "-C", str(ROOT), "check-ignore", "-q", p]).returncode == 0)

docs = ROOT / "docs"
html = {f.name: f.read_text() for f in docs.glob("*.html")}
check("public pages carry no injected market results", not any("__FS_MARKET__ =" in t for t in html.values()))
REDIRECT_PAGES = {"overview.html", "geographic_intelligence.html", "report.html", "corporate_risk_monitor.html", "methodology.html", "alternative_data_research.html", "fraud_intelligence.html"}
check("public pages are not the private preview (noindex only on the redirect pages)",
      not any("PRIVATE PREVIEW" in t or ("noindex" in t and n not in REDIRECT_PAGES) for n, t in html.items()))
check("redirect pages contain nothing but the forward", all(len(html[n]) < 1500 and "location.replace" in html[n] for n in REDIRECT_PAGES if n in html))
bad_cols = []
con = duckdb.connect()
for f in docs.glob("*.parquet"):
    for (c,) in con.execute(f"SELECT column_name FROM (DESCRIBE SELECT * FROM '{f}')").fetchall():
        if any(k in c.lower() for k in ["total_return", "excess", "price", "spy", "xlf"]) :
            bad_cols.append(f"{f.name}:{c}")
check("no return or price columns in public data files", not bad_cols, ", ".join(bad_cols))
import re as _re
_pre_fields = set()
for _m in _re.finditer(r"<script>window\.__FS_PRE__ = (.*?);</script>", "".join(html.values())):
    for _q in json.loads(_m.group(1)).values():
        for _r in _q[:1]:
            _pre_fields.update(_r.keys())
_bad_pre = sorted(f for f in _pre_fields if any(k in f.lower() for k in ["total_return", "excess", "price", "spy", "xlf", "spearman", "factset"]))
check("no return or price fields in the build-time results inlined in pages", not _bad_pre, ", ".join(_bad_pre) or f"{len(_pre_fields)} field names checked")
check("no FactSet-derived files in docs/", not [p for p in docs.rglob("*") if any(k in p.name.lower() for k in ["factset", "pricehistory", "market_results", "returns"])])
blob = "".join(t for t in html.values())
check("results.json values not present in public pages", "Spearman ρ =" not in blob)

# Phase 6: the automated update and deployment must stay away from the private analysis
wf_lines = [(f.name, i + 1, l) for f in sorted((ROOT / ".github/workflows").glob("*.yml"))
            for i, l in enumerate(f.read_text().splitlines()) if not l.strip().startswith("#")]
hits = [f"{n}:{i}" for n, i, l in wf_lines
        if "::error::" not in l and any(k in l for k in ["market/", "data_private", "build:private", "preview:private", "FACTSET", "npm run market"])]
check("workflows never run the private analysis or touch data_private/", not hits, ", ".join(hits))
check("Pages deployment uploads docs/ only", (ROOT / ".github/workflows/deploy-pages.yml").exists() and
      "path: docs" in (ROOT / ".github/workflows/deploy-pages.yml").read_text())
hist = (docs / "update_history.json").read_text() if (docs / "update_history.json").exists() else ""
check("update history carries no market-analysis fields",
      not __import__("re").search(r"spearman|factset|excess_return|total_return|\brho\b", hist.lower()))
check("git ignores the update staging folder", subprocess.run(["git", "-C", str(ROOT), "check-ignore", "-q", "build/staging/x"]).returncode == 0)

n = res.count(False); print(f"\n{len(res)} checks, {n} failed"); sys.exit(1 if n else 0)

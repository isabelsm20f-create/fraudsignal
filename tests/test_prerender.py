"""Checks of the build-time query results (Phase 7) and of the emerging-trends figures shown on the site.

Run after `npm run build`:
  .venv/bin/python tests/test_prerender.py   → exit 1 on failure

1. build/prerender.json was made from the data now in docs/ and is inlined, unchanged, in each page.
2. No query that depends on a filter (a Malloy given) was prerendered: its result would be wrong for other filter values.
3. Every emerging-trend figure computed on the site by dashboards/_lib/trends.js (counts in both periods,
   variability factor, interval and result) matches an independent Python implementation working directly
   on the Parquet files with DuckDB SQL, for both the 3- and 12-month comparisons.
"""
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "docs"
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"[{'PASS' if ok else 'FAIL'}] {name}{' — ' + detail if detail else ''}")


pre = json.loads((ROOT / "build/prerender.json").read_text())
con = duckdb.connect()
lc = str(con.execute(f"SELECT last_complete_month FROM '{D}/snapshot.parquet'").fetchone()[0])

# ---- 1. fresh and inlined
meta = pre["states"]["site_meta"][0]
check("prerendered snapshot is the published one", meta["last_complete_month"][:10] == lc
      and meta["snapshot_date"][:10] == json.loads((D / "cfpb_snapshot.json").read_text())["snapshot_date"], meta["last_complete_month"][:10])
def same(a, b, path="$"):
    """Exact match of structure, keys, text and integers; floats may differ by 1e-9 relative (serialisation noise:
    re-running a query can change the 15th-16th significant digit, which no page displays). Returns the first difference."""
    if isinstance(a, float) or isinstance(b, float):
        ok = isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool) \
            and math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-12)
        return None if ok else f"{path}: {a!r} vs {b!r}"
    if type(a) is not type(b):
        return f"{path}: type {type(a).__name__} vs {type(b).__name__}"
    if isinstance(a, dict):
        if a.keys() != b.keys():
            return f"{path}: keys {sorted(a)} vs {sorted(b)}"
        return next((d for k in a if (d := same(a[k], b[k], f"{path}.{k}"))), None)
    if isinstance(a, list):
        if len(a) != len(b):
            return f"{path}: {len(a)} vs {len(b)} items"
        return next((d for i, (x, y) in enumerate(zip(a, b)) if (d := same(x, y, f"{path}[{i}]"))), None)
    return None if a == b else f"{path}: {a!r} vs {b!r}"


STATIC_PAGES = {"home": "index"}   # site/pages/*.malloy: figures are rendered into the static HTML, not inlined
for slug, rows in pre.items():
    if slug in STATIC_PAGES:
        continue
    html = (D / f"{slug}.html").read_text()
    m = re.search(r"<script>window\.__FS_PRE__ = (.*?);</script>", html)
    inl = json.loads(m.group(1)) if m else None
    diff = "no inlined results" if inl is None else same(rows, inl)
    check(f"{slug}.html carries its build-time results (floats to 1e-9)", diff is None, f"{len(rows)} queries" + (f"; {diff}" if diff else ""))
home = (D / "index.html").read_text()
check("index.html is the static home page (no Malloy runtime) with its build-time figures",
      "assets/chunk-" not in home and 'data-lang-block="en"' in home and 'data-lang-block="es"' in home
      and pre["home"]["home_latest_alert"][0]["title"].replace("&", "&amp;") in home)
for old, new in {"overview": "./", "geographic_intelligence": "./states.html", "report": "./help.html", "corporate_risk_monitor": "./corporate.html",
                 "methodology": "./methods.html", "alternative_data_research": "./case-studies.html", "fraud_intelligence": "./trends.html#explorer"}.items():
    t = (D / f"{old}.html").read_text()
    check(f"{old}.html redirects to {new} (relative, keeps query and fragment)", f'var to={json.dumps(new)}' in t and "location.replace(to+s+(location.hash||f))" in t)

# ---- 2. no filter-dependent query prerendered
for f in sorted((ROOT / "dashboards").glob("*.malloy")):
    text = f.read_text()
    blocks = re.split(r"\n(?=(?:query|source):)", text)
    dep_src = {re.match(r"source:\s*(\w+)", b).group(1) for b in blocks if b.startswith("source:") and re.search(r"\$[A-Z_]", b)}
    dep = [re.match(r"query:\s*(\w+)", b).group(1) for b in blocks if b.startswith("query:")
           and (re.search(r"\$[A-Z_]", b) or any(re.search(rf"\b{s}\b", b) for s in dep_src))]
    leaked = [q for q in dep if q in pre.get(f.stem, {})]
    check(f"{f.name}: filter-dependent queries run in the browser, not prerendered", not leaked, f"{len(dep)} filter-dependent; leaked: {leaked or 'none'}")

# ---- 3. emerging trends: site (trends.js) vs independent Python
def monthly(sql):
    out = {}
    for key, label, m, n, regime in con.execute(sql).fetchall():
        e = out.setdefault(key, {"label": label, "n": {}, "regime": {}})
        back = (int(lc[:4]) - m.year) * 12 + int(lc[5:7]) - m.month
        if 0 <= back < 36:
            e["n"][back] = e["n"].get(back, 0) + n
            if regime is not None:
                e["regime"][back] = regime
    return out


W = "fraud_class='direct_fraud' AND NOT respondent_is_credit_bureau"
SRC = {
    "type": (monthly(f"SELECT fraud_type, fraud_type, month, sum(complaints), NULL FROM '{D}/cfpb_national_month.parquet' WHERE {W} GROUP BY ALL"), 100),
    "channel": (monthly(f"SELECT channel, channel, month, sum(complaints), NULL FROM '{D}/cfpb_national_month.parquet' WHERE {W} GROUP BY ALL"), 100),
    "state": (monthly(f"""SELECT state, state, month, sum(complaints), NULL FROM '{D}/cfpb_state_month.parquet' WHERE {W}
                         AND state IN (SELECT state FROM '{D}/state_month_population.parquet') GROUP BY ALL"""), 50),
    "issuer": (monthly(f"SELECT issuer_id, issuer_id, month, direct_n, baseline_regime FROM '{D}/issuer_month.parquet'"), 100),
}


def py_trend(e, w, min_n):
    cnt = [e["n"].get(m, 0) for m in range(36)]
    a, b = sum(cnt[0:w]), sum(cnt[12:12 + w])
    base = cnt[w:w + 12]
    mean = sum(base) / 12
    var = sum((x - mean) ** 2 for x in base) / 11
    phi = max(1.0, var / mean) if mean > 0 else 1.0
    regs = {e["regime"][m] for m in list(range(0, w)) + list(range(12, 12 + w)) if m in e["regime"]}
    if len(regs) > 1:
        return dict(a=a, b=b, phi=phi, status="not_comparable", lo95=None)
    if b == 0:
        return dict(a=a, b=b, phi=phi, status="new" if a >= min_n else "too_few", lo95=None)
    if min(a, b) < min_n:
        return dict(a=a, b=b, phi=phi, status="too_few", lo95=None)
    lr, se = math.log(a / b), math.sqrt(phi * (1 / a + 1 / b))
    lo, hi = math.exp(lr - 1.959964 * se) - 1, math.exp(lr + 1.959964 * se) - 1
    ch = a / b - 1
    st = "rise" if ch >= 0.2 and lo > 0 else "fall" if ch <= -0.2 and hi < 0 else "no_clear_change"
    return dict(a=a, b=b, phi=phi, status=st, lo95=lo)


js = """
import { readFileSync } from "node:fs";
import { allTrends } from "./dashboards/_lib/trends.js";
const p = JSON.parse(readFileSync("build/prerender.json", "utf8")).trends;
const last = p.site_meta[0].last_complete_month;
const out = {};
for (const w of [3, 12]) out[w] = allTrends(p, last, w).map((t) => ({ dim: t.dimension, key: t.key, a: t.a, b: t.b, phi: t.phi, status: t.status, lo95: t.lo95 }));
process.stdout.write(JSON.stringify(out));
"""
site = json.loads(subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
for w in ("3", "12"):
    got = {(t["dim"], t["key"]): t for t in site[w]}
    exp = {(dim, k): py_trend(e, int(w), mn) for dim, (src, mn) in SRC.items() for k, e in src.items()
           if any(e["n"].values())}
    missing = sorted(set(exp) ^ set(got))
    bad = []
    for k, e in exp.items():
        g = got.get(k)
        if g is None:
            continue
        same = g["a"] == e["a"] and g["b"] == e["b"] and math.isclose(g["phi"], e["phi"], rel_tol=1e-9) and g["status"] == e["status"] \
            and ((g["lo95"] is None and e["lo95"] is None) or (g["lo95"] is not None and e["lo95"] is not None and math.isclose(g["lo95"], e["lo95"], rel_tol=1e-6, abs_tol=1e-9)))
        if not same:
            bad.append((k, g, e))
    n_clear = sum(1 for e in exp.values() if e["status"] in ("rise", "fall"))
    check(f"{w}-month trends: site figures equal the independent recomputation", not bad and not missing,
          f"{len(exp)} categories, {n_clear} clear changes" + (f"; mismatches {bad[:2]}" if bad else "") + (f"; category sets differ {missing[:4]}" if missing else ""))

# ---- self-hosted DuckDB extensions (independent user test, 14 Dec 2026: a network blocked extensions.duckdb.org)
import hashlib
_ext = ROOT / "site/vendor/duckdb-extensions"
_man = json.loads((_ext / "manifest.json").read_text())
_bad = [rel for rel, m in _man["files"].items()
        if not (ROOT / "docs/duckdb/extensions" / rel).exists()
        or hashlib.sha256((ROOT / "docs/duckdb/extensions" / rel).read_bytes()).hexdigest() != m["sha256"]]
_lic = sorted(p.name for p in (ROOT / "docs/duckdb/extensions/LICENSES").glob("*.txt"))
check("DuckDB extensions are served by the site, identical to the official files (SHA-256), with their licence texts",
      not _bad and len(_lic) >= 8 and "extensions/" in (ROOT / "docs/duckdb/NOTICE.txt").read_text(),
      f"{len(_man['files'])} files, {len(_lic)} licence texts" + (f"; missing or changed: {_bad}" if _bad else ""))
_chunks = [p for p in (ROOT / "docs/assets").glob("*.js") if "DuckDBWASMConnection" in p.read_text(errors="ignore")]
check("the engine is told to install extensions from this site (custom_extension_repository), not extensions.duckdb.org",
      len(_chunks) == 1 and "custom_extension_repository" in _chunks[0].read_text() and "this.__fsExt" in _chunks[0].read_text(),
      ", ".join(p.name for p in _chunks))

print(f"\n{len(results)} checks, {results.count(False)} failed")
sys.exit(0 if all(results) else 1)

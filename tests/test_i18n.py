"""Bilingual checks (Phase 9): i18n/en.json and i18n/es.json, the data labels and the language-specific links.

    .venv/bin/python tests/test_i18n.py
"""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"[{'PASS' if ok else 'FAIL'}] {name}{' — ' + str(detail) if detail else ''}")


def flat(d, p=""):
    out = {}
    for k, v in d.items():
        if k == "_meta":
            continue
        if isinstance(v, dict):
            out.update(flat(v, p + k + "."))
        else:
            out[p + k] = v
    return out


en = flat(json.loads((ROOT / "i18n/en.json").read_text()))
es = flat(json.loads((ROOT / "i18n/es.json").read_text()))
check("same keys in English and Spanish", en.keys() == es.keys(), sorted(en.keys() ^ es.keys())[:8])
empty = [k for k in en if not str(en[k]).strip() and str(es.get(k, "")).strip()] + [k for k in es if not str(es[k]).strip() and str(en.get(k, "")).strip()]
check("no string is empty in one language only (deliberately empty ones are empty in both or only in English)",
      not [k for k in es if not str(es[k]).strip() and str(en.get(k, "")).strip()], empty[:5])
ph = lambda s: sorted(set(re.findall(r"\{(\w+)\}", str(s))))
bad = [k for k in en if ph(en[k]) != ph(es.get(k, ""))]
check("same {placeholders} in both languages", not bad, bad[:6])

# every t("key") used in pages exists
used = set()
for f in [*ROOT.glob("dashboards/*.jsx"), *ROOT.glob("dashboards/_lib/*.jsx"), *ROOT.glob("site/pages/*.jsx")]:
    src = f.read_text()
    # a page-local helper  const T = (k, v) => t(`ns.${k}`, v)  prefixes its keys with the page's namespace
    ns = re.search(r"const T = \(k, v\) => t\(`(\w+)\.\$\{k\}`", src)
    for k in re.findall(r'\bT\(\s*["`]([a-zA-Z0-9_.]+)["`]', src):
        used.add(f"{ns.group(1)}.{k}" if ns else k)
    used |= set(re.findall(r'\b(?:t|tj)\(\s*["`]([a-zA-Z0-9_.]+)["`]', src))
missing = sorted(u for u in used if u not in en and not any(k.startswith(u + ".") for k in en))
check(f"every translation key used in the pages exists ({len(used)} keys)", not missing, missing[:8])

# data labels: every key has both languages; every FTC/IC3 label in the data has a key
labels = {r["key"]: r for r in csv.DictReader((ROOT / "reference/radar/labels_i18n.csv").open())}
check("data labels: English and Spanish for every key", all(r["en"].strip() and r["es"].strip() for r in labels.values()), len(labels))
try:
    import duckdb
    R = ROOT / "docs/radar"
    need = {
        "ftc_category.": f"SELECT DISTINCT category FROM '{R}/ftc_state_top_categories.parquet' UNION SELECT DISTINCT category FROM '{R}/ftc_fraud_category_losses.parquet'",
        "contact.": f"SELECT DISTINCT contact_method FROM '{R}/ftc_contact_methods.parquet'",
        "payment.": f"SELECT DISTINCT payment_method FROM '{R}/ftc_payment_methods.parquet'",
        "age.": f"SELECT DISTINCT age_band FROM '{R}/ftc_age.parquet'",
    }
    for prefix, q in need.items():
        vals = [v for (v,) in duckdb.sql(q).fetchall() if v is not None]
        miss = [v for v in vals if prefix + v not in labels]
        check(f"every {prefix[:-1]} in the data has a translation ({len(vals)})", not miss, miss[:5])
except Exception as e:  # noqa: BLE001
    check("data label coverage", False, e)

# Spanish pages: what serves English is never presented as Spanish
help_src = (ROOT / "site/pages/Help.jsx").read_text()
check("Help (Spanish) uses the FTC's Spanish reporting sites", "https://reportefraude.ftc.gov/" in help_src and "https://www.robodeidentidad.gov/" in help_src)
res = {r["id"]: r for r in csv.DictReader((ROOT / "reference/radar/spanish_resources.csv").open())}
english_served = [r["url"] for r in res.values() if r["language_verified"] == "en"]
es_listed = re.findall(r'href: "([^"]+)", en:', help_src)
check("no page that serves English is listed under 'Help in Spanish'", not set(es_listed) & set(english_served), es_listed)
check("every 'Help in Spanish' link is in spanish_resources.csv", all(u in {r["url"] for r in res.values()} for u in es_listed), es_listed)
check("Spanish strings mark English-only pages", sum("(en inglés)" in str(v) for v in es.values()) >= 5)

# attribution stays in English and exact
shell = (ROOT / "dashboards/_lib/shell.jsx").read_text()
check("footer attribution exact, marked English and not a translatable string",
      '<p className="attr" lang="en">' in shell and "Independent research project by Isabel Sanz Möller" in shell and "MS Business Analytics — Gonzaga University" in shell
      and not any("Independent research project" in str(v) or "MS Business Analytics" in str(v) for v in [*en.values(), *es.values()]))
check("image credit in both languages", "Isabel Sanz Möller" in en["footer.imageCredit"] and "Isabel Sanz Möller" in es["footer.imageCredit"])

n_fail = results.count(False)
print(f"\n{len(results)} checks, {n_fail} failed")
sys.exit(1 if n_fail else 0)

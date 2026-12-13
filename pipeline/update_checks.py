"""Checks that compare a freshly built snapshot (staging) with the one currently published (docs/).

Used by pipeline/update.py after the normal validation suite (90_validate.py) has passed. These checks
catch what a single-snapshot validation cannot: data that went backwards, unusually large revisions of
months that were already published, and changes to the CFPB complaint taxonomy (new products, issues or
sub-issues) that the fraud classification rules do not cover yet.

Every check returns PASS, WARN (published, but recorded in the update history and the run summary) or
FAIL (the update is rejected and the previous dataset stays online). Thresholds are deliberately
conservative judgment calls, documented next to each check; tests/test_update.py exercises each of them.

Only public CFPB / Census aggregates are read. Nothing here touches data_private/.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import duckdb

# ---- thresholds (see PHASE6_SUMMARY.md for the reasoning)
MAX_TOTAL_DROP = 0.02          # FAIL if the database shrinks by more than 2% between snapshots
SETTLED_LAG_MONTHS = 3         # months at least this far before the old cutoff are "settled"
REVISION_WARN = 0.02           # a settled month whose count changes by more than 2% -> WARN
REVISION_FAIL = 0.10           # ... by more than 10% (and by at least REVISION_MIN_ABS complaints) -> FAIL
REVISION_MIN_ABS = 200
NEW_PRODUCT_FAIL_N = 50        # a new product name that falls into 'Other financial services' with >= 50 complaints
FRAUDLIKE_UNCLASSIFIED_FAIL_N = 25
NEW_LABEL_SHARE_WARN = 0.02    # share of the latest complete month in labels first seen in this snapshot
NEW_LABEL_SHARE_FAIL = 0.10
FRAUD_KEYWORDS = r"(fraud|scam|identity|unauthori|stolen|theft|imperson|phish|did not purchase|did not make)"

PUBLISHED_FILES = [
    "cfpb_snapshot.json", "cfpb_national_month.parquet", "cfpb_state_month.parquet", "cfpb_company_month.parquet",
    "fraud_taxonomy.parquet", "state_population.parquet", "issuer_month.parquet", "issuer_indicators.parquet",
    "company_xwalk.parquet", "corporate_events.parquet", "regulatory_events.parquet", "snapshot.parquet",
    "issuers.parquet", "state_month_population.parquet", "regulatory_event_issuers.parquet",
    "event_windows.parquet", "taxonomy_rules.parquet", "issuer_product_month.parquet",
]


class Results:
    def __init__(self):
        self.items: list[dict] = []

    def add(self, name, status, detail, data=None):
        assert status in ("PASS", "WARN", "FAIL")
        self.items.append({"check": name, "status": status, "detail": detail, **({"data": data} if data else {})})
        print(f"[{status}] {name}: {detail}")

    @property
    def failed(self):
        return [i for i in self.items if i["status"] == "FAIL"]

    @property
    def warned(self):
        return [i for i in self.items if i["status"] == "WARN"]


def _meta(d: Path) -> dict:
    return json.loads((d / "cfpb_snapshot.json").read_text())


def compare(old: Path, new: Path, res: Results | None = None) -> Results:
    """old = currently published folder (docs/), new = staging folder. Both hold PUBLISHED_FILES."""
    res = res or Results()
    con = duckdb.connect()
    if not (old / "cfpb_snapshot.json").exists():
        res.add("previous snapshot available", "WARN", "no published snapshot to compare with (first run)")
        return res
    mo, mn = _meta(old), _meta(new)

    # 1. the data must not go backwards
    ok = mn["snapshot_date"] >= mo["snapshot_date"] and mn["last_complete_month"] >= mo["last_complete_month"]
    res.add("snapshot is not older than the published one", "PASS" if ok else "FAIL",
            f"published {mo['snapshot_date']} (complete to {mo['last_complete_month'][:7]}), "
            f"new {mn['snapshot_date']} (complete to {mn['last_complete_month'][:7]})")

    # 2. mass deletion guard. The CFPB removes some complaints over time, but never a large share at once.
    to, tn = mo["total_complaints"], mn["total_complaints"]
    drop = (to - tn) / to
    res.add("total complaints did not shrink by more than 2%", "FAIL" if drop > MAX_TOTAL_DROP else "PASS",
            f"{to:,} -> {tn:,} ({tn - to:+,})", {"total_old": to, "total_new": tn})

    # 3. revisions to months that were already published
    def monthly(d, where=""):
        return dict(con.execute(f"""SELECT strftime(month, '%Y-%m'), sum(complaints)::BIGINT
                                    FROM '{d / 'cfpb_national_month.parquet'}' {where} GROUP BY 1""").fetchall())
    old_lc = mo["last_complete_month"][:7]
    y, m = int(old_lc[:4]), int(old_lc[5:7]) - SETTLED_LAG_MONTHS
    while m < 1:
        y, m = y - 1, m + 12
    settled_cut = f"{y:04d}-{m:02d}"
    rev = {}
    for label, where in (("all complaints", ""), ("direct fraud, eligible products",
                                                    "WHERE fraud_class='direct_fraud' AND is_eligible")):
        a, b = monthly(old, where), monthly(new, where)
        months = sorted(k for k in a if k <= old_lc)
        changed = [(k, a[k], b.get(k, 0)) for k in months if a[k] != b.get(k, 0)]
        settled = [(k, x, z, (z - x) / x if x else float("inf")) for k, x, z in changed if k <= settled_cut]
        worst = max(settled, key=lambda r: abs(r[3]), default=None)
        status = "PASS"
        if worst and abs(worst[3]) > REVISION_WARN:
            status = "WARN"
        if worst and abs(worst[3]) > REVISION_FAIL and abs(worst[2] - worst[1]) >= REVISION_MIN_ABS:
            status = "FAIL"
        net = sum(z - x for _, x, z in changed)
        rev[label] = {"months_compared": len(months), "months_revised": len(changed), "net_change": net,
                      "settled_months_revised": len(settled),
                      "largest_settled_revision": ({"month": worst[0], "old": worst[1], "new": worst[2],
                                                    "pct": round(worst[3] * 100, 3)} if worst else None)}
        res.add(f"revisions to published months ({label})", status,
                f"{len(changed)} of {len(months)} months changed, net {net:+,}; largest change in a settled month "
                f"(to {settled_cut}): " + (f"{worst[0]} {worst[1]:,} -> {worst[2]:,} ({worst[3]*100:+.2f}%)" if worst else "none"),
                rev[label])

    # 4. tracked companies: none may disappear, and every published issuer-month must still exist
    oi = set(r[0] for r in con.execute(f"SELECT DISTINCT issuer_id FROM '{old / 'issuer_indicators.parquet'}'").fetchall())
    ni = set(r[0] for r in con.execute(f"SELECT DISTINCT issuer_id FROM '{new / 'issuer_indicators.parquet'}'").fetchall())
    res.add("every tracked company is still in the panel", "PASS" if oi <= ni else "FAIL",
            f"{len(ni)} companies" + (f"; missing: {sorted(oi - ni)}" if oi - ni else ""))
    flips = con.execute(f"""
      SELECT count(*), count(*) FILTER (WHERE o.flag_volume <> n.flag_volume OR o.flag_share <> n.flag_share
                                         OR o.flag_peer <> n.flag_peer)
      FROM '{old / 'issuer_indicators.parquet'}' o JOIN '{new / 'issuer_indicators.parquet'}' n USING (issuer_id, month)
    """).fetchone()
    res.add("published indicator flags changed by revisions (recorded, not an error)", "PASS",
            f"{flips[1]} of {flips[0]} published issuer-months changed at least one flag",
            {"issuer_months_compared": flips[0], "issuer_months_flag_changed": flips[1]})

    # 5. taxonomy drift
    ot = f"'{old / 'fraud_taxonomy.parquet'}'"
    nt = f"'{new / 'fraud_taxonomy.parquet'}'"
    new_products = con.execute(f"""
      SELECT product, product_group, sum(complaints)::BIGINT FROM {nt}
      WHERE product NOT IN (SELECT DISTINCT product FROM {ot}) GROUP BY 1, 2 ORDER BY 3 DESC""").fetchall()
    unmapped = [p for p in new_products if p[1] == "Other financial services" and p[2] >= NEW_PRODUCT_FAIL_N]
    res.add("no new CFPB product names outside the product-group mapping",
            "FAIL" if unmapped else ("WARN" if new_products else "PASS"),
            ("; ".join(f"'{p}' -> {g} ({n:,})" for p, g, n in new_products) or "none")
            + (" — add them to PRODUCT_GROUP_SQL in pipeline/20_cfpb_aggregate.py" if unmapped else ""),
            {"new_products": [list(p) for p in new_products]} if new_products else None)

    new_combos = con.execute(f"""
      SELECT n.product, n.issue, n.sub_issue, n.fraud_class, n.complaints FROM {nt} n
      ANTI JOIN {ot} o USING (product, issue, sub_issue) ORDER BY n.complaints DESC""").fetchall()
    fraudlike = [c for c in new_combos if c[3] == "none" and re.search(FRAUD_KEYWORDS, (c[1] + " " + c[2]).lower())]
    fl_fail = [c for c in fraudlike if c[4] >= FRAUDLIKE_UNCLASSIFIED_FAIL_N]
    res.add("no new fraud-like labels left unclassified",
            "FAIL" if fl_fail else ("WARN" if fraudlike else "PASS"),
            ("; ".join(f"'{i}' / '{s}' under '{p}' ({n:,})" for p, i, s, _, n in fraudlike[:10]) or "none")
            + (" — review reference/fraud_taxonomy_rules.csv" if fraudlike else ""),
            {"fraudlike_unclassified": [list(c) for c in fraudlike]} if fraudlike else None)
    res.add("new product/issue/sub-issue combinations (recorded)", "WARN" if new_combos else "PASS",
            f"{len(new_combos)} new combinations, {sum(c[4] for c in new_combos):,} complaints"
            + ("; largest: " + "; ".join(f"'{i}' / '{s}' ({n:,})" for _, i, s, _, n in new_combos[:3]) if new_combos else ""),
            {"new_combinations": [list(c) for c in new_combos[:50]]} if new_combos else None)

    # share of the latest complete month that falls in labels never seen before: a taxonomy overhaul
    # (as in April 2017 and August 2023) shows up here before it distorts the trend charts
    # Taxonomy overhaul guard (as in April 2017 and August 2023): complaints filed under labels that did not
    # exist in the published snapshot, relative to one month of complaints. All of them count, whatever month
    # they were received in, so this is an upper bound on the share of the latest month that uses new labels.
    lc = mn["last_complete_month"]
    in_new = sum(c[4] for c in new_combos)
    month_total = con.execute(f"""SELECT sum(complaints) FROM '{new / 'cfpb_national_month.parquet'}'
                                  WHERE month = DATE '{lc}'""").fetchone()[0] or 0
    frac = in_new / month_total if month_total else 0.0
    res.add("latest complete month mostly uses known labels (taxonomy overhaul guard)",
            "FAIL" if frac > NEW_LABEL_SHARE_FAIL else ("WARN" if frac > NEW_LABEL_SHARE_WARN else "PASS"),
            f"{in_new:,} complaints under new labels = at most {frac:.2%} of {lc[:7]} ({month_total:,} complaints)",
            {"new_label_share_upper_bound": round(frac, 5)})

    retired = con.execute(f"""
      SELECT o.product, o.issue, o.sub_issue, o.complaints FROM {ot} o ANTI JOIN {nt} n USING (product, issue, sub_issue)
      WHERE o.last_seen >= DATE '{mo['snapshot_date']}' - INTERVAL 180 DAY ORDER BY o.complaints DESC""").fetchall()
    res.add("no recently used labels disappeared", "WARN" if retired else "PASS",
            ("; ".join(f"'{i}' / '{s}' ({n:,})" for _, i, s, n in retired[:5]) or "none"),
            {"retired_labels": [list(r) for r in retired[:50]]} if retired else None)
    return res


def year_filter_check(root: Path, new: Path, res: Results) -> Results:
    """The default year filter (givens.malloy) is open-ended (">= 2018"), so new years appear automatically.
    Warn if it has been changed to a closed range that the data have outgrown."""
    src = (root / "givens.malloy").read_text()
    last_year = int(_meta(new)["last_complete_month"][:4])
    closed = re.search(r"YEAR_RANGE :: filter<number> is f'\[(\d{4}) to (\d{4})\]'", src)
    if re.search(r"YEAR_RANGE :: filter<number> is f'>=? ?\d{4}'", src):
        res.add("site year filters cover the data", "PASS", f"open-ended default year filter; data reach {last_year}")
    elif closed and last_year > int(closed.group(2)):
        res.add("site year filters cover the data", "WARN",
                f"data now include {last_year} but the default year filter in givens.malloy ends at {closed.group(2)}")
    else:
        res.add("site year filters cover the data", "PASS",
                f"default year filter ends at {closed.group(2) if closed else '?'}, data at {last_year}")
    return res

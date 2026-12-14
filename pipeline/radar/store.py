"""Typed Parquet writing/reading for the Fraud Radar tables (DuckDB only, no pandas)."""
import json
import shutil
from pathlib import Path

import duckdb

# table -> ordered {column: DuckDB type}. The schema is the contract with radar.malloy and the tests.
SCHEMAS = {
    "ic3_record_flags": {"year": "INTEGER", "state": "VARCHAR", "label": "VARCHAR", "measure": "VARCHAR",
                         "status": "VARCHAR", "reason": "VARCHAR", "evidence": "VARCHAR"},
    "ic3_revisions": {"detected": "DATE", "table_name": "VARCHAR", "year": "INTEGER", "state": "VARCHAR", "item": "VARCHAR",
                      "field": "VARCHAR", "change": "VARCHAR", "old_value": "DOUBLE", "new_value": "DOUBLE"},
    "ic3_year_rules": {"year": "INTEGER", "count_unit": "VARCHAR", "crime_type_rule": "VARCHAR",
                       "crime_types_additive": "BOOLEAN", "rule_evidence": "VARCHAR"},
    "ic3_state_totals": {"year": "INTEGER", "state": "VARCHAR", "state_name": "VARCHAR", "location_kind": "VARCHAR",
                         "count_unit": "VARCHAR", "reported_count": "BIGINT", "count_rank": "INTEGER",
                         "reported_loss_usd": "DOUBLE", "loss_rank": "INTEGER", "count_page": "INTEGER", "loss_page": "INTEGER"},
    "ic3_state_crime": {"year": "INTEGER", "state": "VARCHAR", "label": "VARCHAR", "label_kind": "VARCHAR",
                        "victim_count": "BIGINT", "victim_loss_usd": "DOUBLE", "subject_count": "BIGINT",
                        "subject_loss_usd": "DOUBLE", "loss_comparable": "BOOLEAN", "loss_flag": "VARCHAR"},
    "ic3_state_age": {"year": "INTEGER", "state": "VARCHAR", "age_band": "VARCHAR", "victim_count": "BIGINT",
                      "victim_loss_usd": "DOUBLE"},
    "ftc_reports_by_year": {"edition": "INTEGER", "year": "INTEGER", "reports": "BIGINT", "fraud": "BIGINT",
                            "identity_theft": "BIGINT", "other": "BIGINT"},
    "ftc_categories": {"edition": "INTEGER", "year": "INTEGER", "category": "VARCHAR", "label_note": "VARCHAR",
                       "reports": "BIGINT", "pct_of_all_reports": "DOUBLE"},
    "ftc_subcategories": {"edition": "INTEGER", "year": "INTEGER", "category": "VARCHAR", "subcategory": "VARCHAR",
                          "label_note": "VARCHAR", "reports": "BIGINT", "pct_of_all_reports": "DOUBLE"},
    "ftc_fraud_category_losses": {"edition": "INTEGER", "year": "INTEGER", "rank": "INTEGER", "category": "VARCHAR",
                                  "label_note": "VARCHAR", "reports": "BIGINT", "pct_reporting_loss": "DOUBLE",
                                  "loss_usd": "DOUBLE", "loss_precision": "VARCHAR", "median_loss_usd": "DOUBLE"},
    "ftc_contact_methods": {"edition": "INTEGER", "year": "INTEGER", "contact_method": "VARCHAR", "reports": "BIGINT",
                            "pct_of_reports_with_method": "DOUBLE", "pct_reporting_loss": "DOUBLE", "loss_usd": "DOUBLE",
                            "loss_precision": "VARCHAR", "median_loss_usd": "DOUBLE"},
    "ftc_payment_methods": {"edition": "INTEGER", "year": "INTEGER", "payment_method": "VARCHAR", "reports": "BIGINT",
                            "loss_usd": "DOUBLE", "loss_precision": "VARCHAR"},
    "ftc_age": {"edition": "INTEGER", "year": "INTEGER", "age_band": "VARCHAR", "reports": "BIGINT",
                "pct_of_reports_with_age": "DOUBLE", "loss_usd": "DOUBLE", "loss_precision": "VARCHAR",
                "median_loss_usd": "DOUBLE", "pct_reporting_loss": "DOUBLE"},
    "ftc_amount_lost": {"edition": "INTEGER", "year": "INTEGER", "loss_band": "VARCHAR", "reports": "BIGINT"},
    "ftc_state_fraud": {"edition": "INTEGER", "year": "INTEGER", "state": "VARCHAR", "state_name": "VARCHAR",
                        "reports": "BIGINT", "pct_reporting_loss": "DOUBLE", "loss_usd": "DOUBLE",
                        "loss_precision": "VARCHAR", "median_loss_usd": "DOUBLE"},
    "ftc_state_rankings": {"edition": "INTEGER", "year": "INTEGER", "report_kind": "VARCHAR", "rank": "INTEGER",
                           "state": "VARCHAR", "state_name": "VARCHAR", "reports_per_100k": "DOUBLE", "reports": "BIGINT"},
    "ftc_state_top_categories": {"edition": "INTEGER", "year": "INTEGER", "state": "VARCHAR", "state_name": "VARCHAR",
                                 "category": "VARCHAR", "label_note": "VARCHAR", "reports": "BIGINT",
                                 "pct_of_state_reports": "DOUBLE"},
    "ftc_msa": {"edition": "INTEGER", "year": "INTEGER", "report_kind": "VARCHAR", "rank": "INTEGER",
                "metro_area": "VARCHAR", "reports_per_100k": "DOUBLE", "reports": "BIGINT"},
    "ftc_identity_theft_types": {"edition": "INTEGER", "year": "INTEGER", "theft_type": "VARCHAR",
                                 "theft_subtype": "VARCHAR", "reports": "BIGINT"},
    "ftc_contributors": {"edition": "INTEGER", "year": "INTEGER", "contributor": "VARCHAR", "reports": "BIGINT",
                         "pct_of_all_reports": "DOUBLE"},
    "ftc_denominators": {"edition": "INTEGER", "table_name": "VARCHAR", "measure": "VARCHAR", "value": "DOUBLE"},
    "alerts": {"source": "VARCHAR", "url": "VARCHAR", "title": "VARCHAR", "published": "DATE", "summary": "VARCHAR",
               "source_category": "VARCHAR", "item_type": "VARCHAR", "lang": "VARCHAR", "first_seen": "DATE",
               "found_via": "VARCHAR"},
    "scam_family_xwalk": {"source": "VARCHAR", "source_level": "VARCHAR", "source_label": "VARCHAR",
                          "scam_family": "VARCHAR", "match_quality": "VARCHAR", "facet": "VARCHAR", "note": "VARCHAR"},
    "labels_i18n": {"key": "VARCHAR", "domain": "VARCHAR", "en": "VARCHAR", "es": "VARCHAR", "es_source": "VARCHAR"},
    "spanish_resources": {"id": "VARCHAR", "agency": "VARCHAR", "title": "VARCHAR", "url": "VARCHAR",
                          "language_verified": "VARCHAR", "status": "VARCHAR"},
}


def write(name, rows, folder):
    """Bulk load through a temporary JSON-lines file with an explicit column -> type map (row-by-row inserts were slow)."""
    import tempfile
    cols = SCHEMAS[name]
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False, encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps({c: r.get(c) for c in cols}, default=str) + "\n")
        tmp = fh.name
    spec = "{" + ", ".join("'%s': '%s'" % (c, t) for c, t in cols.items()) + "}"
    sel = ", ".join('"%s"' % c for c in cols)
    src = f"read_json('{tmp}', format='newline_delimited', columns={spec})" if rows else \
        "(SELECT " + ", ".join('CAST(NULL AS %s) AS "%s"' % (t, c) for c, t in cols.items()) + " LIMIT 0)"
    con.execute(f"COPY (SELECT {sel} FROM {src}) TO '{folder / (name + '.parquet')}' (FORMAT parquet, COMPRESSION zstd)")
    con.close()
    Path(tmp).unlink()


def read(name, folder):
    p = Path(folder) / f"{name}.parquet"
    if not p.exists():
        return []
    con = duckdb.connect()
    cur = con.execute(f"SELECT * FROM read_parquet('{p}')")
    cols = [d[0] for d in cur.description]
    rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    con.close()
    return rows


def promote(stage, out, names, report, files=()):
    """Copy validated staged tables (and any extra staged files, e.g. alerts_latest.json) into the published
    folder (only called when every check passed)."""
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for n in names:
        shutil.copy2(Path(stage) / f"{n}.parquet", out / f"{n}.parquet")
    for f in files:
        shutil.copy2(Path(stage) / f, out / f)
    (out / "radar_status.json").write_text(json.dumps(report, indent=1, default=str) + "\n")


# FTC tables that describe a year: mark the newest Data Book edition for each year (earlier editions are revisions).
for _n, _c in SCHEMAS.items():
    if _n.startswith("ftc_") and "year" in _c and "edition" in _c:
        _c["is_latest_edition"] = "BOOLEAN"


def mark_latest_edition(tables):
    for n, rows in tables.items():
        if "is_latest_edition" in SCHEMAS.get(n, {}):
            latest = {}
            for r in rows:
                latest[r["year"]] = max(latest.get(r["year"], 0), r["edition"])
            for r in rows:
                r["is_latest_edition"] = r["edition"] == latest[r["year"]]

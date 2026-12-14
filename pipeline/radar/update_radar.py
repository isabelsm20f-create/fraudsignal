"""Fraud Radar update (Phase 8). Independent of the CFPB pipeline: it never reads or writes CFPB files.

  python pipeline/radar/update_radar.py annual            release check + incremental IC3 rebuild, FTC tables, references
  python pipeline/radar/update_radar.py annual --offline  rebuild everything from the local cache, no network
  python pipeline/radar/update_radar.py alerts            daily: newest official warnings into the archive
  python pipeline/radar/update_radar.py alerts --backfill walk the official archive pages to recover missed items

Every table is written to build/radar_staging/ first and validated. Only when every 'fail'-level check passes
are the staged tables copied to docs/radar/. Otherwise docs/radar/ keeps the last validated version and the
command exits with status 1. Exit status 0 with "no new release" means nothing was downloaded or changed.
"""
import argparse
import csv
import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import alerts as alerts_mod  # noqa: E402
import ftc  # noqa: E402
import ic3  # noqa: E402
import store  # noqa: E402
import validate  # noqa: E402
from build_ic3 import build_year, page_differences, year_rules  # noqa: E402
from common import OUT, REF, STAGE, Blocked, load_state, locations, save_state  # noqa: E402

IC3_TABLES = ["ic3_state_totals", "ic3_state_crime", "ic3_state_age"]
AUDIT_YEARS_PER_RUN = 1           # weekly run x 10 years: every year's 57 state pages are re-read every 10 weeks
REF_TABLES = {"ic3_year_rules": "ic3_year_rules.csv", "ic3_record_flags": "ic3_record_flags.csv", "scam_family_xwalk": "scam_family_xwalk.csv",
              "labels_i18n": "labels_i18n.csv", "spanish_resources": "spanish_resources.csv"}


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_status():
    p = OUT / "radar_status.json"
    return json.loads(p.read_text()) if p.exists() else {}


def ref_rows(name, fn):
    rows = list(csv.DictReader((REF / fn).open(encoding="utf-8")))
    types = store.SCHEMAS[name]
    for r in rows:
        for c, t in types.items():
            if t == "INTEGER":
                r[c] = int(r[c])
            elif t == "BOOLEAN":
                r[c] = r[c] == "true"
            elif r.get(c) == "":
                r[c] = None
    return rows


# ---------------------------------------------------------------- annual
def choose_audit_years(years, plan, audits, n):
    """Years whose state pages are re-read although their PDF is unchanged: the n least recently checked."""
    cand = [y for y in years if plan.get(y) == "unchanged"]
    return sorted(cand, key=lambda y: (audits.get(str(y), {}).get("checked", ""), y))[:n]


def audit_year(y, tables, locs, fetch_pages, log):
    """Re-read one year's state pages and compare them with the published rows (state pages carry no ETag, and
    their Last-Modified is always 'now', so content is the only reliable change signal). On a difference the
    year's crime and age rows are replaced (they go through validation like any update) and every changed
    value is returned with its old figure. The PDF totals are kept: the PDF itself did not change."""
    if fetch_pages:
        fetch_pages(y)
    new, _ = build_year(y, locs, pages_only=True)
    old = {k: [r for r in tables[k] if r["year"] == y] for k in ("ic3_state_crime", "ic3_state_age")}
    diffs = page_differences(old, new, date.today())
    if diffs:
        for k in ("ic3_state_crime", "ic3_state_age"):
            tables[k] = [r for r in tables[k] if r["year"] != y] + new[k]
        log(f"IC3 {y}: state pages CHANGED although the PDF did not ({len(diffs)} values); old values logged")
    else:
        log(f"IC3 {y}: state pages re-read, no change")
    return diffs


def ic3_tables(offline, log, audit_all=False):
    """-> (tables, per-year status, notes). Unchanged years are carried over from the last validated output."""
    locs, state = locations(), load_state()
    old = {n: store.read(n, OUT) for n in IC3_TABLES}
    old_years = {r["year"] for r in old["ic3_state_totals"]}
    if offline:
        years = sorted(int(p.name) for p in ic3.RAWDIR.iterdir() if p.name.isdigit() and (p / "states" / "options.tsv").exists())
        plan = {y: "rebuild from cache" for y in years}
    else:
        pdf_years, state_years = ic3.listed_years(state)
        years = list(range(ic3.FIRST_YEAR, max(pdf_years | state_years) + 1))
        plan = {}
        built_from = read_status().get("annual", {}).get("ic3_pdf_sha256", {})
        for y in years:
            s = ic3.check_year(y, state)              # conditional request: 304 -> unchanged, nothing downloaded
            same_pdf = state.get(f"{ic3.BASE}/{y}_IC3Report.pdf", {}).get("sha256") == built_from.get(str(y))
            if y in old_years and (s == "unchanged" or same_pdf):
                plan[y] = "unchanged"                 # same release as the published tables: state pages not fetched
            else:
                plan[y] = s
                ic3.fetch_state_pages(y, state, log=log)
        save_state(state)
    tables = {n: [r for r in old[n] if plan.get(r["year"]) == "unchanged"] for n in IC3_TABLES}
    notes = []
    for y in years:
        if plan[y] == "unchanged":
            continue
        t, n = build_year(y, locs)
        for k in IC3_TABLES:
            tables[k] += t[k]
        notes += [f"{y} {x}" for x in n]
        log(f"IC3 {y}: {plan[y]} -> {len(t['ic3_state_crime'])} crime/descriptor rows")
    # correction detection for years whose PDF did not change
    audits = dict(read_status().get("annual", {}).get("ic3_page_audits", {}))
    revisions = []
    if not offline:
        for y in (choose_audit_years(years, plan, audits, len(years) if audit_all else AUDIT_YEARS_PER_RUN)):
            d = audit_year(y, tables, locs, lambda yy: ic3.fetch_state_pages(yy, state, log=log), log)
            audits[str(y)] = {"checked": now(), "changed_values": len(d)}
            if d:
                plan[y] = "state pages corrected"
            revisions += d
    return tables, {str(y): plan[y] for y in years}, notes, years, audits, revisions


def pdf_hashes(years, previous):
    """sha256 of each year's PDF the tables were built from (kept from the last run for unchanged years)."""
    from common import sha256_file
    out = dict(previous)
    for y in years:
        if ic3.pdf_path(y).exists():
            out[str(y)] = sha256_file(ic3.pdf_path(y))
    return out


def apply_flags(crime_rows):
    """Mark IC3 values listed in reference/radar/ic3_record_flags.csv. Values are never changed: a flagged loss keeps
    its published figure, with loss_comparable = false so comparisons leave it out until the flag is resolved."""
    flags = [r for r in csv.DictReader((REF / "ic3_record_flags.csv").open(encoding="utf-8")) if r["status"] != "resolved"]
    for r in crime_rows:
        hit = [f for f in flags if int(f["year"]) == r["year"] and f["state"] == r["state"]
               and f["label"] in ("*", r["label"]) and f["measure"] == "victim_loss_usd"]
        r["loss_comparable"] = not hit
        r["loss_flag"] = hit[0]["reason"] if hit else None


def ftc_release_check(log):
    """Look for a Data Book edition newer than the newest held. ftc.gov refuses scripted access from some networks:
    that is recorded as 'blocked' and the held editions stay in use (dated, see manifest.csv)."""
    held = max(int(r["edition"]) for r in csv.DictReader((REF / "ftc" / "manifest.csv").open()))
    url = f"https://www.ftc.gov/reports/consumer-sentinel-network-data-book-{held + 1}"
    try:
        from common import fetch
        fetch(url, state={})
        return {"held_through": held, "next_edition_page": url, "status": "new edition page found: add it to manifest.csv"}
    except Blocked as e:
        return {"held_through": held, "next_edition_page": url, "status": f"blocked ({e})"}
    except Exception as e:  # noqa: BLE001 - 404 means not published yet
        return {"held_through": held, "next_edition_page": url, "status": f"not available ({getattr(e, 'code', type(e).__name__)})"}


def ftc_vintage():
    """Plain statement of how current the FTC data are (shown wherever FTC figures are used)."""
    m = list(csv.DictReader((REF / "ftc" / "manifest.csv").open()))
    eds = sorted(int(r["edition"]) for r in m)
    return {"editions": f"{eds[0]}-{eds[-1]}", "latest_data_year": eds[-1],
            "retrieved": max(r["retrieved"] for r in m), "update_method": "manual (FTC refuses automated access)",
            "statement": f"FTC Consumer Sentinel Data Book {eds[0]}-{eds[-1]} (latest data year {eds[-1]}), "
                         f"copies retrieved {max(r['retrieved'] for r in m)}. Updated by hand when FTC publishes a new edition."}


def annual(offline, log=print, inject_failure=False, audit_all=False):
    tables, ic3_plan, notes, years, audits, revisions = ic3_tables(offline, log, audit_all)
    # permanent log of corrections IC3 made to published state pages (old and new value of every change)
    tables["ic3_revisions"] = store.read("ic3_revisions", OUT) + revisions
    apply_flags(tables["ic3_state_crime"])
    tables.update({"ftc_" + k: v for k, v in ftc.parse_all().items()})
    store.mark_latest_edition(tables)
    for name, fn in REF_TABLES.items():
        tables[name] = ref_rows(name, fn)
    checks = validate.ic3_checks(tables, years) + validate.ftc_checks(tables) + validate.ref_checks(tables)
    if inject_failure:                                  # testing only: proves a failed run keeps the last good data
        checks.append({"id": "X1", "name": "Injected failure (test)", "level": "fail", "passed": False, "detail": "--inject-failure"})
    for n, rows in tables.items():
        store.write(n, rows, STAGE)
    failed = [c for c in checks if c["level"] == "fail" and not c["passed"]]
    report = read_status()
    prev_sha = report.get("annual", {}).get("ic3_pdf_sha256", {})
    needs_review = []
    if revisions:
        needs_review.append(f"IC3 corrected {len({(r['year'], r['state']) for r in revisions})} state page(s) without a new PDF: "
                            "review ic3_revisions and whether any flag in ic3_record_flags.csv is now resolved")
    needs_review += [f"{c['id']}: {c['detail']}" for c in checks if c["id"].startswith("I12") and c["detail"] != "none"]
    report["annual"] = {"run_at": now(), "offline": offline, "ic3_years": ic3_plan, "ic3_notes": notes,
                        "ic3_page_audits": audits, "ic3_revisions_this_run": len(revisions), "needs_review": needs_review,
                        "ic3_pdf_sha256": pdf_hashes([int(y) for y, v in ic3_plan.items() if v != "unchanged"], prev_sha),
                        "ftc_release_check": None if offline else ftc_release_check(log),
                        "ftc_editions": [r["edition"] for r in csv.DictReader((REF / "ftc" / "manifest.csv").open())],
                        "ftc_dataset": ftc_vintage(),
                        "rows": {n: len(r) for n, r in tables.items()}, "checks": checks,
                        "promoted": not failed}
    (STAGE / "radar_status.json").write_text(json.dumps(report, indent=1, default=str) + "\n")
    if failed:
        log(f"VALIDATION FAILED ({len(failed)}): docs/radar keeps the last validated version")
        for c in failed:
            log(f"  {c['id']} {c['name']}: {c['detail']}")
        return 1
    store.promote(STAGE, OUT, list(tables), report)
    log(f"annual: {sum(c['passed'] for c in checks)}/{len(checks)} checks passed; {len(tables)} tables promoted")
    return 0


# ---------------------------------------------------------------- alerts
ALERTS_JSON = "alerts_latest.json"


def alerts_json(rows, run_at, status):
    """Small export read by the site when a page opens (Home's latest warning, the Warnings page), so a daily
    warnings update reaches visitors without rebuilding the site. Only validated rows; the agency's own titles."""
    return {
        "generated": run_at,
        "checked": run_at,
        "sources": {k: v.get("status") for k, v in status.items()},
        "total": len(rows),
        "first_date": str(min(r["published"] for r in rows)) if rows else None,
        "items": [{"date": str(r["published"]), "title": r["title"], "url": r["url"], "source": r["source"],
                   "category": r.get("source_category"), "lang": r.get("lang") or "en"} for r in rows],
    }


def write_alerts_json(rows, run_at, status, folder):
    (Path(folder) / ALERTS_JSON).write_text(json.dumps(alerts_json(rows, run_at, status), ensure_ascii=False, separators=(",", ":")) + "\n")


def alerts(backfill, log=print):
    old = store.read("alerts", OUT)
    items, status = alerts_mod.collect(backfill, log=log)
    seen = {(r["source"], r["url"]): r for r in old}
    added = 0
    today = date.today()
    for it in items:
        k = (it["source"], it["url"])
        if k in seen or not it["published"]:
            continue
        it["published"] = date.fromisoformat(it["published"])
        seen[k] = {**it, "first_seen": today, "found_via": "backfill" if backfill else "daily"}
        added += 1
    rows = sorted(seen.values(), key=lambda r: (r["published"], r["source"], r["url"]), reverse=True)
    checks = validate.alerts_checks(rows) + [
        {"id": "A3", "name": "Alerts: archive never shrinks", "level": "fail", "passed": len(rows) >= len(old),
         "detail": f"{len(old)} -> {len(rows)}"}]
    store.write("alerts", rows, STAGE)
    report = read_status()
    run_at = now()
    report["alerts"] = {"run_at": run_at, "backfill": backfill, "sources": status, "added": added, "total": len(rows),
                        "checks": checks}
    write_alerts_json(rows, run_at, status, STAGE)
    if any(c["level"] == "fail" and not c["passed"] for c in checks):
        log("ALERTS VALIDATION FAILED: archive kept as it was")
        return 1
    store.promote(STAGE, OUT, ["alerts"], report, files=[ALERTS_JSON])
    log(f"alerts: +{added} new, {len(rows)} in archive; sources: " + ", ".join(f"{k}={v['status']}" for k, v in status.items()))
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["annual", "alerts"])
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--backfill", action="store_true")
    ap.add_argument("--inject-failure", action="store_true", help="testing only")
    ap.add_argument("--audit-all", action="store_true", help="re-read the state pages of every year (about 570 requests)")
    a = ap.parse_args()
    sys.exit(annual(a.offline, inject_failure=a.inject_failure, audit_all=a.audit_all) if a.mode == "annual" else alerts(a.backfill))

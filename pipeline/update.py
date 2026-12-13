"""Automatic data update (Phase 6): rebuild every published data file from a new CFPB snapshot, validate it,
and publish it only if every check passes. Run weekly by .github/workflows/update-data.yml; runs locally too.

    .venv/bin/python pipeline/update.py              full update: build in staging, validate, publish to docs/
    .venv/bin/python pipeline/update.py --dry-run    everything except publishing (docs/ is never touched)
    options: --force (rebuild even if the CFPB file is unchanged)  --keep-raw  --trigger NAME  --run-id ID
             --reuse-download (use data_raw/complaints.csv.zip from an earlier --keep-raw run; local testing)
             --rebuild-site (after the data checks: regenerate the social image, rebuild the site and run the
                             browser tests; used by the weekly workflow so text, dates and the image all follow
                             the new data. If any of it fails, the whole previous docs/ folder is restored.)
             --inject-failure (testing only: adds a failing check to prove the previous dataset is kept;
                               its record goes to build/test_history.json, not the public history, as do runs
                               whose --trigger starts with "local-test")
    testing hook: FRAUDSIGNAL_TEST_FAIL_STEP="browser tests" (or another post-publication step name) makes that
                  step fail, to prove the whole previous docs/ folder is restored.

How it works
 1. Source check   HEAD request for the CFPB bulk file. If its Last-Modified date equals the published
                   snapshot's, nothing has changed and the run stops ("skipped_unchanged").
 2. Build          the unchanged pipeline steps 10-50 write into build/staging/ instead of docs/
                   (FRAUDSIGNAL_DATA_DIR). The whole database is rebuilt from the full bulk file every time:
                   the CFPB revises, removes and re-attributes past complaints, which an incremental download
                   of new complaints would miss.
 3. Validate       90_validate.py (26 checks) on the staging data, then
                   pipeline/update_checks.py: comparison with the published snapshot (no going backwards,
                   revision limits, tracked companies) and CFPB taxonomy-change detection.
 4. Publish        only if no check failed: the current docs/ data files are backed up, the staging files
                   copied in, and the Malloy model tests and public-safety checks run on the result. If those
                   fail, the backup is restored. Either way docs/ ends up holding a fully validated dataset.
 5. Record         one entry per run is added to docs/update_history.json (machine-readable, public) and
                   build/update_summary.json; the GitHub job summary gets a short table.

Isolation: this script reads only public CFPB and Census data and the files in reference/. It never reads
data_private/ or market/, and refuses to run if pointed at a folder inside data_private/.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from common import CFPB_ZIP_URL, ROOT, USER_AGENT  # noqa: E402
import update_checks as UC  # noqa: E402

DOCS = ROOT / "docs"
VALID = ROOT / "validation"
BUILD = ROOT / "build"
STAGING = BUILD / "staging"
BACKUP = BUILD / "previous"
SITE_BACKUP = BUILD / "previous_site"
HISTORY = DOCS / "update_history.json"
HISTORY_KEEP = 520                         # about ten years of weekly runs
VALIDATION_FILES = ["validation_report.md", "validation_results.json"]
CENSUS_LATEST_VINTAGE = 2025
PY = sys.executable


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def gh_output(**kv):
    """Expose results to later workflow steps (no-op outside GitHub Actions)."""
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            for k, v in kv.items():
                f.write(f"{k}={v}\n")


def source_info() -> dict:
    out = subprocess.run(["curl", "-sSI", "-L", "--fail", "--retry", "3", "--retry-delay", "20", "-A", USER_AGENT,
                          CFPB_ZIP_URL], capture_output=True, text=True, timeout=120)
    if out.returncode:
        raise RuntimeError(f"CFPB bulk file unreachable: {out.stderr.strip()[:200]}")
    h = {}
    for line in out.stdout.splitlines():      # last response wins (after redirects)
        if ":" in line:
            k, v = line.split(":", 1)
            h[k.strip().lower()] = v.strip()
        elif line.startswith("HTTP/"):
            h = {"status": line.strip()}
    return {"url": CFPB_ZIP_URL, "last_modified": h.get("last-modified"), "etag": h.get("etag"),
            "content_length": int(h["content-length"]) if h.get("content-length", "").isdigit() else None}


def newer_census_vintage() -> int | None:
    """Return the newest Census state-totals vintage after the one in use, if the Census Bureau has posted it."""
    found = None
    for v in range(CENSUS_LATEST_VINTAGE + 1, date.today().year + 1):
        url = (f"https://www2.census.gov/programs-surveys/popest/datasets/2020-{v}/state/totals/"
               f"NST-EST{v}-ALLDATA.csv")
        r = subprocess.run(["curl", "-sSI", "-o", "/dev/null", "-w", "%{http_code}", "-A", USER_AGENT, url],
                           capture_output=True, text=True, timeout=60)
        if r.stdout.strip() == "200":
            found = v
    return found


def run_step(script: str, env: dict, log: list, args=()) -> None:
    t0 = time.time()
    p = subprocess.run([PY, str(ROOT / "pipeline" / script), *args], env=env, cwd=ROOT)
    log.append({"step": script, "seconds": round(time.time() - t0, 1), "exit_code": p.returncode})
    if p.returncode:
        raise StepFailed(script, p.returncode)


class StepFailed(Exception):
    def __init__(self, step, code):
        super().__init__(f"{step} exited with code {code}")
        self.step = step


def load_history() -> dict:
    if HISTORY.exists():
        return json.loads(HISTORY.read_text())
    if HISTORY != DOCS / "update_history.json" and (DOCS / "update_history.json").exists():
        return json.loads((DOCS / "update_history.json").read_text())
    return {"schema_version": 1, "description": "One entry per automatic or manual data update of FraudSignal. "
            "status: success (new data published), failed (previous data kept), skipped_unchanged "
            "(CFPB file not modified since the published snapshot).", "entries": []}


def append_history(entry: dict) -> None:
    h = load_history()
    h["entries"] = (h["entries"] + [entry])[-HISTORY_KEEP:]
    ok = [e for e in h["entries"] if e["status"] == "success"]
    h["last_successful_update"] = ok[-1]["finished_at"] if ok else None
    HISTORY.write_text(json.dumps(h, indent=1, default=str) + "\n")


def snapshot_summary(d: Path) -> dict | None:
    f = d / "cfpb_snapshot.json"
    if not f.exists():
        return None
    m = json.loads(f.read_text())
    return {k: m[k] for k in ("snapshot_date", "file_last_modified", "total_complaints", "date_received_min",
                              "date_received_max", "last_complete_month")}


def promote() -> None:
    if BACKUP.exists():
        shutil.rmtree(BACKUP)
    (BACKUP / "validation").mkdir(parents=True)
    for f in UC.PUBLISHED_FILES:
        if (DOCS / f).exists():
            shutil.copy2(DOCS / f, BACKUP / f)
    for f in VALIDATION_FILES:
        if (VALID / f).exists():
            shutil.copy2(VALID / f, BACKUP / "validation" / f)
    for f in UC.PUBLISHED_FILES:                     # copy, then rename: a reader never sees half a file
        shutil.copy2(STAGING / f, DOCS / (f + ".tmp"))
    for f in UC.PUBLISHED_FILES:
        os.replace(DOCS / (f + ".tmp"), DOCS / f)
    for f in VALIDATION_FILES:
        shutil.copy2(STAGING / "validation" / f, VALID / f)


def restore() -> None:
    for f in UC.PUBLISHED_FILES:
        if (BACKUP / f).exists():
            shutil.copy2(BACKUP / f, DOCS / f)
    for f in VALIDATION_FILES:
        if (BACKUP / "validation" / f).exists():
            shutil.copy2(BACKUP / "validation" / f, VALID / f)


# WARN results that ask a person to do something (review the taxonomy rules, the Census vintage, the year filters...)
ACTION_WARN = ("new CFPB product", "fraud-like labels", "new product/issue", "known labels", "labels disappeared",
               "Census", "year filters", "revisions to published months", "previous snapshot")


def needs_review(entry: dict) -> list:
    return [c for c in entry.get("checks", []) if c["status"] == "WARN" and any(k in c["check"] for k in ACTION_WARN)]


def write_summary(entry: dict) -> None:
    BUILD.mkdir(exist_ok=True)
    (BUILD / "update_summary.json").write_text(json.dumps(entry, indent=1, default=str) + "\n")
    rev = needs_review(entry)
    lines = [f"**Status:** {entry['status']}" + (f" — {entry['reason']}" if entry.get("reason") else ""), ""]
    s = entry.get("snapshot_new") or {}
    if s:
        lines += [f"New CFPB snapshot {s['snapshot_date']}: {s['total_complaints']:,} complaints, complete months to "
                  f"{s['last_complete_month'][:7]}.", ""]
    bad = [c for c in entry.get("checks", []) if c["status"] == "FAIL"] + rev
    if bad:
        lines += ["| Status | Check | Detail |", "|---|---|---|"]
        lines += [f"| {c['status']} | {c['check']} | {str(c['detail'])[:400].replace('|', '/')} |" for c in bad]
    (BUILD / "update_report.md").write_text("\n".join(lines) + "\n")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        icon = {"success": "✅", "failed": "❌", "skipped_unchanged": "⏭️", "dry_run_passed": "✅"}.get(entry["status"], "")
        lines = [f"## FraudSignal data update: {icon} {entry['status']}", ""]
        if entry.get("reason"):
            lines += [f"**Reason:** {entry['reason']}", ""]
        s = entry.get("snapshot_new") or {}
        if s:
            lines += [f"Snapshot {s['snapshot_date']} · {s['total_complaints']:,} complaints · complete months to "
                      f"{s['last_complete_month'][:7]}", ""]
        checks = entry.get("checks", [])
        if checks:
            lines += ["| Status | Check | Detail |", "|---|---|---|"]
            lines += [f"| {c['status']} | {c['check']} | {str(c['detail'])[:300].replace('|', '/')} |" for c in checks]
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write("\n".join(lines) + "\n")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--keep-raw", action="store_true")
    ap.add_argument("--inject-failure", action="store_true")
    ap.add_argument("--reuse-download", action="store_true")
    ap.add_argument("--rebuild-site", action="store_true")
    ap.add_argument("--trigger", default="local")
    ap.add_argument("--run-id", default=None)
    a = ap.parse_args()
    if "data_private" in str(STAGING) or "data_private" in str(DOCS):
        sys.exit("update.py must never read or write data_private/")
    if a.inject_failure or a.trigger.startswith("local-test"):    # test runs never enter the public history
        global HISTORY
        BUILD.mkdir(exist_ok=True)
        HISTORY = BUILD / "test_history.json"

    entry = {"run_id": a.run_id or datetime.now(timezone.utc).strftime("local-%Y%m%dT%H%M%SZ"),
             "trigger": a.trigger, "dry_run": a.dry_run, "started_at": now(), "status": None,
             "git_commit": subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"],
                                          capture_output=True, text=True).stdout.strip() or None,
             "snapshot_published_before": snapshot_summary(DOCS)}
    res = UC.Results()
    steps: list = []
    published = False
    try:
        src = source_info()
        entry["source"] = src
        prev = entry["snapshot_published_before"]
        if prev and src["last_modified"] == prev["file_last_modified"] and not a.force:
            entry.update(status="skipped_unchanged",
                         reason=f"CFPB file not modified since the published snapshot ({src['last_modified']})")
            return finish(entry, a, published)

        if STAGING.exists():
            shutil.rmtree(STAGING)
        (STAGING / "validation").mkdir(parents=True)
        env = {**os.environ, "FRAUDSIGNAL_DATA_DIR": str(STAGING), "FRAUDSIGNAL_VALID_DIR": str(STAGING / "validation")}
        run_step("10_cfpb_extract.py", env, steps, ["--skip-download"] if a.reuse_download else [])
        for s in ("20_cfpb_aggregate.py", "30_census.py", "40_indicators.py", "50_model_tables.py"):
            run_step(s, env, steps)
        entry["snapshot_new"] = snapshot_summary(STAGING)

        # validation suite (exit 1 on any FAIL); its results are summarised into the run record
        try:
            run_step("90_validate.py", env, steps)
        except StepFailed:
            pass
        vr = json.loads((STAGING / "validation" / "validation_results.json").read_text())
        n_fail = sum(r["status"] == "FAIL" for r in vr)
        res.add("validation suite (90_validate.py)", "FAIL" if n_fail else "PASS",
                f"{len(vr)} checks: {sum(r['status'] == 'PASS' for r in vr)} pass, "
                f"{sum(r['status'] == 'WARN' for r in vr)} need review, {n_fail} fail"
                + ("; failed: " + "; ".join(r["check"] for r in vr if r["status"] == "FAIL") if n_fail else ""))

        UC.compare(DOCS, STAGING, res)
        UC.year_filter_check(ROOT, STAGING, res)
        try:
            v = newer_census_vintage()
            res.add("Census population vintage", "WARN" if v else "PASS",
                    f"Vintage {v} is available; the pipeline uses Vintage {CENSUS_LATEST_VINTAGE}. Review and update "
                    "pipeline/30_census.py" if v else f"Vintage {CENSUS_LATEST_VINTAGE} is the newest published")
        except Exception as e:                                         # informational only
            res.add("Census population vintage", "WARN", f"could not check ({e.__class__.__name__})")
        if a.inject_failure:
            res.add("injected failure (testing --inject-failure)", "FAIL", "deliberate failure to test the rollback path")

        if res.failed:
            entry.update(status="failed", reason="validation failed: " + "; ".join(c["check"] for c in res.failed))
            return finish(entry, a, published, res, steps)
        if a.dry_run:
            entry.update(status="dry_run_passed", reason="all checks passed; docs/ not modified (dry run)")
            return finish(entry, a, published, res, steps)

        if a.rebuild_site:                               # the whole site folder, so a failed rebuild can be undone
            if SITE_BACKUP.exists():
                shutil.rmtree(SITE_BACKUP)
            shutil.copytree(DOCS, SITE_BACKUP, symlinks=True)
        promote()
        post = [("Malloy model tests", [PY, "tests/test_model.py"])]
        if a.rebuild_site:
            post += [("social image", ["sh", "-c", f"OG_FONTS=bundled '{PY}' site/og/make_og.py && node site/og/render_og.mjs"]),
                     ("site build", ["npm", "run", "-s", "build"]),
                     ("build-time results and trend checks", [PY, "tests/test_prerender.py"]),
                     ("browser tests", ["sh", "-c", "node site/serve.mjs 8765 >/dev/null 2>&1 & srv=$!; sleep 2; "
                                        "node tests/browser_check.mjs; rc=$?; kill $srv; exit $rc"])]
        post += [("public-safety checks", [PY, "tests/check_public_safety.py"])]
        fail_after = os.environ.get("FRAUDSIGNAL_TEST_FAIL_STEP")       # testing hook: force a post-step failure
        for name, cmd in post:
            if name == fail_after:
                cmd = ["sh", "-c", f"echo 'forced failure of {name} (FRAUDSIGNAL_TEST_FAIL_STEP)'; exit 1"]
            t0 = time.time()
            p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
            steps.append({"step": name, "seconds": round(time.time() - t0, 1), "exit_code": p.returncode})
            tail = (p.stdout.strip().splitlines() or [""])[-1]
            res.add(f"{name} on the new data", "PASS" if p.returncode == 0 else "FAIL", tail[:300])
            if p.returncode:
                print(p.stdout[-3000:], p.stderr[-2000:])
                restore()
                if a.rebuild_site and SITE_BACKUP.exists():
                    shutil.rmtree(DOCS)
                    shutil.copytree(SITE_BACKUP, DOCS, symlinks=True)
                entry.update(status="failed", reason=f"{name} failed after publishing; previous data restored")
                return finish(entry, a, published, res, steps)
        published = True
        entry.update(status="success", reason=None)
        return finish(entry, a, published, res, steps)
    except StepFailed as e:
        entry.update(status="failed", reason=f"pipeline step {e.step} failed; previous data kept")
        return finish(entry, a, published, res, steps)
    except Exception as e:                                             # network errors etc.
        entry.update(status="failed", reason=f"{e.__class__.__name__}: {str(e)[:300]}; previous data kept")
        return finish(entry, a, published, res, steps)


def finish(entry, a, published, res=None, steps=None) -> int:
    entry["finished_at"] = now()
    entry["snapshot_published_after"] = snapshot_summary(DOCS)
    if steps:
        entry["steps"] = steps
    if res:
        entry["checks"] = res.items
        entry["counts"] = {s: sum(c["status"] == s for c in res.items) for s in ("PASS", "WARN", "FAIL")}
    write_summary(entry)
    if not a.dry_run:
        append_history(entry)
    if entry["status"] != "failed" and not a.keep_raw:
        subprocess.run([PY, str(ROOT / "pipeline" / "99_cleanup.py")], cwd=ROOT)
    gh_output(status=entry["status"], published=str(published).lower(),
              needs_review=str(bool(needs_review(entry))).lower())
    print(f"\nUpdate {entry['status']}" + (f": {entry['reason']}" if entry.get("reason") else ""))
    return 1 if entry["status"] == "failed" else 0


if __name__ == "__main__":
    sys.exit(main())

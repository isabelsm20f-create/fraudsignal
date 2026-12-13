"""Tests for the automatic update (Phase 6) on small synthetic snapshots — no network, no real data.

    .venv/bin/python tests/test_update.py
Covers every PASS/WARN/FAIL rule in pipeline/update_checks.py, the publish/rollback mechanics and the
run-level decisions in pipeline/update.py (skip when unchanged, keep the previous data when a step fails).
"""
import json
import shutil
import sys
import tempfile
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
import update_checks as UC  # noqa: E402
import update as U  # noqa: E402

results = []


def test(fn):
    try:
        fn()
        results.append(True)
        print(f"[PASS] {fn.__doc__}")
    except AssertionError as e:
        results.append(False)
        print(f"[FAIL] {fn.__doc__}: {e}")
    return fn


MONTHS = [f"{y}-{m:02d}-01" for y in (2025, 2026) for m in range(1, 13)][:22]   # 2025-01 .. 2026-10


def make_snapshot(d: Path, *, snapshot="2026-12-10", lc="2026-10-01", total=None, month_counts=None,
                  combos=None, issuers=("AAA", "BBB"), flags=None):
    """Writes the files compare() reads. month_counts: {month: complaints}; combos: taxonomy rows."""
    d.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    mc = month_counts or {m: 10_000 for m in MONTHS}
    rows = []
    for m, n in mc.items():
        rows.append((m, "direct_fraud", True, n // 10))
        rows.append((m, "none", True, n - n // 10))
    con.execute("CREATE TABLE nat(month DATE, fraud_class VARCHAR, is_eligible BOOLEAN, complaints BIGINT)")
    con.executemany("INSERT INTO nat VALUES (?, ?, ?, ?)", rows)
    con.execute(f"COPY nat TO '{d / 'cfpb_national_month.parquet'}' (FORMAT parquet)")
    combos = combos if combos is not None else [
        ("Credit card", "Credit & prepaid cards", "Fraud or scam", "", "direct_fraud", 50_000, "2018-01-01", "2026-12-09"),
        ("Checking or savings account", "Bank accounts", "Managing an account", "Deposits", "none", 150_000, "2018-01-01", "2026-12-09"),
    ]
    con.execute("""CREATE TABLE tax(product VARCHAR, product_group VARCHAR, issue VARCHAR, sub_issue VARCHAR,
                   fraud_class VARCHAR, complaints BIGINT, first_seen DATE, last_seen DATE)""")
    con.executemany("INSERT INTO tax VALUES (?, ?, ?, ?, ?, ?, ?, ?)", combos)
    con.execute(f"COPY tax TO '{d / 'fraud_taxonomy.parquet'}' (FORMAT parquet)")
    con.execute("CREATE TABLE ind(issuer_id VARCHAR, month DATE, flag_volume BOOLEAN, flag_share BOOLEAN, flag_peer BOOLEAN)")
    flags = flags or {}
    con.executemany("INSERT INTO ind VALUES (?, ?, ?, false, false)",
                    [(i, m, flags.get((i, m), False)) for i in issuers for m in MONTHS])
    con.execute(f"COPY ind TO '{d / 'issuer_indicators.parquet'}' (FORMAT parquet)")
    (d / "cfpb_snapshot.json").write_text(json.dumps({
        "snapshot_date": snapshot, "last_complete_month": lc, "file_last_modified": f"{snapshot} 10:00 GMT",
        "total_complaints": total if total is not None else sum(mc.values()) + 5_000,
        "date_received_min": "2011-12-01", "date_received_max": snapshot}))


def run(old_kw=None, new_kw=None):
    tmp = Path(tempfile.mkdtemp())
    make_snapshot(tmp / "old", **(old_kw or {}))
    make_snapshot(tmp / "new", **({"snapshot": "2026-12-17"} | (new_kw or {})))
    r = UC.compare(tmp / "old", tmp / "new")
    shutil.rmtree(tmp)
    return {i["check"]: i["status"] for i in r.items}, r


def status_of(st, prefix):
    hits = [v for k, v in st.items() if k.startswith(prefix)]
    assert len(hits) >= 1, f"no check starting with {prefix!r}"
    return hits[0]


@test
def t_identical():
    """an unchanged later snapshot passes every comparison"""
    st, r = run()
    assert not r.failed and not r.warned, [i for i in r.items if i["status"] != "PASS"]


@test
def t_older():
    """a snapshot older than the published one fails"""
    st, _ = run(new_kw={"snapshot": "2026-12-01"})
    assert status_of(st, "snapshot is not older") == "FAIL"


@test
def t_total_drop():
    """a drop of more than 2% in total complaints fails; 1% passes"""
    base = 22 * 10_000 + 5_000
    st, _ = run(new_kw={"total": int(base * 0.95)})
    assert status_of(st, "total complaints") == "FAIL"
    st, _ = run(new_kw={"total": int(base * 0.99)})
    assert status_of(st, "total complaints") == "PASS"


@test
def t_revisions():
    """settled-month revisions: 15% fails, 3% warns; a 15% change in a recent (unsettled) month passes"""
    mc = {m: 10_000 for m in MONTHS}
    st, _ = run(new_kw={"month_counts": mc | {"2025-06-01": 11_500}})
    assert status_of(st, "revisions to published months (all") == "FAIL"
    st, _ = run(new_kw={"month_counts": mc | {"2025-06-01": 10_300}})
    assert status_of(st, "revisions to published months (all") == "WARN"
    st, _ = run(new_kw={"month_counts": mc | {"2026-09-01": 11_500}})
    assert status_of(st, "revisions to published months (all") == "PASS"


@test
def t_small_revision_abs():
    """a large percentage change on a tiny month (under 200 complaints) only warns"""
    mc = {m: 10_000 for m in MONTHS} | {"2025-03-01": 500}
    st, _ = run(old_kw={"month_counts": mc}, new_kw={"month_counts": mc | {"2025-03-01": 650}})
    assert status_of(st, "revisions to published months (all") == "WARN"


@test
def t_issuer_missing():
    """a tracked company that disappears from the panel fails"""
    st, _ = run(new_kw={"issuers": ("AAA",)})
    assert status_of(st, "every tracked company") == "FAIL"


@test
def t_flag_changes_recorded():
    """flags changed by revisions are counted but never block the update"""
    st, r = run(new_kw={"flags": {("AAA", "2025-05-01"): True}})
    item = [i for i in r.items if i["check"].startswith("published indicator flags")][0]
    assert item["status"] == "PASS" and item["data"]["issuer_months_flag_changed"] == 1


BASE_COMBOS = [
    ("Credit card", "Credit & prepaid cards", "Fraud or scam", "", "direct_fraud", 50_000, "2018-01-01", "2026-12-09"),
    ("Checking or savings account", "Bank accounts", "Managing an account", "Deposits", "none", 150_000, "2018-01-01", "2026-12-09"),
]


@test
def t_new_product_unmapped():
    """a new CFPB product falling into 'Other financial services' with >= 50 complaints fails"""
    st, _ = run(new_kw={"combos": BASE_COMBOS + [("Buy now pay later", "Other financial services", "Problem", "", "none", 80, "2026-12-11", "2026-12-16")]})
    assert status_of(st, "no new CFPB product names") == "FAIL"
    st, _ = run(new_kw={"combos": BASE_COMBOS + [("Buy now pay later", "Other financial services", "Problem", "", "none", 10, "2026-12-11", "2026-12-16")]})
    assert status_of(st, "no new CFPB product names") == "WARN"


@test
def t_fraudlike_unclassified():
    """a new unclassified fraud-like label fails at >= 25 complaints and warns below"""
    new = ("Credit card", "Credit & prepaid cards", "Problem with a purchase", "Card was used without my permission (unauthorized)", "none")
    st, _ = run(new_kw={"combos": BASE_COMBOS + [new + (30, "2026-12-11", "2026-12-16")]})
    assert status_of(st, "no new fraud-like labels") == "FAIL"
    st, _ = run(new_kw={"combos": BASE_COMBOS + [new + (5, "2026-12-11", "2026-12-16")]})
    assert status_of(st, "no new fraud-like labels") == "WARN"
    classified = ("Credit card", "Credit & prepaid cards", "Fraud or scam", "Stolen card", "direct_fraud", 30, "2026-12-11", "2026-12-16")
    st, _ = run(new_kw={"combos": BASE_COMBOS + [classified]})
    assert status_of(st, "no new fraud-like labels") == "PASS"


@test
def t_overhaul():
    """labels never seen before covering > 10% of a month's volume fail (taxonomy overhaul)"""
    renamed = [("Checking or savings account", "Bank accounts", "Account management (new label)", "", "none", 2_500, "2026-12-11", "2026-12-16")]
    st, _ = run(new_kw={"combos": BASE_COMBOS + renamed})
    assert status_of(st, "latest complete month mostly uses known labels") == "FAIL"


@test
def t_retired():
    """a label used in the last 180 days that disappears is reported as a warning"""
    st, _ = run(new_kw={"combos": BASE_COMBOS[:1]})
    assert status_of(st, "no recently used labels disappeared") == "WARN"


@test
def t_year_filter():
    """the open-ended year filter covers any year; a closed range the data outgrow produces a warning"""
    tmp = Path(tempfile.mkdtemp())
    make_snapshot(tmp / "new", lc="2099-01-01")
    assert UC.year_filter_check(ROOT, tmp / "new", UC.Results()).items[0]["status"] == "PASS"   # real givens.malloy
    (tmp / "givens.malloy").write_text("  YEAR_RANGE :: filter<number> is f'[2018 to 2026]'\n")
    assert UC.year_filter_check(tmp, tmp / "new", UC.Results()).items[0]["status"] == "WARN"
    make_snapshot(tmp / "new2")
    assert UC.year_filter_check(tmp, tmp / "new2", UC.Results()).items[0]["status"] == "PASS"
    shutil.rmtree(tmp)


# ------------------------------------------------------------------ orchestration (update.py), sandboxed
def sandbox():
    """Points update.py at a temporary copy of the folders it writes, so docs/ is never touched."""
    tmp = Path(tempfile.mkdtemp())
    docs, valid, build = tmp / "docs", tmp / "validation", tmp / "build"
    for d in (docs, valid):
        d.mkdir()
    for i, f in enumerate(UC.PUBLISHED_FILES):
        (docs / f).write_text(f"old {i}")
    for f in U.VALIDATION_FILES:
        (valid / f).write_text("old report")
    (docs / "cfpb_snapshot.json").write_text(json.dumps({
        "snapshot_date": "2026-12-10", "file_last_modified": "Thu, 10 Dec 2026 10:15:05 GMT", "total_complaints": 1,
        "date_received_min": "2011-12-01", "date_received_max": "2026-12-10", "last_complete_month": "2026-10-01"}))
    U.DOCS, U.VALID, U.BUILD = docs, valid, build
    U.STAGING, U.BACKUP, U.HISTORY = build / "staging", build / "previous", docs / "update_history.json"
    return tmp


def snapshot_of(d):
    return {f.name: f.read_bytes() for f in d.iterdir() if f.name != "update_history.json"}


ORIG = {k: getattr(U, k) for k in ("DOCS", "VALID", "BUILD", "STAGING", "BACKUP", "HISTORY", "source_info", "run_step", "subprocess")}


def reset():
    for k, v in ORIG.items():
        setattr(U, k, v)


@test
def t_promote_restore():
    """publishing replaces every data file and a rollback restores the previous ones exactly"""
    tmp = sandbox()
    try:
        before = snapshot_of(U.DOCS)
        (U.STAGING / "validation").mkdir(parents=True)
        for f in UC.PUBLISHED_FILES:
            (U.STAGING / f).write_text("new " + f)
        for f in U.VALIDATION_FILES:
            (U.STAGING / "validation" / f).write_text("new report")
        U.promote()
        assert all((U.DOCS / f).read_text() == "new " + f for f in UC.PUBLISHED_FILES)
        assert not list(U.DOCS.glob("*.tmp"))
        U.restore()
        assert snapshot_of(U.DOCS) == before
        assert (U.VALID / "validation_report.md").read_text() == "old report"
    finally:
        reset(); shutil.rmtree(tmp)


class FakeArgs(list):
    pass


def run_main(argv):
    old = sys.argv
    sys.argv = ["update.py", *argv]
    try:
        return U.main()
    finally:
        sys.argv = old


@test
def t_skip_unchanged():
    """an unchanged CFPB file is skipped without building, and the skip is recorded in the history"""
    tmp = sandbox()
    try:
        before = snapshot_of(U.DOCS)
        U.source_info = lambda: {"url": "x", "last_modified": "Thu, 10 Dec 2026 10:15:05 GMT", "etag": None, "content_length": None}
        U.run_step = lambda *a, **k: (_ for _ in ()).throw(AssertionError("pipeline must not run"))
        code = run_main(["--trigger", "test", "--keep-raw"])
        assert code == 0
        assert snapshot_of(U.DOCS) == before
        h = json.loads(U.HISTORY.read_text())
        assert h["entries"][-1]["status"] == "skipped_unchanged"
    finally:
        reset(); shutil.rmtree(tmp)


@test
def t_step_failure_keeps_data():
    """a failing pipeline step leaves the published data untouched and records a failed run"""
    tmp = sandbox()
    try:
        before = snapshot_of(U.DOCS)
        U.source_info = lambda: {"url": "x", "last_modified": "Thu, 17 Dec 2026 10:00:00 GMT", "etag": None, "content_length": None}

        def boom(script, env, log, args=()):
            assert env["FRAUDSIGNAL_DATA_DIR"] == str(U.STAGING), "pipeline must write to staging"
            raise U.StepFailed(script, 1)
        U.run_step = boom
        code = run_main(["--trigger", "test", "--keep-raw"])
        assert code == 1
        assert snapshot_of(U.DOCS) == before
        e = json.loads(U.HISTORY.read_text())["entries"][-1]
        assert e["status"] == "failed" and "10_cfpb_extract.py" in e["reason"]
        assert json.loads(U.HISTORY.read_text())["last_successful_update"] is None
    finally:
        reset(); shutil.rmtree(tmp)


@test
def t_network_failure():
    """an unreachable CFPB server is a failed run that keeps the previous data"""
    tmp = sandbox()
    try:
        before = snapshot_of(U.DOCS)

        def down():
            raise RuntimeError("CFPB bulk file unreachable")
        U.source_info = down
        assert run_main(["--trigger", "test", "--keep-raw"]) == 1
        assert snapshot_of(U.DOCS) == before
        assert "unreachable" in json.loads(U.HISTORY.read_text())["entries"][-1]["reason"]
    finally:
        reset(); shutil.rmtree(tmp)


@test
def t_dry_run_no_history():
    """a dry run never writes the public update history"""
    tmp = sandbox()
    try:
        U.source_info = lambda: {"url": "x", "last_modified": "Thu, 10 Dec 2026 10:15:05 GMT", "etag": None, "content_length": None}
        assert run_main(["--dry-run", "--keep-raw"]) == 0
        assert not U.HISTORY.exists()
    finally:
        reset(); shutil.rmtree(tmp)


@test
def t_history_trim():
    """the history keeps the newest entries and points at the last successful update"""
    tmp = sandbox()
    try:
        for i in range(U.HISTORY_KEEP + 5):
            U.append_history({"run_id": str(i), "status": "success" if i % 2 else "failed", "finished_at": f"t{i}"})
        h = json.loads(U.HISTORY.read_text())
        assert len(h["entries"]) == U.HISTORY_KEEP and h["entries"][-1]["run_id"] == str(U.HISTORY_KEEP + 4)
        assert h["last_successful_update"] == f"t{U.HISTORY_KEEP + 3}"
    finally:
        reset(); shutil.rmtree(tmp)


n = results.count(False)
print(f"\n{len(results)} tests, {n} failed")
sys.exit(1 if n else 0)

"""Automation tests (Phase 9): the GitHub workflows, run without GitHub and without touching the real repository.

  .venv/bin/python tests/test_workflows.py            (about 1-3 minutes; needs PyYAML and git)

Part A reads every workflow file and checks the rules the automation depends on: nothing runs on a schedule unless a
repository variable switches it on; the two site rebuilds share one queue; deploys need their switches; every commit
step refuses files outside its paths; no secrets beyond the built-in token.

Part B replays the real commit-and-push shell steps (taken verbatim from the YAML) in an ISOLATED TEMPORARY folder:
a local bare repository stands in for GitHub, and `gh` is a stub. Every push in this test goes to that local bare
repository; every file it creates or deletes is inside the temporary folder. Scenarios: overlapping CFPB and Radar
runs, a rebuild after both, practice runs, an unchanged site, a stray staged file, a push race, and a rollback.

Part C runs the Fraud Radar update code against a temporary copy of docs/radar: all warning sources unreachable,
an invalid warning, and an injected validation failure in the annual rebuild. The published copy must stay
byte-for-byte as it was. (The CFPB download and validation failures are covered by tests/test_update.py.)
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
WF = ROOT / ".github" / "workflows"
results = []


def record(cid, name, ok, detail=""):
    results.append((cid, name, bool(ok), str(detail)))
    print(f"{'PASS' if ok else 'FAIL'} {cid} {name}" + (f" — {detail}" if detail else ""))


def load(name):
    d = yaml.safe_load((WF / name).read_text())
    d["on"] = d.get("on", d.get(True))       # YAML 1.1 reads the key `on` as True
    return d


def tree_hash(folder):
    h = hashlib.sha256()
    for p in sorted(Path(folder).rglob("*")):
        if p.is_file():
            h.update(str(p.relative_to(folder)).encode()); h.update(p.read_bytes())
    return h.hexdigest()


# ---------------------------------------------------------------- part A: static rules
W = {p.name: load(p.name) for p in sorted(WF.glob("*.yml"))}
upd, rad, site, dep = W["update-data.yml"], W["radar-update.yml"], W["site-build.yml"], W["deploy-pages.yml"]
# deploy-pages.yml: the safety check and the upload run in "build"; "deploy" needs build and only deploys
dp_steps = dep["jobs"]["build"]["steps"]
dp_names = [st.get("name", st.get("uses", "")) for st in dp_steps]
record("A13", "deploy-pages.yml: safety check before upload, upload in its own job, deploy only after it",
       dp_names.index("Public-safety check") < next(i for i, n in enumerate(dp_names) if "upload-pages-artifact" in n)
       and dep["jobs"]["deploy"].get("needs") == "build"
       and [st.get("uses", "") for st in dep["jobs"]["deploy"]["steps"]] == ["actions/deploy-pages@v4"]
       and all(dep["jobs"][j].get("if") == "vars.FRAUDSIGNAL_AUTOMATION == 'on'" for j in ("build", "deploy")), dp_names)

sched = {n: d for n, d in W.items() if "schedule" in (d["on"] or {})}
gates = {"update-data.yml": "vars.FRAUDSIGNAL_AUTOMATION == 'on'", "radar-update.yml": "vars.FRAUDSIGNAL_RADAR == 'on'"}
bad = [n for n, d in sched.items() if gates.get(n, "@@") not in str(next(iter(d["jobs"].values())).get("if", ""))]
record("A1", "scheduled workflows do nothing unless their repository variable is on", set(sched) <= set(gates) and not bad, sorted(sched))
record("A2", "site-build.yml has no schedule or push trigger (called or started by hand only)",
       set(site["on"]) == {"workflow_call", "workflow_dispatch"}, sorted(site["on"]))
cu, cs = upd["jobs"]["update"].get("concurrency", {}), site["jobs"]["build"].get("concurrency", {})
record("A3", "CFPB update job and shared site rebuild use the same queue (fraudsignal-site, never cancelled)",
       cu.get("group") == cs.get("group") == "fraudsignal-site" and cu.get("cancel-in-progress") is False and cs.get("cancel-in-progress") is False, f"{cu} / {cs}")
deploys = {(n, j): str(d["jobs"][j].get("if", "")) for n, d in W.items() for j in d["jobs"] if "deploy-pages.yml" in str(d["jobs"][j].get("uses", ""))}
record("A4", "every deploy job needs FRAUDSIGNAL_AUTOMATION; Radar deploys also need FRAUDSIGNAL_RADAR_PUBLISH",
       deploys and all("FRAUDSIGNAL_AUTOMATION" in c for c in deploys.values())
       and all("FRAUDSIGNAL_RADAR_PUBLISH" in c for (n, _), c in deploys.items() if n == "radar-update.yml")
       and "FRAUDSIGNAL_AUTOMATION" in str(dep["jobs"]["deploy"].get("if")), deploys)
rb = rad["jobs"].get("rebuild", {})
record("A5", "Radar: annual data trigger a rebuild through site-build.yml; daily warnings only a redeploy",
       rb.get("uses") == "./.github/workflows/site-build.yml" and "startsWith(needs.radar.outputs.mode, 'annual')" in rb.get("if", "")
       and "!startsWith(needs.radar.outputs.mode, 'annual')" in rad["jobs"]["deploy"]["if"] and "FRAUDSIGNAL_RADAR_PUBLISH" in rb.get("if", ""), rb.get("if"))
commit_steps = {n: s for n, d in W.items() for j in d["jobs"].values() for s in j.get("steps", []) if "git commit" in str(s.get("run", ""))}
record("A6", "every commit step refuses staged files outside its own paths", len(commit_steps) == 3 and all("unexpected file staged" in s["run"] for s in commit_steps.values()), sorted(commit_steps))
record("A7", "commit steps run only when publishing (practice runs never commit)",
       all("PUBLISH == 'true'" in str(s.get("if", "")) for s in commit_steps.values()), [s.get("if") for s in commit_steps.values()])
txt = "\n".join((WF / n).read_text() for n in W)
record("A8", "no secrets used beyond the built-in token; repository contents read-only unless a job asks for write",
       "secrets." not in txt and all((d.get("permissions") or {}).get("contents") == "read" for d in W.values()), {n: d.get("permissions") for n, d in W.items()})
checkouts = [s.get("with", {}).get("ref") for n, d in W.items() if n != "radar-access-probe.yml" for j in d["jobs"].values() for s in j.get("steps", []) if str(s.get("uses", "")).startswith("actions/checkout")]
record("A9", "build and update jobs check out the latest main", checkouts and all(r == "main" for r in checkouts), checkouts)
guards = [n for n in ("update-data.yml", "radar-update.yml", "site-build.yml") if "data_private/ must never be in the repository" not in (WF / n).read_text()]
record("A10", "every job that builds or commits stops if private data could be in the checkout", not guards, guards)
st = site["jobs"]["build"]["steps"]
names = [s.get("name", s.get("uses", "")) for s in st]
i_test = next(i for i, s in enumerate(st) if "browser_check" in str(s.get("run", "")))
i_commit = next(i for i, s in enumerate(st) if s.get("id") == "commit")
record("A11", "site-build commits only after the build, all test suites, the browser check and the safety check",
       i_test < i_commit and any("check_public_safety" in str(s.get("run", "")) for s in st[:i_commit]) and all(t in st[i_test]["run"] for t in ("tests/test_model.py", "tests/test_prerender.py", "tests/check_public_safety.py", "tests/test_radar.py", "browser_check")) and "test_market.py\n" not in st[i_test]["run"].replace(".venv/bin/python tests/test_market.py", "test_market.py\n"), names)
called = {str(j.get("uses")) for d in W.values() for j in d["jobs"].values() if j.get("uses")}
record("A12", "every called workflow exists and can be called", all((ROOT / c[2:]).exists() and "workflow_call" in load(Path(c).name)["on"] for c in called), sorted(called))

# ---------------------------------------------------------------- part B: git replay in an isolated folder
step = lambda d, job, sid: next(s for s in d["jobs"][job]["steps"] if s.get("id") == sid)["run"]
CFPB_COMMIT, RADAR_COMMIT, SITE_COMMIT = step(upd, "update", "commit"), step(rad, "radar", "commit"), step(site, "build", "commit")
# The CFPB step reads GitHub expressions; give them the values of a successful publishing run.
CFPB_COMMIT = CFPB_COMMIT.replace("${{ steps.update.outputs.published }}", "true").replace("${{ github.run_id }}", "1")
assert "${{" not in CFPB_COMMIT + RADAR_COMMIT + SITE_COMMIT, "unexpected GitHub expression in a replayed step"

tmp = Path(tempfile.mkdtemp(prefix="fs-workflows-"))
real_head = subprocess.run(["git", "-C", str(ROOT), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
real_remote = subprocess.run(["git", "-C", str(ROOT), "remote", "-v"], capture_output=True, text=True).stdout
try:
    origin = tmp / "origin.git"
    stub = tmp / "bin"; stub.mkdir()
    (stub / "gh").write_text("#!/bin/sh\necho 0\n"); (stub / "gh").chmod(0o755)      # "no CFPB run in progress"
    env0 = {**os.environ, "PATH": f"{stub}:{os.environ['PATH']}", "GIT_AUTHOR_DATE": "2026-12-14T12:00:00Z",
            "GIT_TERMINAL_PROMPT": "0", "HOME": str(tmp)}

    def sh(cmd, cwd, **env):
        return subprocess.run(["bash", "-c", cmd], cwd=cwd, env={**env0, **env}, capture_output=True, text=True)

    def git(cwd, *a):
        return subprocess.run(["git", *a], cwd=cwd, env=env0, capture_output=True, text=True).stdout.strip()

    def write(repo, rel, text):
        p = Path(repo) / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)

    def run_step(script, repo, **env):
        out = tmp / f"out-{os.urandom(3).hex()}"; out.write_text("")
        r = sh(script, repo, GITHUB_OUTPUT=str(out), **env)
        return r, dict(l.split("=", 1) for l in out.read_text().split() if "=" in l)

    sh(f"git init -q --bare -b main {origin}", tmp)
    seed = tmp / "seed"
    sh(f"git init -q -b main {seed}", tmp)
    for rel, t in {"docs/index.html": "site v1 (cfpb 1, radar 1)\n", "docs/cfpb_snapshot.json": '{"snapshot_date": "2026-12-08"}\n',
                   "docs/radar/ic3.parquet": "radar 1\n", "reference/radar/http_state.json": "{}\n", "validation/report.md": "ok\n",
                   "pipeline/x.py": "code\n"}.items():
        write(seed, rel, t)
    sh(f"git add -A && git -c user.name=t -c user.email=t@x commit -qm base && git remote add origin {origin} && git push -q origin main", seed)
    clone = lambda name: (sh(f"git clone -q {origin} {tmp / name}", tmp), tmp / name)[1]
    remote_head = lambda: git(origin, "rev-parse", "main")
    show = lambda rel: git(origin, "show", f"main:{rel}")

    # B1 overlap: both jobs start from the same main; Radar pushes first, then the CFPB job rebases onto it
    c, r = clone("cfpb"), clone("radar")
    write(c, "docs/index.html", "site v2 (cfpb 2, radar 1)\n"); write(c, "docs/cfpb_snapshot.json", '{"snapshot_date": "2026-12-15"}\n')
    write(r, "docs/radar/ic3.parquet", "radar 2\n")
    rr, ro = run_step(RADAR_COMMIT, r, PUBLISH="true", MODE="annual")
    cr, co = run_step(CFPB_COMMIT, c, PUBLISH="true")
    record("B1", "overlapping CFPB and Radar runs: both pushes succeed and main keeps both data commits",
           rr.returncode == 0 and cr.returncode == 0 and ro.get("data_changed") == "true" and co.get("published") == "true"
           and show("docs/radar/ic3.parquet") == "radar 2" and "cfpb 2" in show("docs/index.html"),
           f"radar {rr.returncode} {ro}, cfpb {cr.returncode} {co}; log: {git(origin, 'log', '--format=%s', 'main')!r}")

    # B2 the shared rebuild starts from the latest main, so its site includes both sources
    s = clone("site")
    both = "cfpb 2" in (s / "docs/index.html").read_text() and (s / "docs/radar/ic3.parquet").read_text() == "radar 2\n"
    write(s, "docs/index.html", "site v3 (cfpb 2, radar 2)\n")
    sr, so = run_step(SITE_COMMIT, s, PUBLISH="true", REASON="Fraud Radar annual data (annual)")
    record("B2", "the rebuild checks out the latest main (both sources) and publishes one rebuild commit",
           both and sr.returncode == 0 and so.get("published") == "true" and show("docs/index.html") == "site v3 (cfpb 2, radar 2)"
           and git(origin, "log", "-1", "--format=%s", "main") == "Site rebuild: Fraud Radar annual data (annual)", f"{sr.stderr[-200:]} {so}")

    # B3 practice run: nothing is committed (the step's `if:` keeps it from running; replaying it unpublished is a no-op too)
    before = remote_head()
    p = clone("practice"); write(p, "docs/index.html", "practice\n")
    record("B3", "a practice run (publish off) commits nothing", "PUBLISH == 'true'" in str(next(x for x in site["jobs"]["build"]["steps"] if x.get("id") == "commit").get("if"))
           and remote_head() == before, before[:8])

    # B4 unchanged site: no empty commit, published=false, so no deploy follows
    u = clone("unchanged")
    ur, uo = run_step(SITE_COMMIT, u, PUBLISH="true", REASON="manual rebuild")
    record("B4", "an unchanged site creates no commit and no deploy", ur.returncode == 0 and uo.get("published") == "false" and remote_head() == before, uo)

    # B5 a stray file staged by a build step outside docs/ stops the run before committing
    g = clone("guard"); write(g, "docs/index.html", "site v4\n"); write(g, "pipeline/x.py", "tampered\n")
    sh("git add pipeline/x.py", g)
    gr, go = run_step(SITE_COMMIT, g, PUBLISH="true", REASON="x")
    rg = clone("radar-guard"); write(rg, "docs/radar/ic3.parquet", "radar 3\n"); write(rg, "docs/index.html", "not radar's\n"); sh("git add docs/index.html", rg)
    rgr, _ = run_step(RADAR_COMMIT, rg, PUBLISH="true", MODE="annual")
    record("B5", "a file outside the allowed paths stops the commit (site rebuild and Radar), main unchanged",
           gr.returncode != 0 and "unexpected file staged" in gr.stdout + gr.stderr and rgr.returncode != 0 and remote_head() == before,
           f"site exit {gr.returncode}, radar exit {rgr.returncode}")

    # B6 push race: main moves (a warnings commit) while the rebuild is running; it rebases and pushes
    s2, w = clone("site2"), clone("warn")
    write(w, "docs/radar/alerts.parquet", "warnings 429\n"); write(w, "docs/radar/alerts_latest.json", '{"total": 429}\n')
    run_step(RADAR_COMMIT, w, PUBLISH="true", MODE="alerts")
    write(s2, "docs/index.html", "site v5\n")
    s2r, s2o = run_step(SITE_COMMIT, s2, PUBLISH="true", REASON="race")
    record("B6", "a rebuild whose push races another commit rebases and still publishes both",
           s2r.returncode == 0 and s2o.get("published") == "true" and show("docs/index.html") == "site v5" and '"total": 429' in show("docs/radar/alerts_latest.json"),
           git(origin, "log", "--format=%s", "-3", "main").replace("\n", " | "))

    # B7 rollback: reverting the last rebuild restores the previous site exactly
    rb_ = clone("rollback")
    prev_blob = git(rb_, "rev-parse", "HEAD~1:docs/index.html")
    sh("git -c user.name=t -c user.email=t@x revert --no-edit HEAD >/dev/null && git push -q origin HEAD:main", rb_)
    record("B7", "rollback: `git revert` of the last rebuild restores the previous site byte-for-byte",
           git(origin, "rev-parse", "main:docs/index.html") == prev_blob and show("docs/index.html") == "site v3 (cfpb 2, radar 2)", prev_blob[:8])

    # B8 the deploy that follows a push to docs/** (deploy-pages.yml `on: push`) is what publishes a rollback
    record("B8", "deploy-pages.yml redeploys on a push that changes docs/ (how a rollback goes live)",
           "docs/**" in str(dep["on"].get("push", {}).get("paths")) and dep["on"]["push"]["branches"] == ["main"], dep["on"].get("push"))
finally:
    shutil.rmtree(tmp, ignore_errors=True)
after_head = subprocess.run(["git", "-C", str(ROOT), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
after_remote = subprocess.run(["git", "-C", str(ROOT), "remote", "-v"], capture_output=True, text=True).stdout
record("B9", "the real repository was not touched (same HEAD, same remotes; temporary folder removed)",
       after_head == real_head and after_remote == real_remote and not tmp.exists(), real_head[:8])

# ---------------------------------------------------------------- part C: Fraud Radar failure modes on a temporary copy
sys.path.insert(0, str(ROOT / "pipeline" / "radar"))
import common  # noqa: E402
import update_radar as ur  # noqa: E402
import alerts as alerts_mod  # noqa: E402

real_out = ROOT / "docs" / "radar"
real_hash, real_state = tree_hash(real_out), (ROOT / "reference/radar/http_state.json").read_bytes()
ctmp = Path(tempfile.mkdtemp(prefix="fs-radar-"))
try:
    out, stage = ctmp / "out", ctmp / "stage"
    shutil.copytree(real_out, out)
    shutil.copy2(ROOT / "reference/radar/http_state.json", ctmp / "http_state.json")
    ur.OUT, ur.STAGE, common.OUT, common.STAGE, common.HTTP_STATE = out, stage, out, stage, ctmp / "http_state.json"
    quiet = lambda *a, **k: None
    import store  # noqa: E402
    n_before = len(store.read("alerts", out))
    orig_sources = dict(alerts_mod.SOURCES)

    def down(_backfill):
        raise ConnectionError("network unreachable (simulated)")
    alerts_mod.SOURCES.update({k: down for k in orig_sources})
    h0 = tree_hash(out)
    code = ur.alerts(False, log=quiet)
    rows = store.read("alerts", out)
    status = json.loads((out / "radar_status.json").read_text())["alerts"]["sources"]
    record("C1", "every warning source unreachable: the archive is kept whole and the failure is recorded",
           code == 0 and len(rows) == n_before and all(v["status"] == "error" for v in status.values()), f"{n_before} -> {len(rows)}; {status}")

    def bad_item(_backfill):
        return [{"source": "fbi_ic3_psa", "url": "http://not-official.example/x", "title": "x", "published": "2026-12-14", "lang": "en"}]
    alerts_mod.SOURCES.update({k: (bad_item if k == "fbi_ic3_psa" else down) for k in orig_sources})
    h1 = tree_hash(out)
    code = ur.alerts(False, log=quiet)
    record("C2", "an invalid warning (non-https link) fails validation: exit 1, published copy unchanged byte-for-byte",
           code == 1 and tree_hash(out) == h1, f"exit {code}")
    alerts_mod.SOURCES.update(orig_sources)

    if (common.RAW / "ic3").exists():
        h2 = tree_hash(out)
        code = ur.annual(True, log=quiet, inject_failure=True)
        record("C3", "annual rebuild with a failing check: exit 1, published FBI/FTC tables unchanged byte-for-byte",
               code == 1 and tree_hash(out) == h2, f"exit {code}")
    else:
        record("C3", "annual rebuild with a failing check (skipped: no local download cache)", True, "data_raw/radar/ic3 missing")
finally:
    shutil.rmtree(ctmp, ignore_errors=True)
record("C4", "the real docs/radar and http_state.json were not touched",
       tree_hash(real_out) == real_hash and (ROOT / "reference/radar/http_state.json").read_bytes() == real_state, real_hash[:12])

n_fail = sum(not r[2] for r in results)
print(f"\n{len(results)} tests, {n_fail} failed")
sys.exit(1 if n_fail else 0)

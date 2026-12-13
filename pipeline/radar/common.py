"""Shared helpers for the Fraud Radar pipelines (Phase 8).

Polite, permitted access only: a declared User-Agent, a pause between requests, conditional requests
(ETag / Last-Modified) so unchanged files are not downloaded again, and no attempt to get around a refusal
(a 403 is recorded as "blocked", never retried with a disguised client).
"""
import csv
import hashlib
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REF = ROOT / "reference" / "radar"
RAW = ROOT / "data_raw" / "radar"              # git-ignored download cache
OUT = ROOT / "docs" / "radar"                  # validated, published-ready tables (not yet used by the site)
STAGE = ROOT / "build" / "radar_staging"       # git-ignored; new tables are written here first
UA = "FraudSignal/0.8 (+https://github.com/isabelsm20f-create/fraudsignal; open-source research project)"
PAUSE = 2.0
HTTP_STATE = REF / "http_state.json"           # ETag / Last-Modified / sha256 of every file fetched


class Blocked(Exception):
    """The server refused automated access (401/403/429). Never worked around."""


def load_state():
    return json.loads(HTTP_STATE.read_text()) if HTTP_STATE.exists() else {}


def save_state(state):
    HTTP_STATE.write_text(json.dumps(state, indent=1, sort_keys=True) + "\n")


def fetch(url, dest=None, state=None, pause=PAUSE, timeout=60, always_conditional=False):
    """GET with conditional headers. Returns (status, bytes or None).

    status: "new" (first download), "changed", "unchanged" (304 or same sha256), or raises Blocked.
    If dest is given the body is written there (only when new or changed)."""
    state = {} if state is None else state
    prev = state.get(url, {})
    headers = {"User-Agent": UA}
    if always_conditional or dest is None or Path(dest).exists():
        if prev.get("etag"):
            headers["If-None-Match"] = prev["etag"]
        if prev.get("last_modified"):
            headers["If-Modified-Since"] = prev["last_modified"]
    time.sleep(pause)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout) as r:
            body = r.read()
            meta = {"etag": r.headers.get("ETag"), "last_modified": r.headers.get("Last-Modified")}
    except urllib.error.HTTPError as e:
        if e.code == 304:
            return "unchanged", None
        if e.code in (401, 403, 429):
            raise Blocked(f"{url}: HTTP {e.code}")
        raise
    sha = hashlib.sha256(body).hexdigest()
    status = "new" if not prev else ("unchanged" if prev.get("sha256") == sha else "changed")
    state[url] = {**{k: v for k, v in meta.items() if v}, "sha256": sha, "bytes": len(body),
                  "checked": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    if dest is not None and status != "unchanged":
        Path(dest).parent.mkdir(parents=True, exist_ok=True)
        Path(dest).write_bytes(body)
    return status, body


def locations():
    """name or alias -> (code, kind), from reference/radar/us_locations.csv"""
    out = {}
    for r in csv.DictReader((REF / "us_locations.csv").open()):
        for n in [r["name"]] + [a for a in r["aliases"].split("|") if a]:
            out[n.lower()] = (r["code"], r["kind"])
    return out


def sha256_file(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()

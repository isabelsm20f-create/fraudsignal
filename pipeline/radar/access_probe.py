"""Access probe for official endpoints that refuse scripted requests from the development machine.

Run from GitHub Actions (workflow .github/workflows/radar-access-probe.yml) to learn whether these public,
official endpoints answer an openly identified research client from GitHub's network. One plain GET per URL,
a 3-second pause, the pipeline's declared User-Agent, no retries, no cookies, no browser imitation: a refusal
is recorded as a result, never worked around. Nothing is written except the report file named on the command line.

  python pipeline/radar/access_probe.py report.json
"""
import csv
import hashlib
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

UA = "FraudSignal/0.8 (+https://github.com/isabelsm20f-create/fraudsignal; open-source research project)"
HERE = Path(__file__).resolve().parent
MANIFEST = HERE.parents[1] / "reference" / "radar" / "ftc" / "manifest.csv"

TARGETS = [
    ("ftc_robots", "https://www.ftc.gov/robots.txt"),
    ("ftc_databook_page_2024", "https://www.ftc.gov/reports/consumer-sentinel-network-data-book-2024"),
    ("ftc_databook_page_2025", "https://www.ftc.gov/reports/consumer-sentinel-network-data-book-2025"),
    ("ftc_databook_pdf_2024", "https://www.ftc.gov/system/files/ftc_gov/pdf/csn-annual-data-book-2024.pdf"),
    ("consumer_ftc_robots", "https://consumer.ftc.gov/robots.txt"),
    ("ftc_consumer_alerts_rss", "https://www.consumer.ftc.gov/blog/gd-rss.xml"),
    ("ftc_consumer_alerts_page", "https://consumer.ftc.gov/consumer-alerts"),
    ("ftc_alertas_es_page", "https://consumidor.ftc.gov/alertas-para-consumidores"),
    ("investor_gov_alerts_page", "https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins"),
]


def probe(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read()
            return {"http": r.status, "content_type": r.headers.get("Content-Type"), "bytes": len(body),
                    "etag": r.headers.get("ETag"), "last_modified": r.headers.get("Last-Modified"),
                    "sha256": hashlib.sha256(body).hexdigest(), "seconds": round(time.time() - t0, 1),
                    "head": body[:120].decode("utf-8", "replace") if b"<" in body[:200] or url.endswith(".txt") else None}
    except urllib.error.HTTPError as e:
        return {"http": e.code, "error": e.reason, "seconds": round(time.time() - t0, 1)}
    except Exception as e:  # noqa: BLE001 - recorded
        return {"http": None, "error": f"{type(e).__name__}: {e}"[:200]}


def main(out):
    targets = list(TARGETS)
    held = {}
    if MANIFEST.exists():
        for r in csv.DictReader(MANIFEST.open()):
            targets.append((f"ftc_databook_zip_{r['edition']}", r["source_url"]))
            held[r["source_url"]] = r["sha256"]
    results = []
    for name, url in targets:
        r = {"name": name, "url": url, **probe(url)}
        if url in held and r.get("sha256"):
            r["matches_held_copy"] = r["sha256"] == held[url]
        results.append(r)
        print(f"{r['http']}  {name}  {r.get('bytes', '')}  {r.get('error', '')}", flush=True)
        time.sleep(3)
    Path(out).write_text(json.dumps({"probed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                                     "user_agent": UA, "results": results}, indent=1) + "\n")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "access_probe.json")

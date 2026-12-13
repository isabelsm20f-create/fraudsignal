"""Official scam warnings (Phase 8): FBI IC3 PSAs, SEC investor.gov alerts and bulletins, FTC consumer alerts.

Daily mode reads only the newest items (RSS / first listing pages). Backfill mode (--backfill) walks each
source's official archive pages to recover anything missed. Every item goes into one persistent archive
(docs/radar/alerts.parquet), deduplicated on (source, url). Existing items are never dropped; a source that
fails or refuses access leaves the archive as it was and is reported as such.

Access rules: declared User-Agent, 2-second pause, no retry with a disguised client after a refusal.
"""
import html
import re
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import Blocked, fetch  # noqa: E402

IC3 = "https://www.ic3.gov"
INV = "https://www.investor.gov"
INV_LIST = INV + "/introduction-investing/general-resources/news-alerts/alerts-bulletins"
INV_TYPES = {"46": "Investor Alert", "51": "Investor Bulletin"}
FTC_RSS = "https://www.consumer.ftc.gov/blog/gd-rss.xml"
FTC_LIST = "https://consumer.ftc.gov/consumer-alerts"


def _text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def _item(source, url, title, published, summary=None, category=None, item_type=None, lang="en"):
    return {"source": source, "url": url, "title": _text(title), "published": published, "summary": _text(summary) or None,
            "source_category": category, "item_type": item_type, "lang": lang}


# ---------------------------------------------------------------- FBI IC3
def ic3_page(year):
    import urllib.error
    try:
        _, body = fetch(f"{IC3}/PSA/{year}", state={})
    except urllib.error.HTTPError as e:
        if e.code == 404:                      # no page for that year
            return []
        raise
    return parse_ic3_list(body.decode("utf-8", "replace"))


def parse_ic3_list(page):
    out = []
    for m in re.finditer(r'<a[^>]+href="(/PSA/\d{4}/[^"]+)"[^>]*>(.*?)</a>.*?<time[^>]*datetime="([^"]+)"', page, re.S):
        out.append(_item("fbi_ic3_psa", IC3 + m.group(1), m.group(2), m.group(3)[:10], item_type="Public Service Announcement"))
    return out


def ic3_rss():
    _, body = fetch(f"{IC3}/PSA/RSS", state={})
    out = []
    for it in ET.fromstring(body).iter("item"):
        d = parsedate_to_datetime(it.findtext("pubDate")).date().isoformat()
        out.append(_item("fbi_ic3_psa", it.findtext("link"), it.findtext("title"), d, item_type="Public Service Announcement"))
    return out


def ic3_archive():
    _, body = fetch(f"{IC3}/PSA/Archive", state={})
    page = body.decode("utf-8", "replace")
    years = sorted({int(y) for y in re.findall(r'href="/PSA/(\d{4})"', page)})
    items = parse_ic3_list(page)
    return items, years


def ic3(backfill=False):
    items = ic3_rss()
    this = datetime.now(timezone.utc).year
    years = [this, this - 1]
    if backfill:
        arch, listed = ic3_archive()
        items += arch
        # IC3 keeps a page per year (/PSA/{YYYY}) back to its early years, although /PSA/Archive links only 2020:
        # try every year since IC3 began (2000); years without announcements simply return no items.
        years = sorted(set(listed) | set(range(2000, this + 1)))
    for y in years:
        try:
            items += ic3_page(y)
        except Blocked:
            raise
        except Exception as e:  # noqa: BLE001 - one slow or failing page must not discard the others
            PAGE_ERRORS.append(f"{IC3}/PSA/{y}: {type(e).__name__}: {e}"[:200])
    return items


# ---------------------------------------------------------------- SEC investor.gov
def parse_investor(page, item_type):
    out = []
    for row in re.findall(r'<div class="views-row">(.*?)(?=<div class="views-row">|</div>\s*</div>\s*<nav|$)', page, re.S):
        a = re.search(r'<a href="([^"]+)"[^>]*>(.*?)</a>', row, re.S)
        d = re.search(r'entity-list-date">([^<]+)<', row)
        if not a or not d:
            continue
        summ = re.search(r'entity-list-summary">(.*?)</div>', row, re.S)
        cat = re.search(r'views-label-term-node-tid">Category</span><span class="field-content">(.*?)</span>', row, re.S)
        date = datetime.strptime(d.group(1).strip(), "%b %d, %Y").date().isoformat()
        out.append(_item("sec_investor_gov", INV + a.group(1) if a.group(1).startswith("/") else a.group(1), a.group(2), date,
                         summ.group(1) if summ else None, _text(cat.group(1)) if cat else None, item_type))
    return out


def investor(backfill=False, max_pages=60):
    items = []
    for tid, label in INV_TYPES.items():
        for page in range(0, max_pages if backfill else 1):
            _, body = fetch(f"{INV_LIST}?field_news_type_target_id={tid}&page={page}", state={})
            got = parse_investor(body.decode("utf-8", "replace"), label)
            if not got:
                break
            items += got
    return items


# ---------------------------------------------------------------- FTC consumer alerts
def ftc(backfill=False):
    """RSS feed of the FTC consumer blog/alerts. Raises Blocked when ftc.gov refuses automated access."""
    _, body = fetch(FTC_RSS, state={})
    out = []
    for it in ET.fromstring(body).iter("item"):
        raw = (it.findtext("pubDate") or "").split("|")[0].strip()
        try:
            d = datetime.strptime(raw, "%B %d, %Y").date().isoformat()
        except ValueError:
            d = None
        out.append(_item("ftc_consumer_alerts", it.findtext("link"), it.findtext("title"), d, it.findtext("description"),
                         item_type="Consumer Alert"))
    return out


SOURCES = {"fbi_ic3_psa": ic3, "sec_investor_gov": investor, "ftc_consumer_alerts": ftc}
PAGE_ERRORS = []          # pages that failed inside an otherwise working source (retried on the next run)


def collect(backfill=False, log=print):
    """-> (items, status per source). A failing source does not stop the others."""
    items, status = [], {}
    for name, fn in SOURCES.items():
        t0 = time.time()
        PAGE_ERRORS.clear()
        try:
            got = fn(backfill)
            items += got
            status[name] = {"status": "partial" if PAGE_ERRORS else "ok", "items": len(got),
                            "seconds": round(time.time() - t0, 1)}
            if PAGE_ERRORS:
                status[name]["failed_pages"] = list(PAGE_ERRORS)
        except Blocked as e:
            status[name] = {"status": "blocked", "detail": str(e)}
        except Exception as e:  # noqa: BLE001 - reported, archive kept
            status[name] = {"status": "error", "detail": f"{type(e).__name__}: {e}"[:300]}
        log(f"alerts {name}: {status[name]}")
    return items, status

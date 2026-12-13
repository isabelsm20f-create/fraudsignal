"""Feasibility study (2026-12-13): fetch one IC3 annual state page per year and parse its HTML tables.

Usage: python3 -I sources/feasibility/ic3_state_sample.py STATE_NAME YEAR [YEAR ...]
Polite: one request per page, 2-second pause, declared User-Agent. Prints parsed rows.
"""
import html, re, sys, time, urllib.request

UA = "FraudSignal-research/0.1 (academic data feasibility study)"
def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60).read().decode("utf-8", "replace")

def tables(page):
    out = []
    for t in re.findall(r"<table.*?</table>", page, flags=re.S | re.I):
        rows = []
        for tr in re.findall(r"<tr.*?</tr>", t, flags=re.S | re.I):
            cells = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", tr, flags=re.S | re.I)]
            if cells: rows.append(cells)
        out.append(rows)
    return out

state, years = sys.argv[1], sys.argv[2:]
for y in years:
    base = f"https://www.ic3.gov/AnnualReport/Reports/{y}State/"
    idx = get(base)
    opts = dict((name.strip(), v) for v, name in re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)', idx))
    if state not in opts:
        print(y, "state not in list"); continue
    time.sleep(2)
    page = get(f"{base}?s={opts[state]}")
    title = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.S)
    ts = tables(page)
    print(f"== {y} s={opts[state]} title={re.sub('<[^>]+>', '', title.group(1)).strip() if title else '?'} tables={len(ts)} rows={[len(t) for t in ts]}")
    for t in ts:
        print("   header:", t[0][:6], "| first:", t[1][:6] if len(t) > 1 else "")
    time.sleep(2)

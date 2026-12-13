"""FBI IC3 annual statistics (Phase 8): release detection, fetching and parsing.

Sources (public, robots.txt permits /AnnualReport):
  - national report PDF   https://www.ic3.gov/AnnualReport/Reports/{YYYY}_IC3Report.pdf
  - state pages (HTML)    https://www.ic3.gov/AnnualReport/Reports/{YYYY}State/?s={id}

What each gives (as published, never re-derived):
  - state pages: per location and year, for each IC3 crime type and each descriptor, the victim count, victim
    loss, subject count and subject loss; and victims and losses by age band (only complainants who gave an age).
  - PDF "Overall State Statistics": the reported total per location (victims in 2016-2022, complaints from 2023)
    and the reported total loss. These are the totals FraudSignal uses.

Rules from IC3's own notes (2025 report, Appendix B/C): each complaint has ONE crime type; descriptors (e.g.
Cryptocurrency, AI Related) are added on top and overlap the crime types, so they are never summed with them.

Release detection: the PDF is checked with a conditional request (ETag / Last-Modified; IC3 answers 304 when
unchanged). The 57 state pages of a year are fetched only when that year is new or its PDF changed.
"""
import html
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import RAW, Blocked, fetch, locations  # noqa: E402

BASE = "https://www.ic3.gov/AnnualReport/Reports"
FIRST_YEAR = 2016                    # first year with state pages
RAWDIR = RAW / "ic3"


# ---------------------------------------------------------------- release detection
def listed_years(state):
    """Years whose national report or state folder is linked from the reports page, plus earlier years
    probed directly (2020's state folder exists but is not linked)."""
    _, body = fetch(BASE, state={}, pause=1.0)          # the listing is tiny; always read it
    page = body.decode("utf-8", "replace")
    pdf_years = {int(y) for y in re.findall(r"/(\d{4})_IC3Report\.pdf", page)}
    state_years = {int(y) for y in re.findall(r"/(\d{4})State/?[\"']", page)}
    return pdf_years, state_years


def check_year(year, state):
    """Conditional request for the year's PDF. Returns 'new' | 'changed' | 'unchanged'."""
    status, _ = fetch(f"{BASE}/{year}_IC3Report.pdf", dest=pdf_path(year), state=state, always_conditional=True)
    return status


def pdf_path(year):
    return RAWDIR / "pdf" / f"{year}_IC3Report.pdf"


# ---------------------------------------------------------------- state pages
def state_options(year, state):
    _, body = fetch(f"{BASE}/{year}State/", state={})
    page = body.decode("utf-8", "replace")
    return [(v, html.unescape(n).strip()) for v, n in re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)', page)]


def fetch_state_pages(year, state, log=print):
    opts = state_options(year, state)
    out = RAWDIR / str(year) / "states"
    out.mkdir(parents=True, exist_ok=True)
    for v, name in opts:
        fetch(f"{BASE}/{year}State/?s={v}", dest=out / f"s{int(v):02d}.html", state={})
    (out / "options.tsv").write_text("".join(f"{v}\t{n}\n" for v, n in opts))
    log(f"IC3 {year}: {len(opts)} state pages fetched")
    return opts


def _cells(tr):
    return [html.unescape(re.sub(r"<[^>]+>", "", c)).replace("\xa0", " ").strip()
            for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", tr, flags=re.S | re.I)]


def _num(s):
    s = s.replace("$", "").replace(",", "").strip()
    return int(s) if s and s.lstrip("-").isdigit() else None


TABLE_MEASURE = {("Crime Type", "Victim Count"): "victim_count", ("Crime Type", "Loss Amount", 1): "victim_loss",
                 ("Crime Type", "Subject Count"): "subject_count", ("Crime Type", "Loss Amount", 3): "subject_loss"}


def parse_state_page(text):
    """-> (crime_rows, age_rows). crime_rows: dicts(label, kind, measure, value); kind = crime_type|descriptor."""
    tables = re.findall(r"<table.*?</table>", text, flags=re.S | re.I)
    crime, age, loss_seen = [], [], 0
    for t in tables:
        rows = [_cells(tr) for tr in re.findall(r"<tr.*?</tr>", t, flags=re.S | re.I)]
        rows = [r for r in rows if r]
        if not rows:
            continue
        head = rows[0]
        if head[:2] == ["Age Range", "Count"]:
            for r in rows[1:]:
                if r and r[0]:
                    age.append({"age_band": r[0], "victim_count": _num(r[1]), "victim_loss": _num(r[2])})
            continue
        if len(head) < 2 or head[0] != "Crime Type":
            continue
        if head[1] == "Loss Amount":
            loss_seen += 1
            measure = "victim_loss" if loss_seen == 1 else "subject_loss"
        else:
            measure = {"Victim Count": "victim_count", "Subject Count": "subject_count"}.get(head[1])
        if measure is None:
            raise ValueError(f"unknown IC3 table header {head}")
        kind = "crime_type"
        for r in rows[1:]:
            if r[0].startswith("Descriptors"):
                kind = "descriptor"
                continue
            if r[0].startswith("*"):
                continue
            for i in (0, 2):
                if len(r) > i + 1 and r[i]:
                    crime.append({"label": r[i], "kind": kind, "measure": measure, "value": _num(r[i + 1])})
    return crime, age


# ---------------------------------------------------------------- PDF state totals
def pdf_pages(path):
    import pypdf
    return [p.extract_text() or "" for p in pypdf.PdfReader(str(path)).pages]


EXCLUDE = re.compile(r"(?i)subject|60\s*\+|crypto|17\s*/\s*younger|per\s*100|per\s*capita|elder|destination")


def _state_table_pages(pages):
    """First page with the all-complainant count-by-state table, and first with losses-by-state."""
    count_p = loss_p = None
    for i, p in enumerate(pages):
        if "Wyoming" not in p:
            continue
        flat = re.sub(r"\s+", " ", p)
        head = re.search(r"Rank State (Victims|Complaints|Count|Loss)\b", flat)
        if not head:
            continue
        title = flat[:head.start()]
        if EXCLUDE.search(title):
            continue
        if head.group(1) == "Loss":
            loss_p = loss_p if loss_p is not None else i
        else:
            count_p = count_p if count_p is not None else i
    return count_p, loss_p


def parse_pdf_state_table(page_text, locs):
    """Rows 'rank name value' (two columns per line in the PDF). Returns {code: (rank, name_as_printed, value)}."""
    flat = re.sub(r"\s+", " ", page_text)
    flat = flat[re.search(r"Rank State \w+", flat).start():]
    names = sorted(locs, key=len, reverse=True)
    name_re = "|".join(re.escape(n) for n in names)
    out = {}
    for m in re.finditer(rf"\b(\d{{1,2}}) ({name_re}) (\$ ?[\d,]+|[\d,]+)(?=\s|$)", flat, flags=re.I):
        rank, name, val = int(m.group(1)), m.group(2), _num(m.group(3))
        code = locs[name.lower()][0]
        if code not in out and val is not None:
            out[code] = (rank, name, val)
    return out


def pdf_state_totals(year, path, locs):
    pages = pdf_pages(path)
    cp, lp = _state_table_pages(pages)
    if cp is None or lp is None:
        raise ValueError(f"IC3 {year}: state tables not found in PDF (count page {cp}, loss page {lp})")
    flat = re.sub(r"\s+", " ", pages[cp])
    unit = "victims" if re.search(r"Rank State Victims", flat) else "complaints"
    counts = parse_pdf_state_table(pages[cp], locs)
    losses = parse_pdf_state_table(pages[lp], locs)
    national = None
    for p in pages[:10]:
        m = re.search(r"([\d,]{6,9})\s*(?:total\s+)?complaints", re.sub(r"\s+", " ", p), flags=re.I)
        if m:
            national = _num(m.group(1))
            break
    return {"unit": unit, "count_page": cp + 1, "loss_page": lp + 1, "counts": counts, "losses": losses,
            "national_complaints_text": national}


if __name__ == "__main__":       # quick manual check: python pipeline/radar/ic3.py 2025
    locs = locations()
    for y in sys.argv[1:]:
        r = pdf_state_totals(int(y), pdf_path(int(y)), locs)
        print(y, r["unit"], "pages", r["count_page"], r["loss_page"], "| counts", len(r["counts"]), "| losses", len(r["losses"]),
              "| WA", r["counts"].get("WA"), r["losses"].get("WA"))

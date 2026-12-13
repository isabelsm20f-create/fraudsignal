"""Build the IC3 tables for one year from the cached official files (data_raw/radar/ic3)."""
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import REF  # noqa: E402
from ic3 import RAWDIR, parse_state_page, pdf_path, pdf_state_totals  # noqa: E402


def year_rules():
    out = {}
    for r in csv.DictReader((REF / "ic3_year_rules.csv").open()):
        out[int(r["year"])] = {**r, "year": int(r["year"]), "crime_types_additive": r["crime_types_additive"] == "true"}
    return out


def build_year(year, locs, pages_only=False):
    """-> dict of row lists for ic3_state_totals / ic3_state_crime / ic3_state_age, plus parse notes.
    pages_only: parse the state pages only (crime and age tables); the PDF totals are not read."""
    notes = []
    sdir = RAWDIR / str(year) / "states"
    opts = [ln.split("\t") for ln in (sdir / "options.tsv").read_text().splitlines() if ln.strip()]
    page_loc = {}
    for v, name in opts:
        hit = locs.get(name.strip().lower())
        if hit is None:
            raise ValueError(f"IC3 {year}: state page option '{name}' is not in us_locations.csv")
        page_loc[int(v)] = hit

    crime, age = [], []
    for v, (code, kind) in sorted(page_loc.items()):
        c, a = parse_state_page((sdir / f"s{v:02d}.html").read_text(encoding="utf-8", errors="replace"))
        merged = {}
        for r in c:
            k = (r["label"], r["kind"])
            merged.setdefault(k, {"year": year, "state": code, "label": r["label"], "label_kind": r["kind"]})
            col = {"victim_count": "victim_count", "victim_loss": "victim_loss_usd",
                   "subject_count": "subject_count", "subject_loss": "subject_loss_usd"}[r["measure"]]
            if merged[k].get(col) is not None:
                raise ValueError(f"IC3 {year} {code}: '{r['label']}' appears twice in the {col} table")
            merged[k][col] = r["value"]
        crime += merged.values()
        age += [{"year": year, "state": code, **r, "victim_loss_usd": r.pop("victim_loss")} for r in a]

    if pages_only:
        return {"ic3_state_crime": crime, "ic3_state_age": age}, notes
    tot = pdf_state_totals(year, pdf_path(year), locs)
    totals = []
    kinds = {code: kind for code, kind in page_loc.values()}
    for code in sorted(set(tot["counts"]) | set(tot["losses"]) | set(kinds)):
        c, l = tot["counts"].get(code), tot["losses"].get(code)
        if c is None or l is None:
            notes.append(f"{code}: not listed in the PDF {'count' if c is None else 'loss'} table")
        totals.append({"year": year, "state": code, "state_name": (c or l or (None, None))[1],
                       "location_kind": kinds.get(code), "count_unit": tot["unit"],
                       "reported_count": c[2] if c else None, "count_rank": c[0] if c else None,
                       "reported_loss_usd": l[2] if l else None, "loss_rank": l[0] if l else None,
                       "count_page": tot["count_page"], "loss_page": tot["loss_page"]})
    return {"ic3_state_totals": totals, "ic3_state_crime": crime, "ic3_state_age": age}, notes


# ---------------------------------------------------------------- correction detection for state pages
CRIME_KEY = ("year", "state", "label_kind", "label")
CRIME_VAL = ("victim_count", "victim_loss_usd", "subject_count", "subject_loss_usd")
AGE_KEY = ("year", "state", "age_band")
AGE_VAL = ("victim_count", "victim_loss_usd")


def _norm(v):
    return None if v is None else float(v)


def page_differences(old, new, detected):
    """Compare published rows with freshly parsed rows for one year. -> list of revision records
    (one per changed, added or removed value), with the old value kept for reproducibility."""
    out = []
    for table, key, vals in (("ic3_state_crime", CRIME_KEY, CRIME_VAL), ("ic3_state_age", AGE_KEY, AGE_VAL)):
        o = {tuple(r[k] for k in key): r for r in old[table]}
        n = {tuple(r[k] for k in key): r for r in new[table]}
        for k in sorted(set(o) | set(n), key=str):
            for f in vals:
                a = _norm(o[k][f]) if k in o else None
                b = _norm(n[k][f]) if k in n else None
                if a != b or (k in o) != (k in n):
                    out.append({"detected": detected, "table_name": table, "year": k[0], "state": k[1],
                                "item": " / ".join(str(x) for x in k[2:]), "field": f,
                                "change": "added" if k not in o else "removed" if k not in n else "changed",
                                "old_value": a, "new_value": b})
    return out

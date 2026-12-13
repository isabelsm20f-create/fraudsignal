"""FTC Consumer Sentinel Network Data Book (Phase 8): parse the official CSV editions into tidy tables.

Input: reference/radar/ftc/csn-data-book-{YYYY}.zip with reference/radar/ftc/manifest.csv (source URL,
sha256, how it was obtained). ftc.gov refuses scripted downloads from the development machine (403); these
files were saved through a web fetcher and are public-domain U.S. Government works. The pipeline verifies the
checksums and never edits the files. See update_radar.py for the release check.

Conventions
  - Every row keeps `edition` (Data Book year) and `year` (the year the figure describes).
  - Money: `loss_usd` plus `loss_precision` = 'exact' (e.g. "$104,201,969") or 'rounded_million' ("$2,089M").
  - Footnote markers († ‡ *) are removed from labels and kept in `label_note`.
  - Stated denominators (e.g. "# of Reports with Payment Method") go to the table ftc_denominators.
  - Categories and subcategories are NOT mutually exclusive: FTC notes "Consumers can report more than one
    category or subcategory", and two catch-all categories (Unspecified Reports, Miscellaneous Reports) appear
    only in the detailed table. Shares therefore must not be summed to 100%.
"""
import csv
import io
import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import REF, locations, sha256_file  # noqa: E402

FTC = REF / "ftc"
MARKS = "†‡*§"


def read_csv(z, suffix):
    """The edition's file named exactly '{YYYY}_CSN{suffix}' (prefix match is not safe: e.g. _Report_Categories…
    is also the end of _Detailed_Report_Categories…)."""
    name = next((n for n in z.namelist() if re.fullmatch(r"\d{4}_CSN" + re.escape(suffix), n.split("/")[-1])), None)
    if name is None:
        return None
    return list(csv.reader(io.StringIO(z.read(name).decode("cp1252"))))


def table(rows, first_header):
    """(header, data rows, footer rows) for the table whose header row starts with first_header."""
    h = next(i for i, r in enumerate(rows) if r and r[0].strip() == first_header)
    data, i = [], h + 1
    while i < len(rows) and rows[i] and rows[i][0].strip():
        data.append([c.strip() for c in rows[i]])
        i += 1
    return [c.strip() for c in rows[h]], data, rows[i:]


def clean_label(s):
    s = s.strip()
    note = "".join(ch for ch in s if ch in MARKS)
    return s.strip(MARKS + " ").replace(" ", " "), note


def num(s):
    s = (s or "").replace(",", "").replace("$", "").replace("%", "").strip()
    try:
        return float(s.rstrip("M")) * (1e6 if s.endswith("M") else 1) if s else None
    except ValueError:
        return None


def money(s):
    s = (s or "").strip()
    return num(s), ("rounded_million" if s.rstrip().endswith("M") else "exact")


def footer_values(footer):
    out = {}
    for r in footer:
        if r and r[0].strip() and len(r) > 1 and num(r[1]) is not None:
            out[r[0].strip()] = num(r[1])
    return out


def parse_edition(path, locs):
    ed = int(re.search(r"(\d{4})", path.name).group(1))
    z = zipfile.ZipFile(path)
    T = {k: [] for k in ["reports_by_year", "categories", "subcategories", "fraud_category_losses", "contact_methods",
                         "payment_methods", "age", "amount_lost", "state_fraud", "state_rankings", "state_top_categories",
                         "msa", "identity_theft_types", "contributors", "denominators"]}

    def denom(table_name, key, value):
        T["denominators"].append({"edition": ed, "table_name": table_name, "measure": key, "value": value})

    # reports by year (total) and by type
    _, d, _ = table(read_csv(z, "_Report_Count.csv"), "Year")
    bytype = {r[0]: r for r in table(read_csv(z, "_Number_of_Reports_by_Type.csv"), "Year")[1]}
    for r in d:
        t = bytype.get(r[0])
        T["reports_by_year"].append({"edition": ed, "year": int(r[0]), "reports": num(r[1]),
                                     "fraud": num(t[1]) if t else None, "identity_theft": num(t[2]) if t else None,
                                     "other": num(t[3]) if t else None})
    # ranked categories over three years and detailed subcategories
    for r in table(read_csv(z, "_Report_Categories_over_Three_Years.csv"), "Year")[1]:
        lab, note = clean_label(r[1])
        T["categories"].append({"edition": ed, "year": int(r[0]), "category": lab, "label_note": note,
                                "reports": num(r[2]), "pct_of_all_reports": num(r[3])})
    for r in table(read_csv(z, "_Detailed_Report_Categories_over_Three_Years.csv"), "Year")[1]:
        cat, n1 = clean_label(r[1]); sub, n2 = clean_label(r[2])
        T["subcategories"].append({"edition": ed, "year": int(r[0]), "category": cat, "subcategory": sub,
                                   "label_note": (n1 + n2) or "", "reports": num(r[3]), "pct_of_all_reports": num(r[4])})
    # top fraud categories with losses (Report_Type file, second table)
    rows = read_csv(z, "_Report_Type.csv")
    for r in table(rows, "Report Type")[1]:
        denom("report_type", r[0], num(r[1]))
    _, d, _ = table(rows, "Rank")
    for r in d:
        loss, prec = money(r[4])
        lab, note = clean_label(r[1])
        T["fraud_category_losses"].append({"edition": ed, "year": ed, "rank": int(r[0]), "category": lab, "label_note": note,
                                           "reports": num(r[2]), "pct_reporting_loss": num(r[3]), "loss_usd": loss,
                                           "loss_precision": prec, "median_loss_usd": num(r[5])})
    # contact and payment methods (with their stated denominators)
    h, d, f = table(read_csv(z, "_Fraud_Reports_by_Contact_Method.csv"), "Contact Method")
    for r in d:
        loss, prec = money(r[4])
        T["contact_methods"].append({"edition": ed, "year": ed, "contact_method": r[0], "reports": num(r[1]),
                                     "pct_of_reports_with_method": num(r[2]), "pct_reporting_loss": num(r[3]),
                                     "loss_usd": loss, "loss_precision": prec, "median_loss_usd": num(r[5])})
    for k, v in footer_values(f).items():
        denom("contact_methods", k, v)
    h, d, f = table(read_csv(z, "_Fraud_Reports_by_Payment_Method.csv"), "Payment Method")
    for r in d:
        loss, prec = money(r[2])
        T["payment_methods"].append({"edition": ed, "year": ed, "payment_method": r[0], "reports": num(r[1]),
                                     "loss_usd": loss, "loss_precision": prec})
    for k, v in footer_values(f).items():
        denom("payment_methods", k, v)
    # age
    rows = read_csv(z, "_Reported_Frauds_and_Losses_by_Age.csv")
    h, d, f = table(rows, "Age Range")
    for r in d:
        loss, prec = money(r[3])
        T["age"].append({"edition": ed, "year": ed, "age_band": r[0], "reports": num(r[1]), "pct_of_reports_with_age": num(r[2]),
                         "loss_usd": loss, "loss_precision": prec, "median_loss_usd": num(r[4]), "pct_reporting_loss": num(r[5])})
    text = " ".join(" ".join(r) for r in rows)
    m = re.search(r"provided their age: ([\d,]+)", text)
    if m:
        denom("age", "reports with age", num(m.group(1)))
    # amount lost
    rows = read_csv(z, "_Fraud_Reports_by_Amount_Lost.csv")
    for r in rows:
        if r and r[0].strip() in ("Number of Fraud Reports", "Reports with $ Loss", "Total $ Loss", "Median $ Loss"):
            denom("amount_lost", r[0].strip(), num(r[1]))
    _, d, _ = table(rows, "Amount Lost")
    for r in d:
        T["amount_lost"].append({"edition": ed, "year": ed, "loss_band": r[0], "reports": num(r[1])})
    # states
    for r in table(read_csv(z, "_State_Fraud_Reports_and_Losses.csv"), "State")[1]:
        loss, prec = money(r[3])
        code = locs.get(r[0].lower(), (None,))[0]
        T["state_fraud"].append({"edition": ed, "year": ed, "state": code, "state_name": r[0], "reports": num(r[1]),
                                 "pct_reporting_loss": num(r[2]), "loss_usd": loss, "loss_precision": prec,
                                 "median_loss_usd": num(r[4])})
    for kind, suf in (("fraud_and_other", "_State_Rankings_Fraud_and_Other_Reports.csv"),
                      ("identity_theft", "_State_Rankings_Identity_Theft_Reports.csv")):
        for r in table(read_csv(z, suf), "Rank")[1]:
            T["state_rankings"].append({"edition": ed, "year": ed, "report_kind": kind, "rank": int(r[0]),
                                        "state": locs.get(r[1].lower(), (None,))[0], "state_name": r[1],
                                        "reports_per_100k": num(r[2]), "reports": num(r[3])})
    for r in table(read_csv(z, "_State_Top_Ten_Report_Categories.csv"), "State")[1]:
        lab, note = clean_label(r[1])
        T["state_top_categories"].append({"edition": ed, "year": ed, "state": locs.get(r[0].lower(), (None,))[0],
                                          "state_name": r[0], "category": lab, "label_note": note,
                                          "reports": num(r[2]), "pct_of_state_reports": num(r[3])})
    for kind, suf in (("fraud_and_other", "_Metropolitan_Areas_Fraud_and_Other_Reports.csv"),
                      ("identity_theft", "_Metropolitan_Areas_Identity_Theft_Reports.csv")):
        for r in table(read_csv(z, suf), "Rank")[1]:
            T["msa"].append({"edition": ed, "year": ed, "report_kind": kind, "rank": int(r[0]), "metro_area": r[1],
                             "reports_per_100k": num(r[2]), "reports": num(r[3])})
    for r in table(read_csv(z, "_Identity_Theft_Reports_by_Type.csv"), "Theft Type")[1]:
        T["identity_theft_types"].append({"edition": ed, "year": ed, "theft_type": clean_label(r[0])[0],
                                          "theft_subtype": clean_label(r[1])[0], "reports": num(r[2])})
    for r in table(read_csv(z, "_Data_Contributors.csv"), "Year")[1]:
        T["contributors"].append({"edition": ed, "year": int(r[0]), "contributor": r[1], "reports": num(r[2]),
                                  "pct_of_all_reports": num(r[3])})
    return T


def manifest():
    rows = list(csv.DictReader((FTC / "manifest.csv").open()))
    bad = [r["file"] for r in rows if sha256_file(FTC / r["file"]) != r["sha256"]]
    if bad:
        raise ValueError(f"FTC files changed since they were recorded: {bad}")
    return rows


def parse_all():
    locs = locations()
    out = {}
    for r in manifest():
        for k, v in parse_edition(FTC / r["file"], locs).items():
            out.setdefault(k, []).extend(v)
    return out


if __name__ == "__main__":
    for k, v in parse_all().items():
        print(f"{k:24s} {len(v):6d} rows")

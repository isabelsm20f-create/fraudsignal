"""Feasibility study (2026-12-13): parse and cross-check sample files from official sources.

Usage: python3 -I sources/feasibility/validate_samples.py <folder with unzipped csn/ and dnc/ data books>
Prints aggregate checks only. Nothing here is part of the production pipeline.
"""
import csv, re, sys
from pathlib import Path

base = Path(sys.argv[1])
CSN = base / "csn/CSVs"
DNC = base / "dnc/CSV data"
out = []
def check(name, ok, detail):
    out.append(ok); print(f"[{'PASS' if ok else 'FAIL'}] {name}: {detail}")

def rows(path, header_startswith):
    """Data Book CSVs: title line(s), a header row, data rows, then blank rows and footnotes."""
    lines = list(csv.reader(path.open(encoding="utf-8-sig", errors="replace")))
    h = next(i for i, r in enumerate(lines) if r and r[0].strip() == header_startswith)
    data = []
    for r in lines[h + 1:]:
        if not r or not r[0].strip():
            break
        data.append([c.strip() for c in r])
    return [c.strip() for c in lines[h]], data, lines

def num(s):
    s = s.replace("$", "").replace(",", "").replace("%", "").strip()
    mult = 1e6 if s.endswith("M") else 1
    return float(s.rstrip("M")) * mult if s else None

# 1. state fraud reports add up close to the national fraud count (state unknown / foreign reports excluded)
h, st, _ = rows(CSN / "2024_CSN_State_Fraud_Reports_and_Losses.csv", "State")
n_state = sum(num(r[1]) for r in st); loss_state = sum(num(r[3]) for r in st)
_, pm, pm_all = rows(CSN / "2024_CSN_Fraud_Reports_by_Payment_Method.csv", "Payment Method")
nat_fraud = next(num(r[1]) for r in pm_all if r and r[0].startswith("Number of Fraud Reports"))
check("state rows", len(st) in (51, 52, 53), f"{len(st)} rows ({', '.join(r[0] for r in st if r[0] not in ('District of Columbia',) and len(r[0]) > 14)[:80]}…)")
check("states sum to at most the national fraud count", n_state <= nat_fraud, f"{n_state:,.0f} of {nat_fraud:,.0f} fraud reports have a U.S. state ({n_state / nat_fraud:.0%})")
check("state losses (exact dollars)", loss_state > 0, f"${loss_state / 1e9:.2f}bn summed over states")

# 2. payment methods: reports sum vs stated '# of Reports with Payment Method'
with_pm = next(num(r[1]) for r in pm_all if r and r[0].startswith("# of Reports with Payment"))
s_pm = sum(num(r[1]) for r in pm)
check("payment methods add up to reports with a payment method", abs(s_pm - with_pm) / with_pm < 0.01, f"{s_pm:,.0f} vs stated {with_pm:,.0f}; losses are rounded to $M ({len(pm)} methods)")

# 3. age groups vs stated total with age
_, ag, ag_all = rows(CSN / "2024_CSN_Reported_Frauds_and_Losses_by_Age.csv", "Age Range")
stated = int(re.search(r"provided their age: ([\d,]+)", " ".join(" ".join(r) for r in ag_all)).group(1).replace(",", ""))
s_age = sum(num(r[1]) for r in ag)
check("age groups add up to reports with an age", abs(s_age - stated) / stated < 0.005, f"{s_age:,.0f} vs stated {stated:,}; {len(ag)} age bands")

# 4. contact methods
_, cm, cm_all = rows(CSN / "2024_CSN_Fraud_Reports_by_Contact_Method.csv", "Contact Method")
with_cm = next(num(r[1]) for r in cm_all if r and r[0].startswith("# of Reports with Contact"))
check("contact methods add up", abs(sum(num(r[1]) for r in cm) - with_cm) / with_cm < 0.01, f"{sum(num(r[1]) for r in cm):,.0f} vs stated {with_cm:,.0f}")

# 5. categories and subcategories
_, cat, _ = rows(CSN / "2024_CSN_Report_Categories.csv", "Rank")
check("top-level categories", len(cat) >= 25, f"{len(cat)} categories; shares sum to {sum(num(r[3]) for r in cat):.1f}% (+7% 'Other Misc.' per footnote; remainder unexplained)")
dh, det, _ = rows(CSN / "2024_CSN_Detailed_Report_Categories_over_Three_Years.csv", "Year")
yrs = sorted({r[0] for r in det}); sub24 = [r for r in det if r[0] == "2024"]
check("subcategories (three years, national, counts only)", len(sub24) > 50, f"{len(det)} rows for {yrs}; {len(sub24)} subcategories in 2024 across {len({r[1] for r in sub24})} categories")
imp = [r for r in sub24 if r[1] == "Imposter Scams"]
print("      sample (2024, Imposter Scams):", "; ".join(f"{r[2]} {r[3]}" for r in imp))

# 6. state x category
th, top, tl = rows(CSN / "2024_CSN_State_Top_Ten_Report_Categories.csv", "State")
check("state x category table", len(top) > 100, f"{len(top)} rows, columns {th[:5]} (top 10 categories per state only)")

# 7. metro areas
mh, msa, _ = rows(CSN / "2024_CSN_Metropolitan_Areas_Fraud_and_Other_Reports.csv", "Rank")
check("metro areas", len(msa) > 100, f"{len(msa)} metro areas; columns {mh[:4]}")

# 8. DNC fiscal-year data book: state x topic
dh2, dst, _ = rows(DNC / "2025_DNC_State_Complaints_by_Topic.csv", "Consumer State")
check("DNC state x topic", len(dst) >= 50, f"{len(dst)} rows; columns {dh2[:6]}")
print(f"\n{len(out)} checks, {out.count(False)} failed")

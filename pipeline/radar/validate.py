"""Validation of the staged Fraud Radar tables. A 'fail' check blocks promotion; 'info' checks record findings.

Each check returns {id, name, level, passed, detail}. Findings (e.g. how far IC3 crime-type sums are from the
reported totals) are measured and reported, never "fixed" by editing the data.
"""
import csv
from collections import Counter, defaultdict

from common import REF


def chk(out, cid, name, passed, detail="", level="fail"):
    out.append({"id": cid, "name": name, "level": level, "passed": bool(passed), "detail": detail})


def ic3_checks(T, years):
    out = []
    locs = list(csv.DictReader((REF / "us_locations.csv").open()))
    all_codes = {r["code"] for r in locs}
    rules = {int(r["year"]): r for r in csv.DictReader((REF / "ic3_year_rules.csv").open())}
    tot, crime, age = T["ic3_state_totals"], T["ic3_state_crime"], T["ic3_state_age"]

    # coverage: every year, every location, in every table
    for y in years:
        t_codes = {r["state"] for r in tot if r["year"] == y}
        c_codes = {r["state"] for r in crime if r["year"] == y}
        a_codes = {r["state"] for r in age if r["year"] == y}
        chk(out, f"I1.{y}", f"IC3 {y}: all {len(all_codes)} locations have a state page and a PDF row",
            t_codes == all_codes and c_codes == all_codes,
            f"totals {len(t_codes)}, crime pages {len(c_codes)}, missing {sorted(all_codes - (t_codes & c_codes))}")
        chk(out, f"I1a.{y}", f"IC3 {y}: age table present for every location", a_codes == all_codes,
            f"{len(a_codes)} locations", level="info")
    # units match the documented rule per year
    for y in years:
        units = {r["count_unit"] for r in tot if r["year"] == y}
        chk(out, f"I2.{y}", f"IC3 {y}: total count unit is '{rules[y]['count_unit']}' as documented",
            units == {rules[y]["count_unit"]}, f"found {sorted(units)}")
    # ranks are complete (1..n with no gaps) where reported
    for y in years:
        for col in ("count_rank", "loss_rank"):
            rk = sorted(r[col] for r in tot if r["year"] == y and r[col] is not None)
            chk(out, f"I3.{y}.{col}", f"IC3 {y}: {col} runs 1..{len(rk)} without gaps", rk == list(range(1, len(rk) + 1)))
    # missing values: listed explicitly (a location absent from a PDF table is missing, never zero)
    miss = [(r["year"], r["state"], c) for r in tot for c in ("reported_count", "reported_loss_usd") if r[c] is None]
    chk(out, "I4", "IC3: locations absent from a PDF state table are kept as missing (not zero)", True,
        "; ".join(f"{y} {s} {c}" for y, s, c in miss) or "none", level="info")
    nulls = sum(1 for r in crime for c in ("victim_count", "victim_loss_usd") if r[c] is None)
    chk(out, "I5", "IC3: every crime-type and descriptor row has a victim count and loss", nulls == 0, f"{nulls} empty cells")
    # descriptors are never mixed into crime types
    labels = defaultdict(set)
    for r in crime:
        labels[(r["year"], r["label_kind"])].add(r["label"])
    both = sorted((y, l) for y in years for l in labels[(y, "crime_type")] & labels[(y, "descriptor")])
    chk(out, "I6", "IC3: within a year, no label is both a crime type and a descriptor", not both, str(both))
    moved = sorted({l for y in years for l in labels[(y, "descriptor")]} & {l for y in years for l in labels[(y, "crime_type")]})
    chk(out, "I6a", "IC3: labels that changed role between years (crime type in some years, descriptor in others)",
        True, str(moved), level="info")
    # sums of crime types vs reported totals, per year (a finding, measured per the year's rule)
    tmap = {(r["year"], r["state"]): r for r in tot}
    for y in years:
        s = defaultdict(int)
        sl = defaultdict(float)
        for r in crime:
            if r["year"] == y and r["label_kind"] == "crime_type":
                s[r["state"]] += r["victim_count"] or 0
                sl[r["state"]] += r["victim_loss_usd"] or 0
        rc = sum(r["reported_count"] or 0 for r in tot if r["year"] == y)
        rl = sum(r["reported_loss_usd"] or 0 for r in tot if r["year"] == y)
        cs, ls = sum(s.values()), sum(sl.values())
        ratio, lratio = cs / rc if rc else None, ls / rl if rl else None
        additive = rules[y]["crime_types_additive"] == "true"
        exact = sum(1 for k, v in s.items() if tmap.get((y, k), {}).get("reported_count") == v)
        gaps = [(abs(sl[k] - tmap[(y, k)]["reported_loss_usd"]), k, sl[k], tmap[(y, k)]["reported_loss_usd"]) for k in sl
                if tmap.get((y, k), {}).get("reported_loss_usd")]
        g = max(gaps) if gaps else (0, "-", 0, 0)
        detail = (f"crime-type sum / reported total: counts {ratio:.3f}, losses {lratio:.3f}; "
                  f"{exact}/{len(s)} locations match exactly; largest loss gap {g[1]}: crime types ${g[2]:,.0f} vs "
                  f"published ${g[3]:,.0f}; rule: {rules[y]['crime_type_rule']}")
        if additive:
            chk(out, f"I7.{y}", f"IC3 {y}: one crime type per complaint, so crime types add up to the reported total (±1%)",
                ratio is not None and abs(ratio - 1) <= 0.01, detail)
            chk(out, f"I7b.{y}", f"IC3 {y}: crime-type losses vs published loss per location (source inconsistencies recorded)",
                True, detail, level="info")
        else:
            chk(out, f"I7.{y}", f"IC3 {y}: crime types overlap or rule unstated; sums are not used as totals",
                True, detail, level="info")
    # inconsistent records: in years where crime types add up, a location whose crime-type losses differ from the
    # published loss by more than 5% must be listed in ic3_record_flags.csv (so it is excluded from comparisons)
    flagged = {(r["year"], r["state"]) for r in T["ic3_record_flags"]}
    for y in years:
        if rules[y]["crime_types_additive"] != "true":
            continue
        sl = defaultdict(float)
        for r in crime:
            if r["year"] == y and r["label_kind"] == "crime_type":
                sl[r["state"]] += r["victim_loss_usd"] or 0
        big = sorted(k for k, v in sl.items() if tmap.get((y, k), {}).get("reported_loss_usd")
                     and abs(v / tmap[(y, k)]["reported_loss_usd"] - 1) > 0.05)
        unflagged = [k for k in big if (y, k) not in flagged]
        chk(out, f"I10.{y}", f"IC3 {y}: every location whose crime-type losses differ >5% from the published loss is flagged",
            not unflagged, f"inconsistent: {big or 'none'}; unflagged: {unflagged or 'none'}")
        stale = sorted(k for (fy, k) in flagged if fy == y and k not in big)
        chk(out, f"I12.{y}", f"IC3 {y}: flags whose inconsistency no longer appears in the data (review; never lifted automatically)",
            True, ", ".join(stale) if stale else "none", level="info")
    nflag = sum(1 for r in crime if r.get("loss_comparable") is False)
    chk(out, "I11", "IC3: flagged values are kept (not deleted or edited) and marked not comparable", True,
        f"{nflag} rows with loss_comparable = false: " + "; ".join(f"{r['year']} {r['state']} {r['label']}"
                                                                for r in T["ic3_record_flags"]), level="info")
    # age is optional: band sums never exceed the reported total
    for y in years:
        a = defaultdict(int)
        for r in age:
            if r["year"] == y:
                a[r["state"]] += r["victim_count"] or 0
        over = [k for k, v in a.items() if tmap.get((y, k), {}).get("reported_count") and v > tmap[(y, k)]["reported_count"]]
        share = sum(a.values()) / max(1, sum(r["reported_count"] or 0 for r in tot if r["year"] == y))
        chk(out, f"I8.{y}", f"IC3 {y}: age-band counts (age optional) do not exceed reported totals", True,
            f"age-band sum is {share:.1%} of reported total; above total in {len(over)} locations {sorted(over)[:8]}",
            level="info")
    # category changes across years
    by_year = {y: {r["label"] for r in crime if r["year"] == y} for y in years}
    changes = []
    for a, b in zip(years, years[1:]):
        add, rem = sorted(by_year[b] - by_year[a]), sorted(by_year[a] - by_year[b])
        if add or rem:
            changes.append(f"{b}: +{add} -{rem}")
    chk(out, "I9", "IC3: label changes between years recorded", True, " | ".join(changes) or "none", level="info")
    return out


def ftc_checks(T):
    out = []
    rby = T["ftc_reports_by_year"]
    typed = [r for r in rby if None not in (r["fraud"], r["identity_theft"], r["other"])]
    under = [r for r in typed if r["fraud"] + r["identity_theft"] + r["other"] < r["reports"]]
    excess = [(r["fraud"] + r["identity_theft"] + r["other"]) / r["reports"] - 1 for r in typed if r["year"] >= 2015]
    chk(out, "F1", "FTC: report types overlap (fraud + identity theft + other >= total, never below); types never summed",
        not under, f"{len(typed)} rows; 2015+ excess over the stated total {min(excess):.2%} to {max(excess):.2%}; "
        "FTC: 'Certain categories are comprised of subcategories that fall in both' report types")
    # revisions between editions
    rev = defaultdict(set)
    for r in rby:
        rev[r["year"]].add(r["reports"])
    revised = {y: sorted(v) for y, v in rev.items() if len(v) > 1}
    chk(out, "F2", "FTC: totals for the same year in different editions (revisions recorded)", True,
        f"{len(revised)} years revised: " + "; ".join(f"{y}: {v}" for y, v in sorted(revised.items())[-5:]), level="info")
    # category percentages consistent with counts
    tot = {(r["edition"], r["year"]): r["reports"] for r in rby}
    off = [r for r in T["ftc_categories"] if tot.get((r["edition"], r["year"])) and r["pct_of_all_reports"] is not None
           and abs(100 * r["reports"] / tot[(r["edition"], r["year"])] - r["pct_of_all_reports"]) > 0.6]
    chk(out, "F3", "FTC: category percentages match counts / total reports (±0.6 points, rounding)", not off,
        f"{len(off)} rows off")
    # not a partition: record the sums
    sums = []
    for (ed, y), t in sorted(tot.items()):
        if ed != y:
            continue
        ranked = sum(r["reports"] for r in T["ftc_categories"] if r["edition"] == ed and r["year"] == y)
        cats = defaultdict(int)
        for r in T["ftc_subcategories"]:
            if r["edition"] == ed and r["year"] == y:
                cats[r["category"]] += r["reports"]
        sums.append(f"{y}: ranked categories {ranked / t:.1%}, all subcategories {sum(cats.values()) / t:.1%}")
    chk(out, "F4", "FTC: categories are not mutually exclusive (sums recorded; shares never summed)", True,
        "; ".join(sums), level="info")
    # state coverage
    for ed in sorted({r["edition"] for r in T["ftc_state_fraud"]}):
        st = [r for r in T["ftc_state_fraud"] if r["edition"] == ed]
        unmapped = [r["state_name"] for r in st if r["state"] is None]
        chk(out, f"F5.{ed}", f"FTC {ed}: every state row maps to a known location", not unmapped and len(st) >= 51,
            f"{len(st)} rows, unmapped {unmapped}")
    # stated denominators bound the breakdowns
    den = {(r["edition"], r["table_name"], r["measure"]): r["value"] for r in T["ftc_denominators"]}
    for ed in sorted({r["edition"] for r in T["ftc_age"]}):
        a = sum(r["reports"] for r in T["ftc_age"] if r["edition"] == ed)
        d = den.get((ed, "age", "reports with age"))
        chk(out, f"F6.{ed}", f"FTC {ed}: age bands add up to the stated number of reports with an age",
            d is not None and a == d, f"bands {a:,.0f} vs stated {d}")
    rep = {(r["edition"], r["year"]): r["fraud"] for r in rby}
    cover = []
    for ed in sorted({r["edition"] for r in T["ftc_payment_methods"]}):
        p = sum(r["reports"] for r in T["ftc_payment_methods"] if r["edition"] == ed)
        a = sum(r["reports"] for r in T["ftc_age"] if r["edition"] == ed)
        f = rep.get((ed, ed))
        cover.append(f"{ed}: payment method known for {p / f:.0%} of fraud reports, age for {a / f:.0%}")
    chk(out, "F7", "FTC: share of fraud reports that include each breakdown (recorded)", True, "; ".join(cover), level="info")
    eds = sorted({r["edition"] for r in rby})
    chk(out, "F8", "FTC: data are a dated historical set (manual editions; automated access refused)", bool(eds),
        f"Data Book editions {eds[0]}-{eds[-1]}, newest data year {max(r['year'] for r in rby)}; "
        "ftc.gov refuses automated access (403 from the development machine and from GitHub Actions, 13 Dec 2026)",
        level="info")
    return out


def alerts_checks(rows):
    out = []
    keys = Counter((r["source"], r["url"]) for r in rows)
    dup = [k for k, n in keys.items() if n > 1]
    chk(out, "A1", "Alerts: no duplicate (source, url)", not dup, f"{len(rows)} items, {len(dup)} duplicates")
    chk(out, "A2", "Alerts: every item has a title, an official URL and a date",
        all(r["title"] and r["url"].startswith("https://") and r["published"] for r in rows),
        f"{sum(1 for r in rows if not r['published'])} without date")
    return out


def ref_checks(T):
    out = []
    x = T["scam_family_xwalk"]
    labels = {r["key"] for r in T["labels_i18n"]}
    keys = Counter((r["source"], r["source_level"], r["source_label"]) for r in x)
    chk(out, "R1", "Crosswalk: each source label is mapped exactly once", all(n == 1 for n in keys.values()),
        str([k for k, n in keys.items() if n > 1][:5]))
    need = {("fbi_ic3", r["label_kind"], r["label"]) for r in T["ic3_state_crime"]}
    need |= {("ftc_sentinel", "category", r["category"]) for r in T["ftc_subcategories"]}
    need |= {("ftc_sentinel", "subcategory", r["subcategory"]) for r in T["ftc_subcategories"]}
    missing = sorted(need - set(keys))
    chk(out, "R2", "Crosswalk: every IC3 crime type/descriptor and FTC category/subcategory in the data is mapped",
        not missing, f"{len(need)} labels; unmapped {missing[:8]}")
    fams = {r["scam_family"] for r in x if r["scam_family"]}
    chk(out, "R3", "Crosswalk: every family has English and Spanish labels",
        all(f"family.{f}" in labels for f in fams), str(sorted(f for f in fams if f"family.{f}" not in labels)))
    dist = {f: {r["source_label"] for r in x if r["scam_family"] == f} for f in ("phishing", "extortion", "ransomware")}
    chk(out, "R4", "Crosswalk: phishing, extortion and ransomware are separate families, each with its own IC3 label",
        all(dist.values()) and not (dist["phishing"] & dist["extortion"]) and not (dist["extortion"] & dist["ransomware"]),
        str({k: sorted(v) for k, v in dist.items()}))
    desc = [r for r in x if r["source_level"] == "descriptor"]
    chk(out, "R5", "Crosswalk: IC3 descriptors are facets, never scam families",
        all(r["scam_family"] in (None, "") and r["facet"] for r in desc), f"{len(desc)} descriptors")
    cf = [r for r in x if r["source"] == "cfpb"]
    chk(out, "R6", "Crosswalk: CFPB categories map only to broad families (no specific scam type inferred)",
        all(r["match_quality"] in ("broad", "not_comparable") for r in cf), f"{len(cf)} CFPB rows")
    q = Counter(r["match_quality"] for r in x)
    chk(out, "R7", "Crosswalk: match quality recorded for every row", all(r["match_quality"] for r in x), dict(q).__str__(),)
    es = [r["key"] for r in T["labels_i18n"] if not r["es"] or not r["en"]]
    chk(out, "R8", "Labels: every key has English and Spanish text", not es and len(labels) == len(T["labels_i18n"]), str(es))
    return out

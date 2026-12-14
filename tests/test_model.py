"""Model tests (Phase 3, dashboard cases updated in Phase 4): every analytical query in the Malloy model and dashboards vs. independent SQL.

Each test runs a Malloy query through the local malloyyo engine (tests/run_malloy.mjs) and compares
the result with a ground-truth answer computed directly from the Parquet files with DuckDB SQL.
Ground truth deliberately avoids Malloy-specific logic (e.g. explicit date ranges instead of
months_before_cutoff) so a modelling error cannot be reproduced on both sides.

Usage: .venv/bin/python tests/test_model.py   → writes validation/model_test_report.md; exit 1 on failure.
"""
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
D = "docs"
con = duckdb.connect()
con.execute(f"SET file_search_path = '{ROOT}'")
snap = con.execute(f"SELECT last_complete_month FROM '{D}/snapshot.parquet'").fetchone()[0]
LC = str(snap)                                   # e.g. 2026-10-01
cases = []                                        # (id, description, malloy request, expected, comparator)


def sql(q, *params):
    return con.execute(q, list(params)).fetchall()


def case(cid, desc, malloy, expected, model_ref="index.malloy", givens=None, compare="rows", path=None):
    cases.append(dict(id=cid, desc=desc, req=dict(id=cid, model_ref=model_ref, malloy=malloy,
                                                  **({"givens": givens} if givens else {})),
                      expected=expected, compare=compare, path=path))


NAT = f"'{D}/cfpb_national_month.parquet'"
ST = f"'{D}/cfpb_state_month.parquet'"
POP = f"'{D}/state_population.parquet'"
IND = f"'{D}/issuer_indicators.parquet'"
IM = f"'{D}/issuer_month.parquet'"
EW = f"'{D}/event_windows.parquet'"
last12 = f"month > DATE '{LC}' - INTERVAL 12 MONTH AND month <= DATE '{LC}'"
prior12 = f"month > DATE '{LC}' - INTERVAL 24 MONTH AND month <= DATE '{LC}' - INTERVAL 12 MONTH"

# ---------------- fraud_trends ----------------
case("FT1", "fraud_trends measures over all rows",
     "run: fraud_trends -> { aggregate: complaint_count, direct_fraud_complaints, security_related_complaints, eligible_complaints, direct_fraud_share }",
     sql(f"""SELECT sum(complaints), sum(complaints) FILTER (WHERE fraud_class='direct_fraud'),
                    sum(complaints) FILTER (WHERE fraud_class='security_related'), sum(complaints) FILTER (WHERE is_eligible),
                    sum(complaints) FILTER (WHERE fraud_class='direct_fraud') / sum(complaints) FILTER (WHERE is_eligible) FROM {NAT}"""))
case("FT2", "view monthly_direct_fraud (every month)",
     "run: fraud_trends -> monthly_direct_fraud",
     sql(f"""SELECT month, coalesce(sum(complaints) FILTER (WHERE fraud_class='direct_fraud'), 0) FROM {NAT}
             WHERE is_complete_month AND NOT pre_2017_taxonomy GROUP BY 1 ORDER BY 1"""))
case("FT3", "view direct_fraud_by_type_year (every row)",
     "run: fraud_trends -> direct_fraud_by_type_year",
     sql(f"""SELECT year(month), fraud_type, sum(complaints) FROM {NAT}
             WHERE fraud_class='direct_fraud' AND is_complete_month AND NOT pre_2017_taxonomy GROUP BY 1,2"""),
     compare="multiset_type_year")
case("FT4", "last-12 / prior-12 / YoY by channel (explicit date ranges in SQL)",
     "run: fraud_trends -> channel_growth",
     sql(f"""SELECT channel, coalesce(sum(complaints) FILTER (WHERE {last12}), 0), coalesce(sum(complaints) FILTER (WHERE {prior12}), 0)
             FROM {NAT} WHERE fraud_class='direct_fraud' GROUP BY 1"""), compare="channel")
case("FT5", "credit-bureau exclusion: direct fraud 2025, complete months, excl. bureaus",
     "run: fraud_trends -> { where: received_year = 2025 and is_complete_month and not respondent_is_credit_bureau aggregate: direct_fraud_complaints }",
     sql(f"SELECT sum(complaints) FROM {NAT} WHERE year(month)=2025 AND is_complete_month AND NOT respondent_is_credit_bureau AND fraud_class='direct_fraud'"))

# ---------------- state_rates ----------------
case("SR1", "annualized rate per 100k by state, 2025 (full year: person-years = population)",
     "run: state_rates -> { where: received_year = 2025 and has_population group_by: state_name aggregate: direct_fraud_per_100k }",
     sql(f"""SELECT p.state_name, s.n / p.population * 100000 FROM
             (SELECT state, sum(complaints) FILTER (WHERE fraud_class='direct_fraud') n FROM {ST} WHERE year(month)=2025 GROUP BY 1) s
             JOIN {POP} p ON p.state=s.state AND p.year=2025"""), compare="keyed")
case("SR2", "multi-year rate GA 2024-2025 uses summed person-years",
     "run: state_rates -> { where: received_year >= 2024 and received_year <= 2025 and state = 'GA' aggregate: direct_fraud_per_100k, person_years }",
     sql(f"""SELECT (SELECT sum(complaints) FROM {ST} WHERE state='GA' AND year(month) IN (2024,2025) AND fraud_class='direct_fraud')
                    / (SELECT sum(population) FROM {POP} WHERE state='GA' AND year IN (2024,2025)) * 100000,
                    (SELECT sum(population) FROM {POP} WHERE state='GA' AND year IN (2024,2025))"""))
case("SR3", "partial year: Jan-Oct 2026 person-years = 10/12 of carried-forward 2025 population",
     f"run: state_rates -> {{ where: received_year = 2026 and received_month <= @{LC[:7]} and has_population aggregate: person_years }}",
     sql(f"SELECT sum(population) * 10 / 12.0 FROM {POP} WHERE year=2026"))
case("SR4", "no fan-out: complaint total through the population join equals the raw total",
     "run: state_rates -> { aggregate: complaint_count }", sql(f"SELECT sum(complaints) FROM {ST}"))
case("SR5", "national rate 2025 excludes territories/unknown from numerator and denominator",
     "run: state_rates -> { where: received_year = 2025 aggregate: direct_fraud_per_100k }",
     sql(f"""SELECT (SELECT sum(complaints) FROM {ST} s WHERE year(month)=2025 AND fraud_class='direct_fraud'
                     AND state IN (SELECT state FROM {POP})) / (SELECT sum(population) FROM {POP} WHERE year=2025) * 100000"""))

# ---------------- issuer_monitor ----------------
case("IM1", "latest_scorecard: one row per issuer, values = parquet at last complete month",
     "run: issuer_monitor -> latest_scorecard",
     sql(f"""SELECT i.issuer_id, direct_n, volume_z, share_z FROM {IND} i WHERE month = DATE '{LC}'"""), compare="scorecard")
case("IM2", "flag_summary counts per issuer",
     "run: issuer_monitor -> { group_by: issuer_id aggregate: issuer_months, direct_fraud_complaints, volume_flag_months, share_flag_months, peer_flag_months, max_volume_z }",
     sql(f"""SELECT issuer_id, count(*), sum(direct_n), count(*) FILTER (WHERE flag_volume), count(*) FILTER (WHERE flag_share),
                    count(*) FILTER (WHERE flag_peer), max(volume_z) FROM {IND} GROUP BY 1"""), compare="keyed")
case("IM3", "flagged_months returns every flagged issuer-month",
     "run: issuer_monitor -> { where: any_flag aggregate: issuer_months }",
     sql(f"SELECT count(*) FROM {IND} WHERE flag_volume OR flag_share OR flag_peer"))
# The `counts` join is internal (Phase 9): queries use the documented by-type measures built on it.
case("IM4", "join to issuer_month: scam / unauthorized complaints for XYZ in 2025",
     "run: issuer_monitor -> { where: issuer_id = 'XYZ' and received_month >= @2025-01 and received_month < @2026-01 aggregate: s is scam_complaints, u is unauthorized_complaints, d is direct_fraud_complaints }",
     sql(f"""SELECT sum(scam_n), sum(unauthorized_n), sum(direct_n) FROM {IM} WHERE issuer_id='XYZ' AND year(month)=2025"""))
case("IM5", "peer_rel_growth_pct = exp(log) - 1 (BAC, Jan 2025)",
     "run: issuer_monitor -> { where: issuer_id = 'BAC' and received_month = @2025-01 group_by: peer_rel_growth_pct }",
     sql(f"SELECT exp(peer_rel_growth_log) - 1 FROM {IND} WHERE issuer_id='BAC' AND month=DATE '2025-01-01'"))
case("IM6", "issuer join: every indicator row matches one issuer (labels non-null)",
     "run: issuer_monitor -> { aggregate: issuer_months, labelled is count() { where: issuer.issuer_label is not null } }",
     sql(f"SELECT count(*), count(*) FROM {IND}"))

# ---------------- event_windows / taxonomy ----------------
case("EW1", "timing_summary per event, issuer and phase",
     "run: event_windows -> { group_by: event_id, issuer_id, window_phase aggregate: months_observed, direct_fraud_complaints, volume_flag_months }",
     sql(f"""SELECT event_id, issuer_id,
                    CASE WHEN months_from_event < 0 THEN 'Before (months -6 to -1)' WHEN months_from_event = 0 THEN 'Event month (0)' ELSE 'After (months +1 to +6)' END,
                    count(direct_n), coalesce(sum(direct_n), 0), count(*) FILTER (WHERE flag_volume) FROM {EW} GROUP BY 1,2,3"""), compare="keyed3")
case("TX1", "taxonomy class totals",
     "run: fraud_taxonomy -> class_totals",
     sql(f"SELECT fraud_class, fraud_type, count(*), sum(complaints) FROM '{D}/fraud_taxonomy.parquet' GROUP BY 1,2"), compare="keyed2")

# ---------------- dashboards with givens (Phase 4 pages) ----------------
base_where = "is_complete_month AND NOT pre_2017_taxonomy"
FI = "dashboards/trends.malloy"  # the long-run explorer, merged into National trends (Phase 9)
GEO = "dashboards/states.malloy"
CRM = "dashboards/corporate.malloy"
ADR = "dashboards/case-studies.malloy"
POPM = f"'{D}/state_month_population.parquet'"
nobureau = "NOT respondent_is_credit_bureau"
case("DB1", "Fraud Intelligence, default filters (2018-2026, bureaus excluded): period total",
     "run: fraud_intelligence", sql(f"""SELECT sum(complaints) FROM {NAT} WHERE {base_where} AND year(month) BETWEEN 2018 AND 2026
                                        AND {nobureau} AND fraud_class='direct_fraud'"""),
     model_ref=FI, compare="kpi", path="direct_fraud_complaints")
case("DB2", "Fraud Intelligence, 2025 only, bureaus INCLUDED",
     "run: fraud_intelligence", sql(f"SELECT sum(complaints) FROM {NAT} WHERE {base_where} AND year(month)=2025 AND fraud_class='direct_fraud'"),
     model_ref=FI, givens={"YEAR_RANGE": "[2025 to 2025]", "INCLUDE_BUREAUS": True}, compare="kpi", path="direct_fraud_complaints")
case("DB3", "Fraud Intelligence, product group filter with '&' in the value",
     "run: fraud_intelligence", sql(f"""SELECT sum(complaints) FROM {NAT} WHERE {base_where} AND year(month) BETWEEN 2018 AND 2026
                                        AND {nobureau} AND fraud_class='direct_fraud' AND product_group='Money transfer & digital payments'"""),
     model_ref=FI, givens={"PRODUCT_GROUP": "Money transfer & digital payments"}, compare="kpi", path="direct_fraud_complaints")
case("DB4", "Phase 3 fix: latest-12-month KPI is unchanged by a 2019-2020 year filter",
     "run: fi_latest", sql(f"SELECT sum(complaints) FROM {NAT} WHERE {last12} AND {nobureau} AND fraud_class='direct_fraud'"),
     model_ref=FI, givens={"YEAR_RANGE": "[2019 to 2020]"}, compare="kpi", path="direct_fraud_last_12m")
case("DB5", "Latest-12-month KPI: previous 12 months, with a channel filter",
     "run: fi_latest", sql(f"SELECT sum(complaints) FROM {NAT} WHERE {prior12} AND {nobureau} AND fraud_class='direct_fraud' AND channel='Credit card'"),
     model_ref=FI, givens={"YEAR_RANGE": "[2019 to 2020]", "CHANNEL": "Credit card"}, compare="kpi", path="direct_fraud_prior_12m")

def geo_rate(year_lo, year_hi, product=None):
    pf = f"AND product_group = '{product}'" if product else ""
    return sql(f"""SELECT (SELECT sum(s.complaints) FROM {ST} s WHERE s.fraud_class='direct_fraud' AND NOT s.respondent_is_credit_bureau {pf}
                             AND s.month <= DATE '{LC}' AND year(s.month) BETWEEN {year_lo} AND {year_hi}
                             AND (s.state, s.month) IN (SELECT state, month FROM {POPM}))
                         / (SELECT sum(person_years) FROM {POPM} WHERE month <= DATE '{LC}' AND year(month) BETWEEN {year_lo} AND {year_hi})
                         * 100000""")
L12 = f"month > DATE '{LC}' - INTERVAL 12 MONTH AND month <= DATE '{LC}'"
GEOW = f"fraud_class='direct_fraud' AND NOT respondent_is_credit_bureau"
case("DB6", "Fraud by state, latest 12 months: national rate per 100,000 a year (population denominator)",
     "run: geo_12m -> { aggregate: rate is n.sum() / person_years_total.sum() * 100000 }",
     sql(f"""SELECT (SELECT sum(complaints) FROM {ST} WHERE {GEOW} AND {L12} AND (state, month) IN (SELECT state, month FROM {POPM}))
                  / (SELECT sum(person_years) FROM {POPM} WHERE {L12}) * 100000"""), model_ref=GEO, compare="kpi", path="rate")
case("DB7", "Fraud by state, latest 12 months: every state's complaints and person-years",
     "run: geo_12m -> { select: state, n, person_years_total }",
     sql(f"""SELECT p.state, coalesce(n.n, 0), p.py FROM (SELECT state, sum(person_years) py FROM {POPM} WHERE {L12} GROUP BY 1) p
             LEFT JOIN (SELECT state, sum(complaints) n FROM {ST} WHERE {GEOW} AND {L12} GROUP BY 1) n USING (state)"""),
     model_ref=GEO, compare="keyed")
case("DB8", "Fraud by state: Alabama by calendar year (complaints, person-years, months)",
     "run: geo_years -> { where: state = 'AL'; select: received_year, n, person_years_total, month_count; order_by: received_year }",
     sql(f"""SELECT year(p.month), sum(coalesce(n.n, 0)), sum(p.person_years), count(*) FROM {POPM} p
             LEFT JOIN (SELECT month, sum(complaints) n FROM {ST} WHERE {GEOW} AND state='AL' GROUP BY 1) n USING (month)
             WHERE p.state='AL' AND p.month <= DATE '{LC}' AND year(p.month) >= 2018 GROUP BY 1 ORDER BY 1"""), model_ref=GEO)
case("P1", "Fraud by state: what Florida's complaints allege (type of fraud, latest 12 months)",
     "run: geo_types -> { where: state = 'FL'; select: fraud_type, n }",
     sql(f"SELECT fraud_type, sum(complaints) FROM {ST} WHERE {GEOW} AND state='FL' AND {L12} GROUP BY 1"), model_ref=GEO, compare="keyed")
case("P2", "Fraud by state: products in Texas (latest 12 months)",
     "run: geo_products -> { where: state = 'TX'; select: product_group, n }",
     sql(f"SELECT product_group, sum(complaints) FROM {ST} WHERE {GEOW} AND state='TX' AND {L12} GROUP BY 1"), model_ref=GEO, compare="keyed")
case("P3", "Home: national rate, latest 12 months",
     "run: geo_12m -> { aggregate: rate is n.sum() / person_years_total.sum() * 100000 }", sql(f"""SELECT (SELECT sum(complaints) FROM {ST} WHERE {GEOW} AND {L12} AND (state, month) IN (SELECT state, month FROM {POPM}))
                  / (SELECT sum(person_years) FROM {POPM} WHERE {L12}) * 100000"""), model_ref=GEO, compare="kpi", path="rate")
CMP = "dashboards/compare.malloy"
P12 = f"month > DATE '{LC}' - INTERVAL 24 MONTH AND month <= DATE '{LC}' - INTERVAL 12 MONTH"
case("P4", "Compare: latest-12 and prior-12 counts per institution, by type",
     "run: cmp_types -> { select: issuer_id, direct_12, direct_p12, eligible_12, unauthorized_12, scam_p12, identity_theft_12 }",
     sql(f"""SELECT issuer_id, sum(direct_n) FILTER (WHERE {L12}), sum(direct_n) FILTER (WHERE {P12}), sum(eligible_n) FILTER (WHERE {L12}),
                    sum(unauthorized_n) FILTER (WHERE {L12}), sum(scam_n) FILTER (WHERE {P12}), sum(identity_theft_n) FILTER (WHERE {L12})
             FROM {IM} GROUP BY 1"""), model_ref=CMP, compare="keyed")
case("P5", "Compare: products add up to each institution's complaints alleging fraud (latest and prior 12 months)",
     "run: cmp_products -> { group_by: issuer_id; aggregate: l is direct_fraud_last_12m.sum(), p is direct_fraud_prior_12m.sum() }",
     sql(f"SELECT issuer_id, sum(direct_n) FILTER (WHERE {L12}), sum(direct_n) FILTER (WHERE {P12}) FROM {IM} GROUP BY 1"), model_ref=CMP, compare="keyed")
case("P6", "Compare: monthly series per institution (month count and totals)",
     "run: cmp_monthly -> { group_by: issuer_id; aggregate: n_months is count(), d is direct_n.sum(), e is eligible_n.sum() }",
     sql(f"SELECT issuer_id, count(*), sum(direct_n), sum(eligible_n) FROM {IM} GROUP BY 1"), model_ref=CMP, compare="keyed")
case("P7", "Compare: institution display names come from the crosswalk",
     "run: compare -> { select: issuer_id, display_name }",
     sql(f"SELECT issuer_id, any_value(display_name) FILTER (WHERE valid_to IS NULL) FROM read_csv('reference/company_xwalk.csv', all_varchar=true) GROUP BY 1"),
     model_ref=CMP, compare="keyed")
TRQ = "dashboards/trends.malloy"
L36 = f"month > DATE '{LC}' - INTERVAL 36 MONTH AND month <= DATE '{LC}'"
case("P8", "Trends: complaints alleging fraud by type, latest 36 months",
     "run: tr_types -> { group_by: key; aggregate: t is n.sum(), n_months is count() }",
     sql(f"SELECT fraud_type, sum(complaints), count(DISTINCT month) FROM {NAT} WHERE {GEOW} AND {L36} GROUP BY 1"), model_ref=TRQ, compare="keyed")
case("P9", "Trends: by payment method or product, latest 36 months",
     "run: tr_channels -> { group_by: key; aggregate: t is n.sum() }",
     sql(f"SELECT channel, sum(complaints) FROM {NAT} WHERE {GEOW} AND {L36} GROUP BY 1 HAVING sum(complaints) > 0"), model_ref=TRQ, compare="keyed")
case("P10", "Trends: by state (with population), latest 36 months",
     "run: tr_states -> { group_by: key; aggregate: t is n.sum() }",
     sql(f"""SELECT state, sum(complaints) FROM {ST} WHERE {GEOW} AND {L36} AND state IN (SELECT DISTINCT state FROM {POPM})
             GROUP BY 1"""), model_ref=TRQ, compare="keyed")
case("P11", "Trends: by institution, latest 36 months, with recording regime",
     "run: tr_issuers -> { group_by: key, regime; aggregate: t is n.sum() }",
     sql(f"SELECT issuer_id, baseline_regime, sum(direct_n) FROM {IM} WHERE {L36} GROUP BY 1, 2"), model_ref=TRQ, compare="keyed2")
case("DB9", "Corporate monitor scorecard: latest month, all 14 companies",
     "run: corporate_risk_monitor -> { select: issuer_id, direct_n, volume_z, share_z }",
     sql(f"SELECT issuer_id, direct_n, volume_z, share_z FROM {IND} WHERE month = DATE '{LC}'"), model_ref=CRM, compare="keyed")
case("DB10", "Corporate monitor, ISSUER = XYZ: every month with the z = +/-2 band",
     "run: cm_series -> { select: received_month, direct_n, baseline_upper_direct_n, baseline_lower_direct_n; order_by: received_month }",
     sql(f"SELECT month, direct_n, baseline_upper_direct_n, baseline_lower_direct_n FROM {IND} WHERE issuer_id='XYZ' ORDER BY month"),
     model_ref=CRM, givens={"ISSUER": "XYZ"})
case("DB11", "Corporate monitor, PYPL: band agrees with flags (flagged months above the upper line, none below)",
     "run: cm_series -> { aggregate: flagged is count() { where: flag_volume }, flagged_below is count() { where: flag_volume and direct_n < baseline_upper_direct_n } }",
     sql(f"SELECT count(*) FILTER (WHERE flag_volume), count(*) FILTER (WHERE flag_volume AND direct_n < baseline_upper_direct_n) FROM {IND} WHERE issuer_id='PYPL'"),
     model_ref=CRM, givens={"ISSUER": "PYPL"})
case("DB12", "Research: action-company pairs (12 actions, 15 pairs)",
     "run: alternative_data_research -> { aggregate: n is count() }",
     sql(f"SELECT count(*) FROM '{D}/regulatory_event_issuers.parquet'"), model_ref=ADR, compare="kpi", path="n")
case("DB13", "Research summary: flagged company-months by relevance and window phase",
     "run: rs_summary -> { select: fraud_relevance, window_phase, volume_flag_months }",
     sql(f"""SELECT fraud_relevance, CASE WHEN months_from_event < 0 THEN 'Before (months -6 to -1)' WHEN months_from_event = 0 THEN 'Event month (0)'
                    ELSE 'After (months +1 to +6)' END, count(*) FILTER (WHERE flag_volume) FROM {EW} GROUP BY 1, 2"""),
     model_ref=ADR, compare="keyed2")

# ---------------- run & compare ----------------
def close(a, b):
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, (int, float)) or isinstance(b, (int, float)):
        a, b = float(a), float(b)
        return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)
    return str(a)[:10] == str(b)[:10] if hasattr(b, "isoformat") or hasattr(a, "isoformat") else a == b


def vals(row):
    return list(row.values())


def compare(c, res):
    rows, exp = res["rows"], c["expected"]
    k = c["compare"]
    if k == "rows":
        if len(rows) != len(exp):
            return False, f"{len(rows)} rows vs {len(exp)} expected"
        bad = [(r, e) for r, e in zip(rows, exp) if not all(close(a, b) for a, b in zip(vals(r), e))]
        return not bad, f"{len(rows)} rows" + (f"; first mismatch {bad[0]}" if bad else "")
    if k == "kpi":
        got = rows[0][c["path"]]
        return close(got, exp[0][0]), f"{got} vs {exp[0][0]}"
    if k == "series":
        ok = len(rows) == len(exp) and all(close(r["received_month"], e[0]) and close(r["direct_n"], e[1]) for r, e in zip(rows, exp))
        return ok, f"{len(rows)} months vs {len(exp)}"
    if k in ("keyed", "keyed2", "keyed3", "multiset_type_year", "channel", "scorecard"):
        nkey = {"keyed": 1, "keyed2": 2, "keyed3": 3, "multiset_type_year": 2, "channel": 1, "scorecard": 1}[k]
        if k == "multiset_type_year":
            labels = {r["fraud_type_label"] for r in rows}
            got = {(r["received_year"], r["fraud_type_label"]): r["direct_fraud_complaints"] for r in rows}
            exp_l = {}
            lab = {"scam": "Scam", "unauthorized_transaction": "Unauthorized transaction", "new_account_fraud": "Account or loan opened without consent",
                   "identity_theft": "Debt from identity theft", "impersonation": "Impersonation"}
            for y, t, n in exp:
                exp_l[(y, lab[t])] = n
            bad = {kk: (got.get(kk), v) for kk, v in exp_l.items() if not close(got.get(kk), v)}
            return not bad and len(got) == len(exp_l), f"{len(got)} cells" + (f"; mismatches {list(bad.items())[:3]}" if bad else "")
        if k == "channel":
            got = {r["channel"]: (r["direct_fraud_last_12m"], r["direct_fraud_prior_12m"], r["direct_fraud_yoy_change"]) for r in rows}
            bad = []
            for ch, l, p in exp:
                g = got.get(ch)
                yoy = (l / p - 1) if p else None
                if g is None or not (close(g[0], l) and close(g[1], p) and close(g[2], yoy)):
                    bad.append((ch, g, (l, p, yoy)))
            return not bad and len(got) == len(exp), f"{len(got)} channels" + (f"; mismatches {bad[:2]}" if bad else "")
        if k == "scorecard":
            names = {r[0]: r for r in sql(f"SELECT issuer_id, issuer_name || ' (' || coalesce(ticker, 'private') || ')' FROM '{D}/issuers.parquet'")}
            got = {r["issuer_label"]: r for r in rows}
            bad = []
            for iid, dn, vz, sz in exp:
                g = got.get(names[iid][1])
                if g is None or not (close(g["direct_n"], dn) and close(g["volume_z"], vz) and close(g["share_z"], sz)):
                    bad.append(iid)
            return not bad and len(rows) == len(exp), f"{len(rows)} issuers" + (f"; mismatches {bad}" if bad else "")
        got = {tuple(vals(r)[:nkey]): vals(r)[nkey:] for r in rows}
        expd = {tuple(e[:nkey]): list(e[nkey:]) for e in exp}
        bad = [kk for kk in expd if kk not in got or not all(close(a, b) for a, b in zip(got[kk], expd[kk]))]
        return not bad and len(got) == len(expd), f"{len(got)} keys vs {len(expd)}" + (f"; mismatches {bad[:3]}" if bad else "")
    return False, f"unknown comparator {k}"


def main():
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
        json.dump([c["req"] for c in cases], fh)
        req_path = fh.name
    out = subprocess.run(["node", "tests/run_malloy.mjs", req_path], cwd=ROOT, capture_output=True, text=True, timeout=600)
    if out.returncode != 0:
        print(out.stderr[-3000:])
        sys.exit(2)
    results = json.loads(out.stdout)
    lines, n_fail = [], 0
    for c in cases:
        r = results[c["id"]]
        if not r["ok"]:
            ok, detail = False, "query error: " + "; ".join(p.get("message", "")[:200] for p in r["problems"])
        else:
            ok, detail = compare(c, r)
        n_fail += not ok
        print(f"[{'PASS' if ok else 'FAIL'}] {c['id']} {c['desc']}: {detail}")
        lines.append(f"| {'✅' if ok else '❌'} | {c['id']} | {c['desc']} | `{c['req']['model_ref']}` | {str(detail).replace('|', '/')} |")
    report = ["# Model test report", "",
              f"Malloy queries (run through the local malloyyo engine) compared with independent DuckDB SQL on the same Parquet files. Last complete month: {LC}.", "",
              f"**{len(cases)} tests: {len(cases) - n_fail} pass, {n_fail} fail.**", "",
              "| | ID | Test | Model / dashboard | Detail |", "|---|---|---|---|---|"] + lines
    (ROOT / "validation" / "model_test_report.md").write_text("\n".join(report) + "\n")
    print(f"\n{len(cases)} tests, {n_fail} failed")
    sys.exit(1 if n_fail else 0)


if __name__ == "__main__":
    main()

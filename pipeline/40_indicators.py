"""Step 40 — Issuer-month panel and three transparent fraud-complaint indicators.

Inputs : docs/cfpb_company_month.parquet, docs/cfpb_snapshot.json,
         reference/company_xwalk.csv, reference/corporate_events.csv
Outputs: docs/issuer_month.parquet        issuer x month counts (zero-filled), 2018-01 .. last complete month
         docs/issuer_indicators.parquet  the three indicators + reliability and flag columns
         docs/company_xwalk.parquet, docs/corporate_events.parquet, docs/regulatory_events.parquet
         docs/issuer_product_month.parquet  direct-fraud complaints by issuer, month and product group (sparse)

There is NO composite score. The three indicators are reported side by side:

  1. Abnormal volume   volume_z = (ln(1+F_t) - mean_b) / sd_b; the z = +/-2 band in complaints is
                       baseline_upper/lower_direct_n = exp(mean_b +/- 2 sd_b) - 1
                       F = direct-fraud complaints; mean_b, sd_b = mean and sample SD of ln(1+F)
                       over the 12 PRIOR months (t-12 .. t-1; the current month is never in its own baseline)
  2. Fraud share       share_t = F_t / E_t   (E = eligible complaints, i.e. excluding credit reporting)
                       share_z = (share_t - mean of prior-12 monthly shares) / their sample SD
                       share_diff_pp = share_t minus the pooled prior-12 share (sum F / sum E), in percentage points
  3. Peer-relative growth
                       growth_t = ln(1+F_t) - mean_b  (log change vs own baseline, ~ % change)
                       peer_rel_growth = growth_t - median(growth of the OTHER issuers in the same peer group)

Explicit handling
- Missing months: an issuer enters the panel at its first CFPB complaint (any product) on/after 2018-01;
  after that, a month without complaints is a true zero.
- Insufficient history: an indicator needs all 12 prior months in the panel (else reason='insufficient_history').
- Zero variance: if sd_b = 0 the z-score is undefined (reason='zero_variance').
- Low counts: if the baseline averages < MIN_BASELINE_MEAN direct-fraud complaints a month the values are
  still computed but reliability='low_volume' and no flag is raised.
- Mergers: issuers with a complaint_series_break (COF from 2026-04) use pro-forma history
  (Capital One + Discover Bank) for baselines from the break onward, and legacy (Capital One only) before it.
- Incomplete recent months are excluded entirely (panel ends at last_complete_month).
- Timing: complaints received in month t are treated as public by the end of month t+1
  (CFPB publishes after the company responds or 15 days, then backfills). signal_available_date is that
  date and first_return_month = t+2 is the earliest return a test may pair with month t.
"""
import json
import math
import statistics
import sys
from datetime import date
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).parent))
from common import ANALYSIS_START, DATA, REF  # noqa: E402

MIN_BASELINE_MEAN = 5.0         # direct-fraud complaints per month
BASELINE_MONTHS = 12
FLAG_Z = 2.0                    # display threshold for volume_z and share_z
FLAG_PEER_LOG = math.log(2)     # display threshold: growth at least double the peer median (+100%)


def add_months(d: date, k: int) -> date:
    y, m = divmod(d.month - 1 + k, 12)
    return date(d.year + y, m + 1, 1)


def month_end(d: date) -> date:
    return add_months(d, 1).fromordinal(add_months(d, 1).toordinal() - 1)


def main():
    meta = json.loads((DATA / "cfpb_snapshot.json").read_text())
    last_complete = date.fromisoformat(meta["last_complete_month"])
    start = date.fromisoformat(ANALYSIS_START)
    con = duckdb.connect()
    con.execute(f"CREATE TABLE xwalk AS SELECT * FROM read_csv('{REF / 'company_xwalk.csv'}', all_varchar=true)")
    con.execute(f"CREATE TABLE corp AS SELECT * FROM read_csv('{REF / 'corporate_events.csv'}', all_varchar=true)")
    con.execute(f"CREATE TABLE reg AS SELECT * FROM read_csv('{REF / 'regulatory_events.csv'}', all_varchar=true)")

    breaks = {r[0]: date.fromisoformat(r[1]) for r in con.execute(
        "SELECT issuer_id, event_date FROM corp WHERE event_type='complaint_series_break'").fetchall()}
    issuers = {r[0]: {"ticker": r[1], "name": r[2], "peer_group": r[3], "target": r[4] == "true"}
               for r in con.execute("""SELECT issuer_id, any_value(ticker), any_value(issuer_name) FILTER (WHERE valid_to IS NULL),
                                              any_value(peer_group), any_value(is_market_target) FROM xwalk GROUP BY 1""").fetchall()}

    # Legacy entities (valid_to set) count toward the issuer only in pro-forma history when the issuer has a
    # series break; otherwise (e.g. the old U.S. Bank branch entity) they are simply part of the issuer.
    rows = con.execute(f"""
      SELECT x.issuer_id, c.month,
             (x.valid_to IS NOT NULL AND x.issuer_id IN (SELECT issuer_id FROM corp WHERE event_type='complaint_series_break')) AS legacy_merged_entity,
             sum(complaints) AS total_n,
             sum(complaints) FILTER (WHERE is_eligible) AS eligible_n,
             sum(complaints) FILTER (WHERE fraud_class='direct_fraud') AS direct_n,
             sum(complaints) FILTER (WHERE fraud_class='direct_fraud' AND fraud_type='scam') AS scam_n,
             sum(complaints) FILTER (WHERE fraud_class='direct_fraud' AND fraud_type='unauthorized_transaction') AS unauthorized_n,
             sum(complaints) FILTER (WHERE fraud_class='direct_fraud' AND fraud_type='new_account_fraud') AS new_account_fraud_n,
             sum(complaints) FILTER (WHERE fraud_class='direct_fraud' AND fraud_type='identity_theft') AS identity_theft_n,
             sum(complaints) FILTER (WHERE fraud_class='direct_fraud' AND fraud_type='impersonation') AS impersonation_n,
             sum(complaints) FILTER (WHERE fraud_class='security_related') AS security_n,
             sum(complaints) FILTER (WHERE fraud_class='credit_report_identity') AS credit_report_identity_n
      FROM '{DATA / 'cfpb_company_month.parquet'}' c JOIN xwalk x ON x.cfpb_company = c.company
      WHERE c.month <= DATE '{last_complete}'
      GROUP BY ALL
    """).fetchall()
    fields = ["total_n", "eligible_n", "direct_n", "scam_n", "unauthorized_n", "new_account_fraud_n", "identity_theft_n",
              "impersonation_n", "security_n", "credit_report_identity_n"]
    legacy, proforma = {}, {}
    for iss, m, is_merged_legacy, *vals in rows:
        vals = [v or 0 for v in vals]
        for store, include in ((legacy, not is_merged_legacy), (proforma, True)):
            if include:
                cur = store.setdefault((iss, m), [0] * len(fields))
                store[(iss, m)] = [a + b for a, b in zip(cur, vals)]

    # panel months per issuer
    months = []
    m = start
    while m <= last_complete:
        months.append(m)
        m = add_months(m, 1)
    first_month = {}
    for (iss, m) in legacy:
        if legacy[(iss, m)][0] > 0:
            first_month[iss] = min(first_month.get(iss, m), m)

    def series(iss, regime):
        store = proforma if regime == "proforma" else legacy
        return {m: dict(zip(fields, store.get((iss, m), [0] * len(fields)))) for m in months
                if m >= first_month[iss]}

    panel, ind = [], []
    for iss in sorted(first_month):
        brk = breaks.get(iss)
        s_leg = series(iss, "legacy")
        s_pro = series(iss, "proforma") if brk else s_leg
        for t in s_leg:
            regime = "proforma" if brk and t >= brk else "legacy"
            s = s_pro if regime == "proforma" else s_leg
            cur = s[t]
            panel.append({"issuer_id": iss, "month": t, "baseline_regime": regime, **cur})
            base_months = [add_months(t, -k) for k in range(BASELINE_MONTHS, 0, -1)]
            base = [s[b] for b in base_months if b in s]
            rec = {"issuer_id": iss, "month": t, "baseline_regime": regime,
                   "direct_n": cur["direct_n"], "eligible_n": cur["eligible_n"],
                   "baseline_months": len(base)}
            x_t = math.log1p(cur["direct_n"])
            reason = None
            if len(base) < BASELINE_MONTHS:
                reason = "insufficient_history"
            xb = [math.log1p(b["direct_n"]) for b in base]
            mean_b = statistics.fmean(xb) if base else None
            sd_b = statistics.stdev(xb) if len(xb) >= 2 else None
            base_mean_count = statistics.fmean([b["direct_n"] for b in base]) if base else None
            rec["baseline_mean_direct_n"] = base_mean_count
            # 1. volume
            vz = None
            if reason is None:
                vz = (x_t - mean_b) / sd_b if sd_b and sd_b > 0 else None
            rec["volume_z"] = vz
            # the same z = +/-2 band expressed in complaints (for charts): exp(mean_b +/- 2 sd_b) - 1
            rec["baseline_upper_direct_n"] = math.expm1(mean_b + FLAG_Z * sd_b) if vz is not None else None
            rec["baseline_lower_direct_n"] = max(0.0, math.expm1(mean_b - FLAG_Z * sd_b)) if vz is not None else None
            rec["volume_reason"] = reason or ("zero_variance" if vz is None else None)
            # 2. share
            share_t = cur["direct_n"] / cur["eligible_n"] if cur["eligible_n"] > 0 else None
            shares = [b["direct_n"] / b["eligible_n"] for b in base if b["eligible_n"] > 0]
            sum_e = sum(b["eligible_n"] for b in base)
            pooled = sum(b["direct_n"] for b in base) / sum_e if sum_e > 0 else None
            sz, sreason = None, reason
            if sreason is None:
                if share_t is None:
                    sreason = "no_eligible_complaints"
                elif len(shares) < BASELINE_MONTHS:
                    sreason = "insufficient_history"
                else:
                    sd_s = statistics.stdev(shares)
                    if sd_s > 0:
                        sz = (share_t - statistics.fmean(shares)) / sd_s
                    else:
                        sreason = "zero_variance"
            rec.update(fraud_share=share_t, baseline_pooled_share=pooled,
                       share_diff_pp=(share_t - pooled) * 100 if share_t is not None and pooled is not None and reason is None else None,
                       share_z=sz, share_reason=sreason)
            # 3. growth (peer comparison filled in below)
            rec["growth_log"] = x_t - mean_b if reason is None else None
            rec["reliability"] = ("insufficient_history" if reason else
                                  "low_volume" if base_mean_count < MIN_BASELINE_MEAN else "ok")
            ind.append(rec)

    # peer-relative growth: median of the OTHER issuers in the same peer group with reliability ok
    by_month = {}
    for r in ind:
        by_month.setdefault(r["month"], []).append(r)
    for t, recs in by_month.items():
        for r in recs:
            grp = issuers[r["issuer_id"]]["peer_group"]
            peers = [p["growth_log"] for p in recs if p["issuer_id"] != r["issuer_id"]
                     and issuers[p["issuer_id"]]["peer_group"] == grp
                     and p["reliability"] == "ok" and p["growth_log"] is not None]
            r["n_peers"] = len(peers)
            r["peer_median_growth_log"] = statistics.median(peers) if peers else None
            r["peer_rel_growth_log"] = (r["growth_log"] - r["peer_median_growth_log"]
                                        if r["growth_log"] is not None and peers else None)
            ok = r["reliability"] == "ok"
            r["flag_volume"] = bool(ok and r["volume_z"] is not None and r["volume_z"] >= FLAG_Z)
            r["flag_share"] = bool(ok and r["share_z"] is not None and r["share_z"] >= FLAG_Z)
            r["flag_peer"] = bool(ok and r["peer_rel_growth_log"] is not None and len(peers) >= 2
                                  and r["peer_rel_growth_log"] >= FLAG_PEER_LOG)
            r["signal_available_date"] = month_end(add_months(t, 1))
            r["first_return_month"] = add_months(t, 2)
            r["ticker"] = issuers[r["issuer_id"]]["ticker"]
            r["peer_group"] = grp
            r["is_market_target"] = issuers[r["issuer_id"]]["target"]

    # write tables
    # create typed table from first record to avoid VALUES typing issues
    def write_typed(name, recs, types):
        cols = list(recs[0].keys())
        coldefs = ", ".join(c + " " + types.get(c, "DOUBLE") for c in cols)
        con.execute(f"CREATE OR REPLACE TABLE w ({coldefs})")
        con.executemany(f"INSERT INTO w VALUES ({', '.join(['?']*len(cols))})", [[r[c] for c in cols] for r in recs])
        con.execute(f"COPY (SELECT * FROM w ORDER BY issuer_id, month) TO '{DATA / name}' (FORMAT parquet, COMPRESSION zstd)")
        print(f"{name:30s} {len(recs):>6,} rows")

    t_panel = {"issuer_id": "VARCHAR", "month": "DATE", "baseline_regime": "VARCHAR", **{f: "BIGINT" for f in fields}}
    write_typed("issuer_month.parquet", panel, t_panel)
    t_ind = {"issuer_id": "VARCHAR", "month": "DATE", "baseline_regime": "VARCHAR", "direct_n": "BIGINT",
             "eligible_n": "BIGINT", "baseline_months": "INTEGER", "volume_reason": "VARCHAR",
             "share_reason": "VARCHAR", "reliability": "VARCHAR", "n_peers": "INTEGER",
             "flag_volume": "BOOLEAN", "flag_share": "BOOLEAN", "flag_peer": "BOOLEAN",
             "signal_available_date": "DATE", "first_return_month": "DATE", "ticker": "VARCHAR",
             "peer_group": "VARCHAR", "is_market_target": "BOOLEAN"}
    write_typed("issuer_indicators.parquet", ind, t_ind)

    for tbl, fname in (("xwalk", "company_xwalk.parquet"), ("corp", "corporate_events.parquet"),
                       ("reg", "regulatory_events.parquet")):
        con.execute(f"COPY {tbl} TO '{DATA / fname}' (FORMAT parquet, COMPRESSION zstd)")

    # Products behind each issuer's direct-fraud complaints (used by the institution comparison).
    # Same attribution as issuer_month: the legacy entity of an issuer with a complaint-series break
    # (Discover Bank for Capital One) is not part of the issuer's actual counts.
    con.execute(f"""
      COPY (
        SELECT x.issuer_id, c.month, c.product_group,
               CAST(sum(c.complaints) FILTER (WHERE c.fraud_class = 'direct_fraud') AS BIGINT) AS direct_n
        FROM '{DATA / 'cfpb_company_month.parquet'}' c JOIN xwalk x ON x.cfpb_company = c.company
        WHERE c.month BETWEEN DATE '{start}' AND DATE '{last_complete}'
          AND NOT (x.valid_to IS NOT NULL AND x.issuer_id IN (SELECT issuer_id FROM corp WHERE event_type = 'complaint_series_break'))
        GROUP BY ALL
        HAVING sum(c.complaints) FILTER (WHERE c.fraud_class = 'direct_fraud') > 0
        ORDER BY 1, 2, 3
      ) TO '{DATA / 'issuer_product_month.parquet'}' (FORMAT parquet, COMPRESSION zstd)""")

    print(con.sql(f"""
      SELECT issuer_id, min(month) first_month, count(*) AS n_months,
             round(avg(direct_n),1) avg_direct, count(*) FILTER (WHERE reliability='ok') ok_months,
             count(*) FILTER (WHERE flag_volume) f_vol, count(*) FILTER (WHERE flag_share) f_share,
             count(*) FILTER (WHERE flag_peer) f_peer
      FROM '{DATA / 'issuer_indicators.parquet'}' GROUP BY 1 ORDER BY 1"""))


if __name__ == "__main__":
    main()

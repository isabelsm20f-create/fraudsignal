"""Step 50 — Small model-ready tables derived from the validated Phase 2 outputs.

Outputs (docs/):
  snapshot.parquet                one row: snapshot date, last complete month (lets Malloy compute
                                  "months before cutoff" without hard-coding dates), last successful
                                  update and the coverage period shown in the site footer
  issuers.parquet                 one row per issuer (crosswalk collapsed to issuer grain)
  state_month_population.parquet  state x month person-years (population / 12): the denominator for
                                  annualized rates per 100k that stays exact for any month range
  regulatory_event_issuers.parquet one row per (enforcement action, named issuer), typed dates
  event_windows.parquet           issuer indicators from 6 months before to 6 months after each
                                  enforcement action, for investigating timing (descriptive only)

Why person-years: summing annual population across the months of a filter would overstate the
population 12x; summing population/12 per state-month gives the exact exposure for any period.
"""
import json
import sys
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).parent))
from common import REF, ANALYSIS_START, DATA  # noqa: E402

WINDOW = 6  # months either side of an event


def main():
    meta = json.loads((DATA / "cfpb_snapshot.json").read_text())
    con = duckdb.connect()
    D = DATA

    con.execute(f"""
      COPY (SELECT DATE '{meta['snapshot_date']}' AS snapshot_date,
                   DATE '{meta['last_complete_month']}' AS last_complete_month,
                   DATE '{meta['analysis_start']}' AS analysis_start,
                   {meta['total_complaints']}::BIGINT AS total_complaints,
                   '{meta['file_last_modified']}' AS source_file_last_modified,
                   -- shown in the site footer: data are only published after every validation check passes,
                   -- so the processing date of the published snapshot is the last successful update
                   CAST(TIMESTAMPTZ '{meta['processed_at_utc']}' AT TIME ZONE 'UTC' AS DATE) AS last_updated,
                   DATE '{meta['date_received_min']}' AS date_received_min,
                   DATE '{meta['date_received_max']}' AS date_received_max)
      TO '{D/'snapshot.parquet'}' (FORMAT parquet, COMPRESSION zstd)""")

    con.execute(f"""
      COPY (
        SELECT issuer_id,
               any_value(issuer_name) FILTER (WHERE valid_to IS NULL) AS issuer_name,
               coalesce(nullif(any_value(display_name) FILTER (WHERE valid_to IS NULL), ''),
                        any_value(issuer_name) FILTER (WHERE valid_to IS NULL)) AS display_name,
               nullif(any_value(ticker), '') AS ticker,
               any_value(sec_cik) FILTER (WHERE valid_to IS NULL) AS sec_cik,
               any_value(peer_group) AS peer_group,
               CASE any_value(peer_group) WHEN 'banks_card_issuers' THEN 'Banks & card issuers'
                                          ELSE 'Payments & fintech' END AS peer_group_label,
               any_value(is_market_target) = 'true' AS is_market_target,
               string_agg(cfpb_company, ' | ' ORDER BY cfpb_company) AS cfpb_names
        FROM '{D/'company_xwalk.parquet'}' GROUP BY issuer_id ORDER BY issuer_id
      ) TO '{D/'issuers.parquet'}' (FORMAT parquet, COMPRESSION zstd)""")

    con.execute(f"""
      COPY (
        SELECT p.state || '|' || strftime(m.month, '%Y-%m') AS state_month_key,
               p.state, p.state_name, m.month, p.population, p.population / 12.0 AS person_years,
               p.is_carried_forward
        FROM '{D/'state_population.parquet'}' p
        JOIN (SELECT DISTINCT month FROM '{D/'cfpb_state_month.parquet'}') m ON year(m.month) = p.year
        WHERE m.month >= DATE '{ANALYSIS_START}'
        ORDER BY p.state, m.month
      ) TO '{D/'state_month_population.parquet'}' (FORMAT parquet, COMPRESSION zstd)""")

    con.execute(f"""
      CREATE TABLE ev AS
      SELECT row_number() OVER (ORDER BY event_date, title) AS event_id,
             CAST(event_date AS DATE) AS event_date, agency, title, url, verification,
             action_type, subject, fraud_relevance, later_outcome,
             regexp_extract(url, 'actions/([^/]+)/?$', 1) AS event_slug,
             unnest(string_split(issuer_ids, ';')) AS issuer_id
      FROM '{D/'regulatory_events.parquet'}'""")
    con.execute(f"COPY ev TO '{D/'regulatory_event_issuers.parquet'}' (FORMAT parquet, COMPRESSION zstd)")

    con.execute(f"""
      COPY (
        WITH w AS (
          SELECT e.event_id, e.event_date, e.title, e.issuer_id, e.verification,
                 e.action_type, e.subject, e.fraud_relevance, e.event_slug,
                 date_trunc('month', e.event_date)::DATE AS event_month, r.rel
          FROM ev e, range(-{WINDOW}, {WINDOW} + 1) r(rel)
        )
        SELECT w.event_id, w.event_date, w.event_month, w.title, w.issuer_id, w.verification,
               w.action_type, w.subject, w.fraud_relevance, w.event_slug,
               w.rel AS months_from_event,
               (w.event_month + to_months(w.rel))::DATE AS month,
               i.direct_n, i.eligible_n, i.volume_z, i.share_z, i.peer_rel_growth_log,
               i.flag_volume, i.flag_share, i.flag_peer, i.reliability,
               -- an event dated after the 1st means month 0 mixes pre- and post-announcement days
               day(w.event_date) > 1 AS event_month_is_mixed
        FROM w LEFT JOIN '{D/'issuer_indicators.parquet'}' i
          ON i.issuer_id = w.issuer_id AND i.month = (w.event_month + to_months(w.rel))::DATE
        ORDER BY w.event_id, w.issuer_id, w.rel
      ) TO '{D/'event_windows.parquet'}' (FORMAT parquet, COMPRESSION zstd)""")

    # the reviewed taxonomy rules (with their rationale) for the methodology page
    con.execute(f"""COPY (SELECT * FROM read_csv('{REF/'fraud_taxonomy_rules.csv'}', all_varchar=true) ORDER BY rule_id)
                    TO '{D/'taxonomy_rules.parquet'}' (FORMAT parquet, COMPRESSION zstd)""")
    for f in ("snapshot", "issuers", "state_month_population", "regulatory_event_issuers", "event_windows", "taxonomy_rules"):
        n = con.execute(f"SELECT count(*) FROM '{D/(f + '.parquet')}'").fetchone()[0]
        print(f"{f:28s} {n:>7,} rows")


if __name__ == "__main__":
    main()

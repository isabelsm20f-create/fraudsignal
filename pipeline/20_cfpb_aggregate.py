"""Step 20 — Classify every complaint and write compact aggregated Parquet tables.

Inputs : data_raw/cfpb_slim.parquet (from step 10), reference/fraud_taxonomy_rules.csv,
         reference/company_xwalk.csv
Outputs: docs/fraud_taxonomy.parquet         every (product, issue, sub_issue) combination + its class
         docs/cfpb_national_month.parquet    month x product group x channel x fraud class/type (2011-12 on)
         docs/cfpb_state_month.parquet       month x state x product group x fraud class/type (2018 on)
         docs/cfpb_company_month.parquet     month x company x product group x fraud class/type (2018 on; top companies + crosswalk)
         docs/cfpb_snapshot.json             snapshot metadata (file date, row count, complete-month cutoff)

Plain-language summary
- Each complaint gets exactly one fraud class: direct_fraud, security_related, credit_report_identity or none.
  The rules are a hand-written lookup table (reference/fraud_taxonomy_rules.csv); a rule that names a
  specific sub-issue beats a rule that names only an issue.
- 'Eligible' complaints (the denominator for fraud shares) exclude credit-reporting products and
  credit-report disputes: those are dominated by template filings and would swamp bank and fintech signals.
- Product names changed in April 2017 and again in August 2023, so products are mapped into stable groups.
"""
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).parent))
from common import ANALYSIS_START, CFPB_SLIM, DATA, RAW, REF, ensure_dirs  # noqa: E402

TOP_N_COMPANIES = 150          # by eligible complaints since 2018, plus every crosswalk company
COMPLETE_MONTH_LAG_DAYS = 30   # a month is 'complete' only if it ended >= 30 days before the snapshot

PRODUCT_GROUP_SQL = """
CASE
  WHEN product IN ('Credit reporting or other personal consumer reports',
                   'Credit reporting, credit repair services, or other personal consumer reports',
                   'Credit reporting') THEN 'Credit reporting'
  WHEN product IN ('Credit card', 'Credit card or prepaid card', 'Prepaid card') THEN 'Credit & prepaid cards'
  WHEN product IN ('Checking or savings account', 'Bank account or service') THEN 'Bank accounts'
  WHEN product IN ('Money transfer, virtual currency, or money service', 'Money transfers',
                   'Virtual currency') THEN 'Money transfer & digital payments'
  WHEN product = 'Mortgage' THEN 'Mortgage'
  WHEN product IN ('Debt collection', 'Debt or credit management') THEN 'Debt collection & management'
  WHEN product = 'Student loan' THEN 'Student loans'
  WHEN product IN ('Vehicle loan or lease', 'Consumer Loan') THEN 'Vehicle & consumer loans'
  WHEN product IN ('Payday loan, title loan, personal loan, or advance loan',
                   'Payday loan, title loan, or personal loan', 'Payday loan') THEN 'Payday & personal loans'
  ELSE 'Other financial services'
END"""

# Payment channel: finer split used on the Fraud Intelligence page
CHANNEL_SQL = """
CASE
  WHEN product_group = 'Money transfer & digital payments' THEN
    CASE
      WHEN sub_product = 'Mobile or digital wallet' THEN 'Mobile / digital wallet'
      WHEN sub_product = 'Virtual currency' OR product = 'Virtual currency' THEN 'Virtual currency'
      WHEN sub_product = 'Domestic (US) money transfer' THEN 'Domestic transfer (incl. P2P)'
      WHEN sub_product = 'International money transfer' THEN 'International transfer'
      WHEN sub_product ILIKE '%money order%' OR sub_product ILIKE '%check%' THEN 'Money orders & checks'
      ELSE 'Other money services'
    END
  WHEN product_group = 'Credit & prepaid cards' THEN
    CASE WHEN product = 'Prepaid card' OR sub_product ILIKE '%prepaid%' OR sub_product ILIKE '%gift card%'
         THEN 'Prepaid card' ELSE 'Credit card' END
  WHEN product_group = 'Bank accounts' THEN 'Bank account (debit / ACH)'
  ELSE product_group
END"""

# The three nationwide credit bureaus receive large volumes of template-style disputes, including under the
# debt-collection product ('Debt was result of identity theft'); national/state tables carry a flag so the
# dashboard can exclude them.
BUREAUS = "'EQUIFAX, INC.', 'TRANSUNION INTERMEDIATE HOLDINGS, INC.', 'Experian Information Solutions Inc.'"

# Credit-report disputes filed against non-credit-reporting products are also excluded from 'eligible'
CREDIT_REPORT_ISSUE_RE = r"(your report|credit report|consumer report)"


def main():
    ensure_dirs()
    con = duckdb.connect()
    con.execute("SET preserve_insertion_order = false")

    # ---------- 1. snapshot metadata ----------
    headers = (RAW / "complaints.headers.txt").read_text() if (RAW / "complaints.headers.txt").exists() else ""
    last_mod = next((l.split(":", 1)[1].strip() for l in headers.splitlines()
                     if l.lower().startswith("last-modified")), None)
    snap_dt = (datetime.strptime(last_mod, "%a, %d %b %Y %H:%M:%S GMT").date()
               if last_mod else date.today())
    # last complete month: month whose final day is >= COMPLETE_MONTH_LAG_DAYS before the snapshot
    cutoff_day = snap_dt - timedelta(days=COMPLETE_MONTH_LAG_DAYS)
    first_of_cutoff_month = cutoff_day.replace(day=1)
    next_month = (first_of_cutoff_month + timedelta(days=32)).replace(day=1)
    last_complete = (first_of_cutoff_month if cutoff_day >= next_month - timedelta(days=1)
                     else (first_of_cutoff_month - timedelta(days=1)).replace(day=1))

    # ---------- 2. base view with product group, channel, eligibility ----------
    con.execute(f"""
      CREATE VIEW base AS
      WITH s AS (SELECT *, {PRODUCT_GROUP_SQL} AS product_group FROM '{CFPB_SLIM}')
      SELECT *, {CHANNEL_SQL} AS channel,
             date_trunc('month', date_received)::DATE AS month,
             company IN ({BUREAUS}) AS respondent_is_credit_bureau
      FROM s
    """)

    # ---------- 3. taxonomy: every distinct (product, issue, sub_issue) combination ----------
    con.execute(f"CREATE TABLE rules AS SELECT * FROM read_csv('{REF / 'fraud_taxonomy_rules.csv'}', all_varchar=true)")
    con.execute(f"""
      CREATE TABLE combos AS
      SELECT product, product_group, coalesce(issue, '') AS issue, coalesce(sub_issue, '') AS sub_issue,
             count(*) AS complaints, min(date_received) AS first_seen, max(date_received) AS last_seen
      FROM base GROUP BY ALL
    """)
    con.execute(f"""
      CREATE TABLE fraud_taxonomy AS
      WITH m AS (
        SELECT c.*, r.rule_id, r.fraud_class, r.fraud_type, r.confidence,
               row_number() OVER (PARTITION BY c.product, c.issue, c.sub_issue
                                  ORDER BY (r.sub_issue <> '*')::INT DESC, (r.issue <> '*')::INT DESC, r.rule_id) AS rk
        FROM combos c LEFT JOIN rules r
          ON (r.issue = '*' OR r.issue = c.issue) AND (r.sub_issue = '*' OR r.sub_issue = c.sub_issue)
      )
      SELECT product, product_group, issue, sub_issue,
             coalesce(fraud_class, 'none') AS fraud_class,
             coalesce(fraud_type, 'none') AS fraud_type,
             rule_id, confidence,
             (product_group <> 'Credit reporting'
              AND coalesce(fraud_class, 'none') <> 'credit_report_identity'
              AND NOT regexp_matches(lower(issue), '{CREDIT_REPORT_ISSUE_RE}')) AS is_eligible,
             complaints, first_seen, last_seen
      FROM m WHERE rk = 1
      ORDER BY complaints DESC
    """)
    con.execute(f"COPY fraud_taxonomy TO '{DATA / 'fraud_taxonomy.parquet'}' (FORMAT parquet, COMPRESSION zstd)")

    # classified complaint view (joins taxonomy back on the natural key)
    con.execute("""
      CREATE VIEW classified AS
      SELECT b.*, t.fraud_class, t.fraud_type, t.is_eligible
      FROM base b JOIN fraud_taxonomy t
        ON t.product = b.product AND t.issue = coalesce(b.issue, '') AND t.sub_issue = coalesce(b.sub_issue, '')
    """)

    complete_flag = f"(month <= DATE '{last_complete}')"

    # ---------- 4. national monthly ----------
    con.execute(f"""
      COPY (
        SELECT month, product_group, channel, fraud_class, fraud_type, is_eligible, respondent_is_credit_bureau,
               (month < DATE '2017-05-01') AS pre_2017_taxonomy,
               {complete_flag} AS is_complete_month,
               count(*) AS complaints,
               count(*) FILTER (WHERE tags ILIKE '%Older American%') AS older_american_complaints,
               count(*) FILTER (WHERE tags ILIKE '%Servicemember%') AS servicemember_complaints
        FROM classified GROUP BY ALL ORDER BY ALL
      ) TO '{DATA / 'cfpb_national_month.parquet'}' (FORMAT parquet, COMPRESSION zstd)
    """)

    # ---------- 5. state monthly (2018+) ----------
    con.execute(f"""
      COPY (
        SELECT month, coalesce(nullif(state, ''), 'UNKNOWN') AS state, product_group, fraud_class, fraud_type,
               is_eligible, respondent_is_credit_bureau, {complete_flag} AS is_complete_month, count(*) AS complaints
        FROM classified WHERE date_received >= DATE '{ANALYSIS_START}'
        GROUP BY ALL ORDER BY ALL
      ) TO '{DATA / 'cfpb_state_month.parquet'}' (FORMAT parquet, COMPRESSION zstd)
    """)

    # ---------- 6. company monthly (2018+, top-N + crosswalk companies) ----------
    con.execute(f"CREATE TABLE xwalk AS SELECT * FROM read_csv('{REF / 'company_xwalk.csv'}', all_varchar=true)")
    con.execute(f"""
      CREATE TABLE keep_companies AS
      SELECT company FROM (
        SELECT company, count(*) n FROM classified
        WHERE date_received >= DATE '{ANALYSIS_START}' AND is_eligible GROUP BY 1 ORDER BY n DESC LIMIT {TOP_N_COMPANIES})
      UNION SELECT cfpb_company FROM xwalk
    """)
    con.execute(f"""
      COPY (
        SELECT month, c.company, product_group, fraud_class, fraud_type, is_eligible,
               {complete_flag} AS is_complete_month, count(*) AS complaints,
               count(*) FILTER (WHERE timely_response) AS timely_responses
        FROM classified c JOIN keep_companies k USING (company)
        WHERE date_received >= DATE '{ANALYSIS_START}'
        GROUP BY ALL ORDER BY ALL
      ) TO '{DATA / 'cfpb_company_month.parquet'}' (FORMAT parquet, COMPRESSION zstd)
    """)

    # ---------- 7. metadata ----------
    total, dmin, dmax = con.execute("SELECT count(*), min(date_received), max(date_received) FROM base").fetchone()
    meta = {
        "source": "CFPB Consumer Complaint Database bulk file (complaints.csv.zip)",
        "source_url": "https://files.consumerfinance.gov/ccdb/complaints.csv.zip",
        "license": "CC0 (public domain) per CFPB API metadata",
        "file_last_modified": last_mod,
        "snapshot_date": str(snap_dt),
        "processed_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "total_complaints": total,
        "date_received_min": str(dmin),
        "date_received_max": str(dmax),
        "analysis_start": ANALYSIS_START,
        "last_complete_month": str(last_complete),
        "complete_month_rule": f"month ended >= {COMPLETE_MONTH_LAG_DAYS} days before snapshot",
        "top_n_companies": TOP_N_COMPANIES,
    }
    (DATA / "cfpb_snapshot.json").write_text(json.dumps(meta, indent=2))
    print(json.dumps(meta, indent=2))
    for f in sorted(DATA.glob("cfpb_*.parquet")) + [DATA / "fraud_taxonomy.parquet"]:
        n = con.execute(f"SELECT count(*) FROM '{f}'").fetchone()[0]
        print(f"{f.name:32s} {n:>9,} rows  {f.stat().st_size/1e6:6.2f} MB")


if __name__ == "__main__":
    main()

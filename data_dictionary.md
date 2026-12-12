# Data dictionary

All tables are Zstd-compressed Parquet in `docs/`, produced by `pipeline/`. Counts are CFPB complaints
received in the period, as of the snapshot in `docs/cfpb_snapshot.json`.

## Shared fields

| Field | Meaning |
|---|---|
| `month` | First day of the month the complaint was **received** by the CFPB |
| `product_group` | Stable product group (10 values) bridging the CFPB's 2017 and 2023 product renames |
| `channel` | Payment channel (national table only), e.g. *Mobile / digital wallet*, *Domestic transfer (incl. P2P)*, *Virtual currency*, *Credit card*, *Bank account (debit / ACH)* |
| `fraud_class` | `direct_fraud` · `security_related` · `credit_report_identity` · `none` (see taxonomy) |
| `fraud_type` | Within a class. Direct fraud: `scam`, `unauthorized_transaction`, `new_account_fraud`, `identity_theft`, `impersonation`. Security: `fraud_alerts_freezes`, `id_protection_services`, `lost_or_stolen_instrument`. Credit-report identity: `report_info_not_mine`, `unrecognized_inquiry`. Otherwise `none`. |
| `is_eligible` | True unless the complaint is a credit-reporting product, a credit-report dispute, or `credit_report_identity`. This is the denominator for fraud shares. |
| `respondent_is_credit_bureau` | Complaint names Equifax, TransUnion or Experian |
| `is_complete_month` | Month ended ≥ 30 days before the snapshot (currently through 2026-10) |
| `complaints` | Number of complaints |

## Tables

### `cfpb_national_month` (11,597 rows · 2011-12 → 2026-12)
Shared fields, plus:
- `pre_2017_taxonomy`: month falls before the April 2017 issue redesign, so it is not comparable with later months.
- `older_american_complaints` and `servicemember_complaints`: complaints carrying the CFPB tag.

### `cfpb_state_month` (159,885 rows · 2018-01 → 2026-12)
Shared fields, plus `state`: USPS code as reported by the consumer. `UNKNOWN` means blank. Territory and
military codes are kept but have no population.

### `cfpb_company_month` (129,445 rows · 2018-01 → 2026-12)
`company` (exact CFPB name; the top 150 companies by eligible complaints since 2018, plus every crosswalk
name), plus the shared fields and `timely_responses` (complaints the company answered on time).

### `issuer_month` (1,466 rows · issuer × month, 2018-01 → last complete month, zero-filled)

| Field | Meaning |
|---|---|
| `issuer_id` | Crosswalk issuer, e.g. `JPM`, `EWS` |
| `baseline_regime` | `legacy`, or `proforma` (COF from 2026-04: Capital One + Discover Bank history) |
| `total_n` · `eligible_n` | All complaints · eligible complaints |
| `direct_n` | Direct-fraud complaints; the series behind all three indicators |
| `scam_n`, `unauthorized_n`, `new_account_fraud_n`, `identity_theft_n`, `impersonation_n` | Direct fraud by type |
| `security_n` · `credit_report_identity_n` | Other classes, for context |

### `issuer_indicators` (1,466 rows)

| Field | Meaning |
|---|---|
| `baseline_months` | Prior months available (12 required) |
| `baseline_mean_direct_n` | Average monthly direct-fraud complaints over the prior 12 months |
| `baseline_upper_direct_n` · `baseline_lower_direct_n` | (Phase 4) The complaint counts at volume_z = +2 and −2: exp(mean ± 2·SD) − 1 of the prior-12 ln(1+direct_n), lower bound floored at 0. Drawn as the "expected range" band; a month above the upper line is exactly a month with volume_z ≥ 2. |
| `volume_z` · `volume_reason` | **Indicator 1.** ln(1+direct_n) vs the prior-12-month mean and SD. Null with a reason: `insufficient_history` or `zero_variance`. |
| `fraud_share` · `baseline_pooled_share` · `share_diff_pp` | direct_n / eligible_n this month; the pooled prior-12-month share; the difference in percentage points |
| `share_z` · `share_reason` | **Indicator 2.** This month's share vs the mean and SD of the prior 12 monthly shares |
| `growth_log` | ln(1+direct_n) minus the prior-12-month mean of ln(1+direct_n): roughly the log % change against the issuer's own baseline |
| `n_peers` · `peer_median_growth_log` · `peer_rel_growth_log` | **Indicator 3.** Growth minus the median growth of the *other* issuers in the same peer group with reliability `ok` |
| `reliability` | `ok`, `low_volume` (baseline < 5 direct-fraud complaints a month) or `insufficient_history` |
| `flag_volume` · `flag_share` · `flag_peer` | Display flags, only when reliability is `ok`: volume_z ≥ 2; share_z ≥ 2; peer_rel_growth_log ≥ ln 2 (growth at least double the peer median) with ≥ 2 peers |
| `signal_available_date` | Last day of month t+1, when month t's complaints are assumed public |
| `first_return_month` | Month t+2: the earliest return month a test may pair with month t |
| `ticker` · `peer_group` · `is_market_target` | From the crosswalk. Peer groups: `banks_card_issuers` (9 issuers) and `payments_fintech` (5). Market targets: the 11 listed issuers. |

### `fraud_taxonomy` (840 rows)
Every observed (`product`, `issue`, `sub_issue`) combination, with `product_group`, `fraud_class`,
`fraud_type`, the matching `rule_id`, `confidence`, `is_eligible`, the total `complaints`, and the
`first_seen` / `last_seen` dates.

### `state_population` (884 rows)
`state`, `state_name`, `year` (2010–2026), `population`, `source_file`, `is_carried_forward` (2026 only).

### Model support tables (Phase 3, `pipeline/50_model_tables.py`)
- `snapshot` (1 row): `snapshot_date`, `last_complete_month`, `analysis_start`, `total_complaints`,
  `source_file_last_modified`. One-row table so the model can compute "last 12 complete months".
- `issuers` (14 rows): `issuer_id`, `issuer_name`, `ticker` (null for private EWS), `sec_cik`, `peer_group`,
  `peer_group_label`, `is_market_target`, `cfpb_names` (the exact CFPB company names mapped to the issuer).
- `state_month_population` (5,616 rows): `state_month_key`, `state`, `state_name`, `month` (2018 on),
  `population`, `person_years` (= population / 12, so summing over any months gives exact person-years),
  `is_carried_forward` (2026 months reuse the 2025 estimate).
- `regulatory_event_issuers` (15 rows): `regulatory_events` with one row per (action, named issuer),
  including `action_type`, `subject`, `fraud_relevance`, `later_outcome` and `event_slug` (the last part of
  the CFPB action URL, used as a stable key in the site's URL state).
- `event_windows` (195 rows): each (action, issuer) × `months_from_event` −6…+6, with that month's
  `direct_n`, `eligible_n`, three indicators, flags and `reliability`; `event_month_is_mixed` = the action
  was not dated the 1st, so month 0 contains days both before and after it. Null indicators = month outside
  the panel or insufficient history. Phase 4 adds `action_type`, `subject`, `fraud_relevance`, `event_slug`.
- `taxonomy_rules` (29 rows, Phase 4): copy of `reference/fraud_taxonomy_rules.csv`, shown on the
  Methodology page.

### Reference tables
`company_xwalk`, `corporate_events` and `regulatory_events` are Parquet copies of the CSVs in `reference/`
(documented in [DATA_SOURCES.md](DATA_SOURCES.md)).

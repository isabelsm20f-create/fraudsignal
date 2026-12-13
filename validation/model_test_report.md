# Model test report

Malloy queries (run through the local malloyyo engine) compared with independent DuckDB SQL on the same Parquet files. Last complete month: 2026-10-01.

**42 tests: 42 pass, 0 fail.**

| | ID | Test | Model / dashboard | Detail |
|---|---|---|---|---|
| ✅ | FT1 | fraud_trends measures over all rows | `index.malloy` | 1 rows |
| ✅ | FT2 | view monthly_direct_fraud (every month) | `index.malloy` | 114 rows |
| ✅ | FT3 | view direct_fraud_by_type_year (every row) | `index.malloy` | 50 cells |
| ✅ | FT4 | last-12 / prior-12 / YoY by channel (explicit date ranges in SQL) | `index.malloy` | 14 channels |
| ✅ | FT5 | credit-bureau exclusion: direct fraud 2025, complete months, excl. bureaus | `index.malloy` | 1 rows |
| ✅ | SR1 | annualized rate per 100k by state, 2025 (full year: person-years = population) | `index.malloy` | 52 keys vs 52 |
| ✅ | SR2 | multi-year rate GA 2024-2025 uses summed person-years | `index.malloy` | 1 rows |
| ✅ | SR3 | partial year: Jan-Oct 2026 person-years = 10/12 of carried-forward 2025 population | `index.malloy` | 1 rows |
| ✅ | SR4 | no fan-out: complaint total through the population join equals the raw total | `index.malloy` | 1 rows |
| ✅ | SR5 | national rate 2025 excludes territories/unknown from numerator and denominator | `index.malloy` | 1 rows |
| ✅ | IM1 | latest_scorecard: one row per issuer, values = parquet at last complete month | `index.malloy` | 14 issuers |
| ✅ | IM2 | flag_summary counts per issuer | `index.malloy` | 14 keys vs 14 |
| ✅ | IM3 | flagged_months returns every flagged issuer-month | `index.malloy` | 1 rows |
| ✅ | IM4 | join to issuer_month: scam / unauthorized complaints for XYZ in 2025 | `index.malloy` | 1 rows |
| ✅ | IM5 | peer_rel_growth_pct = exp(log) - 1 (BAC, Jan 2025) | `index.malloy` | 1 rows |
| ✅ | IM6 | issuer join: every indicator row matches one issuer (labels non-null) | `index.malloy` | 1 rows |
| ✅ | EW1 | timing_summary per event, issuer and phase | `index.malloy` | 45 keys vs 45 |
| ✅ | TX1 | taxonomy class totals | `index.malloy` | 11 keys vs 11 |
| ✅ | DB1 | Fraud Intelligence, default filters (2018-2026, bureaus excluded): period total | `dashboards/fraud_intelligence.malloy` | 291604 vs 291604 |
| ✅ | DB2 | Fraud Intelligence, 2025 only, bureaus INCLUDED | `dashboards/fraud_intelligence.malloy` | 81774 vs 81774 |
| ✅ | DB3 | Fraud Intelligence, product group filter with '&' in the value | `dashboards/fraud_intelligence.malloy` | 67431 vs 67431 |
| ✅ | DB4 | Phase 3 fix: latest-12-month KPI is unchanged by a 2019-2020 year filter | `dashboards/fraud_intelligence.malloy` | 73693 vs 73693 |
| ✅ | DB5 | Latest-12-month KPI: previous 12 months, with a channel filter | `dashboards/fraud_intelligence.malloy` | 9261 vs 9261 |
| ✅ | DB6 | Fraud by state, latest 12 months: national rate per 100,000 a year (population denominator) | `dashboards/geographic_intelligence.malloy` | 21.198673882342103 vs 21.19867388234205 |
| ✅ | DB7 | Fraud by state, latest 12 months: every state's complaints and person-years | `dashboards/geographic_intelligence.malloy` | 52 keys vs 52 |
| ✅ | DB8 | Fraud by state: Alabama by calendar year (complaints, person-years, months) | `dashboards/geographic_intelligence.malloy` | 9 rows |
| ✅ | P1 | Fraud by state: what Florida's complaints allege (type of fraud, latest 12 months) | `dashboards/geographic_intelligence.malloy` | 5 keys vs 5 |
| ✅ | P2 | Fraud by state: products in Texas (latest 12 months) | `dashboards/geographic_intelligence.malloy` | 6 keys vs 6 |
| ✅ | P3 | Home: national rate, latest 12 months | `dashboards/overview.malloy` | 21.198673882342092 vs 21.19867388234205 |
| ✅ | P4 | Compare: latest-12 and prior-12 counts per institution, by type | `dashboards/compare.malloy` | 14 keys vs 14 |
| ✅ | P5 | Compare: products add up to each institution's complaints alleging fraud (latest and prior 12 months) | `dashboards/compare.malloy` | 14 keys vs 14 |
| ✅ | P6 | Compare: monthly series per institution (month count and totals) | `dashboards/compare.malloy` | 14 keys vs 14 |
| ✅ | P7 | Compare: institution display names come from the crosswalk | `dashboards/compare.malloy` | 14 keys vs 14 |
| ✅ | P8 | Trends: complaints alleging fraud by type, latest 36 months | `dashboards/trends.malloy` | 5 keys vs 5 |
| ✅ | P9 | Trends: by payment method or product, latest 36 months | `dashboards/trends.malloy` | 13 keys vs 13 |
| ✅ | P10 | Trends: by state (with population), latest 36 months | `dashboards/trends.malloy` | 52 keys vs 52 |
| ✅ | P11 | Trends: by institution, latest 36 months, with recording regime | `dashboards/trends.malloy` | 15 keys vs 15 |
| ✅ | DB9 | Corporate monitor scorecard: latest month, all 14 companies | `dashboards/corporate_risk_monitor.malloy` | 14 keys vs 14 |
| ✅ | DB10 | Corporate monitor, ISSUER = XYZ: every month with the z = +/-2 band | `dashboards/corporate_risk_monitor.malloy` | 94 rows |
| ✅ | DB11 | Corporate monitor, PYPL: band agrees with flags (flagged months above the upper line, none below) | `dashboards/corporate_risk_monitor.malloy` | 1 rows |
| ✅ | DB12 | Research: action-company pairs (12 actions, 15 pairs) | `dashboards/alternative_data_research.malloy` | 15 vs 15 |
| ✅ | DB13 | Research summary: flagged company-months by relevance and window phase | `dashboards/alternative_data_research.malloy` | 9 keys vs 9 |

# Fraud Radar test report

**31 tests: 31 pass, 0 fail.**

| | ID | Test | Detail |
|---|---|---|---|
| ✅ | P1 | PDF state rows: rank, name, value; '$ 8,818,181' typo; aliases | {'CA': (1, 'California', 96265), 'KY': (30, 'Kentucky', 6018), 'VT': (52, 'Vermont', 8818181), 'UM': (53, 'U.S. Minor Outlying Islands', 3588797), 'VI': (54, 'Virgin Islands, U.S.', 2637004), 'MP': (55, 'North Mariana Islands', 12)} |
| ✅ | P2 | IC3 page: two column pairs, descriptor block, footnote skipped, losses, age | 6 cells, age [{'age_band': 'Over 60', 'victim_count': 99, 'victim_loss': 1234}] |
| ✅ | P3 | FTC labels: footnote marks removed and kept |  |
| ✅ | P4 | FTC money: exact vs rounded millions |  |
| ✅ | C1 | a corrected state page is detected without a new PDF; old value kept in the revision log | 2 matching cell(s); revisions [('WA', 'crime_type / Investment', 'victim_count', 1621.0, 1622.0)]; re-check after update: 0 changes |
| ✅ | C2 | the audit visits the least recently checked unchanged year first |  |
| ✅ | M1 | ic3_states by_year: published totals, unit, listed/missing | 10 rows vs 10 |
| ✅ | M2 | ic3_states state_rates 2025: per 100k residents | 52 rows vs 52 |
| ✅ | M3 | ic3_crime crime_types_by_year (each label separately) | 317 rows vs 317 |
| ✅ | M4 | ic3_crime descriptors_by_year (never mixed with crime types) | 22 rows vs 22 |
| ✅ | M5 | ic3_crime families_additive_years: only years with one crime type per complaint | 41 rows vs 41 |
| ✅ | M6 | ic3_age by_age_year | 60 rows vs 60 |
| ✅ | M7 | ftc_reports by_year (newest edition per year) | 24 rows vs 24 |
| ✅ | M8 | ftc_categories by_year: published share, family | 186 rows vs 186 |
| ✅ | M9 | ftc_states state_rates: fraud reports per 100k | 208 rows vs 208 |
| ✅ | M10 | ftc_payment by_year | 40 rows vs 40 |
| ✅ | M11 | state_side_by_side: IC3 and FTC per state, same year, separate columns | 208 rows vs 208 |
| ✅ | M13 | ic3_crime: flagged losses excluded from comparisons, kept as published | 1 rows vs 1 |
| ✅ | Z1 | missing IC3 counts stay missing (N. Mariana Is. 2017-2019 not in IC3's table) | 3 rows vs 3 |
| ✅ | Z2 | flagged losses are missing, not $0 (Oregon 2024), while counts stay | 1 rows vs 1 |
| ✅ | Z3 | a measure of the other unit is missing, not 0 (complaints in 2016; victims in 2025) | 2 rows vs 2 |
| ✅ | M12 | radar_alerts by_year | 24 rows vs 24 |
| ✅ | G5 | every IC3 year reports victims or complaints, never both and never combined | 10 years; mixed [] |
| ✅ | G6 | flagged Oregon 2024 values are preserved exactly as published | [(489234832.0,)] |
| ✅ | G8 | every sum in radar.malloy is guarded: empty when no non-missing value contributes (never a default 0) | unguarded: []; guards: 46 |
| ✅ | G9 | stored data: values absent from the source are NULL, never 0 | 3 NULL counts, 0 zeros |
| ✅ | G7 | removing the Oregon flag makes the build fail (detection is automatic) | inconsistent: ['OR']; unflagged: ['OR'] |
| ✅ | G1 | family sums only in years IC3 says are additive | [2024, 2025] |
| ✅ | G2 | IC3 unit is victims to 2022 and complaints from 2023 | {2016: 'victims', 2017: 'victims', 2018: 'victims', 2019: 'victims', 2020: 'victims', 2021: 'victims', 2022: 'victims', 2023: 'complaints', 2024: 'complaints', 2025: 'complaints'} |
| ✅ | G3 | no measure adds IC3, FTC or CFPB counts together (model code, comments excluded) | [] |
| ✅ | G4 | phishing, extortion and ransomware never share an IC3 label | [] |

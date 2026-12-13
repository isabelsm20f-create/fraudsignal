# Data sources, transformations and limitations

Snapshot used for the current outputs: CFPB bulk file last modified **Thu, 10 Dec 2026 10:15:05 GMT**
(see `docs/cfpb_snapshot.json`).

---

## 1. CFPB Consumer Complaint Database (primary)

| | |
|---|---|
| Provider | Consumer Financial Protection Bureau |
| Portal | https://www.consumerfinance.gov/data-research/consumer-complaints/ |
| Bulk file | https://files.consumerfinance.gov/ccdb/complaints.csv.zip (377 MB zip; the CSV inside is 6.0 GB, 15 columns, no narratives) |
| API (used only for validation) | https://www.consumerfinance.gov/data-research/consumer-complaints/search/api/v1/ |
| License | CC0, per the API's `_meta.license` field. CFPB-created website content is public domain. |
| Coverage | 19,778,669 complaints received 2011-12-01 → 2026-12-10 |
| Granularity | One row per complaint: date received, product, sub-product, issue, sub-issue, company, state, tags, submission channel, company response, timeliness |
| Update cadence | Daily |
| Retrieval | `pipeline/10_cfpb_extract.py`: curl download, then `unzip -p` → named pipe → DuckDB `read_csv` with an explicit schema, written to a temporary Parquet file with 13 columns. ZIP code and company public-response text are dropped. |

**Transformations** (`pipeline/20_cfpb_aggregate.py`)
1. **Product groups.** 21 product names, which changed in April 2017 and August 2023, are mapped to 10
   stable groups. Example: "Credit card", "Credit card or prepaid card" and "Prepaid card" all map to
   *Credit & prepaid cards*.
2. **Payment channel.** A finer split is used for the money-transfer and card groups, based on the
   sub-product (mobile wallet, P2P / domestic transfer, virtual currency, and so on).
3. **Fraud taxonomy.** [`reference/fraud_taxonomy_rules.csv`](reference/fraud_taxonomy_rules.csv) has 29
   rules. A rule naming a specific sub-issue takes precedence over a rule naming only an issue. All 840
   product/issue/sub-issue combinations, with their assigned class, are published in
   `docs/fraud_taxonomy.parquet`.
4. **Eligibility.** A complaint counts toward fraud-share denominators unless it is a credit-reporting
   product, a credit-report dispute, or classed as *credit_report_identity*.
5. **Credit-bureau flag.** Complaints against Equifax, TransUnion or Experian are flagged, because they
   include large volumes of template-style disputes. In 2025, 47% of "Debt was result of identity theft"
   complaints named a bureau.
6. **Complete months.** A month counts as complete only if it ended at least 30 days before the snapshot.
   The latest complete month is October 2026. Weekly counts show the most recent weeks are still filling in.

**Known limitations**
- **Complaints are unverified allegations.** The CFPB does not verify the facts in a complaint.
- **Complainants are not a random sample.** Campaigns, template filings and credit-repair services inflate
  some categories and states (credit reporting is about 83% of all complaints).
- **Publicity drives volume.** For example, complaints against Block (Cash App) and Early Warning Services
  (Zelle) spiked on 15–18 January 2025, after the Zelle lawsuit (20 December 2024) and around the Block
  order (filed 16 January 2025, so the order of events within that week is not established).
- **Not a point-in-time archive.** CFPB may remove or reassign complaints after publication. No historical
  snapshots are available, so the analysis uses the current file. The 2020–2024 money-transfer subset was
  unchanged ID for ID compared with a copy made in 2025 (validation check D).
- **Taxonomy changes.** April 2017 and August 2023. The 2023 replacement labels ("… opened without my
  consent or knowledge") are broader than the old identity-theft labels, because they also cover accounts
  the institution itself opened without consent.
- **Missing state.** 0.33% of complaints have no state, and 0.02% come from territories or military
  addresses that have no population match.

## 2. U.S. Census Bureau: state population estimates

| | |
|---|---|
| Files | [nst-est2020-alldata.csv](https://www2.census.gov/programs-surveys/popest/datasets/2010-2020/state/totals/nst-est2020-alldata.csv) (2010–2019) · [NST-EST2025-ALLDATA.csv](https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/state/totals/NST-EST2025-ALLDATA.csv) (2020–2025) |
| License | Public domain (U.S. Government work) |
| Coverage | 50 states, DC and Puerto Rico, 2010–2025. The 2026 value repeats 2025 and is flagged `is_carried_forward`. |
| Transformation | `pipeline/30_census.py`: state rows (SUMLEV 040) are unpivoted to state × year, and FIPS codes are mapped to USPS codes. |
| Limitation | Two estimate vintages are joined at 2020, producing a visible level shift (331.5M → 334.9M including PR) that comes from the Census re-benchmark, not real growth. |

## 3. Company crosswalk (hand-curated)

[`reference/company_xwalk.csv`](reference/company_xwalk.csv) maps 17 exact CFPB company names to 14 issuers.
- **Tickers and CIKs** were verified manually against SEC `company_tickers.json` and `data.sec.gov`
  submissions records (fetched 2026-12-10), without using any personal contact details.
- **Subsidiaries** are mapped to their parent holding company: "BANK OF AMERICA, NATIONAL ASSOCIATION" → BAC
  and "CITIBANK, N.A." → C.
- **Capital One / Discover merger:** "DISCOVER BANK" complaints stop on 2026-03-25 and are then attributed
  to Capital One. COF baselines from April 2026 use pro-forma history (see `reference/corporate_events.csv`).
- **Not yet verified from a primary source:** the date Block's ticker changed from SQ to XYZ, and the
  closing date of the Capital One–Discover merger. Both are marked `verified=no`.

## 4. Regulatory events

[`reference/regulatory_events.csv`](reference/regulatory_events.csv) lists 12 CFPB enforcement actions
from 2018 onward against the tracked issuers. **Phase 4: every date was checked against the "Initial filing
date" on the individual CFPB action page (10 December 2026)**, and same-day press releases were confirmed
for the Zelle, Block, Citi 2023 and Bank of America HMDA actions. Added columns: `action_type`, `subject`
(summarised from the action page), `fraud_relevance` (`central` / `partial` / `none`, FraudSignal's reading
of the CFPB summary) and `later_outcome` (e.g. the Zelle and Capital One lawsuits were voluntarily dismissed
in 2025; the Citi 2023 and BAC HMDA orders were terminated in 2025). OCC and Federal Reserve enforcement searches
offer no bulk export, so they are not included. CFPB content is public domain.

## 5. FTC Consumer Sentinel (context only; not yet ingested)

Annual Data Book CSVs, 2001–2024. They are public domain with attribution requested. ftc.gov blocks
scripted downloads, so the files would need a manual browser download into `data_raw/ftc/`. By decision,
this is **not** a blocker.

## 6. Stock prices: not yet acquired (licensing unresolved)

See [market/README.md](market/README.md) for the stock-return test (specified in advance) and the data contract. No price data has been downloaded or published.

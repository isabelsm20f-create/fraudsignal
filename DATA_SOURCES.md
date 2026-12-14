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

## 5. FTC Consumer Sentinel: see section 7 (ingested in Phase 8)

The Data Book CSV editions for 2021–2024 are now part of Fraud Radar. Details are in section 7.2.

## 6. Stock prices: FactSet (Gonzaga academic licence), local and private only

See [market/README.md](market/README.md) for the stock-return test (specified in advance) and the data contract.
The monthly returns come from a FactSet workbook under Gonzaga's academic licence, with Kenneth French factor data,
and are used **only on the local computer**. The workbook, every derived return file and the test's results stay in
the git-ignored `data_private/`. Publication rights are unresolved, so **no price data, return or market result is in
the repository or on the website**; `tests/check_public_safety.py` checks this on every build and every deployment.

## 7. Fraud Radar sources (Phase 8; on `main` and live since 14 December 2026)

Independent pipeline: `pipeline/radar/`. Command: `update_radar.py annual|alerts`. It never reads or writes CFPB
files. Outputs go to `docs/radar/*.parquet` with `radar_status.json`; the Malloy model is `radar.malloy`
(entry point `radar_index.malloy`). All sources are U.S. Government works in the public domain (17 U.S.C. 105),
cited as the agencies request. **Every figure is a count of reports made to an agency (allegations), and counts
from different agencies are never added together.**

### 7.1 FBI Internet Crime Complaint Center (IC3) annual statistics, 2016–2025

| | |
|---|---|
| Files | National report PDF `ic3.gov/AnnualReport/Reports/{YYYY}_IC3Report.pdf`; state pages `…/{YYYY}State/?s={id}` (57 locations: 50 states, DC, 6 territories) |
| Access | Scripted access allowed (robots.txt permits /AnnualReport). Declared User-Agent, 2-second pause |
| Release detection | Conditional request for each year's PDF (ETag; IC3 answers 304 when unchanged). A year's 57 state pages are downloaded only when the year is new or its PDF changed. New years come from the reports page plus a direct check (2020's state folder exists but is not linked) |
| Correction detection | The state pages carry no ETag and their Last-Modified is always the current time, so content is the only reliable signal. Each weekly run re-reads the 57 pages of the year checked longest ago (every year is re-checked every 10 weeks; `--audit-all` re-reads all years) and compares the parsed figures with the published ones. A difference replaces that year's breakdowns (after the normal validation), and every changed value is kept with its old figure in `ic3_revisions`. The run then asks for review (`needs_review`, GitHub issue `radar-update`). Flags are never lifted automatically: check I12 reports a flag whose inconsistency has disappeared |
| Totals used | The per-location totals printed in each PDF's "Overall State Statistics" tables (count and losses). **Never** rebuilt from crime-type or age breakdowns |
| Units | **Victims** in 2016–2022 (tables headed "Victims"), **complaints** from 2023. Not a continuous series across 2022→2023 |
| Crime types | One crime type per complaint only from the 2024 report ("Each complaint will only have one crime type"). The 2018–2022 reports say "One complaint may have multiple crime types"; 2016, 2017 and 2023 state no rule. `reference/radar/ic3_year_rules.csv` records this per year, and sums of crime types are only offered for additive years |
| Descriptors | Rows after "Descriptors*" on the state pages (e.g. Virtual Currency/Cryptocurrency, Social Media, AI Related). They overlap crime types in every year and are stored with `label_kind = 'descriptor'` |
| Age | Optional for complainants: the age table covers only complaints that gave an age |
| Missing values | A location absent from a PDF table is stored as missing (NULL), never zero |
| Victims vs complaints | Kept as **separate measures** in the model (`reported_victims` 2016–2022, `reported_complaints` 2023+; likewise `victims`/`complaints` for crime types and age). For a year of the other unit they are empty (NULL), not zero, so no query can join the two into one series. The state pages call the column "Victim Count" in every year; from 2023 it is treated as complaints, as IC3's reports define the totals |
| Inconsistent records | `reference/radar/ic3_record_flags.csv` lists values that cannot be reconciled with IC3's published totals. They are **kept exactly as published** (for reproducibility) and marked `loss_comparable = false`; loss comparisons exclude them, while `…_as_published` measures still show them. Validation check I10 fails the build if a location's crime-type losses differ from its published loss by more than 5% in an additive year without a flag. Current flag: **Oregon 2024 losses** (crime types add up to $586.3M against a published $144.2M; status unresolved) |
| Labels | Kept exactly as published. Label changes between years are recorded by validation check I9 |

### 7.2 FTC Consumer Sentinel Network Data Book, editions 2021–2024

| | |
|---|---|
| Files | `reference/radar/ftc/csn-data-book-{YYYY}.zip` (official CSV archives; source URL, landing page and SHA-256 in `manifest.csv`) |
| Access | ftc.gov refuses scripted requests from the development machine (HTTP 403). The archives were retrieved once through a web fetcher, and the pipeline verifies their checksums. This was not a workaround of the block: no pipeline request imitates a browser. **Tested from GitHub Actions on 13 Dec 2026 (run 49159667767): every ftc.gov request was also refused with 403**, including robots.txt and the four ZIPs (`reference/radar/access_probe_2026-12-13.json`). Automated FTC downloads are therefore not possible with permitted access. These dated editions are the dataset; a new edition is added by hand (save the ZIP, add a `manifest.csv` row, rebuild). The weekly run still checks for a new edition page and records the refusal |
| Editions | 2021–2024. No 2025 Data Book is published (checked 13 Dec 2026). Each edition re-reports earlier years with late reports added: `is_latest_edition` marks the newest figure for each year, and validation check F2 records the revisions |
| Encoding | cp1252. Footnote marks († ‡ * §) are removed from labels and kept in `label_note` |
| Money | `loss_usd` with `loss_precision` = `exact` or `rounded_million` (values printed like "$2,089M") |
| Categories | **Not mutually exclusive**: "consumers can report more than one category or subcategory". The ranked list omits two catch-all categories (Unspecified Reports, Miscellaneous Reports), which explains the earlier "~4% unexplained". In 2024 all categories add up to 105.3% of reports. Shares are shown as "share of reports mentioning…" and are never summed |
| Report types | Fraud + Identity theft + Other exceeds the total by 0.1–1.2% each year (FTC: some categories "fall in both" types). Only the published total is used |
| Partial breakdowns | Payment method is known for about 1 in 6 fraud reports and age for under half. State tables give only each state's top ten categories; losses by category exist only for the top fraud categories nationally. These are separate one-way tables and **cannot be crossed** with each other |
| Overlap | Sentinel already contains reports from CFPB (26% of 2024 reports), BBB, IC3 (3%) and others, so FTC, IC3 and CFPB counts are shown side by side and never added |

### 7.3 Official warnings (daily)

| Source | Access | Status (13 Dec 2026) |
|---|---|---|
| FBI IC3 public service announcements | RSS `ic3.gov/PSA/RSS` daily; backfill reads `/PSA/Archive` and every yearly page `/PSA/{YYYY}` from 2000 (the Archive page links only 2020, but year pages exist back to 2003) | ✅ 428 announcements, May 2003 – Dec 2026. Checked against the PSA lists printed in the annual reports: 2023 25/25, 2024 26/27, 2025 37/37. The missing 2024 item (10 May 2024, "Foreign Terrorist Organizations… 2024 Pride Month") is listed in the report but not on IC3's 2024 page; it is not invented |
| SEC Investor.gov alerts and bulletins | Listing pages `…/news-alerts/alerts-bulletins?field_news_type_target_id={46,51}&page=N`; no personal email or sec.gov contact header needed | ❌ 403 from the development machine **and from GitHub Actions** (probe, 13 Dec 2026). Not automated; the parser is ready if access opens. The daily run records the refusal |
| FTC consumer alerts | RSS `consumer.ftc.gov/blog/gd-rss.xml` | ❌ 403 from the development machine **and from GitHub Actions** (RSS, English and Spanish pages). Not automated |

The archive (`docs/radar/alerts.parquet`) is deduplicated on (source, url), keeps `first_seen` and `found_via`
(daily or backfill), and never shrinks (check A3). A source that refuses or fails leaves the archive unchanged
and is reported in `radar_status.json`.

### 7.4 Shared classification and languages

* `reference/radar/scam_family_xwalk.csv` maps each IC3 crime type, FTC category and subcategory, and CFPB
  fraud type to a shared **scam family**, with a `match_quality` (exact, close, broad, partial, not_comparable).
  IC3 descriptors become **facets** (cryptocurrency, AI involvement, social media), not families. Phishing,
  extortion and ransomware are separate families. CFPB "scam" complaints map to "scam (type not specified)",
  because CFPB categories do not say which kind of scam it was. Families are for placing sources side by side;
  they never merge counts.
* `reference/radar/labels_i18n.csv` holds English and Spanish labels for families, facets, methods, measures,
  sources and caveats. Spanish terms taken from the FTC's Spanish site (consumidor.ftc.gov) are marked as such;
  the rest are FraudSignal translations that need review by a native speaker.
* `reference/radar/spanish_resources.csv` lists official Spanish-language warning and prevention resources, with
  what was verified and what was not (several sites refused automated checks).

### 7.5 Missing and incomparable values never appear as zero

* Stored tables keep a value that is absent from the source as NULL (for example the Northern Mariana Islands counts that
  IC3's 2017–2019 count tables omit).
* Every sum in `radar.malloy` is empty (null) unless at least one non-missing value contributes, and every ratio divides
  sums taken over the same rows. A real published 0 stays 0. Flagged values (`loss_comparable = false`) and the other
  unit's counts (victims vs complaints) come out empty, not $0 or 0.
* Tests Z1–Z3, G8 and G9 in `tests/test_radar.py` check this.

### 7.6 Automation and publication (active since 14 December 2026)

`.github/workflows/radar-update.yml` runs daily at 06:41 UTC (warnings) and on Mondays at 05:11 UTC (IC3 release check
and one year's state-page audit), once it is on main and the repository variable `FRAUDSIGNAL_RADAR=on` is set. It
commits only `docs/radar/**` and `reference/radar/http_state.json`, and only when a table or a release record changed.
The Monday run also commits its audit position. Before committing it waits while a CFPB update run is in progress,
then rebases on main and retries the push, so it never makes the weekly CFPB job's push fail. The two jobs never write
the same files. Redeploying the site needs a second switch, `FRAUDSIGNAL_RADAR_PUBLISH=on` (plus the existing
`FRAUDSIGNAL_AUTOMATION=on`), and goes through `deploy-pages.yml`, whose `pages` concurrency group runs one deploy
at a time. Failures and review requests open or update a GitHub issue labelled `radar-update`. Since Phase 9, new
annual data also rebuild and test the whole site through `site-build.yml`, as the CFPB update does; new warnings
only need a redeploy. Both switches were set on 14 December 2026 (see AUTOMATION.md).

FTC and Investor.gov cannot be automated (403 from every network tested). The FTC data are a dated historical set
(`radar_status.json` → `ftc_dataset`; label `caveat.ftc_dated`) and are updated by hand.

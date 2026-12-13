# FraudSignal — data source feasibility report

Investigation date: 13 December 2026. Scope: seven official sources considered for **Fraud Radar**
(scam types, places, warnings, prevention), **Corporate Intelligence** and the **Research Lab**.
Nothing was integrated, published, merged or committed. The website, CFPB pipeline, semantic model and private
research were not touched.

**How to read the evidence labels**

| Label | Meaning |
|---|---|
| ✅ **Confirmed** | A real file or response was retrieved during this study and its content checked. |
| ◐ **Documented** | The source's own pages say so, but it was not tested here. |
| ✖ **Not available** | Tested and refused, or the source states it does not exist. |

Supporting files in `sources/feasibility/`: `validate_samples.py` (parses and cross-checks the FTC files),
`ic3_state_sample.py` (fetches and parses one IC3 state page per year), `sample_ftc_databooks.txt`,
`sample_ic3_states.txt`. Raw downloads were kept outside the repository. These are study scripts only: nothing
has been implemented in the pipeline.

---

## 1. Ranked recommendation

| Rank | Source | Why | Access | Effort |
|---|---|---|---|---|
| **1** | **FBI IC3 annual state pages** | The **only source with scam type × state × victims × dollar loss**, for 2016–2025, plus losses by age group per state. | ✅ Scripted access works; robots.txt allows it; layout identical from 2016 to 2025 | Medium: HTML parsing, taxonomy changes over the years |
| **2** | **FTC Consumer Sentinel Data Book (CSV ZIP)** | The richest detail: about 100 scam subcategories, **losses by payment method, contact method and age**, state losses, 401 metro areas, 3-year subcategory history, report counts since 2001. | ✅ File retrieved and 11 consistency checks passed. ✖ ftc.gov refuses scripts from this machine | Low: once a year, small (121 KB) |
| **3** | **Warning feeds: IC3 PSAs + FTC consumer alerts** | "Emerging warnings" for Fraud Radar, straight from the agencies. | IC3: ✅ RSS works. FTC: ✅ RSS exists (read via the web fetcher), ✖ blocked to scripts here | Low |
| **4** | **SEC / investor.gov Investor Alerts and Bulletins** | Investment-scam warnings with SEC topic labels. | ✅ HTML listing parses; robots.txt allows it; ✖ no RSS. sec.gov needs a declared contact email | Low–medium |
| **5** | **FTC Do Not Call data** | Unwanted-call complaints by state, county, area code and topic. A channel, not a scam measure. | FY Data Book CSV ✅; daily CSV ◐ (blocked here); **API ✅ but unreliable** (malformed records, short history) | Medium |
| **6** | **FTC "Explore Data" dashboards (Tableau)** | Quarterly updates, but **FTC has switched off data download** on 13 of 15 workbooks. | ✖ Not a permitted data source. Link to it instead | — |

**Recommendation: integrate IC3 state data and the FTC Data Book first, as annual "Fraud Radar" layers, then add
the two warning feeds.** IC3 answers "what scams cost people in my state"; the Data Book answers "how are people
contacted and how do they pay", with national subcategories and age. Neither replaces the monthly CFPB series;
they sit beside it.

---

## 2. Source by source

### 2.1 FBI IC3 annual state statistics — rank 1

| Question | Finding | Evidence |
|---|---|---|
| Access method | HTML pages: `https://www.ic3.gov/AnnualReport/Reports/{YYYY}State/?s={id}`, where `s` is the value from the page's own state list (57 states and territories; Washington = 54). National reports: `.../Reports/{YYYY}_IC3Report.pdf`. No CSV or API found. | ✅ fetched 2025, 2024, 2021, 2019, 2016 for Washington |
| Coverage | State pages for 2016–2025. **2020 exists** (`2020State/` returns 200) although the index does not link it. National PDFs for 2015–2025. Further series: Elder Fraud state pages (2021, 2022, 2024, 2025), Cryptocurrency state pages (2023–2025), Under-17 (2025). | ✅ / ◐ for the extra series |
| Latest period | Calendar year 2025 | ✅ |
| Categories | 31 rows in 2025, e.g. Investment, BEC, Tech Support, Confidence/Romance, Government Impersonation, Non-payment/Non-Delivery, Employment, Extortion, Phishing/Spoofing, SIM Swap, plus **descriptors** (Cryptocurrency, Cryptocurrency Wallet, AI Related). The list changes over time (2016: "419/Overpayment", "Health Care Related"). | ✅ |
| Measures | Per crime type: **victim count, victim loss ($, exact)**, subject count, subject loss. Per age band: count and loss. | ✅ |
| Geography / demographics | State (plus DC and territories). Age bands: Under 20, 20–29 … 50–59, Over 60 in 2025; the bands differ in 2016. No contact or payment method. | ✅ |
| **Additivity** | *Corrected during Phase 8 (see the correction note at the end).* Additivity depends on the year. From the 2024 report IC3 states "each complaint will only have one crime type": Washington 2025 crime types (descriptors excluded) add up to 25,620 against the published total of 25,619. The 2018–2022 reports say "one complaint may have multiple crime types", and 2016, 2017 and 2023 do not say. **Descriptors overlap crime types in every year.** The earlier 31,004 figure wrongly included the descriptor rows. | ✅ measured |
| Permission | ic3.gov privacy page: "Site information may be distributed or copied", subject to 18 U.S.C. 701/709. Don't use the FBI seal or name in a way that implies endorsement. | ◐ read via the web fetcher |
| Automation | robots.txt disallows only `/assets`, `/css`, `/img`, `/Search` and forms. Scripted requests with a declared User-Agent got normal responses. Breakage risk: an HTML redesign. | ✅ |
| Maintenance / cost | Once a year (new year around April, ◐). First load about 570 small pages (57 × 10 years) at a 2-second pause, about 20 minutes; then 57 pages a year. Storage under 1 MB. | estimate |

**Sample (Washington, 2025, real):** Investment $207.3M (1,621 victims), Cryptocurrency Wallet $161.5M (2,894),
Cryptocurrency $101.6M (1,699), BEC $55.6M (669), Tech Support $46.5M (1,328). Over-60 example from Alabama 2025:
2,057 victims, $58.8M. Full parse in `sources/feasibility/sample_ic3_states.txt`.

### 2.2 FTC Consumer Sentinel Network Data Book (CSV) — rank 2

| Question | Finding | Evidence |
|---|---|---|
| Access method | ZIP of CSVs: `https://www.ftc.gov/system/files/ftc_gov/data/csn-data-book-2024-csv.zip` (121 KB, 130 files), plus a PDF. | ✅ retrieved through the web fetcher; ✖ direct scripted download refused (403/404 for any script, with or without a User-Agent) |
| Latest available | **Calendar 2024** (published March 2025). FTC has cited 2025 figures ($15.9B lost, 3 million fraud reports, in March 2026 testimony), but **no 2025 Data Book page or ZIP was found**. | ✅ 2024 / ✖ 2025 not located |
| History | Report counts 2001–2024 in one file; subcategories for 2022–2024; Data Book pages back to 2008. CSV ZIPs for earlier years were not checked. Sentinel purges reports older than five years, so past figures may differ from new ones. | ✅ / ◐ |
| Categories | 29 top-level categories; **99 subcategories in 2024** (e.g. Imposter Scams → Business 450,104; Government 265,975; Tech Support 69,221; Romance 59,490; Family & Friend 34,377). The subcategory file has 31 categories, not 29: the labels differ slightly between tables. | ✅ |
| Measures | Reports, % reporting a loss, total $ loss, median $ loss. **Losses by category only for the top 10 fraud categories nationally** (e.g. Investment $5,697M, median $9,196; Imposter $2,952M). Loss-amount bands. | ✅ |
| Contact methods | Email, phone, text, social media, website/apps, mail, online ad, other: reports, % with a loss, total and median loss. **Only 58% of fraud reports name one.** | ✅ adds up exactly to the stated 1,509,002 |
| Payment methods | 10 methods with reports and losses (bank transfer $2,089M; crypto $1,417M). **Only 18% of fraud reports name one.** Losses rounded to $M. | ✅ adds up exactly to 475,905 |
| Age | 8 bands with reports, losses, median and % with a loss. **45% of fraud reports give an age.** | ✅ adds up exactly to 1,177,005 |
| Geography | State: fraud reports, % with a loss, total and median loss (states cover **76%** of fraud reports). State × category: **top 10 categories per state only, counts only**. 401 metro areas (reports per 100k). No state × subcategory, no state × loss by type. | ✅ |
| Caveats (FTC) | "Based on unverified reports filed by consumers … not based on a consumer survey." | ◐ |
| Permission | ftc.gov Website Policy: most material is a U.S. Government work in the public domain (17 U.S.C. 105); attribution requested ("Source: United States Federal Trade Commission"). | ◐ read via the web fetcher |
| Automation | Not possible from this machine. Untested from GitHub's servers. **Reliable alternative:** download the ZIP by hand once a year, store it in `reference/` with a checksum, and let the pipeline parse and validate it. | — |
| Parsing | Presentation CSVs: title rows, footnotes, `$2,089M` text, percentages, an invalid-UTF-8 quote character. Parsing worked with one generic routine. | ✅ |

**Validation (11 checks, all pass):** see `sources/feasibility/sample_ftc_databooks.txt`. The 29 category shares add up to 89.0%; the
footnote attributes 7% to "Other Misc.". *Resolved in Phase 8:* the ranked list leaves out two catch-all categories that appear only in the detailed table (Unspecified Reports, 970,858, which includes Other Misc.; Miscellaneous Reports, 80,732). All categories together add up to 105.3% of reports because "consumers can report more than one category or subcategory". Category shares therefore overlap and are never summed.

### 2.3 FBI IC3 Public Service Announcements — rank 3a

- ✅ RSS 2.0 at `https://www.ic3.gov/PSA/RSS`: **5 latest items only**, each with title, link, date and ID; no summary, no category. Latest: "Investment Fraud Scheme Involving Cryptocurrency and Travel to Europe" (1 Dec 2026).
- ◐ A yearly archive exists (`/PSA/2021` … `/PSA/2026`); some PSAs link STIX JSON threat files.
- A weekly check is enough to catch every item. FraudSignal would need its own topic tags (e.g. a hand-reviewed mapping to the common classification below). Some PSAs are about cyber threats to organizations, not consumer scams, so they need filtering.

### 2.4 FTC Consumer Alerts — rank 3b

- ✅ Feed exists: `https://www.consumer.ftc.gov/blog/gd-rss.xml` ("CFG Blog"). It has 10 items with title, description, author and date, and **no categories**; its dates are not in standard RSS format. Read via the web fetcher; **✖ refused to scripts from this machine.**
- ◐ The listing page has 1,447 alerts, filterable by topic, with topic labels shown on the page.
- Also ✅ `https://www.ftc.gov/feeds/data-spotlight.xml` (FTC "Data Spotlight" analyses), which is in oldest-first order.
- Automation depends on whether GitHub's servers are allowed. **Fallback: link to the FTC alerts page rather than ingest it.**

### 2.5 SEC Investor Alerts and Bulletins — rank 4

- ✅ `investor.gov` alerts listing parses: about 20 items per page, at least 5 pages, with category filters (e.g. "Investment Fraud and Scams", "Enforcement"). Latest: "Pump and Dump Schemes Fueled by Relationship Investment Scams". robots.txt allows these pages.
- ✖ **No RSS feed for alerts** (SEC's RSS page lists press releases, litigation releases, trading suspensions and administrative proceedings, but not investor alerts).
- ✖ `sec.gov` refused our requests: SEC requires automated clients to declare a **company name and contact email** in the User-Agent, with at most 10 requests per second. **This needs a project contact address, not the personal email.** Your decision.
- Reuse: "All Government-created content on sec.gov … [is] free to access and reuse" (◐).
- Also relevant to Corporate Intelligence: ◐ SEC litigation-release and trading-suspension RSS feeds.

### 2.6 FTC Do Not Call data — rank 5

| Route | Finding |
|---|---|
| **FY Data Book ZIP** | ✅ (FY2025, 92 KB): state × topic (573 rows), state × call type, state per 100k, a 5-year state series, and **state × county × area code** files. Fiscal year (Oct–Sep), not calendar year. |
| **Daily CSV** `…/DNC_Complaint_Numbers_YYYY-MM-DD.csv` | ◐ Documented as updated each weekday, with about one month of files listed; header confirmed via the web fetcher (caller number, dates, city, state, area code, subject, robocall). ✖ Blocked to scripts from this machine. |
| **API** `api.ftc.gov/v0/dnc-complaints` | ✅ responds, but: (a) **malformed records**, e.g. a date in the phone-number field and company names in the state field, or a whole CSV line in one field; (b) **no records for January 2020**, and the oldest record found is from 2025; (c) the "record-total" field returns a stray record instead of a count; (d) `DEMO_KEY` allows 10 requests an hour (the header showed 10; the docs say 30), and a free key requires email sign-up. |
| Relevance | A **contact channel** (unwanted calls), not losses. Useful as one Fraud Radar layer, e.g. "impostor calls reported in your area code". Individual records include caller phone numbers: **publish aggregates only**. |

### 2.7 FTC Explore Data (Tableau Public) — rank 6, not a data source

- ✅ 15 FTC workbooks (Fraud Reports, Fraud and ID Theft Maps, Age and Fraud, Do Not Call, …), last refreshed **2026-07-28**.
- ✅ **`allowDataAccess: false` on 13 of 15**: FTC has deliberately disabled downloads; the CSV export returns an error. Only "Do Not Call Complaints" and "Data Guide" allow downloads.
- **Do not extract data from the disabled workbooks.** That would bypass the owner's explicit setting. Link to them instead.

---

## 3. How the sources fit together without double-counting

**Confirmed overlap (from FTC's own contributor table, 2024):**

| Contributor to FTC Sentinel | Reports | Share of Sentinel |
|---|---|---|
| **Consumer Financial Protection Bureau** | 1,684,949 | **26.0%** |
| Better Business Bureau | 1,073,372 | 16.6% |
| **Internet Crime Complaint Center (IC3)** | 195,395 | **3.0%** |

So **FTC Sentinel already contains most CFPB complaints, including those in FraudSignal's current data, and some
IC3 complaints.** Adding Sentinel, CFPB and IC3 counts together would count many of the same complaints two or
three times.

**Rules for integration**

1. **Never add across sources.** Show sources side by side, each labelled ("FTC: … · FBI IC3: … · CFPB: …"), never a combined total.
2. **Never sum IC3 crime types or descriptors**; use the source's own stated totals.
3. **Keep each source's period:** CFPB monthly; IC3 and FTC Sentinel calendar year; DNC fiscal year (Oct–Sep). Compare like with like.
4. **Keep partial breakdowns visible:** "Of the 18% of FTC fraud reports that named a payment method …".
5. **Different units:** FTC counts reports, IC3 counts victims and complaints, CFPB counts complaints about companies. State this on every chart.
6. **Revisions:** Sentinel purges after five years and IC3 categories change between years. Store each annual release as published (by release year), as the CFPB pipeline does with snapshots.

## 4. A documented common classification (proposal)

Keep every source's **original label** in the data (`source`, `source_category`, `source_subcategory`) and add one
FraudSignal field, `scam_family`, through a **hand-reviewed crosswalk file** (`reference/scam_family_xwalk.csv`, the
same approach as `company_xwalk.csv`). Mappings are many-to-one, marked `exact` / `broader` / `partial`, and
reasoned in a notes column. Payment and contact methods stay **separate facets**, not types; for example, IC3's
"Cryptocurrency" descriptor is a payment facet.

| scam_family | FTC Sentinel (subcategory) | FBI IC3 (crime type) | CFPB / FraudSignal today |
|---|---|---|---|
| Impersonation | Government / Business / Family & Friend Imposters | Government Impersonation | `impersonation` |
| Investment | Investment Related | Investment | `scam` (partial) |
| Romance / relationship | Romance Scams | Confidence/Romance | `scam` (partial) |
| Tech support | Tech Support Scams | Tech Support | — |
| Shopping / non-delivery | Online Shopping | Non-payment/Non-Delivery | `scam` (partial) |
| Jobs / business opportunity | Business and Job Opportunities | Employment | — |
| Prizes / lottery | Prizes, Sweepstakes and Lotteries | Lottery/Sweepstakes/Inheritance | — |
| Identity theft | Identity Theft (all types) | Identity Theft | `identity_theft`, `new_account_fraud` |
| Account takeover / unauthorized use | (Credit Cards, Banks and Lenders, partial) | Credit Card/Check Fraud, SIM Swap | `unauthorized_transaction` |
| Business email compromise | — | BEC | — |
| Extortion / phishing | Privacy, Data Security, Cyber Threats (partial) | Extortion, Phishing/Spoofing, Ransomware | — |
| Other | everything else, kept as is | everything else | — |

The table shows the design; the real crosswalk would cover every label in every year and be reviewed before use.
"Investment" and "Romance" can't be told apart within CFPB's broad `scam` class, so that mapping stays partial.

## 5. Confirmed vs theoretical — summary

| Claim | Status |
|---|---|
| IC3 state pages can be fetched and parsed automatically, 2016–2025 | ✅ |
| FTC Data Book 2024 CSV contents and internal consistency | ✅ (11/11 checks) |
| FTC Data Book can be downloaded automatically | ✖ from this machine; untested from GitHub's servers |
| FTC 2025 Data Book CSV | ✖ not found |
| IC3 PSA RSS | ✅ (5 items, titles only) |
| FTC consumer-alert RSS | ✅ exists; ✖ scripts blocked here |
| investor.gov alerts listing | ✅ (HTML only) |
| sec.gov automated access | ✖ until a contact email is declared |
| DNC API | ✅ responds; ✖ data quality not acceptable without heavy cleaning |
| DNC daily CSV | ◐ documented; ✖ blocked here |
| FTC Tableau data | ✖ downloads disabled by FTC |
| Redistribution of aggregates: FTC, SEC, FBI | ◐ public-domain / "may be distributed" statements read; FBI seal and name may not imply endorsement |

## 6. Technical limitations (consolidated)

| Area | Limitation | Consequence / mitigation |
|---|---|---|
| **ftc.gov access** | Every ftc.gov and consumer.ftc.gov URL (data files, RSS feeds, even `robots.txt`) returned 403/404 to scripted requests from this machine, with or without a declared User-Agent. The same files opened normally through a web fetcher. | Automated FTC downloads are **not confirmed**; behaviour from GitHub's servers is untested. Plan for a once-a-year manual download into `reference/` with checksum and automated validation. Do not imitate a browser to get around the block. |
| **FTC Tableau dashboards** | `allowDataAccess: false` on 13 of 15 workbooks; CSV export returns an error. | Not a data source. Link to the dashboards only. |
| **FTC Data Book timeliness** | Annual, calendar year; latest file found is 2024 (published March 2025). No 2025 file found as of 13 Dec 2026. | Up to ~2 years of lag; state the period on every chart. |
| **FTC Data Book format** | Presentation-style CSVs: title rows, footnotes, `$…M` text, percentages, an invalid-UTF-8 character; labels differ slightly between tables (29 vs 31 categories). | A tolerant parser plus validation against stated totals (built and tested in the study). |
| **FTC Data Book coverage** | Payment method named in 18% of fraud reports, age in 45%, U.S. state in 76%; losses by category only for the national top 10; state × category only for each state's top 10, counts only; no state × subcategory. | Always show the share that is covered; don't present partial breakdowns as totals. |
| **FTC category shares** | 29 ranked categories = 89.0%; with the two unranked catch-all categories, all categories = 105.3% (one report can name several). *Resolved in Phase 8.* | Present as "share of reports mentioning…"; never sum to 100%. |
| **IC3 format** | HTML tables only (two side-by-side column pairs); no CSV or API. National figures only in PDF. | HTML parser (built and tested); breaks if the site is redesigned, so schema checks are needed. |
| **IC3 additivity** | *Corrected in Phase 8:* crime types add up only in 2024–2025 (one type per complaint); in 2018–2022 they overlap, and in 2016, 2017 and 2023 the rule is not stated. Descriptors always overlap. The age table covers only complaints that gave an age. | Use the published state totals; sum crime types only in additive years; never add descriptors. |
| **IC3 consistency over time** | Categories and age bands change between years (e.g. 2016 "419/Overpayment"). 2020 state page exists but isn't linked from the index. | A year-by-year crosswalk; don't build trends across changed definitions. |
| **IC3 PSA feed** | Only the 5 latest items; title, link and date, no summary or category; includes cyber alerts aimed at organizations. | Check at least weekly; topics must be tagged by hand. |
| **FTC consumer-alert feed** | No categories; non-standard date format; blocked to scripts here. | Fall back to linking to the FTC alerts page. |
| **SEC** | No RSS feed for investor alerts; sec.gov requires a declared company name and contact email (max 10 requests/second). investor.gov listing is HTML only. | Needs a project contact email (not the personal one), or use investor.gov only. |
| **DNC API** | Malformed records (fields shifted, whole CSV lines in one field), broken record-total field, no history before ~2025, `DEMO_KEY` limited to 10–30 requests/hour; a free key needs email sign-up. | Use the FY Data Book files instead. Raw records include caller phone numbers: aggregates only. |
| **DNC period** | Fiscal year (Oct–Sep). | Don't mix with calendar-year sources. |
| **Overlap across sources** | CFPB = 26% of FTC Sentinel reports (2024), IC3 = 3%. | Never add counts across sources; show them side by side. |
| **Revisions** | Sentinel purges reports after five years. | Store each release as published. |
| **Licensing** | Public-domain / reuse statements found for FTC, SEC and FBI content, read via the web fetcher; FBI seal and name must not imply endorsement. | Attribute every source; no FBI/FTC logos. |

## 7. Decisions needed from you

1. **Start with IC3 state data and the FTC Data Book?** (Recommended.)
2. **FTC files:** accept a **once-a-year manual download** into `reference/` (with automated validation), given that ftc.gov blocks scripts from here?
3. **SEC access:** provide or create a **project contact email** for the SEC User-Agent, or skip sec.gov and use investor.gov only?
4. **Do Not Call:** include as a later, low-priority layer (FY Data Book only), or leave it out?

## Sources consulted

- FBI IC3 annual reports and state pages: https://www.ic3.gov/AnnualReport/Reports ; https://www.ic3.gov/AnnualReport/Reports/2025State/ ; PSA feed https://www.ic3.gov/PSA/RSS ; privacy and reuse https://www.ic3.gov/Home/Privacy
- FTC Data Book 2024: https://www.ftc.gov/reports/consumer-sentinel-network-data-book-2024 ; CSV ZIP https://www.ftc.gov/system/files/ftc_gov/data/csn-data-book-2024-csv.zip
- FTC 2025 figures: [FTC testimony to the Joint Economic Committee, March 2026](https://www.ftc.gov/news-events/news/press-releases/2026/03/ftc-testifies-joint-economic-committee-agencys-efforts-combat-fraud); [Protecting Older Consumers 2025–2026](https://www.ftc.gov/system/files/ftc_gov/pdf/2026-older-adults-report-10192026.pdf); [2024 press release](https://www.ftc.gov/news-events/news/press-releases/2025/03/new-ftc-data-show-big-jump-reported-losses-fraud-125-billion-2024)
- FTC Do Not Call: https://www.ftc.gov/site-information/open-government/data-sets/do-not-call-data ; API docs https://www.ftc.gov/developer/api/v0/endpoints/do-not-call-dnc-reported-calls-data-api ; FY2025 Data Book https://www.ftc.gov/reports/national-do-not-call-registry-data-book-fiscal-year-2025
- FTC feeds and policy: https://www.ftc.gov/news-events/stay-connected/ftc-rss-feeds ; https://www.ftc.gov/site-information/website-policy ; https://consumer.ftc.gov/consumer-alerts
- FTC Tableau workbooks: https://public.tableau.com/app/profile/federal.trade.commission/vizzes
- SEC: https://www.sec.gov/about/webmaster-frequently-asked-questions#developers ; https://www.sec.gov/about/rss-feeds ; investor alerts https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins
- api.data.gov limits: https://api.data.gov/docs/developer-manual/

---

## Correction note (added 13 December 2026, during Phase 8)

Two statements in the first version of this report were wrong and have been corrected above:

1. **"IC3 crime types can't be summed."** This is only partly true. IC3's rule changed over time. The 2024 and 2025 reports say each complaint has one crime type. Washington 2025's crime types add up to 25,620, against a published total of 25,619. The 2018–2022 reports say one complaint may have several crime types, so their sums overstate the total. 2016, 2017 and 2023 do not state a rule. The earlier Washington figure of 31,004 wrongly included the descriptor rows. Descriptors overlap crime types in every year.
2. **"~4% of FTC category shares unexplained."** This is now explained. Two catch-all categories are left out of the ranked list, and categories overlap (all categories add up to 105.3% of reports in 2024). Details are in PHASE8_SUMMARY.md.

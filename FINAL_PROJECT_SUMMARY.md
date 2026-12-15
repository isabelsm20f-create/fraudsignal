# FraudSignal: final project summary

MSBA-604 final project, Option 2 (Dr. Olsen), Gonzaga University. Independent research project by Isabel Sanz
Möller. Status on 14 December 2026.

## 1. Purpose and audience

Each year Americans tell U.S. agencies about millions of scams, unauthorized transactions and identity thefts.
Those reports are public, but they are spread across agencies, formats and definitions. FraudSignal brings
three of them together in one site, in English and Spanish. It shows what each one says without mixing them.

| Area | Audience | Questions it answers |
|---|---|---|
| **Fraud Radar** | The public, including Spanish speakers | Which scams are people reporting? What is happening in my state? What has the FBI warned about lately? What should I do if it happened to me? |
| **Corporate Intelligence** | Analysts, journalists, risk teams | Which banks and payment companies show unusual fraud-complaint activity? How do institutions compare? What happened around enforcement actions? |
| **Research Lab** | Researchers, reviewers, instructors | How are complaints changing nationally? How is everything measured, and with what limits? |

Two principles apply throughout:

- **Allegations, not verified fraud.** None of the agencies checks each report before counting it.
- **Side by side, never added.** The FBI, FTC and CFPB count different things.

## 2. Data sources and coverage

| Source | Coverage | Updates |
|---|---|---|
| CFPB Consumer Complaint Database | 19.8 million complaints, December 2011 – 12 December 2026 (snapshot of 12 Dec 2026). Analysis from January 2018 to the last complete month (October 2026) | Weekly, automatic (active) |
| FBI IC3 Internet Crime Reports (state tables) | 2016–2025, 50 states, DC and 6 territories (57 places); crime types, age, losses | Annual; automatic (weekly release check) |
| FBI IC3 public service announcements | 428 announcements, May 2003 – 5 December 2026 | Daily; automatic |
| FTC Consumer Sentinel Network Data Book | National figures 2001–2024 (2024 edition); state figures 2021–2024 | Annual, manual (ftc.gov refuses scripted downloads) |
| U.S. Census population estimates | States, DC and Puerto Rico, 2010–2025 | Annual, manual |
| Company crosswalk (SEC EDGAR verified) | 14 banks and payment companies, 17 CFPB company names | Manual |
| CFPB enforcement actions | 12 actions naming a tracked company, 2018–2025, dates checked on each action page | Manual |
| FactSet (Gonzaga academic licence), Kenneth French data | Monthly returns for the stock-return test | Manual, **local and private only** |

Only aggregated tables are published (42 small Parquet files). Details are in [DATA_SOURCES.md](DATA_SOURCES.md).

## 3. Technical architecture

```
Official sources ──► Python + DuckDB pipelines ──► validated Parquet (docs/, docs/radar/)
   CFPB bulk file (weekly)     pipeline/*.py (26 checks)
   FBI IC3, FTC, warnings      pipeline/radar/*.py (100+ checks)
                                         │
                                         ▼
                      Malloy semantic models (fraudsignal.malloy, radar.malloy, givens.malloy)
                                         │   82 named queries in dashboards/*.malloy and site/pages/home.malloy
                     ┌───────────────────┴────────────────────┐
                     ▼                                        ▼
       Build time: site/prerender.mjs runs         In the browser: DuckDB-WASM runs the
       every filter-free query (native DuckDB)     queries that depend on a reader's filters
                     └───────────────────┬────────────────────┘
                                         ▼
             malloyyo bundle + React pages (dashboards/*.jsx), static Home and Help (site/pages)
             English/Spanish text (i18n/), self-hosted fonts and DuckDB engine, no CDN
                                         ▼
                         docs/ ──► GitHub Pages (deploy-pages.yml)
```

- **11 pages** in three areas, plus redirects for 7 older addresses:
  - Home, Help;
  - Scams, States, Warnings;
  - Corporate, Compare, Case studies;
  - Research, National trends, Methods.
- **Interactive maps and interconnected dashboards:**
  - The U.S. map on States switches between four measures: FBI complaints, FBI losses, FTC reports and CFPB
    complaints.
  - Choosing a state links to its crime types on Scams.
  - Trend cards link to the institution on Compare or the state on States.
  - The Corporate grid and table select a company.
  - Filters and selections are kept in the page address.
- **Speed:** pages show build-time results without downloading the 8 MB database engine. On National trends,
  the filtered long-run explorer loads the engine only when the reader scrolls to it.
- **Languages:**
  - Every page is in English and Spanish, with numbers and dates in es-US format.
  - The language follows `?lang=`, then the saved choice, then the browser language.
  - Official names, tickers, Malloy code and FBI titles stay as published and are marked English.

## 4. Semantic models

The full beginner-friendly guide is [SEMANTIC_MODEL_GUIDE.md](SEMANTIC_MODEL_GUIDE.md).

| | CFPB model | Fraud Radar model |
|---|---|---|
| Sources | 12 (snapshot, issuers, national trends, state rates, population rates, company indicators, products, event windows, enforcement actions, taxonomy) | 19 (FBI states, crime types, age; FTC reports, categories, payment, contact, age, states; side-by-side; warnings; lookups) |
| Joins | population (rates), issuer names and peers, snapshot (windows), raw counts (internal) | year rules, population, scam-family crosswalk, FTC↔FBI side by side |
| Agent rules (`#(agent)`) | 13 | 11 |
| Access modifiers | `internal join_one: counts` (raw counts behind the documented measures) | `internal` technical join keys (`pop_key`, `xwalk_key`, `ftc_year_key`) |
| Givens | `YEAR_RANGE`, `PRODUCT_GROUP`, `CHANNEL`, `STATE`, `ISSUER`, `INCLUDE_BUREAUS` | (page view state) |

**Every analytical figure on the site comes from a named Malloy query.** Each chart has a "Show the Malloy
query" button. Two caveats:

- A few sentences and cards combine the rows those queries return: the Corporate "In short" sentence, the
  National trends rise/fall checks and the Compare "Key differences". The trend rules are tested against an
  independent SQL implementation.
- The newest-warnings list and the data status line read two validated JSON exports, so warnings can appear
  between rebuilds. The Warnings page falls back to its Malloy query.

**Phase 9 audit changes:**

- 50 Radar fields gained descriptions.
- Four agent rules were added: three for the partial-detail FTC tables and one for FTC state rates.
- The access modifiers above were added. Querying the hidden fields directly now fails; the documented
  measures still answer.
- Two page models were merged.
- The Methods page model now also reports the FBI and FTC coverage from the data.

## 5. Automated workflows

Full details: [AUTOMATION.md](AUTOMATION.md).

| Workflow | Status |
|---|---|
| `update-data.yml`: weekly CFPB download, validation, rebuild, tests, commit, deploy, issue on failure | **Active** since 13 Dec 2026 |
| `deploy-pages.yml`: safety check, then deploy `docs/` | **Active** |
| `radar-update.yml`: daily FBI warnings (redeploy only); weekly FBI/FTC release check (validated commit, then rebuild) | Active since 14 Dec 2026 |
| `site-build.yml` (new): shared rebuild from the latest main, all tests and the browser check, commit, deploy | Active (called by the Radar workflow) |

- **Overlapping runs:** the CFPB job and the shared rebuild share one queue (`fraudsignal-site`).
- **Failures:** a failed download, validation, build or test publishes nothing, and the previous site stays
  online.
- **Rollback:** `git revert` the data or rebuild commit and push. The push redeploys the previous site.

## 6. Hosting and deployment

- **Hosting:** GitHub Pages, deployed by GitHub Actions from `docs/`, at
  https://isabelsm20f-create.github.io/fraudsignal/.
- **No external services at run time:** the site is static and self-hosts its fonts, the DuckDB engine and the
  three DuckDB extensions the engine needs (official signed binaries with their licence texts,
  `site/vendor/duckdb-extensions/`). The only outside request is the Cloudflare analytics beacon.
- **Private material:** a private preview build (`npm run build:private`, kept in the git-ignored
  `data_private/`) is the only place the licensed market results can appear. A public-safety test checks
  this, and so does an isolation guard in every workflow.
- **Visitor analytics:** Cloudflare Web Analytics (free plan) has been **active since 14 December 2026**. It never
  measures the help page, never counts filter changes, and test runs never count as visits. The privacy notice in English and Spanish is in Methods → Privacy. See [ANALYTICS.md](ANALYTICS.md).

## 7. Major challenges and solutions

| Challenge | Solution |
|---|---|
| The CFPB bulk file is a 6 GB CSV, and the computer has little free disk | Stream it from the zip into DuckDB without extracting it; delete raw files only after validation passes |
| CFPB labels changed in 2017 and 2023 | A reviewed taxonomy of 29 rules, analysis from 2018, the 2023 change bridged and validated |
| Complaints are not verified fraud | Three separate, descriptive indicators against each company's own history and peers; never a composite score; wording reviewed on every page |
| Capital One acquired Discover | Pro-forma baselines from April 2026; Discover's earlier complaints are not counted under Capital One |
| The FBI switched from counting victims to complaints in 2023 | Separate, unconnected series with a labelled break; a model guard prevents comparing them |
| Some FBI values are inconsistent (Oregon 2024) | Kept as published, flagged, shown as missing (never $0); a test fails if the flag is removed |
| The three agencies overlap: FTC Sentinel includes CFPB and IC3 reports | No measure adds them; tested in `test_radar.py` (G3) |
| ftc.gov and sec.gov refuse scripted requests, from GitHub Actions as well | No browser imitation. The FTC Data Book is added by hand with checksums; the refusals are recorded and documented |
| The 8 MB database engine is slow on phones | Build-time results for every filter-free query; the engine loads only for filters |
| A tester's network blocked `extensions.duckdb.org`, so pages that run live queries never loaded | The DuckDB extensions are served by the site itself (hash-checked at build); failures show a bilingual message with **Try again** and never a stand-in figure; the browser tests run with that host blocked |
| Workflow pushes do not trigger a Pages build | Deployment via `deploy-pages.yml`, called by the update workflows |
| Two update workflows could overwrite each other's site | A shared rebuild queue, rebuilds from the latest main, and commit guards, tested by replay in a throwaway repository |
| The FactSet licence does not clearly allow publication | The test runs locally, results stay in the private preview, and the repository and deployment are checked by tests |
| Bilingual site without machine translation at run time | Central EN/ES dictionaries, data labels joined in Malloy, a browser test that scans Spanish pages for English left behind |

## 8. Validation results (14 December 2026, `main`, the live site)

| Suite | Result |
|---|---|
| Model: Malloy queries vs independent SQL (`test_model.py`) | 42/42 |
| Fraud Radar: parsers, values, guard rails (`test_radar.py`) | 31/31 |
| CFPB update: validation, failures, rollback (`test_update.py`) | 18/18 |
| Automation: workflow rules, git replay, Radar failure modes (`test_workflows.py`) | 26/26 |
| Trend rules (`test_trends.mjs`) | 19/19 |
| Build-time results, redirects, self-hosted DuckDB extensions (`test_prerender.py`) | 31/31 |
| Languages (`test_i18n.py`) | 15/15 |
| Images (`test_images.py`) | 11/11 |
| Analytics switch (`test_analytics.mjs`) | 7/7 |
| User-testing analysis script, on synthetic data only (`test_user_testing.py`) | 7/7 |
| Market test code (`test_market.py`) | 15/15 |
| Public safety: no private data, results or credentials (`check_public_safety.py`) | 20/20 |
| Malloy lint (every page's model compiles and runs) | 9 pages OK |
| Browser (`browser_check.mjs`): every page, EN/ES, desktop and mobile, axe WCAG 2.1 AA, reduced motion, print, animation failure, maps, filters, redirects, no overlaps at 5 widths, the whole run with `extensions.duckdb.org` blocked, and failure states when the engine or its extensions are unavailable | 467/467 |
| Official links (HTTP check, 39 links) | 30 answer; 9 FTC/SEC pages refuse automated checks (403) and need a manual click-check |

## 9. Known limitations

- **What the data measure.** Complaints and reports are self-selected and unverified, and they are shaped by
  publicity and by how easy it is to report. They measure reporting, not the incidence of fraud.
- **Data revisions.** The CFPB database is not a point-in-time archive, so past months can change slightly
  with each weekly snapshot.
- **Annual sources.**
  - FBI and FTC figures are annual.
  - National FBI figures are the sum of the published state figures.
  - FTC detail tables (payment, contact, age) cover only reports that gave that detail.
- **Company indicators.**
  - They cover 14 companies.
  - A fixed threshold means some flags occur by chance.
  - The enforcement-timing analysis covers few events and is not a statistical test.
- **Stock-return test.** Results are withheld pending licence review.
- **Manual sources.** The FTC Data Book, Census estimates, the company crosswalk and enforcement actions need
  manual updates. The Fraud Radar automation has been active since 14 December 2026.
- **Spanish.** The Spanish text is machine-assisted and should be reviewed by a native speaker.
- **Unverified links.** Nine official FTC/SEC links could not be verified by script.
- **Engine updates.** The DuckDB extensions are pinned to the engine version; upgrading the engine means
  replacing them by hand (the build stops until this is done; steps in `site/vendor/duckdb-extensions/README.md`).

## 10. User testing and feedback

**Independent tester (14 December 2026).** One independent tester reviewed the live site and sent a detailed
written report. Full log: [user_testing/FEEDBACK_LOG.md](user_testing/FEEDBACK_LOG.md).

- **What worked:** all 11 pages loaded with correct titles and clear headings; the state lookup and the map worked;
  charts gave sources and showed their queries; reported vs verified fraud was clear; the agencies' datasets were
  kept separate; the FBI's switch from victims to complaints was documented.
- **Problems found and changed:**
  - Corporate and the Scams state view stayed on "Loading…" on a network that blocks `extensions.duckdb.org`. The
    extensions are now served by the site; load failures show a bilingual message with **Try again** and no
    stand-in figures.
  - A Scams chart title read ": reported losses and counts". Fixed.
  - The Spanish homepage now shows "Investment (Inversión)".
  - Content stays visible if the scroll animations fail, when printing or exporting to PDF, and with reduced motion.
- **Verification:** see §8 and the log.

**Questionnaire:** open; no responses analysed yet. Nothing below is invented.

**Method:**
- An anonymous bilingual Google Form, about 4 minutes, built by `user_testing/create_form.gs` (Google Apps Script).
  Its responses go to a Google Sheet with a Summary tab.
- It covers five navigation tasks, five ratings (navigation, visual design, charts, usefulness, trust), the phone
  experience, the quality of the Spanish, an overall rating and three optional comment boxes.
- No name, email or sign-in is collected, and testers are asked not to describe real fraud.
- `user_testing/analyze_responses.py` turns the downloaded responses into
  `validation/user_testing_summary.md`, which holds aggregates only. Comments stay in the git-ignored
  `data_private/`.

**Questionnaire results:** to be added from `validation/user_testing_summary.md` once responses exist.

| Tester (role, language) | Date | Device | Tasks attempted | What worked | Problems found | Change made |
|---|---|---|---|---|---|---|
| | | | | | | |

Suggested tasks for testers:
1. Find how many fraud complaints the FBI recorded in your state last year.
2. Find out what to do if you sent money to a scammer.
3. Compare two banks.
4. Switch the site to Spanish.
5. Find the newest FBI warning.
6. Explain in your own words what a "flag" means.

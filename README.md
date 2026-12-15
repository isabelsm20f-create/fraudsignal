# FraudSignal: fraud reports, made visible

FraudSignal brings together what Americans report about fraud to three U.S. agencies and shows it in plain
English and Spanish. Every page is built from Malloy semantic models.

- **Fraud Radar** (for the public):
  - which scams people report to the FBI (IC3) and the FTC;
  - what is happening in each state, on an interactive map;
  - the latest FBI warnings;
  - a guide to protecting yourself and reporting fraud.
- **Corporate Intelligence** (for analysts):
  - three separate indicators of unusual fraud-complaint activity at 14 banks and payment companies, from
    weekly CFPB complaints;
  - a side-by-side comparison of up to four institutions;
  - complaint activity around CFPB enforcement actions.
- **Research Lab** (for researchers and reviewers):
  - national trends, with the recent rises and falls and a long-run explorer since 2018;
  - case studies;
  - the methods, sources and data status.

> **Important:** complaints and reports are *allegations* that agencies record without verifying each one,
> not confirmed fraud. The FBI, FTC and CFPB count different things, so their numbers are shown side by
> side and never added together. Nothing on this site is investment advice.

**Live site:** https://isabelsm20f-create.github.io/fraudsignal/ (published from `main`; the site described here
is the live version).

> **Stock-return test:** specified in advance and run locally on licensed FactSet data. Its results are
> **pending licence review**. No stock prices, returns or results derived from them are in this repository or
> on the site.

MSBA-604 final project (Gonzaga University, Option 2), built with Python, DuckDB and Malloy, and hosted on
GitHub Pages.

| Document | What it covers |
|---|---|
| [FINAL_PROJECT_SUMMARY.md](FINAL_PROJECT_SUMMARY.md) | The submission summary: purpose, data, architecture, validation, limitations |
| [SEMANTIC_MODEL_GUIDE.md](SEMANTIC_MODEL_GUIDE.md) | The Malloy models in beginner-friendly language |
| [AUTOMATION.md](AUTOMATION.md) | Which sources update automatically, the workflows, failure handling and rollback |
| [ANALYTICS.md](ANALYTICS.md) | Cloudflare Web Analytics (active; the help page is never measured) and its bilingual privacy notice |
| [DATA_SOURCES.md](DATA_SOURCES.md), [data_dictionary.md](data_dictionary.md) | Every source, licence, coverage and column |

## Status

| Phase | Status |
|---|---|
| 1–4 · CFPB data, pipeline, Malloy model, first site | ✅ Done |
| 5 · Market analysis (specified in advance) | Run locally on licensed data; results pending licence review ([market/README.md](market/README.md)) |
| 6 · Automated weekly CFPB update | ✅ Active on `main` |
| 7 · Consumer redesign (Compare, States, Trends, Report) | ✅ Merged into Phase 9 |
| 8 · Fraud Radar data: FBI IC3, FTC Consumer Sentinel, FBI warnings | ✅ Data and workflows live; Radar automation active since 14 Dec 2026 |
| 9 · Three-area redesign, full English/Spanish, shared site build | ✅ Live on `main` since 14 Dec 2026 |
| Visitor analytics (Cloudflare Web Analytics, free, cookie-free) | ✅ Active since 14 Dec 2026; the help page is never measured ([ANALYTICS.md](ANALYTICS.md)) |
| User testing | First independent tester's feedback received and acted on, 14 Dec 2026 ([user_testing/FEEDBACK_LOG.md](user_testing/FEEDBACK_LOG.md)); questionnaire open for more responses |

## Repository layout

```
pipeline/     Python + DuckDB data preparation (numbered steps; run_all.sh runs them in order)
reference/    hand-curated, reviewed lookup tables (fraud taxonomy, company crosswalk, events)
docs/         published Parquet outputs (< 1 MB) + the bundled static site (GitHub Pages root)
validation/   validation and test reports (data, model, Radar, browser)
storage.malloy, fraudsignal.malloy, givens.malloy, index.malloy
              CFPB semantic model: storage → model → filter controls → exported surface
radar_storage.malloy, radar.malloy, radar_index.malloy
              Fraud Radar semantic model (FBI IC3, FTC, official warnings)
dashboards/   one .malloy file (queries) + .jsx file (layout) per page; shared code in dashboards/_lib/
site/         static Home and Help pages, build steps (prerender, images, postbuild), fonts, images
i18n/         English and Spanish text (en.json, es.json)
market/       market-analysis code (runs locally only; licensed inputs and results are never committed)
.github/      CFPB weekly update, Radar update, shared site build, Pages deployment (see AUTOMATION.md)
tests/        model, Radar, update, workflow, i18n, image, analytics, safety and browser tests
data_raw/     temporary downloads; gitignored and deleted after validation
```

## Reproduce the data

Requirements: macOS or Linux, Python 3.9+, `curl` and `unzip`. About 0.5 GB of free disk is used temporarily.

```bash
bash pipeline/run_all.sh
```

The script:
1. creates `.venv` with a single dependency (DuckDB);
2. downloads the CFPB bulk file (~377 MB zip) and streams the 6 GB CSV inside it into DuckDB **without
   extracting it**;
3. classifies and aggregates every complaint, then downloads Census population estimates;
4. builds the issuer panel and indicators, and runs the validation suite;
5. deletes the raw downloads, but only if every validation check passed.

Set `KEEP_RAW=1` to keep the raw files for exploration.

## Automatic updates

Summary (details, the Fraud Radar workflows, failure handling and rollback: [AUTOMATION.md](AUTOMATION.md)):

| Source | Updates |
|---|---|
| CFPB complaints | Automatic, weekly: active |
| FBI IC3 annual reports, FBI warnings | Automatic (active since 14 Dec 2026): warnings daily, FBI annual check weekly |
| FTC Data Book, Census, company crosswalk, enforcement actions | Manual (the FTC blocks scripted downloads) |


`.github/workflows/update-data.yml` refreshes the data every Tuesday (and on demand from the Actions tab) on
GitHub's servers, so no personal computer needs to be online. Each run calls `pipeline/update.py`, which:

1. checks the CFPB bulk file's `Last-Modified` date and stops if it has not changed since the published snapshot;
2. rebuilds **every** table from the full bulk file into `build/staging/` with the unchanged pipeline — a full
   rebuild, because the CFPB revises, removes and re-attributes past complaints;
3. runs the validation suite (`90_validate.py`) plus snapshot-to-snapshot checks (`pipeline/update_checks.py`):
   no going backwards, limits on revisions to already-published months, every tracked company still present, and
   **CFPB taxonomy-change detection** (new product names, new unclassified fraud-like issues, a large share of
   complaints under never-seen labels, labels that disappear);
4. publishes to `docs/` only if nothing failed, then runs the Malloy model tests, regenerates the social preview
   image, rebuilds the site, runs the browser test suite and the public-safety checks, and restores the whole
   previous `docs/` folder if any of these fail;
5. appends a record to [`docs/update_history.json`](docs/update_history.json) (machine-readable, public).

Dates, counts and findings on the site are computed from the published tables when a page loads, and the year
filters extend automatically to the latest complete year. The footer shows the last successful update and the
coverage period. If a run fails, nothing is deployed, the previous site stays online, the failure is recorded
in the history, and an issue labelled `data-update` is opened (GitHub emails the repository owner); the issue is
closed automatically by the next clean run.

Run it locally with `npm run update` (publishes to `docs/`) or `npm run update:dry` (checks only).

Manual runs from the Actions tab are practice runs by default: the whole update runs on GitHub's machine, but
nothing is committed or deployed. Scheduled runs and deployment require the repository variable `FRAUDSIGNAL_AUTOMATION=on` (set since 13 December
2026) and GitHub Pages set to deploy from GitHub Actions (`deploy-pages.yml`).

## Website, model and tests

```bash
npm run deps                                  # install devDependencies (keeps node_modules out of iCloud)
npx malloyyo lint                             # compile model + dashboards
npm run build                                 # static site into docs/ (bundle + build-time query results + site/postbuild.mjs)
npm run preview                               # serve docs/ at http://localhost:8765/fraudsignal/ (GitHub Pages subpath)
npm test                                      # model (Malloy vs SQL), market, update, trend rules, analytics switch,
                                              # build-time results, i18n, images, public-safety checks
.venv/bin/python tests/test_radar.py          # FBI/FTC parsers, model values and guard rails
npm run test:automation                       # workflow rules + git replay in a throwaway repo + Radar failure modes
node tests/browser_check.mjs                  # headless Chrome, EN/ES, desktop/mobile, axe → validation/browser_test_report.md
npm run og                                    # regenerate the 1200x630 social preview (docs/og-image.png) from the data
```

The DuckDB-WASM engine is **self-hosted** in `docs/duckdb/` (MIT licence, see `NOTICE.txt`), and so are the three
DuckDB extensions it needs (`json`, `icu`, `parquet`: official signed binaries in
[`site/vendor/duckdb-extensions/`](site/vendor/duckdb-extensions/README.md), licence texts included). The site
therefore depends on no other server, not even `extensions.duckdb.org`, which some networks block. The engine
starts only where a reader's choice needs a live query (the Corporate Risk Monitor, a state chosen on the Scams
page, Case studies and the National trends explorer). The other pages use results computed at build time. If the
data cannot be loaded, the page says so in English or Spanish, offers **Try again**, and shows no figures in
place of the missing data. `publicUrl` in `site/site.config.json` holds the GitHub Pages address, so the Open
Graph tags carry absolute URLs.

Pages: `dashboards/<page>.malloy` (queries) + `dashboards/<page>.jsx` (layout); shared components, charts,
styles and formatting in `dashboards/_lib/`; the emerging-trend rules in `dashboards/_lib/trends.js`.

**Build-time results.** `site/prerender.mjs` runs every query that does not depend on a filter in Node (native
DuckDB) and `site/postbuild.mjs` inlines the rows in each page, so the consumer pages appear in about 1.5 s
without downloading the 8 MB browser engine. Queries that depend on a filter (Research Lab) still run in the
browser. The weekly update rebuilds the site, so these results are always from the newest data.

**Adding an institution.** Add its CFPB company name(s) to `reference/company_xwalk.csv` (issuer id, ticker
verified by hand, peer group, `display_name`) and run the update: the pipeline, indicators, comparison picker,
Corporate Risk Monitor and trends pick it up with no page code changes. Two optional extras: a new peer group
needs a label in `pipeline/50_model_tables.py` (currently any group other than banks shows as "Payments & fintech"), and the quick-pick presets are a short list at the top of
`dashboards/compare.jsx`. GitHub Pages should serve `main` → `/docs`.

Re-running produces a **new snapshot**, because the CFPB database updates daily. The snapshot used is
recorded in `docs/cfpb_snapshot.json`.

## Data sources

| Source | Use | License |
|---|---|---|
| [CFPB Consumer Complaint Database](https://www.consumerfinance.gov/data-research/consumer-complaints/) | Primary dataset | CC0 / public domain |
| [U.S. Census Bureau population estimates](https://www.census.gov/programs-surveys/popest.html) | Per-capita rates | Public domain |
| [FBI IC3 Internet Crime Reports](https://www.ic3.gov/AnnualReport/Reports) | State and crime-type figures, 2016–2025 | Public domain (U.S. Government work) |
| [FBI IC3 public service announcements](https://www.ic3.gov/PSA) | Latest FBI warnings | Public domain (U.S. Government work) |
| [FTC Consumer Sentinel Data Book](https://www.ftc.gov/news-events/data-visualizations/consumer-sentinel-network-data-book) | National and state fraud reports, 2001–2024 (2024 edition) | Public domain (U.S. Government work) |
| [CFPB enforcement actions](https://www.consumerfinance.gov/enforcement/actions/) | Regulatory event timeline | Public domain |
| [SEC EDGAR](https://www.sec.gov/) | Ticker and CIK verification | Public |

Full details, coverage and limitations: [DATA_SOURCES.md](DATA_SOURCES.md). Column definitions:
[data_dictionary.md](data_dictionary.md).

## Methodology (short version)

- **Fraud taxonomy:** every CFPB (product, issue, sub-issue) combination is mapped by
  [documented rules](reference/fraud_taxonomy_rules.csv) to one of these classes:
  - *direct_fraud*: the consumer alleges fraud, a scam, unauthorized activity or identity theft;
  - *security_related*: fraud alerts, freezes and identity-protection services, with no fraud loss alleged;
  - *credit_report_identity*: credit-report disputes; heavily template-driven and never counted as fraud;
  - *none*: everything else.
- **Comparable window:** company analysis starts January 2018, after the CFPB's April 2017 taxonomy change.
  The August 2023 label changes are bridged explicitly, and the validation suite checks the result.
- **Three separate indicators, no composite score:** abnormal volume (a trailing 12-month z-score),
  abnormal fraud share, and peer-relative growth. Baselines use only *earlier* months. Incomplete recent
  months are excluded.
- **Timing:** complaints received in month *t* are treated as public by the end of month *t+1*, so returns
  are compared only from month *t+2* onward. This reduces look-ahead bias but does not remove it, because
  the CFPB database is not a point-in-time archive. All market analysis is labeled retrospective and
  exploratory.

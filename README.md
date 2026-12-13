# FraudSignal — Alternative Data & Corporate Risk Intelligence

FraudSignal turns the **fraud-related consumer complaints** filed with the Consumer Financial Protection
Bureau (CFPB) into three plain-English tools, updated every week:

- **Compare institutions** — put up to four banks and payment apps side by side: what their customers report,
  how it has changed and any unusual activity (no safety rankings).
- **Fraud by state** — complaints alleging fraud per 100,000 residents, what people in each state report and
  where to get help.
- **Emerging trends** — which types of fraud, payment methods, states and institutions show a large, clear
  change against the same months a year earlier, with a statistical check against ordinary ups and downs.

Behind them, the **Research Lab** keeps the detailed analysis, which asks three questions:

1. **Fraud intelligence:** how are fraud and scam complaints changing by fraud type and payment channel?
2. **Corporate risk monitor:** which large banks and payment companies show *unusual* increases in
   fraud-related complaints, measured against their own history and their peers?
3. **Alternative data research:** is abnormal complaint activity related to *subsequent* stock returns?
   This is tested as one pre-specified hypothesis, not assumed.

> **Important:** a CFPB complaint is a consumer *allegation*, not verified fraud. Every indicator here is
> descriptive and exploratory. Nothing on this site is investment advice.

**Live site:** https://isabelsm20f-create.github.io/fraudsignal/

> **Status of question 3:** the stock-return test, specified in advance, has been run locally on licensed
> FactSet data. Its results are **pending licence review**; no stock prices, returns or results derived from
> them are included anywhere in this repository or on the site.

MSBA-604 final project (Gonzaga University), built with Python, DuckDB and Malloy, and hosted on GitHub Pages.

## Status

| Phase | Status |
|---|---|
| 1 · Data investigation | ✅ Done |
| 2 · Data pipeline & validation | ✅ Done — see [DATA_SOURCES.md](DATA_SOURCES.md) and `validation/` |
| 3 · Malloy semantic model + prototype dashboard | ✅ Done — 31 Malloy-vs-SQL tests in `tests/` |
| 4 · Final dashboard and visual design | ✅ Done — live site above |
| 5 · Market analysis (hypothesis specified in advance) | Test run locally on licensed data; results pending licence review — see [market/README.md](market/README.md) |
| 6 · Automated data updates | Weekly GitHub Actions update with validation and rollback — see [Automatic updates](#automatic-updates) |
| 7 · Consumer redesign | Compare, state, trends and report-fraud pages; Research Lab hub; build-time results so consumer pages load without the database engine |

## Repository layout

```
pipeline/     Python + DuckDB data preparation (numbered steps; run_all.sh runs them in order)
reference/    hand-curated, reviewed lookup tables (fraud taxonomy, company crosswalk, events)
docs/         published Parquet outputs (< 1 MB) + the bundled static site (GitHub Pages root)
validation/   data validation report (25 checks) and model test report (25 tests)
storage.malloy, fraudsignal.malloy, givens.malloy, index.malloy
              Malloy semantic model: storage → model → filter controls → exported surface
dashboards/   one .malloy file per dashboard page (+ an optional .jsx custom component)
market/       market-analysis code (runs locally only; licensed inputs and results are never committed)
.github/      weekly data-update and Pages deployment workflows (Phase 6)
tests/        model tests: every Malloy query checked against independent DuckDB SQL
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
nothing is committed or deployed. Automation is **off until switched on**: scheduled runs and deployment require the repository variable
`FRAUDSIGNAL_AUTOMATION=on` and GitHub Pages set to deploy from GitHub Actions (`deploy-pages.yml`).

## Website, model and tests

```bash
npm run deps                                  # install devDependencies (keeps node_modules out of iCloud)
npx malloyyo lint                             # compile model + dashboards
npm run build                                 # static site into docs/ (bundle + build-time query results + site/postbuild.mjs)
npm run preview                               # serve docs/ at http://localhost:8765/fraudsignal/ (GitHub Pages subpath)
npm test                                      # 42 Malloy-vs-SQL tests, market and update tests, 19 trend-rule tests,
                                              # build-time result checks (trends recomputed independently), public-safety checks
node tests/browser_check.mjs                  # 269 headless-Chrome checks → validation/browser_test_report.md, screenshots in review/
npm run og                                    # regenerate the 1200x630 social preview (docs/og-image.png) from the data
```

The DuckDB-WASM engine is **self-hosted** in `docs/duckdb/` (MIT licence, see `NOTICE.txt`), so the site
does not depend on a CDN. One known exception: when the engine starts (Research Lab pages with filters only), it
downloads its `json`, `icu` and `parquet` extensions from DuckDB's official host, `extensions.duckdb.org`; the
malloyyo runtime has no setting to change this. The consumer pages (home, compare, state, trends, report, methods)
use results computed at build time and never start the engine. Before publishing, set `publicUrl` in `site/site.config.json` to the GitHub Pages
address and rebuild, so the Open Graph tags carry absolute URLs (LinkedIn needs them).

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
| [FTC Consumer Sentinel Data Book](https://www.ftc.gov/enforcement/consumer-sentinel-network/reports) | National fraud context (planned) | Public domain (U.S. Government work) |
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

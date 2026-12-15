# FraudSignal: final submission guide

MSBA-604, Final Project Option 2 (Dr. Olsen) · Isabel Sanz Möller · review completed 14 December 2026, due 15 December

- **Website:** https://isabelsm20f-create.github.io/fraudsignal/
- **Repository (public):** https://github.com/isabelsm20f-create/fraudsignal

> **How this review was done.** The original assignment brief is not stored in the repository. This review checks
> the requirements as restated in the project conversation: automatically updated data, joins between datasets,
> interactive maps and interconnected dashboards, a documented semantic model with access modifiers and `#(agent)`
> rules, real-user testing, a public repository, and documentation. Please compare it once with Dr. Olsen's original
> wording. Every number below was re-measured from the code or the GitHub logs on 14 December 2026.

---

## 1. Compliance checklist

| Requirement | Status | Evidence | Gaps |
|---|---|---|---|
| Malloy semantic model | ✅ Met | `fraudsignal.malloy` (CFPB) and `radar.malloy` (FBI/FTC). §2 gives the counts. | One shared given (`STATE`) is declared but no query uses it |
| Joins between datasets | ✅ Met | 22 joins, including cross-agency and Census joins (§3) | none |
| Interactive dashboards and drill-down | ✅ Met | 11 pages with filters, a clickable map and links between pages (§4) | Only **one** map page, with four switchable measures |
| Automatically updated data | ✅ Met; scheduled runs pending | CFPB weekly, FBI warnings daily and FBI annual check weekly, all active. All runs so far were started by hand and validated (§7). | No **scheduled** run has happened yet: the first are on 15 Dec. The CFPB bulk file returned 404 on 14 Dec, 23:05 UTC (§7). |
| Access modifiers | ✅ Met | 4 `internal` declarations. Tests show the hidden fields cannot be queried. | none |
| `#(agent)` rules | ✅ Met | 24 rules (13 CFPB, 11 Radar) | none |
| Documented semantic model | ✅ Met | `SEMANTIC_MODEL_GUIDE.md`, and 163 described fields and views in the compiled model | none |
| Public GitHub repository | ✅ Met | Public, 269 tracked files. Every change goes through tests before deployment. | none |
| Reproducibility | ✅ Met; one part private by design | A fresh checkout builds and passes all tests (GitHub "Site build" run, 14 Dec). Data pipelines can be re-run from the public sources. | The stock-return test needs the licensed FactSet file, so it cannot be reproduced publicly |
| Data provenance | ✅ Met | `DATA_SOURCES.md`, `data_dictionary.md`, `docs/cfpb_snapshot.json`, `docs/radar/radar_status.json`, the Methods page | Three stale statements were corrected today (§8) |
| Real-user testing and changes based on feedback | ⚠️ **Partly done** | One independent tester's detailed feedback (14 Dec 2026) is recorded, and five changes were made and tested in response (`user_testing/FEEDBACK_LOG.md`, FINAL_PROJECT_SUMMARY.md §10). The anonymous Google Form is live; the analysis script is ready and tested. | **No questionnaire responses analysed yet**, and only one tester so far. Never fill in invented results. |
| Accessibility, bilingual, mobile | ✅ Met | Browser suite: 467/467 (14 Dec 2026, after the user-test fixes, run with extensions.duckdb.org blocked). Covers every page in EN/ES, desktop and mobile, and axe accessibility checks. | Spanish not reviewed by a native speaker |

---

## 2. The semantic model in numbers

Measured from the compiled model (`index.malloy` and `radar_index.malloy`):

| Element | CFPB model | Radar model (FBI/FTC) | Total |
|---|---|---|---|
| Sources defined | 12 | 19 | **31** (29 reach the pages; the 2 population sources are used only through joins) |
| Raw columns available | 132 | 150 | 282 |
| Computed dimensions | 27 | 15 | 42 |
| Measures | 41 | 58 | **99** |
| Views | 10 | 20 | **30** |
| Joins | 12 | 10 | **22** |
| `internal` declarations (access modifiers) | 1 (the raw issuer-month counts join) | 3 (technical join keys) | **4** |
| `#(agent)` rules | 13 | 11 | **24** |
| Fields and views with a `#"` description | 74 | 89 | **163** |
| Givens (filter parameters) | 6 in `givens.malloy` | 1 (`RADAR_STATE`, in `scams.malloy`) | 7, of which 5 are used |
| Named queries feeding the pages | | | **82**: 73 in `dashboards/*.malloy`, 9 in `site/pages/home.malloy` |

**What each element means, in business terms:**
- **Source:** a table plus its business logic, such as "CFPB complaints by state and month".
- **Dimension:** a way to slice the data (state, year, fraud type). **Measure:** a number that is always computed the
  same way (complaints alleging fraud, complaints per 100,000 residents).
- **View:** a saved, reusable query shape. **Join:** connects two tables so a measure can use both.
- **Given:** a filter the visitor controls (years, product group, payment channel, company).
- **`internal`:** hides a technical field so analysts, and AI agents, use the documented measure instead.
- **`#(agent)`:** a rule written for AI assistants, for example "use only the latest Data Book edition" or "these
  are allegations, not verified fraud".

---

## 3. Joins between datasets: examples

| Join (source → joined table) | What it connects | Why it matters |
|---|---|---|
| `state_rates → pop` (`fraudsignal.malloy`) | CFPB complaints by state and month ↔ Census population by state and month | Turns counts into **complaints per 100,000 residents**, so states of different size can be compared |
| `state_side_by_side → ftc`, `→ pop` (`radar.malloy`) | FBI IC3 state totals ↔ FTC state fraud reports (latest edition) ↔ Census population | The States page shows **three agencies side by side**. They are never added together, because they count different things. |
| `ic3_crime → xw` (`radar.malloy`) | FBI crime types ↔ the shared scam-family crosswalk (`reference/radar/scam_family_xwalk.csv`) | FBI and FTC use different category names; the crosswalk maps both to one bilingual "scam family" |
| `issuer_monitor → issuer`, `→ counts` (`fraudsignal.malloy`) | Monthly company indicators ↔ the hand-checked company crosswalk ↔ raw issuer-month counts (internal) | Gives readable company names and tickers, and the by-type measures behind each red flag |
| `event_windows → issuer`, `enforcement_actions → issuer` | Regulatory enforcement actions ↔ companies | Research Lab and Case studies: complaints before and after a CFPB action |

Code of the cross-agency join:

```malloy
source: state_side_by_side is ic3_state_totals_t extend {
  join_one: ftc is ftc_state_fraud_t on ftc.state = state and ftc.report_year = report_year and ftc.is_latest_edition
  join_one: pop is radar_population on pop.state = state and pop.pop_year = report_year
  ...
}
```

---

## 4. Interactive pages and drill-down

There are 11 pages, each in English and Spanish. Every page except Help draws from the Malloy model.

| Area | Pages | Interactivity |
|---|---|---|
| Fraud Radar | Scams, States, Latest FBI warnings | **US map** (States) with 4 measures (FBI complaints, FBI losses, FTC reports, CFPB complaints) and a year selector. Click a state to open its detail panel. The Scams page has a state filter (given `RADAR_STATE`) and year controls. The warnings list is filterable. |
| Corporate Intelligence | Corporate risk monitor, Compare companies | Company selector (given `ISSUER`), flag strip and monthly chart with the expected range, comparison of up to several companies |
| Research Lab | National trends (with the long-run explorer), Research overview, Case studies | Years, product group, payment channel and bureau toggle (4 givens). Count/share switch and small multiples. |
| Context | Home, Help, Methods | Data status, glossary, collapsible methods sections, bilingual privacy notice |

**Drill-down paths (links between pages that carry the selection):**
- **Map → state:** clicking a state on States opens its panel, and from there `scams.html?~state=…&~year=…`
  (that state's scams).
- **Trend card → detail:** a rising or falling card on National trends opens
  - `compare.html?~cmp=<company>`,
  - `states.html?~state=<state>`,
  - or the filtered explorer (`#explorer`).
- **Compare → company:** `corporate.html?$ISSUER=<company>`.
- **Methods anchors:** pages link to the exact explanation (`#indicators`, `#classification`, `#companies`,
  `#privacy`).

---

## 5. What each technology does and how they work together

```
Public sources ──► Python + DuckDB pipelines ──► Parquet tables ──► Malloy semantic model ──► named queries
(CFPB, Census,      (download, classify,          (docs/*.parquet,    (sources, joins,          (82, one per chart)
 FBI IC3, FTC,       aggregate, validate)           docs/radar/)       measures, givens)              │
 FBI warnings)                                                                                      ▼
                     GitHub Actions (schedules, tests, deploy) ◄── git ── React pages (malloyyo) ── DuckDB-WASM
                                         │                                                      in the browser
                                         ▼
                              GitHub Pages (public website) ── Cloudflare Web Analytics (visit counts only)
```

| Technology | What it does here | In plain terms |
|---|---|---|
| **Python** (pipelines in `pipeline/`, `pipeline/radar/`) | Downloads the CFPB file (≈20 million complaints), Census estimates, FBI PDFs and warnings. Classifies each complaint, builds monthly tables and runs the validation checks. | The "ETL" layer |
| **DuckDB** (Python 1.4.5) | A fast analytical database inside one program, with no server. Reads the 6 GB CSV straight from the zip file. | Excel-like analysis at millions of rows |
| **Parquet** | Compressed column files (42 files, 1.3 MB in total) committed to git | The finished, small data the site uses |
| **Malloy** 0.0.431 | The semantic model: business definitions written once (what "complaints alleging fraud" means), with joins, measures, descriptions, access rules and agent rules | A governed data dictionary that can also run queries |
| **malloyyo** 0.2.87 | Bundles the Malloy model and React pages into a static website, with query hooks and lint | The dashboard framework |
| **React** 19 | Draws each page: charts, map, filters, both languages | The user interface |
| **DuckDB-WASM** | Runs the Malloy queries **inside the visitor's browser** when filters change; no backend server needed | Makes a static site interactive |
| **Build-time prerendering** (`site/prerender.mjs`) | Runs the filter-free queries during the build and puts their results into the page | Pages appear instantly; the engine loads only when needed |
| **GitHub** | Public code, history and review trail | Version control and transparency |
| **GitHub Actions** | Weekly CFPB update, daily and weekly FBI checks, shared site rebuild and deployment. Each runs the full test set first. | Automation, with quality gates |
| **GitHub Pages** | Hosts the static website for free | Hosting |
| **Cloudflare Web Analytics** (free) | Counts page views, countries, referrers and devices. No cookies, and never on the help page. | Usage measurement that respects privacy |
| **Google Forms + Apps Script** | Anonymous bilingual questionnaire, created by a script, with responses in a Sheet | User testing |
| **Headless Chrome + axe-core** | Automated browser tests in both languages, on desktop and mobile, with accessibility checks | Quality assurance |

**One full cycle:**
1. On Tuesday GitHub Actions downloads the new CFPB file.
2. Python and DuckDB rebuild the tables and run the 26 validation checks.
3. The site is rebuilt from the Malloy queries.
4. Every test suite and the browser test run.
5. Only if all of them pass is the result committed and deployed. Otherwise the old site stays online and a GitHub
   issue is opened.

---

## 6. The most important technical problems solved

1. **20 million complaints, little disk space.** The 6 GB CSV is streamed from the zip into DuckDB without being
   unpacked, and raw files are deleted only after every validation check passes.
2. **Allegations are not fraud.** A documented classification (`reference/fraud_taxonomy_rules.csv`) labels
   complaints "alleging fraud". The site never calls them verified fraud, and the model carries `#(agent)` rules that
   say so.
3. **Three agencies that count differently.** FBI, FTC and CFPB figures are never added together. They are shown
   side by side and mapped to a shared bilingual scam-family crosswalk.
4. **Missing is not zero.** Unpublished or incomparable values stay empty, never 0. Examples are FBI losses before
   comparable years and territories without population data.
5. **Fair comparisons.** Per-100,000 rates use Census population. Company flags compare each company with its own
   history (an expected range) and are kept as **three separate indicators, never a composite score**.
6. **Fast static pages with live filters.** Build-time results for the first view, and DuckDB-WASM in the browser
   for filters. The long-run explorer loads only when it is reached.
7. **Repeatable builds.** Ties (often at $0) were broken at random, so two builds of the same data could differ.
   Name-based tiebreaks now make builds byte-identical.
8. **Safe automation.** Workflows share a queue so two rebuilds never overlap. Practice mode never commits. A
   failed check keeps the previous site. Every deployment re-runs the public-safety check. These cases were tested
   in a throwaway repository (26 automation tests).
9. **Two real CI failures found and fixed on 14 Dec.**
   - The site build needed a library only the private market test uses.
   - A parser test needed PDFs that are deliberately kept out of git. It now runs whenever they are present and
     reports a visible skip otherwise.

   A GitHub artifact race in deployment was fixed by using GitHub's standard two-job layout.
10. **Licensed data kept private.** The FactSet workbook and every derived return or result stay in the git-ignored
    `data_private/`. Public-safety tests fail the build if any price, return or market result appears in the
    repository or on the site.
11. **Privacy.** Cloudflare's own snippet is used with `"spa": false`, so filter changes are not reported. The help
    page is never measured, and test runs never count as visits. Live checks found no cookies and no browser
    storage.

---

## 7. Final workflow results (GitHub Actions)

| Workflow | Runs | Result |
|---|---|---|
| **Update CFPB data** (weekly, Tuesdays 14:23 UTC; active since 13 Dec) | 6 manual | 4 succeeded, 2 failed (one deliberate, one a CFPB outage; details below) |
| **Radar update** (FBI warnings daily 06:41 UTC; FBI annual check Mondays 05:11 UTC; active since 14 Dec, 20:04 UTC) | 4 manual | All 4 succeeded |
| **Site build** (shared rebuild) | 3 practice | 2 failures found real bugs, both fixed (§6.9). The third succeeded: all suites and 431/431 browser checks. |
| **Deploy site** | Latest c8b45d8 | Two first attempts hit a GitHub artifact race; both re-runs succeeded. The two-job fix then deployed first time. |

CFPB run details:
- 4 succeeded. On 14 Dec, practice runs at 18:29 and 20:04 UTC passed every validation, model and browser check
  (431/431).
- 2 failed:
  - one on 13 Dec was **deliberate**: a test that injected a validation failure (`--inject-failure`) to prove the
    safeguard. The site was kept, as intended;
  - one on **14 Dec at 23:05 UTC**: the CFPB's own bulk file returned **404 Not Found**. The CFPB's download page
    still links to it, and their search API still works, so this is an outage on the CFPB's side.
- The safeguard worked: the previous data stayed online, and GitHub issue #2 was opened.

Radar run details:
- Annual check: 104/104 validation checks, 24 tables promoted.
- Warnings: 428 in the archive, no new ones; FTC and Investor.gov refusals are recorded.

**Data now online:**
- CFPB snapshot of 12 December 2026: 19,836,189 complaints, from December 2011.
- FBI IC3 2016–2025.
- FTC Data Book to 2024 (2024 edition).
- 428 FBI warnings to 5 December 2026.

**Watch on 15 December:**
- If the CFPB file is still missing at 14:23 UTC, the scheduled run will fail safely in the same way.
- Nothing breaks on the site. The issue closes automatically after the next successful run.

**Automated or manual:**
- **Automated:** CFPB complaints (weekly), FBI warnings (daily), FBI IC3 annual reports (weekly release check).
- **Manual:** FTC Data Book (ftc.gov refuses automated downloads), Census population, the company crosswalk and
  enforcement actions (both hand-checked), and the FactSet data (licensed, private).

---

## 8. Honest list of what is missing or incomplete

1. **User testing results.** One independent tester's feedback is recorded and acted on
   (`user_testing/FEEDBACK_LOG.md`). The questionnaire has no analysed responses yet: once there are some, run
   `.venv/bin/python user_testing/analyze_responses.py` and write up the real findings in §10.
2. **No scheduled automation run yet.** The first are on 15 December, and the CFPB source currently returns 404 (§7).
3. **Unused given.** `STATE` in `givens.malloy` is declared but no query uses it. It is harmless and can be left or
   removed.
4. **One map.** The States page has one interactive map with four measures. There is no second map page.
5. **FTC data are manual and dated** (latest edition 2024), because ftc.gov blocks automated access.
6. **Stock-return test is private.** It cannot be reproduced or published until the FactSet licence clearly allows
   it.
7. **Spanish** has not been reviewed by a native speaker.
8. **Nine official links** (FTC consumer pages, FTC Data Book, Investor.gov, SEC EDGAR) block automated checks and
   need a manual click-through.
9. **External dependency (resolved 14 Dec 2026).** DuckDB's extensions used to come from extensions.duckdb.org,
   which a tester's network blocked. They are now served by the site itself; they must be replaced by hand if the
   engine is upgraded.
10. **Analytics retention** is not stated in the Cloudflare pages read.
11. **Update history** (`docs/update_history.json`) still contains two labelled `local-test` entries from 13 December.
12. **Corrected today** (documentation only):
    - `DATA_SOURCES.md` said stock prices were "not yet acquired" and that the FBI/FTC data and automation were on a
      development branch and inactive;
    - `data_dictionary.md` named the old branch;
    - `SEMANTIC_MODEL_GUIDE.md` now explains how the 82 queries split between files.

---

## 9. Where to find things

| Need | File |
|---|---|
| Project overview for the grader | `README.md`, `FINAL_PROJECT_SUMMARY.md` |
| How the Malloy model works | `SEMANTIC_MODEL_GUIDE.md`, `fraudsignal.malloy`, `radar.malloy`, `givens.malloy` |
| Data sources, licences, fields | `DATA_SOURCES.md`, `data_dictionary.md` |
| Automation, failure handling, rollback | `AUTOMATION.md`, `.github/workflows/` |
| Analytics and privacy | `ANALYTICS.md`, Methods → Privacy |
| User testing | `user_testing/README.md`, FINAL_PROJECT_SUMMARY.md §10 |
| Test results | `validation/` (browser report, model test report) |

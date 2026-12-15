# User-testing feedback log

Genuine feedback only. Each entry is one real tester; nothing here is invented, and nothing here is counted as a
questionnaire response (those are summarised separately in `validation/user_testing_summary.md` by
`user_testing/analyze_responses.py`, once responses are downloaded).

## Tester 1: independent tester, 14 December 2026

**How the feedback was given:** a detailed written report, passed on by the project author. Not submitted through
the Google Form. The tester is not named here.

**Scope:** the live site (https://isabelsm20f-create.github.io/fraudsignal/), all 11 pages.

### What worked (as reported)

- All 11 pages loaded, with correct titles and clear headings.
- The state lookup and the interactive map worked.
- Charts gave their sources and showed the query behind them (query transparency).
- The difference between *reported* fraud and *verified* fraud was clear.
- The different government datasets (FBI, FTC, CFPB) were kept separate.
- The FBI's change from counting victims to counting complaints was documented appropriately.

### Problems reported, and what was changed

| # | Problem reported | Cause found | Change made |
|---|---|---|---|
| 1 | The **Corporate Risk Monitor** and the **state view on the Scams page** stayed on "Loading…": the tester's network blocked `extensions.duckdb.org`. | The in-browser database (DuckDB-WASM) downloaded three extensions (`json`, `icu`, `parquet`) from DuckDB's own server, the site's one remaining outside dependency. Reproduced locally by blocking that host: both views failed, Corporate showed "…" figures that never resolved and the misleading line "No flagged months", and the Scams state view said California's losses were "not available for comparison". | The official, signed, unmodified extension files (DuckDB v1.5.1, `wasm_eh`) are now served by the site itself, with their licence texts (`site/vendor/duckdb-extensions/`). The build checks their SHA-256 hashes and stops if the engine version changes. |
| 2 | (Same report) No clear way out when data does not load. | The error banner existed, but chart areas could stay on "Loading…" and errors were shown as raw technical text. | If data fails to load, every affected chart, table and key figure says so in English or Spanish, with a **Try again** / **Reintentar** button. Technical detail is folded away. No figure is shown in place of missing data: key figures show "—", "No flagged months" appears only when the data actually loaded, and the Scams headline says the state's figures could not be loaded. |
| 3 | The Scams chart title displayed ": reported losses and counts". | The title was built from the selected crime type, which was empty while (or because) the state's data had not loaded. | The title falls back to "Reported losses and counts, {state}" when no type is available. With the data loading, it reads, for example, "Investment: reported losses and counts, California". |
| 4 | On the Spanish homepage, the FBI category "Investment" was shown untranslated. | The official FBI category name is kept in English on purpose. | The Spanish homepage shows **"Investment (Inversión)"**: the official FBI name, marked as English, followed by the Spanish gloss. The intentional "En inglés" label on FBI warnings is unchanged. |
| 5 | Content must stay visible if scroll animations fail, when printing or exporting to PDF, and with reduced motion. | Sections were hidden by CSS as soon as the page's first inline script ran, before the animation code was known to work, so a script failure or a print of a page not yet scrolled could leave sections invisible. | Sections are hidden for the fade-in only once the animation code is running; sections already on screen show at once; printing and PDF export show everything; reduced motion shows everything with no movement. The animations themselves are unchanged. |

### Verification

Run locally on the final build, 14 December 2026, before publishing:

| Check | Result |
|---|---|
| Problem reproduced first: Chrome with `extensions.duckdb.org` blocked, on the previous build | Corporate and the Scams state view failed (raw WASM errors, "…", "No flagged months", ": reported losses and counts") |
| Same blocked Chrome, new build: Corporate and the Scams state view (California) | Both load completely; json, icu and parquet come from `/fraudsignal/duckdb/extensions/`; title "Investment: reported losses and counts, California" |
| Browser suite (`tests/browser_check.mjs`), whole run with `extensions.duckdb.org` blocked, every page EN/ES, desktop and mobile | **467/467 pass**, including "no requests to any other server" on every page |
| Extensions made unavailable on purpose (server answers 503): Corporate, Scams state view in English and in Spanish | Failure stated in the page's language, **Try again / Reintentar** buttons, nothing left on "Loading", key figures "—", no "No flagged months", no "not available" claim, the company still named |
| Scroll animations | Still fade in below the fold; printing / PDF shows every section without scrolling; with the animation code made to fail, nothing is hidden; reduced motion shows everything with no movement |
| Spanish homepage | "Investment (Inversión)"; "En inglés" label on FBI warnings unchanged |
| Build output (`test_prerender.py`) | 31/31, including the served extensions' SHA-256 against the official files and their licence texts |
| Other suites | Model 42/42, update 18/18, trends 19/19, analytics 7/7, i18n 15/15, images 11/11, user-testing script 7/7, market code 15/15, Radar 31/31, automation 26/26, public safety 20/20, Malloy lint 9/9 |
| Repeatable build | Two consecutive builds byte-identical |

The live site is checked again after publishing (see the commit history and `validation/browser_test_report.md`).

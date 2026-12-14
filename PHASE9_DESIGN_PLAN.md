# FraudSignal — Phase 9 design and implementation plan

*Status: proposal for approval. Nothing in this plan has been implemented, merged or published.*
*Branch: `phase9-redesign` (created 13 Dec 2026 from `phase8-data` 53f471c, which contains Phase 7 07567aa).*
*Submission: MSBA-604 (Dr. Olsen), due Tuesday 15 Dec 2026.*

---

## 0. Summary

**What changes:** FraudSignal stops being a set of dashboards and becomes one site with three areas:
**Fraud Radar** (for the public), **Corporate Intelligence** (institutions) and **Research Lab** (methods and
research). It gets one editorial visual identity and English/Spanish support throughout.

**Simplifications:**
- The home page is the Fraud Radar front door. There is no separate Radar hub page.
- The two national-trends pages are merged into one.
- A company profile is the Compare page with one company selected, not a new page.
- Data status lives in Methods, not on its own page.
- The site is light-mode only.
- Every headline number has one home page and is not repeated elsewhere.
- The site goes from 11 pages to 13. Four pages are new, two are merged, and every old address redirects.

**The honest constraint is time.** We have about a day and a half before submission. Approval of Phase 7 and of this
plan, plus a final review, must fit inside it. Section 13 separates what is **essential for 15 December** from what
is **optional afterwards**. It also gives a fallback: the tested Phase 7 site, which can be published at any point
if Phase 9 is not ready.

---

## 1. Review of what exists today

| Area | Current state (Phase 7 + Phase 8) | Phase 9 use |
|---|---|---|
| Pages | 11 malloyyo dashboards. Home (`index`/`overview`), Compare, Fraud by state, Emerging trends, Report fraud, Research hub, plus 4 Lab pages (Corporate Risk Monitor, National trends explorer, Enforcement & market research, Methodology) | Kept as the analytical engine; renamed, regrouped and re-skinned |
| Data: CFPB | Weekly-updated Parquet in `docs/` (national, state, issuer, product, events, taxonomy, population) | Corporate Intelligence, Research Lab, one panel in Fraud Radar |
| Data: Radar | 24 validated Parquet tables in `docs/radar/` (IC3 2016–2025, FTC 2021–2024, 428 FBI warnings, crosswalk, labels, Spanish resources) | Fraud Radar |
| Semantic models | `fraudsignal.malloy` (12 sources), `radar.malloy` (19 sources), plus one `.malloy` per page | Every number on the site still comes from a named Malloy query |
| Build | `malloyyo dashboard bundle`, then `site/prerender.mjs` (filter-free queries run at build time), then `site/postbuild.mjs` (shell, CSS inlining, meta, OG) | Kept; extended for i18n, images and static pages |
| Tests | test_model 42, test_radar 31, test_trends 19, test_prerender 24, test_update 18, test_market 15, check_public_safety 19, browser_check (Chrome + axe, desktop + mobile), lint | Kept; new suites in §12 |
| Automation | Weekly CFPB update (`update-data.yml`, live); Radar workflow (`radar-update.yml`, prepared, inactive) | §10 |
| Private | Phase 5 FactSet market results, local preview only (`build:private`, `data_private/`) | Unchanged; stays out of `docs/` |

**Findings from the review that shape the plan:**

1. **Page weight.** Every page ships the Malloy runtime: one 7.0 MB script, **1.9 MB compressed**. Pages need it
   even when all their numbers were computed at build time. Filtered pages also download DuckDB-WASM (7.8 MB
   compressed). An immersive home page cannot carry 1.9 MB of analytics code. **Decision:** the Home and Help pages
   become static pages, generated at build time from Malloy query results. Analytical pages remain live
   Malloy/DuckDB tools. Malloy stays the source of every number either way (§9).
2. **The brand colours cannot be chart colours.**
   - Dusty blue (1.61:1) and sage (1.43:1) on ivory fail contrast. They work as backgrounds and tints only.
   - Brick on ivory is 4.74:1, enough for text, links and one highlighted mark.
   - A chart palette made of the brand colours failed the colour-blind and chroma checks.

   §5 gives a validated chart set drawn from the same family.
3. **Data limits decide the filters.** The sources cannot be crossed freely (§9.3). For example, IC3 gives age by
   state but not age by scam type, and FTC contact and payment methods are national only. The UI must not suggest
   otherwise.
4. **Language switching happens in the browser.** Pages are rendered in the browser and their build-time data
   contain no text, so one HTML file per page can serve both languages.

---

## 2. Sitemap

```
/                                Home — "Fraud hides in plain sight. We make it visible."   [static, prerendered]
│
├─ FRAUD RADAR (primary)
│   ├─ scams.html                What scams are people reporting, and what do they cost?   [new]
│   ├─ states.html               What is happening in my state?                            [replaces geographic_intelligence]
│   ├─ people.html               Who is targeted, and how do scams reach them?             [new]
│   ├─ warnings.html             Latest FBI warnings                                       [new]
│   └─ help.html                 Protect yourself and report fraud                         [replaces report; static]
│
├─ CORPORATE INTELLIGENCE
│   ├─ corporate.html            Which institutions show unusual complaint activity?       [replaces corporate_risk_monitor + research list]
│   ├─ compare.html              Compare institutions · company profile (?c=ID, one company) [kept]
│   └─ enforcement.html          Regulatory actions and what followed                      [public part of alternative_data_research]
│
├─ RESEARCH LAB
│   ├─ research.html             Research Lab index: questions, methods, case studies      [kept, rewritten]
│   ├─ trends.html               National trends (emerging + explorer)                     [merges trends + fraud_intelligence]
│   ├─ case-studies.html         Case studies and the market test (status: private)        [replaces alternative_data_research]
│   └─ methods.html              Methods, sources, data status and technical docs          [replaces methodology]
│
└─ (footer) Data status → methods.html#status · GitHub repository · Language EN / ES
```

**Old addresses stay valid.** postbuild writes a small redirect page at each old address: an instant link, a
`<meta refresh>` and a canonical link. Shared links therefore keep working:

`overview` → `/`, `geographic_intelligence` → `states`, `report` → `help`, `corporate_risk_monitor` → `corporate`,
`fraud_intelligence` → `trends`, `alternative_data_research` → `case-studies`, `methodology` → `methods`.

**Navigation:**
- **Desktop:** one top bar. Wordmark on the left. Centre: `Fraud Radar ▾`, `Corporate Intelligence ▾`,
  `Research Lab ▾`. Right: `Get help`, then `EN | ES`. The menus are disclosure buttons, not hover menus. Each opens
  a short list of questions, not tool names.
- **Mobile:** wordmark, `Get help`, and one `Menu` button that opens a full-screen panel with the three areas.

---

## 3. Content principles

- **Questions first.** Each page title is a question a person actually asks. Each page opens with a one-sentence
  answer computed from the data, then one chart, then "More detail" (tables, breakdowns) and "How we know"
  (method, source, Malloy query). The detail layers are collapsed by default. That is the progressive disclosure.
- **One home per number.**
  - The home page carries three facts. Each links to the page that owns it.
  - Inner pages do not repeat national totals that belong to another page.
  - On a state page, national figures appear only as a comparison line inside a chart.
- **Precise words, everywhere and in both languages.** One glossary, shown inline as a short definition on hover
  or tap:

| Term (EN / ES — for your review) | Meaning on the site | Source |
|---|---|---|
| Complaint / *queja* (CFPB), *denuncia* (IC3) | A report someone filed. Not verified. | CFPB, IC3 2023+ |
| Victim / *víctima* | A person IC3 counted as a victim. IC3's own count, 2016–2022 | IC3 |
| Report / *reporte* | A report to the FTC's Consumer Sentinel | FTC |
| Reported loss / *pérdida declarada* | Money people said they lost. Not verified, not recovered | IC3, FTC |
| Verified fraud / *fraude comprobado* | **Not measured by any source on this site.** Stated explicitly | — |

- **Every number shows its source and unit.** A small label names both, for example "FBI IC3 · complaints · 2025".
  Numbers from different agencies are never added, divided or ranked together.
- **Sparing copy.** No paragraph longer than three sentences on Fraud Radar pages. The methodology lives in Methods.

---

## 4. Page-by-page wireframes and content hierarchy

Legend: `[IMG:name]` image slot (§6) · `[Q]` "Show the Malloy query" disclosure · `▸` collapsed detail.

### 4.1 Home `/` (static, immersive)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ FraudSignal          Fraud Radar▾  Corporate Intelligence▾  Research Lab▾   Get help  EN|ES │
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  Fraud hides in plain sight.                       [IMG: fs-hero-thread]     │
│  We make it visible.                               (red thread enters from   │
│                                                     the image and runs down  │
│  What Americans report to the FBI, the FTC and      the page as the section  │
│  the CFPB about scams and financial fraud —         divider)                 │
│  explained simply, in English and Spanish.                                   │
│                                                                              │
│  [ Explore scams ]  [ Check your state ]   Get help now →                    │
│                                                                              │
├─── red thread ───────────────────────────────────────────────────────────────┤
│  THREE THINGS THE DATA SHOW (each a link to the page that owns it)           │
│  1  $X billion — losses people reported to the FBI in 2025          → Scams  │
│  2  Investment scams: the largest reported losses in 2025 (FBI IC3) → Scams  │
│  3  Latest FBI warning, dd Month yyyy: "title"                      → Warnings│
│      (each line: source · unit · year; no card boxes, editorial rule lines)  │
├──────────────────────────────────────────────────────────────────────────────┤
│  WHAT YOU CAN DO HERE (three questions, three areas)                         │
│  Fraud Radar — Which scams, where, who, and what to do      [IMG: fs-radar]  │
│  Corporate Intelligence — How do banks and payment apps compare?             │
│  Research Lab — How is this measured? Methods, trends, case studies          │
├──────────────────────────────────────────────────────────────────────────────┤
│  YOUR STATE  [ select state ▾ ]  → goes to states.html?s=XX                  │
│  [IMG: fs-geo-globe-us]  caption: "Our data cover the United States only."   │
├──────────────────────────────────────────────────────────────────────────────┤
│  DATA STATUS (one line per source: coverage · last successful update · how often)  │
│  FBI warnings: to 5 Dec 2026 · checked daily │ FBI IC3: 2016–2025 · annual │ │
│  FTC: 2021–2024 Data Books · updated by hand │ CFPB: to Nov 2026 · weekly    │
├──────────────────────────────────────────────────────────────────────────────┤
│ footer: Independent research project by Isabel Sanz Möller /                 │
│         MS Business Analytics — Gonzaga University · Methods · GitHub · EN|ES│
└──────────────────────────────────────────────────────────────────────────────┘
```

The three facts and the data-status line are computed at build time by Malloy queries in `dashboards/home.malloy`.
Data status is read when the page opens from `docs/radar/radar_status.json` and `docs/cfpb_snapshot.json`, so a
daily warnings update needs no rebuild.

### 4.2 Fraud Radar · Scams `scams.html`

Question: *What scams are people reporting, and what do they cost?*

```
H1 question · answer sentence ("In 2025 people reported $X lost to investment scams, the largest of N types.")
Filters (one row): Year [2016–2025 ▾] · Measure [Reported losses | Complaints/victims] · State [All ▾]
─ Chart A: horizontal bars, scam families ranked (FBI IC3), brick = selected family, ink = others
  · the unit label switches with the year: "victims" before 2023, "complaints" from 2023 (IC3 changed its count)
─ Selected family panel (click a bar or choose from a list):
    plain-language description · trend 2016–2025 (line; dashed break at 2022→2023, labelled "count changed")
    · top 5 states by reported loss · official warnings about it (keyword match, linked)
▸ More detail: full table of IC3 crime types (original FBI labels) with family, match quality, values
▸ FTC view (separate panel, national only, 2021–2024): FTC categories with reports and losses,
  labelled "Different agency, different categories — not comparable to the FBI figures above"
▸ How we know: crosswalk quality, Oregon 2024 flag note, [Q]
```

Supported: year × state × scam type for IC3. Not offered: age or payment by scam type (no source has it).

### 4.3 Fraud Radar · States `states.html?s=XX`

Question: *What is happening in my state?*

```
State picker (also on the tile map) · Year
Answer sentence for the state (IC3 complaints per 100,000 residents vs national figure)
─ Tile map (52 equal tiles incl. DC, PR; one-hue ramp), metric: IC3 per 100k | IC3 loss per resident
─ Three source panels, stacked, each with its own heading, unit and year — never merged:
    FBI IC3 (2016–2025): complaints/victims, reported losses, top 5 scam types, age profile (bars)
    FTC (2021–2024): fraud reports per 100k, top FTC categories
    CFPB (to latest month): complaints alleging fraud per 100k, trend
▸ Territories note (Guam, USVI, N. Mariana Is. etc.: IC3 only; missing years shown as gaps, never 0)
▸ How we know · [Q]
```

`state_side_by_side` stays in the model for analysis. In the UI it is three labelled panels, with no combined
figure.

### 4.4 Fraud Radar · People `people.html`

Question: *Who is targeted, and how do scams reach them?*

```
Answer sentence (e.g. FTC 2024: people aged 80 and over reported the highest median loss, $1,650)
Section 1 Age     — FTC national by age band (reports, median loss), 2021–2024
                    + IC3: age profile for a chosen state (link to states.html)
Section 2 Contact — FTC national: how the scammer first made contact (reports, % with loss, median loss)
Section 3 Payment — FTC national: how people paid (reports, losses)
Each section: one chart, one sentence, "FTC Data Book 2024 · national · updated by hand" label
▸ What this does not show: contact or payment by scam type or by state (not published)
```

### 4.5 Fraud Radar · Warnings `warnings.html`

```
Latest FBI warnings (newest first, 20): date · title · category tag · "Read on ic3.gov ↗"
  ES mode: each English-only item carries the badge "En inglés" and a note at the top
Search (title text) · Year filter · Archive count "428 warnings since May 2003"
Note: "The FTC and Investor.gov also publish alerts; their sites refuse automated access, so we link to them" → links
Last checked: from radar_status.json (loaded at view time; daily updates need no site rebuild)
```

The list comes from `docs/radar/alerts_latest.json`. The pipeline writes this small export, about 60 KB, from the
validated alerts table. That lets the page appear instantly without the database engine. The full archive is
searchable from the same file.

### 4.6 Fraud Radar · Help `help.html` (static)

```
"If it is happening now" box: stop, don't pay, call your bank (plain text, no icons)
Report it: IC3 · ReportFraud.ftc.gov · IdentityTheft.gov · CFPB · state AG — each with what it handles
  ES mode: official pages confirmed in Spanish first (7 of the 12 listed; 3 are English-only and 2 unconfirmed, marked as such)
Prevention: 6 short rules, each linked to the official source
[IMG: fs-help-untangle]
```

### 4.7 Corporate Intelligence · Monitor `corporate.html`

```
Question: Which institutions show unusual complaint activity this month?
Answer sentence (N of 14 institutions flagged in Nov 2026)
Table-first: institution · three separate indicators (never a composite) · flag · link to profile
▸ What the indicators mean · ▸ How we know [Q]
```

### 4.8 Compare and profile `compare.html?c=A,B`

The existing Phase 7 page, re-skinned. With one company selected, it shows a profile layout: indicators, trend,
products, and that company's enforcement actions.

### 4.9 Regulatory actions `enforcement.html`

CFPB enforcement actions naming a tracked company: a timeline and the complaint activity before and after each
action. This is the public part of the current enforcement page. No market or price data.

### 4.10 Research Lab

| Page | What it holds |
|---|---|
| `research.html` | Index: the research questions, links, and what is private and why (FactSet licence pending) |
| `trends.html` | One page. "Emerging trends" (largest rises and falls) first, then the explorer for national CFPB trends by fraud type and payment channel |
| `case-studies.html` | Case studies and the event-study design. The stock-return test publicly shows only its status, "results private pending data licence", exactly as today |
| `methods.html` | Classification, indicators, Radar crosswalk and flags, the data-status table, links to `DATA_SOURCES.md` and `data_dictionary.md`, and test reports |

---

## 5. Visual design system

### 5.1 Colour

| Token | Value | Use | Contrast on ivory |
|---|---|---|---|
| `ivory` | #F5F2EA | page background | — |
| `paper` | #FBF9F4 | raised areas (menus, tooltips) | — |
| `ink` | #263543 | text, axes, default chart mark | 11.2:1 |
| `inkSoft` | #5E6B78 | secondary text | 4.88:1 (AA) |
| `brick` | #A6534C | links, the red thread, ONE highlighted mark per chart, focus ring | 4.74:1 (AA text) |
| `dusty` | #B2C3D2 | tints, selected rows, map ramp light end | 1.61 (never text/marks) |
| `sage` | #C4D0BE | tints for "help" and "good" context backgrounds | 1.43 (never text/marks) |
| `rule` | #D9D3C5 | hairlines between sections | — |

**Charts** use a three-tier rule. Most charts are single-series, so they need only the first two:
1. `ink` for the data.
2. `brick` for the one item the sentence talks about.
3. Where several series must be told apart (Compare, up to 4 companies), a categorical set in fixed order:
   **#2D6A9F, #C0503C, #9A6BBF, #4A9A6E**.
   - It passed every check of the dataviz validator on ivory and on white (13 Dec 2026): lightness, chroma,
     colour-blind ΔE ≥ 13.4, normal-vision ΔE ≥ 19.0, contrast ≥ 3:1.
   - Series are also direct-labelled.

**Map:** a single-hue ramp from dusty to ink, checked for steadily increasing lightness when built.

No gradients and no dark mode at submission. The palette is designed for ivory.

### 5.2 Type

| Role | Typeface | Notes |
|---|---|---|
| Headlines, big numbers, pull quotes | **Newsreader** (OFL, self-hosted) | Editorial newspaper serif with optical sizes; full Spanish accents and ¿ ¡ ñ |
| Body, UI, chart labels | **Inter** (OFL, already in the repo) | Tabular figures in tables |

- Fonts are self-hosted as Latin + Latin-1 WOFF2 subsets, under 120 KB in total, with `font-display: swap`.
- If you prefer not to add a new font file, **Gelasio** (already in the repo, OFL) is the fallback headline serif.
- Scale on a 1.25 ratio: H1 56/60 px (desktop) → 36 px (mobile); body 18 px Radar, 16 px tools; captions 13 px
  uppercase-tracked for source labels.

### 5.3 Layout and components

- A 12-column grid at a 1200 px maximum. Text columns are 640 px at most, about 65 characters per line.
  Space is generous: 96–128 px between home sections, 48–64 px on tools.
- Editorial devices instead of cards: hairline rules, numbered lists, large serif numbers with a small source line,
  margin notes. **Cards are used only for** the three home-area entries.
- **Icons:** none, except ↗ (external link), ▾ (menus) and a single ⚠ inside the "happening now" help box.
- **Components** (one shared library, extending `dashboards/_lib`):
  - `Answer` (the question plus a computed sentence), `SourceTag`, `Disclosure`, `QueryView`.
  - `FilterBar` (one row, only supported filters), `LangSwitch`, `ImageSlot`, `Thread` (the red line).
  - `DataStatus`, `Glossary` term.
  - Charts: line, horizontal bar, dot strip, tile map, table. **Five chart forms in total.**

---

## 6. Original image requirements

**Your photographs.** No stock or generated imagery will be added.

**Until your files arrive,** each slot shows an intentional placeholder: an ivory field with a single brick hairline
(the thread), drawn in CSS. Its size matches the final crop, so the layout does not shift when the photo goes in.

**Delivery:**
- Masters go in `assets_src/img/` as sRGB PNG or high-quality JPEG, at the master size below or larger.
- The build turns them into WebP and JPEG at 640/1280/1920/2560 px using macOS `sips` or Pillow, both already
  available. No new service is involved.
- Keep the subject inside the **safe area**, and leave **text space** as noted.

| Filename (master) | Where | Ratio · master size | Composition notes |
|---|---|---|---|
| `fs-hero-thread.jpg` | Home hero (desktop) | 3:2 · 3600×2400 | Subject in right 55%; left 45% calm ivory for the headline; the red thread should exit the frame at the **bottom edge** (≈ 60–75% across) so the page thread continues it |
| `fs-hero-thread-portrait.jpg` | Home hero (mobile) | 4:5 · 2160×2700 | Same scene recomposed; top 35% calm for headline; thread exits bottom centre |
| `fs-radar-trap.jpg` | Home "Fraud Radar" entry; Scams header | 16:9 · 3200×1800 | Digital trap / deception; subject centred; tolerates a 2:1 crop |
| `fs-geo-globe-us.png` | Home "Your state"; States header | 1:1 · 2400×2400, **transparent or ivory background** | Earth oriented to North America/U.S.; no data overlays (we add none); must not suggest global coverage |
| `fs-warnings-signal.jpg` | Warnings header | 16:9 · 3200×1800 | Investigation / signal; quiet left third for the title |
| `fs-help-untangle.jpg` | Help page | 3:2 · 3000×2000 | Protection, the thread being untangled or held; reassuring rather than alarming |
| `fs-corporate-trust.jpg` | Home Corporate entry; Corporate header | 16:9 · 3200×1800 | Trust / institutions (e.g. a ledger, a key, a seal) with the thread |
| `fs-research-lens.jpg` | Home Research entry; Research header | 16:9 · 3200×1800 | Investigation: lens, paper, measurement |
| `fs-og-base.jpg` | Social preview (EN and ES versions composited by `site/og`) | 1.91:1 · 2400×1256 | Calm left 50% for the generated title text |

Also needed for each image:
- **Alt text in English and Spanish.** I will draft both for your review.
- **Credit line.** "Photography: <name>" or your own credit, in the footer.
- **Confirmation that you own the rights** to publish the photo on the site and in social previews.

---

## 7. Animation strategy

Motion carries one idea: **the red thread**, which follows the reader from the hero through the site.

| Where | What | Technique | Reduced motion |
|---|---|---|---|
| Home hero | Photo drifts ≤ 24 px slower than scroll; headline fades up once (300 ms) | CSS `animation-timeline: view()` where supported; otherwise static | Static |
| Home sections | The thread (SVG path) draws itself between sections as they enter view | `stroke-dashoffset` tied to scroll (`animation-timeline: scroll()`); IntersectionObserver fallback draws it once | Drawn fully, no animation |
| Section entries | Text and image fade/translate 12 px, once | IntersectionObserver adds a class | None |
| Globe | Rotates ≤ 6° with scroll | CSS transform on the image | Static |
| Tools | Chart transitions 150 ms on filter change; hover crosshair and tooltip; focus rings in brick | CSS transitions | Instant |
| Links/buttons | Underline grows from left (brick); 120 ms | CSS | Instant |

**Rules:**
- No scroll-jacking, no autoplay video, no motion over 300 ms on analytical pages.
- Every animation is off under `prefers-reduced-motion: reduce`.
- The browser test runs once with reduced motion emulated.
- Motion runs on transform and opacity only, so it does not cause layout shifts.

---

## 8. English and Spanish architecture

### 8.1 How it works

**Language choice**, in order:
1. `?lang=es` in the URL. Shareable; it is also saved.
2. Saved preference (`localStorage["fs-lang"]`).
3. Browser language starting with `es`.
4. Otherwise English.

The switch reads `EN | ES`, with `English / Español` on the mobile panel. No flags.

When the language changes:
- The page re-renders without a reload.
- `<html lang>`, the page title and the meta description update.
- Internal links carry `?lang=` only when it differs from the saved choice.

**Interface text lives in central files:** `i18n/en.json` and `i18n/es.json`. They are organised by area:
`common`, `nav`, `glossary`, `home`, `radar.scams`, `radar.states`, `radar.people`, `radar.warnings`, `help`,
`corporate.*`, `research.*`, `charts`, `findings`.

**Data labels live in one place:** scam families, FTC categories, age bands, contact and payment methods, and
territory names all come from `reference/radar/labels_i18n.csv`. Malloy joins them (the `radar_labels` source), so
a chart's labels arrive already translated. One source of truth, reviewable as a spreadsheet.

**Dynamic findings** use sentence templates with named values, for example
`"In {year}, people in {state} reported {loss} lost to {family}."`. Plurals use `Intl.PluralRules`.
Spanish templates are written as whole sentences, never assembled word by word.

**Formatting** uses `Intl.NumberFormat` and `Intl.DateTimeFormat`:
- English uses `en-US`.
- Spanish uses **`es-US`** (U.S. Spanish: 1,234.5; "5 de diciembre de 2026"; $1.2 mil millones).
- Your review should confirm `es-US` rather than `es-ES` or `es-MX`.

**Official content in English only:**
- FBI warnings are English-only (all 428 are `lang = en`). In Spanish mode they carry an "En inglés" badge.
- Help lists the 7 official pages confirmed in Spanish first. Of the other 5 listed, 3 are English-only and 2 are unconfirmed; they are marked.
- The FTC caveat label `caveat.ftc_dated` already exists in both languages.

### 8.2 Scope for 15 December

| Area | Spanish at submission |
|---|---|
| Shell (navigation, footer, glossary, data status, language switch) | Full |
| Home, Fraud Radar (5 pages), Help | Full (my translations, marked for your review) |
| Corporate Intelligence, Research Lab | Navigation and page titles in Spanish; body text in English with the notice "Esta sección está disponible en inglés." Translation can follow after submission |

**Known limit:** search engines and link previews see the English version. Optional `*.es.html` copies with
`hreflang` and a Spanish preview image can be added later (§13).

---

## 9. Data and Malloy integration

### 9.1 Architecture (unchanged principles)

```
pipeline/ (Python)          →  validated Parquet in docs/ and docs/radar/      (reproducible, tested)
fraudsignal.malloy, radar.malloy  →  semantic models: sources, dimensions, measures, units, guards
dashboards/<page>.malloy    →  named queries per page (givens = filters)
site/prerender.mjs          →  runs every filter-free query at build time (same model, same files)
dashboards/<page>.jsx       →  renders rows; filtered queries run live in the browser (DuckDB-WASM)
site/postbuild.mjs          →  shell, i18n bootstrap, images, static Home/Help, redirects, safety checks
```

**New Malloy pieces:**
- **Page files:** `home.malloy`, `scams.malloy`, `states.malloy`, `people.malloy`, `warnings.malloy`. Most of
  their queries come straight from the 19 Radar sources.
- **Labels:** a `label_en` / `label_es` dimension on each Radar source that has data labels, through the
  `radar_labels` join.
- **`QueryView` disclosure:** shows the exact named Malloy query behind a chart, with a link to the file on GitHub.
  prerender already parses these statements, so this reuses its parser. It makes the semantic layer visible for the
  course. Each chart therefore has a readable, reproducible definition, not an opaque number.

**Static Home and Help.** Their numbers are Malloy query results computed at build time, written into the HTML.
These pages load only a small script for the language switch and the motion (under 30 KB), not the Malloy runtime.

### 9.2 Guards carried forward

- Missing values are never shown as 0: the 46 guards in `radar.malloy` and tests Z1–Z3, G8 and G9.
- Victims are kept separate from complaints, because IC3 changed its count in 2023.
- Oregon 2024 losses are excluded from comparisons but shown as published, with a note.
- FTC data are dated and marked as updated by hand.
- No composite risk score. The three corporate indicators stay separate.

### 9.3 What can be filtered by what

The UI offers only these combinations. A test checks each page's filters against this table.

| Source | Supported | Not available (never implied) |
|---|---|---|
| FBI IC3 | year × state × scam type (counts, losses); year × state × age band (counts, losses) | age × scam type; contact or payment method; anything below state |
| FTC Sentinel | national year × category, × contact method, × payment method, × age band; state × year totals and top categories | state × age, state × method, category × age, category × method |
| CFPB | month × state × institution × product × fraud class | victims, losses (CFPB has no loss field) |
| Across agencies | side-by-side panels, each with its own unit and year | sums, ratios, rankings or charts mixing agencies |

---

## 10. Automation and deployment architecture

**Today:**
- `update-data.yml` (weekly CFPB) rebuilds the whole site, commits `docs/`, then deploys.
- `radar-update.yml` (prepared, inactive) commits only `docs/radar/`.

Once Radar pages exist, two things change:

1. **Daily warnings do not need a rebuild.**
   - Warnings and data status are small JSON files the pages read when opened.
   - So the daily alerts run commits `docs/radar/` (data plus `alerts_latest.json`) and calls `deploy-pages.yml`
     when something changed. Deploying is quick.
   - This is the mechanism already prepared in Phase 8. It only needs the export file added.
2. **New IC3 data do need a rebuild,** because build-time results contain the numbers.
   - The weekly or annual Radar run, after a validated data commit, calls a **shared `site-build.yml`**. It checks
     out main, builds, runs all tests and commits `docs/`, then deploys.
   - **The CFPB workflow uses the same rebuild,** and both use one concurrency group, `fraudsignal-site`. Two
     rebuilds can then never run at once or overwrite each other's HTML. A rebuild always starts from the latest
     main, so it includes both sources' data.
   - **Change to `update-data.yml`:** only its concurrency group name, plus moving its build step into
     `site-build.yml` if you approve. I will show the exact diff before changing it.

**Rules kept from Phase 8:**
- A failed validation keeps the last good data.
- Failures and review requests open a `radar-update` issue.
- Nothing runs on a schedule until the workflow is on main and `FRAUDSIGNAL_RADAR=on`.
- Deployment also needs `FRAUDSIGNAL_RADAR_PUBLISH=on`.
- The push and rebuild logic is tested only in throwaway local repositories, as on 13 Dec.

**Update frequency and coverage by source** (shown on Home and in Methods):

| Source | Coverage | Checked | Updated |
|---|---|---|---|
| FBI warnings | May 2003 → latest | Daily | Automatically, after validation |
| FBI IC3 annual data | 2016–2025 reports | Weekly (release check + one year's page audit) | Automatically once a new report appears |
| FTC Data Book | 2021–2024 editions | — | By hand: ftc.gov refuses automated access (403) |
| CFPB complaints | 2018 → last complete month | Weekly | Automatically (live since Phase 6) |

---

## 11. Performance and accessibility

**Performance budgets** (compressed sizes, checked by a build test):

| Page type | Budget | How |
|---|---|---|
| Home, Help (static) | ≤ 150 KB before images; hero image ≤ 250 KB at 1920 px WebP | No Malloy runtime; inline critical CSS; fonts subset; `fetchpriority="high"` on hero, lazy elsewhere; `srcset` |
| Radar first view (Scams, States, People, Warnings) | Answer + first chart visible without DuckDB | Default-filter queries prerendered; DuckDB-WASM loads only when a filter changes |
| Tools (Compare, Monitor, Trends) | As today (1.9 MB runtime + DuckDB on first filter) | Existing slow/failed-load banner kept |

**Accessibility:**
- WCAG 2.1 AA, checked with axe in Chrome on desktop and mobile, in both languages.
- Every chart has a table view and a one-sentence summary. Colour is never the only signal.
- Visible brick focus ring. Keyboard-operable menus, disclosures, map tiles and filters.
- `lang` is set correctly per page; mixed-language items are marked `lang="en"` inside Spanish pages.
- Reduced motion is respected. Text zooms to 200% without loss. Targets are at least 44 px on mobile.
- Image alt text is required. Decorative thread SVGs use `aria-hidden`.

---

## 12. Testing strategy

**Kept:** all existing suites (model, radar, trends, prerender, update, market, public safety, browser, lint).

**New:**

| Test | Checks |
|---|---|
| `test_i18n` | Every key exists in both languages and none is empty; placeholders match between EN and ES; every data label has an `es` entry; Radar, Home and Help have no English fallbacks in ES mode |
| `test_claims` | Each page's filters match §9.3; no Malloy query or JSX adds or divides measures from different agencies; each number rendered has a `SourceTag` |
| `test_redirects` | Every old address exists and points to its new page |
| `test_images` | Every `ImageSlot` has EN and ES alt text; files within size budget; placeholder used if a master is missing (build never fails on a missing photo) |
| `test_budget` | Home and Help contain no Malloy runtime script; byte budgets in §11 |
| Browser check (extended) | Every page in EN and ES, desktop and mobile; language switch persists across pages; reduced-motion run; axe AA; no horizontal overflow; filters change the numbers |
| Public safety (extended) | No market results, FactSet strings or price/return columns in `docs/`; no `data_private` paths |
| Automation | Push and rebuild races simulated in a throwaway local repository only |

---

## 13. Essential for 15 December vs. optional

### Essential (submission)

| # | Item | Estimate |
|---|---|---|
| E1 | Design system: tokens, fonts, shell, navigation, footer (attribution unchanged), `LangSwitch`, `ImageSlot` placeholders | 3 h |
| E2 | i18n framework, `en.json`/`es.json`, `es-US` formatting, Malloy label join | 3 h |
| E3 | Static Home with three facts, the three areas, state picker, data status, thread motion (reduced-motion safe) | 3 h |
| E4 | Radar: Scams, States (replacing the current state page), Warnings, Help, all in EN and ES | 6 h |
| E5 | Corporate and Research re-skinned and regrouped: Monitor, Compare, Regulatory actions, Lab index, merged Trends, Case studies, Methods with data status | 3 h |
| E6 | Redirects, `alerts_latest.json` export, tests (§12), full build and browser run, review screenshots | 3 h |
| | **Total** | **≈ 21 h** |

21 hours is more than the time left once review is included. **To make 15 December safe, I recommend moving these to
"optional" unless you prefer otherwise:**
- **People page.** Its FTC age, contact and payment charts can be one "How scams reach people" section at the
  bottom of Scams for now.
- **Regulatory actions as its own page.** It can stay a section of Case studies.

That brings the work to about 17 hours.

### Optional (after submission)

- The People page and the standalone Regulatory actions page, if deferred.
- The globe image and its scroll rotation.
- Spanish body text for Corporate Intelligence and Research Lab.
- `*.es.html` copies with `hreflang` and a Spanish preview image.
- Activating the Radar automation, and the shared `site-build.yml` change to the CFPB workflow.
- Company profile polish, and saved selections in the URL for every filter.
- A dark mode built from validated dark steps.

### Approval checkpoints and fallback

1. **Now:** you approve or amend this plan. In particular the Spanish scope (§8.2), the two deferrals above, the
   typeface, and `es-US`.
2. **During the build:** private local preview at http://127.0.0.1:8765/ with screenshots in `review/`.
   No push.
3. **Before publishing:** you approve the result. Publishing then means merging Phase 7, 8 and 9 into main and
   pushing, which needs your explicit go-ahead.
4. **Fallback:** if Phase 9 is not ready in time, the tested Phase 7 site, or Phase 7 + the Phase 8 data, can be
   published instead with your approval. Phase 9 would continue afterwards.

---

## 14. Opportunities to simplify rather than expand

1. **No Radar hub page:** Home is the front door of Fraud Radar.
2. **Merge** Emerging trends and the National trends explorer into one Trends page.
3. **Company profile** = Compare with one company, not a new page.
4. **Data status** is one shared component (Home line and Methods table), not a page.
5. **Five chart forms only;** no gauges, donuts, word clouds or 3-D.
6. **Retire repeated national totals** on inner pages; each figure has one home.
7. **Static Home and Help:** faster and simpler than dashboard pages, and nothing analytical is lost.
8. **Warnings as a small JSON export:** daily updates need no rebuild.
9. **Light mode only** at submission.
10. **Defer** the People page and the standalone Regulatory actions page (§13). Both are sections first.
11. **Retire unused complexity:** the combined `state_side_by_side` view is never shown as one figure; Phase 7's
    `overview.html` duplicate of the home page becomes a redirect.

---

## 15. Decisions needed from you

1. Approve the sitemap (§2), including the renamed addresses with redirects.
2. Spanish scope for 15 December (§8.2) and `es-US` formatting.
3. Headline typeface: Newsreader (new, OFL) or Gelasio (already in the repo).
4. The two deferrals in §13.
5. Image delivery: which of the 9 images (§6) you expect to have before 15 December, and the photo credit line.
6. Whether the one-line concurrency change to `update-data.yml` may be prepared (inactive until you approve
   publishing).

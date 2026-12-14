# FraudSignal semantic model guide

A plain-language tour of the Malloy models behind every number on the FraudSignal website. No Malloy knowledge
is assumed. Each idea comes with an example from the site.

## 1. What a semantic model is, and why the site uses one

A data table holds rows, for example "one row per state, per month, per type of complaint". A chart needs
something different: "complaints alleging fraud per 100,000 residents in Washington, last 12 months". To get
there, you choose rows, add them up, divide by population and label the result.

A **semantic model** writes those choices down once, with names and descriptions:

- what each column means;
- how each total or rate is calculated;
- how tables connect to each other.

Every page then asks the model for named quantities instead of redoing the arithmetic. So:

- a definition such as "complaints alleging fraud" means exactly the same thing on every page;
- a rule such as "never add FBI and FTC counts together" lives in one place;
- anyone can open the model and check how a number was made. Every chart has a **"Show the Malloy query"**
  button for this.

FraudSignal uses [Malloy](https://www.malloydata.dev/), a language for semantic models. Malloy turns each
question into SQL and runs it with DuckDB on small Parquet files published with the site.

## 2. Where the models are

| File | What it describes | Data |
|---|---|---|
| `storage.malloy` | The raw tables (one line each): which Parquet file each comes from | CFPB |
| `fraudsignal.malloy` | The **CFPB model**: complaints, fraud classes, state rates, company indicators, enforcement actions | CFPB, Census, CFPB enforcement actions, SEC EDGAR (tickers) |
| `radar_storage.malloy` | The raw Fraud Radar tables | FBI IC3, FTC, FBI warnings, Census |
| `radar.malloy` | The **Fraud Radar model**: FBI IC3 state reports, FTC Consumer Sentinel, official warnings | FBI IC3, FTC, Census |
| `givens.malloy` | The **filters** a reader can change (years, product, channel, company…) | — |
| `index.malloy`, `radar_index.malloy` | Which sources each model shares with the outside world (its public "menu") | — |
| `dashboards/*.malloy` | One file per page: the **named queries** that page draws | — |
| `site/pages/home.malloy` | The queries for the Home page | — |

In total, the page files hold 82 named queries: 73 in the nine `dashboards/*.malloy` files and 9 in `site/pages/home.malloy`. The two model files define 31 sources (12 CFPB, 19 Fraud Radar).

## 3. The building blocks

### Source

A **source** is a table plus everything the model knows about it. Example from `fraudsignal.malloy`:

```malloy
#" Monthly CFPB complaints by state (2018 onward) joined to Census population for rates per 100,000 residents.
source: state_rates is state_month_t extend {
  join_one: pop is state_population on pop.state = state and pop.received_month = received_month
  ...
}
```

`state_month_t` is the raw table (one row per state, month and complaint category). `state_rates` extends it
with joins, dimensions and measures.

### Dimension: a property of each row

A **dimension** describes one row. You group or filter by it.

```malloy
#" Full state name from Census (null for territories / military / unknown).
dimension: state_name is pop.state_name
```

On the site: the state names in the States page picker and its tables.

### Measure: a calculation over many rows

A **measure** adds up, counts or divides across the rows that match.

```malloy
#" Complaints that allege fraud happened to the consumer.
measure: direct_fraud_complaints is complaints.sum() { where: fraud_class = 'direct_fraud' }
```

On the site: "Complaints alleging fraud" on the Corporate, Compare, States and National trends pages. Because
the filter sits *inside* the measure, every page uses the same definition.

A rate is a measure built from other measures:

```malloy
#" Direct-fraud complaints per 100,000 residents per year (states with population only).
measure: direct_fraud_per_100k is
  complaints.sum() { where: fraud_class = 'direct_fraud' and has_population }
  / nullif(person_years, 0) * 100000
```

`person_years` comes from the population join, so the rate is annualized and exact for any range of months.

On the site: the CFPB map on the States page ("complaints alleging fraud per 100,000 residents").

### Join: connecting two tables

A **join** links each row to a matching row in another table, so its fields can be used together.

| Join | What it connects | Where you see it |
|---|---|---|
| `state_rates` → `state_population` (`join_one: pop`) | each state-month to that state's population in that month | per-capita CFPB rates on the States map |
| `issuer_monitor` → `issuers` (`join_one: issuer ... with issuer_id`) | each company-month to the company's name, ticker and peer group | company names and peer groups on Corporate and Compare |
| `fraud_trends` → `snapshot` (`join_cross: snap`) | every row to the one-row snapshot table, to know the last complete month | "latest 12 complete months" windows everywhere |
| `population_rates` → `state_month_t` (`join_many: cases`) | each state-month's population to *many* complaint rows | rates that stay correct under any complaint filter |
| `ic3_states` → `radar_population` (`join_one: pop`) | FBI state figures to Census population of the same year | "victims/complaints per 100,000" on the States page |
| `ic3_crime` → `scam_family_xwalk` (`join_one: xw`) | each FBI crime type to a shared scam family, with match quality | grouping on the Scams page |
| `state_side_by_side` → FTC state table (`join_one: ftc`) | FBI and FTC figures for the same state and year, **side by side** | the three separate panels per state |
| `ic3_states` → `ic3_year_rules` (`join_one: rules`) | each year to how the FBI counted it (victims or complaints) | the dashed break in FBI series in 2023 |

`join_one` means "at most one match", for example one population figure per state and month. `join_many`
means "possibly several matches". Malloy uses this to avoid double counting when it adds things up: this is
the classic fan-out problem in SQL joins.

### Views and queries

A **view** is a reusable query stored inside a source. A **query** is a question answered with a result table.
Each page's `.malloy` file holds named queries, for example from `dashboards/states.malloy`:

```malloy
#" FBI IC3: every state and territory, every year: counts (victims or complaints), losses, rates.
query: st_ic3 is ic3_states -> {
  group_by: report_year, state, state_name, unit_label, has_population
  aggregate: reported_victims, reported_complaints, reported_losses, victims_per_100k, complaints_per_100k, loss_per_resident
  order_by: report_year desc, state_name
}
```

Read it as: "from the FBI state source, for every year and state, give me these measures". The page then draws
the FBI map and tables from these rows.

### Givens: the reader's filters

A **given** is a named parameter the page can change. They are declared once in `givens.malloy`:

```malloy
YEAR_RANGE :: filter<number> is f'>= 2018'
PRODUCT_GROUP :: filter<string> is f''      // '' = no filter
CHANNEL :: filter<string> is f''
ISSUER :: filter<string> is f'JPM'
INCLUDE_BUREAUS :: boolean is false
```

Queries apply them in `where:`. From the long-run explorer on the National trends page
(`dashboards/trends.malloy`):

```malloy
query: fi_monthly is fraud_trends -> {
  where:
    is_complete_month, not pre_2017_taxonomy, received_year ~ $YEAR_RANGE,
    product_group ~ $PRODUCT_GROUP, channel ~ $CHANNEL,
    (not respondent_is_credit_bureau) or $INCLUDE_BUREAUS
  group_by: received_month
  aggregate: direct_fraud_complaints, direct_fraud_share
}
```

When you change "Years" or "Payment channel" on that page, the same query runs again with the new values,
in your browser.

### Descriptions (`#"`), agent rules (`#(agent)`) and access modifiers

- **`#"`** is a description attached to a source, field or query. It appears in tools that read the model.
  Every source, and nearly every field and query, has one.
- **`#(agent)`** is a rule for an AI assistant or analyst querying the model. It says how to use the data
  correctly. There are 24 such rules. Examples:
  - `#(agent) Complaints are consumer allegations, not verified fraud.` (CFPB)
  - `#(agent) Three SEPARATE indicators; never combine them into one score.` (company indicators)
  - `#(agent) Never compare reported_count across the 2022/2023 unit change.` (FBI)
  - `#(agent) IC3 counts complaints (2023+) or victims (to 2022); FTC counts fraud reports. Compare ranks and
    rates, not sums.` (side by side)
- **Access modifiers** control what a query may use:

  | Modifier | Meaning |
  |---|---|
  | public | the default |
  | `internal` | usable inside the source and sources that extend it, hidden from queries |
  | `private` | usable only where it is defined |

  FraudSignal marks as `internal` the technical join keys (`pop_key`, `xwalk_key`, `ftc_year_key`) and the
  raw issuer-month counts join (`counts`). Queries must use the documented measures, such as
  `scam_complaints`, not the raw columns behind them.
- **Exports:** `index.malloy` and `radar_index.malloy` export only the modelled sources, never the raw `*_t`
  tables.

## 4. The two models in brief

### CFPB model (`fraudsignal.malloy`)

| Source | One row is… | Used for |
|---|---|---|
| `snapshot` | the CFPB snapshot (date, last complete month) | data dates on every page |
| `issuers` | a tracked company (14) | names, tickers, peer groups |
| `fraud_trends` | a national month × product × channel × fraud class | National trends |
| `state_rates`, `population_rates` | a state × month (with population) | States page CFPB panel and map |
| `issuer_monitor` | a company × month with three indicators | Corporate Intelligence, Compare |
| `issuer_products` | a company × month × product group | product mix on Compare |
| `event_windows`, `enforcement_actions` | months around a CFPB action; the actions themselves | Case studies |
| `fraud_taxonomy`, `taxonomy_rules` | a CFPB label combination; a reviewed rule | Methods |

### Fraud Radar model (`radar.malloy`)

| Source | One row is… | Used for |
|---|---|---|
| `ic3_states` | an FBI state total for a year | States map, Home figures |
| `ic3_crime` | an FBI crime type in a state and year | Scams page ranking |
| `ic3_age` | an FBI age band in a state and year | Scams page |
| `ftc_reports`, `ftc_categories`, `ftc_payment`, `ftc_contact`, `ftc_age` | FTC national figures | Scams page |
| `ftc_states`, `ftc_state_top_categories` | FTC state figures | States page |
| `state_side_by_side` | FBI and FTC for the same state and year | States page panels |
| `radar_alerts` | an FBI public service announcement | Latest FBI warnings, Home |
| `ic3_year_rules`, `ic3_record_flags`, `scam_family_xwalk`, `radar_labels`, `radar_population` | lookups | joins above |

Two safeguards are built into the Radar measures:

- **Missing stays missing.** Every sum is written as `pick x.sum() when count() { where: x is not null } > 0
  else null`. If the agency published nothing, the result is empty, never a false 0. One example is Oregon
  2024, where flagged values are excluded.
- **No cross-agency sums.** There is deliberately no measure that adds FBI, FTC and CFPB counts together. A
  test (`tests/test_radar.py`, G3) fails if one is added.

## 5. From model to page

1. **Build time:** `site/prerender.mjs` runs every query that does not depend on a filter and stores the rows
   in the page. Most pages therefore appear without downloading a database.
2. **In the browser:** queries that use givens run in DuckDB-WASM against the same Parquet files when a reader
   changes a filter, for example the company picker on Corporate or the filters of the long-run explorer.
3. **Small calculations in the page:** some sentences and cards combine rows that the queries return, for
   example:
   - the "In short" summary on Corporate;
   - the rise and fall checks on National trends (`dashboards/_lib/trends.js`, tested in
     `tests/test_trends.mjs`);
   - the "Key differences" on Compare.

   They use only rows that queries return.
4. **Two live files that are not queries:** the newest-warnings list and the data status line read
   `radar/alerts_latest.json` and `update_history.json`. These are validated exports written by the update
   pipeline, so warnings can appear between rebuilds. If the warnings file cannot be read, the Warnings page
   falls back to its Malloy query.

## 6. How the model is checked

| Test | What it proves |
|---|---|
| `tests/test_model.py` | Model queries match independently written SQL on the same files |
| `tests/test_radar.py` | FBI/FTC parsers, model results against hand-checked values, guard rails (G1–G9) |
| `tests/test_trends.mjs` | The rise/fall rules on National trends |
| `tests/test_prerender.py` | Build-time results were made from the data now published, no filter-dependent query was prerendered, and the National trends figures match an independent Python/SQL implementation |
| `npx malloyyo lint` | Every page's model compiles and its queries run |

## 7. Try it yourself

```bash
npm run lint                                  # compile every page's model
node tests/compile.mjs dashboards/trends.malloy
echo '[{"id":"x","model_ref":"dashboards/methods.malloy","malloy":"run: mt_radar_ic3"}]' > /tmp/q.json
node tests/run_malloy.mjs /tmp/q.json         # → first and last FBI report year, places covered
```

Or open any chart on the site and press **Show the Malloy query**.

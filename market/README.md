# Market-analysis module (interface contract; no price data yet)

Status: **pending: waiting for licensed stock-price data.** Nothing in this folder
contains or downloads prices or returns. It defines the slot the market data will plug into, so the
rest of the platform (model, tests, dashboard) does not have to change when a licensed source is secured.

## Pre-registered test (fixed before any price data was obtained)

| Element | Specification |
|---|---|
| Hypothesis | Abnormal complaint volume at a company is associated with its later market-adjusted stock return. |
| Signal | Volume z-score in month t, assessed months only, for the 11 listed companies. |
| Outcome | Total return in month t+2 minus the U.S. market return (Kenneth French data library). |
| Why t+2 | Complaints received in month t are published during month t+1; t+2 is the first month entirely after the signal could be known. |
| Statistic | Pooled Spearman rank correlation, two-sided test at 5%. |
| Uncertainty | Bootstrap resampling whole calendar months in three-month blocks, to respect dependence across companies and over time. |
| Reporting | An association is claimed only if the 95% interval excludes zero. A null result is reported with equal prominence. |

The same specification is shown on the site's Research page (`dashboards/_lib/market.jsx`, which also holds
the status text). Licensed access (for example FactSet or WRDS/CRSP through the university) is being explored;
results will be published only as that licence allows.

## What is already in place

The complaint side of the test is complete and published:
- `docs/issuer_indicators.parquet`: `issuer_id`, `month`, `volume_z` (the pre-registered signal),
  `reliability`; signal months from 2019-01.
- `docs/issuers.parquet`: `issuer_id` → `ticker`, `sec_cik`, `is_market_target` (the 11 targets).
- Timing convention: `signal_available_date` = end of month t+1; the first eligible return month is t+2.

## What the module must provide

One table, `market_returns` (issuer × calendar month), with this exact contract:

| Column | Type | Meaning |
|---|---|---|
| `issuer_id` | VARCHAR | Matches `issuers.issuer_id` (only `is_market_target = true`) |
| `month` | DATE | First day of the return month |
| `total_return` | DOUBLE | Monthly total return incl. dividends, decimal (0.012 = 1.2 %) |
| `market_return` | DOUBLE | Value-weighted US market return, same month (Ken French Mkt-RF + RF) |
| `excess_return` | DOUBLE | `total_return − market_return` (the pre-registered outcome) |
| `source` | VARCHAR | Data vendor and retrieval date |
| `license_scope` | VARCHAR | `public_ok` or `local_only`; the bundle may include the table only when `public_ok` |

Rules:
1. **Ticker history.** Use the issuer's security over time (e.g. Block: SQ → XYZ in 2025), keyed by CIK,
   not by today's ticker string.
2. **No fabricated or interpolated returns.** A missing month stays missing; the test drops it.
3. **No publication without verified rights.** If `license_scope = local_only`, the table lives in
   `data_private/` (gitignored), the market page shows only test statistics the license allows, and
   nothing derived row by row from prices is bundled into `docs/`.
4. The pre-registered analysis (above) is run **once**, as specified, before any
   exploratory variant is looked at.

## How it plugs into the model

When the table exists, add to `storage.malloy`:

```malloy
source: market_returns_t is duckdb.table('docs/market_returns.parquet')   // or data_private/ for local-only
```

and in `fraudsignal.malloy` join it to `issuer_monitor` on the **t+2** month:

```malloy
join_one: ret is market_returns_t on ret.issuer_id = issuer_id
  and ret.`month` = received_month + 2 months
```

The Alternative Data Research page then gains the pre-registered result panel. Until then it shows only
the descriptive enforcement-timing view, labelled as such.

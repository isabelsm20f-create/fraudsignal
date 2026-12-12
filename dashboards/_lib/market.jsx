// Stock-return module for the Research page. Self-contained so it can be replaced once licensed price data
// is available: edit MARKET_STATUS (and, later, add a results component) without touching the rest of the page.
// No stock data is shown or bundled anywhere on the site.
import React from "react";
import { DataTable, Note } from "./layout.jsx";
import { fmtInt, fmtMonth } from "./format.js";

export const MARKET_STATUS = {
  state: "awaiting_data", // awaiting_data | licensed | results
  title: "Status: waiting for licensed price data",
  text: [
    "No stock price data has been downloaded. None of the free sources reviewed allows returns to be shown on a public website, and publishing returns calculated from prices does not get around that.",
    "Access to a licensed source, such as FactSet or WRDS/CRSP through the university, is being explored. Results will be published only as that licence allows, which may mean test statistics without return series.",
  ],
};

export const SPEC = [
  { k: "Hypothesis", v: "Abnormal complaint volume at a company is associated with its later market-adjusted stock return." },
  { k: "Signal", v: "Volume z-score in month t, assessed months only, for the 11 listed companies." },
  { k: "Outcome", v: "Total return in month t+2 minus the U.S. market return (Kenneth French data library)." },
  { k: "Why t+2", v: "Complaints received in month t are published during month t+1; t+2 is the first month entirely after the signal could be known." },
  { k: "Statistic", v: "Pooled Spearman rank correlation, two-sided test at 5%." },
  { k: "Uncertainty", v: "Bootstrap resampling whole calendar months in three-month blocks, to respect dependence across companies and over time." },
  { k: "Reporting", v: "An association is claimed only if the 95% interval excludes zero. A null result is reported with equal prominence." },
];

/** sample: rs_market_sample row { issuer_months, companies, first_month, last_month } */
export function MarketModule({ sample }) {
  return (
    <div className="grid-3-2">
      <DataTable maxHeight={9999} caption="Pre-registered specification (fixed before any price data was obtained)"
        columns={[{ key: "k", label: "Element" }, { key: "v", label: "Specification" }]} rows={SPEC} />
      <div>
        <Note kind="caution" title={MARKET_STATUS.title}>
          {MARKET_STATUS.text.map((t, i) => <p key={i}>{t}</p>)}
        </Note>
        <Note kind="info" title="The complaint side is ready">
          <p>{sample ? `${fmtInt(sample.issuer_months)} assessed company-months for ${sample.companies} listed companies, ${fmtMonth(sample.first_month)} to ${fmtMonth(sample.last_month)}.` : "…"}</p>
        </Note>
        <p className="small muted">Exploratory follow-ups, such as other indicators or other lags, will be labelled as such and corrected for multiple testing.</p>
      </div>
    </div>
  );
}

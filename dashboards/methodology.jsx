// Methodology & sources: definitions, classification, indicators, coverage, limitations, reproducibility.
import React, { useState } from "react";
import { Page, Section, DataTable, Note, useQ } from "./_lib/layout.jsx";
import { fmtInt, fmtDate, fmtMonthLong } from "./_lib/format.js";

const CLASS = {
  direct_fraud: "Direct fraud allegation",
  security_related: "Security-related",
  credit_report_identity: "Credit-report identity dispute",
  none: "Not fraud-related",
};

export default function Dashboard() {
  const classes = useQ("methodology");
  const rules = useQ("mt_rules");
  const rel = useQ("mt_reliability");
  const cos = useQ("mt_issuers");
  const meta = useQ("site_meta").first;
  const act = useQ("mt_actions").first;
  const yr = (v) => String(v).slice(0, 4);
  const nCos = cos.rows.length, nListed = cos.rows.filter((r) => r.ticker && r.ticker !== "Private").length;
  const [showRules, setShowRules] = useState(false);
  const total = classes.rows.reduce((a, r) => a + r.complaint_count, 0);

  return (
    <Page
      slug="methodology"
      kicker="Methodology & Sources"
      title="How FraudSignal works"
      standfirst="Where the data comes from, how complaints are classified, how the indicators are calculated, and what the data cannot tell us. Open any section for the detail."
    >
      <Section id="allegations" title="Allegations, not verified fraud">
        <div className="prose">
          <p>Every figure on this site counts complaints submitted to the Consumer Financial Protection Bureau. The CFPB forwards each complaint to the company, publishes it once the company responds or after 15 days, and does not verify the facts the consumer describes. A complaint that alleges fraud therefore records what a consumer reported. It is not a finding that fraud occurred, and it says nothing on its own about whether the company acted wrongly.</p>
          <p>Complaint volumes also reflect how many customers a company has, how much attention an issue receives, and how easy it is to complain. The site compares companies with their own history and with peers, and states with their population, but it cannot remove these effects entirely.</p>
        </div>
      </Section>

      <Section collapsible id="sources" title="Data sources">
        <DataTable
          maxHeight={9999}
          columns={[{ key: "s", label: "Source" }, { key: "u", label: "Used for" }, { key: "c", label: "Coverage" }, { key: "l", label: "Terms" }]}
          rows={[
            { s: <a href="https://www.consumerfinance.gov/data-research/consumer-complaints/">CFPB Consumer Complaint Database</a>, u: "All complaint counts", c: meta ? `${fmtInt(meta.total_complaints)} complaints in the snapshot of ${fmtDate(meta.snapshot_date)}; analysis uses complete months to ${fmtMonthLong(meta.last_complete_month)}` : "", l: "Public domain (CC0)" },
            { s: <a href="https://www.census.gov/programs-surveys/popest.html">U.S. Census Bureau population estimates</a>, u: "Rates per 100,000 residents", c: "States, DC and Puerto Rico, 2018–2025; later years use the 2025 estimate", l: "Public domain" },
            { s: <a href="https://www.consumerfinance.gov/enforcement/actions/">CFPB enforcement actions</a>, u: "Regulatory event dates", c: act ? `${act.actions} actions naming a tracked company, ${yr(act.first_date)}–${yr(act.last_date)}; dates checked on each action page` : "…", l: "Public domain" },
            { s: <a href="https://www.sec.gov/edgar/search/">SEC EDGAR</a>, u: "Ticker and company identifier (CIK) checks", c: nListed ? `The ${nListed} listed companies` : "The listed companies", l: "Public" },
            { s: "FactSet (via Gonzaga University)", u: "Monthly total returns for the stock-return test", c: "11 listed companies, SPY and XLF, January 2018 to November 2026", l: "Academic licence; analysed locally, not redistributed; results pending licence review" },
            { s: <a href="https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html">Kenneth French data library</a>, u: "U.S. market return (Mkt-RF + RF) for the stock-return test", c: "Monthly, to October 2026", l: "Freely available; cited" },
          ]}
        />
        <p className="small muted" style={{ marginTop: 10 }}>Only aggregated tables (under 1 MB in total) are published with the site. The raw CFPB file is processed locally and not redistributed.</p>
      </Section>

      <Section collapsible id="classification" title="Classifying complaints"
        intro="Consumers choose a product, an issue and often a sub-issue when they file. A set of reviewed rules assigns each combination to one of four classes.">
        <div className="grid-2 prose">
          <div>
            <p><strong>Direct fraud allegation.</strong> The consumer reports a scam, an unauthorised transaction, an account or loan opened without consent, a debt that resulted from identity theft, or impersonation. This is the main measure on the site.</p>
            <p><strong>Security-related.</strong> Fraud alerts, security freezes, identity-protection services and lost or stolen cards. These are kept separate because no fraud loss is alleged.</p>
          </div>
          <div>
            <p><strong>Credit-report identity dispute.</strong> A consumer says information on their credit report is not theirs. These disputes are numerous and often template-based, so they are never counted as fraud.</p>
            <p><strong>Not fraud-related.</strong> Everything else. Shares of fraud are calculated against complaints outside credit reporting.</p>
          </div>
        </div>
        <DataTable
          maxHeight={9999}
          caption="All complaints in the snapshot by class and type (every year, every company)"
          columns={[
            { key: "fraud_class", label: "Class", render: (r) => CLASS[r.fraud_class] || r.fraud_class },
            { key: "fraud_type", label: "Type", render: (r) => (r.fraud_type || "–").replace(/_/g, " ") },
            { key: "label_combinations", label: "Label combinations", numeric: true, fmt: fmtInt },
            { key: "complaint_count", label: "Complaints", numeric: true, fmt: fmtInt },
            { key: "s", label: "Share", numeric: true, render: (r) => `${((r.complaint_count / (total || 1)) * 100).toFixed(1)}%` },
          ]}
          rows={classes.rows}
        />
        <p style={{ marginTop: 14 }}>
          <button type="button" className="reset" aria-expanded={showRules} onClick={() => setShowRules((v) => !v)}>
            {showRules ? `Hide the ${rules.rows.length || ""} classification rules` : `Show the ${rules.rows.length || ""} classification rules`}
          </button>
        </p>
        {showRules && (
          <DataTable
            maxHeight={520}
            columns={[
              { key: "rule_id", label: "Rule" },
              { key: "issue", label: "Issue" },
              { key: "sub_issue", label: "Sub-issue", render: (r) => (r.sub_issue === "*" ? "any" : r.sub_issue) },
              { key: "fraud_type", label: "Assigned type", render: (r) => r.fraud_type.replace(/_/g, " ") },
              { key: "confidence", label: "Confidence" },
              { key: "rationale", label: "Reason" },
            ]}
            rows={rules.rows}
          />
        )}
        <p className="small muted" style={{ marginTop: 10 }}>The CFPB changed its product and issue labels in April 2017 and again in August 2023. Trends start in 2018 and the 2023 change is bridged by rules that map old and new labels to the same types; the validation suite checks that the bridge does not create a break.</p>
      </Section>

      <Section collapsible id="indicators" title="The company indicators">
        <div className="grid-2 prose">
          <div>
            <p><strong>Volume.</strong> For company i in month t, with F the number of complaints alleging fraud: z = (ln(1 + F<sub>t</sub>) − mean) / standard deviation, where the mean and standard deviation are taken over ln(1 + F) in the 12 previous months. The current month is never part of its own baseline.</p>
            <p><strong>Fraud share.</strong> The share of the company's complaints outside credit reporting that allege fraud, compared with the 12 previous monthly shares in the same way.</p>
            <p><strong>Growth against peers.</strong> The company's growth over its baseline, ln(1 + F<sub>t</sub>) − mean, minus the median growth of the other companies in its peer group that can be assessed that month.</p>
          </div>
          <div>
            <p><strong>Flags.</strong> Volume or share z of +2 or more; growth at least twice the peer median (a log difference of ln 2 or more, with at least two peers). These are display thresholds set in advance, not significance tests.</p>
            <p><strong>Months not assessed.</strong> Fewer than 12 months of history, or a baseline average below five complaints alleging fraud a month. Months with no variation in the baseline have no z-score.</p>
            <p><strong>Mergers.</strong> When the CFPB re-attributed Discover Bank's complaints to Capital One in April 2026, Capital One's baseline switched to the combined history of both companies.</p>
            <p><strong>Timing.</strong> Complaints received in month t are treated as public by the end of month t+1.</p>
          </div>
        </div>
        <DataTable
          maxHeight={9999}
          caption="Company-months by assessment status, January 2018 to the latest complete month"
          columns={[
            { key: "reliability", label: "Status", render: (r) => ({ ok: "Assessed", low_volume: "Not assessed: low volume", insufficient_history: "Not assessed: under 12 months of history" })[r.reliability] || r.reliability },
            { key: "issuer_months", label: "Company-months", numeric: true, fmt: fmtInt },
            { key: "volume_flag_months", label: "Volume flags", numeric: true, fmt: fmtInt },
            { key: "share_flag_months", label: "Share flags", numeric: true, fmt: fmtInt },
            { key: "peer_flag_months", label: "Peer flags", numeric: true, fmt: fmtInt },
          ]}
          rows={rel.rows}
        />
      </Section>

      <Section collapsible id="companies" title="Companies covered"
        intro="Companies are matched to the exact company names used in CFPB complaints. Tickers and SEC identifiers were checked by hand against SEC EDGAR.">
        <DataTable
          maxHeight={9999}
          columns={[
            { key: "issuer_name", label: "Company" },
            { key: "ticker", label: "Ticker", render: (r) => r.ticker || "Private" },
            { key: "sec_cik", label: "SEC CIK", render: (r) => <span className="num">{r.sec_cik || "–"}</span> },
            { key: "peer_group_label", label: "Peer group" },
            { key: "cfpb_names", label: "CFPB company names" },
          ]}
          rows={cos.rows}
          minWidth={760}
        />
      </Section>

      <Section collapsible id="limits" title="Limitations">
        <div className="prose">
          <ul>
            <li>Complaints are unverified, self-selected and shaped by publicity. They measure what consumers report, not the incidence of fraud.</li>
            <li>The CFPB database is updated continuously and is not a point-in-time archive. The site is rebuilt from a new snapshot each week, after validation, so older months and past indicator values can change slightly. Every update is logged in <a href="./update_history.json">update_history.json</a>.</li>
            <li>A complaint's state is the one the consumer gave. Territories other than Puerto Rico, military addresses and blank states are excluded from rates.</li>
            <li>Classification depends on the labels consumers choose. Some labels mix fraud with other problems; these rules are marked medium confidence.</li>
            <li>Company indicators use {nCos || "a small number of"} companies and a fixed threshold, so some flags will occur by chance. They are descriptive.</li>
            <li>The enforcement-timing analysis covers {act ? act.actions : "…"} actions and {act ? act.pairs : "…"} action–company pairs, with overlapping windows. It is not a statistical test.</li>
            <li>The stock-return test, specified in advance, has been run locally on licensed FactSet data; its results are not shown here until the licence terms are confirmed. Nothing here is investment advice.</li>
          </ul>
        </div>
      </Section>

      <Section collapsible id="reproduce" title="How it is built and checked">
        <div className="grid-2 prose">
          <div>
            <p>A Python and DuckDB pipeline streams the CFPB bulk file (about 20 million complaints), classifies and aggregates it, joins Census population, and computes the company indicators. A validation suite of 26 checks compares the results with the CFPB's public API and with an independent copy of the data before the raw files are deleted.</p>
          </div>
          <div>
            <p>A Malloy semantic model defines every measure on this site. Queries that do not depend on a filter are run when the site is built, so most pages appear without loading a database; queries that depend on a filter run in your browser with DuckDB-WASM against the same published tables. A test suite compares the model's queries with independently written SQL. The site is built with malloyyo and served as static files.</p>
          </div>
        </div>
      </Section>
    </Page>
  );
}

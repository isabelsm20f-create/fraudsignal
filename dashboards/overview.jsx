// Overview (home page): research purpose and coverage, key findings, the national trend and the four sections.
// Every number on this page is computed from the published tables at load time.
import React from "react";
import { Page, Section, ChartFrame, useQ } from "./_lib/layout.jsx";
import { LineChart } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtChange, fmt1, fmtPct, fmtMonth, fmtMonthLong, fmtDate, window12, toDate, SHORT_NAME } from "./_lib/format.js";

const monthOf = (rows, key) => rows.find((r) => String(r.received_month).slice(0, 7) === key);

export default function Dashboard() {
  const head = useQ("overview").first;
  const meta = useQ("site_meta").first;
  const scope = useQ("ov_scope").first;
  const counts = useQ("ov_counts").first;
  const iss = useQ("ov_issuers").first;
  const nStates = useQ("ov_state_count").first;
  const monthly = useQ("ov_monthly");
  const states = useQ("ov_states");
  const nat = useQ("ov_national").first;
  const mon = useQ("ov_monitor").first;
  const flagged = useQ("ov_flagged");
  const idt = useQ("ov_state_idt");
  const jan = useQ("ov_jan2025");
  const ev = useQ("ov_events");

  const last = head && head.latest_complete_month;
  const top = states.rows[0];
  const topIdt = top && idt.rows.find((r) => r.state_name === top.state_name);
  const peak = monthly.rows.reduce((a, r) => (!a || r.direct_fraud_complaints > a.direct_fraud_complaints ? r : a), null);
  const jan25 = monthOf(monthly.rows, "2025-01"), dec24 = monthOf(monthly.rows, "2024-12");
  const janIsPeak = peak && jan25 && peak === jan25;
  // largest month-on-month rise, so the January 2025 headline only claims what the current data show
  const jumps = monthly.rows.slice(1).map((r, i) => ({ r, d: r.direct_fraud_complaints - monthly.rows[i].direct_fraud_complaints }));
  const bigJump = jumps.reduce((a, j) => (!a || j.d > a.d ? j : a), null);
  const janIsJump = bigJump && jan25 && bigJump.r === jan25;
  const janRatio = jan25 && dec24 && dec24.direct_fraud_complaints ? jan25.direct_fraud_complaints / dec24.direct_fraud_complaints : null;
  const yoy = head ? head.direct_fraud_yoy_change : null;
  const janSum = jan.rows.reduce((a, r) => a + r.direct_n, 0);
  const janBase = jan.rows.reduce((a, r) => a + r.baseline_mean_direct_n, 0);
  const evBy = Object.fromEntries(ev.rows.map((r) => [r.window_phase, r]));
  const before = evBy["Before (months -6 to -1)"], at = evBy["Event month (0)"], after = evBy["After (months +1 to +6)"];
  const flaggedNames = flagged.rows.map((r) => SHORT_NAME[r.issuer_id] || r.issuer_name);
  const list = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
  const dots = "…";

  const hero = (
    <div className="wrap hero">
      <div>
        <p className="kicker">Independent research · Consumer complaints and U.S. financial companies</p>
        <h1>What {meta ? (meta.total_complaints / 1e6).toFixed(1) : "19.8"} million consumer complaints show about fraud allegations at U.S. banks and payment companies</h1>
        <p className="standfirst">
          FraudSignal tracks complaints alleging fraud filed with the Consumer Financial Protection Bureau: how they are changing
          nationally and by state, which companies show unusual activity against their own history and their peers, and whether
          that activity lines up with regulatory action. Complaints are consumer allegations, not verified fraud.
        </p>
      </div>
      <section className="coverage tone-blue" aria-labelledby="cov-h">
        <h2 id="cov-h">Data coverage</h2>
        <dl>
          <div><dt>{meta ? fmtInt(meta.total_complaints) : dots}</dt><dd>CFPB complaint records processed, December 2011 to the snapshot of {meta ? fmtDate(meta.snapshot_date) : dots}</dd></div>
          <div><dt>{scope ? fmtInt(scope.direct_fraud_complaints) : dots}</dt><dd>complaints alleging fraud analysed, {scope ? `${fmtMonth(scope.first_month)} – ${fmtMonth(scope.last_month)}` : dots}</dd></div>
          <div><dt>{iss ? iss.companies : dots}</dt><dd>banks and payment companies monitored every month, in {iss ? iss.peer_groups : dots} peer groups</dd></div>
          <div><dt>{nStates ? (nStates.states === 52 ? 50 : nStates.states) : dots}</dt><dd>{!nStates || nStates.states === 52 ? "states, DC and Puerto Rico" : "states and territories"}, with rates per 100,000 residents</dd></div>
          <div><dt>{counts ? counts.actions : dots}</dt><dd>CFPB enforcement actions, dates checked against each action page</dd></div>
        </dl>
      </section>
    </div>
  );

  const findings = [
    {
      tone: "blue", href: "./fraud_intelligence.html", go: "Fraud Intelligence",
      h: head ? (Math.abs(yoy) < 0.005 ? "Complaints alleging fraud were unchanged over a year"
        : `Complaints alleging fraud ${yoy > 0 ? "rose" : "fell"} ${fmtChange(Math.abs(yoy), 0).replace("+", "")} in a year`) : dots,
      b: head && last ? `${fmtInt(head.direct_fraud_last_12m)} complaints in ${window12(last)}, against ${fmtInt(head.direct_fraud_prior_12m)} in the previous 12 months.` : dots,
    },
    {
      tone: "sand", href: "./alternative_data_research.html", go: "Research",
      h: jan25 ? (janIsPeak ? "January 2025 is the largest month since 2018"
        : janIsJump ? "January 2025: the sharpest one-month jump since 2018"
        : janRatio >= 2 ? "January 2025: complaints more than doubled in a month"
        : "January 2025: a sharp one-month rise") : dots,
      b: jan25 && dec24 && janSum ? `${fmtInt(jan25.direct_fraud_complaints)} complaints, against ${fmtInt(dec24.direct_fraud_complaints)} in December 2024. Block (Cash App) and Early Warning Services (Zelle) received ${fmtInt(janSum)} of them, against a usual ${fmtInt(janBase)} a month, after the CFPB sued over Zelle (20 December 2024) and around its Cash App order (16 January 2025).` : dots,
    },
    {
      tone: "sage", href: "./geographic_intelligence.html", go: "Geography",
      h: top && nat ? `${top.state_name}'s rate is ${(top.rate / nat.rate).toFixed(1)} times the national rate` : dots,
      b: top && nat && topIdt ? `${fmt1(top.rate)} complaints alleging fraud per 100,000 residents a year, against ${fmt1(nat.rate)} nationally. ${fmtPct(topIdt.identity_theft_complaints / topIdt.direct_fraud_complaints, 0)} concern debts said to result from identity theft.` : dots,
    },
    {
      tone: "lavender", href: "./corporate_risk_monitor.html", go: "Corporate Risk Monitor",
      h: mon ? `${mon.flagged_issuers} of ${mon.issuer_months} companies flagged in ${fmtMonthLong(mon.received_month)}` : dots,
      b: flagged.loading || !mon ? dots : flagged.rows.length
        ? `${list(flaggedNames)} had unusual complaint activity against their own history or their peers. A flag is not a finding of misconduct.`
        : "No company had unusual complaint activity against its own history or its peers in the latest complete month.",
    },
  ];

  const tiles = [
    { no: "01", tone: "blue", href: "./fraud_intelligence.html", t: "Fraud Intelligence", d: "National trends in complaints alleging fraud, by type of fraud and payment channel, with filters by year and product.",
      k: head ? fmtInt(head.direct_fraud_last_12m) : dots, kt: "complaints in the latest 12 months" },
    { no: "02", tone: "sage", href: "./geographic_intelligence.html", t: "Geographic Intelligence", d: "An interactive map of complaints per 100,000 residents, state rankings, and each state against the national rate.",
      k: nat ? fmt1(nat.rate) : dots, kt: "per 100,000 residents nationally, latest 12 months" },
    { no: "03", tone: "lavender", href: "./corporate_risk_monitor.html", t: "Corporate Risk Monitor", d: `${iss ? iss.companies : "The tracked"} banks and payment companies, each measured against its own history and its peers on three separate indicators.`,
      k: mon ? `${mon.flagged_issuers} of ${mon.issuer_months}` : dots, kt: mon ? `companies flagged, ${fmtMonthLong(mon.received_month)}` : "" },
    { no: "04", tone: "sand", href: "./alternative_data_research.html", t: "Alternative Data Research", d: "Complaint activity before and after CFPB enforcement actions, four case studies, and the stock-return test (results pending licence review).",
      k: counts ? `${counts.actions}` : dots, kt: counts ? `enforcement actions, ${counts.pairs} company pairs` : "" },
  ];

  return (
    <Page slug="overview" hero={hero}>
      <Section id="findings" title="Key findings">
        <ul className="findings" style={{ "--n": 2 }}>
          {findings.map((f, i) => (
            <li key={i} className={`tone-${f.tone}`}>
              <p className="n">{String(i + 1).padStart(2, "0")}</p>
              <p className="h">{f.h}</p>
              <p className="b">{f.b} <a href={f.href}>{f.go} →</a></p>
            </li>
          ))}
        </ul>
        <p className="small muted" style={{ margin: "10px 0 0" }}>
          National and state figures exclude complaints against Equifax, Experian and TransUnion, which are dominated by credit-report disputes.
        </p>
      </Section>

      <Section id="trend">
        <ChartFrame
          title="Complaints alleging fraud, per month"
          sub={`Number of complaints, January 2018 to ${last ? fmtMonthLong(last) : "the latest complete month"}`}
          source="Source: CFPB Consumer Complaint Database; FraudSignal classification of issue and sub-issue labels."
          error={monthly.error}
          table={{
            caption: "Complaints alleging fraud per month",
            columns: [{ key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) }, { key: "direct_fraud_complaints", label: "Complaints", numeric: true, fmt: fmtInt }],
            rows: monthly.rows,
          }}
        >
          <LineChart
            height={380}
            loading={monthly.loading}
            ariaLabel="Line chart of monthly complaints alleging fraud since 2018"
            vlines={jan25 ? [{ x: toDate(jan25.received_month), label: "January 2025" }] : []}
            series={[{ key: "n", label: "Complaints alleging fraud", color: C.blue, values: monthly.rows.map((r) => ({ x: r.received_month, y: r.direct_fraud_complaints })) }]}
          />
        </ChartFrame>
      </Section>

      <Section id="sections" title="Explore the research">
        <div className="tiles">
          {tiles.map((t) => (
            <a key={t.href} href={t.href} className={`tile tone-${t.tone}`}>
              <span className="no">{t.no}</span>
              <span className="t">{t.t}</span>
              <span className="d">{t.d}</span>
              <span className="k"><b>{t.k}</b><span>{t.kt}</span><span className="go" aria-hidden="true">Open →</span></span>
            </a>
          ))}
        </div>
        <a className="methods-link" href="./methodology.html">
          <span className="t">Methodology & Sources</span>
          <span className="d">How complaints are classified, how the indicators work, the data sources and their limits.</span>
          <span aria-hidden="true">→</span>
        </a>
      </Section>

      <Section id="reading" title="Reading the data">
        <div className="grid-2 prose">
          <div>
            <p><strong>Allegations, not verified fraud.</strong> The CFPB publishes complaints after the company responds or after 15 days, and does not verify the facts a consumer describes. A complaint that alleges fraud records what the consumer reports, not what happened.</p>
            <p><strong>Who complains matters.</strong> Complaint volumes depend on company size, publicity, how easy it is to complain and organised filing. Companies are compared with their own history and their peers, and states are compared per resident, rather than as raw totals.</p>
          </div>
          <div>
            <p><strong>Descriptive, not predictive.</strong> The indicators describe unusual complaint activity. They have not been shown to predict enforcement actions or stock returns; a test of the stock-return question was specified in advance and is waiting for licensed price data.</p>
            {before && at && after && (
              <p><strong>Timing is mixed.</strong> Across {before.pairs} action–company pairs there were {before.volume_flag_months} flagged months in the six months before a CFPB action, {at.volume_flag_months} in the month of the action and {after.volume_flag_months} in the six months after. <a href="./alternative_data_research.html">See the research page</a>.</p>
            )}
          </div>
        </div>
      </Section>
    </Page>
  );
}

// Alternative Data Research: complaints around CFPB enforcement actions (descriptive), case studies,
// and the status of the pre-registered stock-return test. Event selection is URL view-state.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, Note, DataTable, useQ } from "./_lib/layout.jsx";
import { LineChart } from "./_lib/charts.jsx";
import { MarketModule } from "./_lib/market.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtZ, fmtMonth, fmtMonthLong, fmtDate, fmtDateShort, toDate } from "./_lib/format.js";

const ZELLE = "early-warning-services-llc-bank-of-america-na-jpmorgan-chase-bank-na-wells-fargo-bank-na";
const REL = { central: "Central", partial: "Partly", none: "Not fraud-related" };
const PHASES = ["Before (months -6 to -1)", "Event month (0)", "After (months +1 to +6)"];
const PHASE_LABEL = { "Before (months -6 to -1)": "6 months before", "Event month (0)": "Month of the action", "After (months +1 to +6)": "6 months after" };

export default function Dashboard() {
  const [event, setEvent] = useUrlState("event", ZELLE);
  const acts = useQ("alternative_data_research");
  const win = useQ("rs_windows");
  const sum = useQ("rs_summary");
  const mkt = useQ("rs_market_sample").first;

  // one row per action, with the named companies
  const actions = [];
  acts.rows.forEach((r) => {
    let a = actions.find((x) => x.event_slug === r.event_slug);
    if (!a) { a = { ...r, companies: [] }; actions.push(a); }
    a.companies.push(r.issuer_label);
  });
  const cur = actions.find((a) => a.event_slug === event) || actions.find((a) => a.event_slug === ZELLE);
  const curRows = win.rows.filter((r) => cur && r.event_slug === cur.event_slug);
  const issuers = [...new Set(curRows.map((r) => r.issuer_id))];
  const at = (slug, id, m) => win.rows.find((r) => r.event_slug === slug && r.issuer_id === id && r.months_from_event === m) || {};

  // summary matrix
  const cell = (rel, ph) => sum.rows.filter((r) => (rel == null || r.fraud_relevance === rel) && r.window_phase === ph)
    .reduce((a, r) => ({ f: a.f + r.volume_flag_months, n: a.n + r.months_with_z, p: a.p + r.pairs }), { f: 0, n: 0, p: 0 });
  const relOrder = ["central", "partial", "none"];
  const matrix = [...relOrder.map((rel) => ({ rel, label: REL[rel] })), { rel: null, label: "All actions" }].map((row) => ({
    ...row, pairs: cell(row.rel, PHASES[0]).p, cells: PHASES.map((ph) => cell(row.rel, ph)),
  }));
  const all = matrix[matrix.length - 1];

  const z = (r) => (r && r.volume_z != null ? fmtZ(r.volume_z) : "–");
  const zelle = ["EWS", "BAC", "JPM", "WFC"].map((id) => ({ id, m0: at(ZELLE, id, 0), m1: at(ZELLE, id, 1) }));
  const blk = { m0: at("block-inc", "XYZ", 0), mm1: at("block-inc", "XYZ", -1) };
  const wfc = { m1: at("wells-fargo-bank-na-2022", "WFC", 1), m0: at("wells-fargo-bank-na-2022", "WFC", 0), mm1: at("wells-fargo-bank-na-2022", "WFC", -1) };
  const bac = { mm1: at("bank-of-america-na-2", "BAC", -1), m0: at("bank-of-america-na-2", "BAC", 0), m1: at("bank-of-america-na-2", "BAC", 1) };
  const ready = win.rows.length > 0;
  const maxOf = (arr, f) => arr.reduce((a, b) => (f(b) > f(a) ? b : a));
  const zMin = ready ? maxOf(zelle, (q) => -(q.m0.volume_z ?? 0)).m0 : null, zMax = ready ? maxOf(zelle, (q) => q.m0.volume_z ?? 0).m0 : null;
  const outcome = (r) => (r.later_outcome === "Post order" ? "CFPB status: post order" : r.later_outcome);
  const dots = "…";
  const findings = [
    { tone: "lavender", h: "Timing is mixed",
      b: ready ? `Across ${all.pairs} action–company pairs there were ${all.cells[0].f} flagged company-months in the six months before an action, ${all.cells[1].f} in the month of the action and ${all.cells[2].f} in the six months after. There is no consistent lead or lag.` : dots },
    { tone: "blue", h: "Zelle: every named company spiked after the lawsuit",
      b: ready ? `None of the four was flagged in December 2024, the month of the lawsuit. In January 2025 all four were: ${zelle.map((q) => `${q.id} ${z(q.m1)}`).join(", ")} standard deviations above their baselines.` : dots },
    { tone: "sand", h: "Some spikes are complaint waves, not fraud surges",
      b: ready ? `Block in January 2025 and Wells Fargo in January 2023 received more complaints alleging fraud, but complaints of all kinds rose faster, so the share alleging fraud fell (share z ${fmtZ(blk.m0.share_z)} and ${fmtZ(wfc.m1.share_z)}).` : dots },
    { tone: "rose", h: "The stock-return test has not been run",
      b: "The test was specified in advance and is waiting for licensed price data. No stock returns are shown on this site." },
  ];

  return (
    <Page
      slug="alternative_data_research"
      kicker="Alternative Data Research"
      title="Do complaint spikes come before regulatory action, or after it?"
      standfirst="This page compares complaint activity at the tracked companies with the timing of 12 CFPB enforcement actions that named them, and sets out the planned test of whether unusual complaint activity is related to later stock returns. The evidence so far is descriptive and rests on a small number of events."
    >
      <Section id="findings" title="Key findings">
        <ul className="findings" style={{ "--n": 2 }}>
          {findings.map((f, i) => (
            <li key={i} className={`tone-${f.tone}`}>
              <p className="n">{String(i + 1).padStart(2, "0")}</p>
              <p className="h">{f.h}</p>
              <p className="b">{f.b}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="windows" title="Complaints around each action"
        intro="The volume indicator for each named company from six months before to six months after the action. Month 0 is the calendar month in which the action was filed.">
        <div className="field" style={{ marginBottom: 18 }}>
          <label htmlFor="ev">Enforcement action</label>
          <select id="ev" value={cur ? cur.event_slug : ""} onChange={(e) => setEvent(e.target.value)} style={{ maxWidth: 640 }}>
            {actions.map((a) => <option key={a.event_slug} value={a.event_slug}>{fmtDateShort(a.event_date)} — {a.companies.map((c) => c.replace(/ \(.*\)$/, "")).join(", ")}: {a.subject}</option>)}
          </select>
        </div>
        <div className="grid-2-1">
          {cur ? (
            <ChartFrame
              title={`Volume indicator around the action of ${fmtDate(cur.event_date)}`}
              sub="Standard deviations from each company's previous 12 months; +2 or more is flagged"
              legend={issuers.map((id, i) => ({ color: C.series[i], label: (curRows.find((r) => r.issuer_id === id) || {}).issuer_label }))}
              source="Sources: CFPB Consumer Complaint Database; CFPB enforcement action pages."
              error={win.error}
              table={{
                columns: [
                  { key: "c", label: "Company", render: (r) => r.issuer_label },
                  { key: "months_from_event", label: "Month", numeric: true, render: (r) => (r.months_from_event > 0 ? "+" : "") + r.months_from_event },
                  { key: "m", label: "Calendar month", render: (r) => fmtMonth(r.received_month) },
                  { key: "direct_n", label: "Complaints alleging fraud", numeric: true, fmt: fmtInt },
                  { key: "eligible_n", label: "All complaints", numeric: true, fmt: fmtInt },
                  { key: "volume_z", label: "Volume z", numeric: true, fmt: fmtZ },
                ],
                rows: curRows,
              }}
            >
              <LineChart
                height={340} xType="linear" xFmt={(v) => (v === 0 ? "Month 0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}`)}
                yFmt={(v) => String(v)} valueFmt={fmtZ} loading={win.loading}
                ariaLabel="Volume z-scores for the named companies in the six months before and after the action"
                refLines={[{ y: 2, label: "Flag threshold (+2)" }]}
                vlines={[{ x: 0, label: "Action filed" }]}
                series={issuers.map((id, i) => ({
                  key: id, label: (curRows.find((r) => r.issuer_id === id) || {}).issuer_label, color: C.series[i],
                  values: curRows.filter((r) => r.issuer_id === id).map((r) => ({ x: r.months_from_event, y: r.reliability === "ok" ? r.volume_z : null })),
                }))}
                tipExtra={(x) => { const r = curRows.find((q) => q.months_from_event === x); return r ? fmtMonthLong(r.received_month) : null; }}
              />
              {curRows.some((r) => r.event_month_is_mixed) && (
                <p className="small muted" style={{ marginTop: 6 }}>The action was filed on {fmtDate(cur.event_date)}, so month 0 includes days both before and after it.</p>
              )}
            </ChartFrame>
          ) : <div className="placeholder" style={{ height: 420 }}>Loading data…</div>}
          <aside className="note info" style={{ margin: 0 }} aria-label="Selected action">
            {cur ? (
              <>
                <p className="small" style={{ margin: "0 0 4px", color: C.inkSoft }}>Filed {fmtDate(cur.event_date)} · {cur.action_type}</p>
                <p><strong><a href={cur.url}>{cur.subject}</a></strong></p>
                <p className="small" style={{ margin: "0 0 10px" }}>Companies named: {cur.companies.join("; ")}</p>
                <p className="small" style={{ margin: "0 0 10px" }}>Fraud in the action: <strong>{REL[cur.fraud_relevance]}</strong></p>
                <p className="small">Later outcome: {outcome(cur)}.</p>
              </>
            ) : <p>Loading…</p>}
          </aside>
        </div>
      </Section>

      <Section id="summary" title="Across all actions" intro="Months with a volume flag, out of the company-months that could be assessed, by how central fraud was to the action.">
        <DataTable
          maxHeight={9999}
          columns={[
            { key: "label", label: "Fraud in the action" },
            { key: "pairs", label: "Action–company pairs", numeric: true, fmt: fmtInt },
            ...PHASES.map((ph, j) => ({ key: ph, label: PHASE_LABEL[ph], numeric: true, render: (r) => <>{r.cells[j].f} <span className="dim">of {r.cells[j].n}</span></> })),
          ]}
          rows={matrix}
          rowClass={(r) => (r.rel == null ? "total" : "")}
          minWidth={620}
        />
        {ready && (
          <Note kind="finding" title="What this shows, and what it does not">
            <p>With {all.pairs} action–company pairs, windows that overlap for Bank of America in 2022–23, and no comparison group of months without actions, these counts are not a statistical test. They do not support a general claim that complaint spikes follow, or precede, enforcement actions.</p>
          </Note>
        )}
      </Section>

      {ready && (
        <Section id="cases" title="Case studies">
          <div className="grid-2 prose">
            <div>
              <h3>Zelle, December 2024</h3>
              <p>The CFPB sued Early Warning Services, which operates Zelle, and three banks on 20 December 2024. In December none of the four had a flag (volume z between {z(zMin)} and {z(zMax)}). In January 2025 all four were flagged: {zelle.map((q) => `${q.id} ${z(q.m1)}`).join(", ")}. By February they were back within their usual range. The CFPB voluntarily dismissed the lawsuit on 4 March 2025.</p>
              <h3>Cash App, January 2025</h3>
              <p>On 16 January 2025 the CFPB ordered Block, which operates Cash App, to pay $175 million and fix its handling of fraud. Block had {fmtInt(blk.m0.direct_n)} complaints alleging fraud that month (volume z {z(blk.m0)}), against {fmtInt(blk.mm1.direct_n)} in December. All complaints about Block rose even more, to {fmtInt(blk.m0.eligible_n)}, so the share alleging fraud fell (share z {fmtZ(blk.m0.share_z)}). Daily data show the surge on 15–18 January, around the filing date, so the order within that week is not established.</p>
            </div>
            <div>
              <h3>Wells Fargo, December 2022</h3>
              <p>After the CFPB's order of 20 December 2022, Wells Fargo's complaints alleging fraud rose to {fmtInt(wfc.m1.direct_n)} in January 2023 (volume z {z(wfc.m1)}). Its complaints of all kinds rose much more, to {fmtInt(wfc.m1.eligible_n)} from {fmtInt(wfc.m0.eligible_n)} in December, so the fraud share fell (share z {fmtZ(wfc.m1.share_z)}). As with Block, the rise looks like a broad wave of complaints rather than a rise in fraud alone.</p>
              <h3>Bank of America, July 2022</h3>
              <p>This action concerned unemployment-benefit prepaid cards frozen by an automated fraud filter. Here the complaints came first: Bank of America was flagged in June 2022, the month before the order (volume z {z(bac.mm1)}, share z {fmtZ(bac.mm1.share_z)}), and stayed close to the threshold for several months after it ({z(bac.m0)} in July, {z(bac.m1)} in August).</p>
            </div>
          </div>
        </Section>
      )}

      <Section id="market" title="Stock returns: the planned test"
        intro="The project's original question is whether unusual complaint activity is followed by unusual stock returns. The test was specified before any price data was obtained, so the result cannot shape the method.">
        <MarketModule sample={mkt} />
      </Section>

      <Section id="actions" title="All enforcement actions"
        intro="Twelve CFPB enforcement actions between 2018 and 2025 named at least one of the tracked companies. Dates are the initial filing date on each CFPB action page, checked against the source on 10 December 2026.">
        <DataTable
          maxHeight={9999}
          columns={[
            { key: "d", label: "Filed", render: (r) => <span className="num" style={{ whiteSpace: "nowrap" }}>{fmtDateShort(r.event_date)}</span> },
            { key: "c", label: "Companies named", render: (r) => r.companies.join("; ") },
            { key: "s", label: "Subject", render: (r) => <a href={r.url}>{r.subject}</a> },
            { key: "r", label: "Fraud", render: (r) => REL[r.fraud_relevance] },
            { key: "o", label: "Type and later outcome", render: (r) => <>{r.action_type}. <span className="dim">{outcome(r)}.</span></> },
          ]}
          rows={actions}
          minWidth={760}
        />
        <p className="small muted" style={{ marginTop: 10 }}>"Fraud" is FraudSignal's reading of the CFPB summary: whether fraud or unauthorised activity is central to the action, part of it, or not involved. Subjects are summarised from the CFPB action pages; follow the links for the full text.</p>
      </Section>
    </Page>
  );
}

// Corporate Risk Monitor (centrepiece): three separate indicators for 14 companies; never combined.
import React from "react";
import { filters, useGiven } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, Note, DataTable, Figures, More, useQ, selectedValue } from "./_lib/layout.jsx";
import { LineChart, BarChart, Heatmap, TipRows } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmt1, fmtPct, fmtChange, fmtZ, fmtMonth, fmtMonthLong, fmtDateShort, fmtTickPct, toDate } from "./_lib/format.js";

const RELIABILITY = { ok: "", low_volume: "Low volume", insufficient_history: "Short history" };
const pctFromLog = (v) => (v == null ? null : Math.exp(v) - 1);

function FlagList({ r }) {
  const f = [r.flag_volume && "Volume", r.flag_share && "Share", r.flag_peer && "Peers"].filter(Boolean);
  if (!f.length) return <span className="dim">–</span>;
  return <span className="flag">{f.join(", ")}</span>;
}
const zCell = (z, ok) => (z == null ? <span className="dim">–</span> : <span style={{ fontWeight: ok && z >= 2 ? 700 : 400 }}>{fmtZ(z)}</span>);

function CompanySelect({ list }) {
  const g = useGiven("ISSUER");
  const cur = selectedValue(g.value) || "JPM";
  const groups = [...new Set(list.map((r) => r.peer_group_label))];
  return (
    <div className="field big">
      <label htmlFor="f-issuer">Company</label>
      <select id="f-issuer" value={cur} onChange={(e) => g.set(filters.oneOf(e.target.value))}>
        {groups.map((gr) => (
          <optgroup key={gr} label={gr}>
            {list.filter((r) => r.peer_group_label === gr).map((r) => (
              <option key={r.issuer_id} value={r.issuer_id}>{r.issuer_name}{r.ticker ? ` (${r.ticker})` : ""}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

function zColor(z, c) {
  if (c.reliability !== "ok" || z == null) return "#FFFFFF";
  if (z >= 2) return C.div.hi2;
  if (z >= 1) return C.div.hi1;
  if (z > -1) return C.div.mid;
  if (z > -2) return C.div.lo1;
  return C.div.lo2;
}

export default function Dashboard({ givens }) {
  const issuerGiven = useGiven("ISSUER");
  const selectIssuer = (id) => { issuerGiven.set(filters.oneOf(id)); const el = document.getElementById("company"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); };

  const card = useQ("corporate_risk_monitor", givens);
  const series = useQ("cm_series", givens);
  const info = useQ("cm_issuer", givens).first;
  const mix = useQ("cm_mix", givens).first;
  const heat = useQ("cm_heatmap", givens);
  const events = useQ("cm_events", givens);
  const list = useQ("cm_issuer_list");

  const latest = card.first && card.first.received_month;
  const curId = selectedValue(issuerGiven.value) || "JPM";
  const s = series.rows;
  const name = info ? info.issuer_name : "";
  const proforma = s.some((r) => r.baseline_regime === "proforma");
  const flagged = s.filter((r) => r.flag_volume || r.flag_share || r.flag_peer).slice().reverse();
  const vlines = events.rows.map((e) => ({ x: new Date(Date.UTC(toDate(e.event_date).getUTCFullYear(), toDate(e.event_date).getUTCMonth(), 1)), label: "CFPB action" }));
  const labelOf = Object.fromEntries(list.rows.map((r) => [r.issuer_id, `${r.issuer_name}${r.ticker ? ` (${r.ticker})` : ""}`]));
  const shortOf = Object.fromEntries(list.rows.map((r) => [r.issuer_id, r.ticker || r.issuer_id]));
  const groupOf = Object.fromEntries(list.rows.map((r) => [r.issuer_id, r.peer_group_label]));

  const byPeer = {};
  card.rows.forEach((r) => { (byPeer[r.peer_group_label] = byPeer[r.peer_group_label] || []).push(r); });
  const scoreRows = [];
  Object.entries(byPeer).forEach(([g, rs]) => { scoreRows.push({ group: g }); rs.slice().sort((a, b) => (b.volume_z ?? -99) - (a.volume_z ?? -99)).forEach((r) => scoreRows.push(r)); });

  const heatCols = [...new Set(heat.rows.map((r) => String(r.received_month)))].sort();
  const heatRows = list.rows.map((r) => ({ key: r.issuer_id, label: labelOf[r.issuer_id], short: shortOf[r.issuer_id] }));
  const heatCells = heat.rows.map((r) => ({
    row: r.issuer_id, col: r.received_month, value: r.volume_z, flag: r.flag_volume, reliability: r.reliability,
    tip: <TipRows title={`${labelOf[r.issuer_id] || r.issuer_id}, ${fmtMonth(r.received_month)}`} rows={[
      { k: "Volume z-score", v: r.reliability === "ok" ? fmtZ(r.volume_z) : "not assessed" },
      { k: "Complaints alleging fraud", v: fmtInt(r.direct_n) },
    ]} note={[r.flag_volume && "Volume flag", r.flag_share && "Share flag", r.flag_peer && "Peer flag"].filter(Boolean).join(" · ") || (r.reliability !== "ok" ? RELIABILITY[r.reliability] : null)} />,
  }));

  const cur = s.length ? s[s.length - 1] : null;
  const ok = cur && cur.reliability === "ok";
  const notAssessed = cur && !ok ? `Not assessed this month (${RELIABILITY[cur.reliability].toLowerCase()})` : null;
  const glance = [
    { tone: "blue", label: cur ? `Complaints alleging fraud, ${fmtMonthLong(cur.received_month)}` : "Complaints alleging fraud",
      value: cur ? fmtInt(cur.direct_n) : "…",
      context: cur ? (cur.baseline_upper_direct_n != null ? `Expected range ${fmtInt(cur.baseline_lower_direct_n)}–${fmtInt(cur.baseline_upper_direct_n)}; 12-month average ${fmt1(cur.baseline_mean_direct_n)}` : "No baseline yet") : "" },
    { tone: cur && cur.flag_volume ? "rose" : "sage", flagged: cur && cur.flag_volume, label: "1 · Volume indicator",
      value: cur ? fmtZ(cur.volume_z) : "…", unit: "SD",
      context: cur ? (notAssessed || (cur.flag_volume ? "Flagged: +2 or more above the company's own baseline" : "Within the usual range (flag at +2)")) : "" },
    { tone: cur && cur.flag_share ? "rose" : "lavender", flagged: cur && cur.flag_share, label: "2 · Fraud share",
      value: cur ? fmtPct(cur.fraud_share) : "…",
      context: cur ? `${fmtPct(cur.baseline_pooled_share)} in the previous 12 months; share z ${fmtZ(cur.share_z)}${cur.flag_share ? " · flagged" : ""}` : "" },
    { tone: cur && cur.flag_peer ? "rose" : "sand", flagged: cur && cur.flag_peer, label: "3 · Growth against peers",
      value: cur ? fmtChange(pctFromLog(cur.peer_rel_growth_log), 0) : "…",
      context: cur ? (cur.peer_rel_growth_log == null ? "Not assessed this month" : `Relative to the peer median (${cur.n_peers} peers); flag at +100%${cur.flag_peer ? " · flagged" : ""}`) : "" },
  ];

  const mixRows = mix ? [
    ["Unauthorized transaction", mix.unauthorized_complaints], ["Scam", mix.scam_complaints],
    ["Account or loan opened without consent", mix.new_account_complaints], ["Debt from identity theft", mix.identity_theft_complaints],
    ["Impersonation", mix.impersonation_complaints],
  ].map(([label, value]) => ({ key: label, label, value })).sort((a, b) => b.value - a.value) : [];

  return (
    <Page
      slug="corporate_risk_monitor"
      kicker="Corporate Risk Monitor"
      title={`Unusual fraud-complaint activity at ${list.rows.length ? list.rows.length + " " : ""}banks and payment companies`}
      standfirst="Each company is compared with its own previous 12 months and with its peers on three separate indicators. A flag marks unusual complaint activity; it is not evidence of misconduct."
      filterBar={<>
        <CompanySelect list={list.rows} />
        <p className="filter-note" style={{ flexBasis: "auto", margin: 0, alignSelf: "center", maxWidth: 520 }}>
          {latest ? `Latest complete month: ${fmtMonthLong(latest)}. ` : ""}You can also choose a company from the table or the grid further down.
        </p>
      </>}
    >
      <Section id="company">
        <div className="co-title">
          <h2>{name || "…"}</h2>
          {info && <span className="peer">{info.ticker ? `${info.ticker} · ` : "Private company · "}{info.peer_group_label}</span>}
        </div>
        {info && <p className="small muted" style={{ margin: "0 0 18px" }}>CFPB company names: {info.cfpb_names}{info.sec_cik ? ` · SEC CIK ${info.sec_cik}` : ""}</p>}
        <Figures items={glance} />
        {proforma && (
          <Note title="Change in how complaints are recorded">
            <p>The CFPB stopped attributing complaints to Discover Bank after March 2026, and Capital One's complaints rose by a similar amount from April 2026. From April 2026 this series and its baseline combine Capital One and Discover Bank.</p>
          </Note>
        )}

        <ChartFrame
          title="1 · Complaints alleging fraud, per month, and the expected range"
          sub="Number of complaints. The shaded band is the range the previous 12 months would lead us to expect (volume z between −2 and +2)."
          legend={[
            { color: C.blue, label: "Complaints alleging fraud" },
            { type: "box", color: C.pastel.blue, label: "Expected range" },
            { type: "dot", color: C.rose, label: "Volume flag" },
            ...(vlines.length ? [{ color: C.axis, label: "CFPB enforcement action naming the company" }] : []),
          ]}
          error={series.error}
          table={{
            columns: [
              { key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) },
              { key: "direct_n", label: "Complaints", numeric: true, fmt: fmtInt },
              { key: "lo", label: "Expected range", numeric: true, render: (r) => r.baseline_upper_direct_n == null ? "–" : `${fmtInt(r.baseline_lower_direct_n)} – ${fmtInt(r.baseline_upper_direct_n)}` },
              { key: "volume_z", label: "Volume z", numeric: true, fmt: fmtZ },
              { key: "f", label: "Flag", render: (r) => r.flag_volume ? "Volume" : "" },
            ],
            rows: s,
          }}
        >
          <LineChart
            height={360} loading={series.loading} vlines={vlines}
            ariaLabel={`Monthly complaints alleging fraud for ${name}, with the expected range and flagged months`}
            series={[{ key: "n", label: "Complaints", color: C.blue, values: s.map((r) => ({ x: r.received_month, y: r.direct_n })) }]}
            band={{ label: "Expected range", color: C.pastel.blue, values: s.map((r) => ({ x: r.received_month, y0: r.baseline_lower_direct_n, y1: r.baseline_upper_direct_n })) }}
            markers={s.filter((r) => r.flag_volume).map((r) => ({ x: r.received_month, y: r.direct_n, color: C.rose }))}
            tipExtra={(t) => { const r = s.find((x) => +toDate(x.received_month) === t); return r ? `Volume z ${fmtZ(r.volume_z)}${r.reliability !== "ok" ? ` · ${RELIABILITY[r.reliability]}` : ""}${r.flag_volume ? " · flagged" : ""}` : null; }}
          />
        </ChartFrame>

        <div className="grid-2">
          <ChartFrame
            title="2 · Share of complaints that allege fraud"
            sub="Percentage of the company's complaints outside credit reporting"
            legend={[{ color: C.blue, label: "This month" }, { type: "dash", color: C.sand, label: "Previous 12 months" }, { type: "dot", color: C.rose, label: "Share flag" }]}
            error={series.error}
            table={{
              columns: [
                { key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) },
                { key: "fraud_share", label: "Share", numeric: true, fmt: fmtPct },
                { key: "baseline_pooled_share", label: "Previous 12 months", numeric: true, fmt: fmtPct },
                { key: "share_z", label: "Share z", numeric: true, fmt: fmtZ },
                { key: "eligible_n", label: "All complaints", numeric: true, fmt: fmtInt },
              ],
              rows: s,
            }}
          >
            <LineChart
              height={270} loading={series.loading} yFmt={fmtTickPct} valueFmt={fmtPct}
              ariaLabel={`Monthly share of ${name}'s complaints that allege fraud, with the previous 12-month share`}
              series={[
                { key: "s", label: "Share alleging fraud", color: C.blue, values: s.map((r) => ({ x: r.received_month, y: r.fraud_share })) },
                { key: "b", label: "Previous 12 months", color: C.sand, dash: true, values: s.map((r) => ({ x: r.received_month, y: r.baseline_pooled_share })) },
              ]}
              markers={s.filter((r) => r.flag_share).map((r) => ({ x: r.received_month, y: r.fraud_share, color: C.rose }))}
              tipExtra={(t) => { const r = s.find((x) => +toDate(x.received_month) === t); return r ? `Share z ${fmtZ(r.share_z)} · ${fmtInt(r.eligible_n)} complaints in total` : null; }}
            />
          </ChartFrame>
          <ChartFrame
            title="3 · Growth compared with peers"
            sub="Change in complaints alleging fraud against each company's own 12-month baseline"
            legend={[{ color: C.blue, label: name ? (info && info.ticker) || name : "Company" }, { color: C.sand, label: "Peer median" }, { type: "dot", color: C.rose, label: "Peer flag" }]}
            error={series.error}
            table={{
              columns: [
                { key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) },
                { key: "g", label: "Company", numeric: true, render: (r) => fmtChange(pctFromLog(r.growth_log), 0) },
                { key: "p", label: "Peer median", numeric: true, render: (r) => fmtChange(pctFromLog(r.peer_median_growth_log), 0) },
                { key: "n_peers", label: "Peers", numeric: true, fmt: fmtInt },
              ],
              rows: s,
            }}
          >
            <LineChart
              height={270} loading={series.loading} yFmt={fmtTickPct} valueFmt={(v) => fmtChange(v, 0)}
              ariaLabel={`Growth in complaints alleging fraud at ${name} compared with the peer median`}
              series={[
                { key: "c", label: "Company", color: C.blue, values: s.map((r) => ({ x: r.received_month, y: pctFromLog(r.growth_log) })) },
                { key: "p", label: "Peer median", color: C.sand, values: s.map((r) => ({ x: r.received_month, y: pctFromLog(r.peer_median_growth_log) })) },
              ]}
              markers={s.filter((r) => r.flag_peer).map((r) => ({ x: r.received_month, y: pctFromLog(r.growth_log), color: C.rose }))}
            />
          </ChartFrame>
        </div>

        <div className="grid-3-2">
          <div>
            <h3 style={{ marginBottom: 10 }}>Flagged months</h3>
            {flagged.length ? (
              <DataTable
                maxHeight={360}
                columns={[
                  { key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) },
                  { key: "direct_n", label: "Complaints", numeric: true, fmt: fmtInt },
                  { key: "volume_z", label: "Volume z", numeric: true, fmt: fmtZ },
                  { key: "share_z", label: "Share z", numeric: true, fmt: fmtZ },
                  { key: "p", label: "vs peers", numeric: true, render: (r) => fmtChange(pctFromLog(r.peer_rel_growth_log), 0) },
                  { key: "f", label: "Flags", render: (r) => <FlagList r={r} /> },
                ]}
                rows={flagged}
              />
            ) : <p className="muted small">{series.loading ? "Loading…" : "No flagged months."}</p>}
            {events.rows.length > 0 && (
              <>
                <h3 style={{ margin: "26px 0 10px" }}>CFPB enforcement actions naming this company</h3>
                <DataTable
                  columns={[
                    { key: "d", label: "Date", render: (r) => fmtDateShort(r.event_date) },
                    { key: "t", label: "Subject", render: (r) => <a href={r.url}>{r.subject}</a> },
                    { key: "o", label: "Later outcome", render: (r) => r.later_outcome },
                  ]}
                  rows={events.rows}
                />
              </>
            )}
          </div>
          <ChartFrame
            title="What the complaints allege"
            sub="Complaints alleging fraud by type, latest 12 complete months"
            source={mix ? `Source: CFPB Consumer Complaint Database. Also ${fmtInt(mix.security_complaints)} security-related complaints (fraud alerts, freezes, lost cards) with no fraud loss alleged.` : undefined}
          >
            <BarChart rows={mixRows} loading={!mix} ariaLabel={`Complaints alleging fraud at ${name} by type, latest 12 months`} />
          </ChartFrame>
        </div>
      </Section>

      <Section id="scorecard" title={latest ? `All 14 companies, ${fmtMonthLong(latest)}` : "All 14 companies"}
        intro="The three indicators for every company in the latest month. Values of +2 or more are in bold; flags apply only to months that can be assessed. Select a name to show that company above.">
        {card.error ? <div className="err">This table could not be loaded: {String(card.error).slice(0, 200)}</div> : (
          <DataTable
            maxHeight={9999}
            rowKey={(r) => r.group || r.issuer_id}
            selected={curId}
            rowClass={(r) => (r.group ? "group" : "")}
            minWidth={820}
            columns={[
              { key: "c", label: "Company", render: (r) => r.group ? r.group : <button type="button" className="link" style={{ whiteSpace: "nowrap" }} onClick={() => selectIssuer(r.issuer_id)}>{r.issuer_label}</button> },
              { key: "direct_n", label: "Complaints alleging fraud", numeric: true, render: (r) => r.group ? "" : fmtInt(r.direct_n) },
              { key: "b", label: "Baseline average", numeric: true, render: (r) => r.group ? "" : fmt1(r.baseline_mean_direct_n) },
              { key: "volume_z", label: "Volume z", numeric: true, render: (r) => r.group ? "" : zCell(r.volume_z, r.reliability === "ok") },
              { key: "fraud_share", label: "Fraud share", numeric: true, render: (r) => r.group ? "" : <>{fmtPct(r.fraud_share)} <span className="dim">vs {fmtPct(r.baseline_pooled_share)}</span></> },
              { key: "share_z", label: "Share z", numeric: true, render: (r) => r.group ? "" : zCell(r.share_z, r.reliability === "ok") },
              { key: "p", label: "Growth vs peer median", numeric: true, render: (r) => r.group ? "" : fmtChange(pctFromLog(r.peer_rel_growth_log), 0) },
              { key: "f", label: "Flags", render: (r) => r.group ? "" : (r.reliability !== "ok" ? <span className="dim">{RELIABILITY[r.reliability]}</span> : <FlagList r={r} />) },
            ]}
            rows={card.loading && !card.rows.length ? [] : scoreRows}
          />
        )}
        <p className="small muted" style={{ marginTop: 10 }}>Growth against peers is a ratio: +100% means the company's complaints, relative to its own baseline, were double what the peer median growth would give. That is the flag threshold.</p>
      </Section>

      <Section id="grid" title="All companies, latest 24 months"
        intro="Volume z-scores by company and month. Click a company name to show it above.">
        <ChartFrame
          title="Volume indicator by company and month"
          sub="Standard deviations from each company's own previous 12 months"
          legend={[
            { type: "box", color: C.div.lo2, label: "−2 or lower" },
            { type: "box", color: C.div.lo1, label: "−2 to −1" },
            { type: "box", color: C.div.mid, label: "−1 to +1" },
            { type: "box", color: C.div.hi1, label: "+1 to +2" },
            { type: "box", color: C.div.hi2, label: "+2 or higher" },
            { type: "box", color: "#FFFFFF", label: "Not assessed (blank)" },
          ]}
          error={heat.error}
          table={{
            columns: [
              { key: "i", label: "Company", render: (r) => labelOf[r.issuer_id] || r.issuer_id },
              { key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) },
              { key: "direct_n", label: "Complaints", numeric: true, fmt: fmtInt },
              { key: "volume_z", label: "Volume z", numeric: true, render: (r) => r.reliability === "ok" ? fmtZ(r.volume_z) : "not assessed" },
            ],
            rows: heat.rows,
          }}
        >
          <Heatmap rows={heatRows} cols={heatCols} cells={heatCells} colorFor={zColor} selectedRow={curId}
            groupOf={(k) => groupOf[k]} onRowSelect={selectIssuer} loading={heat.loading}
            ariaLabel="Grid of volume z-scores for 14 companies over the latest 24 months. The table view lists every value." />
          <p className="small muted" style={{ marginTop: 6 }}>A white dot marks a volume flag.</p>
        </ChartFrame>
      </Section>

      <Section id="method" title="How to read the monitor">
        <More title="How the three indicators are calculated" id="indicators">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "8px 40px" }} className="prose small wide">
            <div>
              <h3>1 · Volume</h3>
              <p className="muted" style={{ margin: "2px 0 8px" }}>Is the company receiving more complaints alleging fraud than usual?</p>
              <p>How far this month's count sits from the company's own previous 12 months, in standard deviations (a z-score on a log scale). Flagged at +2 or more.</p>
            </div>
            <div>
              <h3>2 · Fraud share</h3>
              <p className="muted" style={{ margin: "2px 0 8px" }}>Are the company's complaints more often about fraud than usual?</p>
              <p>The share of its complaints (outside credit reporting) that allege fraud, against the previous 12 months. Flagged at +2 standard deviations or more.</p>
            </div>
            <div>
              <h3>3 · Growth against peers</h3>
              <p className="muted" style={{ margin: "2px 0 8px" }}>Is the company's increase larger than its peers'?</p>
              <p>The company's growth over its own baseline minus the median growth of the other companies in its peer group. Flagged when the company's complaints, measured against its own baseline, are at least double what the peer median growth would give.</p>
            </div>
          </div>
          <p className="small muted" style={{ maxWidth: 860, margin: 0 }}>Months are not assessed when a company averaged fewer than five complaints alleging fraud a month in the baseline, or has less than 12 months of history. Banks and card issuers are compared with each other; payment and fintech companies with each other. The indicators are kept separate and never combined into a single score. Full formulas are on the <a href="./methodology.html#indicators">methodology page</a>.</p>
        </More>
        <More title="What a flag does and does not mean" id="limits">
          <div className="grid-2 prose">
            <div>
              <p>A flag says that complaints alleging fraud were unusually high for that company in that month, judged against its own recent history or its peers. It does not show that fraud happened, that the company did anything wrong, or that the company handled complaints poorly.</p>
              <p>Thresholds of two standard deviations, and twice the peer median, are display conventions chosen in advance. They are not significance tests, and with {list.rows.length || "several"} companies checked every month some flags are expected by chance.</p>
            </div>
            <div>
              <p>Complaint counts follow customer numbers, news coverage, product launches, and changes in how the CFPB records company names. Mergers are handled explicitly (Capital One and Discover); other reporting changes may not be.</p>
              <p>Comparing peers removes shared shocks only in part. A peer median does not remove reporting bias that affects a whole group.</p>
            </div>
          </div>
        </More>
      </Section>
    </Page>
  );
}

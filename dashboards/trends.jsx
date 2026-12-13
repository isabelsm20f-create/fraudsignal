// Emerging trends: the clearest rises and falls in complaints alleging fraud, by type, payment method,
// state and institution. The latest complete months are compared with the same months a year earlier;
// only changes that are large, clear and based on enough complaints are highlighted (rules in
// dashboards/_lib/trends.js). Everything is computed from build-time query results and refreshed weekly.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, More, Note, DataTable, useQ } from "./_lib/layout.jsx";
import { Sparkline } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtChange, fmtDate, rangeLabel } from "./_lib/format.js";
import { allTrends, rankTrends, computeTrends, TREND_DIMENSIONS, TREND_DEFAULTS } from "./_lib/trends.js";

const STATUS = {
  rise: "Clear rise", fall: "Clear fall", no_clear_change: "No clear change", too_few: "Too few complaints",
  not_comparable: "Not comparable (recording change)", new: "New category",
};
const linkFor = (t) =>
  t.dimension === "issuer" ? `./compare.html?~cmp=${encodeURIComponent(t.key)}`
    : t.dimension === "state" ? `./geographic_intelligence.html?~state=${encodeURIComponent(t.key)}`
      : "./fraud_intelligence.html";
const span = (lo, hi) => `${fmtChange(lo, 0)} to ${fmtChange(hi, 0)}`;

function TrendCard({ t, last, w }) {
  const n = t.series.length;
  const shade = [{ from: n - 12 - w, to: n - 13, color: "#EFE4CC" }, { from: n - w, to: n - 1, color: "#F2DDD8" }];
  return (
    <article className={`tcard ${t.status}`}>
      <p className="dim">{t.dimLabel}</p>
      <h3><a href={linkFor(t)}>{t.label}</a></h3>
      <p className="chg">{fmtChange(t.change, 0)}<small>{t.status === "rise" ? "rise" : "fall"}</small></p>
      <p className="txt">{fmtInt(t.a)} complaints in {rangeLabel(last, w - 1)}, against {fmtInt(t.b)} in {rangeLabel(last, 11 + w, 12)}.</p>
      <Sparkline values={t.series} shade={shade} height={48} color={t.status === "fall" ? C.blue : C.rose} fill={null}
        ariaLabel={`Monthly complaints alleging fraud, ${t.label}, latest ${n} months; the compared periods are shaded`} />
      <p className="small soft" style={{ margin: "2px 0 8px", fontSize: 12 }}>Last {n / 12} years; shaded: the two periods compared</p>
      <div className="foot">
        <span className={`badge ${t.certainty === "High" ? "high" : ""}`}>{t.certainty} certainty</span>
        <span>likely {span(t.lo95, t.hi95)}</span>
      </div>
    </article>
  );
}

export default function Dashboard() {
  const meta = useQ("site_meta").first;
  const national = useQ("trends").rows;
  const data = Object.fromEntries(TREND_DIMENSIONS.map((d) => [d.query, useQ(d.query).rows]));
  const [win, setWin] = useUrlState("w", "3");
  const w = win === "12" ? 12 : 3;
  const last = meta && meta.last_complete_month;

  const all = last ? allTrends(data, last, w) : [];
  const { rises, falls } = rankTrends(all);
  const nat = last ? computeTrends(national.map((r) => ({ key: "all", label: "All", received_month: r.received_month, n: r.n })), last, { window: w, minN: 100 })[0] : null;
  const checked = all.filter((t) => t.status !== "too_few" && t.status !== "not_comparable").length;
  const periodA = last ? rangeLabel(last, w - 1) : "…", periodB = last ? rangeLabel(last, 11 + w, 12) : "…";

  const order = Object.fromEntries(TREND_DIMENSIONS.map((d, i) => [d.id, i]));
  const tableRows = all.slice().sort((a, b) => order[a.dimension] - order[b.dimension] || (Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0)));

  return (
    <Page
      slug="trends"
      kicker="Emerging trends"
      title="What is changing in fraud complaints"
      standfirst="Every week FraudSignal compares the latest complete months with the same months a year earlier, for each type of fraud, payment method, state and institution, and highlights only changes that are large and clear."
      filterBar={
        <>
          <div className="field">
            <span className="label" id="w-l">Compare</span>
            <div className="seg" role="radiogroup" aria-labelledby="w-l">
              {[["3", "Latest 3 months"], ["12", "Latest 12 months"]].map(([v, l]) => (
                <label key={v}><input type="radio" name="w" value={v} checked={String(w) === v} onChange={() => setWin(v)} />{l}</label>
              ))}
            </div>
          </div>
          <p className="filter-note" style={{ flexBasis: "auto", margin: 0, alignSelf: "center" }}>
            Each against the same months a year earlier, so seasonal patterns cancel out.
          </p>
        </>
      }
    >
      <div style={{ height: 26 }} />
      <p className="period">
        <span>Comparing <b>{periodA}</b> with <b>{periodB}</b></span>
        <span>{checked} categories with enough complaints to check</span>
        {nat && nat.change != null ? <span>All complaints alleging fraud: <b>{fmtChange(nat.change, 0)}</b> ({fmtInt(nat.b)} → {fmtInt(nat.a)})</span> : null}
        {meta ? <span className="muted">CFPB data of {fmtDate(meta.snapshot_date)}</span> : null}
      </p>

      <Section id="rising" title={`Clear rises${rises.length ? ` (${rises.length})` : ""}`}>
        {rises.length ? (
          <div className="trend-grid">{rises.map((t) => <TrendCard key={t.dimension + t.key} t={t} last={last} w={w} />)}</div>
        ) : <div className="empty-card">{last ? `No category rose clearly in ${periodA} against a year earlier.` : "Loading…"}</div>}
      </Section>

      <Section id="falling" title={`Clear falls${falls.length ? ` (${falls.length})` : ""}`}>
        {falls.length ? (
          <div className="trend-grid">{falls.map((t) => <TrendCard key={t.dimension + t.key} t={t} last={last} w={w} />)}</div>
        ) : <div className="empty-card">{last ? `No category fell clearly in ${periodA} against a year earlier.` : "Loading…"}</div>}
      </Section>

      <Note kind="caution" title="A change in complaints is not necessarily a change in fraud">
        <p>More complaints can mean more fraud, but also more awareness, news coverage, a company encouraging customers to complain, or a change in how the CFPB labels complaints. Use these trends as a starting point for questions, not as conclusions.</p>
      </Note>

      <Section id="details" title="Details">
        <More title={`All ${all.length} categories, with the checks applied (${checked} had enough complaints to check)`}>
          <DataTable
            maxHeight={520}
            minWidth={720}
            columns={[
              { key: "dimLabel", label: "Category" },
              { key: "label", label: "Name" },
              { key: "b", label: periodB, numeric: true, fmt: fmtInt },
              { key: "a", label: periodA, numeric: true, fmt: fmtInt },
              { key: "change", label: "Change", numeric: true, render: (r) => fmtChange(r.change, 0) },
              { key: "ci", label: "Likely range (95%)", numeric: true, render: (r) => (r.lo95 == null ? "–" : span(r.lo95, r.hi95)) },
              { key: "status", label: "Result", render: (r) => STATUS[r.status] + (r.certainty ? ` (${r.certainty.toLowerCase()} certainty)` : "") },
            ]}
            rows={tableRows}
          />
        </More>
        <More title="How the checks work">
          <div className="prose">
            <p>For every category, FraudSignal counts complaints alleging fraud in the latest {w === 3 ? "three" : "twelve"} complete months and in the same months a year earlier. Comparing the same months removes seasonal patterns. Complaints against the three credit bureaus are left out, as elsewhere on the site.</p>
            <p>A change is highlighted only when all of these hold:</p>
            <ul>
              <li>both periods have enough complaints: at least {TREND_DIMENSIONS.find((d) => d.id === "type").minN} nationally and for institutions, and at least {TREND_DIMENSIONS.find((d) => d.id === "state").minN} for a state;</li>
              <li>the change is at least {Math.round(TREND_DEFAULTS.minChange * 100)}% up or down;</li>
              <li>it is clearly larger than ordinary ups and downs: an approximate 95% interval for the change does not include zero. The interval is widened by how much the category's monthly count normally varies, measured over the 12 months before the latest period;</li>
              <li>the category was recorded the same way in both periods. Capital One, for example, is not compared across April 2026, when the CFPB began recording Discover complaints under it.</li>
            </ul>
            <p><b>High certainty</b> means a stricter 99% interval also excludes zero. With {checked} categories checked, a few highlighted changes could still arise by chance; high-certainty changes are less likely to.</p>
            <p>The latest months can still be revised slightly: the CFPB adds late complaints and removes some for several weeks. The weekly update re-checks everything with the newest data.</p>
          </div>
        </More>
      </Section>
    </Page>
  );
}

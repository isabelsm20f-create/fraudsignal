// Emerging trends: the clearest rises and falls in complaints alleging fraud, by type, payment method,
// state and institution. The latest complete months are compared with the same months a year earlier;
// only changes that are large, clear and based on enough complaints are highlighted (rules in
// dashboards/_lib/trends.js). Everything is computed from build-time query results and refreshed weekly.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, More, Note, DataTable, useQ, useLang, t, label } from "./_lib/layout.jsx";
import { Sparkline } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtChange, fmtDate, rangeLabel } from "./_lib/format.js";
import { allTrends, rankTrends, computeTrends, TREND_DIMENSIONS, TREND_DEFAULTS } from "./_lib/trends.js";

const T = (k, v) => t(`trd.${k}`, v);
const STATUS = (s) => T(`status.${s}`);
const CERT = (c) => (c ? T(`cert.${c}`) : "");
/** The category's name in the page language: fraud types and payment channels are translated;
    state and institution names are proper names and stay as published. */
const nameOf = (x) => (x.dimension === "type" ? label("fraudType", x.key) : x.dimension === "channel" ? label("channel", x.key) : x.label);
const dimOf = (x) => T(`dim.${x.dimension}`);
const linkFor = (t) =>
  t.dimension === "issuer" ? `./compare.html?~cmp=${encodeURIComponent(t.key)}`
    : t.dimension === "state" ? `./states.html?~state=${encodeURIComponent(t.key)}`
      : "./fraud_intelligence.html";
const span = (lo, hi) => T("span", { lo: fmtChange(lo, 0), hi: fmtChange(hi, 0) });

function TrendCard({ t, last, w }) {
  const n = t.series.length;
  const shade = [{ from: n - 12 - w, to: n - 13, color: "#EFE4CC" }, { from: n - w, to: n - 1, color: "#F2DDD8" }];
  return (
    <article className={`tcard ${t.status}`}>
      <p className="dim">{dimOf(t)}</p>
      <h3><a href={linkFor(t)}>{nameOf(t)}</a></h3>
      <p className="chg">{fmtChange(t.change, 0)}<small>{t.status === "rise" ? T("riseLc") : T("fallLc")}</small></p>
      <p className="txt">{T("cardTxt", { a: fmtInt(t.a), pa: rangeLabel(last, w - 1), b: fmtInt(t.b), pb: rangeLabel(last, 11 + w, 12) })}</p>
      <Sparkline values={t.series} shade={shade} height={48} color={t.status === "fall" ? C.blue : C.rose} fill={null}
        ariaLabel={T("sparkAria", { name: nameOf(t), n })} />
      <p className="small soft" style={{ margin: "2px 0 8px", fontSize: 12 }}>{T("sparkNote", { y: n / 12 })}</p>
      <div className="foot">
        <span className={`badge ${t.certainty === "High" ? "high" : ""}`}>{T("certBadge", { c: CERT(t.certainty) })}</span>
        <span>{T("likely", { range: span(t.lo95, t.hi95) })}</span>
      </div>
    </article>
  );
}

export default function Dashboard() {
  useLang();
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
      meta="trd"
      kicker={T("kicker")}
      title={T("title")}
      standfirst={T("standfirst")}
      filterBar={
        <>
          <div className="field">
            <span className="label" id="w-l">{T("compare")}</span>
            <div className="seg" role="radiogroup" aria-labelledby="w-l">
              {[["3", T("w3")], ["12", T("w12")]].map(([v, l]) => (
                <label key={v}><input type="radio" name="w" value={v} checked={String(w) === v} onChange={() => setWin(v)} />{l}</label>
              ))}
            </div>
          </div>
          <p className="filter-note" style={{ flexBasis: "auto", margin: 0, alignSelf: "center" }}>
            {T("filterNote")}
          </p>
        </>
      }
    >
      <div style={{ height: 26 }} />
      <p className="period">
        <span>{T("comparing")} <b>{periodA}</b> {T("with")} <b>{periodB}</b></span>
        <span>{T("checked", { n: checked })}</span>
        {nat && nat.change != null ? <span>{T("allFraud")}: <b>{fmtChange(nat.change, 0)}</b> ({fmtInt(nat.b)} → {fmtInt(nat.a)})</span> : null}
        {meta ? <span className="muted">{T("dataOf", { date: fmtDate(meta.snapshot_date) })}</span> : null}
      </p>

      <Section id="rising" title={`${T("rises")}${rises.length ? ` (${rises.length})` : ""}`}>
        {rises.length ? (
          <div className="trend-grid">{rises.map((t) => <TrendCard key={t.dimension + t.key} t={t} last={last} w={w} />)}</div>
        ) : <div className="empty-card">{last ? T("noRise", { p: periodA }) : t("common.loading")}</div>}
      </Section>

      <Section id="falling" title={`${T("falls")}${falls.length ? ` (${falls.length})` : ""}`}>
        {falls.length ? (
          <div className="trend-grid">{falls.map((t) => <TrendCard key={t.dimension + t.key} t={t} last={last} w={w} />)}</div>
        ) : <div className="empty-card">{last ? T("noFall", { p: periodA }) : t("common.loading")}</div>}
      </Section>

      <Note kind="caution" title={T("cautionTitle")}>
        <p>{T("caution")}</p>
      </Note>

      <Section id="details" title={T("details")}>
        <More title={T("allTitle", { n: all.length, k: checked })}>
          <DataTable
            maxHeight={520}
            minWidth={720}
            columns={[
              { key: "dimLabel", label: T("category"), render: dimOf },
              { key: "label", label: T("name"), render: nameOf },
              { key: "b", label: periodB, numeric: true, fmt: fmtInt },
              { key: "a", label: periodA, numeric: true, fmt: fmtInt },
              { key: "change", label: T("change"), numeric: true, render: (r) => fmtChange(r.change, 0) },
              { key: "ci", label: T("ci"), numeric: true, render: (r) => (r.lo95 == null ? "–" : span(r.lo95, r.hi95)) },
              { key: "status", label: T("result"), render: (r) => STATUS(r.status) + (r.certainty ? ` (${T("certLc", { c: CERT(r.certainty).toLowerCase() })})` : "") },
            ]}
            rows={tableRows}
          />
        </More>
        <More title={T("howTitle")}>
          <div className="prose">
            <p>{T("how1", { w: T(w === 3 ? "three" : "twelve") })}</p>
            <p>{T("how2")}</p>
            <ul>
              <li>{T("howA", { n: TREND_DIMENSIONS.find((d) => d.id === "type").minN, s: TREND_DIMENSIONS.find((d) => d.id === "state").minN })}</li>
              <li>{T("howB", { p: Math.round(TREND_DEFAULTS.minChange * 100) })}</li>
              <li>{T("howC")}</li>
              <li>{T("howD")}</li>
            </ul>
            <p><b>{T("highTitle")}</b> {T("how3", { n: checked })}</p>
            <p>{T("how4")}</p>
          </div>
        </More>
      </Section>
    </Page>
  );
}

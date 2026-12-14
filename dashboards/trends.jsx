// National trends (Research Lab). Part 1, recent changes: the clearest rises and falls in complaints alleging fraud, by type, payment method,
// state and institution. The latest complete months are compared with the same months a year earlier;
// only changes that are large, clear and based on enough complaints are highlighted (rules in
// dashboards/_lib/trends.js). Everything is computed from build-time query results and refreshed weekly.
// Part 2, long-run explorer (#explorer, formerly fraud_intelligence.html): complaints alleging fraud since 2018
// by type, payment channel and product, narrowed by the givens (years, product, channel, credit bureaus).
import React, { useEffect, useRef, useState } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import {
  Page, Section, More, Note, DataTable, Figures, ChartFrame, useQ, YearRange, YEARS_ALL, GivenSelect, GivenCheck, ResetButton, useLang, t, label,
} from "./_lib/layout.jsx";
import { Sparkline, LineChart, BarChart, Dumbbell, SmallMultiples } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtPct, fmtChange, fmtDate, fmtMonth, rangeLabel, window12, fmtTickPct } from "./_lib/format.js";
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
      : "#explorer";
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


// ---------------------------------------------------------------- part 2: long-run explorer
const TYPE_ORDER = ["identity_theft", "unauthorized_transaction", "scam", "new_account_fraud", "impersonation"];
const FI = (k, v) => t(`fi.${k}`, v);
const typeName = (k) => label("fraudType", k);

function Explorer({ givens }) {
  const [measure, setMeasure] = useUrlState("measure", "count");
  const period = useQ("fraud_intelligence", givens);
  const latest = useQ("fi_latest", givens);
  const monthly = useQ("fi_monthly", givens);
  const types = useQ("fi_types", givens);
  const typeYear = useQ("fi_type_year", givens);
  const channels = useQ("fi_channels", givens);
  const products = useQ("fi_product_options");
  const chans = useQ("fi_channel_options");

  const p = period.first, l = latest.first;
  const last = l && l.latest_complete_month;
  // January 2025 note: every figure and the "largest month" wording come from the published tables
  const natM = useQ("fi_national_months").rows;
  const jan = useQ("fi_jan2025").rows;
  const byM = (k) => natM.find((r) => String(r.received_month).slice(0, 7) === k);
  const j25 = byM("2025-01"), d24 = byM("2024-12");
  const janPeak = j25 && natM.every((r) => r.direct_fraud_complaints <= j25.direct_fraud_complaints);
  const janN = jan.reduce((a, r) => a + r.direct_n, 0), janB = jan.reduce((a, r) => a + r.baseline_mean_direct_n, 0);
  const janText = j25 && d24 && jan.length === 2
    ? FI("jan", { lead: FI(janPeak ? "janPeak" : "janPlain"), n: fmtInt(janN), avg: fmtInt(Math.round(janB / 10) * 10), dec: fmtInt(d24.direct_fraud_complaints), janN: fmtInt(j25.direct_fraud_complaints) })
    : "…";
  const range = p && p.first_month ? `${fmtMonth(p.first_month)} – ${fmtMonth(p.last_month)}` : FI("selPeriod");
  const typeTotal = types.rows.reduce((a, r) => a + (r.direct_fraud_complaints || 0), 0);

  const filterBar = (
    <>
      <YearRange />
      <GivenSelect name="PRODUCT_GROUP" label={FI("fProduct")} allLabel={FI("fProductAll")} options={products.rows.map((r) => ({ value: r.product_group, text: label("product", r.product_group) }))} />
      <GivenSelect name="CHANNEL" label={FI("fChannel")} allLabel={FI("fChannelAll")} options={chans.rows.map((r) => ({ value: r.channel, text: label("channel", r.channel) }))} />
      <GivenCheck name="INCLUDE_BUREAUS" label={FI("fBureaus")} />
      <ResetButton values={{ YEAR_RANGE: YEARS_ALL, PRODUCT_GROUP: "", CHANNEL: "", INCLUDE_BUREAUS: false }} />
      <p className="filter-note">{FI("filterNote", { w: last ? ` (${window12(last)})` : "" })}</p>
    </>
  );

  const panels = TYPE_ORDER.map((t) => {
    const rows = typeYear.rows.filter((r) => r.fraud_type === t);
    return {
      key: t,
      title: typeName(t),
      series: [{ key: t, label: FI("complaints"), color: C.blue, values: rows.map((r) => ({ x: r.received_year, y: r.direct_fraud_complaints })) }],
    };
  }).filter((pnl) => pnl.series[0].values.length);

  return (
    <>
      <div className="explorer-filters" role="group" aria-label={t("common.filters")}>{filterBar}</div>
      <Figures items={[
        { label: FI("f1", { range }), value: p ? fmtInt(p.direct_fraud_complaints) : "…", context: FI("f1c") },
        { label: FI("f2"), value: p ? fmtPct(p.direct_fraud_share) : "…", context: FI("f2c") },
        { label: last ? FI("f3w", { w: window12(last) }) : FI("f3"), value: l ? fmtInt(l.direct_fraud_last_12m) : "…", context: FI("f3c") },
        { label: FI("f4"), value: l ? fmtChange(l.direct_fraud_yoy_change) : "…", context: l && last ? `${window12(last, 12)}: ${fmtInt(l.direct_fraud_prior_12m)}` : "" },
      ]} />

      <div id="trend" className="subsection">
        <h3 className="sub-h">{FI("trendTitle")}</h3>
        <ChartFrame
          title={measure === "share" ? FI("lineShare") : FI("lineCount")}
          sub={measure === "share" ? FI("lineShareSub") : FI("lineCountSub")}
          query={["fi_monthly"]}
          error={monthly.error}
          table={{
            caption: FI("lineCaption"),
            columns: [
              { key: "m", label: FI("month"), render: (r) => fmtMonth(r.received_month) },
              { key: "direct_fraud_complaints", label: FI("complaints"), numeric: true, fmt: fmtInt },
              { key: "direct_fraud_share", label: FI("share"), numeric: true, fmt: fmtPct },
            ],
            rows: monthly.rows,
          }}
        >
          <div className="field" style={{ flexDirection: "row", gap: 14, margin: "-4px 0 10px" }} role="radiogroup" aria-label={FI("measure")}>
            {[["count", FI("number")], ["share", FI("share")]].map(([v, t]) => (
              <label key={v} className="check" style={{ padding: 0 }}>
                <input type="radio" name="measure" value={v} checked={measure === v} onChange={() => setMeasure(v)} />{t}
              </label>
            ))}
          </div>
          <LineChart
            height={360}
            loading={monthly.loading}
            ariaLabel={measure === "share" ? FI("ariaShare") : FI("ariaCount")}
            yFmt={measure === "share" ? fmtTickPct : undefined}
            valueFmt={measure === "share" ? fmtPct : fmtInt}
            series={[{
              key: "m", label: measure === "share" ? FI("shareAlleging") : FI("complaintsFraud"), color: C.blue,
              values: monthly.rows.map((r) => ({ x: r.received_month, y: measure === "share" ? r.direct_fraud_share : r.direct_fraud_complaints })),
            }]}
          />
        </ChartFrame>
        <Note title={FI("janTitle")}>
          <p>{janText} {FI("seeThe")} <a href="./case-studies.html">{FI("researchPage")}</a>.</p>
        </Note>
      </div>

      <div id="types" className="subsection">
        <h3 className="sub-h">{FI("typesTitle")}</h3>
        <div className="grid-3-2">
          <ChartFrame
            title={FI("typesChart", { range })}
            sub={FI("numComplaints")}
            query={["fi_types"]}
            error={types.error}
            table={{
              columns: [
                { key: "fraud_type_label", label: FI("type"), render: (r) => typeName(r.fraud_type) },
                { key: "direct_fraud_complaints", label: FI("complaints"), numeric: true, fmt: fmtInt },
                { key: "s", label: FI("share"), numeric: true, render: (r) => fmtPct(r.direct_fraud_complaints / (typeTotal || 1)) },
              ],
              rows: types.rows,
            }}
          >
            <BarChart
              loading={types.loading}
              ariaLabel={FI("typesAria")}
              rows={types.rows.map((r) => ({
                key: r.fraud_type, label: typeName(r.fraud_type), value: r.direct_fraud_complaints,
                tip: <><div className="t">{typeName(r.fraud_type)}, {range}</div><div className="row"><span className="k">{FI("complaints")}</span><span className="v">{fmtInt(r.direct_fraud_complaints)}</span></div><div className="row"><span className="k">{FI("shareOfFraud")}</span><span className="v">{fmtPct(r.direct_fraud_complaints / (typeTotal || 1))}</span></div></>,
              }))}
            />
          </ChartFrame>
          <div className="prose small">
            <h3 style={{ marginBottom: 10 }}>{FI("covers")}</h3>
            <dl style={{ margin: 0 }}>
              {TYPE_ORDER.map((t) => {
                return (
                  <div key={t} style={{ marginBottom: 10 }}>
                    <dt style={{ fontWeight: 600 }}>{typeName(t)}</dt>
                    <dd style={{ margin: 0 }} className="muted">{FI(`typeText.${t}`)}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        <ChartFrame
          title={FI("yearTitle")}
          sub={FI("yearSub")}
          query={["fi_type_year"]}
          error={typeYear.error}
          table={{
            columns: [
              { key: "fraud_type_label", label: FI("type"), render: (r) => typeName(r.fraud_type) },
              { key: "received_year", label: FI("year"), numeric: true, fmt: String },
              { key: "direct_fraud_complaints", label: FI("complaints"), numeric: true, fmt: fmtInt },
            ],
            rows: typeYear.rows,
          }}
        >
          <SmallMultiples panels={panels} height={150} xType="linear" xFmt={(v) => String(Math.round(v))} loading={typeYear.loading} />
        </ChartFrame>
      </div>

      <div id="channels" className="subsection">
        <h3 className="sub-h">{FI("chTitle")}</h3>
        <p className="sub-intro">{FI("chIntro")}</p>
        <ChartFrame
          title={FI("chChart")}
          sub={last ? FI("chSub", { a: window12(last, 12), b: window12(last) }) : FI("chSubNo")}
          query={["fi_channels"]}
          legend={[
            { type: "dot", color: C.sand, label: last ? window12(last, 12) : FI("prev12") },
            { type: "dot", color: C.blue, label: last ? window12(last) : FI("last12") },
          ]}
          error={channels.error}
          table={{
            columns: [
              { key: "channel", label: FI("channel"), render: (r) => label("channel", r.channel) },
              { key: "direct_fraud_prior_12m", label: FI("prev12"), numeric: true, fmt: fmtInt },
              { key: "direct_fraud_last_12m", label: FI("last12"), numeric: true, fmt: fmtInt },
              { key: "direct_fraud_yoy_change", label: FI("change"), numeric: true, fmt: fmtChange },
            ],
            rows: channels.rows,
          }}
        >
          <Dumbbell
            ariaLabel={FI("chAria")}
            aLabel={last ? window12(last, 12) : FI("prev12")}
            bLabel={last ? window12(last) : FI("last12")}
            changeFmt={fmtChange}
            loading={channels.loading}
            rows={channels.rows.map((r) => ({ label: label("channel", r.channel), a: r.direct_fraud_prior_12m, b: r.direct_fraud_last_12m }))}
          />
        </ChartFrame>
      </div>
    </>
  );
}


/** Mounts the explorer only when it nears the viewport (or the address points at it). Its queries depend on the
    filters, so they run in the browser and need the database engine (about 8 MB); the recent-changes part above
    uses build-time results only, so most visitors who stay at the top never download the engine. */
function LazyExplorer({ givens }) {
  const ref = useRef(null);
  const [on, setOn] = useState(() => typeof location !== "undefined" && (/^#(explorer|trend|types|channels)$/.test(location.hash) || /[?&](~|%7E)(YEAR_RANGE|PRODUCT_GROUP|CHANNEL|INCLUDE_BUREAUS|measure)=/i.test(location.search)));
  useEffect(() => {
    if (on || !ref.current) return undefined;
    if (typeof IntersectionObserver === "undefined") { setOn(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setOn(true); }, { rootMargin: "900px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [on]);
  return on ? <Explorer givens={givens} /> : <div ref={ref} style={{ minHeight: 1200 }} aria-hidden="true" />;
}

export default function Dashboard({ givens }) {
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
      pageNav={[
        { href: "#recent", label: T("navRecent") },
        { href: "#details", label: T("details") },
        { href: "#explorer", label: T("navExplorer"), strong: true },
      ]}
    >
      <Section id="recent" title={T("recentTitle")} intro={T("recentIntro")}>
        <div className="explorer-filters" role="group" aria-label={T("compare")}>
          <div className="field">
            <span className="label" id="w-l">{T("compare")}</span>
            <div className="seg" role="radiogroup" aria-labelledby="w-l">
              {[["3", T("w3")], ["12", T("w12")]].map(([v, l]) => (
                <label key={v}><input type="radio" name="w" value={v} checked={String(w) === v} onChange={() => setWin(v)} />{l}</label>
              ))}
            </div>
          </div>
          <p className="filter-note">{T("filterNote")}</p>
        </div>
      <p className="period">
        <span>{T("comparing")} <b>{periodA}</b> {T("with")} <b>{periodB}</b></span>
        <span>{T("checked", { n: checked })}</span>
        {nat && nat.change != null ? <span>{T("allFraud")}: <b>{fmtChange(nat.change, 0)}</b> ({fmtInt(nat.b)} → {fmtInt(nat.a)})</span> : null}
        {meta ? <span className="muted">{T("dataOf", { date: fmtDate(meta.snapshot_date) })}</span> : null}
      </p>

        <h3 id="rising" className="sub-h">{`${T("rises")}${rises.length ? ` (${rises.length})` : ""}`}</h3>
        {rises.length ? (
          <div className="trend-grid" data-group="rising">{rises.map((t) => <TrendCard key={t.dimension + t.key} t={t} last={last} w={w} />)}</div>
        ) : <div className="empty-card">{last ? T("noRise", { p: periodA }) : t("common.loading")}</div>}

        <h3 id="falling" className="sub-h">{`${T("falls")}${falls.length ? ` (${falls.length})` : ""}`}</h3>
        {falls.length ? (
          <div className="trend-grid" data-group="falling">{falls.map((t) => <TrendCard key={t.dimension + t.key} t={t} last={last} w={w} />)}</div>
        ) : <div className="empty-card">{last ? T("noFall", { p: periodA }) : t("common.loading")}</div>}

        <Note kind="caution" title={T("cautionTitle")}>
          <p>{T("caution")}</p>
        </Note>
      </Section>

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

      <Section id="explorer" title={T("explorerTitle")} intro={T("explorerIntro")}>
        <LazyExplorer givens={givens} />
      </Section>
    </Page>
  );
}

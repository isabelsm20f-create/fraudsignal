// Fraud Intelligence: national trends by fraud type and payment channel, with filters.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import {
  Page, Section, Figures, ChartFrame, Note, useQ, YearRange, YEARS_ALL, GivenSelect, GivenCheck, ResetButton, useLang, t, label,
} from "./_lib/layout.jsx";
import { LineChart, BarChart, Dumbbell, SmallMultiples } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtPct, fmtChange, fmtMonth, fmtMonthLong, window12, fmtTickPct } from "./_lib/format.js";

const TYPE_ORDER = ["identity_theft", "unauthorized_transaction", "scam", "new_account_fraud", "impersonation"];
const T = (k, v) => t(`fi.${k}`, v);
const typeName = (k) => label("fraudType", k);

export default function Dashboard({ givens }) {
  useLang();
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
    ? T("jan", { lead: T(janPeak ? "janPeak" : "janPlain"), n: fmtInt(janN), avg: fmtInt(Math.round(janB / 10) * 10), dec: fmtInt(d24.direct_fraud_complaints), janN: fmtInt(j25.direct_fraud_complaints) })
    : "…";
  const range = p && p.first_month ? `${fmtMonth(p.first_month)} – ${fmtMonth(p.last_month)}` : T("selPeriod");
  const typeTotal = types.rows.reduce((a, r) => a + (r.direct_fraud_complaints || 0), 0);

  const filterBar = (
    <>
      <YearRange />
      <GivenSelect name="PRODUCT_GROUP" label={T("fProduct")} allLabel={T("fProductAll")} options={products.rows.map((r) => ({ value: r.product_group, text: label("product", r.product_group) }))} />
      <GivenSelect name="CHANNEL" label={T("fChannel")} allLabel={T("fChannelAll")} options={chans.rows.map((r) => ({ value: r.channel, text: label("channel", r.channel) }))} />
      <GivenCheck name="INCLUDE_BUREAUS" label={T("fBureaus")} />
      <ResetButton values={{ YEAR_RANGE: YEARS_ALL, PRODUCT_GROUP: "", CHANNEL: "", INCLUDE_BUREAUS: false }} />
      <p className="filter-note">{T("filterNote", { w: last ? ` (${window12(last)})` : "" })}</p>
    </>
  );

  const panels = TYPE_ORDER.map((t) => {
    const rows = typeYear.rows.filter((r) => r.fraud_type === t);
    return {
      key: t,
      title: typeName(t),
      series: [{ key: t, label: T("complaints"), color: C.blue, values: rows.map((r) => ({ x: r.received_year, y: r.direct_fraud_complaints })) }],
    };
  }).filter((pnl) => pnl.series[0].values.length);

  return (
    <Page
      slug="fraud_intelligence"
      meta="fi"
      kicker={T("kicker")}
      title={T("title")}
      standfirst={T("standfirst")}
      filterBar={filterBar}
    >
      <div style={{ height: 24 }} />
      <Figures items={[
        { label: T("f1", { range }), value: p ? fmtInt(p.direct_fraud_complaints) : "…", context: T("f1c") },
        { label: T("f2"), value: p ? fmtPct(p.direct_fraud_share) : "…", context: T("f2c") },
        { label: last ? T("f3w", { w: window12(last) }) : T("f3"), value: l ? fmtInt(l.direct_fraud_last_12m) : "…", context: T("f3c") },
        { label: T("f4"), value: l ? fmtChange(l.direct_fraud_yoy_change) : "…", context: l && last ? `${window12(last, 12)}: ${fmtInt(l.direct_fraud_prior_12m)}` : "" },
      ]} />

      <Section id="trend" title={T("trendTitle")}>
        <ChartFrame
          title={measure === "share" ? T("lineShare") : T("lineCount")}
          sub={measure === "share" ? T("lineShareSub") : T("lineCountSub")}
          query={["fi_monthly"]}
          error={monthly.error}
          table={{
            caption: T("lineCaption"),
            columns: [
              { key: "m", label: T("month"), render: (r) => fmtMonth(r.received_month) },
              { key: "direct_fraud_complaints", label: T("complaints"), numeric: true, fmt: fmtInt },
              { key: "direct_fraud_share", label: T("share"), numeric: true, fmt: fmtPct },
            ],
            rows: monthly.rows,
          }}
        >
          <div className="field" style={{ flexDirection: "row", gap: 14, margin: "-4px 0 10px" }} role="radiogroup" aria-label={T("measure")}>
            {[["count", T("number")], ["share", T("share")]].map(([v, t]) => (
              <label key={v} className="check" style={{ padding: 0 }}>
                <input type="radio" name="measure" value={v} checked={measure === v} onChange={() => setMeasure(v)} />{t}
              </label>
            ))}
          </div>
          <LineChart
            height={360}
            loading={monthly.loading}
            ariaLabel={measure === "share" ? T("ariaShare") : T("ariaCount")}
            yFmt={measure === "share" ? fmtTickPct : undefined}
            valueFmt={measure === "share" ? fmtPct : fmtInt}
            series={[{
              key: "m", label: measure === "share" ? T("shareAlleging") : T("complaintsFraud"), color: C.blue,
              values: monthly.rows.map((r) => ({ x: r.received_month, y: measure === "share" ? r.direct_fraud_share : r.direct_fraud_complaints })),
            }]}
          />
        </ChartFrame>
        <Note title={T("janTitle")}>
          <p>{janText} {T("seeThe")} <a href="./case-studies.html">{T("researchPage")}</a>.</p>
        </Note>
      </Section>

      <Section id="types" title={T("typesTitle")}>
        <div className="grid-3-2">
          <ChartFrame
            title={T("typesChart", { range })}
            sub={T("numComplaints")}
            query={["fi_types"]}
            error={types.error}
            table={{
              columns: [
                { key: "fraud_type_label", label: T("type"), render: (r) => typeName(r.fraud_type) },
                { key: "direct_fraud_complaints", label: T("complaints"), numeric: true, fmt: fmtInt },
                { key: "s", label: T("share"), numeric: true, render: (r) => fmtPct(r.direct_fraud_complaints / (typeTotal || 1)) },
              ],
              rows: types.rows,
            }}
          >
            <BarChart
              loading={types.loading}
              ariaLabel={T("typesAria")}
              rows={types.rows.map((r) => ({
                key: r.fraud_type, label: typeName(r.fraud_type), value: r.direct_fraud_complaints,
                tip: <><div className="t">{typeName(r.fraud_type)}</div><div className="row"><span className="k">{T("complaints")}</span><span className="v">{fmtInt(r.direct_fraud_complaints)}</span></div><div className="row"><span className="k">{T("shareOfFraud")}</span><span className="v">{fmtPct(r.direct_fraud_complaints / (typeTotal || 1))}</span></div></>,
              }))}
            />
          </ChartFrame>
          <div className="prose small">
            <h3 style={{ marginBottom: 10 }}>{T("covers")}</h3>
            <dl style={{ margin: 0 }}>
              {TYPE_ORDER.map((t) => {
                return (
                  <div key={t} style={{ marginBottom: 10 }}>
                    <dt style={{ fontWeight: 600 }}>{typeName(t)}</dt>
                    <dd style={{ margin: 0 }} className="muted">{T(`typeText.${t}`)}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        <ChartFrame
          title={T("yearTitle")}
          sub={T("yearSub")}
          query={["fi_type_year"]}
          error={typeYear.error}
          table={{
            columns: [
              { key: "fraud_type_label", label: T("type"), render: (r) => typeName(r.fraud_type) },
              { key: "received_year", label: T("year"), numeric: true, fmt: String },
              { key: "direct_fraud_complaints", label: T("complaints"), numeric: true, fmt: fmtInt },
            ],
            rows: typeYear.rows,
          }}
        >
          <SmallMultiples panels={panels} height={150} xType="linear" xFmt={(v) => String(Math.round(v))} loading={typeYear.loading} />
        </ChartFrame>
      </Section>

      <Section id="channels" title={T("chTitle")} intro={T("chIntro")}>
        <ChartFrame
          title={T("chChart")}
          sub={last ? T("chSub", { a: window12(last, 12), b: window12(last) }) : T("chSubNo")}
          query={["fi_channels"]}
          legend={[
            { type: "dot", color: C.sand, label: last ? window12(last, 12) : T("prev12") },
            { type: "dot", color: C.blue, label: last ? window12(last) : T("last12") },
          ]}
          error={channels.error}
          table={{
            columns: [
              { key: "channel", label: T("channel"), render: (r) => label("channel", r.channel) },
              { key: "direct_fraud_prior_12m", label: T("prev12"), numeric: true, fmt: fmtInt },
              { key: "direct_fraud_last_12m", label: T("last12"), numeric: true, fmt: fmtInt },
              { key: "direct_fraud_yoy_change", label: T("change"), numeric: true, fmt: fmtChange },
            ],
            rows: channels.rows,
          }}
        >
          <Dumbbell
            ariaLabel={T("chAria")}
            aLabel={last ? window12(last, 12) : T("prev12")}
            bLabel={last ? window12(last) : T("last12")}
            changeFmt={fmtChange}
            loading={channels.loading}
            rows={channels.rows.map((r) => ({ label: label("channel", r.channel), a: r.direct_fraud_prior_12m, b: r.direct_fraud_last_12m }))}
          />
        </ChartFrame>
      </Section>
    </Page>
  );
}

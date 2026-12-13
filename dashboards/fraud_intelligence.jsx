// Fraud Intelligence: national trends by fraud type and payment channel, with filters.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import {
  Page, Section, Figures, ChartFrame, Note, useQ, YearRange, YEARS_ALL, GivenSelect, GivenCheck, ResetButton,
} from "./_lib/layout.jsx";
import { LineChart, BarChart, Dumbbell, SmallMultiples } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtPct, fmtChange, fmtMonth, fmtMonthLong, window12, fmtTickPct } from "./_lib/format.js";

const TYPE_ORDER = ["identity_theft", "unauthorized_transaction", "scam", "new_account_fraud", "impersonation"];
const TYPE_TEXT = {
  identity_theft: "The consumer disputes a debt that they say resulted from identity theft. Mostly filed against debt collectors.",
  unauthorized_transaction: "A charge, withdrawal or transfer the consumer says they did not authorise. The CFPB's label also covers some non-fraud transaction problems.",
  scam: "The consumer selected 'Fraud or scam' for a money transfer or digital payment.",
  new_account_fraud: "A card, account or loan opened in the consumer's name without their consent.",
  impersonation: "A debt collector or caller impersonating an attorney, official or other party.",
};

export default function Dashboard({ givens }) {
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
    ? `${janPeak ? "The single largest month since 2018" : "January 2025"} coincided with the CFPB's actions over Zelle (20 December 2024) and Cash App (16 January 2025). Block (Cash App) and Early Warning Services (Zelle) together received ${fmtInt(janN)} complaints alleging fraud in January 2025, compared with a combined monthly average of about ${fmtInt(Math.round(janB / 10) * 10)} over the previous year. National complaints went from ${fmtInt(d24.direct_fraud_complaints)} in December 2024 to ${fmtInt(j25.direct_fraud_complaints)} in January 2025.`
    : "…";
  const range = p && p.first_month ? `${fmtMonth(p.first_month)} – ${fmtMonth(p.last_month)}` : "selected period";
  const typeTotal = types.rows.reduce((a, r) => a + (r.direct_fraud_complaints || 0), 0);

  const filterBar = (
    <>
      <YearRange />
      <GivenSelect name="PRODUCT_GROUP" label="Product group" allLabel="All product groups" options={products.rows.map((r) => ({ value: r.product_group }))} />
      <GivenSelect name="CHANNEL" label="Payment channel" allLabel="All channels" options={chans.rows.map((r) => ({ value: r.channel }))} />
      <GivenCheck name="INCLUDE_BUREAUS" label="Include complaints against credit bureaus" />
      <ResetButton values={{ YEAR_RANGE: YEARS_ALL, PRODUCT_GROUP: "", CHANNEL: "", INCLUDE_BUREAUS: false }} />
      <p className="filter-note">Filters apply to the whole page. The latest-12-month figures use a fixed window{last ? ` (${window12(last)})` : ""} and ignore the year filter.</p>
    </>
  );

  const panels = TYPE_ORDER.map((t) => {
    const rows = typeYear.rows.filter((r) => r.fraud_type === t);
    return {
      key: t,
      title: rows[0] ? rows[0].fraud_type_label : t,
      series: [{ key: t, label: "Complaints", color: C.blue, values: rows.map((r) => ({ x: r.received_year, y: r.direct_fraud_complaints })) }],
    };
  }).filter((pnl) => pnl.series[0].values.length);

  return (
    <Page
      slug="fraud_intelligence"
      kicker="Fraud Intelligence"
      title="How complaints alleging fraud have changed"
      standfirst="Complaints in which consumers report a scam, an unauthorised transaction, an account opened without their consent, a debt arising from identity theft, or impersonation. The filters narrow every figure and chart on this page."
      filterBar={filterBar}
    >
      <div style={{ height: 24 }} />
      <Figures items={[
        { label: `Complaints alleging fraud, ${range}`, value: p ? fmtInt(p.direct_fraud_complaints) : "…", context: "Selected years and filters" },
        { label: "Share of complaints that allege fraud", value: p ? fmtPct(p.direct_fraud_share) : "…", context: "Of complaints outside credit reporting, same selection" },
        { label: last ? `Latest 12 complete months, ${window12(last)}` : "Latest 12 complete months", value: l ? fmtInt(l.direct_fraud_last_12m) : "…", context: "Fixed window; product, channel and bureau filters apply" },
        { label: "Change on the previous 12 months", value: l ? fmtChange(l.direct_fraud_yoy_change) : "…", context: l && last ? `${window12(last, 12)}: ${fmtInt(l.direct_fraud_prior_12m)}` : "" },
      ]} />

      <Section id="trend" title="Monthly trend">
        <ChartFrame
          title={measure === "share" ? "Share of complaints that allege fraud, per month" : "Complaints alleging fraud, per month"}
          sub={measure === "share" ? "Percentage of complaints outside credit reporting, complete months" : "Number of complaints, complete months"}
          error={monthly.error}
          table={{
            caption: "Monthly complaints alleging fraud",
            columns: [
              { key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) },
              { key: "direct_fraud_complaints", label: "Complaints", numeric: true, fmt: fmtInt },
              { key: "direct_fraud_share", label: "Share", numeric: true, fmt: fmtPct },
            ],
            rows: monthly.rows,
          }}
        >
          <div className="field" style={{ flexDirection: "row", gap: 14, margin: "-4px 0 10px" }} role="radiogroup" aria-label="Measure">
            {[["count", "Number"], ["share", "Share"]].map(([v, t]) => (
              <label key={v} className="check" style={{ padding: 0 }}>
                <input type="radio" name="measure" value={v} checked={measure === v} onChange={() => setMeasure(v)} />{t}
              </label>
            ))}
          </div>
          <LineChart
            height={360}
            loading={monthly.loading}
            ariaLabel={measure === "share" ? "Monthly share of complaints alleging fraud" : "Monthly number of complaints alleging fraud"}
            yFmt={measure === "share" ? fmtTickPct : undefined}
            valueFmt={measure === "share" ? fmtPct : fmtInt}
            series={[{
              key: "m", label: measure === "share" ? "Share alleging fraud" : "Complaints alleging fraud", color: C.blue,
              values: monthly.rows.map((r) => ({ x: r.received_month, y: measure === "share" ? r.direct_fraud_share : r.direct_fraud_complaints })),
            }]}
          />
        </ChartFrame>
        <Note title="January 2025">
          <p>{janText} See the <a href="./alternative_data_research.html">research page</a>.</p>
        </Note>
      </Section>

      <Section id="types" title="Types of fraud alleged">
        <div className="grid-3-2">
          <ChartFrame
            title={`Complaints alleging fraud by type, ${range}`}
            sub="Number of complaints"
            error={types.error}
            table={{
              columns: [
                { key: "fraud_type_label", label: "Type" },
                { key: "direct_fraud_complaints", label: "Complaints", numeric: true, fmt: fmtInt },
                { key: "s", label: "Share", numeric: true, render: (r) => fmtPct(r.direct_fraud_complaints / (typeTotal || 1)) },
              ],
              rows: types.rows,
            }}
          >
            <BarChart
              loading={types.loading}
              ariaLabel="Bar chart of complaints alleging fraud by type"
              rows={types.rows.map((r) => ({
                key: r.fraud_type, label: r.fraud_type_label, value: r.direct_fraud_complaints,
                tip: <><div className="t">{r.fraud_type_label}</div><div className="row"><span className="k">Complaints</span><span className="v">{fmtInt(r.direct_fraud_complaints)}</span></div><div className="row"><span className="k">Share of fraud complaints</span><span className="v">{fmtPct(r.direct_fraud_complaints / (typeTotal || 1))}</span></div></>,
              }))}
            />
          </ChartFrame>
          <div className="prose small">
            <h3 style={{ marginBottom: 10 }}>What each type covers</h3>
            <dl style={{ margin: 0 }}>
              {TYPE_ORDER.map((t) => {
                const r = types.rows.find((x) => x.fraud_type === t);
                return (
                  <div key={t} style={{ marginBottom: 10 }}>
                    <dt style={{ fontWeight: 600 }}>{r ? r.fraud_type_label : t}</dt>
                    <dd style={{ margin: 0 }} className="muted">{TYPE_TEXT[t]}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        <ChartFrame
          title="Each type by calendar year"
          sub="Number of complaints per year, complete years only. Each panel has its own scale."
          error={typeYear.error}
          table={{
            columns: [
              { key: "fraud_type_label", label: "Type" },
              { key: "received_year", label: "Year", numeric: true, fmt: String },
              { key: "direct_fraud_complaints", label: "Complaints", numeric: true, fmt: fmtInt },
            ],
            rows: typeYear.rows,
          }}
        >
          <SmallMultiples panels={panels} height={150} xType="linear" xFmt={(v) => String(Math.round(v))} loading={typeYear.loading} />
        </ChartFrame>
      </Section>

      <Section id="channels" title="Payment channels" intro="How the money moved, or which product was involved, based on the CFPB product and sub-product a consumer selected.">
        <ChartFrame
          title="Complaints alleging fraud by payment channel"
          sub={last ? `Number of complaints, ${window12(last, 12)} and ${window12(last)}; change in the right column` : "Number of complaints, previous and latest 12 months"}
          legend={[
            { type: "dot", color: C.sand, label: last ? window12(last, 12) : "Previous 12 months" },
            { type: "dot", color: C.blue, label: last ? window12(last) : "Latest 12 months" },
          ]}
          error={channels.error}
          table={{
            columns: [
              { key: "channel", label: "Channel" },
              { key: "direct_fraud_prior_12m", label: "Previous 12 months", numeric: true, fmt: fmtInt },
              { key: "direct_fraud_last_12m", label: "Latest 12 months", numeric: true, fmt: fmtInt },
              { key: "direct_fraud_yoy_change", label: "Change", numeric: true, fmt: fmtChange },
            ],
            rows: channels.rows,
          }}
        >
          <Dumbbell
            ariaLabel="Dot plot comparing complaints by payment channel in the previous and latest 12 months"
            aLabel={last ? window12(last, 12) : "Previous 12 months"}
            bLabel={last ? window12(last) : "Latest 12 months"}
            changeFmt={fmtChange}
            loading={channels.loading}
            rows={channels.rows.map((r) => ({ label: r.channel, a: r.direct_fraud_prior_12m, b: r.direct_fraud_last_12m }))}
          />
        </ChartFrame>
      </Section>
    </Page>
  );
}

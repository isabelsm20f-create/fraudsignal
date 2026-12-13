// Geographic Intelligence: annualized complaints alleging fraud per 100,000 residents, by state.
import React from "react";
import { filters, useGiven } from "@malloyyo/dashboard";
import {
  Page, Section, Figures, ChartFrame, Note, DataTable, useQ, YearRange, YEARS_ALL, GivenSelect, GivenCheck, ResetButton, selectedValue,
} from "./_lib/layout.jsx";
import { Choropleth, ClassLegend, LineChart, TipRows } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmt1, fmtPct, fmtMonth, fmtMonthLong } from "./_lib/format.js";

/** Quintile class breaks, rounded to a readable precision. */
function quintiles(values) {
  const v = values.filter((x) => x != null && isFinite(x)).sort((a, b) => a - b);
  if (v.length < 5) return [1, 2, 3, 4];
  const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  const round = (x) => (x >= 20 ? Math.round(x) : Math.round(x * 2) / 2);
  const out = [0.2, 0.4, 0.6, 0.8].map((p) => round(q(p)));
  for (let i = 1; i < out.length; i++) if (out[i] <= out[i - 1]) out[i] = out[i - 1] + (out[i - 1] >= 20 ? 1 : 0.5);
  return out;
}

export default function Dashboard({ givens }) {
  const stateGiven = useGiven("STATE");
  const selected = selectedValue(stateGiven.value);
  const select = (name) => stateGiven.set(name && name !== selected ? filters.oneOf(name) : "");

  const nat = useQ("geographic_intelligence", givens);
  const states = useQ("geo_states", givens);
  const unl = useQ("geo_unlocated", givens).first;
  const yearly = useQ("geo_state_year", givens);
  const mix = useQ("geo_state_mix", givens);
  const monthly = useQ("geo_state_monthly", givens);
  const products = useQ("geo_product_options");
  const meta = useQ("site_meta").first;
  const lcm = meta ? String(meta.last_complete_month).slice(0, 7) : null;     // e.g. "2026-10"
  const partialYear = lcm && lcm.slice(5) !== "12"
    ? ` (${lcm.slice(0, 4)}: January to ${fmtMonthLong(meta.last_complete_month)}, annualised)` : "";

  const n = nat.first;
  const range = n && n.first_month ? `${fmtMonth(n.first_month)} – ${fmtMonth(n.last_month)}` : "selected period";
  const rows = states.rows.filter((r) => r.state_name);
  const values = new Map(rows.map((r) => [r.state_name, r.rate]));
  const breaks = quintiles(rows.map((r) => r.rate));
  const top = rows[0], bottom = rows[rows.length - 1];
  const maxRate = Math.max(...rows.map((r) => r.rate || 0), 1);
  const sel = rows.find((r) => r.state_name === selected);
  const mixTotal = mix.rows.reduce((a, r) => a + r.direct_fraud_complaints, 0);

  const filterBar = (
    <>
      <YearRange />
      <GivenSelect name="PRODUCT_GROUP" label="Product group" allLabel="All product groups" options={products.rows.map((r) => ({ value: r.product_group }))} />
      <GivenSelect name="STATE" label="State" allLabel="None selected" options={rows.slice().sort((a, b) => a.state_name.localeCompare(b.state_name)).map((r) => ({ value: r.state_name }))} />
      <GivenCheck name="INCLUDE_BUREAUS" label="Include complaints against credit bureaus" />
      <ResetButton values={{ YEAR_RANGE: YEARS_ALL, PRODUCT_GROUP: "", STATE: "", INCLUDE_BUREAUS: false }} />
    </>
  );

  const stateTip = (name) => {
    const r = rows.find((x) => x.state_name === name);
    return <TipRows title={name} rows={r ? [
      { k: "Per 100,000 residents a year", v: fmt1(r.rate) },
      { k: "Complaints", v: fmtInt(r.n) },
      { k: "Compared with national rate", v: n ? `${(r.rate / n.rate).toFixed(2)}×` : "–" },
    ] : [{ k: "No data", v: "" }]} note="Click to see this state's trend" />;
  };

  return (
    <Page
      slug="geographic_intelligence"
      kicker="Geographic Intelligence"
      title="Where complaints alleging fraud are most common"
      standfirst="Rates per 100,000 residents a year, using Census Bureau population estimates, so that large and small states can be compared. Each complaint is counted in the state the consumer gave."
      filterBar={filterBar}
    >
      <div style={{ height: 24 }} />
      <Figures items={[
        { label: `National rate, ${range}`, value: n ? fmt1(n.rate) : "…", context: "Complaints alleging fraud per 100,000 residents a year" },
        { label: "Highest", value: top ? fmt1(top.rate) : "…", context: top ? `${top.state_name} (${fmtInt(top.n)} complaints)` : "" },
        { label: "Lowest", value: bottom ? fmt1(bottom.rate) : "…", context: bottom ? `${bottom.state_name} (${fmtInt(bottom.n)} complaints)` : "" },
        { label: "Complaints without a usable state", value: unl ? fmtPct(unl.unlocated / (unl.all_complaints || 1)) : "…", context: unl ? `${fmtInt(unl.unlocated)} of ${fmtInt(unl.all_complaints)}: other territories, military addresses or blank; excluded from rates` : "" },
      ]} />

      <Section id="map" title="Rates by state">
        <div className="grid-3-2">
          <ChartFrame
            title={`Complaints alleging fraud per 100,000 residents a year, ${range}`}
            sub="States in five groups of roughly equal size (quintiles). Click a state for its trend."
            source="Sources: CFPB Consumer Complaint Database; U.S. Census Bureau population estimates (years after 2025 use the 2025 estimate). Puerto Rico is in the table but not on the map."
            error={states.error}
          >
            <Choropleth
              values={values} breaks={breaks} colors={C.seq} fmt={fmt1} selected={selected} onSelect={select}
              loading={states.loading} tipFor={stateTip}
              ariaLabel={`Map of U.S. states shaded by complaints alleging fraud per 100,000 residents. Highest: ${top ? top.state_name : ""}. The table beside the map lists every state.`}
            />
            <ClassLegend breaks={breaks} colors={C.seq} fmt={fmt1} />
          </ChartFrame>
          <div>
            <h3 style={{ marginBottom: 10 }}>All states</h3>
            <DataTable
              maxHeight={560}
              rowKey={(r) => r.state_name}
              selected={selected}
              columns={[
                { key: "rank", label: "", numeric: true, render: (r) => rows.indexOf(r) + 1 },
                { key: "state_name", label: "State", render: (r) => <button type="button" className="link" aria-pressed={r.state_name === selected} onClick={() => select(r.state_name)}>{r.state_name}</button> },
                { key: "n", label: "Complaints", numeric: true, fmt: fmtInt },
                { key: "rate", label: "Per 100k", numeric: true, render: (r) => <span className="bar-cell"><i style={{ width: `${(r.rate / maxRate) * 46}px` }} aria-hidden="true" />{fmt1(r.rate)}</span> },
              ]}
              rows={rows}
            />
          </div>
        </div>
      </Section>

      <Section id="state" title={selected ? selected : "One state in detail"}
        intro={selected ? null : "Select a state on the map, in the table or in the filter bar to compare it with the national rate and see what its complaints allege."}>
        {selected && (
          <>
            <div className="grid-2">
              <ChartFrame
                title={`${selected} compared with the national rate`}
                sub={`Complaints alleging fraud per 100,000 residents a year, by year${partialYear}`}
                legend={[{ color: C.blue, label: selected }, { color: C.sand, label: "United States" }]}
                error={yearly.error}
                table={{
                  columns: [
                    { key: "received_year", label: "Year", fmt: String },
                    { key: "s", label: selected, numeric: true, render: (r) => fmt1(r.state_n / r.state_person_years * 1e5) },
                    { key: "national_rate", label: "United States", numeric: true, fmt: fmt1 },
                  ],
                  rows: yearly.rows,
                }}
              >
                <LineChart
                  height={300} xType="linear" xFmt={(v) => String(Math.round(v))} valueFmt={fmt1} yFmt={(v) => String(v)}
                  loading={yearly.loading}
                  ariaLabel={`Annual rate of complaints alleging fraud in ${selected} compared with the United States`}
                  series={[
                    { key: "s", label: selected, color: C.blue, values: yearly.rows.map((r) => ({ x: r.received_year, y: r.state_person_years ? (r.state_n / r.state_person_years) * 1e5 : null })) },
                    { key: "us", label: "United States", color: C.sand, values: yearly.rows.map((r) => ({ x: r.received_year, y: r.national_rate })) },
                  ]}
                />
              </ChartFrame>
              <ChartFrame
                title={`Complaints alleging fraud in ${selected}, per month`}
                sub="Number of complaints, complete months (not affected by the year filter)"
                error={monthly.error}
                table={{
                  columns: [{ key: "m", label: "Month", render: (r) => fmtMonth(r.received_month) }, { key: "direct_fraud_complaints", label: "Complaints", numeric: true, fmt: fmtInt }],
                  rows: monthly.rows,
                }}
              >
                <LineChart height={300} loading={monthly.loading} ariaLabel={`Monthly complaints alleging fraud in ${selected}`}
                  series={[{ key: "m", label: "Complaints", color: C.blue, values: monthly.rows.map((r) => ({ x: r.received_month, y: r.direct_fraud_complaints })) }]} />
              </ChartFrame>
            </div>
            <div className="grid-2">
              <div>
                <h3 style={{ marginBottom: 10 }}>What the complaints allege, {range}</h3>
                <DataTable
                  columns={[
                    { key: "product_group", label: "Product group" },
                    { key: "fraud_type_label", label: "Type" },
                    { key: "direct_fraud_complaints", label: "Complaints", numeric: true, fmt: fmtInt },
                    { key: "s", label: "Share", numeric: true, render: (r) => fmtPct(r.direct_fraud_complaints / (sel ? sel.n : mixTotal || 1)) },
                  ]}
                  rows={mix.rows}
                />
                <p className="small muted" style={{ marginTop: 8 }}>The six largest combinations. Shares are of all complaints alleging fraud in {selected} in the selection.</p>
              </div>
              <Note kind="caution" title="Reading state rates">
                <p>When a state's rate jumps and stays high, look at what its complaints allege. A rise concentrated in one product and one type of fraud can reflect a change in who is filing, or how, rather than more fraud. The public CFPB data does not record who prepared a complaint, so the cause cannot be established from the data alone.</p>
                <p>Rates also depend on how readily residents complain to the CFPB rather than to other agencies.</p>
              </Note>
            </div>
          </>
        )}
      </Section>
    </Page>
  );
}

// Fraud by state: how often people in each state report fraud (per 100,000 residents), what they report,
// and where to get help. Built for consumers: one state at a time, in plain language, with small-number
// warnings. All figures come from build-time query results; the chosen state and period are kept in the URL.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, More, Note, DataTable, useQ } from "./_lib/layout.jsx";
import { Choropleth, ClassLegend, LineChart, TipRows } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmt1, fmtPct, fmtMonth, fmtMonthLong, rangeLabel } from "./_lib/format.js";

const SMALL = 50;    // fewer complaints than this in a period: the rate is shown with a warning
const FEW = 30;      // fewer than this in a category: no percentage
const HELP = {
  identity_theft: { text: "Someone used your identity to run up a debt", href: "https://www.identitytheft.gov/", site: "IdentityTheft.gov (FTC)" },
  new_account_fraud: { text: "An account or loan was opened in your name", href: "https://www.identitytheft.gov/", site: "IdentityTheft.gov (FTC)" },
  scam: { text: "You were tricked into sending money", href: "https://reportfraud.ftc.gov/", site: "ReportFraud.ftc.gov" },
  impersonation: { text: "Someone pretended to be an official or a company", href: "https://reportfraud.ftc.gov/", site: "ReportFraud.ftc.gov" },
  unauthorized_transaction: { text: "Money left your account without your permission", href: "https://www.consumerfinance.gov/complaint/", site: "the CFPB, after contacting your bank" },
};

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
const rateOf = (n, py) => (py ? (n / py) * 1e5 : null);
function compareText(ratio) {
  if (ratio == null) return "";
  if (ratio >= 0.9 && ratio <= 1.1) return "about the same as the national rate";
  if (ratio > 1) return `${ratio.toFixed(1)} times the national rate`;
  return `${Math.round((1 - ratio) * 100)}% below the national rate`;
}

export default function Dashboard() {
  const meta = useQ("site_meta").first;
  const s12 = useQ("geographic_intelligence").rows;
  const years = useQ("geo_years").rows;
  const monthly = useQ("geo_monthly").rows;
  const types = useQ("geo_types").rows;
  const prods = useQ("geo_products").rows;
  const unl = useQ("geo_unlocated").first;
  const [code, setCode] = useUrlState("state", "");
  const [period, setPeriod] = useUrlState("period", "12m");

  const last = meta && meta.last_complete_month;
  const lastYM = last ? String(last).slice(0, 7) : null;
  const names = Object.fromEntries(s12.map((r) => [r.state, r.state_name]));
  const codeOf = Object.fromEntries(s12.map((r) => [r.state_name, r.state]));
  const sel = names[code] ? code : "";
  const selName = sel ? names[sel] : null;

  // period options: latest 12 months, then each calendar year (latest first)
  const yearList = [...new Set(years.map((r) => r.received_year))].sort((a, b) => b - a);
  const yearLabel = (y) => (lastYM && +lastYM.slice(0, 4) === y && lastYM.slice(5) !== "12" ? `${y} (January to ${fmtMonthLong(last).split(" ")[0]})` : String(y));
  const per = period === "12m" || !yearList.includes(+period) ? "12m" : +period;
  const periodText = per === "12m" ? (last ? rangeLabel(last, 11) : "latest 12 months") : yearLabel(per);
  const rowsP = per === "12m" ? s12 : years.filter((r) => r.received_year === per);
  const stats = rowsP.map((r) => ({ state: r.state, name: r.state_name, n: r.n || 0, py: r.person_years_total, rate: rateOf(r.n || 0, r.person_years_total) }));
  const natP = rateOf(stats.reduce((a, r) => a + r.n, 0), stats.reduce((a, r) => a + r.py, 0));
  const values = new Map(stats.map((r) => [r.name, r.rate]));
  const breaks = quintiles(stats.map((r) => r.rate));
  const ranked = stats.slice().sort((a, b) => b.rate - a.rate);

  // selected state, always the latest 12 months
  const nat12n = s12.reduce((a, r) => a + (r.n || 0), 0), nat12 = rateOf(nat12n, s12.reduce((a, r) => a + r.person_years_total, 0));
  const st = sel ? s12.find((r) => r.state === sel) : null;
  const stRate = st ? rateOf(st.n || 0, st.person_years_total) : null;
  const ratio = stRate != null && nat12 ? stRate / nat12 : null;
  const natTypes = {}, natProds = {};
  types.forEach((r) => { natTypes[r.fraud_type] = (natTypes[r.fraud_type] || 0) + r.n; });
  prods.forEach((r) => { natProds[r.product_group] = (natProds[r.product_group] || 0) + r.n; });
  const stTypes = types.filter((r) => r.state === sel);
  const stProds = prods.filter((r) => r.state === sel).slice(0, 4);
  const stN = st ? st.n || 0 : 0;
  const topType = stTypes[0];
  const helpFirst = topType && HELP[topType.fraud_type];

  const months = [...new Set(monthly.map((r) => String(r.received_month)))].sort();
  const natByM = {};
  monthly.forEach((r) => { const k = String(r.received_month); const e = (natByM[k] = natByM[k] || { n: 0, py: 0 }); e.n += r.n || 0; e.py += r.person_years_total; });
  const stByM = Object.fromEntries(monthly.filter((r) => r.state === sel).map((r) => [String(r.received_month), r]));

  const tip = (name) => {
    const r = stats.find((x) => x.name === name);
    return <TipRows title={name} rows={r ? [
      { k: "Per 100,000 residents a year", v: fmt1(r.rate) },
      { k: "Complaints", v: fmtInt(r.n) },
      { k: "Against the national rate", v: natP ? `${(r.rate / natP).toFixed(2)}×` : "–" },
    ] : [{ k: "No data", v: "" }]} note="Click to see this state" />;
  };
  const bar = (share, nat, max) => (
    <span className="track"><span className="fill" style={{ width: `${(share / max) * 100}%` }} />{nat != null && <span className="tick" style={{ left: `calc(${(nat / max) * 100}% - 1px)` }} title="United States" />}</span>
  );

  return (
    <Page
      slug="geographic_intelligence"
      kicker="Fraud by state"
      title="How often do people in your state report fraud?"
      standfirst="Complaints alleging fraud per 100,000 residents, so that large and small states can be compared. Choose a state to see what people there report and where to get help."
      filterBar={
        <>
          <div className="field big">
            <label htmlFor="f-state">State</label>
            <select id="f-state" value={sel} onChange={(e) => setCode(e.target.value)}>
              <option value="">Choose your state</option>
              {s12.map((r) => <option key={r.state} value={r.state}>{r.state_name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-period">Map period</label>
            <select id="f-period" value={String(per)} onChange={(e) => setPeriod(e.target.value)}>
              <option value="12m">Latest 12 months{last ? ` (${rangeLabel(last, 11)})` : ""}</option>
              {yearList.map((y) => <option key={y} value={String(y)}>{yearLabel(y)}</option>)}
            </select>
          </div>
        </>
      }
    >
      <div style={{ height: 28 }} />
      <div className="state-top">
        <section className="state-card tone-sage" aria-live="polite" aria-labelledby="sc-h">
          {st ? (
            <>
              <p className="kicker" style={{ margin: 0 }}>{last ? rangeLabel(last, 11) : ""}</p>
              <h2 id="sc-h">{selName}</h2>
              <p className="rate"><b>{fmt1(stRate)}</b><span>complaints alleging fraud per 100,000 residents a year</span></p>
              <p className="vs">That is <b>{compareText(ratio)}</b> ({fmt1(nat12)}). {fmtInt(stN)} complaints in all.</p>
              {stN < SMALL && <p className="small" style={{ color: "#8A3B30" }}>Based on few complaints: the rate can change a lot from one year to the next.</p>}
              <h3>What people in {selName} report</h3>
              <ul className="hbars">
                {stTypes.map((r) => {
                  const share = stN ? r.n / stN : 0, nat = nat12n ? (natTypes[r.fraud_type] || 0) / nat12n : null;
                  return (
                    <li key={r.fraud_type}>
                      <span className="lab"><span>{r.fraud_type_label}</span><span className="nat">U.S. {fmtPct(nat, 0)}</span></span>
                      {r.n >= FEW ? bar(share, nat, 1) : <span className="track" />}
                      <span className="val">{r.n >= FEW ? fmtPct(share, 0) : <span className="dim small">{fmtInt(r.n)}</span>}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="small soft" style={{ margin: "8px 0 0" }}>Share of the state's complaints alleging fraud; the dark tick marks the U.S. share. Types with fewer than {FEW} complaints show the count only.</p>
              <h3>Products involved</h3>
              <ul className="hbars">
                {stProds.map((r) => {
                  const share = stN ? r.n / stN : 0, nat = nat12n ? (natProds[r.product_group] || 0) / nat12n : null;
                  return (
                    <li key={r.product_group}>
                      <span className="lab"><span>{r.product_group}</span><span className="nat">U.S. {fmtPct(nat, 0)}</span></span>
                      {r.n >= FEW ? bar(share, nat, 1) : <span className="track" />}
                      <span className="val">{r.n >= FEW ? fmtPct(share, 0) : <span className="dim small">{fmtInt(r.n)}</span>}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <p className="kicker" style={{ margin: 0 }}>United States, {last ? rangeLabel(last, 11) : ""}</p>
              <h2 id="sc-h">Choose a state</h2>
              <p className="rate"><b>{fmt1(nat12)}</b><span>complaints alleging fraud per 100,000 residents a year, nationally</span></p>
              <p className="vs">Pick your state in the menu above or on the map to see how it compares, what people there report, and where to get help.</p>
              <h3>Highest rates in the period shown on the map</h3>
              <ol className="links-list" style={{ listStyle: "decimal", paddingLeft: 22 }}>
                {ranked.slice(0, 5).map((r) => <li key={r.state}><button type="button" className="reset" style={{ padding: 0, fontWeight: 600 }} onClick={() => setCode(r.state)}>{r.name}</button> <span className="soft small">{fmt1(r.rate)}</span></li>)}
              </ol>
            </>
          )}
        </section>
        <ChartFrame
          title={`Complaints alleging fraud per 100,000 residents a year, ${periodText}`}
          sub="States in five groups of roughly equal size. Click a state to choose it."
          source="Sources: CFPB Consumer Complaint Database; U.S. Census Bureau population estimates (years after 2025 use the 2025 estimate). Puerto Rico is in the table but not on the map."
        >
          <Choropleth values={values} breaks={breaks} colors={C.seq} fmt={fmt1} selected={selName} onSelect={(name) => setCode(codeOf[name] === sel ? "" : codeOf[name] || "")}
            loading={!stats.length} tipFor={tip}
            ariaLabel={`Map of U.S. states shaded by complaints alleging fraud per 100,000 residents, ${periodText}. The table below lists every state.`} />
          <ClassLegend breaks={breaks} colors={C.seq} fmt={fmt1} />
        </ChartFrame>
      </div>

      {st && (
        <Section id="state-trend" title={`${selName} over the last two years`}>
          <div className="grid-2-1">
            <ChartFrame
              title={`Complaints alleging fraud per 100,000 residents, per month, ${selName} and the United States`}
              sub="Monthly rate expressed per year, so months can be compared with the figures above"
              legend={[{ color: C.blue, label: selName }, { color: C.sand, label: "United States" }]}
              table={{ columns: [{ key: "m", label: "Month", render: (r) => fmtMonth(r.m) }, { key: "s", label: selName, numeric: true, fmt: fmt1 }, { key: "n", label: "Complaints", numeric: true, fmt: fmtInt }, { key: "u", label: "United States", numeric: true, fmt: fmt1 }],
                rows: months.map((m) => ({ m, s: stByM[m] ? rateOf(stByM[m].n, stByM[m].person_years_total) : null, n: stByM[m] ? stByM[m].n : 0, u: natByM[m] ? rateOf(natByM[m].n, natByM[m].py) : null })) }}>
              <LineChart height={280} valueFmt={fmt1} yFmt={(v) => String(Math.round(v))}
                ariaLabel={`Monthly rate of complaints alleging fraud in ${selName} compared with the United States, latest 24 months`}
                series={[
                  { key: "s", label: selName, color: C.blue, values: months.map((m) => ({ x: m, y: stByM[m] ? rateOf(stByM[m].n, stByM[m].person_years_total) : null })) },
                  { key: "u", label: "United States", color: C.sand, values: months.map((m) => ({ x: m, y: natByM[m] ? rateOf(natByM[m].n, natByM[m].py) : null })) },
                ]} />
            </ChartFrame>
            <div>
              <h3 style={{ marginBottom: 10 }}>What you can do</h3>
              <ul className="links-list">
                {helpFirst && <li>{helpFirst.text}? Report it at <a href={helpFirst.href}>{helpFirst.site}</a>.</li>}
                <li>A problem with a bank or payment app, including how it handled a fraud claim: <a href="https://www.consumerfinance.gov/complaint/">submit a complaint to the CFPB</a>.</li>
                <li>Scams and fraud of any kind: <a href="https://reportfraud.ftc.gov/">ReportFraud.ftc.gov</a>.</li>
                <li><a href="./report.html">More ways to report fraud and get help</a></li>
              </ul>
              <p className="small muted" style={{ marginTop: 14 }}>See which kinds of complaints are rising in {selName} on the <a href="./trends.html">Emerging trends</a> page.</p>
            </div>
          </div>
        </Section>
      )}

      <Section id="all-states" title="All states">
        <More title={`Table of all states, ${periodText}`}>
          <DataTable
            maxHeight={560}
            rowKey={(r) => r.state}
            selected={sel}
            columns={[
              { key: "rank", label: "", numeric: true, render: (r) => ranked.indexOf(r) + 1 },
              { key: "name", label: "State", render: (r) => <button type="button" className="link" aria-pressed={r.state === sel} onClick={() => setCode(r.state)}>{r.name}</button> },
              { key: "n", label: "Complaints", numeric: true, render: (r) => <>{fmtInt(r.n)}{r.n < SMALL ? <span className="dim"> (few)</span> : null}</> },
              { key: "rate", label: "Per 100,000 a year", numeric: true, fmt: fmt1 },
              { key: "x", label: "Against U.S.", numeric: true, render: (r) => (natP ? `${(r.rate / natP).toFixed(2)}×` : "–") },
            ]}
            rows={ranked}
          />
        </More>
        <More title="How these rates are calculated">
          <div className="prose">
            <p>Each complaint is counted in the state the consumer gave. Rates divide the number of complaints alleging fraud by the state's population (U.S. Census Bureau estimates), and are expressed per 100,000 residents per year, so that periods of different length can be compared. Complaints against the three credit bureaus are left out, as elsewhere on the site.</p>
            <p>{unl ? `${fmtPct(unl.unlocated / (unl.all_complaints || 1))} of complaints alleging fraud in the latest 12 months (${fmtInt(unl.unlocated)} of ${fmtInt(unl.all_complaints)}) give no usable state (other territories, military addresses or blank) and are not in any rate. ` : ""}Rates also depend on how readily people complain to the CFPB rather than to other agencies, and a sudden jump in one state can reflect a change in who files complaints rather than more fraud.</p>
            <p>Analysts can explore earlier periods by product and fraud type in the <a href="./fraud_intelligence.html">national trends explorer</a> of the Research Lab.</p>
          </div>
        </More>
      </Section>
    </Page>
  );
}

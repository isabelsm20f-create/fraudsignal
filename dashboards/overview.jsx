// Home page: what FraudSignal is, in one sentence, and the three things a visitor can do with it.
// Every figure is computed from the published tables (at build time, see site/prerender.mjs), so the
// page appears without starting the in-browser database and stays right after each weekly update.
import React, { useState } from "react";
import { Page, useQ } from "./_lib/layout.jsx";
import { Sparkline } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmt1, fmtChange, fmtDate, fmtMonthLong, rangeLabel } from "./_lib/format.js";
import { allTrends, rankTrends } from "./_lib/trends.js";

export default function Dashboard() {
  const meta = useQ("site_meta").first;
  const head = useQ("overview").first;
  const monthly = useQ("ov_monthly").rows;
  const iss = useQ("ov_issuers").first;
  const nat = useQ("ov_national").first;
  const states = useQ("ov_state_list").rows;
  const data = { tr_types: useQ("tr_types").rows, tr_channels: useQ("tr_channels").rows, tr_states: useQ("tr_states").rows, tr_issuers: useQ("tr_issuers").rows };
  const [st, setSt] = useState("");

  const last = meta && meta.last_complete_month;
  const dots = "…";
  const millions = meta ? (meta.total_complaints / 1e6).toFixed(1) : dots;
  const yoy = head && head.direct_fraud_yoy_change;
  const { rises, falls } = last ? rankTrends(allTrends(data, last, 3)) : { rises: [], falls: [] };
  const top = rises[0] || falls[0];
  const nClear = rises.length + falls.length;

  const hero = (
    <div className="wrap home-hero">
      <div>
        <h1>What Americans report about financial fraud</h1>
        <p className="standfirst">
          FraudSignal turns {millions} million complaints to the Consumer Financial Protection Bureau into three simple
          tools: compare banks and payment apps, check your state, and spot emerging complaint trends. Updated every week.
        </p>
        <div className="actions">
          <a className="btn" href="./compare.html">Compare institutions</a>
          <a className="btn ghost" href="./geographic_intelligence.html">Check your state</a>
          <a className="btn ghost" href="./trends.html">See what is changing</a>
        </div>
      </div>
      <section className="pulse tone-blue" aria-labelledby="pulse-h">
        <p className="lbl" id="pulse-h">Complaints alleging fraud, last 12 months</p>
        <p className="big">
          <b>{head ? fmtInt(head.direct_fraud_last_12m) : dots}</b>
          <span>{head ? <><span className="chg">{fmtChange(yoy, 0)}</span> on the previous 12 months</> : null}</span>
        </p>
        <Sparkline values={monthly.map((r) => r.direct_fraud_complaints)} height={110} fill={C.tint.blue}
          ariaLabel={`Monthly complaints alleging fraud from January 2018 to ${last ? fmtMonthLong(last) : "the latest month"}`} />
        <p className="cap">Per month, January 2018 to {last ? fmtMonthLong(last) : dots}. Complaints are allegations, not verified fraud.</p>
      </section>
    </div>
  );

  return (
    <Page slug="overview" hero={hero}>
      <div className="tasks">
        <section className="task tone-blue" aria-labelledby="t1">
          <p className="no">01</p>
          <h2 id="t1"><a href="./compare.html">Compare institutions</a></h2>
          <p className="d">Put up to four banks and payment apps side by side: what their customers report, how it has changed, and any unusual activity.</p>
          <div className="live">
            <div className="v">{iss ? iss.companies : dots}</div>
            <div className="k">banks, card issuers and payment apps, checked every month</div>
            <a className="btn" href="./compare.html">Start comparing</a>
          </div>
        </section>
        <section className="task tone-sage" aria-labelledby="t2">
          <p className="no">02</p>
          <h2 id="t2"><a href="./geographic_intelligence.html">Fraud by state</a></h2>
          <p className="d">How often people in your state report fraud, what they report, and where to get help.</p>
          <div className="live">
            <div className="v">{nat ? fmt1(nat.rate) : dots}</div>
            <div className="k">complaints alleging fraud per 100,000 residents a year, United States</div>
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (st) window.location.href = `./geographic_intelligence.html?~state=${encodeURIComponent(st)}`; }}>
              <label className="sr-only" htmlFor="home-state">Choose your state</label>
              <select id="home-state" value={st} onChange={(e) => setSt(e.target.value)}>
                <option value="">Choose your state</option>
                {states.map((s) => <option key={s.state} value={s.state}>{s.state_name}</option>)}
              </select>
              <button className="btn" type="submit" disabled={!st}>Show</button>
            </form>
          </div>
        </section>
        <section className="task tone-rose" aria-labelledby="t3">
          <p className="no">03</p>
          <h2 id="t3"><a href="./trends.html">Emerging trends</a></h2>
          <p className="d">Which kinds of fraud complaints are rising or falling fastest, checked so that ordinary ups and downs are not reported as news.</p>
          <div className="live">
            {top ? (
              <>
                <div className="v">{fmtChange(top.change, 0)}</div>
                <div className="k">{top.label} ({top.dimLabel.toLowerCase()}), {rangeLabel(last, 2)} against a year earlier · {nClear} clear {nClear === 1 ? "change" : "changes"} this quarter</div>
              </>
            ) : (
              <>
                <div className="v">{last ? "None" : dots}</div>
                <div className="k">{last ? `No clear changes in ${rangeLabel(last, 2)} against a year earlier` : ""}</div>
              </>
            )}
            <a className="btn" href="./trends.html">See all trends</a>
          </div>
        </section>
      </div>
      <div className="home-note">
        <p>Complaints are what consumers tell the CFPB. They are not verified fraud, and they do not measure how safe a company is.{" "}
          <a href="./report.html">Affected by fraud? Report it and get help</a>.</p>
        <p>{meta ? `Updated ${fmtDate(meta.last_updated)}` : ""} · <a href="./research.html">Research Lab</a> for the detailed analysis</p>
      </div>
    </Page>
  );
}

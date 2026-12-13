// Compare institutions (flagship): two to four banks or payment companies side by side.
// What their customers report (composition), how it changed, the monthly trend and unusual activity.
// No ranking: counts follow company size, so comparisons use shares, changes and each company against
// its own history. Every figure comes from build-time query results; the selection is kept in the URL.
// Institutions are read from the data (reference/company_xwalk.csv), so adding one needs no code change.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, More, Note, DataTable, useQ } from "./_lib/layout.jsx";
import { LineChart, DotPlot, FlagStrip, TipRows } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtPct, fmtChange, fmtMonth, fmtMonthLong, rangeLabel, fmtZ, toDate } from "./_lib/format.js";

const COLORS = [C.series[0], C.series[1], C.series[2], C.series[3]];   // one colour per selection slot, validated palette
const MAX = COLORS.length;
const DEFAULT = "JPM,BAC,WFC";
const MIN_N = 30;            // fewer complaints than this: no percentage or change is shown
const TYPES = [
  ["unauthorized", "Unauthorized transaction"],
  ["scam", "Scam"],
  ["new_account", "Account or loan opened without consent"],
  ["identity_theft", "Debt from identity theft"],
  ["impersonation", "Impersonation"],
];
const PRESETS = [
  { label: "Largest banks", ids: ["JPM", "BAC", "WFC"] },
  { label: "Payment apps", ids: ["PYPL", "XYZ", "CHYM"] },
  { label: "Card issuers", ids: ["AXP", "COF", "SYF", "C"] },
];
const pct0 = (v) => (v == null || !isFinite(v) ? "–" : `${Math.round(v * 100)}%`);
const changeWord = (v) => (v >= 0.005 ? `rose ${Math.round(v * 100)}%` : v <= -0.005 ? `fell ${Math.round(-v * 100)}%` : "was unchanged");

/** The selection as slots ("JPM,,WFC"): an institution keeps its slot, and so its colour, while others change. */
function useSelection(valid) {
  const [raw, setRaw] = useUrlState("cmp", DEFAULT);
  const slots = String(raw || "").split(",").slice(0, MAX).map((s) => (valid.size === 0 || valid.has(s) ? s : ""));
  const write = (arr) => { while (arr.length && !arr[arr.length - 1]) arr.pop(); setRaw(arr.join(",")); };
  const toggle = (id) => {
    const a = slots.slice();
    const i = a.indexOf(id);
    if (i >= 0) a[i] = "";
    else { const free = a.indexOf(""); if (free >= 0) a[free] = id; else if (a.length < MAX) a.push(id); else return; }
    write(a);
  };
  const preset = (ids) => write(ids.filter((id) => valid.has(id)).slice(0, MAX));
  return { slots, toggle, preset };
}

export default function Dashboard() {
  const list = useQ("compare").rows;
  const monthly = useQ("cmp_monthly").rows;
  const typeRows = useQ("cmp_types").rows;
  const prodRows = useQ("cmp_products").rows;
  const flagRows = useQ("cmp_flags").rows;
  const meta = useQ("site_meta").first;
  const [measure, setMeasure] = useUrlState("view", "index");
  const [span, setSpan] = useUrlState("span", "3y");

  const byId = Object.fromEntries(list.map((r) => [r.issuer_id, r]));
  const { slots, toggle, preset } = useSelection(new Set(list.map((r) => r.issuer_id)));
  const sel = slots.map((id, i) => (id && byId[id] ? { id, i, color: COLORS[i], info: byId[id] } : null)).filter(Boolean);
  const last = meta && meta.last_complete_month;
  const groups = [...new Set(list.map((r) => r.peer_group_label))];
  const full = slots.filter(Boolean).length >= MAX;

  // ---- per-institution figures
  const mon = {};
  monthly.forEach((r) => { (mon[r.issuer_id] = mon[r.issuer_id] || []).push(r); });
  const T = Object.fromEntries(typeRows.map((r) => [r.issuer_id, r]));
  const fig = Object.fromEntries(sel.map((s) => {
    const t = T[s.id] || {};
    const rows = mon[s.id] || [];
    const recent = rows.slice(-24);
    const comparable = new Set(recent.map((r) => r.regime)).size <= 1;
    const types = TYPES.map(([k, label]) => ({ k, label, n: t[`${k}_12`] || 0, p: t[`${k}_p12`] || 0 }));
    const topType = types.slice().sort((a, b) => b.n - a.n)[0];
    const fl = flagRows.filter((r) => r.issuer_id === s.id);
    const anyFlag = (r) => r.reliability === "ok" && (r.flag_volume || r.flag_share || r.flag_peer);
    const latest = fl[fl.length - 1];
    return [s.id, {
      n12: t.direct_12 || 0, p12: t.direct_p12 || 0, e12: t.eligible_12 || 0, ep12: t.eligible_p12 || 0,
      share: t.eligible_12 ? t.direct_12 / t.eligible_12 : null, shareP: t.eligible_p12 ? t.direct_p12 / t.eligible_p12 : null,
      comparable, change: comparable && t.direct_p12 >= MIN_N ? t.direct_12 / t.direct_p12 - 1 : null,
      types, topType, flagged: fl.filter(anyFlag).length, assessed: fl.filter((r) => r.reliability === "ok").length,
      latestFlagged: latest && anyFlag(latest), breakMonth: (rows.find((r) => r.regime === "proforma") || {}).received_month,
    }];
  }));
  const nameOf = (s) => s.info.display_name;
  const sw = (s) => <i className="swatch" style={{ background: s.color }} aria-hidden="true" />;

  // ---- key differences, each stated only when the data clearly support it
  const diffs = [];
  if (sel.length >= 2 && last) {
    const sh = sel.filter((s) => fig[s.id].e12 >= 200 && fig[s.id].share != null).sort((a, b) => fig[b.id].share - fig[a.id].share);
    if (sh.length >= 2) {
      const [hi, lo] = [sh[0], sh[sh.length - 1]];
      if (fig[hi.id].share - fig[lo.id].share >= 0.05)
        diffs.push(<>Fraud is a bigger part of what customers complain about at {sw(hi)}<b>{nameOf(hi)}</b> ({pct0(fig[hi.id].share)} of its complaints) than at {sw(lo)}<b>{nameOf(lo)}</b> ({pct0(fig[lo.id].share)}).</>);
      else diffs.push(<>Fraud makes up a similar share of complaints at {sh.map((s, i) => <React.Fragment key={s.id}>{i ? (i === sh.length - 1 ? " and " : ", ") : ""}{sw(s)}<b>{nameOf(s)}</b></React.Fragment>)} ({sh.map((s) => pct0(fig[s.id].share)).join(", ")}).</>);
    }
    const big = sel.filter((s) => fig[s.id].n12 >= 100);
    if (big.length >= 2) {
      let best = null;
      TYPES.forEach(([k, label]) => {
        const v = big.map((s) => ({ s, p: fig[s.id].types.find((t) => t.k === k).n / fig[s.id].n12 })).sort((a, b) => b.p - a.p);
        const gap = v[0].p - v[v.length - 1].p;
        if (!best || gap > best.gap) best = { label, gap, hi: v[0], lo: v[v.length - 1] };
      });
      if (best && best.gap >= 0.15)
        diffs.push(<><b>{best.label}</b> accounts for {pct0(best.hi.p)} of fraud complaints at {sw(best.hi.s)}<b>{nameOf(best.hi.s)}</b>, against {pct0(best.lo.p)} at {sw(best.lo.s)}<b>{nameOf(best.lo.s)}</b>.</>);
    }
    const ch = sel.filter((s) => fig[s.id].change != null && fig[s.id].p12 >= 100).sort((a, b) => fig[b.id].change - fig[a.id].change);
    if (ch.length >= 2 && fig[ch[0].id].change - fig[ch[ch.length - 1].id].change >= 0.2) {
      const [hi, lo] = [ch[0], ch[ch.length - 1]];
      diffs.push(<>Over the past year, complaints alleging fraud {changeWord(fig[hi.id].change)} at {sw(hi)}<b>{nameOf(hi)}</b> and {changeWord(fig[lo.id].change)} at {sw(lo)}<b>{nameOf(lo)}</b>.</>);
    }
    const now = sel.filter((s) => fig[s.id].latestFlagged);
    diffs.push(now.length
      ? <>In {fmtMonthLong(last)}, {now.map((s, i) => <React.Fragment key={s.id}>{i ? (i === now.length - 1 ? " and " : ", ") : ""}{sw(s)}<b>{nameOf(s)}</b></React.Fragment>)} had unusually many complaints alleging fraud for {now.length === 1 ? "that company" : "those companies"}, judged against {now.length === 1 ? "its" : "their"} own history (see below).</>
      : <>None of the selected institutions had unusual complaint activity in {fmtMonthLong(last)}, judged against each one's own history.</>);
  }

  // ---- trend chart
  const months = span === "all" ? null : 36;
  const series = sel.map((s) => {
    let rows = mon[s.id] || [];
    if (months) rows = rows.slice(-months);
    const avg = rows.reduce((a, r) => a + r.direct_n, 0) / Math.max(1, rows.length);
    const val = (r) => measure === "count" ? r.direct_n : measure === "share" ? (r.eligible_n >= 20 ? r.direct_n / r.eligible_n : null) : (avg > 0 ? (r.direct_n / avg) * 100 : null);
    return { key: s.id, label: nameOf(s), color: s.color, values: rows.map((r) => ({ x: r.received_month, y: val(r) })) };
  });
  const brk = sel.map((s) => fig[s.id].breakMonth && { s, m: fig[s.id].breakMonth }).filter(Boolean);
  const vlines = brk.map((b) => ({ x: b.m, label: `${nameOf(b.s)}: recording change` }));
  const yFmt = measure === "share" ? (v) => `${Math.round(v * 100)}%` : measure === "index" ? (v) => String(Math.round(v)) : undefined;
  const vFmt = measure === "share" ? (v) => fmtPct(v) : measure === "index" ? (v) => (v == null ? "–" : String(Math.round(v))) : fmtInt;
  const measureText = { index: "Index: each institution's own monthly average over the period = 100", share: "Share of each institution's complaints that allege fraud (credit reporting excluded)", count: "Number of complaints alleging fraud" }[measure];

  // ---- products (latest 12 months), the products that matter for at least one selected institution
  const prod = {};
  prodRows.forEach((r) => { (prod[r.issuer_id] = prod[r.issuer_id] || {})[r.product_group] = r.direct_fraud_last_12m || 0; });
  const prodNames = [...new Set(prodRows.map((r) => r.product_group))]
    .filter((p) => sel.some((s) => fig[s.id].n12 >= MIN_N && (prod[s.id]?.[p] || 0) / fig[s.id].n12 >= 0.03))
    .sort((a, b) => sel.reduce((t, s) => t + (prod[s.id]?.[b] || 0) / (fig[s.id].n12 || 1), 0) - sel.reduce((t, s) => t + (prod[s.id]?.[a] || 0) / (fig[s.id].n12 || 1), 0));

  // ---- flags (latest 24 months)
  const flagMonths = [...new Set(flagRows.map((r) => String(r.received_month)))].sort();
  const stripRows = (s) => {
    const fl = Object.fromEntries(flagRows.filter((r) => r.issuer_id === s.id).map((r) => [String(r.received_month), r]));
    const cell = (m, key, label, val) => {
      const r = fl[m];
      const ok = r && r.reliability === "ok";
      return { flag: ok && r[key], assessed: ok,
        tip: <TipRows title={`${nameOf(s)}, ${fmtMonth(m)}`} rows={[{ k: label, v: !r ? "no data" : ok ? val(r) : "not assessed" }]}
          note={ok && r[key] ? "Unusually high for this company" : !ok && r ? "Too few complaints or too little history to judge" : null} /> };
    };
    return [
      { label: "Volume", cells: flagMonths.map((m) => cell(m, "flag_volume", "Against its own last 12 months", (r) => `${fmtZ(r.volume_z)} SD`)) },
      { label: "Fraud share", cells: flagMonths.map((m) => cell(m, "flag_share", "Share alleging fraud", (r) => `${fmtZ(r.share_z)} SD`)) },
      { label: "Against peers", cells: flagMonths.map((m) => cell(m, "flag_peer", "Growth against peers", (r) => fmtChange(r.peer_rel_growth_pct, 0))) },
    ];
  };

  const loading = !list.length;
  const n = sel.length;
  return (
    <Page
      slug="compare"
      kicker="Compare institutions"
      title="How do complaint patterns differ between banks and payment apps?"
      standfirst="Choose up to four institutions. FraudSignal shows what their customers report to the CFPB and how it is changing. It does not rank companies by safety: bigger companies receive more complaints."
      filterBar={
        <div className="picker" role="group" aria-label="Choose institutions to compare">
          {groups.map((g) => (
            <div className="grp" key={g}>
              <span className="grp-l">{g}</span>
              <div className="chips">
                {list.filter((r) => r.peer_group_label === g).map((r) => {
                  const slot = slots.indexOf(r.issuer_id);
                  const on = slot >= 0;
                  return (
                    <button key={r.issuer_id} type="button" className="chip" aria-pressed={on} disabled={!on && full}
                      title={`${r.issuer_name}${r.ticker ? ` (${r.ticker})` : ""}`} onClick={() => toggle(r.issuer_id)}>
                      <i style={on ? { background: COLORS[slot] } : undefined} aria-hidden="true" />{r.display_name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="presets">
            <span>Quick picks:</span>
            {PRESETS.map((p) => <button key={p.label} type="button" onClick={() => preset(p.ids)}>{p.label}</button>)}
            <span>{full ? "Four selected: remove one to add another." : `Up to ${MAX}.`}</span>
          </div>
        </div>
      }
    >
      {loading ? <div className="placeholder" style={{ height: 300, marginTop: 24 }}>Loading data…</div> : n === 0 ? (
        <div className="empty-card" style={{ marginTop: 28 }}>Choose at least one institution above, or use a quick pick.</div>
      ) : (
        <>
          <Section id="glance" title={n === 1 ? nameOf(sel[0]) : "At a glance"}
            intro={last ? `Latest 12 complete months: ${rangeLabel(last, 11)}, compared with the 12 months before.` : null}>
            <div className="cmp-cols" style={{ "--n": n }}>
              {sel.map((s) => {
                const f = fig[s.id];
                return (
                  <article className="cmp-card" key={s.id} style={{ "--c": s.color }}>
                    <h3>{nameOf(s)}</h3>
                    <p className="sub">{s.info.ticker || "Private company"} · {s.info.peer_group_label}</p>
                    <dl>
                      <div><dt>Share of its complaints that allege fraud</dt>
                        <dd><b>{pct0(f.share)}</b><span className="soft small">{f.shareP != null ? `was ${pct0(f.shareP)} a year before` : ""}</span></dd></div>
                      <div><dt>Complaints alleging fraud</dt>
                        <dd><b>{fmtInt(f.n12)}</b><span className="soft small">of {fmtInt(f.e12)} complaints in all</span></dd></div>
                      <div><dt>Change on the previous 12 months</dt>
                        <dd>{f.change != null ? <b>{fmtChange(f.change, 0)}</b> : <span className="soft">{f.comparable ? "Too few complaints to compare" : "Not comparable (recording change)"}</span>}</dd></div>
                      <div><dt>Most common allegation</dt>
                        <dd>{f.n12 >= MIN_N ? <>{f.topType.label} <span className="soft">({pct0(f.topType.n / f.n12)})</span></> : <span className="soft">Too few complaints</span>}</dd></div>
                      <div><dt>Months with unusual activity, last 24</dt>
                        <dd><b>{f.flagged}</b><span className="soft small">{f.assessed < 24 ? `${f.assessed} months could be assessed` : "all 24 assessed"}</span></dd></div>
                    </dl>
                  </article>
                );
              })}
            </div>
            {diffs.length > 0 && (
              <>
                <h3 style={{ margin: "0 0 10px" }}>Key differences</h3>
                <ul className="diffs">{diffs.map((d, i) => <li key={i}>{d}</li>)}</ul>
              </>
            )}
            {brk.length > 0 && (
              <Note title="Change in how complaints are recorded">
                <p>The CFPB stopped attributing complaints to Discover Bank after March 2026; from April 2026 they are recorded under Capital One, which completed its acquisition of Discover in 2025. Capital One's year-on-year change is therefore not shown, and its monthly series rises at that point for a reason unrelated to fraud.</p>
              </Note>
            )}
          </Section>

          <Section id="composition" title="What customers report"
            intro={last ? `Complaints alleging fraud, ${rangeLabel(last, 11)}, by type and by product. Percentages of each institution's own total, so companies of different size can be compared.` : null}>
            <div className="grid-2">
              <ChartFrame title="Type of fraud alleged" sub="Share of each institution's complaints alleging fraud"
                legend={sel.map((s) => ({ type: "dot", color: s.color, label: nameOf(s) }))}
                table={{ columns: [{ key: "label", label: "Type" }, ...sel.map((s) => ({ key: s.id, label: nameOf(s), numeric: true, render: (r) => r[s.id] }))],
                  rows: TYPES.map(([k, label]) => ({ label, ...Object.fromEntries(sel.map((s) => { const t = fig[s.id].types.find((x) => x.k === k); return [s.id, fig[s.id].n12 >= MIN_N ? `${pct0(t.n / fig[s.id].n12)} (${fmtInt(t.n)})` : "too few"]; })) })) }}>
                <DotPlot ariaLabel="Share of complaints alleging fraud by type, for each selected institution. The table view lists every value." max={1}
                  rows={TYPES.map(([k, label]) => ({ key: k, label, values: sel.map((s) => { const t = fig[s.id].types.find((x) => x.k === k); return { key: s.id, label: nameOf(s), color: s.color, v: fig[s.id].n12 >= MIN_N ? t.n / fig[s.id].n12 : null, n: t.n }; }) }))} />
              </ChartFrame>
              <ChartFrame title="Product involved" sub="Share of each institution's complaints alleging fraud (products with at least 3% at one institution)"
                legend={sel.map((s) => ({ type: "dot", color: s.color, label: nameOf(s) }))}
                table={{ columns: [{ key: "label", label: "Product" }, ...sel.map((s) => ({ key: s.id, label: nameOf(s), numeric: true, render: (r) => r[s.id] }))],
                  rows: prodNames.map((p) => ({ label: p, ...Object.fromEntries(sel.map((s) => [s.id, fig[s.id].n12 >= MIN_N ? `${pct0((prod[s.id]?.[p] || 0) / fig[s.id].n12)} (${fmtInt(prod[s.id]?.[p] || 0)})` : "too few"])) })) }}>
                <DotPlot ariaLabel="Share of complaints alleging fraud by product, for each selected institution. The table view lists every value." max={1}
                  rows={prodNames.map((p) => ({ key: p, label: p, values: sel.map((s) => ({ key: s.id, label: nameOf(s), color: s.color, v: fig[s.id].n12 >= MIN_N ? (prod[s.id]?.[p] || 0) / fig[s.id].n12 : null, n: prod[s.id]?.[p] || 0 })) }))} />
              </ChartFrame>
            </div>
          </Section>

          <Section id="trend" title="Trend">
            <div className="controls">
              <div className="field">
                <span className="label" id="m-l">Show</span>
                <div className="seg" role="radiogroup" aria-labelledby="m-l">
                  {[["index", "Against own average"], ["share", "Share alleging fraud"], ["count", "Number"]].map(([v, l]) => (
                    <label key={v}><input type="radio" name="view" value={v} checked={measure === v} onChange={() => setMeasure(v)} />{l}</label>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="label" id="s-l">Period</span>
                <div className="seg" role="radiogroup" aria-labelledby="s-l">
                  {[["3y", "Last 3 years"], ["all", "Since 2018"]].map(([v, l]) => (
                    <label key={v}><input type="radio" name="span" value={v} checked={span === v} onChange={() => setSpan(v)} />{l}</label>
                  ))}
                </div>
              </div>
            </div>
            <ChartFrame title="Complaints alleging fraud, per month" sub={measureText}
              legend={[...sel.map((s) => ({ color: s.color, label: nameOf(s) })), ...(vlines.length ? [{ color: C.axis, label: "Recording change" }] : [])]}
              table={{ columns: [{ key: "m", label: "Month", render: (r) => fmtMonth(r.x) }, ...series.map((s) => ({ key: s.key, label: s.label, numeric: true, render: (r) => vFmt(r[s.key]) }))],
                rows: (series[0] ? series[0].values : []).map((v, i) => ({ x: v.x, ...Object.fromEntries(series.map((s) => [s.key, s.values[i] ? s.values[i].y : null])) })) }}>
              <LineChart height={340} series={series} vlines={vlines} yFmt={yFmt} valueFmt={vFmt}
                refLines={measure === "index" ? [{ y: 100, label: "Own average" }] : []}
                ariaLabel={`Monthly complaints alleging fraud for ${sel.map(nameOf).join(", ")}: ${measureText}`} />
            </ChartFrame>
          </Section>

          <Section id="change" title="How it changed"
            intro={last ? `Complaints alleging fraud in ${rangeLabel(last, 11)} against ${rangeLabel(last, 23, 12)}, by type. Changes based on fewer than ${MIN_N} complaints are not shown.` : null}>
            <DataTable
              minWidth={560}
              columns={[{ key: "label", label: "Type of fraud" }, ...sel.map((s) => ({ key: s.id, label: <span>{sw(s)}{nameOf(s)}</span>, numeric: true, render: (r) => r[s.id] }))]}
              rows={[...TYPES.map(([k, label]) => ({ label, k })), { label: "All complaints alleging fraud", k: "all" }].map((row) => ({
                label: row.label,
                ...Object.fromEntries(sel.map((s) => {
                  const f = fig[s.id];
                  const t = row.k === "all" ? { n: f.n12, p: f.p12 } : f.types.find((x) => x.k === row.k);
                  if (!f.comparable) return [s.id, <span className="few">not comparable</span>];
                  if (t.p < MIN_N || t.n < MIN_N) return [s.id, <span className="few">too few ({fmtInt(t.p)} → {fmtInt(t.n)})</span>];
                  return [s.id, <><span className="chg-up">{fmtChange(t.n / t.p - 1, 0)}</span> <span className="dim">({fmtInt(t.p)} → {fmtInt(t.n)})</span></>];
                })),
              }))}
            />
          </Section>

          <Section id="unusual" title="Unusual activity"
            intro="Each month, every institution is checked against its own previous 12 months and against similar companies, on three separate measures. A filled dot marks a month when complaints were unusually high for that company. It is not evidence of wrongdoing.">
            <div className="strip">
              {sel.map((s) => (
                <div key={s.id}>
                  <p className="who">{sw(s)}{nameOf(s)}<span className="cnt">{fig[s.id].flagged} {fig[s.id].flagged === 1 ? "month" : "months"} with at least one flag</span></p>
                  <FlagStrip months={flagMonths} rows={stripRows(s)} color={s.color}
                    ariaLabel={`Unusual-activity flags for ${nameOf(s)} over the latest 24 months: ${fig[s.id].flagged} months flagged.`} />
                </div>
              ))}
            </div>
            <p className="small muted" style={{ marginTop: 12 }}>Small grey dots: checked, nothing unusual. Hollow dots: not assessed (too few complaints or too little history). Full detail, with the expected range for every month, is in the{" "}
              {sel.length ? <a href={`./corporate_risk_monitor.html?$ISSUER=${encodeURIComponent(sel[0].id)}`}>Corporate Risk Monitor</a> : "Corporate Risk Monitor"}.</p>
          </Section>

          <Section id="read" title="How to read this comparison">
            <More title="Why FraudSignal does not rank institutions">
              <div className="prose">
                <p>A complaint is what one consumer told the CFPB. The CFPB does not verify that fraud happened, and complaint counts grow with the number of customers a company has, how easy it is to complain, and news coverage. A company with more complaints is not necessarily less safe.</p>
                <p>That is why this page compares each institution's mix of complaints, its changes over time and its activity against its own history, rather than raw totals. The share of complaints that allege fraud is the closest to a size-neutral figure, but it also depends on how many other problems customers report.</p>
              </div>
            </More>
            <More title="Definitions and data">
              <div className="prose">
                <p><b>Complaints alleging fraud</b>: the consumer says fraud happened to them (a scam, an unauthorized transaction, an account opened in their name, debt from identity theft, or impersonation). <b>Share alleging fraud</b>: those complaints as a share of all the company's complaints outside credit reporting. Classification rules are on the <a href="./methodology.html#classification">methods page</a>.</p>
                <p><b>Unusual activity</b>: the three indicators of the <a href="./corporate_risk_monitor.html">Corporate Risk Monitor</a> (volume against the company's own previous 12 months, fraud share against its own previous 12 months, and growth against similar companies). They are kept separate and never combined into a score.</p>
                <p>Institutions and the CFPB company names mapped to each are listed on the <a href="./methodology.html#companies">methods page</a>. Data: CFPB Consumer Complaint Database{meta ? `, complete months to ${fmtMonthLong(meta.last_complete_month)}` : ""}; updated weekly.</p>
              </div>
            </More>
          </Section>
        </>
      )}
    </Page>
  );
}

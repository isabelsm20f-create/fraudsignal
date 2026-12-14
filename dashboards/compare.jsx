// Compare institutions (flagship): two to four banks or payment companies side by side.
// What their customers report (composition), how it changed, the monthly trend and unusual activity.
// No ranking: counts follow company size, so comparisons use shares, changes and each company against
// its own history. Every figure comes from build-time query results; the selection is kept in the URL.
// Institutions are read from the data (reference/company_xwalk.csv), so adding one needs no code change.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, More, Note, DataTable, useQ, useLang, t, tj, label } from "./_lib/layout.jsx";
import { LineChart, DotPlot, FlagStrip, TipRows } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtPct, fmtChange, fmtMonth, fmtMonthLong, rangeLabel, fmtZ, toDate } from "./_lib/format.js";

const COLORS = [C.series[0], C.series[1], C.series[2], C.series[3]];   // one colour per selection slot, validated palette
const MAX = COLORS.length;
const DEFAULT = "JPM,BAC,WFC";
const MIN_N = 30;            // fewer complaints than this: no percentage or change is shown
const T = (k, v) => t(`cmp.${k}`, v);
// column prefix in cmp_types -> fraud type key (labels.fraudType)
const TYPE_KEYS = [["unauthorized", "unauthorized_transaction"], ["scam", "scam"], ["new_account", "new_account_fraud"], ["identity_theft", "identity_theft"], ["impersonation", "impersonation"]];
const types = () => TYPE_KEYS.map(([k, f]) => [k, label("fraudType", f)]);
const PRESETS = [
  { key: "presetBanks", ids: ["JPM", "BAC", "WFC"] },
  { key: "presetApps", ids: ["PYPL", "XYZ", "CHYM"] },
  { key: "presetCards", ids: ["AXP", "COF", "SYF", "C"] },
];
const pct0 = (v) => (v == null || !isFinite(v) ? "–" : `${Math.round(v * 100)}%`);
const changeWord = (v) => (v >= 0.005 ? T("rose", { p: Math.round(v * 100) }) : v <= -0.005 ? T("fell", { p: Math.round(-v * 100) }) : T("unchanged"));
/** "A, B and C" in the page language. */
const andList = (nodes) => nodes.map((n, i) => <React.Fragment key={i}>{i ? (i === nodes.length - 1 ? ` ${T("and")} ` : ", ") : ""}{n}</React.Fragment>);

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
  useLang();
  const TYPES = types();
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
  const TY = Object.fromEntries(typeRows.map((r) => [r.issuer_id, r]));
  const fig = Object.fromEntries(sel.map((s) => {
    const t = TY[s.id] || {};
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
        diffs.push(tj("cmp.dShareGap", { hi: <>{sw(hi)}<b>{nameOf(hi)}</b></>, hiP: pct0(fig[hi.id].share), lo: <>{sw(lo)}<b>{nameOf(lo)}</b></>, loP: pct0(fig[lo.id].share) }));
      else diffs.push(tj("cmp.dShareSimilar", { list: andList(sh.map((s) => <>{sw(s)}<b>{nameOf(s)}</b></>)), pcts: sh.map((s) => pct0(fig[s.id].share)).join(", ") }));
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
        diffs.push(tj("cmp.dType", { type: <b>{best.label}</b>, hiP: pct0(best.hi.p), hi: <>{sw(best.hi.s)}<b>{nameOf(best.hi.s)}</b></>, loP: pct0(best.lo.p), lo: <>{sw(best.lo.s)}<b>{nameOf(best.lo.s)}</b></> }));
    }
    const ch = sel.filter((s) => fig[s.id].change != null && fig[s.id].p12 >= 100).sort((a, b) => fig[b.id].change - fig[a.id].change);
    if (ch.length >= 2 && fig[ch[0].id].change - fig[ch[ch.length - 1].id].change >= 0.2) {
      const [hi, lo] = [ch[0], ch[ch.length - 1]];
      diffs.push(tj("cmp.dChange", { hiC: changeWord(fig[hi.id].change), hi: <>{sw(hi)}<b>{nameOf(hi)}</b></>, loC: changeWord(fig[lo.id].change), lo: <>{sw(lo)}<b>{nameOf(lo)}</b></> }));
    }
    const now = sel.filter((s) => fig[s.id].latestFlagged);
    diffs.push(now.length
      ? tj(now.length === 1 ? "cmp.dNowOne" : "cmp.dNowMany", { month: fmtMonthLong(last), list: andList(now.map((s) => <>{sw(s)}<b>{nameOf(s)}</b></>)) })
      : T("dNowNone", { month: fmtMonthLong(last) }));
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
  const vlines = brk.map((b) => ({ x: b.m, label: T("recChangeOf", { name: nameOf(b.s) }) }));
  const yFmt = measure === "share" ? (v) => `${Math.round(v * 100)}%` : measure === "index" ? (v) => String(Math.round(v)) : undefined;
  const vFmt = measure === "share" ? (v) => fmtPct(v) : measure === "index" ? (v) => (v == null ? "–" : String(Math.round(v))) : fmtInt;
  const measureText = T(`measure.${measure === "share" || measure === "count" ? measure : "index"}`);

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
        tip: <TipRows title={`${nameOf(s)}, ${fmtMonth(m)}`} rows={[{ k: label, v: !r ? T("noData") : ok ? val(r) : T("notAssessed") }]}
          note={ok && r[key] ? T("unusualHigh") : !ok && r ? T("tooFewJudge") : null} /> };
    };
    return [
      { label: T("sVolume"), cells: flagMonths.map((m) => cell(m, "flag_volume", T("sVolumeK"), (r) => `${fmtZ(r.volume_z)} ${T("sd")}`)) },
      { label: T("sShare"), cells: flagMonths.map((m) => cell(m, "flag_share", T("sShareK"), (r) => `${fmtZ(r.share_z)} ${T("sd")}`)) },
      { label: T("sPeers"), cells: flagMonths.map((m) => cell(m, "flag_peer", T("sPeersK"), (r) => fmtChange(r.peer_rel_growth_pct, 0))) },
    ];
  };

  const loading = !list.length;
  const n = sel.length;
  return (
    <Page
      slug="compare"
      meta="cmp"
      kicker={T("kicker")}
      title={T("title")}
      standfirst={T("standfirst")}
      filterBar={
        <div className="picker" role="group" aria-label={T("pickerAria")}>
          {groups.map((g) => (
            <div className="grp" key={g}>
              <span className="grp-l">{label("peerGroup", g)}</span>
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
            <span>{T("quick")}</span>
            {PRESETS.map((p) => <button key={p.key} type="button" onClick={() => preset(p.ids)}>{T(p.key)}</button>)}
            <span>{full ? T("full") : T("upTo", { n: MAX })}</span>
          </div>
        </div>
      }
    >
      {loading ? <div className="placeholder" style={{ height: 300, marginTop: 24 }}>{t("common.loadingData")}</div> : n === 0 ? (
        <div className="empty-card" style={{ marginTop: 28 }}>{T("empty")}</div>
      ) : (
        <>
          <Section id="glance" title={n === 1 ? nameOf(sel[0]) : T("glance")}
            intro={last ? T("glanceIntro", { range: rangeLabel(last, 11) }) : null}>
            <div className="cmp-cols" style={{ "--n": n }}>
              {sel.map((s) => {
                const f = fig[s.id];
                return (
                  <article className="cmp-card" key={s.id} style={{ "--c": s.color }}>
                    <h3>{nameOf(s)}</h3>
                    <p className="sub">{s.info.ticker || T("private")} · {label("peerGroup", s.info.peer_group_label)}</p>
                    <dl>
                      <div><dt>{T("cShare")}</dt>
                        <dd><b>{pct0(f.share)}</b><span className="soft small">{f.shareP != null ? T("cShareWas", { p: pct0(f.shareP) }) : ""}</span></dd></div>
                      <div><dt>{T("complaintsFraud")}</dt>
                        <dd><b>{fmtInt(f.n12)}</b><span className="soft small">{T("cOfAll", { n: fmtInt(f.e12) })}</span></dd></div>
                      <div><dt>{T("cChange")}</dt>
                        <dd>{f.change != null ? <b>{fmtChange(f.change, 0)}</b> : <span className="soft">{f.comparable ? T("tooFewCompare") : T("notComparableRec")}</span>}</dd></div>
                      <div><dt>{T("cTop")}</dt>
                        <dd>{f.n12 >= MIN_N ? <>{f.topType.label} <span className="soft">({pct0(f.topType.n / f.n12)})</span></> : <span className="soft">{T("tooFew")}</span>}</dd></div>
                      <div><dt>{T("cFlagged")}</dt>
                        <dd><b>{f.flagged}</b><span className="soft small">{f.assessed < 24 ? T("cAssessed", { n: f.assessed }) : T("cAssessedAll")}</span></dd></div>
                    </dl>
                  </article>
                );
              })}
            </div>
            {diffs.length > 0 && (
              <>
                <h3 style={{ margin: "0 0 10px" }}>{T("keyDiffs")}</h3>
                <ul className="diffs">{diffs.map((d, i) => <li key={i}>{d}</li>)}</ul>
              </>
            )}
            {brk.length > 0 && (
              <Note title={t("corp.recTitle")}>
                <p>{T("recText")}</p>
              </Note>
            )}
          </Section>

          <Section id="composition" title={T("compTitle")}
            intro={last ? T("compIntro", { range: rangeLabel(last, 11) }) : null}>
            <div className="grid-2">
              <ChartFrame title={T("typeTitle")} sub={T("typeSub")} query={["cmp_types"]}
                legend={sel.map((s) => ({ type: "dot", color: s.color, label: nameOf(s) }))}
                table={{ columns: [{ key: "label", label: T("type") }, ...sel.map((s) => ({ key: s.id, label: nameOf(s), numeric: true, render: (r) => r[s.id] }))],
                  rows: TYPES.map(([k, label]) => ({ label, ...Object.fromEntries(sel.map((s) => { const t = fig[s.id].types.find((x) => x.k === k); return [s.id, fig[s.id].n12 >= MIN_N ? `${pct0(t.n / fig[s.id].n12)} (${fmtInt(t.n)})` : T("tooFewLc")]; })) })) }}>
                <DotPlot ariaLabel={T("typeAria")} max={1}
                  rows={TYPES.map(([k, label]) => ({ key: k, label, values: sel.map((s) => { const t = fig[s.id].types.find((x) => x.k === k); return { key: s.id, label: nameOf(s), color: s.color, v: fig[s.id].n12 >= MIN_N ? t.n / fig[s.id].n12 : null, n: t.n }; }) }))} />
              </ChartFrame>
              <ChartFrame title={T("prodTitle")} sub={T("prodSub")} query={["cmp_products"]}
                legend={sel.map((s) => ({ type: "dot", color: s.color, label: nameOf(s) }))}
                table={{ columns: [{ key: "label", label: T("product") }, ...sel.map((s) => ({ key: s.id, label: nameOf(s), numeric: true, render: (r) => r[s.id] }))],
                  rows: prodNames.map((p) => ({ label: label("product", p), ...Object.fromEntries(sel.map((s) => [s.id, fig[s.id].n12 >= MIN_N ? `${pct0((prod[s.id]?.[p] || 0) / fig[s.id].n12)} (${fmtInt(prod[s.id]?.[p] || 0)})` : T("tooFewLc")])) })) }}>
                <DotPlot ariaLabel={T("prodAria")} max={1}
                  rows={prodNames.map((p) => ({ key: p, label: label("product", p), values: sel.map((s) => ({ key: s.id, label: nameOf(s), color: s.color, v: fig[s.id].n12 >= MIN_N ? (prod[s.id]?.[p] || 0) / fig[s.id].n12 : null, n: prod[s.id]?.[p] || 0 })) }))} />
              </ChartFrame>
            </div>
          </Section>

          <Section id="trend" title={T("trendTitle")}>
            <div className="controls">
              <div className="field">
                <span className="label" id="m-l">{T("show")}</span>
                <div className="seg" role="radiogroup" aria-labelledby="m-l">
                  {[["index", T("mIndex")], ["share", T("mShare")], ["count", T("mCount")]].map(([v, l]) => (
                    <label key={v}><input type="radio" name="view" value={v} checked={measure === v} onChange={() => setMeasure(v)} />{l}</label>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="label" id="s-l">{T("period")}</span>
                <div className="seg" role="radiogroup" aria-labelledby="s-l">
                  {[["3y", T("last3")], ["all", T("since2018")]].map(([v, l]) => (
                    <label key={v}><input type="radio" name="span" value={v} checked={span === v} onChange={() => setSpan(v)} />{l}</label>
                  ))}
                </div>
              </div>
            </div>
            <ChartFrame title={T("lineTitle")} sub={measureText} query={["cmp_monthly"]}
              legend={[...sel.map((s) => ({ color: s.color, label: nameOf(s) })), ...(vlines.length ? [{ color: C.axis, label: T("recChange") }] : [])]}
              table={{ columns: [{ key: "m", label: t("corp.month"), render: (r) => fmtMonth(r.x) }, ...series.map((s) => ({ key: s.key, label: s.label, numeric: true, render: (r) => vFmt(r[s.key]) }))],
                rows: (series[0] ? series[0].values : []).map((v, i) => ({ x: v.x, ...Object.fromEntries(series.map((s) => [s.key, s.values[i] ? s.values[i].y : null])) })) }}>
              <LineChart height={340} series={series} vlines={vlines} yFmt={yFmt} valueFmt={vFmt}
                refLines={measure === "index" ? [{ y: 100, label: T("ownAvg") }] : []}
                ariaLabel={T("lineAria", { names: sel.map(nameOf).join(", "), measure: measureText })} />
            </ChartFrame>
          </Section>

          <Section id="change" title={T("chgTitle")}
            intro={last ? T("chgIntro", { a: rangeLabel(last, 11), b: rangeLabel(last, 23, 12), n: MIN_N }) : null}>
            <DataTable
              minWidth={560}
              columns={[{ key: "label", label: T("typeOfFraud") }, ...sel.map((s) => ({ key: s.id, label: <span>{sw(s)}{nameOf(s)}</span>, numeric: true, render: (r) => r[s.id] }))]}
              rows={[...TYPES.map(([k, label]) => ({ label, k })), { label: T("allFraud"), k: "all" }].map((row) => ({
                label: row.label,
                ...Object.fromEntries(sel.map((s) => {
                  const f = fig[s.id];
                  const t = row.k === "all" ? { n: f.n12, p: f.p12 } : f.types.find((x) => x.k === row.k);
                  if (!f.comparable) return [s.id, <span className="few">{T("notComparableLc")}</span>];
                  if (t.p < MIN_N || t.n < MIN_N) return [s.id, <span className="few">{T("tooFewLc")} ({fmtInt(t.p)} → {fmtInt(t.n)})</span>];
                  return [s.id, <><span className="chg-up">{fmtChange(t.n / t.p - 1, 0)}</span> <span className="dim">({fmtInt(t.p)} → {fmtInt(t.n)})</span></>];
                })),
              }))}
            />
          </Section>

          <Section id="unusual" title={T("unTitle")}
            intro={T("unIntro")}>
            <div className="strip">
              {sel.map((s) => (
                <div key={s.id}>
                  <p className="who">{sw(s)}{nameOf(s)}<span className="cnt">{T(fig[s.id].flagged === 1 ? "flagCountOne" : "flagCount", { n: fig[s.id].flagged })}</span></p>
                  <FlagStrip months={flagMonths} rows={stripRows(s)} color={s.color}
                    ariaLabel={T("stripAria", { name: nameOf(s), n: fig[s.id].flagged })} />
                </div>
              ))}
            </div>
            <p className="small muted" style={{ marginTop: 12 }}>{tj("cmp.stripNote", { link: sel.length ? <a href={`./corporate.html?$ISSUER=${encodeURIComponent(sel[0].id)}`}>{T("monitor")}</a> : T("monitor") })}</p>
          </Section>

          <Section id="read" title={T("readTitle")}>
            <More title={T("whyTitle")}>
              <div className="prose">
                <p>{T("why1")}</p>
                <p>{T("why2")}</p>
              </div>
            </More>
            <More title={T("defTitle")}>
              <div className="prose">
                <p>{tj("cmp.def1", { a: <b>{T("complaintsFraud")}</b>, b: <b>{T("mShare")}</b>, link: <a href="./methods.html#classification">{T("methodsPage")}</a> })}</p>
                <p>{tj("cmp.def2", { a: <b>{T("unTitle")}</b>, link: <a href="./corporate.html">{T("monitor")}</a> })}</p>
                <p>{tj("cmp.def3", { link: <a href="./methods.html#companies">{T("methodsPage")}</a> })}{meta ? T("def3Data", { month: fmtMonthLong(meta.last_complete_month) }) : T("def3DataNo")}</p>
              </div>
            </More>
          </Section>
        </>
      )}
    </Page>
  );
}

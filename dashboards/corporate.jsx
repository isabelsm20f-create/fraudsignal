// Corporate Risk Monitor (centrepiece): three separate indicators for 14 companies; never combined.
import React from "react";
import { filters, useGiven } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, Note, DataTable, Figures, More, useQ, selectedValue, useLang, t, tj, label, LoadError, useDataState } from "./_lib/layout.jsx";
import { LineChart, BarChart, Heatmap, TipRows, LoadingNote } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmt1, fmtPct, fmtChange, fmtZ, fmtMonth, fmtMonthLong, fmtDateShort, fmtTickPct, toDate } from "./_lib/format.js";

const T = (k, v) => t(`corp.${k}`, v);
const REL = (r) => (r === "ok" ? "" : T(`rel.${r}`));
const pctFromLog = (v) => (v == null ? null : Math.exp(v) - 1);

/** Company labels from the data keep their official names; only "(private)" is translated. */
const issuerLabel = (s) => (s ? String(s).replace("(private)", `(${T("privateLc")})`) : s);
/** Later outcome of an enforcement action, translated; dates in it follow the page language. */
export function outcomeText(o) {
  if (!o) return o;
  const m = String(o).match(/^(.*?),?\s*(\d{4}-\d{2}-\d{2})$/);
  if (m) return t("labels.outcomeDated", { what: label("outcome", m[1].trim()), date: fmtDateShort(m[2]) });
  return label("outcome", o);
}

function FlagList({ r }) {
  const f = [r.flag_volume && T("flagVolume"), r.flag_share && T("flagShare"), r.flag_peer && T("flagPeers")].filter(Boolean);
  if (!f.length) return <span className="dim">–</span>;
  return <span className="flag">{f.join(", ")}</span>;
}
const zCell = (z, ok) => (z == null ? <span className="dim">–</span> : <span style={{ fontWeight: ok && z >= 2 ? 700 : 400 }}>{fmtZ(z)}</span>);

function CompanySelect({ list }) {
  const g = useGiven("ISSUER");
  const cur = selectedValue(g.value) || "JPM";
  const groups = [...new Set(list.map((r) => r.peer_group_label))];
  return (
    <div className="field big">
      <label htmlFor="f-issuer">{T("company")}</label>
      <select id="f-issuer" value={cur} onChange={(e) => g.set(filters.oneOf(e.target.value))}>
        {groups.map((gr) => (
          <optgroup key={gr} label={label("peerGroup", gr)}>
            {list.filter((r) => r.peer_group_label === gr).map((r) => (
              <option key={r.issuer_id} value={r.issuer_id}>{r.issuer_name}{r.ticker ? ` (${r.ticker})` : ""}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

function zColor(z, c) {
  if (c.reliability !== "ok" || z == null) return "#FFFFFF";
  if (z >= 2) return C.div.hi2;
  if (z >= 1) return C.div.hi1;
  if (z > -1) return C.div.mid;
  if (z > -2) return C.div.lo1;
  return C.div.lo2;
}

export default function Dashboard({ givens }) {
  useLang();
  const issuerGiven = useGiven("ISSUER");
  const selectIssuer = (id) => { issuerGiven.set(filters.oneOf(id)); const el = document.getElementById("company"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); };

  const dstate = useDataState();
  const PEND = dstate === "failed" ? "—" : "…";   // never a made-up figure: "—" once loading has failed
  const card = useQ("corporate_risk_monitor", givens);
  const series = useQ("cm_series", givens);
  const info = useQ("cm_issuer", givens).first;
  const mix = useQ("cm_mix", givens).first;
  const heat = useQ("cm_heatmap", givens);
  const events = useQ("cm_events", givens);
  const list = useQ("cm_issuer_list");

  const latest = card.first && card.first.received_month;
  const curId = selectedValue(issuerGiven.value) || "JPM";
  const s = series.rows;
  const name = info ? info.issuer_name : "";
  const proforma = s.some((r) => r.baseline_regime === "proforma");
  const flagged = s.filter((r) => r.flag_volume || r.flag_share || r.flag_peer).slice().reverse();
  const vlines = events.rows.map((e) => ({ x: new Date(Date.UTC(toDate(e.event_date).getUTCFullYear(), toDate(e.event_date).getUTCMonth(), 1)), label: T("cfpbAction") }));
  const labelOf = Object.fromEntries(list.rows.map((r) => [r.issuer_id, `${r.issuer_name}${r.ticker ? ` (${r.ticker})` : ""}`]));
  const shortOf = Object.fromEntries(list.rows.map((r) => [r.issuer_id, r.ticker || r.issuer_id]));
  const groupOf = Object.fromEntries(list.rows.map((r) => [r.issuer_id, label("peerGroup", r.peer_group_label)]));

  const byPeer = {};
  card.rows.forEach((r) => { (byPeer[r.peer_group_label] = byPeer[r.peer_group_label] || []).push(r); });
  const scoreRows = [];
  Object.entries(byPeer).forEach(([g, rs]) => { scoreRows.push({ group: label("peerGroup", g) }); rs.slice().sort((a, b) => (b.volume_z ?? -99) - (a.volume_z ?? -99)).forEach((r) => scoreRows.push(r)); });

  const heatCols = [...new Set(heat.rows.map((r) => String(r.received_month)))].sort();
  const heatRows = list.rows.map((r) => ({ key: r.issuer_id, label: labelOf[r.issuer_id], short: shortOf[r.issuer_id] }));
  const heatCells = heat.rows.map((r) => ({
    row: r.issuer_id, col: r.received_month, value: r.volume_z, flag: r.flag_volume, reliability: r.reliability,
    tip: <TipRows title={`${labelOf[r.issuer_id] || r.issuer_id}, ${fmtMonth(r.received_month)}`} rows={[
      { k: T("volumeZ"), v: r.reliability === "ok" ? fmtZ(r.volume_z) : T("notAssessedLc") },
      { k: T("complaintsFraud"), v: fmtInt(r.direct_n) },
    ]} note={[r.flag_volume && T("volumeFlag"), r.flag_share && T("shareFlag"), r.flag_peer && T("peerFlag")].filter(Boolean).join(" · ") || (r.reliability !== "ok" ? REL(r.reliability) : null)} />,
  }));

  const cur = s.length ? s[s.length - 1] : null;
  const ok = cur && cur.reliability === "ok";
  // "In short": one sentence from the same rows the figures and charts use (latest month, last 24 months)
  const last24 = s.slice(-24), assessed24 = last24.filter((r) => r.reliability === "ok");
  const flagged24 = assessed24.filter((r) => r.flag_volume || r.flag_share || r.flag_peer).length;
  const curFlags = cur ? [cur.flag_volume && T("flagVolume"), cur.flag_share && T("flagShare"), cur.flag_peer && T("flagPeers")].filter(Boolean) : [];
  const where = cur && cur.baseline_upper_direct_n != null
    ? (cur.direct_n > cur.baseline_upper_direct_n ? "above" : cur.direct_n < cur.baseline_lower_direct_n ? "below" : "within") : null;
  const summary = cur && name ? [
    T(where ? `sum.${where}` : "sum.noRange", { name, month: fmtMonthLong(cur.received_month), n: fmtInt(cur.direct_n) }),
    !ok ? T("sum.notAssessed") : curFlags.length ? T("sum.flagged", { list: curFlags.join(", ").toLowerCase() }) : T("sum.noFlag"),
    T("sum.history", { k: flagged24, m: assessed24.length }),
  ].join(" ") : null;
  const notAssessed = cur && !ok ? T("notAssessedWhy", { why: REL(cur.reliability).toLowerCase() }) : null;
  const flaggedTag = (on) => (on ? ` · ${T("flaggedLc")}` : "");
  const glance = [
    { tone: "blue", label: cur ? T("glanceCount", { month: fmtMonthLong(cur.received_month) }) : T("complaintsFraud"),
      value: cur ? fmtInt(cur.direct_n) : PEND,
      context: cur ? (cur.baseline_upper_direct_n != null ? T("glanceRange", { lo: fmtInt(cur.baseline_lower_direct_n), hi: fmtInt(cur.baseline_upper_direct_n), avg: fmt1(cur.baseline_mean_direct_n) }) : T("noBaseline")) : "" },
    { tone: cur && cur.flag_volume ? "rose" : "sage", flagged: cur && cur.flag_volume, label: T("ind1"),
      value: cur ? fmtZ(cur.volume_z) : PEND, unit: T("sd"),
      context: cur ? (notAssessed || (cur.flag_volume ? T("volFlagged") : T("volUsual"))) : "" },
    { tone: cur && cur.flag_share ? "rose" : "lavender", flagged: cur && cur.flag_share, label: T("ind2"),
      value: cur ? fmtPct(cur.fraud_share) : PEND,
      context: cur ? T("shareCtx", { prev: fmtPct(cur.baseline_pooled_share), z: fmtZ(cur.share_z) }) + flaggedTag(cur.flag_share) : "" },
    { tone: cur && cur.flag_peer ? "rose" : "sand", flagged: cur && cur.flag_peer, label: T("ind3"),
      value: cur ? fmtChange(pctFromLog(cur.peer_rel_growth_log), 0) : PEND,
      context: cur ? (cur.peer_rel_growth_log == null ? T("notAssessedMonth") : T("peerCtx", { n: cur.n_peers }) + flaggedTag(cur.flag_peer)) : "" },
  ];

  const mixRows = mix ? [
    ["unauthorized_transaction", mix.unauthorized_complaints], ["scam", mix.scam_complaints],
    ["new_account_fraud", mix.new_account_complaints], ["identity_theft", mix.identity_theft_complaints],
    ["impersonation", mix.impersonation_complaints],
  ].map(([k, value]) => ({ key: k, label: label("fraudType", k), value })).sort((a, b) => b.value - a.value) : [];

  return (
    <Page
      slug="corporate"
      meta="corp"
      kicker={T("kicker")}
      title={list.rows.length ? T("titleN", { n: list.rows.length }) : T("title")}
      standfirst={T("standfirst")}
      filterBar={<>
        <CompanySelect list={list.rows} />
        <p className="filter-note" style={{ flexBasis: "auto", margin: 0, alignSelf: "center", maxWidth: 520 }}>
          {latest ? T("latestMonth", { month: fmtMonthLong(latest) }) + " " : ""}{T("chooseHint")}
        </p>
      </>}
    >
      <Section id="company">
        <div className="co-title">
          <h2>{name || (list.rows.find((r) => r.issuer_id === curId) || {}).issuer_name || PEND}</h2>
          {info && <span className="peer">{info.ticker ? `${info.ticker} · ` : `${T("private")} · `}{label("peerGroup", info.peer_group_label)}</span>}
        </div>
        {info && <p className="small muted" style={{ margin: "0 0 18px" }}>{T("cfpbNames")} <span lang="en">{info.cfpb_names}</span>{info.sec_cik ? ` · SEC CIK ${info.sec_cik}` : ""}</p>}
        <Figures items={glance} />
        {summary && <p className="in-short"><b>{T("sum.lead")}</b> {summary}</p>}
        {proforma && (
          <Note title={T("recTitle")}>
            <p>{T("recText")}</p>
          </Note>
        )}

        <ChartFrame
          title={T("c1Title")}
          sub={T("c1Sub")}
          query={["cm_series"]}
          legend={[
            { color: C.blue, label: T("complaintsFraud") },
            { type: "box", color: C.pastel.blue, label: T("expected") },
            { type: "dot", color: C.rose, label: T("volumeFlag") },
            ...(vlines.length ? [{ color: C.axis, label: T("actionLegend") }] : []),
          ]}
          error={series.error}
          table={{
            columns: [
              { key: "m", label: T("month"), render: (r) => fmtMonth(r.received_month) },
              { key: "direct_n", label: T("complaints"), numeric: true, fmt: fmtInt },
              { key: "lo", label: T("expected"), numeric: true, render: (r) => r.baseline_upper_direct_n == null ? "–" : `${fmtInt(r.baseline_lower_direct_n)} – ${fmtInt(r.baseline_upper_direct_n)}` },
              { key: "volume_z", label: T("volZ"), numeric: true, fmt: fmtZ },
              { key: "f", label: T("flag"), render: (r) => r.flag_volume ? T("flagVolume") : "" },
            ],
            rows: s,
          }}
        >
          <LineChart
            height={360} loading={series.loading} vlines={vlines}
            ariaLabel={T("c1Aria", { name })}
            series={[{ key: "n", label: T("complaints"), color: C.blue, values: s.map((r) => ({ x: r.received_month, y: r.direct_n })) }]}
            band={{ label: T("expected"), color: C.pastel.blue, values: s.map((r) => ({ x: r.received_month, y0: r.baseline_lower_direct_n, y1: r.baseline_upper_direct_n })) }}
            markers={s.filter((r) => r.flag_volume).map((r) => ({ x: r.received_month, y: r.direct_n, color: C.rose }))}
            tipExtra={(t) => { const r = s.find((x) => +toDate(x.received_month) === t); return r ? `${T("volZ")} ${fmtZ(r.volume_z)}${r.reliability !== "ok" ? ` · ${REL(r.reliability)}` : ""}${flaggedTag(r.flag_volume)}` : null; }}
          />
        </ChartFrame>

        <div className="grid-2">
          <ChartFrame
            title={T("c2Title")}
            sub={T("c2Sub")}
            query={["cm_series"]}
            legend={[{ color: C.blue, label: T("thisMonth") }, { type: "dash", color: C.sand, label: T("prev12") }, { type: "dot", color: C.rose, label: T("shareFlag") }]}
            error={series.error}
            table={{
              columns: [
                { key: "m", label: T("month"), render: (r) => fmtMonth(r.received_month) },
                { key: "fraud_share", label: T("share"), numeric: true, fmt: fmtPct },
                { key: "baseline_pooled_share", label: T("prev12"), numeric: true, fmt: fmtPct },
                { key: "share_z", label: T("shareZ"), numeric: true, fmt: fmtZ },
                { key: "eligible_n", label: T("allComplaints"), numeric: true, fmt: fmtInt },
              ],
              rows: s,
            }}
          >
            <LineChart
              height={270} loading={series.loading} yFmt={fmtTickPct} valueFmt={fmtPct}
              ariaLabel={T("c2Aria", { name })}
              series={[
                { key: "s", label: T("shareAlleging"), color: C.blue, values: s.map((r) => ({ x: r.received_month, y: r.fraud_share })) },
                { key: "b", label: T("prev12"), color: C.sand, dash: true, values: s.map((r) => ({ x: r.received_month, y: r.baseline_pooled_share })) },
              ]}
              markers={s.filter((r) => r.flag_share).map((r) => ({ x: r.received_month, y: r.fraud_share, color: C.rose }))}
              tipExtra={(t) => { const r = s.find((x) => +toDate(x.received_month) === t); return r ? T("c2Tip", { z: fmtZ(r.share_z), n: fmtInt(r.eligible_n) }) : null; }}
            />
          </ChartFrame>
          <ChartFrame
            title={T("c3Title")}
            sub={T("c3Sub")}
            query={["cm_series"]}
            legend={[{ color: C.blue, label: name ? (info && info.ticker) || name : T("company") }, { color: C.sand, label: T("peerMedian") }, { type: "dot", color: C.rose, label: T("peerFlag") }]}
            error={series.error}
            table={{
              columns: [
                { key: "m", label: T("month"), render: (r) => fmtMonth(r.received_month) },
                { key: "g", label: T("company"), numeric: true, render: (r) => fmtChange(pctFromLog(r.growth_log), 0) },
                { key: "p", label: T("peerMedian"), numeric: true, render: (r) => fmtChange(pctFromLog(r.peer_median_growth_log), 0) },
                { key: "n_peers", label: T("peers"), numeric: true, fmt: fmtInt },
              ],
              rows: s,
            }}
          >
            <LineChart
              height={270} loading={series.loading} yFmt={fmtTickPct} valueFmt={(v) => fmtChange(v, 0)}
              ariaLabel={T("c3Aria", { name })}
              series={[
                { key: "c", label: T("company"), color: C.blue, values: s.map((r) => ({ x: r.received_month, y: pctFromLog(r.growth_log) })) },
                { key: "p", label: T("peerMedian"), color: C.sand, values: s.map((r) => ({ x: r.received_month, y: pctFromLog(r.peer_median_growth_log) })) },
              ]}
              markers={s.filter((r) => r.flag_peer).map((r) => ({ x: r.received_month, y: pctFromLog(r.growth_log), color: C.rose }))}
            />
          </ChartFrame>
        </div>

        <div className="grid-3-2">
          <div>
            <h3 style={{ marginBottom: 10 }}>{T("flaggedMonths")}</h3>
            {flagged.length ? (
              <DataTable
                maxHeight={360}
                columns={[
                  { key: "m", label: T("month"), render: (r) => fmtMonth(r.received_month) },
                  { key: "direct_n", label: T("complaints"), numeric: true, fmt: fmtInt },
                  { key: "volume_z", label: T("volZ"), numeric: true, fmt: fmtZ },
                  { key: "share_z", label: T("shareZ"), numeric: true, fmt: fmtZ },
                  { key: "p", label: T("vsPeers"), numeric: true, render: (r) => fmtChange(pctFromLog(r.peer_rel_growth_log), 0) },
                  { key: "f", label: T("flags"), render: (r) => <FlagList r={r} /> },
                ]}
                rows={flagged}
              />
            ) : series.loading || series.error ? <LoadingNote /> : <p className="muted small">{T("noFlagged")}</p>}
            {events.rows.length > 0 && (
              <>
                <h3 style={{ margin: "26px 0 10px" }}>{T("actionsTitle")}</h3>
                <DataTable
                  columns={[
                    { key: "d", label: T("date"), render: (r) => fmtDateShort(r.event_date) },
                    { key: "t", label: T("subject"), render: (r) => <a href={r.url}>{label("eventSubject", r.event_slug) === r.event_slug ? r.subject : label("eventSubject", r.event_slug)}</a> },
                    { key: "o", label: T("outcome"), render: (r) => outcomeText(r.later_outcome) },
                  ]}
                  rows={events.rows}
                />
              </>
            )}
          </div>
          <ChartFrame
            title={T("mixTitle")}
            sub={T("mixSub")}
            query={["cm_mix"]}
            source={mix ? T("mixSource", { n: fmtInt(mix.security_complaints) }) : undefined}
          >
            <BarChart rows={mixRows} loading={!mix} ariaLabel={T("mixAria", { name })} />
          </ChartFrame>
        </div>
      </Section>

      <Section id="scorecard" title={latest ? T("scoreTitleM", { n: list.rows.length || 14, month: fmtMonthLong(latest) }) : T("scoreTitle", { n: list.rows.length || 14 })}
        intro={T("scoreIntro")}>
        {card.error ? <LoadError what="table" detail={card.error} /> : (
          <DataTable
            maxHeight={9999}
            rowKey={(r) => r.group || r.issuer_id}
            selected={curId}
            rowClass={(r) => (r.group ? "group" : "")}
            minWidth={820}
            columns={[
              { key: "c", label: T("company"), render: (r) => r.group ? r.group : <button type="button" className="link" style={{ whiteSpace: "nowrap" }} onClick={() => selectIssuer(r.issuer_id)}>{issuerLabel(r.issuer_label)}</button> },
              { key: "direct_n", label: T("complaintsFraud"), numeric: true, render: (r) => r.group ? "" : fmtInt(r.direct_n) },
              { key: "b", label: T("baselineAvg"), numeric: true, render: (r) => r.group ? "" : fmt1(r.baseline_mean_direct_n) },
              { key: "volume_z", label: T("volZ"), numeric: true, render: (r) => r.group ? "" : zCell(r.volume_z, r.reliability === "ok") },
              { key: "fraud_share", label: T("fraudShare"), numeric: true, render: (r) => r.group ? "" : <>{fmtPct(r.fraud_share)} <span className="dim">{T("vs")} {fmtPct(r.baseline_pooled_share)}</span></> },
              { key: "share_z", label: T("shareZ"), numeric: true, render: (r) => r.group ? "" : zCell(r.share_z, r.reliability === "ok") },
              { key: "p", label: T("growthVsPeer"), numeric: true, render: (r) => r.group ? "" : fmtChange(pctFromLog(r.peer_rel_growth_log), 0) },
              { key: "f", label: T("flags"), render: (r) => r.group ? "" : (r.reliability !== "ok" ? <span className="dim">{REL(r.reliability)}</span> : <FlagList r={r} />) },
            ]}
            rows={card.loading && !card.rows.length ? [] : scoreRows}
          />
        )}
        <p className="small muted" style={{ marginTop: 10 }}>{T("ratioNote")}</p>
      </Section>

      <Section id="grid" title={T("gridTitle")}
        intro={T("gridIntro")}>
        <ChartFrame
          title={T("heatTitle")}
          sub={T("heatSub")}
          query={["cm_heatmap"]}
          legend={[
            { type: "box", color: C.div.lo2, label: T("k1") },
            { type: "box", color: C.div.lo1, label: T("k2") },
            { type: "box", color: C.div.mid, label: T("k3") },
            { type: "box", color: C.div.hi1, label: T("k4") },
            { type: "box", color: C.div.hi2, label: T("k5") },
            { type: "box", color: "#FFFFFF", label: T("k6") },
          ]}
          error={heat.error}
          table={{
            columns: [
              { key: "i", label: T("company"), render: (r) => labelOf[r.issuer_id] || r.issuer_id },
              { key: "m", label: T("month"), render: (r) => fmtMonth(r.received_month) },
              { key: "direct_n", label: T("complaints"), numeric: true, fmt: fmtInt },
              { key: "volume_z", label: T("volZ"), numeric: true, render: (r) => r.reliability === "ok" ? fmtZ(r.volume_z) : T("notAssessedLc") },
            ],
            rows: heat.rows,
          }}
        >
          <Heatmap rows={heatRows} cols={heatCols} cells={heatCells} colorFor={zColor} selectedRow={curId}
            groupOf={(k) => groupOf[k]} onRowSelect={selectIssuer} loading={heat.loading}
            ariaLabel={T("heatAria", { n: list.rows.length || 14 })} />
          <p className="small muted" style={{ marginTop: 6 }}>{T("whiteDot")}</p>
        </ChartFrame>
      </Section>

      <Section id="method" title={T("methodTitle")}>
        <More title={T("indTitle")} id="indicators">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "8px 40px" }} className="prose small wide">
            {[1, 2, 3].map((k) => (
              <div key={k}>
                <h3>{T(`m${k}h`)}</h3>
                <p className="muted" style={{ margin: "2px 0 8px" }}>{T(`m${k}q`)}</p>
                <p>{T(`m${k}t`)}</p>
              </div>
            ))}
          </div>
          <p className="small muted" style={{ maxWidth: 860, margin: 0 }}>{tj("corp.mNote", { link: <a href="./methods.html#indicators">{T("mNoteLink")}</a> })}</p>
        </More>
        <More title={T("limTitle")} id="limits">
          <div className="grid-2 prose">
            <div>
              <p>{T("lim1")}</p>
              <p>{T("lim2", { n: list.rows.length || T("several") })}</p>
            </div>
            <div>
              <p>{T("lim3")}</p>
              <p>{T("lim4")}</p>
            </div>
          </div>
        </More>
      </Section>
    </Page>
  );
}

// Alternative Data Research: complaints around CFPB enforcement actions (descriptive), case studies,
// and the stock-return test (hypothesis specified in advance). Event selection is URL view-state.
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, Note, DataTable, useQ, useLang, t, tj, label } from "./_lib/layout.jsx";
import { LineChart } from "./_lib/charts.jsx";
import { MarketModule, marketFinding, marketIntro } from "./_lib/market.jsx";
import { C } from "./_lib/styles.js";
import { fmtInt, fmtZ, fmtMonth, fmtMonthLong, fmtDate, fmtDateShort, toDate } from "./_lib/format.js";

const ZELLE = "early-warning-services-llc-bank-of-america-na-jpmorgan-chase-bank-na-wells-fargo-bank-na";
const T = (k, v) => t(`cs.${k}`, v);
const REL = (r) => label("relevance", r);
const PHASES = ["Before (months -6 to -1)", "Event month (0)", "After (months +1 to +6)"];   // values in the data
const PHASE_KEY = { "Before (months -6 to -1)": "phBefore", "Event month (0)": "phEvent", "After (months +1 to +6)": "phAfter" };
const subjectOf = (a) => { const s = label("eventSubject", a.event_slug); return s === a.event_slug ? a.subject : s; };
const companyLabel = (c) => (c ? String(c).replace("(private)", `(${t("corp.privateLc")})`) : c);
const outcomeOf = (o) => {
  if (!o) return o;
  const m = String(o).match(/^(.*?),?\s*(\d{4}-\d{2}-\d{2})$/);
  return m ? t("labels.outcomeDated", { what: label("outcome", m[1].trim()), date: fmtDateShort(m[2]) }) : label("outcome", o);
};

export default function Dashboard() {
  useLang();
  const [event, setEvent] = useUrlState("event", ZELLE);
  const acts = useQ("alternative_data_research");
  const win = useQ("rs_windows");
  const sum = useQ("rs_summary");
  const mkt = useQ("rs_market_sample").first;

  // one row per action, with the named companies
  const actions = [];
  acts.rows.forEach((r) => {
    let a = actions.find((x) => x.event_slug === r.event_slug);
    if (!a) { a = { ...r, companies: [] }; actions.push(a); }
    a.companies.push(companyLabel(r.issuer_label));
  });
  const cur = actions.find((a) => a.event_slug === event) || actions.find((a) => a.event_slug === ZELLE);
  const curRows = win.rows.filter((r) => cur && r.event_slug === cur.event_slug);
  const issuers = [...new Set(curRows.map((r) => r.issuer_id))];
  const at = (slug, id, m) => win.rows.find((r) => r.event_slug === slug && r.issuer_id === id && r.months_from_event === m) || {};

  // summary matrix
  const cell = (rel, ph) => sum.rows.filter((r) => (rel == null || r.fraud_relevance === rel) && r.window_phase === ph)
    .reduce((a, r) => ({ f: a.f + r.volume_flag_months, n: a.n + r.months_with_z, p: a.p + r.pairs }), { f: 0, n: 0, p: 0 });
  const relOrder = ["central", "partial", "none"];
  const matrix = [...relOrder.map((rel) => ({ rel, label: REL(rel) })), { rel: null, label: T("allActions") }].map((row) => ({
    ...row, pairs: cell(row.rel, PHASES[0]).p, cells: PHASES.map((ph) => cell(row.rel, ph)),
  }));
  const all = matrix[matrix.length - 1];

  const z = (r) => (r && r.volume_z != null ? fmtZ(r.volume_z) : "–");
  const zelle = ["EWS", "BAC", "JPM", "WFC"].map((id) => ({ id, m0: at(ZELLE, id, 0), m1: at(ZELLE, id, 1), m2: at(ZELLE, id, 2) }));
  const blk = { m0: at("block-inc", "XYZ", 0), mm1: at("block-inc", "XYZ", -1) };
  const wfc = { m1: at("wells-fargo-bank-na-2022", "WFC", 1), m0: at("wells-fargo-bank-na-2022", "WFC", 0), mm1: at("wells-fargo-bank-na-2022", "WFC", -1) };
  const bac = { mm1: at("bank-of-america-na-2", "BAC", -1), m0: at("bank-of-america-na-2", "BAC", 0), m1: at("bank-of-america-na-2", "BAC", 1) };
  const ready = win.rows.length > 0;
  const maxOf = (arr, f) => arr.reduce((a, b) => (f(b) > f(a) ? b : a));
  const zMin = ready ? maxOf(zelle, (q) => -(q.m0.volume_z ?? 0)).m0 : null, zMax = ready ? maxOf(zelle, (q) => q.m0.volume_z ?? 0).m0 : null;
  // Every qualitative statement below is checked against the current data; if a revision of the CFPB data
  // changes a flag, the wording falls back to a neutral description instead of a claim the data no longer support.
  const n4 = (k) => (k === 4 ? T("n4all") : k === 0 ? T("n4none") : T("n4some", { k }));
  const wasWere = (k) => T(k === 1 ? "was" : "were");
  const zDec = zelle.filter((q) => q.m0.flag_volume).length, zJan = zelle.filter((q) => q.m1.flag_volume).length;
  const zFebBack = zelle.every((q) => q.m2.volume_z != null && Math.abs(q.m2.volume_z) < 2);
  const shareFell = (r) => r && r.share_z != null && r.share_z < 0;
  const bothFell = shareFell(blk.m0) && shareFell(wfc.m1);
  const rate = (c) => (c.n ? c.f / c.n : 0);
  const [rb, ra] = ready ? [rate(all.cells[0]), rate(all.cells[2])] : [0, 0];
  const timingMixed = Math.max(rb, ra) <= 1.5 * Math.min(rb, ra) || all.cells[0].f + all.cells[2].f < 10;
  const pctR = (x) => `${Math.round(x * 100)}%`;
  const years = actions.map((a) => toDate(a.event_date).getUTCFullYear());
  const nActs = actions.length, y0 = years.length ? Math.min(...years) : null, y1 = years.length ? Math.max(...years) : null;
  const outcome = (r) => outcomeOf(r.later_outcome);
  const dots = "…";
  const findings = [
    { tone: "lavender", h: !ready ? dots : timingMixed ? T("f1Mixed") : rb > ra ? T("f1Before") : T("f1After"),
      b: ready ? T("f1Body", { pairs: all.pairs, b: all.cells[0].f, e: all.cells[1].f, a: all.cells[2].f }) + " " +
        (timingMixed ? T("f1NoLead") : T("f1Rates", { rb: pctR(rb), ra: pctR(ra) })) : dots },
    { tone: "blue", h: !ready ? dots : zJan === 4 && zDec === 0 ? T("f2All") : T("f2Some", { n: n4(zJan) }),
      b: ready ? T("f2Body", { dec: n4(zDec).replace(/^./, (c) => c.toUpperCase()), decV: T(zDec <= 1 ? "was" : "were"), jan: n4(zJan), janV: wasWere(zJan), list: zelle.map((q) => `${q.id} ${z(q.m1)}`).join(", ") }) : dots },
    { tone: "sand", h: !ready ? dots : bothFell ? T("f3Wave") : T("f3Plain"),
      b: ready ? T("f3Body") + " " +
        (bothFell ? T("f3Fell", { a: fmtZ(blk.m0.share_z), b: fmtZ(wfc.m1.share_z) }) : T("f3Share", { a: fmtZ(blk.m0.share_z), b: fmtZ(wfc.m1.share_z) })) : dots },
    marketFinding(),
  ];

  return (
    <Page
      slug="case-studies"
      meta="cs"
      kicker={T("kicker")}
      title={T("title")}
      pageNav={[
        { href: "#findings", label: T("findings") },
        { href: "#windows", label: T("windows") },
        { href: "#summary", label: T("summary") },
        { href: "#cases", label: T("cases") },
        { href: "#market", label: T("market"), strong: true },
        { href: "#actions", label: T("actions") },
      ]}
      standfirst={`${nActs ? T("standfirstN", { n: nActs }) : T("standfirst")} ${marketIntro()}`}
    >
      <Section id="findings" title={T("findings")}>
        <ul className="findings" style={{ "--n": 2 }}>
          {findings.map((f, i) => (
            <li key={i} className={`tone-${f.tone}`}>
              <p className="n">{String(i + 1).padStart(2, "0")}</p>
              <p className="h">{f.h}</p>
              <p className="b">{f.b}</p>
              {f.link && <p className="go"><a href={f.link.href}>{f.link.text} →</a></p>}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="windows" title={T("windows")}
        intro={T("windowsIntro")}>
        <div className="field" style={{ marginBottom: 18 }}>
          <label htmlFor="ev">{T("action")}</label>
          <select id="ev" value={cur ? cur.event_slug : ""} onChange={(e) => setEvent(e.target.value)} style={{ maxWidth: 640 }}>
            {actions.map((a) => <option key={a.event_slug} value={a.event_slug}>{fmtDateShort(a.event_date)} — {a.companies.map((c) => c.replace(/ \(.*\)$/, "")).join(", ")}: {subjectOf(a)}</option>)}
          </select>
        </div>
        <div className="grid-2-1">
          {cur ? (
            <ChartFrame
              title={T("winTitle", { date: fmtDate(cur.event_date) })}
              sub={T("winSub")}
              query={["rs_windows"]}
              legend={issuers.map((id, i) => ({ color: C.series[i], label: companyLabel((curRows.find((r) => r.issuer_id === id) || {}).issuer_label) }))}
              source={T("winSource")}
              error={win.error}
              table={{
                columns: [
                  { key: "c", label: t("corp.company"), render: (r) => companyLabel(r.issuer_label) },
                  { key: "months_from_event", label: t("corp.month"), numeric: true, render: (r) => (r.months_from_event > 0 ? "+" : "") + r.months_from_event },
                  { key: "m", label: T("calMonth"), render: (r) => fmtMonth(r.received_month) },
                  { key: "direct_n", label: t("corp.complaintsFraud"), numeric: true, fmt: fmtInt },
                  { key: "eligible_n", label: t("corp.allComplaints"), numeric: true, fmt: fmtInt },
                  { key: "volume_z", label: t("corp.volZ"), numeric: true, fmt: fmtZ },
                ],
                rows: curRows,
              }}
            >
              <LineChart
                height={340} xType="linear" xFmt={(v) => (v === 0 ? T("month0") : `${v > 0 ? "+" : "−"}${Math.abs(v)}`)}
                yFmt={(v) => String(v)} valueFmt={fmtZ} loading={win.loading}
                ariaLabel={T("winAria")}
                refLines={[{ y: 2, label: T("threshold") }]}
                vlines={[{ x: 0, label: T("filed") }]}
                series={issuers.map((id, i) => ({
                  key: id, label: companyLabel((curRows.find((r) => r.issuer_id === id) || {}).issuer_label), color: C.series[i],
                  values: curRows.filter((r) => r.issuer_id === id).map((r) => ({ x: r.months_from_event, y: r.reliability === "ok" ? r.volume_z : null })),
                }))}
                tipExtra={(x) => { const r = curRows.find((q) => q.months_from_event === x); return r ? fmtMonthLong(r.received_month) : null; }}
              />
              {curRows.some((r) => r.event_month_is_mixed) && (
                <p className="small muted" style={{ marginTop: 6 }}>{T("mixedMonth", { date: fmtDate(cur.event_date) })}</p>
              )}
            </ChartFrame>
          ) : <div className="placeholder" style={{ height: 420 }}>{t("common.loadingData")}</div>}
          <aside className="note info" style={{ margin: 0 }} aria-label={T("selAction")}>
            {cur ? (
              <>
                <p className="small" style={{ margin: "0 0 4px", color: C.inkSoft }}>{T("filedOn", { date: fmtDate(cur.event_date) })} · {label("actionType", cur.action_type)}</p>
                <p><strong><a href={cur.url}>{subjectOf(cur)}</a></strong></p>
                <p className="small" style={{ margin: "0 0 10px" }}>{T("named")} {cur.companies.join("; ")}</p>
                <p className="small" style={{ margin: "0 0 10px" }}>{T("fraudIn")} <strong>{REL(cur.fraud_relevance)}</strong></p>
                <p className="small">{T("laterOutcome")} {outcome(cur)}.</p>
              </>
            ) : <p>{t("common.loading")}</p>}
          </aside>
        </div>
      </Section>

      <Section id="summary" title={T("summary")} intro={T("summaryIntro")}>
        <DataTable
          maxHeight={9999}
          columns={[
            { key: "label", label: T("fraudInCol") },
            { key: "pairs", label: T("pairs"), numeric: true, fmt: fmtInt },
            ...PHASES.map((ph, j) => ({ key: ph, label: T(PHASE_KEY[ph]), numeric: true, render: (r) => <>{r.cells[j].f} <span className="dim">{T("of", { n: r.cells[j].n })}</span></> })),
          ]}
          rows={matrix}
          rowClass={(r) => (r.rel == null ? "total" : "")}
          minWidth={620}
        />
        {ready && (
          <Note kind="finding" title={T("showsTitle")}>
            <p>{T("shows", { n: all.pairs })}</p>
          </Note>
        )}
      </Section>

      {ready && (
        <Section id="cases" title={T("cases")}>
          <div className="grid-2 prose">
            <div>
              <h3>{T("zTitle")}</h3>
              <p>{T("z1", { dec: n4(zDec), lo: z(zMin), hi: z(zMax), jan: n4(zJan), janV: wasWere(zJan), list: zelle.map((q) => `${q.id} ${z(q.m1)}`).join(", ") })}{" "}
                {zFebBack ? T("zFebBack") : T("zFeb", { list: zelle.map((q) => `${q.id} ${z(q.m2)}`).join(", ") })} {T("zDismiss")}</p>
              <h3>{T("bTitle")}</h3>
              <p>{T("b1", { n: fmtInt(blk.m0.direct_n), z: z(blk.m0), dec: fmtInt(blk.mm1.direct_n) })}{" "}
                {shareFell(blk.m0) ? T("bFell", { n: fmtInt(blk.m0.eligible_n), z: fmtZ(blk.m0.share_z) }) : T("bAll", { n: fmtInt(blk.m0.eligible_n), z: fmtZ(blk.m0.share_z) })} {T("bDaily")}</p>
            </div>
            <div>
              <h3>{T("wTitle")}</h3>
              <p>{T("w1", { n: fmtInt(wfc.m1.direct_n), z: z(wfc.m1) })}{" "}
                {shareFell(wfc.m1)
                  ? <>{T("wFell", { n: fmtInt(wfc.m1.eligible_n), dec: fmtInt(wfc.m0.eligible_n), z: fmtZ(wfc.m1.share_z) })} {T(shareFell(blk.m0) ? "wWaveBlock" : "wWave")}</>
                  : T("wAll", { dec: fmtInt(wfc.m0.eligible_n), n: fmtInt(wfc.m1.eligible_n), z: fmtZ(wfc.m1.share_z) })}</p>
              <h3>{T("baTitle")}</h3>
              <p>{T("ba1")}{" "}
                {T(bac.mm1.flag_volume ? "baFirst" : "baPlain", { z: z(bac.mm1), sz: fmtZ(bac.mm1.share_z) })}
                {[bac.m0, bac.m1].every((r) => r.volume_z != null && r.volume_z >= 1.5) ? T("baStayed", { jul: z(bac.m0), aug: z(bac.m1) }) : T("baAfter", { jul: z(bac.m0), aug: z(bac.m1) })}</p>
            </div>
          </div>
        </Section>
      )}

      <Section id="market" title={T("mTitle")}
        intro={T("mIntro")}>
        <MarketModule sample={mkt} />
      </Section>

      <Section id="actions" title={T("actions")}
        intro={nActs ? T("actIntroN", { y0, y1, n: nActs }) : T("actIntro")}>
        <DataTable
          maxHeight={9999}
          columns={[
            { key: "d", label: T("colFiled"), render: (r) => <span className="num" style={{ whiteSpace: "nowrap" }}>{fmtDateShort(r.event_date)}</span> },
            { key: "c", label: T("colNamed"), render: (r) => r.companies.join("; ") },
            { key: "s", label: T("colSubject"), render: (r) => <a href={r.url}>{subjectOf(r)}</a> },
            { key: "r", label: T("colFraud"), render: (r) => REL(r.fraud_relevance) },
            { key: "o", label: T("colType"), render: (r) => <>{label("actionType", r.action_type)}. <span className="dim">{outcome(r)}.</span></> },
          ]}
          rows={actions}
          minWidth={760}
        />
        <p className="small muted" style={{ marginTop: 10 }}>{T("actNote")}</p>
      </Section>
    </Page>
  );
}

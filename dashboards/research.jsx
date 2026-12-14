// Research Lab: the detailed analysis for analysts, researchers and journalists, in one place.
// The pages keep their original addresses so links shared before the redesign still work.
import React from "react";
import { Page, useQ, useLang, t } from "./_lib/layout.jsx";
import { RadarHead } from "./_lib/radar.jsx";
import { fmtMonthLong, fmtDate } from "./_lib/format.js";

const T = (k, v) => t(`lab.${k}`, v);

export default function Dashboard() {
  const lang = useLang();
  const r = useQ("research").first;
  const acts = useQ("rl_actions").first;
  const rules = useQ("rl_rules").first;
  const meta = useQ("site_meta").first;
  const dots = "…";
  const tiles = [
    { tone: "rose", href: "./corporate.html", t: T("t1"), d: T("d1"),
      k: r ? T("k1", { n: r.flagged, of: r.institutions }) : dots, kl: meta ? T("kl1", { month: fmtMonthLong(meta.last_complete_month) }) : "" },
    { tone: "blue", href: "./fraud_intelligence.html", t: T("t2"), d: T("d2"),
      k: meta ? `2018–${String(meta.last_complete_month).slice(0, 4)}` : dots, kl: meta ? T("kl2", { month: fmtMonthLong(meta.last_complete_month) }) : "" },
    { tone: "sand", href: "./case-studies.html", t: T("t3"), d: T("d3"),
      k: acts ? acts.actions : dots, kl: T("kl3") },
    { tone: "lavender", href: "./methods.html", t: T("t4"), d: T("d4"),
      k: rules ? rules.rules : dots, kl: T("kl4") },
  ];
  return (
    <Page slug="research" meta="lab"
      head={<RadarHead kicker={T("kicker")} title={T("title")} standfirst={T("standfirst")} image="fs-research-lens" lang={lang} />}>
      <div style={{ height: 10 }} />
      <div className="tiles">
        {tiles.map((x) => (
          <a key={x.href} className={`tile tone-${x.tone}`} href={x.href}>
            <span className="t">{x.t}</span>
            <span className="d">{x.d}</span>
            <span />
            <span className="k"><b>{x.k}</b> {x.kl}<span className="go">{t("common.open")} →</span></span>
          </a>
        ))}
      </div>
      <a className="methods-link" href="./update_history.json">
        <span className="t">{T("dataTitle")}</span>
        <span className="d">{T("dataText")}{meta ? ` ${T("dataLast", { date: fmtDate(meta.last_updated) })}` : ""} {T("dataJson")}</span>
      </a>
    </Page>
  );
}

// Research Lab: the detailed analysis for analysts, researchers and journalists, in one place.
// The pages keep their original addresses so links shared before the redesign still work.
import React from "react";
import { Page, useQ } from "./_lib/layout.jsx";
import { fmtMonthLong, fmtDate } from "./_lib/format.js";

export default function Dashboard() {
  const r = useQ("research").first;
  const acts = useQ("rl_actions").first;
  const rules = useQ("rl_rules").first;
  const meta = useQ("site_meta").first;
  const dots = "…";
  const tiles = [
    { tone: "rose", href: "./corporate_risk_monitor.html", t: "Corporate Risk Monitor",
      d: "Three separate indicators of unusual fraud-complaint activity for every monitored institution, with expected ranges, flags and a 24-month grid.",
      k: r ? `${r.flagged} of ${r.institutions}` : dots, kl: meta ? `institutions flagged in ${fmtMonthLong(meta.last_complete_month)}` : "" },
    { tone: "blue", href: "./fraud_intelligence.html", t: "National trends explorer",
      d: "Complaints alleging fraud since 2018 by type of fraud, payment channel and product, with filters for years, products and credit bureaus.",
      k: meta ? `2018–${String(meta.last_complete_month).slice(0, 4)}` : dots, kl: meta ? `monthly, to ${fmtMonthLong(meta.last_complete_month)}` : "" },
    { tone: "sand", href: "./alternative_data_research.html", t: "Enforcement actions and market research",
      d: "Complaint activity before and after CFPB enforcement actions, case studies, and the status of the stock-return test (results pending licence review).",
      k: acts ? acts.actions : dots, kl: "CFPB enforcement actions, dates checked" },
    { tone: "lavender", href: "./methodology.html", t: "Methods and sources",
      d: "How complaints are classified, how the indicators and rates are calculated, which companies are covered, and the limits of the data.",
      k: rules ? rules.rules : dots, kl: "reviewed classification rules" },
  ];
  return (
    <Page
      slug="research"
      kicker="Research Lab"
      title="The detailed analysis behind FraudSignal"
      standfirst="For analysts, researchers and journalists: the indicators, the full national data, the research on enforcement actions, and how everything is built and checked."
    >
      <div style={{ height: 26 }} />
      <div className="tiles">
        {tiles.map((x) => (
          <a key={x.href} className={`tile tone-${x.tone}`} href={x.href}>
            <span className="t">{x.t}</span>
            <span className="d">{x.d}</span>
            <span />
            <span className="k"><b>{x.k}</b>{x.kl}<span className="go">Open →</span></span>
          </a>
        ))}
      </div>
      <a className="methods-link" href="./update_history.json">
        <span className="t">Data and updates</span>
        <span className="d">The site is rebuilt every week from the CFPB's bulk file after automated validation checks.{meta ? ` Last successful update: ${fmtDate(meta.last_updated)}.` : ""} Machine-readable update history (JSON).</span>
      </a>
    </Page>
  );
}

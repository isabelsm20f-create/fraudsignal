// Methodology & sources: definitions, classification, indicators, coverage, limitations, reproducibility.
import React, { useState } from "react";
import { Page, Section, DataTable, Note, useQ, useLang, t, tj, rich, label } from "./_lib/layout.jsx";
import { fmtInt, fmtDate, fmtMonthLong } from "./_lib/format.js";

const T = (k, v) => t(`mt.${k}`, v);
/** CFPB issue and sub-issue labels are the CFPB's own English categories: shown as published, marked as English. */
const En = ({ children }) => <span lang="en">{children}</span>;

export default function Dashboard() {
  useLang();
  const classes = useQ("methodology");
  const rules = useQ("mt_rules");
  const rel = useQ("mt_reliability");
  const cos = useQ("mt_issuers");
  const meta = useQ("site_meta").first;
  const act = useQ("mt_actions").first;
  const ic3 = useQ("mt_radar_ic3").first, ftc = useQ("mt_radar_ftc").first, alerts = useQ("mt_radar_alerts").first;
  const yr = (v) => String(v).slice(0, 4);
  const nCos = cos.rows.length, nListed = cos.rows.filter((r) => r.ticker && r.ticker !== "Private").length;
  const [showRules, setShowRules] = useState(false);
  const total = classes.rows.reduce((a, r) => a + r.complaint_count, 0);

  return (
    <Page
      slug="methods"
      meta="mt"
      kicker={T("kicker")}
      title={T("title")}
      standfirst={T("standfirst")}
    >
      <Section id="allegations" title={T("allegTitle")}>
        <div className="prose">
          <p>{T("alleg1")}</p>
          <p>{T("alleg2")}</p>
        </div>
      </Section>

      <Section collapsible id="sources" title={T("srcTitle")}>
        <DataTable
          maxHeight={9999}
          columns={[{ key: "s", label: T("colSource") }, { key: "u", label: T("colUsed") }, { key: "c", label: T("colCoverage") }, { key: "l", label: T("colTerms") }]}
          rows={[
            { s: <a href="https://www.consumerfinance.gov/data-research/consumer-complaints/">{T("s1")}</a>, u: T("s1u"), c: meta ? T("s1c", { n: fmtInt(meta.total_complaints), date: fmtDate(meta.snapshot_date), month: fmtMonthLong(meta.last_complete_month) }) : "", l: T("s1l") },
            { s: <a href="https://www.ic3.gov/AnnualReport/Reports">{T("s7")}</a>, u: T("s7u"), c: ic3 ? T("s7c", { a: ic3.first_year, b: ic3.last_year, n: ic3.places }) : "…", l: T("pd") },
            { s: <a href="https://www.ftc.gov/news-events/data-visualizations/consumer-sentinel-network-data-book">{T("s8")}</a>, u: T("s8u"), c: ftc ? T("s8c", { a: ftc.first_year, b: ftc.last_year, e: ftc.edition }) : "…", l: T("pd") },
            { s: <a href="https://www.ic3.gov/PSA">{T("s9")}</a>, u: T("s9u"), c: alerts ? T("s9c", { n: fmtInt(alerts.warnings), a: yr(alerts.first_date), date: fmtDate(alerts.last_date) }) : "…", l: T("s9l") },
            { s: <a href="https://www.census.gov/programs-surveys/popest.html">{T("s2")}</a>, u: T("s2u"), c: T("s2c"), l: T("pd") },
            { s: <a href="https://www.consumerfinance.gov/enforcement/actions/">{T("s3")}</a>, u: T("s3u"), c: act ? T("s3c", { n: act.actions, a: yr(act.first_date), b: yr(act.last_date) }) : "…", l: T("pd") },
            { s: <a href="https://www.sec.gov/edgar/search/">SEC EDGAR</a>, u: T("s4u"), c: nListed ? T("s4c", { n: nListed }) : T("s4cNo"), l: T("s4l") },
            { s: T("s5"), u: T("s5u"), c: T("s5c"), l: T("s5l") },
            { s: <a href="https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html">{T("s6")}</a>, u: T("s6u"), c: T("s6c"), l: T("s6l") },
          ]}
        />
        <p className="small muted" style={{ marginTop: 10 }}>{T("srcNote")}</p>
      </Section>

      <Section collapsible id="classification" title={T("clsTitle")}
        intro={T("clsIntro")}>
        <div className="grid-2 prose">
          <div>
            <p><strong>{label("fraudClass", "direct_fraud")}.</strong> {T("clsDirect")}</p>
            <p><strong>{label("fraudClass", "security_related")}.</strong> {T("clsSecurity")}</p>
          </div>
          <div>
            <p><strong>{label("fraudClass", "credit_report_identity")}.</strong> {T("clsCredit")}</p>
            <p><strong>{label("fraudClass", "none")}.</strong> {T("clsNone")}</p>
          </div>
        </div>
        <DataTable
          maxHeight={9999}
          caption={T("clsCaption")}
          columns={[
            { key: "fraud_class", label: T("colClass"), render: (r) => label("fraudClass", r.fraud_class) },
            { key: "fraud_type", label: T("colType"), render: (r) => (r.fraud_type ? label("fraudType", r.fraud_type) : "–") },
            { key: "label_combinations", label: T("colCombos"), numeric: true, fmt: fmtInt },
            { key: "complaint_count", label: T("colComplaints"), numeric: true, fmt: fmtInt },
            { key: "s", label: T("colShare"), numeric: true, render: (r) => `${((r.complaint_count / (total || 1)) * 100).toFixed(1)}%` },
          ]}
          rows={classes.rows}
        />
        <p style={{ marginTop: 14 }}>
          <button type="button" className="reset" aria-expanded={showRules} onClick={() => setShowRules((v) => !v)}>
            {T(showRules ? "hideRules" : "showRules", { n: rules.rows.length || "" })}
          </button>
        </p>
        {showRules && (
          <DataTable
            maxHeight={520}
            columns={[
              { key: "rule_id", label: T("colRule") },
              { key: "issue", label: T("colIssue"), render: (r) => (r.issue === "*" ? T("any") : <En>{r.issue}</En>) },
              { key: "sub_issue", label: T("colSubIssue"), render: (r) => (r.sub_issue === "*" ? T("any") : <En>{r.sub_issue}</En>) },
              { key: "fraud_type", label: T("colAssigned"), render: (r) => label("fraudType", r.fraud_type) },
              { key: "confidence", label: T("colConfidence"), render: (r) => label("confidence", r.confidence) },
              { key: "rationale", label: T("colReason"), render: (r) => label("rule", r.rule_id) === r.rule_id ? r.rationale : label("rule", r.rule_id) },
            ]}
            rows={rules.rows}
          />
        )}
        {showRules && <p className="small muted" style={{ marginTop: 10 }}>{T("cfpbLabelsEn")}</p>}
        <p className="small muted" style={{ marginTop: 10 }}>{T("clsNote")}</p>
      </Section>

      <Section collapsible id="indicators" title={T("indTitle")}>
        <div className="grid-2 prose">
          <div>
            <p><strong>{T("iVolH")}</strong> {rich(T("iVol"), { ft: <>F<sub>t</sub></> })}</p>
            <p><strong>{T("iShareH")}</strong> {T("iShare")}</p>
            <p><strong>{T("iPeerH")}</strong> {rich(T("iPeer"), { ft: <>F<sub>t</sub></> })}</p>
          </div>
          <div>
            <p><strong>{T("iFlagsH")}</strong> {T("iFlags")}</p>
            <p><strong>{T("iNotH")}</strong> {T("iNot")}</p>
            <p><strong>{T("iMergH")}</strong> {T("iMerg")}</p>
            <p><strong>{T("iTimeH")}</strong> {T("iTime")}</p>
          </div>
        </div>
        <DataTable
          maxHeight={9999}
          caption={T("relCaption")}
          columns={[
            { key: "reliability", label: T("colStatus"), render: (r) => label("reliability", r.reliability) },
            { key: "issuer_months", label: T("colCoMonths"), numeric: true, fmt: fmtInt },
            { key: "volume_flag_months", label: T("colVolFlags"), numeric: true, fmt: fmtInt },
            { key: "share_flag_months", label: T("colShareFlags"), numeric: true, fmt: fmtInt },
            { key: "peer_flag_months", label: T("colPeerFlags"), numeric: true, fmt: fmtInt },
          ]}
          rows={rel.rows}
        />
      </Section>

      <Section collapsible id="companies" title={T("coTitle")}
        intro={T("coIntro")}>
        <DataTable
          maxHeight={9999}
          columns={[
            { key: "issuer_name", label: T("colCompany") },
            { key: "ticker", label: T("colTicker"), render: (r) => r.ticker && r.ticker !== "Private" ? r.ticker : T("private") },
            { key: "sec_cik", label: "SEC CIK", render: (r) => <span className="num">{r.sec_cik || "–"}</span> },
            { key: "peer_group_label", label: T("colPeer"), render: (r) => label("peerGroup", r.peer_group_label) },
            { key: "cfpb_names", label: T("colCfpbNames"), render: (r) => <En>{r.cfpb_names}</En> },
          ]}
          rows={cos.rows}
          minWidth={760}
        />
      </Section>

      <Section collapsible id="limits" title={T("limTitle")}>
        <div className="prose">
          <ul>
            <li>{T("l1")}</li>
            <li>{tj("mt.l2", { link: <a href="./update_history.json">update_history.json</a> })}</li>
            <li>{T("l3")}</li>
            <li>{T("l4")}</li>
            <li>{T("l5", { n: nCos || T("fewCos") })}</li>
            <li>{T("l6", { a: act ? act.actions : "…", p: act ? act.pairs : "…" })}</li>
            <li>{T("l7")}</li>
            <li>{T("l8")}</li>
            <li>{T("l9")}</li>
            <li>{T("l10")}</li>
          </ul>
        </div>
      </Section>

      <Section collapsible id="privacy" title={T("privTitle")}>
        <div className="prose">
          {typeof window !== "undefined" && window.__FS_ANALYTICS__ ? (
            <>
              <p>{T("privOn1")}</p>
              <p>{T("privOn2")}</p>
              <p>{T("privOn3")}</p>
            </>
          ) : <p>{T("privOff")}</p>}
          <p>{T("privAlways")}</p>
        </div>
      </Section>

      <Section collapsible id="reproduce" title={T("buildTitle")}>
        <div className="grid-2 prose">
          <div>
            <p>{T("build1")}</p>
            <p>{T("build3")}</p>
          </div>
          <div>
            <p>{T("build2")}</p>
          </div>
        </div>
      </Section>
    </Page>
  );
}

// Fraud Radar · States: "What is happening in your state?"
// Three agencies, each on its own terms: the FBI (IC3, annual), the FTC (Consumer Sentinel, annual) and the CFPB
// (weekly). The map shows one measure from one source at a time; the three are never added or blended.
// Everything is a build-time Malloy result; the state, map measure and year are view-state kept in the URL.
// The CFPB part keeps everything the former "Fraud by state" page did (rate, comparison with the U.S., what is
// reported, products, monthly trend, help links, all-states table, method notes).
import React from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, Section, ChartFrame, More, Note, DataTable, useQ, useLang, t, makeFmt } from "./_lib/layout.jsx";
import { Choropleth, ClassLegend, LineChart, TipRows } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { RadarHead, RankList, Seg, Select } from "./_lib/radar.jsx";
import { SourceTag } from "./_lib/shell.jsx";

const SMALL = 50;    // CFPB: fewer complaints than this in a period: the rate is shown with a warning
const FEW = 30;      // CFPB: fewer than this in a category: no percentage
const HELP_URL = {
  en: { idt: "https://www.identitytheft.gov/", ftc: "https://reportfraud.ftc.gov/", cfpb: "https://www.consumerfinance.gov/complaint/" },
  es: { idt: "https://www.robodeidentidad.gov/", ftc: "https://reportefraude.ftc.gov/", cfpb: "https://www.consumerfinance.gov/complaint/" },
};
const HELP_SITE = { identity_theft: "idt", new_account_fraud: "idt", scam: "ftc", impersonation: "ftc", unauthorized_transaction: "cfpb" };
const SITE_NAME = { en: { idt: "IdentityTheft.gov", ftc: "ReportFraud.ftc.gov", cfpb: "the CFPB" }, es: { idt: "RobodeIdentidad.gov", ftc: "ReporteFraude.ftc.gov", cfpb: "la CFPB (en inglés)" } };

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
/** "{text with {link}}" -> React nodes */
const withLink = (s, link) => { const [a, b] = s.split("{link}"); return <>{a}{link}{b}</>; };

export default function Dashboard() {
  const lang = useLang();
  const f = makeFmt(lang);
  const cmpText = (ratio) => {
    if (ratio == null || !isFinite(ratio)) return "";
    if (ratio >= 0.9 && ratio <= 1.1) return t("states.cmpSame");
    if (ratio > 1) return t("states.cmpAbove", { x: f.one(ratio) });
    return t("states.cmpBelow", { x: f.int(Math.round((1 - ratio) * 100)) });
  };

  // FBI and FTC (annual)
  const ic3 = useQ("st_ic3").rows;
  const ic3US = useQ("st_ic3_us").rows;
  const ic3Types = useQ("st_ic3_types").rows;
  const ic3Age = useQ("st_ic3_age").rows;
  const ftc = useQ("st_ftc").rows;
  const ftcTop = useQ("st_ftc_top").rows;
  // CFPB (weekly)
  const meta = useQ("site_meta").first;
  const s12 = useQ("geo_12m").rows;
  const years = useQ("geo_years").rows;
  const monthly = useQ("geo_monthly").rows;
  const types = useQ("geo_types").rows;
  const prods = useQ("geo_products").rows;
  const unl = useQ("geo_unlocated").first;

  const [code, setCode] = useUrlState("state", "");
  const [metric, setMetric] = useUrlState("map", "ic3");
  const [yearS, setYear] = useUrlState("year", "");
  const [period, setPeriod] = useUrlState("period", "12m");   // CFPB period (kept from the former page)

  // names for every state and territory in any source
  const names = {};
  ic3.forEach((r) => { names[r.state] = r.state_name; });
  s12.forEach((r) => { names[r.state] = r.state_name; });
  const codeOfName = Object.fromEntries(Object.entries(names).map(([c, n]) => [n, c]));
  const sel = names[code] ? code : "";
  const selName = sel ? names[sel] : null;
  const stateOptions = [{ value: "", label: t("states.pickPrompt") }, ...Object.entries(names).sort((a, b) => a[1].localeCompare(b[1], lang)).map(([c, n]) => ({ value: c, label: n }))];

  // ------------------------------------------------ FBI
  const ic3Years = [...new Set(ic3.map((r) => r.report_year))].sort((a, b) => b - a);
  const ftcYears = [...new Set(ftc.map((r) => r.report_year))].sort((a, b) => b - a);
  const m = ["ic3", "ic3loss", "ftc", "cfpb"].includes(metric) ? metric : "ic3";
  const yearList = m === "ftc" ? ftcYears : ic3Years;
  const year = yearList.includes(+yearS) ? +yearS : yearList[0];
  const iy = m === "ftc" ? ic3Years[0] : (ic3Years.includes(year) ? year : ic3Years[0]);   // FBI year for the panels
  const fy = m === "ftc" ? year : ftcYears.find((y) => y <= iy) ?? ftcYears[0];             // FTC year for the panels
  const ic3Y = ic3.filter((r) => r.report_year === iy);
  const usY = ic3US.find((r) => r.report_year === iy) || {};
  const victimsYear = usY.unit_label === "victims";
  const ic3Rate = (r) => (r ? (r.unit_label === "victims" ? r.victims_per_100k : r.complaints_per_100k) : null);
  const ic3Count = (r) => (r ? (r.unit_label === "victims" ? r.reported_victims : r.reported_complaints) : null);
  const ic3Sel = sel ? ic3Y.find((r) => r.state === sel) : null;
  const unitKey = victimsYear ? "victims" : "complaints";

  // ------------------------------------------------ FTC
  const ftcY = ftc.filter((r) => r.report_year === fy);
  const ftcSel = sel ? ftcY.find((r) => r.state === sel) : null;
  const ftcUSrate = (() => { const ok = ftcY.filter((r) => r.fraud_per_100k != null && r.fraud_reports != null); const pop = ok.reduce((a, r) => a + (r.fraud_reports / r.fraud_per_100k) * 1e5, 0); return pop ? (ok.reduce((a, r) => a + r.fraud_reports, 0) / pop) * 1e5 : null; })();
  const ftcTopSel = sel ? ftcTop.filter((r) => r.report_year === fy && r.state === sel) : [];

  // ------------------------------------------------ CFPB (as on the former page)
  const last = meta && meta.last_complete_month;
  const lastYM = last ? String(last).slice(0, 7) : null;
  const cfpbYears = [...new Set(years.map((r) => r.received_year))].sort((a, b) => b - a);
  const range12 = last ? `${f.monthShort(new Date(Date.UTC(+lastYM.slice(0, 4), +lastYM.slice(5) - 12, 1)))} – ${f.monthShort(last)}` : "";
  const cfpbYearLabel = (y) => (lastYM && +lastYM.slice(0, 4) === y && lastYM.slice(5) !== "12" ? t("states.partialYear", { year: y, month: f.month(last).split(" ")[0] }) : String(y));
  const per = period === "12m" || !cfpbYears.includes(+period) ? "12m" : +period;
  const cfpbPeriodText = per === "12m" ? t("states.latest12", { range: range12 }) : cfpbYearLabel(per);
  const rowsP = per === "12m" ? s12 : years.filter((r) => r.received_year === per);
  const cfpbStats = rowsP.map((r) => ({ state: r.state, name: r.state_name, n: r.n || 0, py: r.person_years_total, rate: rateOf(r.n || 0, r.person_years_total) }));
  const cfpbNatP = rateOf(cfpbStats.reduce((a, r) => a + r.n, 0), cfpbStats.reduce((a, r) => a + r.py, 0));
  const nat12n = s12.reduce((a, r) => a + (r.n || 0), 0), nat12 = rateOf(nat12n, s12.reduce((a, r) => a + r.person_years_total, 0));
  const cf = sel ? s12.find((r) => r.state === sel) : null;
  const cfRate = cf ? rateOf(cf.n || 0, cf.person_years_total) : null;
  const cfN = cf ? cf.n || 0 : 0;
  const natTypes = {}, natProds = {};
  types.forEach((r) => { natTypes[r.fraud_type] = (natTypes[r.fraud_type] || 0) + r.n; });
  prods.forEach((r) => { natProds[r.product_group] = (natProds[r.product_group] || 0) + r.n; });
  const stTypes = types.filter((r) => r.state === sel);
  const stProds = prods.filter((r) => r.state === sel).slice(0, 4);
  const topType = stTypes[0];
  const months = [...new Set(monthly.map((r) => String(r.received_month)))].sort();
  const natByM = {};
  monthly.forEach((r) => { const k = String(r.received_month); const e = (natByM[k] = natByM[k] || { n: 0, py: 0 }); e.n += r.n || 0; e.py += r.person_years_total; });
  const stByM = Object.fromEntries(monthly.filter((r) => r.state === sel).map((r) => [String(r.received_month), r]));

  // ------------------------------------------------ the map: one measure, one source
  let mapRows, mapFmt, metricLabel, periodText, natValue, mapSource, mapQuery;
  if (m === "cfpb") {
    mapRows = cfpbStats.map((r) => ({ state: r.state, name: r.name, value: r.rate, n: r.n }));
    mapFmt = f.one; metricLabel = t("states.mapCfpbRate"); periodText = cfpbPeriodText; natValue = cfpbNatP;
    mapSource = `${t("common.source")}: ${t("sources.cfpbLong")}; ${t("sources.census")}.`; mapQuery = [per === "12m" ? "geo_12m" : "geo_years"];
  } else if (m === "ftc") {
    mapRows = ftcY.map((r) => ({ state: r.state, name: r.state_name, value: r.fraud_per_100k, n: r.fraud_reports }));
    mapFmt = f.int; metricLabel = t("states.mapFtcRate"); periodText = String(fy); natValue = ftcUSrate;
    mapSource = `${t("common.source")}: ${t("sources.ftcLong")} ${fy}; ${t("sources.census")}.`; mapQuery = ["st_ftc"];
  } else if (m === "ic3loss") {
    mapRows = ic3Y.filter((r) => r.has_population).map((r) => ({ state: r.state, name: r.state_name, value: r.loss_per_resident, n: r.reported_losses }));
    mapFmt = f.usd; metricLabel = t("states.mapIc3Loss"); periodText = String(iy); natValue = usY.loss_per_resident;
    mapSource = `${t("common.source")}: ${t("sources.ic3Long")} ${iy}; ${t("sources.census")}.`; mapQuery = ["st_ic3", "st_ic3_us"];
  } else {
    mapRows = ic3Y.filter((r) => r.has_population).map((r) => ({ state: r.state, name: r.state_name, value: ic3Rate(r), n: ic3Count(r) }));
    mapFmt = f.int; metricLabel = victimsYear ? t("states.mapVictimsRate") : t("states.mapIc3Rate"); periodText = String(iy); natValue = ic3Rate(usY);
    mapSource = `${t("common.source")}: ${t("sources.ic3Long")} ${iy}; ${t("sources.census")}.`; mapQuery = ["st_ic3", "st_ic3_us"];
  }
  const values = new Map(mapRows.map((r) => [r.name, r.value]));
  const breaks = quintiles(mapRows.map((r) => r.value));
  const ranked = mapRows.filter((r) => r.value != null).sort((a, b) => b.value - a.value);
  const mapSel = sel ? mapRows.find((r) => r.state === sel) : null;
  const tip = (name) => {
    const r = mapRows.find((x) => x.name === name);
    return <TipRows title={periodText ? `${name}, ${periodText}` : name} rows={r && r.value != null ? [
      { k: metricLabel, v: mapFmt(r.value) },
      { k: t("states.tipVsUs"), v: natValue ? `${f.one(r.value / natValue)}×` : "–" },
    ] : [{ k: t("states.mapNoData"), v: "" }]} note={t("states.tipClick")} />;
  };

  // ------------------------------------------------ answer sentence (FBI, the Radar's main source)
  const usRateIc3 = ic3Rate(usY);
  const answer = ic3Sel && ic3Rate(ic3Sel) != null
    ? t(victimsYear ? "states.answerVictims" : "states.answer", { year: iy, state: selName, rate: `<b>${f.int(ic3Rate(ic3Sel))}</b>`, cmp: cmpText(ic3Rate(ic3Sel) / usRateIc3) })
    : sel && ic3Sel ? t("states.ic3NotListed", { state: selName, year: iy })
    : t("states.nationalAnswer", { rate: `<b>${f.int(usRateIc3)}</b>`, year: iy });

  const ic3Src = <SourceTag parts={[t("sources.ic3"), t(`units.${unitKey}`), String(iy)]} />;
  const ftcSrc = <SourceTag parts={[t("sources.ftc"), t("units.reports"), String(fy)]} />;
  const cfpbSrc = <SourceTag parts={[t("sources.cfpb"), lang === "es" ? "quejas" : "complaints", range12]} />;
  const typesSel = sel ? ((ic3Types.find((r) => r.report_year === iy && r.state === sel) || {}).top || []) : [];
  const ageSel = sel ? ic3Age.filter((r) => r.report_year === iy && r.state === sel) : [];
  const AGE_ORDER = ["Under 20", "20 - 29", "30 - 39", "40 - 49", "50 - 59", "Over 60"];
  const ageLabel = (a) => (lang === "es" ? { "Under 20": "Menores de 20", "Over 60": "Mayores de 60" }[a] || a.replace(" - ", " a ") : a.replace(" - ", "–"));
  const ic3Hist = sel ? ic3.filter((r) => r.state === sel).sort((a, b) => a.report_year - b.report_year) : [];
  const flaggedSel = sel && ic3Sel && ic3Sel.reported_losses != null && !typesSel.length && iy >= 2023;
  const bar = (share, nat, max) => (
    <span className="track"><span className="fill" style={{ width: `${(share / max) * 100}%` }} />{nat != null && <span className="tick" style={{ left: `calc(${(nat / max) * 100}% - 1px)` }} title={t("states.usLabel")} />}</span>
  );
  const helpKey = topType && HELP_SITE[topType.fraud_type];
  const U = HELP_URL[lang] || HELP_URL.en, SN = SITE_NAME[lang] || SITE_NAME.en;

  const yearOptions = m === "cfpb"
    ? [{ value: "12m", label: t("states.latest12", { range: range12 }) }, ...cfpbYears.map((y) => ({ value: String(y), label: cfpbYearLabel(y) }))]
    : yearList.map((y) => ({ value: String(y), label: String(y) }));

  return (
    <Page
      slug="states"
      meta="states"
      head={
        <RadarHead kicker={t("states.kicker")} title={t("states.title")} standfirst={t("states.standfirst")} lang={lang}>
          <p className="answer" aria-live="polite" style={{ marginTop: 24 }} dangerouslySetInnerHTML={{ __html: answer }} />
        </RadarHead>
      }
      filterBar={
        <>
          <Select id="f-state" big label={t("states.pick")} value={sel} onChange={setCode} options={stateOptions} />
          <Seg name="map" label={t("states.mapMetric")} value={m} onChange={(v) => { setMetric(v); setYear(""); }}
            options={[{ value: "ic3", label: t("states.srcIc3") }, { value: "ic3loss", label: t("states.srcIc3Loss") }, { value: "ftc", label: t("states.srcFtc") }, { value: "cfpb", label: t("states.srcCfpb") }]} />
          <Select id="f-year" label={t("states.period")} value={m === "cfpb" ? String(per) : String(year || "")}
            onChange={(v) => (m === "cfpb" ? setPeriod(v) : setYear(v))} options={yearOptions} />
        </>
      }
    >
      <div style={{ height: 32 }} />
      <div className="state-top">
        <section className="state-card" aria-live="polite" aria-labelledby="sc-h">
          {mapSel && mapSel.value != null ? (
            <>
              <p className="kicker" style={{ margin: 0 }}>{periodText}</p>
              <h2 id="sc-h">{selName}</h2>
              <p className="rate"><b>{mapFmt(mapSel.value)}</b><span>{metricLabel}</span></p>
              <p className="vs">{natValue ? <><b>{cmpText(mapSel.value / natValue)}</b> ({t("states.usLabel")}: {mapFmt(natValue)})</> : null}</p>
              {m === "cfpb" && mapSel.n < SMALL && <p className="small" style={{ color: C.brickDeep }}>{t("states.cfpbFew")}</p>}
              <p className="small soft" style={{ marginTop: 14 }}><a href="#detail">{lang === "es" ? "Ver las tres fuentes de este estado" : "See all three sources for this state"}</a></p>
            </>
          ) : (
            <>
              <p className="kicker" style={{ margin: 0 }}>{t("states.nationalCard", { period: periodText })}</p>
              <h2 id="sc-h">{sel ? selName : t("states.pickPrompt")}</h2>
              <p className="rate"><b>{mapFmt(natValue)}</b><span>{metricLabel}</span></p>
              <p className="vs">{sel ? t("states.mapNoData") + ". " + t("states.mapNote") : t("states.chooseCard")}</p>
              <h3>{t("states.highest", { period: periodText })}</h3>
              <ol className="links-list" style={{ listStyle: "decimal", paddingLeft: 22 }}>
                {ranked.slice(0, 5).map((r) => <li key={r.state}><button type="button" className="reset" style={{ padding: 0, fontWeight: 600 }} onClick={() => setCode(r.state)}>{r.name}</button> <span className="soft small">{mapFmt(r.value)}</span></li>)}
              </ol>
            </>
          )}
        </section>
        <ChartFrame
          tag={m === "cfpb" ? <SourceTag parts={[t("sources.cfpb"), periodText]} /> : m === "ftc" ? ftcSrc : ic3Src}
          title={t("states.mapTitle", { metric: metricLabel, year: periodText })}
          sub={t("states.mapSub")}
          source={`${mapSource} ${t("states.mapNote")}`}
          query={mapQuery}
        >
          <Choropleth values={values} breaks={breaks} colors={C.seq} fmt={mapFmt} selected={selName}
            onSelect={(name) => setCode(codeOfName[name] === sel ? "" : codeOfName[name] || "")}
            loading={!mapRows.length} tipFor={tip}
            ariaLabel={t("states.mapAria", { metric: metricLabel, period: periodText })} />
          <ClassLegend breaks={breaks} colors={C.seq} fmt={mapFmt} noData={t("states.mapNoPop")} />
        </ChartFrame>
      </div>

      {sel && (
        <div id="detail" style={{ marginTop: 56 }}>
          {/* ---------------- FBI */}
          <section className="panel-src" aria-labelledby="p-ic3">
            <header><h2 id="p-ic3">{t("states.ic3Title")}</h2>{ic3Src}</header>
            {ic3Sel ? (
              <>
                <dl className="kv" style={{ "--n": 4 }}>
                  <div><dt>{t(`units.${unitKey}Cap`)}</dt><dd>{f.int(ic3Count(ic3Sel))}</dd></div>
                  <div><dt>{t("states.ftcRate")}</dt><dd>{f.int(ic3Rate(ic3Sel))}<small>{t("states.usLabel")}: {f.int(usRateIc3)}</small></dd></div>
                  <div><dt>{t("units.losses")}</dt><dd>{f.usdShort(ic3Sel.reported_losses)}</dd></div>
                  <div><dt>{t("units.lossPerResident")}</dt><dd>{f.usd(ic3Sel.loss_per_resident)}<small>{t("states.usLabel")}: {f.usd(usY.loss_per_resident)}</small></dd></div>
                </dl>
                <div className="grid-2">
                  <ChartFrame title={t("states.ic3Top")} sub={t("states.ic3TopNote")} source={`${t("common.source")}: ${t("sources.ic3Long")} ${iy}.`} query="st_ic3_types">
                    {typesSel.length ? (
                      <RankList items={typesSel.map((r) => ({ key: r.label, label: r.label, lang: "en", value: r.victim_losses, display: f.usdShort(r.victim_losses) }))} />
                    ) : <p className="empty">{flaggedSel ? t("states.ic3LossFlagged", { state: selName, year: iy }) : t("common.noData")}</p>}
                    <p className="small muted" style={{ marginTop: 10 }}><a href={`./scams.html?~state=${sel}&~year=${iy}`}>{lang === "es" ? "Todos los tipos de delito de este estado" : "All crime types for this state"}</a></p>
                  </ChartFrame>
                  <ChartFrame title={t("states.ic3Age")} sub={t("states.ic3AgeNote")} source={`${t("common.source")}: ${t("sources.ic3Long")} ${iy}.`} query="st_ic3_age">
                    {ageSel.length ? (
                      <RankList items={AGE_ORDER.map((a) => ageSel.find((r) => r.age_band === a)).filter(Boolean).map((r) => {
                        const v = victimsYear ? r.victims : r.complaints;
                        return { key: r.age_band, label: ageLabel(r.age_band), value: v, display: f.int(v) };
                      })} />
                    ) : <p className="empty">{t("common.noData")}</p>}
                  </ChartFrame>
                </div>
                <More title={t("states.ic3Series")}>
                  <p className="small soft">{t("states.ic3SeriesNote")}</p>
                  <DataTable
                    caption={`${selName} · ${t("sources.ic3Long")}`}
                    columns={[
                      { key: "y", label: t("common.year"), render: (r) => r.report_year },
                      { key: "v", label: t("units.victimsCap"), numeric: true, render: (r) => f.int(r.reported_victims) },
                      { key: "c", label: t("units.complaintsCap"), numeric: true, render: (r) => f.int(r.reported_complaints) },
                      { key: "l", label: t("units.losses"), numeric: true, render: (r) => f.usd(r.reported_losses) },
                      { key: "p", label: t("units.lossPerResident"), numeric: true, render: (r) => f.usd(r.loss_per_resident) },
                    ]}
                    rows={ic3Hist}
                  />
                </More>
              </>
            ) : <p className="empty">{t("states.ic3NotListed", { state: selName, year: iy })}</p>}
          </section>

          {/* ---------------- FTC */}
          <section className="panel-src" aria-labelledby="p-ftc">
            <header><h2 id="p-ftc">{t("states.ftcTitle")}</h2>{ftcSrc}</header>
            {ftcSel ? (
              <>
                <dl className="kv" style={{ "--n": 4 }}>
                  <div><dt>{t("states.ftcReports")}</dt><dd>{f.int(ftcSel.fraud_reports)}</dd></div>
                  <div><dt>{t("states.ftcRate")}</dt><dd>{f.int(ftcSel.fraud_per_100k)}<small>{t("states.usLabel")}: {f.int(ftcUSrate)}</small></dd></div>
                  <div><dt>{t("units.losses")}</dt><dd>{f.usdShort(ftcSel.losses)}</dd></div>
                  <div><dt>{t("states.ftcMedian")}</dt><dd>{f.usd(ftcSel.median_loss)}</dd></div>
                </dl>
                {ftcTopSel.length > 0 && (
                  <ChartFrame title={t("states.ftcTop", { state: selName })} sub={t("states.ftcTopNote")} source={`${t("common.source")}: ${t("sources.ftcLong")} ${fy}.`} query="st_ftc_top">
                    <RankList items={ftcTopSel.map((r) => ({ key: r.category, label: (lang === "es" ? r.label_es : r.label_en) || r.category, value: r.share_of_state_reports, display: f.pct(r.share_of_state_reports / 100), sub: `${f.int(r.category_reports)} ${t("units.reports")}` }))} max={100} />
                  </ChartFrame>
                )}
                {fy < iy && <p className="small muted">{t("states.ftcDated", { year: fy })}</p>}
              </>
            ) : <p className="empty">{t("states.ftcNotAvailable")}</p>}
          </section>

          {/* ---------------- CFPB (the former Fraud by state page) */}
          <section className="panel-src" aria-labelledby="p-cfpb">
            <header><h2 id="p-cfpb">{t("states.cfpbTitle")}</h2>{cfpbSrc}</header>
            {cf ? (
              <>
                <div className="grid-2">
                  <div>
                    <dl className="kv" style={{ "--n": 2 }}>
                      <div><dt>{t("states.cfpbRate")}</dt><dd>{f.one(cfRate)}<small>{t("states.usLabel")}: {f.one(nat12)}</small></dd></div>
                      <div><dt>{t("states.cfpbCount")}</dt><dd>{f.int(cfN)}</dd></div>
                    </dl>
                    <p className="vs" style={{ fontSize: 17 }}>{t("states.cfpbVs", { cmp: cmpText(nat12 ? cfRate / nat12 : null), us: f.one(nat12), n: f.int(cfN) })}</p>
                    {cfN < SMALL && <p className="small" style={{ color: C.brickDeep }}>{t("states.cfpbFew")}</p>}
                    <h3 style={{ margin: "22px 0 10px" }}>{t("states.cfpbTypes", { state: selName })}</h3>
                    <ul className="hbars">
                      {stTypes.map((r) => {
                        const share = cfN ? r.n / cfN : 0, nat = nat12n ? (natTypes[r.fraud_type] || 0) / nat12n : null;
                        return (
                          <li key={r.fraud_type}>
                            <span className="lab"><span>{t(`states.cfpbType.${r.fraud_type}`)}</span><span className="nat">{lang === "es" ? "EE. UU." : "U.S."} {f.pct(nat)}</span></span>
                            {r.n >= FEW ? bar(share, nat, 1) : <span className="track" />}
                            <span className="val">{r.n >= FEW ? f.pct(share) : <span className="dim small">{f.int(r.n)}</span>}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="small soft" style={{ margin: "8px 0 0" }}>{t("states.cfpbTypesNote", { few: FEW })}</p>
                    <h3 style={{ margin: "22px 0 10px" }}>{t("states.cfpbProducts")}</h3>
                    <ul className="hbars">
                      {stProds.map((r) => {
                        const share = cfN ? r.n / cfN : 0, nat = nat12n ? (natProds[r.product_group] || 0) / nat12n : null;
                        return (
                          <li key={r.product_group}>
                            <span className="lab"><span>{t(`states.cfpbProduct.${r.product_group}`)}</span><span className="nat">{lang === "es" ? "EE. UU." : "U.S."} {f.pct(nat)}</span></span>
                            {r.n >= FEW ? bar(share, nat, 1) : <span className="track" />}
                            <span className="val">{r.n >= FEW ? f.pct(share) : <span className="dim small">{f.int(r.n)}</span>}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div>
                    <ChartFrame
                      title={t("states.cfpbTrend", { state: selName })}
                      sub={t("states.cfpbTrendSub")}
                      legend={[{ color: C.blue, label: selName }, { color: C.sand, label: t("states.usLabel") }]}
                      source={`${t("common.source")}: ${t("sources.cfpbLong")}; ${t("sources.census")}.`}
                      query="geo_monthly"
                      table={{ columns: [{ key: "m", label: lang === "es" ? "Mes" : "Month", render: (r) => f.monthShort(r.m) }, { key: "s", label: selName, numeric: true, fmt: f.one }, { key: "n", label: t("states.cfpbCount"), numeric: true, fmt: f.int }, { key: "u", label: t("states.usLabel"), numeric: true, fmt: f.one }],
                        rows: months.map((mm) => ({ m: mm, s: stByM[mm] ? rateOf(stByM[mm].n, stByM[mm].person_years_total) : null, n: stByM[mm] ? stByM[mm].n : 0, u: natByM[mm] ? rateOf(natByM[mm].n, natByM[mm].py) : null })) }}>
                      <LineChart height={260} valueFmt={f.one} yFmt={(v) => f.int(v)} xFmt={f.monthShort}
                        ariaLabel={t("states.cfpbTrend", { state: selName })}
                        series={[
                          { key: "s", label: selName, color: C.blue, values: months.map((mm) => ({ x: mm, y: stByM[mm] ? rateOf(stByM[mm].n, stByM[mm].person_years_total) : null })) },
                          { key: "u", label: t("states.usLabel"), color: C.sand, values: months.map((mm) => ({ x: mm, y: natByM[mm] ? rateOf(natByM[mm].n, natByM[mm].py) : null })) },
                        ]} />
                    </ChartFrame>
                    <h3 style={{ marginBottom: 10 }}>{t("states.helpTitle")}</h3>
                    <ul className="links-list">
                      {helpKey && <li>{t(`states.help_${topType.fraud_type}`)} {withLink(t("states.helpReport"), <a href={U[helpKey]}>{SN[helpKey]}</a>)}</li>}
                      <li>{withLink(t("states.helpBank"), <a href={U.cfpb}>{t("states.helpBankLink")}</a>)}</li>
                      <li>{withLink(t("states.helpAny"), <a href={U.ftc}>{SN.ftc}</a>)}</li>
                      <li><a href="./help.html">{t("states.helpMore")}</a></li>
                    </ul>
                    <p className="small muted" style={{ marginTop: 14 }}>{withLink(t("states.trendsLink"), <a href="./trends.html">{t("states.trendsLinkText")}</a>)}</p>
                  </div>
                </div>
              </>
            ) : <p className="empty">{t("states.cfpbNoState")}</p>}
          </section>
        </div>
      )}

      <Section id="all-states" title={t("states.tableTitle", { year: periodText })}>
        <More title={`${metricLabel}, ${periodText}`}>
          <DataTable
            maxHeight={560}
            rowKey={(r) => r.state}
            selected={sel}
            columns={[
              { key: "rank", label: "", numeric: true, render: (r) => (r.value != null ? ranked.indexOf(r) + 1 : "") },
              { key: "name", label: t("states.colState"), render: (r) => <button type="button" className="link" aria-pressed={r.state === sel} onClick={() => setCode(r.state)}>{r.name}</button> },
              { key: "n", label: m === "ic3loss" ? t("units.losses") : t("states.colCount"), numeric: true, render: (r) => <>{m === "ic3loss" ? f.usd(r.n) : f.int(r.n)}{m === "cfpb" && r.n < SMALL ? <span className="dim"> ({t("states.few")})</span> : null}</> },
              { key: "v", label: m === "ic3loss" ? t("units.lossPerResident") : t("states.colRate"), numeric: true, render: (r) => mapFmt(r.value) },
              { key: "x", label: t("states.colVsUs"), numeric: true, render: (r) => (natValue && r.value != null ? `${f.one(r.value / natValue)}×` : "–") },
            ]}
            rows={[...ranked, ...mapRows.filter((r) => r.value == null)]}
          />
          {m !== "cfpb" && m !== "ftc" && (() => {
            const terr = ic3Y.filter((r) => !r.has_population);
            return terr.length ? (
              <DataTable caption={lang === "es" ? "Territorios sin estimación de población (solo cantidades)" : "Territories without a population estimate (counts only)"}
                columns={[
                  { key: "name", label: t("states.colState"), render: (r) => r.state_name },
                  { key: "n", label: t(`units.${unitKey}Cap`), numeric: true, render: (r) => f.int(ic3Count(r)) },
                  { key: "l", label: t("units.losses"), numeric: true, render: (r) => f.usd(r.reported_losses) },
                ]} rows={terr} />
            ) : null;
          })()}
          <p className="small muted" style={{ marginTop: 10 }}>{t("states.territories")}</p>
        </More>
        <More title={t("states.cfpbCalcTitle")}>
          <div className="prose">
            <p>{t("states.cfpbCalc1")}</p>
            <p>{unl ? t("states.cfpbUnlocated", { pct: f.pct(unl.unlocated / (unl.all_complaints || 1), 1), n: f.int(unl.unlocated), total: f.int(unl.all_complaints) }) + " " : ""}{t("states.cfpbCalc2")}</p>
            <p>{withLink(t("states.cfpbExplorer"), <a href="./trends.html#explorer">{t("states.cfpbExplorerLink")}</a>)}</p>
          </div>
        </More>
        <More title={lang === "es" ? "Cómo leer estas cifras" : "How to read these figures"}>
          <div className="prose">
            <p>{t("states.methods1")}</p>
            <p>{t("states.methods2")}</p>
            <p>{t("states.methods3")}</p>
          </div>
        </More>
      </Section>
    </Page>
  );
}

// Fraud Radar · Scams: "Which scams are people reporting, and what do they cost?"
// Simple answer first (one computed sentence), one ranked chart, then detail on request. National figures are
// build-time Malloy results; choosing a state runs one live Malloy query (sc_state_types) in the browser.
// Accuracy rules: crime types are ranked one by one and never added; victims (to 2022) and complaints (from
// 2023) are separate series; flagged losses are missing, never $0; FTC breakdowns are national only.
import React, { useEffect, useMemo } from "react";
import { useUrlState, useGiven, filters } from "@malloyyo/dashboard";
import { Page, ChartFrame, More, Note, DataTable, useQ, useLang, t, makeFmt, useDataState } from "./_lib/layout.jsx";
import { LineChart, Placeholder } from "./_lib/charts.jsx";
import { C } from "./_lib/styles.js";
import { RadarHead, RankList, Seg, Select, more } from "./_lib/radar.jsx";
import { Glossary, SourceTag } from "./_lib/shell.jsx";

const famLabel = (r, lang) => (lang === "es" ? r.family_es : r.family_en) || "";
const countOf = (r) => (r.victims != null ? r.victims : r.complaints);

export default function Dashboard() {
  const lang = useLang();
  const f = makeFmt(lang);
  const rules = useQ("sc_rules").rows;
  const national = useQ("sc_types").rows;
  const descriptors = useQ("sc_descriptors").rows;
  const typeStates = useQ("sc_type_states").rows;
  const stateList = useQ("sc_states").rows;
  const contact = useQ("sc_contact_y").rows;
  const payment = useQ("sc_payment_y").rows;
  const age = useQ("sc_age_y").rows;
  const ftcCats = useQ("sc_ftc_categories").rows;

  const [st, setSt] = useUrlState("state", "");
  const [yearS, setYear] = useUrlState("year", "");
  const [measure, setMeasure] = useUrlState("measure", "loss");
  const [typeS, setType] = useUrlState("type", "");
  const [ftcYearS, setFtcYear] = useUrlState("ftc", "");
  const g = useGiven("RADAR_STATE");
  const stateName = (stateList.find((r) => r.state === st) || {}).state_name;
  const sel = stateName ? st : "";
  useEffect(() => { g.set(sel ? filters.oneOf(sel) : ""); }, [sel]);
  const live = useQ("sc_state_types", undefined, { skip: !sel });
  const dstate = useDataState();
  // A chosen state whose figures have not arrived (still loading, or failed): show a loading or failure
  // message in place of the charts and the headline, never an empty ranking, empty axes or "not available".
  const stPending = !!sel && !live.rows.length && (live.loading || !!live.error || dstate === "failed");
  const stFailed = stPending && (!!live.error || dstate === "failed");

  const ruleOf = Object.fromEntries(rules.map((r) => [r.report_year, r]));
  const years = [...new Set(national.map((r) => r.report_year))].sort((a, b) => b - a);
  const year = years.includes(+yearS) ? +yearS : years[0];
  const rule = ruleOf[year] || {};
  const unit = rule.count_unit || "complaints";
  const rows = sel ? live.rows : national;
  const yr = rows.filter((r) => r.report_year === year);
  const place = sel ? stateName : t("scams.placeUS");
  const valueOf = (r) => (measure === "loss" ? r.victim_losses : countOf(r));
  const ranked = yr.slice().sort((a, b) => (valueOf(b) ?? -1) - (valueOf(a) ?? -1));
  const byLoss = yr.filter((r) => r.victim_losses != null).sort((a, b) => b.victim_losses - a.victim_losses);
  const top = byLoss[0];
  const typeKey = ranked.some((r) => r.label === typeS) ? typeS : (top || ranked[0] || {}).label;
  const flaggedHere = yr.some((r) => r.flagged_loss_rows > 0);

  // selected type over time (national or the chosen state)
  const series = rows.filter((r) => r.label === typeKey).sort((a, b) => a.report_year - b.report_year);
  const famOfType = (series[0] && famLabel(series[0], lang)) || "";
  const allYears = [...years].sort((a, b) => a - b);
  const pt = (yy, v) => ({ x: yy, y: v });
  const lossSeries = allYears.map((yy) => pt(yy, (series.find((r) => r.report_year === yy) || {}).victim_losses ?? null));
  const vicSeries = allYears.map((yy) => pt(yy, (series.find((r) => r.report_year === yy) || {}).victims ?? null));
  const comSeries = allYears.map((yy) => pt(yy, (series.find((r) => r.report_year === yy) || {}).complaints ?? null));
  const topStates = ((typeStates.find((r) => r.report_year === year && r.label === typeKey) || {}).top) || [];

  // FTC (national only)
  const ftcYears = [...new Set(contact.map((r) => r.report_year))].sort((a, b) => b - a);
  const fy = ftcYears.includes(+ftcYearS) ? +ftcYearS : ftcYears[0];
  const lab = (r) => (lang === "es" ? r.label_es : r.label_en) || r.label_en;
  const cY = contact.filter((r) => r.report_year === fy);
  const pY = payment.filter((r) => r.report_year === fy);
  const aY = age.filter((r) => r.report_year === fy);
  const catY = ftcCats.filter((r) => r.report_year === fy);
  const dY = descriptors.filter((r) => r.report_year === year).sort((a, b) => (b.victim_losses ?? -1) - (a.victim_losses ?? -1));

  const unitWord = t(`units.${unit}`);
  const measureWord = measure === "loss" ? t("units.losses").toLowerCase() : unitWord;
  const answer = stPending
    ? (stFailed ? t("scams.stateFailed", { place }) : t("scams.stateLoading"))
    : top
    ? t("scams.answer", { year, place, loss: `<b>${f.usdBig(top.victim_losses)}</b>`, type: lang === "es" && top.family_es ? `<b lang="en">${top.label}</b> (${top.family_es.toLowerCase()})` : `<b>${top.label}</b>`, n: f.int(yr.length) })
    : t("scams.answerNoLoss", { year, place });
  const valueFmt = measure === "loss" ? f.usdShort : f.int;

  const stateOptions = [{ value: "", label: t("common.allStates") }, ...stateList.map((r) => ({ value: r.state, label: r.state_name }))];
  const yearOptions = years.map((y) => ({ value: String(y), label: String(y) }));
  const ic3Src = (yy, u) => <SourceTag parts={[t("sources.ic3"), u ? t(`units.${u}`) : null, String(yy)]} />;
  const FTC_SRC = (yy) => <SourceTag parts={[t("sources.ftc"), t("units.reports"), String(yy)]} />;
  const ftcSource = `${t("common.source")}: ${t("sources.ftcLong")} ${fy}.`;
  const ic3Source = `${t("common.source")}: ${t("sources.ic3Long")}${sel ? "" : lang === "es" ? " (suma de las cifras estatales)" : " (sum of the state figures)"}.`;

  return (
    <Page
      slug="scams"
      meta="scams"
      head={
        <RadarHead kicker={t("scams.kicker")} title={t("scams.title")} lang={lang}>
          <p className="answer" aria-live="polite" dangerouslySetInnerHTML={{ __html: answer }} />
          <p className="answer-note">{rule.crime_types_additive ? t("scams.additiveNote") : t("scams.overlapNote", { year })} {t("scams.unitNote2023")}</p>
        </RadarHead>
      }
      filterBar={
        <>
          <Select id="f-year" label={t("common.year")} value={String(year || "")} onChange={(v) => setYear(v)} options={yearOptions} />
          <Seg name="measure" label={t("scams.measure")} value={measure} onChange={setMeasure}
            options={[{ value: "loss", label: t("scams.byLoss") }, { value: "count", label: t("scams.byCount") }]} />
          <Select id="f-state" label={t("common.state")} value={sel} onChange={(v) => setSt(v)} options={stateOptions} />
          {sel && live.loading && !stFailed && <p className="filter-note">{t("scams.stateLoading")}</p>}
        </>
      }
    >
      <div style={{ height: 36 }} />
      <div className="grid-3-2">
        <ChartFrame
          tag={ic3Src(year, unit)}
          title={t("scams.chartTitle", { measure: measure === "loss" ? t("units.losses").toLowerCase() : unitWord, place, year })}
          sub={`${t("scams.chartSub")} ${t("scams.selectHint")}`}
          source={ic3Source}
          query={sel ? ["sc_state_types"] : ["sc_types"]}
          table={{
            caption: t("scams.chartTitle", { measure: measureWord, place, year }),
            columns: [
              { key: "label", label: t("scams.typeCol"), render: (r) => <span lang="en">{r.label}</span> },  // official FBI descriptor, kept in English
              { key: "fam", label: t("scams.familyCol"), render: (r) => famLabel(r, lang) },
              { key: "n", label: t(`units.${unit}Cap`), numeric: true, render: (r) => f.int(countOf(r)) },
              { key: "l", label: t("units.losses"), numeric: true, render: (r) => (r.victim_losses != null ? f.usd(r.victim_losses) : r.flagged_loss_rows ? t("common.notPublished") : "–") },
            ],
            rows: ranked,
          }}
        >
          {stPending ? <Placeholder height={360} /> : <RankList
            ariaLabel={t("scams.chartTitle", { measure: measureWord, place, year })}
            limit={12} {...more(lang)}
            onSelect={setType}
            items={ranked.map((r) => ({
              key: r.label, label: r.label, lang: "en", sub: famLabel(r, lang), sel: r.label === typeKey,
              value: valueOf(r), display: valueFmt(valueOf(r)),
              missing: r.flagged_loss_rows ? (lang === "es" ? "señalado" : "flagged") : "–",
            }))}
          />}
          {flaggedHere && measure === "loss" && <p className="small" style={{ color: C.brickDeep, marginTop: 12 }}>{t("scams.flagged", { state: sel ? stateName : "Oregon", year })}</p>}
        </ChartFrame>

        <div>
          <ChartFrame
            tag={ic3Src(`${allYears[0]}–${allYears[allYears.length - 1]}`)}
            title={typeKey ? t("scams.trendTitle", { type: typeKey, place }) : t("scams.trendTitleNoType", { place })}
            sub={famOfType}
            source={ic3Source}
            query={sel ? ["sc_state_types"] : ["sc_types"]}
            table={{
              columns: [
                { key: "x", label: t("common.year") },
                { key: "l", label: t("scams.trendLoss"), numeric: true, render: (r) => f.usd(r.l) },
                { key: "v", label: t("scams.trendVictims"), numeric: true, render: (r) => f.int(r.v) },
                { key: "c", label: t("scams.trendComplaints"), numeric: true, render: (r) => f.int(r.c) },
              ],
              rows: allYears.map((yy, i) => ({ x: yy, l: lossSeries[i].y, v: vicSeries[i].y, c: comSeries[i].y })),
            }}
          >
            {stPending ? <Placeholder height={400} /> : <>
            <p className="small soft" style={{ margin: "0 0 4px" }}>{t("scams.trendLoss")}</p>
            <LineChart height={170} xType="linear" xFmt={String} yFmt={f.usdShort} valueFmt={f.usd} compact
              ariaLabel={`${t("scams.trendLoss")}: ${typeKey}, ${place}`}
              series={[{ key: "l", label: t("scams.trendLoss"), color: C.ink, values: lossSeries }]}
              markers={lossSeries.filter((p) => p.y != null).map((p) => ({ x: p.x, y: p.y, color: p.x === year ? C.brick : C.ink }))} />
            <p className="small soft" style={{ margin: "18px 0 4px" }}>{lang === "es" ? "Número reportado" : "Number reported"}</p>
            <LineChart height={170} xType="linear" xFmt={String} yFmt={f.compact} valueFmt={f.int} compact
              ariaLabel={`${t("scams.trendVictims")}, ${t("scams.trendComplaints")}: ${typeKey}, ${place}`}
              series={[
                { key: "v", label: t("scams.trendVictims"), color: C.blue, values: vicSeries },
                { key: "c", label: t("scams.trendComplaints"), color: C.rose, values: comSeries },
              ]}
              markers={[...vicSeries.filter((p) => p.y != null).map((p) => ({ x: p.x, y: p.y, color: C.blue })), ...comSeries.filter((p) => p.y != null).map((p) => ({ x: p.x, y: p.y, color: C.rose }))]} />
            <ul className="legend">
              <li><i className="key-line" style={{ borderColor: C.blue }} />{t("scams.trendVictims")}</li>
              <li><i className="key-line" style={{ borderColor: C.rose }} />{t("scams.trendComplaints")}</li>
            </ul>
            <p className="small muted" style={{ marginTop: 8 }}>{t("scams.trendNote")}</p>
            </>}
          </ChartFrame>

          {!sel && topStates.length > 0 && (
            <ChartFrame
              tag={ic3Src(year)}
              title={t("scams.topStates", { type: typeKey, year })}
              sub={t("scams.topStatesNote")}
              source={`${ic3Source} ${t("sources.census")}.`}
              query="sc_type_states"
            >
              <RankList items={topStates.map((s) => ({ key: s.state, label: s.state_name, value: s.loss_per_resident, display: f.usd(s.loss_per_resident), sub: f.usdBig(s.victim_losses) }))} />
            </ChartFrame>
          )}
        </div>
      </div>

      <More title={t("scams.descTitle")}>
        <p className="small soft">{t("scams.descNote")}</p>
        <DataTable
          caption={`${t("sources.ic3")} · ${year}`}
          columns={[
            { key: "label", label: lang === "es" ? "Descriptor del FBI" : "FBI descriptor", render: (r) => <span lang="en">{r.label}</span> },
            { key: "facet", label: lang === "es" ? "Significado" : "Meaning", render: (r) => (lang === "es" ? r.facet_es : r.facet_en) || "–" },
            { key: "n", label: t(`units.${unit}Cap`), numeric: true, render: (r) => f.int(countOf(r)) },
            { key: "l", label: t("units.losses"), numeric: true, render: (r) => f.usd(r.victim_losses) },
          ]}
          rows={dY}
        />
      </More>

      <section className="section" id="reach" aria-labelledby="reach-h" style={{ marginTop: 40 }}>
        <div className="section-head">
          <h2 id="reach-h">{t("scams.reachTitle")}</h2>
          <p>{t("scams.reachIntro")}</p>
        </div>
        <div className="controls">
          <Select id="f-ftc" label={lang === "es" ? "Año (FTC)" : "Year (FTC)"} value={String(fy || "")} onChange={setFtcYear}
            options={ftcYears.map((y) => ({ value: String(y), label: String(y) }))} />
        </div>
        <div className="grid-2">
          <ChartFrame tag={FTC_SRC(fy)} title={t("scams.contactTitle", { year: fy })} sub={t("scams.contactSub")} source={ftcSource} query="sc_contact_y"
            table={{ columns: [
              { key: "m", label: lang === "es" ? "Medio de contacto" : "Contact method", render: lab },
              { key: "n", label: t("units.reportsCap"), numeric: true, render: (r) => f.int(r.method_reports) },
              { key: "s", label: t("units.shareWithLoss"), numeric: true, render: (r) => f.pct(r.share_reporting_loss / 100) },
              { key: "md", label: t("units.medianLoss"), numeric: true, render: (r) => f.usd(r.median_loss) },
            ], rows: cY }}>
            <RankList items={cY.map((r) => ({ key: r.contact_method, label: lab(r), value: r.method_reports, display: f.int(r.method_reports),
              sub: `${t("units.medianLoss")}: ${f.usd(r.median_loss)}` }))} />
          </ChartFrame>
          <ChartFrame tag={FTC_SRC(fy)} title={t("scams.paymentTitle", { year: fy })} sub={t("scams.paymentSub")} source={`${ftcSource} ${lang === "es" ? "Pérdidas redondeadas por la FTC." : "Losses as rounded by the FTC."}`} query="sc_payment_y"
            table={{ columns: [
              { key: "m", label: lang === "es" ? "Medio de pago" : "Payment method", render: lab },
              { key: "n", label: t("units.reportsCap"), numeric: true, render: (r) => f.int(r.method_reports) },
              { key: "l", label: t("units.losses"), numeric: true, render: (r) => f.usd(r.losses) },
            ], rows: pY }}>
            <RankList items={pY.map((r) => ({ key: r.payment_method, label: lab(r), value: r.losses, display: f.usdShort(r.losses), sub: `${f.int(r.method_reports)} ${t("units.reports")}` }))} />
          </ChartFrame>
        </div>
        <ChartFrame tag={FTC_SRC(fy)} title={t("scams.ageTitle", { year: fy })} sub={t("scams.ageSub")} source={ftcSource} query="sc_age_y"
          table={{ columns: [
            { key: "a", label: lang === "es" ? "Edad" : "Age", render: lab },
            { key: "n", label: t("units.reportsCap"), numeric: true, render: (r) => f.int(r.age_reports) },
            { key: "s", label: t("units.shareWithLoss"), numeric: true, render: (r) => f.pct(r.share_reporting_loss / 100) },
            { key: "md", label: t("units.medianLoss"), numeric: true, render: (r) => f.usd(r.median_loss) },
          ], rows: aY }}>
          <div className="grid-2">
            <div>
              <p className="small soft" style={{ margin: "0 0 6px" }}>{t("units.reportsCap")}</p>
              <RankList items={aY.map((r) => ({ key: r.age_band, label: lab(r), value: r.age_reports, display: f.int(r.age_reports) }))} />
            </div>
            <div>
              <p className="small soft" style={{ margin: "0 0 6px" }}>{t("units.medianLoss")}</p>
              <RankList items={aY.map((r) => ({ key: r.age_band, label: lab(r), value: r.median_loss, display: f.usd(r.median_loss) }))} />
            </div>
          </div>
          <Note kind="caution"><p>{t("scams.ageCaution")}</p></Note>
        </ChartFrame>
        <More title={t("scams.ftcCatTitle", { year: fy })}>
          <p className="small soft">{t("scams.ftcCatNote")}</p>
          <DataTable
            caption={ftcSource}
            columns={[
              { key: "r", label: "#", numeric: true, render: (r) => r.loss_rank },
              { key: "c", label: lang === "es" ? "Categoría de la FTC" : "FTC category", render: lab },
              { key: "n", label: t("units.reportsCap"), numeric: true, render: (r) => f.int(r.fraud_reports) },
              { key: "l", label: t("units.losses"), numeric: true, render: (r) => f.usd(r.losses) },
              { key: "m", label: t("units.medianLoss"), numeric: true, render: (r) => f.usd(r.median_loss) },
            ]}
            rows={catY}
          />
        </More>
      </section>

      <section aria-labelledby="sc-m" style={{ marginTop: 8 }}>
        <More title={t("scams.methodsTitle")} id="methods">
          <div className="prose">
            <p>{t("scams.methods1")}</p>
            <p>{t("scams.methods2")}</p>
            <p>{t("scams.methods3")}</p>
            <p>{t("scams.methods4")}</p>
            <p><a href="./methods.html">{t("footer.methods")}</a></p>
          </div>
        </More>
        <div id="sc-m" style={{ marginTop: 40 }}><Glossary lang={lang} /></div>
      </section>
    </Page>
  );
}

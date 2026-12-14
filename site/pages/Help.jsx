// Help page: what to do now, where to report, help in Spanish, habits that stop most scams.
// Static HTML generated at build time, once per language (site/static.mjs). Links go to official U.S. government
// sites; the Spanish version links the FTC's Spanish services, and marks every page that is only in English.
// Spanish link status: reference/radar/spanish_resources.csv (what was opened and verified, and what was not).
import React from "react";
import { t } from "../../dashboards/_lib/i18n.js";
import { Header, Footer } from "../../dashboards/_lib/shell.jsx";

const URL = {
  en: {
    ic3: "https://www.ic3.gov/", ftc: "https://reportfraud.ftc.gov/", idt: "https://www.identitytheft.gov/",
    cfpb: "https://www.consumerfinance.gov/complaint/", usagov: "https://www.usa.gov/where-report-scams",
    freeze: "https://www.usa.gov/credit-freeze", cfpbFraud: "https://www.consumerfinance.gov/consumer-tools/fraud/",
  },
  es: {
    ic3: "https://www.ic3.gov/", ftc: "https://reportefraude.ftc.gov/", idt: "https://www.robodeidentidad.gov/",
    cfpb: "https://www.consumerfinance.gov/complaint/", usagov: "https://www.usa.gov/where-report-scams",
    freeze: "https://www.usa.gov/credit-freeze", cfpbFraud: "https://www.consumerfinance.gov/consumer-tools/fraud/",
  },
};
// Only official FTC pages in Spanish (spanish_resources.csv). The first two were opened and verified as Spanish;
// the others are linked from consumidor.ftc.gov.
const ES_PAGES = [
  { href: "https://consumidor.ftc.gov/", en: "FTC consumer information in Spanish", es: "Información para consumidores de la FTC" },
  { href: "https://consumidor.ftc.gov/alertas-para-consumidores", en: "FTC consumer alerts in Spanish", es: "Alertas para consumidores" },
  { href: "https://reportefraude.ftc.gov/", en: "Report fraud to the FTC in Spanish", es: "Reporte el fraude" },
  { href: "https://www.robodeidentidad.gov/", en: "Report identity theft in Spanish", es: "Reporte el robo de identidad" },
  { href: "https://consumidor.ftc.gov/estafas-de-romance", en: "Romance scams", es: "Estafas de romance" },
  { href: "https://consumidor.ftc.gov/estafas-con-tarjetas-de-regalo", en: "Gift card scams", es: "Estafas con tarjetas de regalo" },
  { href: "https://consumidor.ftc.gov/robo-de-identidad", en: "Identity theft", es: "Robo de identidad" },
];
const ENGLISH_ONLY = new Set(["ic3", "cfpb", "usagov", "freeze", "cfpbFraud"]);
const withLink = (s, link) => { const [a, b] = s.split("{link}"); return <>{a}{link}{b}</>; };

export function Help({ lang, status }) {
  const T = (k, v) => t(k, v, lang);
  const U = URL[lang];
  const en = (k) => (lang === "es" && ENGLISH_ONLY.has(k) ? { hrefLang: "en" } : {});
  const A = (k, text) => <a href={U[k]} {...en(k)}>{text}</a>;
  const RES = [["ic3", "r_ic3"], ["ftc", "r_ftc"], ["idt", "r_idt"], ["cfpb", "r_cfpb"], ["usagov", "r_usagov"]];
  return (
    <>
      <a className="skip" href={`#main-${lang}`}>{T("common.skip")}</a>
      <Header slug="help" lang={lang} />
      <main id={`main-${lang}`}>
        <div className="wrap page-head no-img">
          <div>
            <p className="kicker">{T("help.kicker")}</p>
            <h1>{T("help.title")}</h1>
            <p className="standfirst">{T("help.standfirst")}</p>
          </div>
        </div>
        <div className="wrap">
          <section className="now-box" aria-labelledby={`now-${lang}`}>
            <h2 id={`now-${lang}`}>{T("help.nowTitle")}</h2>
            <ol>
              <li>{T("help.now1")}</li>
              <li>{T("help.now2")}</li>
              <li><strong>{T("help.now3")}</strong></li>
            </ol>
          </section>

          <section className="section" aria-labelledby={`sit-${lang}`}>
            <div className="section-head"><h2 id={`sit-${lang}`}>{T("help.sitTitle")}</h2></div>
            <div className="help-grid">
              <section className="help" aria-labelledby={`s1-${lang}`}>
                <h2 id={`s1-${lang}`}>{T("help.sitBank")}</h2>
                <ol>
                  <li>{T("help.sitBank1")}</li>
                  <li>{withLink(T("help.sitBank2"), A("cfpb", T("help.sitBank2Link")))}</li>
                </ol>
              </section>
              <section className="help" aria-labelledby={`s2-${lang}`}>
                <h2 id={`s2-${lang}`}>{T("help.sitScam")}</h2>
                <ol>
                  <li>{T("help.sitScam1")}</li>
                  <li>{withLink(T("help.sitScam2"), A("ftc", lang === "es" ? "ReporteFraude.ftc.gov" : "ReportFraud.ftc.gov"))}</li>
                  <li>{withLink(T("help.sitScam3"), A("ic3", T("help.sitScam3Link")))}</li>
                </ol>
              </section>
              <section className="help" aria-labelledby={`s3-${lang}`}>
                <h2 id={`s3-${lang}`}>{T("help.sitIdt")}</h2>
                <ol>
                  <li>{withLink(T("help.sitIdt1"), A("idt", lang === "es" ? "RobodeIdentidad.gov" : "IdentityTheft.gov"))}</li>
                  <li>{withLink(T("help.sitIdt2"), A("freeze", T("help.sitIdt2Link")))}</li>
                  <li>{withLink(T("help.sitIdt3"), A("cfpb", T("help.sitIdt3Link")))}</li>
                </ol>
              </section>
              <section className="help" aria-labelledby={`s4-${lang}`}>
                <h2 id={`s4-${lang}`}>{T("help.sitUnsure")}</h2>
                <ol>
                  <li>{withLink(T("help.sitUnsure1"), A("usagov", T("help.sitUnsure1Link")))}</li>
                  <li>{withLink(T("help.sitUnsure2"), A("cfpbFraud", T("help.sitUnsure2Link")))}</li>
                </ol>
              </section>
            </div>
          </section>

          <section className="section" aria-labelledby={`rep-${lang}`}>
            <div className="section-head"><h2 id={`rep-${lang}`}>{T("help.reportTitle")}</h2></div>
            <ul className="resources">
              {RES.map(([k, key]) => (
                <li key={k}>
                  <div>{A(k, T(`help.${key}`))}{lang === "es" && ENGLISH_ONLY.has(k) ? <> <span className="badge lang-en">{T("common.englishOnlyBadge")}</span></> : null}</div>
                  <p>{T(`help.${key}_d`)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="section" aria-labelledby={`es-${lang}`} lang={lang === "es" ? undefined : "en"}>
            <div className="section-head">
              <h2 id={`es-${lang}`}>{T("help.esTitle")}</h2>
              <p>{T("help.esIntro")}</p>
            </div>
            <ul className="resources">
              {ES_PAGES.map((p) => (
                <li key={p.href}>
                  <div><a href={p.href} hrefLang="es" lang="es">{p.es}</a></div>
                  <p>{lang === "es" ? p.href.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "") : p.en}</p>
                </li>
              ))}
            </ul>
            <p className="small soft">{T("help.esNote")}</p>
          </section>

          <section className="section" aria-labelledby={`hab-${lang}`}>
            <div className="section-head"><h2 id={`hab-${lang}`}>{T("help.preventTitle")}</h2></div>
            <ol className="habits">
              {[1, 2, 3, 4, 5, 6].map((i) => <li key={i}><span>{T(`help.p${i}`)}</span></li>)}
            </ol>
            <p className="small muted" style={{ marginTop: 16 }}>{T("help.preventSource")}</p>
          </section>

          <p className="note info" style={{ marginTop: 40 }}>{T("help.aboutLinks")} {T("help.now3")}</p>
        </div>
      </main>
      <Footer lang={lang} status={status} />
    </>
  );
}

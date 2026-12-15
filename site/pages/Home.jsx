// Home page, rendered to static HTML at build time (site/static.mjs), once per language. No Malloy runtime and no
// React in the browser: figures come from site/pages/home.malloy (run by site/prerender.mjs), and a small script
// (site/pages/client.js) refreshes the latest FBI warning and the data status from the live JSON exports.
import React from "react";
import { t, makeFmt } from "../../dashboards/_lib/i18n.js";
import { Header, Footer, ImageSlot, Glossary, DataStatus, AREAS } from "../../dashboards/_lib/shell.jsx";

// Spanish gloss shown after the official FBI crime-type name, which stays in English (independent user test,
// 14 Dec 2026: "Investment" alone was unclear on the Spanish page). Only types with a gloss here get one.
const TYPE_ES = { "Investment": "Inversión", "Business Email Compromise": "Compromiso del correo electrónico empresarial" };

/** d: { ic3: {year, losses, unit}, top: {year, label, loss}, alert: {date, title, url}, status, states: [{state,state_name}], companies } */
export function Home({ lang, d, img, status }) {
  const f = makeFmt(lang);
  // one entry per state code: two territories (VI, UM) are published under two names by different sources
  const places = [...new Map(d.states.map((s) => [s.state, s])).values()];
  const radar = AREAS.find((a) => a.id === "radar");
  const T = (k, v) => t(k, v, lang);
  return (
    <>
      <a className="skip" href={`#main-${lang}`}>{T("common.skip")}</a>
      <Header slug="index" lang={lang} />
      <main id={`main-${lang}`} className="home-main">

        <section className="hero" aria-labelledby={`h1-${lang}`}>
          <div className="hero-text">
            <h1 id={`h1-${lang}`}>
              <span className="l1">{T("home.h1a")}</span>
              <span className="l2">{T("home.h1b")}</span>
            </h1>
            <p className="standfirst">{T("home.standfirst")}</p>
            <div className="actions">
              <a className="btn arrow" href="./scams.html">{T("home.ctaScams")}</a>
              <a className="btn ghost" href="./states.html">{T("home.ctaState")}</a>
              <a className="btn text" href="./help.html">{T("home.ctaHelp")}</a>
            </div>
          </div>
          <ImageSlot name="fs-hero-thread" lang={lang} manifest={img} className="bleed" eager sizes="(max-width: 960px) 100vw, 64vw" mobile="portrait" />
        </section>

        <section className="band wrap" aria-labelledby={`facts-${lang}`}>
          <div className="band-head reveal">
            <h2 id={`facts-${lang}`}>{T("home.factsTitle")}</h2>
            <p>{T("glossary.verified.def")}</p>
          </div>
          <ol className="facts">
            <li className="reveal">
              <span className="no" aria-hidden="true">01</span>
              <p className="big num"><a href="./scams.html">{f.usdBig(d.ic3.losses)}</a></p>
              <div className="body">
                <p className="txt">{T("home.fact1", { year: d.ic3.year })}</p>
                <p className="note2"><span>{T("home.fact1Note", { year: d.ic3.year })}</span><span className="src"><i aria-hidden="true" />{T("sources.ic3")} · {d.ic3.year}</span></p>
              </div>
            </li>
            <li className="reveal">
              <span className="no" aria-hidden="true">02</span>
              <p className="big words"><a href={`./scams.html`}><span lang="en">{d.top.label}</span>{lang === "es" && TYPE_ES[d.top.label] ? <> ({TYPE_ES[d.top.label]})</> : null}</a></p>
              <div className="body">
                <p className="txt">{T("home.fact2", { year: d.top.year, loss: f.usdBig(d.top.loss) })}</p>
                <p className="note2"><span>{T("home.fact2Note")}</span><span className="src"><i aria-hidden="true" />{T("sources.ic3")} · {d.top.year}</span></p>
              </div>
            </li>
            <li className="reveal">
              <span className="no" aria-hidden="true">03</span>
              <p className="big words long"><a href={d.alert.url} lang="en" data-live="alert-link">{d.alert.title}</a></p>
              <div className="body">
                <p className="txt">
                  {T("home.fact3", { date: "\u0000" }).split("\u0000")[0]}
                  <time dateTime={d.alert.date} data-live="alert-date">{f.date(d.alert.date)}</time>
                  {T("home.fact3", { date: "\u0000" }).split("\u0000")[1]}
                  {lang === "es" ? <> <span className="badge lang-en">{T("common.englishOnlyBadge")}</span></> : null}
                </p>
                <p className="note2"><span>{T("home.fact3Note")} <a href="./warnings.html">{T("nav.radar.warnings")}</a></span><span className="src"><i aria-hidden="true" />{T("sources.fbiWarnings")}</span></p>
              </div>
            </li>
          </ol>
        </section>

        <section className="band tight wrap" aria-labelledby={`areas-${lang}`}>
          <div className="band-head reveal">
            <h2 id={`areas-${lang}`}>{T("home.areasTitle")}</h2>
            <p>{T("home.radarText")}</p>
          </div>
          <div className="areas-home">
            <div className="area area-main reveal">
              <p className="kicker">{T("home.radarTitle")}</p>
              <h3>{T("nav.radar.lede")}</h3>
              <ul className="qlist">
                {radar.items.map((i) => <li key={i.slug}><a href={`./${i.slug}.html`}>{T(i.label)}</a></li>)}
              </ul>
            </div>
            <div className="area-side">
              <div className="area area-corp reveal">
                <p className="kicker">{T("home.corporateTitle")}</p>
                <h3>{T("nav.corporate.monitor")}</h3>
                <p>{T("home.corporateText", { n: f.int(d.companies) })}</p>
                <p><a className="btn text arrow" href="./corporate.html">{T("home.corporateLink")}</a></p>
              </div>
              <div className="area area-lab reveal">
                <p className="kicker">{T("home.researchTitle")}</p>
                <h3>{T("nav.research.lede")}</h3>
                <p>{T("home.researchText")}</p>
                <p><a className="btn text arrow" href="./research.html">{T("home.researchLink")}</a></p>
              </div>
            </div>
          </div>
        </section>

        <section className="band wrap" aria-labelledby={`state-${lang}`}>
          <div className="state-band">
            <div className="state-count reveal">
              <p className="n" aria-hidden="true">{f.int(places.length)}</p>
              <p className="l">{T("home.stateCount", { n: f.int(places.length) })}</p>
              <p className="c">{T("home.globeCaption")}</p>
            </div>
            <div className="reveal">
              <p className="kicker">{T("home.radarTitle")}</p>
              <h2 id={`state-${lang}`} style={{ fontSize: "clamp(30px, 3.2vw, 46px)" }}>{T("home.stateTitle")}</h2>
              <p className="standfirst">{T("home.stateText")}</p>
              <form className="state-form" action="./states.html" method="get">
                <label htmlFor={`st-${lang}`}>{T("states.pick")}</label>
                <select id={`st-${lang}`} name="~state" required defaultValue="">
                  <option value="" disabled>{T("states.pickPrompt")}</option>
                  {places.map((s) => <option key={s.state} value={s.state}>{s.state_name}</option>)}
                </select>
                <button type="submit" className="btn arrow">{T("home.stateGo")}</button>
              </form>
            </div>
          </div>
        </section>

        <section className="band wrap help-band" aria-labelledby={`helpb-${lang}`}>
          <div className="reveal">
            <ImageSlot name="fs-help-hands" lang={lang} manifest={img} className="bleed" sizes="(max-width: 1320px) 100vw, 1240px" />
          </div>
          <div className="copy reveal">
            <p className="kicker">{T("home.helpKicker")}</p>
            <h2 id={`helpb-${lang}`}>{T("home.helpTitle").split("*").map((x, i) => (i % 2 ? <em key={i}>{x}</em> : x))}</h2>
            <p>{T("home.helpText")}</p>
            <div className="actions"><a className="btn arrow" href="./help.html">{T("home.helpLink")}</a></div>
          </div>
        </section>

        <section className="band tight wrap">
          <div className="reveal"><Glossary lang={lang} /></div>
        </section>

        <section className="band tight wrap" aria-labelledby={`status-${lang}`} id={lang === "en" ? "status" : "status-es"}>
          <div className="band-head reveal">
            <h2 id={`status-${lang}`}>{T("home.statusTitle")}</h2>
            <p>{T("status.intro")}</p>
          </div>
          <div className="reveal"><DataStatus s={d.status} lang={lang} idSuffix={lang} /></div>
        </section>
      </main>
      <Footer lang={lang} status={status} />
    </>
  );
}

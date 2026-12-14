// Site shell shared by every page: header (three areas as question menus), language switch, footer,
// image slots for the original art, glossary and data-status table. Plain React with no Malloy runtime,
// so the static Home and Help pages render these same components at build time (site/static.mjs).
import React, { useEffect, useState } from "react";
import { t, getLang, setLang, onLang, makeFmt } from "./i18n.js";

/** The three areas, as questions. `slug` is the page file name (slug.html); `match` marks the current page. */
export const AREAS = [
  {
    id: "radar", title: "nav.radar.title", lede: "nav.radar.lede",
    items: [
      { slug: "scams", label: "nav.radar.scams" },
      { slug: "states", label: "nav.radar.states" },
      { slug: "warnings", label: "nav.radar.warnings" },
      { slug: "help", label: "nav.radar.help" },
    ],
  },
  {
    id: "corporate", title: "nav.corporate.title", lede: "nav.corporate.lede",
    items: [
      { slug: "corporate", label: "nav.corporate.monitor" },
      { slug: "compare", label: "nav.corporate.compare" },
      { slug: "case-studies", label: "nav.corporate.actions", hash: "actions" },
    ],
  },
  {
    id: "research", title: "nav.research.title", lede: "nav.research.lede",
    items: [
      { slug: "research", label: "nav.research.lab" },
      { slug: "trends", label: "nav.research.trends" },
      { slug: "case-studies", label: "nav.research.cases" },
      { slug: "methods", label: "nav.research.methods" },
    ],
  },
];
/** Which area a page belongs to (for the header's current-area mark and the English-only notice). */
export const AREA_OF = Object.fromEntries(AREAS.flatMap((a) => a.items.map((i) => [i.slug, a.id])));
Object.assign(AREA_OF, { "case-studies": "research", index: "home" });

export const REPO = "https://github.com/isabelsm20f-create/fraudsignal";
const href = (slug, hash) => `./${slug === "index" ? "" : slug + ".html"}${hash ? "#" + hash : ""}`;

/** Re-render on language change. */
export function useLang() {
  const [lang, set] = useState(getLang());
  useEffect(() => onLang(set), []);
  return lang;
}

export function LangSwitch({ lang, idSuffix = "" }) {
  return (
    <div className="lang" role="group" aria-label={t("common.language", null, lang)} id={idSuffix ? `lang-${idSuffix}` : undefined}>
      <button type="button" lang="en" aria-pressed={lang === "en"} data-set-lang="en" onClick={() => setLang("en")}>
        <span aria-hidden="true">EN</span><span className="sr-only">English</span>
      </button>
      <span className="sep" aria-hidden="true">|</span>
      <button type="button" lang="es" aria-pressed={lang === "es"} data-set-lang="es" onClick={() => setLang("es")}>
        <span aria-hidden="true">ES</span><span className="sr-only">Español</span>
      </button>
    </div>
  );
}

export function Header({ slug, lang }) {
  const area = AREA_OF[slug];
  return (
    <header className="site-header">
      <div className="wrap bar">
        <a className="wordmark" href="./" aria-label="FraudSignal">Fraud<em>Signal</em></a>
        <nav className="areas" aria-label={t("nav.label", null, lang)}>
          {AREAS.map((a) => (
            <details className={`menu${area === a.id ? " current" : ""}`} key={a.id} data-menu>
              <summary>{t(a.title, null, lang)}</summary>
              <div className="panel">
                <p className="lede">{t(a.lede, null, lang)}</p>
                <ul>
                  {a.items.map((i) => (
                    <li key={i.slug + (i.hash || "")}>
                      <a href={href(i.slug, i.hash)} aria-current={i.slug === slug && !i.hash ? "page" : undefined}>{t(i.label, null, lang)}</a>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          ))}
        </nav>
        <div className="bar-end">
          <a className="help-link" href="./help.html" aria-current={slug === "help" ? "page" : undefined}>{t("common.getHelp", null, lang)}</a>
          <LangSwitch lang={lang} />
          <details className="nav-toggle" data-menu>
            <summary>{t("common.menu", null, lang)}</summary>
          </details>
        </div>
      </div>
    </header>
  );
}


/** Footer. The attribution lines are fixed (not translated) by the project's rules. */
/** Build-time data status (site/head.mjs statusData), inlined in every page as window.__FS_STATUS__. */
const siteStatus = () => (typeof window !== "undefined" && window.__FS_STATUS__) || null;
function FooterStatus({ lang, status }) {
  const s = status || siteStatus();
  if (!s || !s.cfpb) return null;
  const f = makeFmt(lang);
  return (
    <p className="data-status">
      {t("footer.statusLine", { updated: f.date(s.cfpb.updated), min: f.date(s.cfpb.min), max: f.date(s.cfpb.max), last: f.month(s.cfpb.last) }, lang)}{" "}
      {s.alerts ? t("footer.radarLine", { alerts: f.date(s.alerts) }, lang) + " " : null}
      <a href="./update_history.json">{t("footer.history", null, lang)}</a>
    </p>
  );
}

export function Footer({ lang, children, status }) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="cols">
          <div>
            <a className="wordmark" href="./">Fraud<em>Signal</em></a>
            <p className="attr" lang="en">
              <span className="who">Independent research project by Isabel Sanz Möller</span><br />
              MS Business Analytics — Gonzaga University
            </p>
            <p>{t("footer.disclaimer", null, lang)}</p>
          </div>
          <div>
            <p>{t("footer.sources", null, lang)}</p>
            <FooterStatus lang={lang} status={status} />
            <p>{t("footer.independent", null, lang)}</p>
            {children}
          </div>
          <div>
            <ul>
              <li><a href="./help.html">{t("common.getHelp", null, lang)}</a></li>
              <li><a href="./methods.html">{t("footer.methods", null, lang)}</a></li>
              <li><a href="./#status">{t("footer.status", null, lang)}</a></li>
              <li><a href="./methods.html#privacy">{t("footer.privacy", null, lang)}</a></li>
              <li><a href={REPO}>{t("footer.github", null, lang)}</a></li>
            </ul>
            <div style={{ marginTop: 14 }}><LangSwitch lang={lang} /></div>
          </div>
        </div>
        <p className="credit">{t("footer.imageCredit", null, lang)}</p>
      </div>
    </footer>
  );
}

// ---------------------------------------------------------------- images

/** Image manifest written by site/images.py at build time (inlined by the page as window.__FS_IMG__). */
const imgManifest = () => (typeof window !== "undefined" && window.__FS_IMG__) || {};

/** A slot for one of the original images. Until the image file exists, an intentional placeholder of the same
    proportions is shown: an ivory field crossed by a single red thread (never stock or generated imagery).
    name: base name (e.g. "fs-hero-thread"); variant: optional art-directed crop ("portrait" for mobile).
    manifest can be passed in (static pages) or read from window.__FS_IMG__ (React pages). */
export function ImageSlot({ name, lang, className = "", sizes = "100vw", eager = false, manifest, contain = false, label = true, mobile }) {
  const m = (manifest || imgManifest())[name];
  const alt = m ? (lang === "es" ? m.alt_es : m.alt_en) : "";
  const cls = `img-slot${contain ? " contain" : ""} ${className}`.trim();
  if (m && m.available) {
    const srcset = (fmt, variant) => (m.files[variant] || []).filter((f) => f.fmt === fmt).map((f) => `./${f.path} ${f.w}w`).join(", ");
    const fallback = (m.files.default || []).filter((f) => f.fmt === m.fallback).slice(-2)[0];
    const mob = mobile && m.files[mobile] ? mobile : null;
    const pos = m.focus ? `${Math.round(m.focus[0] * 100)}% ${Math.round(m.focus[1] * 100)}%` : undefined;
    return (
      <figure className={cls} data-img={name} style={pos ? { "--pos": pos } : undefined}
        data-ratio={m.width && m.height ? (m.width / m.height).toFixed(4) : undefined}
        data-thread-exit={m.thread ? m.thread.join(",") : undefined}>
        <picture>
          {mob && <source media="(max-width: 960px)" type="image/webp" srcSet={srcset("webp", mob)} sizes="100vw" />}
          <source type="image/webp" srcSet={srcset("webp", "default")} sizes={sizes} />
          <img src={fallback ? `./${fallback.path}` : ""} srcSet={srcset(m.fallback, "default")} sizes={sizes} alt={alt}
            width={m.width} height={m.height} loading={eager ? "eager" : "lazy"} decoding="async" fetchPriority={eager ? "high" : undefined} />
        </picture>
      </figure>
    );
  }
  // placeholder: decorative (aria-hidden); the label names the file expected, for the review stage
  return (
    <div className={`${cls} is-placeholder`} data-img={name} aria-hidden="true">
      <span className="ph">
        <svg viewBox="0 0 400 300" preserveAspectRatio="none" focusable="false">
          <path d="M-10 220 C 80 200, 120 120, 210 140 S 330 210, 410 90" fill="none" stroke="#A6534C" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
        </svg>
      </span>
      {label && <span className="ph-label">{name}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- glossary and data status

const GLOSSARY = ["complaint", "victim", "report", "loss", "verified"];
export function Glossary({ lang, title = true }) {
  return (
    <section aria-labelledby={`gl-h-${lang}`}>
      {title && <h2 id={`gl-h-${lang}`} style={{ marginBottom: 18 }}>{t("glossary.title", null, lang)}</h2>}
      <dl className="glossary">
        {GLOSSARY.map((k) => (
          <div key={k} className={k === "verified" ? "strong" : undefined}>
            <dt>{t(`glossary.${k}.term`, null, lang)}</dt>
            <dd>{t(`glossary.${k}.def`, null, lang)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Data status: coverage, frequency and last successful update per source.
    s: { warnings: {first,last,checked}, ic3: {first,last,checked}, ftc: {first,last}, cfpb: {last,updated} } */
export function DataStatus({ s, lang, idSuffix = "" }) {
  const f = makeFmt(lang);
  const rows = [
    { k: "warnings", cov: t("status.warningsCoverage", { first: f.dateShort(s.warnings.first), last: f.dateShort(s.warnings.last) }, lang), freq: t("status.warningsFreq", null, lang), ok: s.warnings.checked },
    { k: "ic3", cov: t("status.ic3Coverage", { first: s.ic3.first, last: s.ic3.last }, lang), freq: t("status.ic3Freq", null, lang), ok: s.ic3.checked },
    { k: "ftc", cov: t("status.ftcCoverage", { first: s.ftc.first, last: s.ftc.last }, lang), freq: t("status.ftcFreq", null, lang), ok: null },
    { k: "cfpb", cov: t("status.cfpbCoverage", { last: f.month(s.cfpb.last) }, lang), freq: t("status.cfpbFreq", null, lang), ok: s.cfpb.updated },
  ];
  return (
    <table className="dstatus" data-status-table={idSuffix || undefined}>
      <caption className="sr-only">{t("status.title", null, lang)}</caption>
      <thead><tr><th scope="col">{t("common.source", null, lang)}</th><th scope="col">{t("status.coverage", null, lang)}</th><th scope="col">{t("status.updated", null, lang)}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.k} data-status-row={r.k}>
            <th scope="row">{t(`status.${r.k}`, null, lang)}</th>
            <td data-cov>{r.cov}</td>
            <td>{r.freq}{r.ok ? <span className="ok" data-ok>{t("status.lastSuccess", { date: f.date(r.ok) }, lang)}</span> : null}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Source and unit label carried by every number ("FBI IC3 · complaints · 2025"). */
export function SourceTag({ parts }) {
  return <span className="src"><i aria-hidden="true" />{parts.filter(Boolean).join(" · ")}</span>;
}

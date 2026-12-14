// Fraud Radar · Warnings: the FBI's public service announcements, newest first, searchable.
// The list comes from radar/alerts_latest.json (written and validated by the daily Radar run), read when the page
// opens, so it is current between full site rebuilds. If that file cannot be read or fails the checks below,
// the page falls back to the build-time Malloy result (warn_recent) and says so.
import React, { useEffect, useMemo, useState } from "react";
import { useUrlState } from "@malloyyo/dashboard";
import { Page, More, DataTable, QueryView, useQ, useLang, t, makeFmt } from "./_lib/layout.jsx";
import { RadarHead, Select } from "./_lib/radar.jsx";
import { SourceTag } from "./_lib/shell.jsx";

const PAGE = 30;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const okItem = (i) => i && typeof i.title === "string" && i.title.trim() && ISO.test(i.date || "") && /^https:\/\/www\.ic3\.gov\//.test(i.url || "");
const iso = (v) => (v == null ? "" : String(v).slice(0, 10));

/** Read the live export; resolves to { items, checked, total, first } or null. */
function useLiveAlerts() {
  const [state, set] = useState({ status: "loading", data: null });
  useEffect(() => {
    let off = false;
    fetch("./radar/alerts_latest.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        const items = Array.isArray(d && d.items) ? d.items.filter((i) => okItem(i) && i.source === "fbi_ic3_psa") : [];
        if (off) return;
        if (!items.length) throw new Error("empty");
        items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        set({ status: "ok", data: { items, checked: d.checked || d.generated, first: d.first_date || items[items.length - 1].date } });
      })
      .catch(() => { if (!off) set({ status: "failed", data: null }); });
    return () => { off = true; };
  }, []);
  return state;
}

export default function Dashboard() {
  const lang = useLang();
  const f = makeFmt(lang);
  const live = useLiveAlerts();
  const fallback = useQ("warn_recent").rows;
  const byYear = useQ("warn_by_year").rows.slice().sort((a, b) => b.published_year - a.published_year);
  const [q, setQ] = useUrlState("q", "");
  const [yr, setYr] = useUrlState("year", "");
  const [n, setN] = useState(PAGE);

  const usingLive = live.status === "ok";
  const all = usingLive
    ? live.data.items
    : fallback.map((r) => ({ date: iso(r.published), title: r.title, url: r.url, lang: r.lang || "en" })).filter(okItem);
  const years = [...new Set(all.map((i) => i.date.slice(0, 4)))].sort((a, b) => b.localeCompare(a));
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = useMemo(() => all.filter((i) => (!yr || i.date.startsWith(yr)) && terms.every((w) => i.title.toLowerCase().includes(w))), [all, yr, q]);
  useEffect(() => setN(PAGE), [q, yr]);
  const first = usingLive ? live.data.first : byYear.length ? iso(byYear[byYear.length - 1].latest).slice(0, 4) : "";
  const total = usingLive ? live.data.items.length : byYear.reduce((a, r) => a + r.warnings, 0);
  const filtering = !!(q || yr);
  const enBadge = lang === "es" ? <span className="badge lang-en" lang="es">{t("common.englishOnlyBadge")}</span> : null;

  return (
    <Page
      slug="warnings"
      meta="warnings"
      head={
        <RadarHead kicker={t("warnings.kicker")} title={t("warnings.title")} standfirst={t("warnings.standfirst")}>
          <p className="answer-note" style={{ marginTop: 18 }} aria-live="polite">
            {live.status === "loading" ? t("common.loading")
              : t("warnings.count", { n: f.int(total), first: usingLive ? f.date(first) : first })}
            {usingLive && live.data.checked ? <> · {t("warnings.checked", { date: f.date(live.data.checked) })}</> : null}
          </p>
        </RadarHead>
      }
      filterBar={
        <>
          <div className="field">
            <label htmlFor="f-q">{t("warnings.search")}</label>
            <input id="f-q" type="search" value={q} placeholder={t("warnings.searchPlaceholder")} onChange={(e) => setQ(e.target.value)} lang="en" />
          </div>
          <Select id="f-y" label={t("warnings.yearFilter")} value={yr} onChange={setYr}
            options={[{ value: "", label: t("warnings.allYears") }, ...years.map((y) => ({ value: y, label: y }))]} />
          {filtering && <button type="button" className="reset" onClick={() => { setQ(""); setYr(""); }}>{lang === "es" ? "Borrar filtros" : "Clear filters"}</button>}
        </>
      }
    >
      <div style={{ height: 36 }} />
      {live.status === "failed" && <p className="note caution" role="status">{t("warnings.loadError")}</p>}
      <div className="grid-2-1">
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
            <SourceTag parts={[t("sources.fbiWarnings")]} />
            <span className="small muted" aria-live="polite">{filtering ? t("warnings.shown", { n: f.int(shown.length), total: f.int(all.length) }) : ""}</span>
          </div>
          {shown.length ? (
            <ol className="warn-list">
              {shown.slice(0, n).map((i, k) => (
                <li key={i.url} className={!filtering && k === 0 ? "lead" : undefined}>
                  <time dateTime={i.date}>{!filtering && k === 0 ? <><b style={{ display: "block", color: "#8F433D", fontWeight: 600, fontSize: 12, letterSpacing: ".1em", textTransform: "uppercase" }}>{t("warnings.latest")}</b></> : null}{f.date(i.date)}</time>
                  <div>
                    <a href={i.url} lang={i.lang || "en"}>{i.title}</a>
                    <div className="meta"><span>ic3.gov</span>{enBadge}</div>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="empty">{live.status === "loading" && !all.length ? t("common.loading") : t("warnings.none")}</p>}
          {shown.length > n && (
            <p style={{ marginTop: 18 }}><button type="button" className="btn ghost" onClick={() => setN((x) => x + PAGE)}>{t("warnings.showMore")}</button></p>
          )}
        </div>
        <aside>
          <h2 style={{ fontSize: 24 }}>{lang === "es" ? "Otras fuentes de alertas" : "Other alert sources"}</h2>
          <p className="soft">{t("warnings.others")}</p>
          <ul className="links-list">
            <li><a href={lang === "es" ? "https://consumidor.ftc.gov/alertas-para-consumidores" : "https://consumer.ftc.gov/consumer-alerts"}>{t("warnings.ftcAlerts")}</a></li>
            <li><a href="https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins">{t("warnings.secAlerts")}</a>{lang === "es" ? " (en inglés)" : ""}</li>
          </ul>
          <More title={lang === "es" ? "Advertencias del FBI por año" : "FBI warnings per year"}>
            <DataTable
              caption={t("sources.fbiWarnings")}
              columns={[
                { key: "y", label: t("common.year"), render: (r) => r.published_year },
                { key: "n", label: lang === "es" ? "Advertencias" : "Warnings", numeric: true, render: (r) => f.int(r.warnings) },
              ]}
              rows={byYear}
              maxHeight={360}
            />
            <QueryView names={["warn_by_year"]} />
          </More>
          <More title={lang === "es" ? "Cómo se actualiza esta lista" : "How this list is updated"}>
            <div className="prose small">
              <p>{lang === "es"
                ? "Cada día, una tarea automática lee la lista de anuncios del sitio ic3.gov del FBI, comprueba cada entrada (fecha, título y enlace al sitio del FBI) y publica la lista validada. Esta página lee esa lista al abrirse. Los títulos son los del FBI, en inglés."
                : "Each day an automated job reads the list of announcements on the FBI's ic3.gov, checks every entry (date, title and a link to the FBI's site) and publishes the validated list. This page reads that list when it opens. Titles are the FBI's own."}</p>
              {!usingLive && live.status !== "loading" && <p>{lang === "es" ? "Ahora se muestra la copia incluida en la última versión del sitio." : "The copy included in the latest site build is shown instead."}</p>}
            </div>
            <QueryView names={["warn_recent"]} />
          </More>
        </aside>
      </div>
    </Page>
  );
}

// Browser script for the static Home and Help pages (bundled by site/static.mjs; no React, no Malloy runtime).
//  - language switch: both languages are in the page; <html data-lang> chooses which one shows
//  - menus, fade-ins and the red thread (shared with the React pages: dashboards/_lib/behaviour.js)
//  - the latest FBI warning and the data status, refreshed from the live validated exports, so the home page
//    does not go stale between full site rebuilds
import { initShell, initReveal, initThread, initDrift } from "../../dashboards/_lib/behaviour.js";

const KEY = "fs-lang";
const html = document.documentElement;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function setLang(lang) {
  if (lang !== "en" && lang !== "es") return;
  try { localStorage.setItem(KEY, lang); } catch { /* private mode */ }
  html.lang = lang;
  html.dataset.lang = lang;
  const u = new URL(location.href);
  if (u.searchParams.has("lang")) { u.searchParams.set("lang", lang); history.replaceState(null, "", u); }
  document.querySelectorAll("[data-set-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.setLang === lang)));
  const title = document.querySelector(`meta[name="fs-title-${lang}"]`);
  if (title) document.title = title.content;
  document.querySelectorAll(`[data-lang-block="${lang}"] .reveal`).forEach((el) => el.classList.add("in"));
  layoutThread();
}

const fmtDate = (iso, lang) => new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
const blockLang = (el) => (el.closest("[data-lang-block]") || {}).dataset?.langBlock || "en";

async function getJSON(path) {
  const r = await fetch(path, { cache: "no-cache" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Latest FBI warning: replace the build-time one only with a newer, valid entry. */
async function liveAlert() {
  const links = [...document.querySelectorAll('[data-live="alert-link"]')];
  if (!links.length) return;
  try {
    const d = await getJSON("./radar/alerts_latest.json");
    const ok = (Array.isArray(d.items) ? d.items : []).filter((i) => i && i.source === "fbi_ic3_psa" && ISO.test(i.date || "")
      && typeof i.title === "string" && i.title.trim() && /^https:\/\/www\.ic3\.gov\//.test(i.url || ""));
    if (!ok.length) return;
    ok.sort((a, b) => (a.date < b.date ? 1 : -1));
    const top = ok[0];
    const shown = document.querySelector('[data-live="alert-date"]')?.getAttribute("datetime") || "";
    if (top.date > shown) {
      links.forEach((a) => { a.href = top.url; a.textContent = top.title; });
      document.querySelectorAll('[data-live="alert-date"]').forEach((t) => { t.setAttribute("datetime", top.date); t.textContent = fmtDate(top.date, blockLang(t)); });
    }
    document.querySelectorAll('[data-status-row="warnings"] [data-cov]').forEach((td) => {
      const lang = blockLang(td);
      const first = d.first_date && ISO.test(d.first_date) ? d.first_date : ok[ok.length - 1].date;
      const short = (iso) => new Intl.DateTimeFormat(lang === "es" ? "es-US" : "en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
      td.textContent = lang === "es" ? `${short(first)} a ${short(top.date)}` : `${short(first)} to ${short(top.date)}`;
    });
    if (d.checked) setChecked("warnings", d.checked);
  } catch { /* keep the build-time values */ }
}

function setChecked(row, when) {
  const iso = String(when).slice(0, 10);
  if (!ISO.test(iso)) return;
  document.querySelectorAll(`[data-status-row="${row}"] td:last-child`).forEach((td) => {
    const lang = blockLang(td);
    let span = td.querySelector("[data-ok]");
    if (!span) { span = document.createElement("span"); span.className = "ok"; span.dataset.ok = ""; td.appendChild(span); }
    span.textContent = (lang === "es" ? "Última actualización correcta: " : "Last successful update ") + fmtDate(iso, lang);
  });
}

async function liveStatus() {
  if (!document.querySelector("[data-status-row]")) return;
  try {
    const s = await getJSON("./radar/radar_status.json");
    const a = s.annual || {};
    const audits = Object.values(a.ic3_page_audits || {}).map((x) => x && x.checked).filter(Boolean).sort();
    const ic3 = a.offline ? audits[audits.length - 1] : a.run_at;   // an offline rebuild is not a check of the FBI's site
    if (ic3) setChecked("ic3", ic3);
  } catch { /* keep */ }
  try {
    const c = await getJSON("./cfpb_snapshot.json");
    if (c.processed_at_utc) setChecked("cfpb", c.processed_at_utc);
  } catch { /* keep */ }
}

let thread = null;
function layoutThread() {
  const block = document.querySelector(`[data-lang-block="${html.dataset.lang || "en"}"]`);
  const svg = block && block.querySelector("[data-thread]");
  if (svg && svg !== thread) { thread = svg; initThread(svg); }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-set-lang]");
  if (b) { e.preventDefault(); setLang(b.dataset.setLang); }
});
initShell();
document.querySelectorAll("[data-set-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.setLang === (html.dataset.lang || "en"))));
initReveal();
layoutThread();
// slow parallax on the photographs (none under reduced motion; placeholders stay still)
document.querySelectorAll(".area .img-slot.bleed:not(.is-placeholder), .help-band .img-slot.bleed:not(.is-placeholder)").forEach((el) => initDrift(el, 18));
liveAlert();
liveStatus();

// "#status" names the English block's section; in Spanish, go to the Spanish one
function statusHash() {
  if (location.hash === "#status" && html.dataset.lang === "es") document.getElementById("status-es")?.scrollIntoView();
}
window.addEventListener("hashchange", statusHash);
statusHash();

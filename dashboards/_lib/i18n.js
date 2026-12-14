// English / Spanish support shared by every page (React dashboards and the static Home and Help pages).
//
// * Interface text lives in i18n/en.json and i18n/es.json (one place, same keys). Data labels (scam families,
//   FTC categories, age bands, contact and payment methods) live in reference/radar/labels_i18n.csv and reach
//   the pages through the Malloy model, so a chart's labels arrive already translated.
// * Language choice, in order: ?lang= in the address (shareable, and saved) > saved preference
//   (localStorage "fs-lang") > browser language > English.
// * Numbers and dates use Intl with en-US or es-US (U.S. Spanish: 1,234.5 and "5 de diciembre de 2026").
// * A missing Spanish string falls back to English; tests/test_i18n.mjs makes sure none is missing.
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";

export const DICTS = { en, es };
export const LANGS = ["en", "es"];
const KEY = "fs-lang";
const hasWindow = typeof window !== "undefined";

function fromUrl() {
  if (!hasWindow) return null;
  const v = new URLSearchParams(window.location.search).get("lang");
  return LANGS.includes(v) ? v : null;
}
function saved() {
  try { const v = hasWindow && window.localStorage.getItem(KEY); return LANGS.includes(v) ? v : null; } catch { return null; }
}
function browser() {
  if (!hasWindow || !window.navigator) return null;
  const l = (window.navigator.languages && window.navigator.languages[0]) || window.navigator.language || "";
  return /^es\b/i.test(l) ? "es" : null;
}

export function detectLang() {
  const u = fromUrl();
  if (u) { try { window.localStorage.setItem(KEY, u); } catch { /* private mode */ } return u; }
  return saved() || browser() || "en";
}

let current = hasWindow && window.__FS_LANG__ ? window.__FS_LANG__ : hasWindow ? detectLang() : "en";
const subs = new Set();

export const getLang = () => current;

/** Change the language: saved, reflected in <html lang>, in the address (only when it differs from the saved
    choice is a parameter needed, so plain links stay clean) and broadcast to every subscriber. */
export function setLang(lang) {
  if (!LANGS.includes(lang) || lang === current) return;
  current = lang;
  if (hasWindow) {
    try { window.localStorage.setItem(KEY, lang); } catch { /* private mode */ }
    document.documentElement.lang = lang;
    document.documentElement.dataset.lang = lang;
    const u = new URL(window.location.href);
    if (u.searchParams.has("lang")) { u.searchParams.set("lang", lang); window.history.replaceState(null, "", u); }
    window.dispatchEvent(new CustomEvent("fs:lang", { detail: lang }));
  }
  subs.forEach((f) => f(lang));
}
export function onLang(f) { subs.add(f); return () => subs.delete(f); }

function lookup(dict, key) {
  return key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
}

/** Translate a key ("home.h1a"); {name} placeholders are filled from vars (already formatted strings or numbers). */
export function t(key, vars, lang = current) {
  let s = lookup(DICTS[lang], key);
  if (s == null || s === "") s = lang !== "en" ? lookup(en, key) : undefined;
  if (s == null) return key;
  if (typeof s !== "string") return s;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m)) : s;
}

/** A data value's display label (labels.<kind> in the dictionaries: CFPB fraud types, products, channels,
    peer groups, enforcement-action fields, classification rules...). Unknown values are shown as published. */
export function label(kind, value, lang = current) {
  if (value == null || value === "") return value;
  const d = lookup(DICTS[lang], `labels.${kind}`);
  const s = d && d[value];
  if (s != null && s !== "") return s;
  const e = lookup(en, `labels.${kind}`);
  return (e && e[value]) || value;
}

export const localeOf = (lang = current) => (lang === "es" ? "es-US" : "en-US");

// ---------------------------------------------------------------- formatting (missing values never become 0)
const cache = new Map();
function nf(lang, opts) {
  const k = lang + JSON.stringify(opts);
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat(localeOf(lang), opts));
  return cache.get(k);
}
const ok = (v) => v != null && v !== "" && isFinite(v);
export const DASH = "–";

export function makeFmt(lang = current) {
  return {
    int: (v) => (ok(v) ? nf(lang, { maximumFractionDigits: 0 }).format(v) : DASH),
    one: (v) => (ok(v) ? nf(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v) : DASH),
    pct: (v, d = 0) => (ok(v) ? nf(lang, { style: "percent", minimumFractionDigits: d, maximumFractionDigits: d }).format(v) : DASH),
    /** Whole dollars: $1,650 */
    usd: (v) => (ok(v) ? nf(lang, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v) : DASH),
    /** Large amounts in words: $18.9 billion / 18.9 mil millones de dólares */
    usdBig: (v) => {
      if (!ok(v)) return DASH;
      const a = Math.abs(v);
      const one = (x) => nf(lang, { maximumFractionDigits: x >= 100 ? 0 : 1 }).format(x);
      if (lang === "es") {
        if (a >= 1e9) return `${one(v / 1e9)} mil millones de dólares`;
        if (a >= 1e6) return `${one(v / 1e6)} millones de dólares`;
        return nf(lang, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v);
      }
      if (a >= 1e9) return `$${one(v / 1e9)} billion`;
      if (a >= 1e6) return `$${one(v / 1e6)} million`;
      return nf(lang, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v);
    },
    /** Short axis/table form: $18.9B, $512M, $41K (es: 18.9 mil M US$ would be unusual; U.S. Spanish media use the same letters) */
    usdShort: (v) => {
      if (!ok(v)) return DASH;
      const a = Math.abs(v);
      const f = (x, s) => `$${nf(lang, { maximumFractionDigits: x >= 100 ? 0 : 1 }).format(x)}${s}`;
      if (a >= 1e9) return f(v / 1e9, lang === "es" ? " mil M" : "B");
      if (a >= 1e6) return f(v / 1e6, lang === "es" ? " M" : "M");
      if (a >= 1e3) return f(v / 1e3, lang === "es" ? " mil" : "K");
      return f(v, "");
    },
    compact: (v) => (ok(v) ? nf(lang, { notation: "compact", maximumFractionDigits: 1 }).format(v) : DASH),
    date: (v) => {
      const d = toDate(v);
      return d ? new Intl.DateTimeFormat(localeOf(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d) : DASH;
    },
    dateShort: (v) => {
      const d = toDate(v);
      return d ? new Intl.DateTimeFormat(localeOf(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d) : DASH;
    },
    month: (v) => {
      const d = toDate(v);
      return d ? new Intl.DateTimeFormat(localeOf(lang), { month: "long", year: "numeric", timeZone: "UTC" }).format(d) : DASH;
    },
    monthShort: (v) => {
      const d = toDate(v);
      return d ? new Intl.DateTimeFormat(localeOf(lang), { month: "short", year: "numeric", timeZone: "UTC" }).format(d) : DASH;
    },
  };
}

function toDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v;
  const s = String(v);
  const d = new Date(s.length === 10 ? s + "T00:00:00Z" : s);
  return isNaN(d) ? null : d;
}

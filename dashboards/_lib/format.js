// Number and date formatting. Malloy returns dates as ISO strings ("2026-10-01T00:00:00.000Z").
// Every formatter follows the page language at the moment it is called (en-US or es-US), so a page that
// re-renders after the language switch shows its dates and numbers in the new language.
import { getLang } from "./i18n.js";

const loc = () => (getLang() === "es" ? "es-US" : "en-US");
const _dtf = new Map();
const dtf = (opts) => { const k = loc() + JSON.stringify(opts); if (!_dtf.has(k)) _dtf.set(k, new Intl.DateTimeFormat(loc(), { timeZone: "UTC", ...opts })); return _dtf.get(k); };
const _nf = new Map();
const nfmt = (opts) => { const k = loc() + JSON.stringify(opts); if (!_nf.has(k)) _nf.set(k, new Intl.NumberFormat(loc(), opts)); return _nf.get(k); };
const monShort = (d) => dtf({ month: "short" }).format(d);

/** ISO string / Date -> Date at UTC midnight (month data never needs local time). */
export function toDate(v) {
  if (v == null) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  const d = new Date(s.length === 10 ? s + "T00:00:00Z" : s);
  return isNaN(d) ? null : d;
}
export const monthKey = (v) => { const d = toDate(v); return d ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}` : ""; };
/** "Sep 2026" / "sept 2026" */
export const fmtMonth = (v) => { const d = toDate(v); return d ? dtf({ month: "short", year: "numeric" }).format(d) : "–"; };
/** "September 2026" / "septiembre de 2026" */
export const fmtMonthLong = (v) => { const d = toDate(v); return d ? dtf({ month: "long", year: "numeric" }).format(d) : "–"; };
/** "December 5, 2026" / "5 de diciembre de 2026" */
export const fmtDate = (v) => { const d = toDate(v); return d ? dtf({ day: "numeric", month: "long", year: "numeric" }).format(d) : "–"; };
/** "Dec 5, 2026" / "5 dic 2026" */
export const fmtDateShort = (v) => { const d = toDate(v); return d ? dtf({ day: "numeric", month: "short", year: "numeric" }).format(d) : "–"; };
export const addMonths = (v, n) => { const d = toDate(v); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); };
/** "Nov 2025 – Oct 2026" for the 12 months ending at `last`. */
export const window12 = (last, offset = 0) => `${fmtMonth(addMonths(last, -11 - offset))} – ${fmtMonth(addMonths(last, -offset))}`;

export const fmtInt = (v) => (v == null || !isFinite(v) ? "–" : nfmt({ maximumFractionDigits: 0 }).format(v));
export const fmt1 = (v) => (v == null || !isFinite(v) ? "–" : nfmt({ minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v));
export const fmtFixed = (v, d = 2) => (v == null || !isFinite(v) ? "–" : Number(v).toFixed(d).replace("-", "−"));
export const fmtPct = (v, d = 1) => (v == null || !isFinite(v) ? "–" : `${(v * 100).toFixed(d)}%`);
/** Signed percentage change, e.g. +31.0% / −6.8%. */
export const fmtChange = (v, d = 1) => { if (v == null || !isFinite(v)) return "–"; const p = +(v * 100).toFixed(d); return p === 0 ? `${(0).toFixed(d)}%` : `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(d)}%`; };
/** Signed z-score with a true minus sign. */
export const fmtZ = (v) => { if (v == null || !isFinite(v)) return "–"; const r = Math.round(v * 10) / 10; return r === 0 ? "0.0" : `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(1)}`; };
/** Compact axis tick: 0, 500, 1,000, 10K. */
export const fmtTick = (v) => (Math.abs(v) >= 10000 ? `${fmtInt(v / 1000)}${getLang() === "es" ? " mil" : "K"}` : fmtInt(v));
export const fmtTickPct = (v) => `${Math.round(v * 100)}%`;
export { monShort };

/** Short company names for running text (keys are issuer_id). */
export const SHORT_NAME = {
  JPM: "JPMorgan Chase", BAC: "Bank of America", WFC: "Wells Fargo", C: "Citigroup", COF: "Capital One",
  USB: "U.S. Bancorp", SYF: "Synchrony", AXP: "American Express", ALLY: "Ally Financial",
  PYPL: "PayPal", XYZ: "Block (Cash App)", CHYM: "Chime", COIN: "Coinbase", EWS: "Early Warning Services (Zelle)",
};

/** Label for the months `startBack`..`endBack` before `last` (0 = last): "Aug–Oct 2026", "Nov 2025 – Oct 2026", "Oct 2026". */
export function rangeLabel(last, startBack, endBack = 0) {
  const a = addMonths(last, -startBack), b = addMonths(last, -endBack);
  if (+a === +b) return fmtMonth(a);
  if (a.getUTCFullYear() === b.getUTCFullYear()) return `${monShort(a)}–${monShort(b)} ${b.getUTCFullYear()}`;
  return `${fmtMonth(a)} – ${fmtMonth(b)}`;
}
/** Plain-language change: "up 49%", "down 12%", "unchanged" (Spanish: "sube 49%", "baja 12%", "sin cambios"). */
export const fmtUpDown = (v, d = 0) => {
  if (v == null || !isFinite(v)) return "–";
  const es = getLang() === "es";
  if (Math.abs(v) < 0.005) return es ? "sin cambios" : "unchanged";
  return `${v > 0 ? (es ? "sube" : "up") : (es ? "baja" : "down")} ${Math.abs(v * 100).toFixed(d)}%`;
};

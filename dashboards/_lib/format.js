// Number and date formatting. Malloy returns dates as ISO strings ("2026-10-01T00:00:00.000Z").

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** ISO string / Date -> Date at UTC midnight (month data never needs local time). */
export function toDate(v) {
  if (v == null) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  const d = new Date(s.length === 10 ? s + "T00:00:00Z" : s);
  return isNaN(d) ? null : d;
}
export const monthKey = (v) => { const d = toDate(v); return d ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}` : ""; };
export const fmtMonth = (v) => { const d = toDate(v); return d ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "–"; };
export const fmtMonthLong = (v) => { const d = toDate(v); return d ? `${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "–"; };
export const fmtDate = (v) => { const d = toDate(v); return d ? `${d.getUTCDate()} ${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "–"; };
export const fmtDateShort = (v) => { const d = toDate(v); return d ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "–"; };
export const addMonths = (v, n) => { const d = toDate(v); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); };
/** "Nov 2025 – Oct 2026" for the 12 months ending at `last`. */
export const window12 = (last, offset = 0) => `${fmtMonth(addMonths(last, -11 - offset))} – ${fmtMonth(addMonths(last, -offset))}`;

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmtInt = (v) => (v == null || !isFinite(v) ? "–" : nf0.format(v));
export const fmt1 = (v) => (v == null || !isFinite(v) ? "–" : nf1.format(v));
export const fmtFixed = (v, d = 2) => (v == null || !isFinite(v) ? "–" : Number(v).toFixed(d).replace("-", "−"));
export const fmtPct = (v, d = 1) => (v == null || !isFinite(v) ? "–" : `${(v * 100).toFixed(d)}%`);
/** Signed percentage change, e.g. +31.0% / −6.8%. */
export const fmtChange = (v, d = 1) => { if (v == null || !isFinite(v)) return "–"; const p = +(v * 100).toFixed(d); return p === 0 ? `${(0).toFixed(d)}%` : `${p > 0 ? "+" : "−"}${Math.abs(p).toFixed(d)}%`; };
/** Signed z-score with a true minus sign. */
export const fmtZ = (v) => { if (v == null || !isFinite(v)) return "–"; const r = Math.round(v * 10) / 10; return r === 0 ? "0.0" : `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(1)}`; };
/** Compact axis tick: 0, 500, 1,000, 10K. */
export const fmtTick = (v) => (Math.abs(v) >= 10000 ? `${nf0.format(v / 1000)}K` : nf0.format(v));
export const fmtTickPct = (v) => `${Math.round(v * 100)}%`;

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
  if (a.getUTCFullYear() === b.getUTCFullYear()) return `${MONTHS[a.getUTCMonth()]}–${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  return `${fmtMonth(a)} – ${fmtMonth(b)}`;
}
/** Plain-language change: "up 49%", "down 12%", "unchanged". */
export const fmtUpDown = (v, d = 0) => (v == null || !isFinite(v) ? "–" : Math.abs(v) < 0.005 ? "unchanged" : `${v > 0 ? "up" : "down"} ${Math.abs(v * 100).toFixed(d)}%`);

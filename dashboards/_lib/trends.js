// Emerging-trend detection, shared by the Emerging trends page and the home page.
// Plain JS (no JSX) so tests/test_trends.mjs can import it directly.
//
// For every category (fraud type, payment method, state, institution) it compares complaints
// alleging fraud in the latest complete months (window A) with the same months a year earlier (B),
// so seasonal patterns cancel out. A change is reported as clear only when all of these hold:
//   1. both periods have at least `minN` complaints (small numbers swing too much);
//   2. the change is at least ±20% (`minChange`);
//   3. an approximate 95% interval for the change excludes zero. The interval is for the ratio of two
//      counts, log(A/B) ± z·sqrt(φ·(1/A + 1/B)), widened by φ, the category's usual month-to-month
//      variability: the variance-to-mean ratio of its monthly counts in the 12 months before window A
//      (never below 1, the value for purely random counts). Real complaint counts vary more than
//      random counts, so φ keeps the test conservative;
//   4. the category is recorded the same way in both periods (no complaint-series break, e.g. the
//      Capital One / Discover re-attribution from April 2026).
// "High" certainty means the 99% interval also excludes zero.

export const TREND_DEFAULTS = { window: 3, minChange: 0.2, z95: 1.959964, z99: 2.575829 };

/** Whole months from `month` back to `last` (0 = the last complete month). Both ISO strings or Dates. */
export function monthsBefore(month, last) {
  const a = new Date(month), b = new Date(last);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}

function variance(xs) {
  if (xs.length < 2) return 0;
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1);
}

/**
 * rows: [{ key, label, received_month, n, regime? }] with monthly counts (missing months count as 0).
 * last: the last complete month. opts: { window (3 or 12), minN, minChange, dimension }.
 * Returns one entry per category, each with { key, label, a, b, change, lo95, hi95, lo99, hi99, phi,
 * status: 'rise' | 'fall' | 'no_clear_change' | 'too_few' | 'not_comparable' | 'new', certainty, series }.
 */
export function computeTrends(rows, last, opts = {}) {
  const o = { ...TREND_DEFAULTS, minN: 100, ...opts };
  const w = o.window;
  const span = Math.max(36, 12 + w + 12);
  const byKey = new Map();
  for (const r of rows) {
    const m = monthsBefore(r.received_month, last);
    if (m < 0 || m >= span) continue;
    let e = byKey.get(r.key);
    if (!e) { e = { key: r.key, label: r.label ?? r.key, counts: new Array(span).fill(0), regimes: new Array(span).fill(null) }; byKey.set(r.key, e); }
    e.counts[m] += Number(r.n) || 0;
    if (r.regime != null) e.regimes[m] = r.regime;
  }
  const out = [];
  for (const e of byKey.values()) {
    const sum = (from, to) => { let s = 0; for (let m = from; m <= to; m++) s += e.counts[m]; return s; };
    const a = sum(0, w - 1), b = sum(12, 12 + w - 1);
    const base = e.counts.slice(w, w + 12);
    const mean = base.reduce((s, x) => s + x, 0) / base.length;
    const phi = mean > 0 ? Math.max(1, variance(base) / mean) : 1;
    const regs = new Set([...e.regimes.slice(0, w), ...e.regimes.slice(12, 12 + w)].filter((x) => x != null));
    const res = {
      key: e.key, label: e.label, dimension: o.dimension, a, b, phi,
      change: b > 0 ? a / b - 1 : null, lo95: null, hi95: null, lo99: null, hi99: null,
      status: "no_clear_change", certainty: null,
      // chronological monthly counts, oldest first (span months ending with the last complete month)
      series: e.counts.slice().reverse(),
    };
    if (regs.size > 1) res.status = "not_comparable";
    else if (b === 0) res.status = a >= o.minN ? "new" : "too_few";
    else if (Math.min(a, b) < o.minN) res.status = "too_few";
    else {
      const lr = Math.log(a / b), se = Math.sqrt(phi * (1 / a + 1 / b));
      res.lo95 = Math.exp(lr - o.z95 * se) - 1; res.hi95 = Math.exp(lr + o.z95 * se) - 1;
      res.lo99 = Math.exp(lr - o.z99 * se) - 1; res.hi99 = Math.exp(lr + o.z99 * se) - 1;
      if (res.change >= o.minChange && res.lo95 > 0) res.status = "rise";
      else if (res.change <= -o.minChange && res.hi95 < 0) res.status = "fall";
      if (res.status === "rise") res.certainty = res.lo99 > 0 ? "High" : "Moderate";
      if (res.status === "fall") res.certainty = res.hi99 < 0 ? "High" : "Moderate";
    }
    out.push(res);
  }
  return out;
}

/** Clear rises first (largest cautious estimate, i.e. lower 95% bound, first), then clear falls. */
export function rankTrends(list) {
  const rises = list.filter((t) => t.status === "rise").sort((x, y) => y.lo95 - x.lo95 || x.label.localeCompare(y.label));
  const falls = list.filter((t) => t.status === "fall").sort((x, y) => x.hi95 - y.hi95 || x.label.localeCompare(y.label));
  return { rises, falls };
}

/** The categories and thresholds used on the site: one place, so the home page and the Trends page agree. */
export const TREND_DIMENSIONS = [
  { id: "type", query: "tr_types", label: "Type of fraud", minN: 100 },
  { id: "channel", query: "tr_channels", label: "Payment method or product", minN: 100 },
  { id: "issuer", query: "tr_issuers", label: "Institution", minN: 100 },
  { id: "state", query: "tr_states", label: "State", minN: 50 },
];

/** Run every dimension. data: { tr_types: rows, ... }. */
export function allTrends(data, last, window = 3) {
  return TREND_DIMENSIONS.flatMap((d) =>
    computeTrends(data[d.query] || [], last, { window, minN: d.minN, dimension: d.id }).map((t) => ({ ...t, dimLabel: d.label })));
}

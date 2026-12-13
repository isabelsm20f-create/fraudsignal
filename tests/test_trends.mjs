// Unit tests for the emerging-trend rules (dashboards/_lib/trends.js), on small synthetic series whose
// answers are worked out by hand. The same function runs on the site; tests/test_prerender.py checks it
// against an independent Python implementation on the real data.
//   node tests/test_trends.mjs   → exit 1 on failure
import { computeTrends, rankTrends, monthsBefore } from "../dashboards/_lib/trends.js";

const LAST = "2026-10-01T00:00:00.000Z";
let n = 0, fail = 0;
const check = (name, ok, detail = "") => { n++; if (!ok) fail++; console.log(`[${ok ? "PASS" : "FAIL"}] ${name}${detail ? " — " + detail : ""}`); };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
/** monthly rows for one key: counts[0] = last complete month, counts[1] = the month before, ... */
const rows = (key, counts, regime) => counts.map((c, m) => ({ key, label: key, n: c, regime: regime ? regime(m) : undefined,
  received_month: new Date(Date.UTC(2026, 9 - m, 1)).toISOString() }));
const flat = (v, len = 36) => Array.from({ length: len }, () => v);

check("monthsBefore counts whole months", monthsBefore("2025-11-01T00:00:00.000Z", LAST) === 11 && monthsBefore(LAST, LAST) === 0 && monthsBefore("2026-11-01", LAST) === -1);

// 1. a steady series: no change, phi = 1 (variance 0 -> floor of 1)
let t = computeTrends(rows("flat", flat(100)), LAST, { window: 3, minN: 100 })[0];
check("steady series: A = B = 300, change 0, no clear change", t.a === 300 && t.b === 300 && t.change === 0 && t.status === "no_clear_change" && t.phi === 1, JSON.stringify({ a: t.a, b: t.b, s: t.status }));

// 2. doubling in the latest 3 months, steady before: clear rise, interval worked out by hand
let c = flat(100); c[0] = c[1] = c[2] = 200;
t = computeTrends(rows("up", c), LAST, { window: 3, minN: 100 })[0];
const se = Math.sqrt(1 / 600 + 1 / 300), lo = Math.exp(Math.log(2) - 1.959964 * se) - 1;
check("doubling: A = 600, B = 300, +100%", t.a === 600 && t.b === 300 && near(t.change, 1));
check("doubling: phi from the 12 months before the window (steady) = 1", t.phi === 1);
check("doubling: lower 95% bound = exp(ln 2 − 1.96·sqrt(1/600 + 1/300)) − 1", near(t.lo95, lo, 1e-6), `${t.lo95} vs ${lo}`);
check("doubling: clear rise with high certainty", t.status === "rise" && t.certainty === "High");

// 3. a noisy baseline widens the interval enough to hide the same doubling
c = Array.from({ length: 36 }, (_, m) => (m % 2 ? 20 : 180)); c[0] = c[1] = c[2] = 200; c[12] = 100; c[13] = 100; c[14] = 100;
t = computeTrends(rows("noisy", c), LAST, { window: 3, minN: 100 })[0];
check("noisy baseline: phi = variance/mean of months 3-14", near(t.phi, (() => { const b = c.slice(3, 15); const m = b.reduce((a, x) => a + x, 0) / 12; return b.reduce((a, x) => a + (x - m) ** 2, 0) / 11 / m; })()), String(t.phi));
check("noisy baseline: +100% is not reported as clear", t.status === "no_clear_change", `${t.status}, lo95 ${t.lo95.toFixed(2)}`);

// 4. too few complaints: either period under minN
c = flat(20); c[0] = c[1] = c[2] = 60;
t = computeTrends(rows("small", c), LAST, { window: 3, minN: 100 })[0];
check("small counts (60 vs 180 → A 180, B 60): too few", t.status === "too_few" && t.lo95 == null, `${t.a}/${t.b} ${t.status}`);
t = computeTrends(rows("small", c), LAST, { window: 3, minN: 50 })[0];
check("same counts with a state threshold of 50: assessed", t.status !== "too_few", t.status);

// 5. under the 20% minimum: not highlighted even when the interval excludes zero
c = flat(10000); c[0] = c[1] = c[2] = 11500;
t = computeTrends(rows("big", c), LAST, { window: 3, minN: 100 })[0];
check("+15% on very large counts: interval excludes zero but change < 20% → no clear change", t.lo95 > 0 && t.status === "no_clear_change", `${t.change.toFixed(3)} ${t.status}`);

// 6. a fall
c = flat(300); c[0] = c[1] = c[2] = 100;
t = computeTrends(rows("down", c), LAST, { window: 3, minN: 100 })[0];
check("fall to a third: clear fall", t.status === "fall" && near(t.change, -2 / 3) && t.hi95 < 0);

// 7. recording change between the two periods: not comparable
c = flat(100); c[0] = c[1] = c[2] = 400;
t = computeTrends(rows("merger", c, (m) => (m <= 6 ? "proforma" : "legacy")), LAST, { window: 3, minN: 100 })[0];
check("series break between the periods: not comparable, never a rise", t.status === "not_comparable" && t.lo95 == null);
t = computeTrends(rows("same", c, () => "legacy"), LAST, { window: 3, minN: 100 })[0];
check("same regime throughout: assessed normally", t.status === "rise");

// 8. a category with nothing a year earlier
c = flat(0); c[0] = c[1] = c[2] = 80;
t = computeTrends(rows("new", c), LAST, { window: 3, minN: 100 })[0];
check("new category (B = 0): flagged new, no percentage", t.status === "new" && t.change == null);

// 9. 12-month window uses months 0-11 vs 12-23 and phi from months 12-23
c = Array.from({ length: 36 }, (_, m) => (m < 12 ? 150 : 100));
t = computeTrends(rows("year", c), LAST, { window: 12, minN: 100 })[0];
check("12-month window: A = 1800, B = 1200, +50%, clear rise", t.a === 1800 && t.b === 1200 && near(t.change, 0.5) && t.status === "rise");

// 10. missing months count as zero; months outside the 36-month span are ignored
const sparse = [{ key: "s", label: "s", received_month: "2026-10-01", n: 5 }, { key: "s", label: "s", received_month: "2020-01-01", n: 999 }];
t = computeTrends(sparse, LAST, { window: 3, minN: 1 })[0];
check("sparse rows: missing months are zero, old months ignored", t.a === 5 && t.b === 0 && t.series.length === 36 && t.series.reduce((a, x) => a + x, 0) === 5);

// 11. ranking: rises by lower bound (most certain first), then falls
const ranked = rankTrends([
  { label: "b", status: "rise", lo95: 0.1 }, { label: "a", status: "rise", lo95: 0.4 }, { label: "c", status: "fall", hi95: -0.05 },
  { label: "d", status: "fall", hi95: -0.3 }, { label: "e", status: "no_clear_change" },
]);
check("ranking: rises by cautious estimate, falls likewise", ranked.rises.map((x) => x.label).join() === "a,b" && ranked.falls.map((x) => x.label).join() === "d,c");

// 12. series are chronological (oldest first) and end with the last complete month
c = Array.from({ length: 36 }, (_, m) => m);
t = computeTrends(rows("order", c), LAST, { window: 3, minN: 0 })[0];
check("series: oldest first, last complete month last", t.series[35] === 0 && t.series[0] === 35);

console.log(`\n${n} tests, ${fail} failed`);
process.exit(fail ? 1 : 0);

// Visitor analytics (prepared, not active): the beacon appears only when switched on with a valid token, never on
// the fraud-help page, never in a private build, and the published pages contain none while it is off.
import { readFileSync, readdirSync } from "node:fs";
import { analyticsTag } from "../site/head.mjs";
const cfg = JSON.parse(readFileSync("site/site.config.json", "utf8"));
const on = { analytics: { ...cfg.analytics, enabled: true, token: "0123456789abcdef0123456789abcdef" } };
let thrown = false;
try { analyticsTag({ analytics: { ...cfg.analytics, enabled: true, token: "" } }, "index", false); } catch { thrown = true; }
const docs = readdirSync("docs").filter((f) => f.endsWith(".html"));
const withBeacon = docs.filter((f) => /cloudflareinsights|__FS_ANALYTICS__/.test(readFileSync(`docs/${f}`, "utf8")));
const checks = [
  ["analytics is off in site.config.json", cfg.analytics.enabled === false && cfg.analytics.token === ""],
  ["no published page loads a beacon while it is off", withBeacon.length === 0],
  ["when on: beacon with SPA tracking disabled", /beacon\.min\.js/.test(analyticsTag(on, "index", false)) && /"spa":false/.test(analyticsTag(on, "index", false))],
  ["when on: the fraud-help page is never measured", analyticsTag(on, "help", false) === ""],
  ["when on: private builds are never measured", analyticsTag(on, "case-studies", true) === ""],
  ["switched on without a valid token: the build stops", thrown],
];
let fail = 0;
for (const [n, ok] of checks) { console.log(`${ok ? "PASS" : "FAIL"} ${n}`); if (!ok) fail++; }
console.log(`\n${checks.length} tests, ${fail} failed${withBeacon.length ? ` (${withBeacon.join(", ")})` : ""}`);
process.exit(fail ? 1 : 0);

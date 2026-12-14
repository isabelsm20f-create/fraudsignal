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
const ON = cfg.analytics.enabled === true;
const excluded = (cfg.analytics.exclude || []).map((s) => `${s}.html`);
const pages = docs.filter((f) => !/redirect|has moved/.test(readFileSync(`docs/${f}`, "utf8").slice(0, 400)) && /<main|id="root"|data-lang-block/.test(readFileSync(`docs/${f}`, "utf8")));
const checks = [
  // The switch lives in the committed config, so every rebuild (local, weekly CFPB update, shared site build) applies it.
  ON ? ["analytics is on with a valid token", /^[0-9a-f]{32}$/i.test(cfg.analytics.token)] : ["analytics is off in site.config.json", cfg.analytics.token === ""],
  ON ? ["every published page except the excluded ones loads the beacon", pages.filter((f) => !excluded.includes(f)).every((f) => withBeacon.includes(f))]
     : ["no published page loads a beacon while it is off", withBeacon.length === 0],
  ["the fraud-help page never loads the beacon", excluded.includes("help.html") && !withBeacon.includes("help.html")],
  ["when on: beacon with SPA tracking disabled", /beacon\.min\.js/.test(analyticsTag(on, "index", false)) && /"spa": false/.test(analyticsTag(on, "index", false)) && /type='module'/.test(analyticsTag(on, "index", false))],
  ["when on: the fraud-help page is never measured", analyticsTag(on, "help", false) === ""],
  ["when on: private builds are never measured", analyticsTag(on, "case-studies", true) === ""],
  ["switched on without a valid token: the build stops", thrown],
];
let fail = 0;
for (const [n, ok] of checks) { console.log(`${ok ? "PASS" : "FAIL"} ${n}`); if (!ok) fail++; }
console.log(`\n${checks.length} tests, ${fail} failed${withBeacon.length ? ` (${withBeacon.join(", ")})` : ""}`);
process.exit(fail ? 1 : 0);

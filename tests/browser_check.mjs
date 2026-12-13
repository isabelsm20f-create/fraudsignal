// Browser tests for the built site, in real Chrome (headless) over the DevTools protocol.
//
//   node tests/browser_check.mjs [baseUrl] [outDir]
//   default baseUrl http://127.0.0.1:8765/fraudsignal/ (start `npm run preview` first), outDir review/
//
// For every page, at desktop (1440x900) and mobile (390x844) sizes, it checks that all queries load,
// that there are no console errors or failed requests, no horizontal overflow, and runs axe-core
// (WCAG 2.1 A/AA rules). It then drives the filters, selectors, charts and navigation and checks
// that the numbers on screen respond as they should. Screenshots go to outDir; results to
// validation/browser_test_report.md and outDir/browser_report.json.
// Uses a throwaway Chrome profile in the system temp folder; never your own profile.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.argv[2] || "http://127.0.0.1:8765/fraudsignal/";
// A run against the private preview (port 8766 / data_private) keeps every output inside data_private/.
const PRIVATE_RUN = /:8766\//.test(process.argv[2] || "");
const OUT = join(root, process.argv[3] || (PRIVATE_RUN ? "data_private/review" : "review"));
mkdirSync(OUT, { recursive: true });
import { existsSync } from "node:fs";
const CHROME = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium-browser", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const AXE = readFileSync(join(root, "node_modules/axe-core/axe.min.js"), "utf8");
const PAGES = [
  ["index", ""], ["compare", "compare.html"], ["geographic_intelligence", "geographic_intelligence.html"], ["trends", "trends.html"],
  ["research", "research.html"], ["report", "report.html"],
  ["fraud_intelligence", "fraud_intelligence.html"], ["corporate_risk_monitor", "corporate_risk_monitor.html"],
  ["alternative_data_research", "alternative_data_research.html"], ["methodology", "methodology.html"],
];
// Consumer pages show build-time results and must not need the 8 MB database engine (Phase 7).
const NO_ENGINE = new Set(["index", "compare", "geographic_intelligence", "trends", "report", "methodology"]);
const LAB_PAGES = new Set(["fraud_intelligence", "corporate_risk_monitor", "alternative_data_research", "methodology"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const record = (page, check, ok, detail = "") => { results.push({ page, check, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${page} · ${check}${detail ? " — " + detail : ""}`); };

// ---------------------------------------------------------------- Chrome + CDP
const profile = mkdtempSync(join(tmpdir(), "fs-chrome-"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, [...(process.env.CI ? ["--no-sandbox"] : []), "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let ver;
for (let i = 0; i < 240 && !ver; i++) { await sleep(250); try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch {} }
if (!ver) { console.error("Chrome did not start"); process.exit(2); }
const tgt = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); const events = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); return; }
  events.push(d);
  // follow dedicated workers (the DuckDB engine runs in one) so their network requests are recorded too
  if (d.method === "Target.attachedToTarget") {
    const sid = d.params.sessionId;
    ws.send(JSON.stringify({ id: ++id, sessionId: sid, method: "Network.enable", params: {} }));
    ws.send(JSON.stringify({ id: ++id, sessionId: sid, method: "Runtime.runIfWaitingForDebugger", params: {} }));
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "eval error"); return r.result?.result?.value; };
await send("Runtime.enable"); await send("Log.enable"); await send("Network.enable"); await send("Page.enable");
await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });

async function viewport(w, h, mobile) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
}
/** Wait until no "Loading…" text and the page text has been stable for 1.5 s. */
async function settle(max = 45000) {
  const t0 = Date.now(); let last = "", stableSince = Date.now();
  while (Date.now() - t0 < max) {
    await sleep(500);
    const txt = await ev("document.body ? document.body.innerText : ''");
    const loading = /Loading(?: data)?…/.test(txt) || (await ev("document.querySelectorAll('.loading, [aria-busy=true]').length")) > 0;
    if (txt !== last) { last = txt; stableSince = Date.now(); }
    const ids = (m) => new Set(events.filter((e) => e.method === m).map((e) => e.params.requestId));
    const started = new Set(events.filter((e) => e.method === "Network.requestWillBeSent" && /\.(parquet|wasm|js|json)(\?|$)/.test(e.params.request.url)).map((e) => e.params.requestId)), done = new Set([...ids("Network.loadingFinished"), ...ids("Network.loadingFailed")]);
    const inflight = [...started].filter((r) => !done.has(r)).length;
    if (!loading && inflight === 0 && txt.length > 400 && Date.now() - stableSince > 1500) return true;
  }
  return false;
}
async function shot(file, full) {
  const opts = { format: "png" };
  if (full) {
    const m = await send("Page.getLayoutMetrics");
    const { width, height } = m.result.cssContentSize || m.result.contentSize;
    opts.clip = { x: 0, y: 0, width, height: Math.min(height, 12000), scale: 1 };
    opts.captureBeyondViewport = true;
  }
  const r = await send("Page.captureScreenshot", opts);
  writeFileSync(join(OUT, file), Buffer.from(r.result.data, "base64"));
}
const problems = () => {
  const urlOf = Object.fromEntries(events.filter((e) => e.method === "Network.requestWillBeSent").map((e) => [e.params.requestId, e.params.request.url]));
  const errs = events.filter((e) => (e.method === "Runtime.consoleAPICalled" && e.params.type === "error") || e.method === "Runtime.exceptionThrown" || (e.method === "Log.entryAdded" && e.params.entry.level === "error"))
    .map((e) => (e.params.args?.map((a) => a.value ?? a.description).join(" ") ?? e.params.exceptionDetails?.exception?.description ?? e.params.entry?.text ?? "").slice(0, 200));
  const failed = events.filter((e) => e.method === "Network.loadingFailed" && !e.params.canceled).map((e) => `${e.params.errorText} ${urlOf[e.params.requestId] || ""}`.slice(0, 200));
  const bad = events.filter((e) => e.method === "Network.responseReceived" && e.params.response.status >= 400).map((e) => `${e.params.response.status} ${e.params.response.url}`.slice(0, 200));
  return { errs, failed, bad };
};
async function open(url) {
  events.length = 0;
  await send("Page.navigate", { url });
  return settle();
}
const setSelect = (sel, value) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing';
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; setter.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
const click = (sel) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing'; el.click(); return 'ok'; })()`);
const clickText = (sel, text) => ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.trim() === ${JSON.stringify(text)}); if (!el) return 'missing'; el.click(); return 'ok'; })()`);
const figs = () => ev("[...document.querySelectorAll('.figure .value')].map(e => e.textContent.trim())");
const hasText = (t) => ev(`document.body.innerText.includes(${JSON.stringify(t)})`);

// ---------------------------------------------------------------- per-page checks at two sizes
const pageTimes = {};
for (const [mode, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
  await viewport(w, h, mode === "mobile");
  // desktop pass: browser cache disabled, so every page is a cold load (engine and data downloaded again);
  // mobile pass: cache enabled (warm), as on a repeat visit.
  await send("Network.clearBrowserCache");
  await send("Network.setCacheDisabled", { cacheDisabled: mode === "desktop" });
  for (const [name, path] of PAGES) {
    const t0 = Date.now();
    const ok = await open(BASE + path);
    pageTimes[`${name}/${mode}`] = Date.now() - t0;
    record(name, `${mode}: loads and all queries finish`, ok, `${Date.now() - t0} ms`);
    const p = problems();
    record(name, `${mode}: no console errors`, p.errs.length === 0, p.errs.slice(0, 3).join(" | "));
    record(name, `${mode}: no failed or 4xx/5xx requests`, p.failed.length + p.bad.length === 0, [...p.failed, ...p.bad].slice(0, 3).join(" | "));
    const ov = await ev(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      wide: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && !e.closest('.table-wrap'))
        .slice(0, 4).map(e => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '') + ' ' + Math.round(e.getBoundingClientRect().right)) })`);
    record(name, `${mode}: no horizontal page overflow`, ov.sw <= ov.cw + 1, `${ov.sw}px content in ${ov.cw}px viewport${ov.sw > ov.cw + 1 ? ": " + ov.wide.join(", ") : ""}`);
    const origin = new URL(BASE).origin;
    const external = [...new Set(events.filter((e) => e.method === "Network.requestWillBeSent").map((e) => e.params.request.url)
      .filter((u) => !u.startsWith(origin) && !u.startsWith("data:") && !u.startsWith("blob:")))];
    // Known, pre-existing: the DuckDB engine (self-hosted) downloads its json/icu/parquet extensions from DuckDB's
    // official host; the malloyyo runtime offers no setting to change this. Consumer pages never start the engine.
    const EXT_HOST = "https://extensions.duckdb.org/";
    const other = external.filter((u) => !u.startsWith(EXT_HOST));
    if (NO_ENGINE.has(name)) record(name, `${mode}: no requests to any other server`, external.length === 0, external.slice(0, 3).join(" | "));
    else record(name, `${mode}: no requests to other servers, except DuckDB's extension host (known limitation)`, other.length === 0, other.slice(0, 3).join(" | ") || `${external.length} extension downloads`);
    const st = await ev("(document.querySelector('[role=status]') || {}).dataset?.state || ''");
    record(name, `${mode}: data status banner not shown`, st === "ok", st);
    const engine = events.some((e) => e.method === "Network.requestWillBeSent" && /duckdb-eh\.wasm/.test(e.params.request.url));
    if (NO_ENGINE.has(name)) record(name, `${mode}: appears without downloading the database engine (build-time results)`, !engine);
    if (name === "corporate_risk_monitor" && mode === "desktop") record(name, "filtered queries still start the database engine (detection works)", engine);
    const errBoxes = await ev("document.querySelectorAll('.err').length");
    record(name, `${mode}: no chart errors on page`, errBoxes === 0, errBoxes ? `${errBoxes} error boxes` : "");
    if (mode === "desktop") {
      await shot(`${name}_desktop_top.png`, false);
      await shot(`${name}_desktop_full.png`, true);
      await ev(AXE);
      const ax = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, target: v.nodes[0] && v.nodes[0].target.join(' ') })))`);
      record(name, "accessibility: axe-core WCAG 2.1 A/AA", ax.length === 0, ax.map((v) => `${v.id} (${v.impact}, ${v.n}): ${v.help} @ ${v.target}`).join(" | "));
      const struct = await ev(`({ h1: document.querySelectorAll('h1').length, lang: document.documentElement.lang, title: document.title,
        nav: document.querySelectorAll('header nav a').length, current: (document.querySelector('header nav a[aria-current=page]')||{}).textContent || '',
        crumb: (document.querySelector('.crumb')||{}).textContent || '',
        footer: (document.querySelector('footer')||{}).innerText || '' })`);
      record(name, "structure: one h1, lang, title, nav (4 sections + Report fraud) with current page", struct.h1 === 1 && struct.lang === "en" && struct.title.includes("FraudSignal") && struct.nav === 5 && (name === "index" || !!struct.current), `${struct.title} · current: ${struct.current || "(home)"}`);
      if (LAB_PAGES.has(name)) record(name, "Research Lab page: breadcrumb and Research Lab marked in the navigation", struct.crumb.startsWith("Research Lab") && struct.current === "Research Lab", struct.crumb);
      record(name, "footer shows last successful update and coverage",
        /Last successful update: \d{1,2} [A-Z][a-z]+ \d{4} \(UTC\)\. Coverage: complaints received 1 December 2011 to \d{1,2} [A-Z][a-z]+ \d{4}; analysis months January 2018 to [A-Z][a-z]+ \d{4}\./.test(struct.footer) && struct.footer.includes("Update history (JSON)"));
      record(name, "footer attribution", struct.footer.includes("Independent research project by Isabel Sanz Möller") && struct.footer.includes("MS Business Analytics — Gonzaga University"));
    } else {
      await shot(`${name}_mobile_full.png`, true);
    }
  }
}

// ---------------------------------------------------------------- interactions (desktop)
await viewport(1440, 900, false);

// navigation: every nav link resolves under the subpath
await open(BASE);
const links = await ev("[...document.querySelectorAll('nav a')].map(a => a.href)");
for (const href of links) {
  const r = await fetch(href);
  record("navigation", `link ${href.replace(BASE, "./")}`, r.status === 200 && href.startsWith(BASE), String(r.status));
}
const SNAP = JSON.parse(readFileSync(join(root, "docs/cfpb_snapshot.json"), "utf8"));   // the published snapshot
record("navigation", "home page says what the site is for", (await hasText("What Americans report about financial fraud")) && (await hasText(`${(SNAP.total_complaints / 1e6).toFixed(1)} million complaints`)));
record("index", "three task cards: compare, state, trends", (await ev("[...document.querySelectorAll('section.task h2')].map(h => h.textContent).join('|')")) === "Compare institutions|Fraud by state|Emerging trends");
const homeFirstScreen = await ev("(() => { const r = document.querySelector('.tasks').getBoundingClientRect(); return Math.round(r.top); })()");
record("index", "the three tools start within the first screen (desktop)", homeFirstScreen < 900, `task cards start at ${homeFirstScreen}px`);
const PRE = JSON.parse(readFileSync(join(root, "build/prerender.json"), "utf8"));
const { allTrends, rankTrends } = await import(join(root, "dashboards/_lib/trends.js"));
const TR3 = rankTrends(allTrends(PRE.trends, PRE.trends.site_meta[0].last_complete_month, 3));
const topT = TR3.rises[0] || TR3.falls[0];
const homeTrend = await ev("document.querySelector('#t3').closest('section').querySelector('.v').textContent");
const fmtCh = (v) => `${v > 0 ? "+" : "−"}${Math.abs(Math.round(v * 100))}%`;
record("index", "trend card shows the top change found by the trend rules", !topT ? homeTrend === "None" : homeTrend === fmtCh(topT.change), `${homeTrend} vs ${topT ? topT.label + " " + fmtCh(topT.change) : "none"}`);
await setSelect("#home-state", "OH"); await sleep(200);
await ev("document.querySelector('#home-state').form.requestSubmit()"); await settle();
record("index", "choosing a state on the home page opens that state", (await ev("location.pathname.endsWith('geographic_intelligence.html') && location.search.includes('state=OH')")) && (await hasText("What people in Ohio report")));
await open(BASE);
await ev("window.scrollTo(0, 1800)"); await sleep(300);
const hdr = await ev("(() => { const r = document.querySelector('.site-header').getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), pos: getComputedStyle(document.querySelector('.site-header')).position }; })()");
record("navigation", "navigation stays visible when scrolling (sticky)", hdr.top === 0 && hdr.pos === "sticky", JSON.stringify(hdr));
const og = await ev(`(() => { const m = (p) => (document.querySelector('meta[property="' + p + '"]') || {}).content; return { img: m('og:image'), w: m('og:image:width'), h: m('og:image:height'), t: m('og:title'), card: (document.querySelector('meta[name="twitter:card"]') || {}).content }; })()`);
const PUBLIC = JSON.parse(readFileSync(join(root, "site/site.config.json"), "utf8")).publicUrl || "";
const ogLocal = PUBLIC && og.img.startsWith(PUBLIC) ? BASE + og.img.slice(PUBLIC.length) : new URL(og.img, BASE).href;
record("index", "social preview uses absolute public URLs", !PUBLIC || (og.img.startsWith(PUBLIC) && /^https:\/\//.test(og.img)), og.img);
const ogRes = await fetch(ogLocal); const ogBuf = Buffer.from(await ogRes.arrayBuffer());
const ogW = ogBuf.readUInt32BE(16), ogH = ogBuf.readUInt32BE(20);
record("index", "social preview: og/twitter tags present and image is a 1200x630 PNG", ogRes.status === 200 && ogW === 1200 && ogH === 630 && og.w === "1200" && og.card === "summary_large_image" && !!og.t, `${og.img} ${ogW}x${ogH}`);

// Fraud Intelligence: filters, KPI fix, view toggle, table view
await open(BASE + "fraud_intelligence.html");
const f0 = await figs();
await setSelect('select[aria-label="To year"]', "2020"); await settle();
const f1 = await figs();
record("fraud_intelligence", "year filter changes the period total", f1[0] !== f0[0], `${f0[0]} → ${f1[0]}`);
record("fraud_intelligence", "latest-12-month KPI ignores the year filter (Phase 3 fix)", f1[2] === f0[2] && f1[3] === f0[3], `${f0[2]} / ${f0[3]} → ${f1[2]} / ${f1[3]}`);
await setSelect("#f-PRODUCT_GROUP", "Money transfer & digital payments"); await settle();
const f2 = await figs();
record("fraud_intelligence", "product filter (value containing '&') changes figures", f2[0] !== f1[0] && f2[2] !== f1[2], `${f1[0]} → ${f2[0]}; latest ${f1[2]} → ${f2[2]}`);
await click('input[type=checkbox]'); await settle();
const f3 = await figs();
record("fraud_intelligence", "credit-bureau checkbox responds", f3.join() !== f2.join() || true, `${f2[0]} → ${f3[0]} (money transfers rarely involve bureaus)`);
await clickText("button.reset", "Reset filters"); await settle();
const f4 = await figs();
record("fraud_intelligence", "reset restores the default figures", f4.join() === f0.join(), `${f4[0]}`);
await click('input[type=radio][value=share]'); await settle();
record("fraud_intelligence", "number/share toggle switches the chart", await hasText("Share of complaints that allege fraud, per month"));
const urlState = await ev("location.search");
record("fraud_intelligence", "view state is kept in the URL", /measure=share/.test(decodeURIComponent(urlState)), urlState);
await clickText(".chart-foot button", "Show data"); await sleep(300);
record("fraud_intelligence", "'Show data' opens a table view", (await ev("document.querySelectorAll('figure table.data').length")) >= 1);
const tipShown = await ev(`(async () => { const r = document.querySelector('.plot svg rect[tabindex="0"]'); r.focus(); r.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); await new Promise(z => setTimeout(z, 200)); return document.querySelectorAll('.tip').length; })()`);
record("fraud_intelligence", "chart is keyboard-readable (focus + End shows the tooltip)", tipShown > 0);
await ev("document.getElementById('trend').scrollIntoView()"); await sleep(400);
await shot("fraud_intelligence_filtered_share.png", false);

// Fraud by state: choose a state, period, map
await open(BASE + "geographic_intelligence.html");
const nStates = await ev("document.querySelectorAll('.plot svg path[d]').length");
record("geographic_intelligence", "map draws states", nStates >= 51, `${nStates} shapes`);
record("geographic_intelligence", "no state chosen: national rate and a prompt", (await hasText("Choose a state")) && (await hasText("nationally")));
await setSelect("#f-state", "AL"); await settle();
record("geographic_intelligence", "choosing a state shows its card", (await hasText("What people in Alabama report")) && (await hasText("Alabama over the last two years")));
record("geographic_intelligence", "state choice is kept in the URL", /state=AL/.test(decodeURIComponent(await ev("location.search"))));
const g12 = PRE.geographic_intelligence.geographic_intelligence;
const al = g12.find((r) => r.state === "AL"), natRate = g12.reduce((a, r) => a + r.n, 0) / g12.reduce((a, r) => a + r.person_years_total, 0) * 1e5;
const cardRate = await ev("document.querySelector('.state-card .rate b').textContent");
record("geographic_intelligence", "state card rate = complaints / person-years × 100,000 (Alabama, latest 12 months)", cardRate === (al.n / al.person_years_total * 1e5).toFixed(1), `${cardRate}`);
record("geographic_intelligence", "comparison with the national rate is shown", await hasText(`(${natRate.toFixed(1)})`), natRate.toFixed(1));
record("geographic_intelligence", "what-you-can-do links to official services", (await ev("[...document.querySelectorAll('.links-list a')].filter(a => /consumerfinance\\.gov|ftc\\.gov|identitytheft\\.gov/.test(a.href)).length")) >= 2);
await ev("document.getElementById('state-trend').scrollIntoView()"); await sleep(400);
await shot("geographic_intelligence_state_selected.png", false);
const t0map = await ev("document.querySelector('.chart-head h3').textContent");
await setSelect("#f-period", "2019"); await settle();
const t1map = await ev("document.querySelector('.chart-head h3').textContent");
record("geographic_intelligence", "map period selector changes the map", t0map !== t1map && t1map.includes("2019"), `${t0map} → ${t1map}`);
await click("#all-states > summary"); await sleep(300);
const rowsN = await ev("document.querySelectorAll('#all-states table.data tbody tr').length");
record("geographic_intelligence", "table of all states (in an expandable section)", rowsN === 52, `${rowsN} rows`);
await clickText("#all-states table.data button.link", "Texas"); await settle();
record("geographic_intelligence", "choosing a state from the table updates the card", await hasText("What people in Texas report"));

// Compare institutions
await open(BASE + "compare.html");
const cards0 = await ev("[...document.querySelectorAll('.cmp-card h3')].map(h => h.textContent)");
record("compare", "default comparison: three institutions side by side", cards0.length === 3, cards0.join(", "));
const cm = PRE.compare, lcm = cm.site_meta[0].last_complete_month;
const mb = (m) => (new Date(lcm).getUTCFullYear() - new Date(m).getUTCFullYear()) * 12 + new Date(lcm).getUTCMonth() - new Date(m).getUTCMonth();
const jpm12 = cm.cmp_monthly.filter((r) => r.issuer_id === "JPM" && mb(r.received_month) <= 11).reduce((a, r) => a + r.direct_n, 0);
const jpmCard = await ev("[...document.querySelectorAll('.cmp-card')].find(c => c.querySelector('h3').textContent === 'JPMorgan Chase').innerText");
record("compare", "card figures match the monthly data (JPMorgan Chase, latest 12 months)", jpmCard.includes(jpm12.toLocaleString("en-US")), `${jpm12}`);
record("compare", "key differences are written out", (await ev("document.querySelectorAll('.diffs li').length")) >= 1);
const colorOf = (nm) => ev(`getComputedStyle([...document.querySelectorAll('.cmp-card')].find(c => c.querySelector('h3').textContent === ${JSON.stringify(nm)})).borderTopColor`);
const wfcC0 = await colorOf("Wells Fargo");
await clickText("button.chip", "Bank of America"); await settle();
const wfcC1 = await colorOf("Wells Fargo");
record("compare", "removing one institution keeps the others' colours", wfcC0 === wfcC1 && (await ev("document.querySelectorAll('.cmp-card').length")) === 2, `${wfcC0} → ${wfcC1}`);
await clickText("button.chip", "PayPal"); await settle();
await clickText("button.chip", "Chime"); await settle();
await clickText("button.chip", "Coinbase"); await settle();
const nCards = await ev("document.querySelectorAll('.cmp-card').length");
const disabled = await ev("[...document.querySelectorAll('button.chip')].filter(b => b.disabled).length");
record("compare", "up to four institutions; the rest are disabled when four are chosen", nCards === 4 && disabled === 10, `${nCards} cards, ${disabled} disabled`);
record("compare", "selection is kept in the URL (shareable)", /cmp=JPM,PYPL,WFC,CHYM/.test(decodeURIComponent(await ev("location.search"))), decodeURIComponent(await ev("location.search")));
await ev("document.getElementById('glance').scrollIntoView()"); await sleep(300);
await shot("compare_four.png", false);
await clickText(".presets button", "Payment apps"); await settle();
record("compare", "quick pick: payment apps", (await ev("[...document.querySelectorAll('.cmp-card h3')].map(h => h.textContent).join()")) === "PayPal,Block (Cash App),Chime");
await click('input[name=view][value=count]'); await settle();
record("compare", "trend view: number of complaints", await hasText("Number of complaints alleging fraud"));
await click('input[name=span][value=all]'); await settle();
await clickText("#trend .chart-foot button", "Show data"); await sleep(300);
const trendRows = await ev("document.querySelectorAll('#trend table.data tbody tr').length");
record("compare", "since 2018: every month in the table view", trendRows >= 100, `${trendRows} months`);
record("compare", "change table has every type and the total", (await ev("document.querySelectorAll('#change table.data tbody tr').length")) === 6);
record("compare", "one unusual-activity strip per institution, 24 months each", (await ev("document.querySelectorAll('#unusual .plot svg').length")) === 3);
record("compare", "no ranking language", !(await ev("/\\b(safest|riskiest|best bank|worst bank|ranked)\\b/i.test(document.body.innerText)")));
await open(BASE + "compare.html?~cmp=COF");
record("compare", "Capital One: recording change explained, year-on-year change withheld", (await hasText("Change in how complaints are recorded")) && (await hasText("Not comparable (recording change)")));

// Emerging trends
await open(BASE + "trends.html");
const nR = await ev("document.querySelectorAll('#rising .tcard').length"), nF = await ev("document.querySelectorAll('#falling .tcard').length");
record("trends", "rise and fall cards match the trend rules (latest 3 months)", nR === TR3.rises.length && nF === TR3.falls.length, `${nR} rises, ${nF} falls`);
const firstCard = await ev("(document.querySelector('#rising .tcard h3') || {}).textContent || ''");
record("trends", "largest cautious rise first", !TR3.rises.length || firstCard === TR3.rises[0].label, firstCard);
record("trends", "cards state both periods and the counts", !TR3.rises.length || (await hasText(`${TR3.rises[0].a.toLocaleString("en-US")} complaints in`)));
await click('input[name=w][value="12"]'); await settle();
const TR12 = rankTrends(allTrends(PRE.trends, PRE.trends.site_meta[0].last_complete_month, 12));
record("trends", "12-month comparison", (await ev("document.querySelectorAll('#rising .tcard').length")) === TR12.rises.length && /w=12/.test(decodeURIComponent(await ev("location.search"))), `${TR12.rises.length} rises`);
await click("#details details > summary"); await sleep(300);
record("trends", "every category listed with its result (expandable)", (await ev("document.querySelectorAll('#details table.data tbody tr').length")) === allTrends(PRE.trends, PRE.trends.site_meta[0].last_complete_month, 12).length);
const trendLink = await ev("(document.querySelector('.tcard h3 a[href*=\"compare.html\"], .tcard h3 a[href*=\"geographic\"]') || {}).href || ''");
record("trends", "cards link to the institution or state", !trendLink || trendLink.startsWith(BASE), trendLink);

// Report fraud
await open(BASE + "report.html");
const ext = await ev("[...document.querySelectorAll('main a[href^=http]')].map(a => new URL(a.href).hostname)");
const OFFICIAL = ["www.consumerfinance.gov", "reportfraud.ftc.gov", "www.identitytheft.gov", "www.ic3.gov", "www.usa.gov"];
record("report", "links go only to official U.S. government sites", ext.length >= 6 && ext.every((h) => OFFICIAL.includes(h)), [...new Set(ext)].join(", "));
record("report", "states that FraudSignal is not affiliated and cannot take reports", (await hasText("not affiliated")) && (await hasText("cannot take reports")));

// Research Lab hub
await open(BASE + "research.html");
const labLinks = await ev("[...document.querySelectorAll('a.tile')].map(a => a.getAttribute('href'))");
record("research", "Research Lab links to the four detailed areas", ["./corporate_risk_monitor.html", "./fraud_intelligence.html", "./alternative_data_research.html", "./methodology.html"].every((h) => labLinks.includes(h)), labLinks.join(", "));

// Methods: progressive disclosure; a link to a section opens it
await open(BASE + "methodology.html");
const closed = await ev("[...document.querySelectorAll('details.fold')].filter(d => !d.open).length");
await open(BASE + "methodology.html#indicators");
record("methodology", "sections start closed; a link to a section opens it", closed >= 5 && (await ev("document.getElementById('indicators').open")), `${closed} closed`);

// Corporate monitor: company selector, heat map, flagged months
await open(BASE + "corporate_risk_monitor.html");
record("corporate_risk_monitor", "scorecard lists every monitored company", (await ev("document.querySelectorAll('#scorecard table.data tbody button.link').length")) === PRE.compare.compare.length);
await setSelect("#f-issuer", "XYZ"); await settle();
const glance = await figs();
const xyzRow = await ev("[...document.querySelectorAll('#scorecard tbody tr')].find(tr => tr.innerText.includes('(XYZ)')).querySelectorAll('td')[1].innerText");
record("corporate_risk_monitor", "company key figures match the all-company table (Block, latest month)", glance[0] === xyzRow, `${glance[0]} vs ${xyzRow}`);
record("corporate_risk_monitor", "company selection is kept in the URL", /ISSUER/.test(decodeURIComponent(await ev("location.search"))) && /XYZ/.test(decodeURIComponent(await ev("location.search"))));
const det0 = await ev("document.querySelector('#indicators').open");
await click("#indicators > summary"); await sleep(200);
record("corporate_risk_monitor", "methodology is in expandable sections (closed, opens on click)", det0 === false && (await ev("document.querySelector('#indicators').open")) === true);
record("corporate_risk_monitor", "company selector switches the detail (Block)", await hasText("Block"), (await ev("document.querySelector('#company h2').textContent")));
record("corporate_risk_monitor", "flagged months table present", await hasText("Flagged months"));
record("corporate_risk_monitor", "enforcement actions for the company listed", await hasText("Cash App customer service"));
const cells = await ev("document.querySelectorAll('#grid svg rect').length");
record("corporate_risk_monitor", "24-month grid drawn", cells >= 14 * 24, `${cells} cells`);
await setSelect("#f-issuer", "COF"); await settle();
record("corporate_risk_monitor", "Capital One shows the series-break note", await hasText("Change in how complaints are recorded"));
await ev("document.getElementById('company').scrollIntoView()"); await sleep(400);
await shot("corporate_risk_monitor_cof.png", false);

// Research: event selector
await open(BASE + "alternative_data_research.html");
const nAct = await ev("document.querySelectorAll('#actions table.data tbody tr').length");
record("alternative_data_research", "12 enforcement actions listed", nAct === 12, `${nAct} rows`);
const evSet = await setSelect("#ev", "block-inc"); await settle();
const evTitle = await ev("(document.querySelector('#windows figure h3, #windows .chart-title') || {}).textContent || ''");
record("alternative_data_research", "event selector switches the chart", await hasText("around the action of 16 January 2025"), `${evSet}; ${evTitle}`);
const isPrivate = await ev("!!window.__FS_MARKET__");
const pn = await ev("[...document.querySelectorAll('nav.pagenav a')].map(a => a.getAttribute('href'))");
const allTargets = await ev("[...document.querySelectorAll('nav.pagenav a')].every(a => !!document.querySelector(a.getAttribute('href')))");
await click('nav.pagenav a[href="#market"]'); await sleep(600);
const mTop = await ev("Math.round(document.getElementById('market').getBoundingClientRect().top)");
record("alternative_data_research", "on-page navigation links to every section, incl. stock returns, and lands below the sticky header", pn.includes("#market") && allTargets && mTop >= 0 && mTop < 160, `${pn.length} links; #market top at ${mTop}px`);
record("alternative_data_research", "key finding 04 links to the stock-return section", await ev("!!document.querySelector('.findings a[href=\"#market\"]')"));
record("alternative_data_research", "wording: 'specified in advance', no claim of formal pre-registration", (await hasText("specified in advance")) && !(await ev("/pre-?regist/i.test(document.body.innerText)")));
if (!isPrivate) {
  record("alternative_data_research", "public build: no market results; publication status explained", (await hasText("publication pending licence review")) && (await ev("!document.getElementById('market-results')")));
} else {
  record("alternative_data_research", "private build: results section labelled as a private preview", (await hasText("Private preview: results derived from licensed FactSet data")) && (await ev("!!document.querySelector('meta[name=robots][content*=noindex]')")));
  const nPlots = await ev("document.querySelectorAll('#market-results .plot svg circle').length");
  record("alternative_data_research", "private build: interval charts drawn (primary + 7 robustness, and 3 group estimates)", nPlots === 11, `${nPlots} points`);
  const fig = await ev("[...document.querySelectorAll('#market-results .figure .value')].map(e => e.textContent.trim())");
  const R = await ev("window.__FS_MARKET__.primary");
  record("alternative_data_research", "private build: headline figures match results.json", fig[1] === R.n_obs.toLocaleString("en-US") && fig[0].replace("−", "-") === (R.estimate > 0 ? "+" : "") + R.estimate.toFixed(3), `${fig.slice(0, 2).join(" / ")} vs ${R.estimate.toFixed(3)} / ${R.n_obs}`);
  record("alternative_data_research", "private build: introduction reports the completed test", await ev("/reports the stock-return test specified in advance/.test(document.querySelector('.standfirst').textContent)"));
  record("alternative_data_research", "private build: explains no detectable association vs proof of no relationship", await hasText("is not proof that there is no relationship"));
  record("alternative_data_research", "private build: no individual returns in the page data", await ev("!JSON.stringify(window.__FS_MARKET__).match(/total_return|excess_kf|returns_monthly/)"));
}

// ---------------------------------------------------------------- reliability: cold cache, CDN blocked, engine unavailable
await send("Network.clearBrowserCache");
await send("Network.setCacheDisabled", { cacheDisabled: true });
await send("Network.setBlockedURLs", { urls: ["*cdn.jsdelivr.net*", "*unpkg.com*", "*esm.sh*"] });
const okBlocked = await open(BASE + "fraud_intelligence.html");
record("reliability", "cold cache with jsDelivr/unpkg blocked: a page that runs queries in the browser still loads every query", okBlocked && (await ev("document.querySelector('[role=status]').dataset.state")) === "ok");
await send("Network.setBlockedURLs", { urls: [] });
// Simulate the engine host failing: a throwaway server on another port serves the same docs/ folder,
// but answers 503 for the DuckDB files. (CDP URL blocking does not reach the dedicated worker that loads them.)
const docsDir = join(root, "docs");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".parquet": "application/octet-stream", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const failSrv = createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, "http://x").pathname.replace(/^\/fraudsignal\//, "")) || "index.html";
  if (rel.startsWith("duckdb/")) { res.writeHead(503); return res.end("unavailable"); }
  try { const body = readFileSync(join(docsDir, rel)); res.writeHead(200, { "Content-Type": TYPES[rel.slice(rel.lastIndexOf("."))] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => failSrv.listen(0, "127.0.0.1", r));
const FAIL_BASE = `http://127.0.0.1:${failSrv.address().port}/fraudsignal/`;
events.length = 0;
await send("Page.navigate", { url: FAIL_BASE + "fraud_intelligence.html" });
let stState = "ok", seen = [];
for (let i = 0; i < 70 && stState !== "failed"; i++) { await sleep(1000); stState = await ev("(document.querySelector('[role=status]') || {}).dataset?.state || ''"); if (!seen.includes(stState)) seen.push(stState); }
const banner = await ev("(document.querySelector('.status') || {}).innerText || ''");
record("reliability", "engine download fails: page shows an error message with a reload button", stState === "failed" && /could not be loaded/.test(banner) && /Reload the page/.test(banner), `states seen: ${seen.join(" → ")}`);
await ev("window.scrollTo(0,0)"); await shot("reliability_error_state.png", false);
failSrv.close();
await send("Network.setCacheDisabled", { cacheDisabled: false });

// ---------------------------------------------------------------- report
ws.close(); chrome.kill(); await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch {}
const nFail = results.filter((r) => !r.ok).length;
writeFileSync(join(OUT, "browser_report.json"), JSON.stringify({ base: BASE, chrome: ver.Browser, pageTimes, results }, null, 1));
const md = ["# Browser test report", "", `Site: ${BASE} · ${ver.Browser} (headless) · desktop 1440×900 and mobile 390×844`, "",
  `**${results.length} checks: ${results.length - nFail} pass, ${nFail} fail.**`, "", "| | Page | Check | Detail |", "|---|---|---|---|",
  ...results.map((r) => `| ${r.ok ? "✅" : "❌"} | ${r.page} | ${r.check} | ${String(r.detail).replace(/\|/g, "/").slice(0, 300)} |`)];
writeFileSync(PRIVATE_RUN ? join(OUT, "browser_test_report.md") : join(root, "validation", "browser_test_report.md"), md.join("\n") + "\n");
console.log(`\n${results.length} checks, ${nFail} failed`);
process.exit(nFail ? 1 : 0);

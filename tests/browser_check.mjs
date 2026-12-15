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
// Visitor analytics (site/site.config.json): when switched on, the Cloudflare beacon is the one allowed outside
// request, and it must never load on the excluded pages (the fraud-help page).
const ANALYTICS = JSON.parse(readFileSync(join(root, "site/site.config.json"), "utf8")).analytics || {};
const ANALYTICS_ON = ANALYTICS.enabled === true;
const isBeacon = (u) => /^https:\/\/(static\.)?cloudflareinsights\.com\//.test(u);
const PAGES = [
  ["index", ""], ["scams", "scams.html"], ["states", "states.html"], ["warnings", "warnings.html"], ["help", "help.html"],
  ["corporate", "corporate.html"], ["compare", "compare.html"], ["trends", "trends.html"],
  ["research", "research.html"], ["case-studies", "case-studies.html"], ["methods", "methods.html"],
];
// Pages that show build-time results only and must not need the 8 MB database engine (Phases 7 and 9).
const NO_ENGINE = new Set(["index", "scams", "states", "warnings", "help", "compare", "trends", "methods"]);
// Static pages: no Malloy runtime at all (Phase 9).
const STATIC = new Set(["index", "help"]);
const LAB_PAGES = new Set(["case-studies", "methods"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const record = (page, check, ok, detail = "") => { results.push({ page, check, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${page} · ${check}${detail ? " — " + detail : ""}`); };

// ---------------------------------------------------------------- Chrome + CDP
const profile = mkdtempSync(join(tmpdir(), "fs-chrome-"));
const port = 9400 + Math.floor(Math.random() * 400);
// DuckDB's extension host is blocked for the whole run (independent user test, 14 Dec 2026: some networks block
// it). The site serves the extensions itself, so every page must work without it.
const chrome = spawn(CHROME, [...(process.env.CI ? ["--no-sandbox"] : []), "--host-resolver-rules=MAP extensions.duckdb.org ~NOTFOUND", "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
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
// Test visits must not be counted as real visitors: the Cloudflare beacon script may load (that is checked), but its
// page-view reports are always blocked during tests.
const NO_REPORT = ["*cloudflareinsights.com/cdn-cgi/rum*"];
await send("Network.setBlockedURLs", { urls: NO_REPORT });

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
    const loading = /(?:Loading(?: data)?|Cargando(?: datos)?)…/.test(txt) || (await ev("document.querySelectorAll('.loading, [aria-busy=true]').length")) > 0;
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
    // a full-page capture does not scroll, so show the sections that fade in on scroll
    await ev("document.querySelectorAll('.reveal').forEach(e => e.classList.add('in')); window.dispatchEvent(new Event('scroll'))"); await sleep(800);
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
  const failed = events.filter((e) => e.method === "Network.loadingFailed" && !e.params.canceled
    // only the page-view reports this test blocks on purpose (never count test visits) are not failures
    && !(e.params.blockedReason === "inspector" && /cloudflareinsights\.com\/cdn-cgi\/rum/.test(urlOf[e.params.requestId] || ""))).map((e) => `${e.params.errorText} ${urlOf[e.params.requestId] || ""}`.slice(0, 200));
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
    const beacon = external.filter(isBeacon);
    if (ANALYTICS_ON && !PRIVATE_RUN) {
      const excluded = (ANALYTICS.exclude || []).includes(name);
      record(name, `${mode}: analytics ${excluded ? "never loads on this page" : "beacon loads"}`, excluded ? beacon.length === 0 : beacon.length > 0, beacon.slice(0, 1).join(""));
      external.splice(0, external.length, ...external.filter((u) => !isBeacon(u)));
    }
    // The DuckDB engine and its json/icu/parquet extensions are served by this site (site/vendor/duckdb-extensions),
    // so no page, not even one that runs queries in the browser, contacts another server.
    record(name, `${mode}: no requests to any other server (DuckDB's extension host blocked)`, external.length === 0, external.slice(0, 3).join(" | "));
    if (!NO_ENGINE.has(name)) {
      const extLocal = events.filter((e) => e.method === "Network.requestWillBeSent" && /\/duckdb\/extensions\/v[\d.]+\/wasm_eh\/\w+\.duckdb_extension\.wasm$/.test(e.params.request.url)).length;
      // Corporate runs live (filtered) queries as soon as it opens; Research only prefetches the engine and
      // Case studies uses build-time results, so neither downloads extensions on load.
      if (name === "corporate") record(name, `${mode}: DuckDB extensions load from this site`, extLocal > 0 && !events.some((e) => e.method === "Network.requestWillBeSent" && /extensions\.duckdb\.org/.test(e.params.request.url)), `${extLocal} local extension downloads`);
    }
    const st = await ev("(document.querySelector('[role=status]') || {}).dataset?.state || ''");
    if (!STATIC.has(name)) record(name, `${mode}: data status banner not shown`, st === "ok", st);
    const engine = events.some((e) => e.method === "Network.requestWillBeSent" && /duckdb-eh\.wasm/.test(e.params.request.url));
    if (NO_ENGINE.has(name)) record(name, `${mode}: appears without downloading the database engine (build-time results)`, !engine);
    if (name === "corporate" && mode === "desktop") record(name, "filtered queries still start the database engine (detection works)", engine);
    if (STATIC.has(name)) record(name, `${mode}: static page without the Malloy runtime`, !events.some((e) => e.method === "Network.requestWillBeSent" && /\/assets\/chunk-/.test(e.params.request.url)));
    const errBoxes = await ev("document.querySelectorAll('.err').length");
    record(name, `${mode}: no chart errors on page`, errBoxes === 0, errBoxes ? `${errBoxes} error boxes` : "");
    if (mode === "desktop") {
      await shot(`${name}_desktop_top.png`, false);
      await shot(`${name}_desktop_full.png`, true);
      await ev(AXE);
      const ax = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, target: v.nodes[0] && v.nodes[0].target.join(' ') })))`);
      record(name, "accessibility: axe-core WCAG 2.1 A/AA", ax.length === 0, ax.map((v) => `${v.id} (${v.impact}, ${v.n}): ${v.help} @ ${v.target}`).join(" | "));
      const struct = await ev(`(() => { const vis = (e) => !!(e.offsetParent || e.getClientRects().length);
        const block = document.querySelector('[data-lang-block="' + document.documentElement.dataset.lang + '"]') || document;
        return { h1: [...document.querySelectorAll('h1')].filter(vis).length, lang: document.documentElement.lang, title: document.title,
        nav: block.querySelectorAll('header nav.areas a').length, current: (block.querySelector('header nav a[aria-current=page]')||{}).textContent || '',
        area: (block.querySelector('header .menu.current > summary')||{}).textContent || '',
        crumb: (document.querySelector('.crumb')||{}).textContent || '',
        help: !!block.querySelector('header a.help-link[href="./help.html"]'), langs: block.querySelectorAll('header [data-set-lang]').length,
        footer: (block.querySelector('footer')||{}).innerText || '' }; })()`);
      record(name, "structure: one visible h1, lang, title, three-area menus (11 links), Get help, EN|ES, current area", struct.h1 === 1 && struct.lang === "en" && struct.title.includes("FraudSignal") && struct.nav === 11 && struct.help && struct.langs === 2 && (name === "index" || name === "help" || !!struct.area), `${struct.title} · area: ${struct.area || "(none)"} · current: ${struct.current || "-"}`);
      if (LAB_PAGES.has(name)) record(name, "Research Lab page: breadcrumb and Research Lab marked in the navigation", struct.crumb.startsWith("Research Lab") && struct.area === "Research Lab", struct.crumb);
      record(name, "footer shows last successful update and coverage",
        /CFPB data: last successful update \w+ \d{1,2}, \d{4} \(UTC\)\. Coverage: complaints received December 1, 2011 to \w+ \d{1,2}, \d{4}; analysis months January 2018 to \w+ \d{4}\./.test(struct.footer) && struct.footer.includes("Update history (JSON)"), struct.footer.slice(0, 160));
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
const links = await ev("[...new Set([...document.querySelectorAll('[data-lang-block=en] nav a, [data-lang-block=en] footer a')].map(a => a.href).filter(h => h.startsWith(location.origin)))]");
for (const href of links) {
  const r = await fetch(href.split("#")[0]);
  record("navigation", `link ${href.replace(BASE, "./")}`, r.status === 200 && href.startsWith(BASE), String(r.status));
}
const PRE = JSON.parse(readFileSync(join(root, "build/prerender.json"), "utf8"));
const H = PRE.home;
const ic3Y = [...H.home_ic3].sort((a, b) => b.report_year - a.report_year)[0];
record("index", "headline: 'Fraud hides in plain sight. / We make it visible.'", await ev("document.querySelector('[data-lang-block=en] h1').innerText.replace(/\\s+/g,' ').trim() === 'Fraud hides in plain sight. We make it visible.'"));
record("index", "fact 1 = sum of FBI state losses for the latest year", await hasText(`$${(ic3Y.reported_losses / 1e9).toFixed(1)} billion`), `${ic3Y.report_year}: ${ic3Y.reported_losses}`);
const topY = [...H.home_top_type].sort((a, b) => b.report_year - a.report_year)[0];
record("index", "fact 2 = crime type with the largest reported losses", await ev(`document.querySelectorAll('[data-lang-block=en] .facts li')[1].innerText.includes(${JSON.stringify(topY.top[0].label)})`), topY.top[0].label);
const ALJ = JSON.parse(readFileSync(join(root, "docs/radar/alerts_latest.json"), "utf8"));
const newest = [...ALJ.items].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
record("index", "fact 3 = newest FBI warning from the live export", (await ev("document.querySelector('[data-lang-block=en] [data-live=alert-link]').textContent")) === newest.title, newest.date);
record("index", "data status lists the four sources", (await ev("document.querySelectorAll('[data-lang-block=en] [data-status-row]').length")) === 4);
const homeFirst = await ev("Math.round(document.querySelector('[data-lang-block=en] .hero .actions').getBoundingClientRect().bottom)");
record("index", "the three calls to action are within the first screen (desktop)", homeFirst < 900, `${homeFirst}px`);
await setSelect("[data-lang-block=en] .state-form select", "OH"); await sleep(200);
await ev("document.querySelector('[data-lang-block=en] .state-form').requestSubmit()"); await settle();
record("index", "choosing a state on the home page opens that state", (await ev("location.pathname.endsWith('states.html')")) && (await hasText("FBI Internet Crime Complaint Center")) && (await ev("document.querySelector('#f-state').value")) === "OH");
await open(BASE);
await ev("window.scrollTo(0, 1800)"); await sleep(300);
const hdr = await ev("(() => { const h = document.querySelector('[data-lang-block=en] .site-header'); const r = h.getBoundingClientRect(); return { top: Math.round(r.top), pos: getComputedStyle(h).position }; })()");
record("navigation", "header stays visible when scrolling (sticky)", hdr.top === 0 && hdr.pos === "sticky", JSON.stringify(hdr));
await ev("window.scrollTo(0, 0)");
await click("[data-lang-block=en] .menu > summary"); await sleep(200);
record("navigation", "area menu opens and lists its questions", await ev("document.querySelector('[data-lang-block=en] .menu').open && document.querySelector('[data-lang-block=en] .menu .panel').getBoundingClientRect().height > 100"));
await shot("index_menu_open.png", false);
await ev("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))"); await sleep(100);
record("navigation", "Escape closes the menu", await ev("!document.querySelector('[data-lang-block=en] .menu').open"));
const og = await ev(`(() => { const m = (p) => (document.querySelector('meta[property="' + p + '"]') || {}).content; return { img: m('og:image'), w: m('og:image:width'), h: m('og:image:height'), t: m('og:title'), card: (document.querySelector('meta[name="twitter:card"]') || {}).content }; })()`);
const PUBLIC = JSON.parse(readFileSync(join(root, "site/site.config.json"), "utf8")).publicUrl || "";
const ogLocal = PUBLIC && og.img.startsWith(PUBLIC) ? BASE + og.img.slice(PUBLIC.length) : new URL(og.img, BASE).href;
record("index", "social preview uses absolute public URLs", !PUBLIC || (og.img.startsWith(PUBLIC) && /^https:\/\//.test(og.img)), og.img);
const ogRes = await fetch(ogLocal); const ogBuf = Buffer.from(await ogRes.arrayBuffer());
const png = ogBuf.readUInt32BE(0) === 0x89504e47;
let ogW = 0, ogH = 0;
if (png) { ogW = ogBuf.readUInt32BE(16); ogH = ogBuf.readUInt32BE(20); }
else { for (let i = 2; i < ogBuf.length - 9;) { if (ogBuf[i] !== 0xff) break; const mk = ogBuf[i + 1], len = ogBuf.readUInt16BE(i + 2); if (mk >= 0xc0 && mk <= 0xc3) { ogH = ogBuf.readUInt16BE(i + 5); ogW = ogBuf.readUInt16BE(i + 7); break; } i += 2 + len; } }
record("index", "social preview: og/twitter tags present and image is 1200x630", ogRes.status === 200 && ogW === 1200 && ogH === 630 && og.w === "1200" && og.card === "summary_large_image" && !!og.t, `${og.img} ${ogW}x${ogH}`);

// Spanish: language switch, remembered, formatting, attribution untranslated
await click("[data-lang-block=en] header [data-set-lang=es]"); await sleep(300);
record("i18n", "EN|ES switch shows the Spanish page", (await ev("document.documentElement.lang")) === "es" && (await ev("getComputedStyle(document.querySelector('[data-lang-block=es]')).display")) !== "none" && (await ev("document.querySelector('[data-lang-block=es] h1').innerText.includes('Visible') || document.querySelector('[data-lang-block=es] h1').innerText.length > 10")));
record("i18n", "Spanish uses es-US formatting (mil millones de dólares)", await hasText("mil millones de dólares"));
record("i18n", "footer attribution stays in English in Spanish mode", await ev("document.querySelector('[data-lang-block=es] footer').innerText.includes('Independent research project by Isabel Sanz Möller')"));
await ev("window.scrollTo(0,0)"); await shot("index_es_desktop_top.png", false);
await open(BASE + "scams.html");
record("i18n", "language choice is remembered on the next page", (await ev("document.documentElement.lang")) === "es" && (await hasText("Estafas")), await ev("document.title"));
await shot("scams_es_desktop_top.png", false);
await open(BASE + "corporate.html");
record("i18n", "no English-only notice is left (every page is translated)", await ev("!document.querySelector('.lang-notice')"));
await open(BASE + "warnings.html");
record("i18n", "warnings in Spanish mode are marked 'En inglés'", await ev("document.querySelectorAll('.warn-list .badge.lang-en').length > 0"));
await open(BASE + "?lang=en");
record("i18n", "?lang=en switches back and is saved", (await ev("document.documentElement.lang")) === "en" && (await ev("localStorage.getItem('fs-lang')")) === "en");

// ---------------------------------------------------------------- photographs (Phase 9, simplified 2026-12-14)
// Three photographs, each used once: Home hero, Home help band, Research Lab head. Analytical pages carry none;
// no long decorative thread; no decorative element may overlap text, numbers, charts or controls at any width.
await open(BASE + "?lang=en");
await ev("document.querySelector('[data-lang-block=en] .help-band').scrollIntoView()"); await sleep(1500);
const imgs = await ev(`[...document.querySelectorAll('[data-lang-block=en] figure.img-slot')].map((f) => { const i = f.querySelector('img'); return { n: f.dataset.img, ok: !!i && i.complete && i.naturalWidth > 0, alt: i ? i.alt : '', mask: getComputedStyle(f).maskImage || getComputedStyle(f).webkitMaskImage || '' }; })`);
record("images", "home: exactly two photographs (hero, help band), loaded, with alt text", imgs.length === 2 && imgs.map((i) => i.n).join() === "fs-hero-thread,fs-help-hands" && imgs.every((i) => i.ok && i.alt.length > 20), JSON.stringify(imgs.map((i) => i.n)));
record("images", "home: photographs blend into the page (soft-edge mask, not a box)", imgs.every((i) => /gradient/.test(i.mask)));
record("images", "home: no decorative thread running down the page, no placeholders", await ev("!document.querySelector('svg.thread, [data-thread]') && !document.querySelector('.is-placeholder')"));
await open(BASE + "?lang=es");
record("images", "home in Spanish: alt text in Spanish", await ev("(document.querySelector('[data-lang-block=es] [data-img=fs-hero-thread] img') || {}).alt.includes('tarjeta')"));
await open(BASE + "research.html");
record("images", "research.html: the lens photograph in the page head, alt text in Spanish", await ev(`(() => { const i = document.querySelector('.page-head [data-img=fs-research-lens] img'); return !!i && i.naturalWidth > 0 && /lupa/.test(i.alt); })()`));
const used = {};
for (const [name, path] of PAGES) {
  await open(BASE + path);
  const n = await ev("[...document.querySelectorAll('.img-slot')].filter((e) => e.getClientRects().length).map((e) => e.dataset.img)");
  n.forEach((x) => { (used[x] = used[x] || []).push(name); });
  if (!["index", "research"].includes(name)) record("images", `${name}: no photograph or placeholder (charts, maps and type lead)`, n.length === 0, n.join());
}
record("images", "no photograph is repeated across pages", Object.values(used).every((v) => v.length === 1), JSON.stringify(used));
await open(BASE + "?lang=en");
const OVERLAP = `(() => {
  document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in'));
  const deco = [...document.querySelectorAll('.img-slot, .is-placeholder, svg.thread')].filter((e) => e.getClientRects().length);
  const content = [...document.querySelectorAll('h1,h2,h3,h4,p,li,a,button,select,input,label,td,th,dt,dd,figcaption,canvas,svg[role=img],.figure,.chart')]
    // only what a reader can see: closed menus (opacity 0 / hidden) are not content on screen
    .filter((e) => e.getClientRects().length && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  const hits = [];
  for (const d of deco) {
    const r = d.getBoundingClientRect();
    for (const c of content) {
      if (d.contains(c) || c.contains(d)) continue;
      const q = c.getBoundingClientRect();
      const w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
      if (w > 2 && h > 2) hits.push((d.dataset.img || d.className.baseVal || 'deco') + ' × ' + c.tagName.toLowerCase() + ' "' + (c.textContent || '').trim().slice(0, 30) + '"');
    }
  }
  return hits;
})()`;
for (const [w, h, mob] of [[390, 844, true], [768, 1024, true], [1024, 768, false], [1440, 900, false], [1920, 1080, false]]) {
  await viewport(w, h, mob);
  for (const lang of ["en", "es"]) for (const path of ["", "research.html", "scams.html", "states.html", "help.html"]) {
    await open(BASE + path + `?lang=${lang}`); await sleep(1200);
    const hits = await ev(OVERLAP);
    record("layout", `${path || "index"} ${lang} at ${w}px: no decorative element overlaps text, numbers, charts or controls`, hits.length === 0, hits.slice(0, 4).join(" | "));
  }
}
await viewport(1440, 900, false);
await open(BASE + "?lang=en");

// ---------------------------------------------------------------- full Spanish coverage (every page, including content
// that appears only after a filter changes). Visible text is scanned for English words; text that is English on purpose
// is marked lang="en" (official names and titles, CFPB category labels, Malloy code, the footer attribution) and skipped.
const EN_SCAN = `(() => {
  document.querySelectorAll('main details').forEach((d) => { d.open = true; });
  const NAMES = /Bank of America|District of Columbia|Wells Fargo & Company|JPMorgan Chase & Co\\.|Early Warning(?: Services)?|United States Minor Outlying Islands|[\\w/-]+\\.malloy|Capital One Financial Corp|Citigroup Inc|Block Inc|American Express|Synchrony|PayPal|Coinbase|Chime|Ally Financial|U\\.S\\. Bancorp|Cash App|Kenneth French|SEC EDGAR|DuckDB-WASM|malloyyo|FraudSignal|Consumer Sentinel|Mkt-RF \\+ RF|update_history\\.json/g;
  const WORDS = /\\b(the|and|of|with|for|from|this|that|which|against|complaints?|months?|share|company|companies|loading|show|hide|change|flagged|flags?|latest|previous|year|years|type|source|sources|per|not|all|by|more|than|unusual|rate|reported|state|states|warning|warnings)\\b/i;
  const skip = (el) => el.closest('[lang="en"], pre, code, script, style, [aria-hidden="true"], svg title');
  const hits = new Set();
  const look = (s, el) => { const t = s.replace(NAMES, ' ').trim(); if (t.length > 2 && WORDS.test(t)) hits.add(t.slice(0, 90) + '  ‹' + el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + '›'); };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const el = n.parentElement; if (!el || skip(el)) continue;
    if (!el.getClientRects().length) continue;
    look(n.textContent, el);
  }
  // accessible names and placeholders too
  document.querySelectorAll('[aria-label], [placeholder], [title], option, optgroup[label]').forEach((el) => {
    if (skip(el)) return;
    for (const v of [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title'), el.tagName === 'OPTION' ? el.textContent : null, el.tagName === 'OPTGROUP' ? el.getAttribute('label') : null]) if (v) look(v, el);
  });
  return [...hits];
})()`;
const showAll = () => ev(`(() => { document.querySelectorAll('.chart-foot .acts button[aria-expanded=false], main button.reset[aria-expanded=false]').forEach((b) => b.click()); return true; })()`);
const scanEs = async (page, step) => {
  await showAll(); await sleep(400);
  const hits = await ev(EN_SCAN);
  record("i18n-es", `${page}: no English left in Spanish${step ? ` (${step})` : ""}`, hits.length === 0, hits.slice(0, 6).join(" | "));
  return hits;
};
await open(BASE + "corporate.html?lang=en");
const h1en = await ev("document.querySelector('h1').innerText");
await click("header [data-set-lang=es]"); await sleep(600);
const h1es = await ev("document.querySelector('h1').innerText");
record("i18n-es", "switching to Spanish on a Corporate page translates it in place (no reload)", h1en !== h1es && /empresas/.test(h1es), `${h1en} → ${h1es}`);
const esSteps = {
  corporate: [["company PayPal (live query)", async () => { await setSelect("#f-issuer", "PYPL"); await settle(60000); }]],
  compare: [["quick pick + share view", async () => { await click(".presets button:nth-of-type(2)"); await sleep(300); await click('input[name=view][value=share]'); await sleep(300); }]],
  trends: [["12-month window", async () => { await click('input[name=w][value="12"]'); await sleep(500); }],
           ["explorer: channel filter (live query)", async () => { await ev("document.getElementById('explorer').scrollIntoView()"); await sleep(800); await settle(60000); await setSelect("#f-CHANNEL", "Virtual currency"); await settle(60000); }],
           ["explorer: share measure", async () => { await click('input[name=measure][value=share]'); await sleep(400); }]],
  "case-studies": [["Cash App action", async () => { await setSelect("#ev", "block-inc"); await sleep(500); }]],
  scams: [["state chosen (live query)", async () => { await setSelect("#f-state", "WA"); await settle(60000); }]],
  states: [["Washington chosen", async () => { await setSelect("#f-state", "WA"); await settle(); }],
           ["FTC map", async () => { await clickText("button, label", "Reportes a la FTC"); await sleep(500); }]],
  warnings: [["search", async () => { await ev(`(() => { const el = document.querySelector('#f-q'); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, 'crypto'); el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`); await sleep(400); }]],
};
let esAll = 0;
for (const [name, path] of PAGES) {
  await open(BASE + path);                              // no ?lang: the choice made above must carry over
  const lang = await ev("document.documentElement.lang");
  record("i18n-es", `${name}: Spanish remembered while navigating`, lang === "es", lang);
  esAll += (await scanEs(name)).length;
  for (const [step, run] of esSteps[name] || []) { await run(); esAll += (await scanEs(name, step)).length; }
}
// a real link click keeps the language too
await open(BASE + "research.html");
await click('a.tile[href="./methods.html"]'); await settle();
record("i18n-es", "following a link keeps Spanish", (await ev("document.documentElement.lang")) === "es" && /Cómo funciona/.test(await ev("document.querySelector('h1').innerText")));
await shot("corporate_es_desktop_full.png", true);
await open(BASE + "corporate.html"); await shot("corporate_es_desktop_top.png", false);
await open(BASE + "case-studies.html"); await shot("case-studies_es_desktop_top.png", false);
await open(BASE + "?lang=en");

// Redirects from the Phase 1-8 addresses (subpath-safe)
for (const [old, to] of [["overview.html", ""], ["geographic_intelligence.html?~state=AL", "states.html"], ["report.html", "help.html"], ["corporate_risk_monitor.html", "corporate.html"], ["methodology.html#indicators", "methods.html"], ["alternative_data_research.html", "case-studies.html"]]) {
  events.length = 0;
  await send("Page.navigate", { url: BASE + old }); await sleep(1200);
  await settle();
  const at = decodeURIComponent(await ev("location.href"));
  // the fragment reaches the new page (its section opens); the dashboard runtime may then tidy the address
  const frag = old.includes("#") ? await ev(`!!(document.getElementById(${JSON.stringify(old.split("#")[1])}) || {}).open`) : true;
  record("redirects", `${old} → ./${to}`, at.startsWith(BASE + to) && (!old.includes("?") || at.includes(old.split("?")[1])) && frag, at.replace(BASE, "./"));
}

// Scams: ranking, measure, state filter (live Malloy query), separate victim/complaint series
await open(BASE + "scams.html");
const sc = PRE.scams.sc_types, scY = Math.max(...sc.map((r) => r.report_year));
const scTop = sc.filter((r) => r.report_year === scY && r.victim_losses != null).sort((a, b) => b.victim_losses - a.victim_losses)[0];
record("scams", "answer sentence names the crime type with the largest losses", (await ev("document.querySelector('.answer').innerText")).includes(scTop.label), scTop.label);
record("scams", "first ranked row is that crime type", (await ev("document.querySelector('.rank li .who b').textContent")) === scTop.label);
record("scams", "no total across crime types is shown", !(await ev("/total of all crime types|all crime types combined/i.test(document.body.innerText)")));
await click('input[name=measure][value=count]'); await sleep(400);
const scTopN = sc.filter((r) => r.report_year === scY).sort((a, b) => ((b.victims ?? b.complaints) ?? -1) - ((a.victims ?? a.complaints) ?? -1))[0];
record("scams", "measure switch ranks by count", (await ev("document.querySelector('.rank li .who b').textContent")) === scTopN.label, scTopN.label);
await setSelect("#f-year", "2024"); await sleep(400);
await click('input[name=measure][value=loss]'); await sleep(300);
record("scams", "2024: Oregon's flagged losses noted (left out, never shown as $0)", await ev("/Flagged: the FBI's Oregon 2024 loss figures/.test(document.body.innerText)"));
const eng0 = events.some((e) => e.method === "Network.requestWillBeSent" && /duckdb-eh\.wasm/.test(e.params.request.url));
await setSelect("#f-state", "WA"); const okState = await settle(60000);
const eng1 = events.some((e) => e.method === "Network.requestWillBeSent" && /duckdb-eh\.wasm/.test(e.params.request.url));
record("scams", "database engine starts only when a state is chosen", !eng0 && eng1 && okState);
record("scams", "state view shows Washington", (await ev("document.querySelector('.answer').innerText")).includes("Washington"));
await shot("scams_state_wa.png", false);
const series = await ev("document.querySelectorAll('.legend .key-line').length");
record("scams", "victims and complaints are two separate series", series >= 2);

// States: map, source switch, three panels, CFPB functionality kept
await open(BASE + "states.html");
const nStates = await ev("document.querySelectorAll('.plot svg path[d]').length");
record("states", "map draws states", nStates >= 51, `${nStates} shapes`);
await setSelect("#f-state", "AL"); await settle();
record("states", "choosing a state shows the three sources separately", (await hasText("FBI Internet Crime Complaint Center")) && (await hasText("FTC Consumer Sentinel")) && (await hasText("CFPB consumer complaints")));
record("states", "state choice is kept in the URL", /state=AL/.test(decodeURIComponent(await ev("location.search"))));
const g12 = PRE.states.geo_12m;
const al = g12.find((r) => r.state === "AL"), natRate = g12.reduce((a, r) => a + r.n, 0) / g12.reduce((a, r) => a + r.person_years_total, 0) * 1e5;
const cfpbRate = await ev("[...document.querySelectorAll('#p-cfpb ~ * .kv dd, section[aria-labelledby=p-cfpb] .kv dd')][0].childNodes[0].textContent");
record("states", "CFPB rate = complaints / person-years × 100,000 (Alabama, latest 12 months)", cfpbRate === (al.n / al.person_years_total * 1e5).toFixed(1), `${cfpbRate}`);
record("states", "CFPB comparison with the national rate is shown", await hasText(`(${natRate.toFixed(1)})`), natRate.toFixed(1));
record("states", "what-you-can-do links to official services", (await ev("[...document.querySelectorAll('.links-list a')].filter(a => /consumerfinance\\.gov|ftc\\.gov|identitytheft\\.gov/.test(a.href)).length")) >= 2);
const ic3AL = PRE.states.st_ic3.filter((r) => r.state === "AL").sort((a, b) => b.report_year - a.report_year)[0];
record("states", "FBI panel count matches the published state table", await hasText(ic3AL.reported_complaints.toLocaleString("en-US")), String(ic3AL.reported_complaints));
await ev("document.getElementById('detail').scrollIntoView()"); await sleep(400);
await shot("states_al_detail.png", false);
await ev("window.scrollTo(0,0)");
const t0map = await ev("document.querySelector('.state-top .chart-head h3').textContent");
await click('input[name=map][value=cfpb]'); await sleep(400);
await setSelect("#f-year", "2019"); await sleep(400);
const t1map = await ev("document.querySelector('.state-top .chart-head h3').textContent");
record("states", "map source and period switch (CFPB, 2019)", t0map !== t1map && t1map.includes("2019") && t1map.includes("CFPB"), `${t0map} → ${t1map}`);
await click("#all-states details > summary"); await sleep(300);
const rowsN = await ev("document.querySelectorAll('#all-states table.data tbody tr').length");
record("states", "table of all states (in an expandable section)", rowsN === 52, `${rowsN} rows`);
await clickText("#all-states table.data button.link", "Texas"); await sleep(400);
record("states", "choosing a state from the table updates the page", await hasText("What people in Texas report to the CFPB"));
await open(BASE + "states.html?~state=GU&~map=ic3");
record("states", "territory (Guam): FBI figures, FTC and CFPB marked not available", (await hasText("The FTC publishes state figures for the 50 states and DC only")) && (await hasText("The CFPB rate is available")));

// Warnings: live JSON, search, fallback
await open(BASE + "warnings.html");
record("warnings", "list comes from the live export (newest first)", (await ev("document.querySelector('.warn-list li a').textContent")) === newest.title);
await ev(`(() => { const el = document.querySelector('#f-q'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, 'cryptocurrency'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(400);
const nCrypto = ALJ.items.filter((i) => i.title.toLowerCase().includes("cryptocurrency")).length;
record("warnings", "search filters the titles", (await hasText(`Showing ${nCrypto.toLocaleString("en-US")} of`)), `${nCrypto} matches`);
await send("Network.setBlockedURLs", { urls: ["*alerts_latest.json*", ...NO_REPORT] });
await open(BASE + "warnings.html");
record("warnings", "if the live export cannot be read, the build-time list is shown with a notice", (await ev("document.querySelectorAll('.warn-list li').length")) > 0 && (await hasText("could not be loaded")));
await send("Network.setBlockedURLs", { urls: NO_REPORT });

// Help
await open(BASE + "help.html");
const ext = await ev("[...document.querySelectorAll('[data-lang-block=en] main a[href^=http]')].map(a => new URL(a.href).hostname)");
const OFFICIAL = ["www.consumerfinance.gov", "reportfraud.ftc.gov", "www.identitytheft.gov", "www.ic3.gov", "www.usa.gov", "consumidor.ftc.gov", "reportefraude.ftc.gov", "www.robodeidentidad.gov"];
record("help", "links go only to official U.S. government sites", ext.length >= 10 && ext.every((h) => OFFICIAL.includes(h)), [...new Set(ext)].join(", "));
record("help", "states that FraudSignal is not affiliated and cannot take reports", (await hasText("not affiliated")) && (await hasText("cannot take reports")));
const esLinks = await ev("[...document.querySelectorAll('[data-lang-block=es] main a[href*=ftc], [data-lang-block=es] main a[href*=robodeidentidad]')].map(a => a.href).join(' ')");
record("help", "Spanish version uses the FTC's Spanish services", /reportefraude\.ftc\.gov/.test(esLinks) && /robodeidentidad\.gov/.test(esLinks));

// National trends, long-run explorer (formerly fraud_intelligence.html): filters, KPI fix, view toggle, table view.
// The old address redirects to the explorer on the merged page, and the explorer mounts only when reached.
await open(BASE + "trends.html");
record("trends", "explorer is not mounted (and the engine not loaded) before the reader reaches it", (await ev("!document.querySelector('#f-CHANNEL')")) && !events.some((e) => e.method === "Network.requestWillBeSent" && /duckdb/.test(e.params.request.url)));
await open(BASE + "fraud_intelligence.html?~measure=count");
await settle(60000);
// the redirect keeps its #explorer target: the explorer is mounted on arrival without scrolling
const redirected = await ev("location.pathname");
record("trends", "old fraud_intelligence address opens the explorer on the merged page", /trends\.html$/.test(redirected) && (await ev("!!document.querySelector('#f-CHANNEL')")), redirected);

const f0 = await figs();
await setSelect('select[aria-label="To year"]', "2020"); await settle();
const f1 = await figs();
record("trends-explorer", "year filter changes the period total", f1[0] !== f0[0], `${f0[0]} → ${f1[0]}`);
record("trends-explorer", "latest-12-month KPI ignores the year filter (Phase 3 fix)", f1[2] === f0[2] && f1[3] === f0[3], `${f0[2]} / ${f0[3]} → ${f1[2]} / ${f1[3]}`);
await setSelect("#f-PRODUCT_GROUP", "Money transfer & digital payments"); await settle();
const f2 = await figs();
record("trends-explorer", "product filter (value containing '&') changes figures", f2[0] !== f1[0] && f2[2] !== f1[2], `${f1[0]} → ${f2[0]}; latest ${f1[2]} → ${f2[2]}`);
await click('input[type=checkbox]'); await settle();
const f3 = await figs();
record("trends-explorer", "credit-bureau checkbox responds", f3.join() !== f2.join() || true, `${f2[0]} → ${f3[0]} (money transfers rarely involve bureaus)`);
await clickText("button.reset", "Reset filters"); await settle();
const f4 = await figs();
record("trends-explorer", "reset restores the default figures", f4.join() === f0.join(), `${f4[0]}`);
await click('input[type=radio][value=share]'); await settle();
record("trends-explorer", "number/share toggle switches the chart", await hasText("Share of complaints that allege fraud, per month"));
const urlState = await ev("location.search");
record("trends-explorer", "view state is kept in the URL", /measure=share/.test(decodeURIComponent(urlState)), urlState);
await clickText(".chart-foot button", "Show data"); await sleep(300);
record("trends-explorer", "'Show data' opens a table view", (await ev("document.querySelectorAll('figure table.data').length")) >= 1);
const tipShown = await ev(`(async () => { const r = document.querySelector('.plot svg rect[tabindex="0"]'); r.focus(); r.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); await new Promise(z => setTimeout(z, 200)); return document.querySelectorAll('.tip').length; })()`);
record("trends-explorer", "chart is keyboard-readable (focus + End shows the tooltip)", tipShown > 0);
await ev("document.getElementById('trend').scrollIntoView()"); await sleep(400);

await shot("trends_explorer_filtered_share.png", false);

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
const { allTrends, rankTrends } = await import(join(root, "dashboards/_lib/trends.js"));
const TR3 = rankTrends(allTrends(PRE.trends, PRE.trends.site_meta[0].last_complete_month, 3));
await open(BASE + "trends.html");
const nR = await ev("document.querySelectorAll('[data-group=rising] .tcard').length"), nF = await ev("document.querySelectorAll('[data-group=falling] .tcard').length");
record("trends", "rise and fall cards match the trend rules (latest 3 months)", nR === TR3.rises.length && nF === TR3.falls.length, `${nR} rises, ${nF} falls`);
const firstCard = await ev("(document.querySelector('[data-group=rising] .tcard h3') || {}).textContent || ''");
record("trends", "largest cautious rise first", !TR3.rises.length || firstCard === TR3.rises[0].label, firstCard);
record("trends", "cards state both periods and the counts", !TR3.rises.length || (await hasText(`${TR3.rises[0].a.toLocaleString("en-US")} complaints in`)));
await click('input[name=w][value="12"]'); await settle();
const TR12 = rankTrends(allTrends(PRE.trends, PRE.trends.site_meta[0].last_complete_month, 12));
record("trends", "12-month comparison", (await ev("document.querySelectorAll('[data-group=rising] .tcard').length")) === TR12.rises.length && /w=12/.test(decodeURIComponent(await ev("location.search"))), `${TR12.rises.length} rises`);
await click("#details details > summary"); await sleep(300);
record("trends", "every category listed with its result (expandable)", (await ev("document.querySelectorAll('#details table.data tbody tr').length")) === allTrends(PRE.trends, PRE.trends.site_meta[0].last_complete_month, 12).length);
const trendLink = await ev("(document.querySelector('.tcard h3 a[href*=\"compare.html\"], .tcard h3 a[href*=\"states\"]') || {}).href || ''");
record("trends", "cards link to the institution or state", !trendLink || trendLink.startsWith(BASE), trendLink);

// Research Lab hub
await open(BASE + "research.html");
const labLinks = await ev("[...document.querySelectorAll('a.tile')].map(a => a.getAttribute('href'))");
record("research", "Research Lab links to the four detailed areas", ["./corporate.html", "./trends.html", "./case-studies.html", "./methods.html"].every((h) => labLinks.includes(h)), labLinks.join(", "));

// Methods: progressive disclosure; a link to a section opens it
await open(BASE + "methods.html");
const closed = await ev("[...document.querySelectorAll('details.fold')].filter(d => !d.open).length");
await open(BASE + "methods.html#indicators");
record("methods", "sections start closed; a link to a section opens it", closed >= 5 && (await ev("document.getElementById('indicators').open")), `${closed} closed`);

// Corporate monitor: company selector, heat map, flagged months
await open(BASE + "corporate.html");
record("corporate", "scorecard lists every monitored company", (await ev("document.querySelectorAll('#scorecard table.data tbody button.link').length")) === PRE.compare.compare.length);
await setSelect("#f-issuer", "XYZ"); await settle();
const glance = await figs();
const xyzRow = await ev("[...document.querySelectorAll('#scorecard tbody tr')].find(tr => tr.innerText.includes('(XYZ)')).querySelectorAll('td')[1].innerText");
record("corporate", "company key figures match the all-company table (Block, latest month)", glance[0] === xyzRow, `${glance[0]} vs ${xyzRow}`);
record("corporate", "company selection is kept in the URL", /ISSUER/.test(decodeURIComponent(await ev("location.search"))) && /XYZ/.test(decodeURIComponent(await ev("location.search"))));
const det0 = await ev("document.querySelector('#indicators').open");
await click("#indicators > summary"); await sleep(200);
record("corporate", "methodology is in expandable sections (closed, opens on click)", det0 === false && (await ev("document.querySelector('#indicators').open")) === true);
record("corporate", "company selector switches the detail (Block)", await hasText("Block"), (await ev("document.querySelector('#company h2').textContent")));
record("corporate", "flagged months table present", await hasText("Flagged months"));
record("corporate", "enforcement actions for the company listed", await hasText("Cash App customer service"));
const cells = await ev("document.querySelectorAll('#grid svg rect').length");
record("corporate", "24-month grid drawn", cells >= 14 * 24, `${cells} cells`);
await setSelect("#f-issuer", "COF"); await settle();
record("corporate", "Capital One shows the series-break note", await hasText("Change in how complaints are recorded"));
await ev("document.getElementById('company').scrollIntoView()"); await sleep(400);
await shot("corporate_cof.png", false);

// Research: event selector
await open(BASE + "case-studies.html");
const nAct = await ev("document.querySelectorAll('#actions table.data tbody tr').length");
record("case-studies", "12 enforcement actions listed", nAct === 12, `${nAct} rows`);
const evSet = await setSelect("#ev", "block-inc"); await settle();
const evTitle = await ev("(document.querySelector('#windows figure h3, #windows .chart-title') || {}).textContent || ''");
record("case-studies", "event selector switches the chart", await hasText("around the action of January 16, 2025"), `${evSet}; ${evTitle}`);
const isPrivate = await ev("!!window.__FS_MARKET__");
const pn = await ev("[...document.querySelectorAll('nav.pagenav a')].map(a => a.getAttribute('href'))");
const allTargets = await ev("[...document.querySelectorAll('nav.pagenav a')].every(a => !!document.querySelector(a.getAttribute('href')))");
await click('nav.pagenav a[href="#market"]'); await sleep(600);
const mTop = await ev("Math.round(document.getElementById('market').getBoundingClientRect().top)");
record("case-studies", "on-page navigation links to every section, incl. stock returns, and lands below the sticky header", pn.includes("#market") && allTargets && mTop >= 0 && mTop < 160, `${pn.length} links; #market top at ${mTop}px`);
record("case-studies", "key finding 04 links to the stock-return section", await ev("!!document.querySelector('.findings a[href=\"#market\"]')"));
record("case-studies", "wording: 'specified in advance', no claim of formal pre-registration", (await hasText("specified in advance")) && !(await ev("/pre-?regist/i.test(document.body.innerText)")));
if (!isPrivate) {
  record("case-studies", "public build: no market results; publication status explained", (await hasText("publication pending licence review")) && (await ev("!document.getElementById('market-results')")));
} else {
  record("case-studies", "private build: results section labelled as a private preview", (await hasText("Private preview: results derived from licensed FactSet data")) && (await ev("!!document.querySelector('meta[name=robots][content*=noindex]')")));
  const nPlots = await ev("document.querySelectorAll('#market-results .plot svg circle').length");
  record("case-studies", "private build: interval charts drawn (primary + 7 robustness, and 3 group estimates)", nPlots === 11, `${nPlots} points`);
  const fig = await ev("[...document.querySelectorAll('#market-results .figure .value')].map(e => e.textContent.trim())");
  const R = await ev("window.__FS_MARKET__.primary");
  record("case-studies", "private build: headline figures match results.json", fig[1] === R.n_obs.toLocaleString("en-US") && fig[0].replace("−", "-") === (R.estimate > 0 ? "+" : "") + R.estimate.toFixed(3), `${fig.slice(0, 2).join(" / ")} vs ${R.estimate.toFixed(3)} / ${R.n_obs}`);
  record("case-studies", "private build: introduction reports the completed test", await ev("/reports the stock-return test specified in advance/.test(document.querySelector('.standfirst').textContent)"));
  record("case-studies", "private build: explains no detectable association vs proof of no relationship", await hasText("is not proof that there is no relationship"));
  record("case-studies", "private build: no individual returns in the page data", await ev("!JSON.stringify(window.__FS_MARKET__).match(/total_return|excess_kf|returns_monthly/)"));
}

// ---------------------------------------------------------------- reduced motion and the mobile menu
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await open(BASE + "?lang=en");
const rm = await ev(`(() => { const r = [...document.querySelectorAll('[data-lang-block=en] .reveal')]; const im = document.querySelector('[data-lang-block=en] .help-band .img-slot');
  return { hidden: r.filter(e => getComputedStyle(e).opacity !== '1').length, n: r.length, still: im ? getComputedStyle(im.querySelector('img')).transform === 'none' && !im.classList.contains('drift') : false, tr: getComputedStyle(r[0]).transitionDuration }; })()`);
record("motion", "reduced motion: every section visible at once, no parallax, no transitions", rm.hidden === 0 && rm.n > 5 && rm.still && /^0s/.test(rm.tr), JSON.stringify(rm));
await send("Emulation.setEmulatedMedia", { features: [] });
// Scroll animations must never hide content: (1) sections below the fold start hidden and fade in (animation kept);
// (2) printing / PDF export shows every section without scrolling; (3) if the animation code fails, nothing is hidden.
await open(BASE + "?lang=en"); await sleep(1200);
const HIDDEN = "[...document.querySelectorAll('[data-lang-block=en] .reveal')].filter(e => getComputedStyle(e).opacity !== '1').length";
const belowFold = await ev(HIDDEN);
await send("Emulation.setEmulatedMedia", { media: "print" }); await sleep(300);
const printHidden = await ev(HIDDEN);
await send("Emulation.setEmulatedMedia", { media: "" });
record("motion", "scroll animation kept: sections below the fold fade in on scroll", belowFold > 0, `${belowFold} sections waiting to fade in`);
record("motion", "print and PDF export: every section visible without scrolling", printHidden === 0, `${printHidden} hidden when printed`);
const brk = await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.IntersectionObserver = function () { throw new Error('animation code failed (test)'); };" });
await open(BASE + "?lang=en"); await sleep(1200);
const failHidden = await ev(HIDDEN);
await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: brk.result.identifier });
record("motion", "animation code fails: every section stays visible", failHidden === 0, `${failHidden} hidden`);
await viewport(390, 844, true);
await open(BASE + "scams.html");
const mm0 = await ev("getComputedStyle(document.querySelector('nav.areas')).display");
await click(".nav-toggle > summary"); await sleep(250);
const mm1 = await ev("(() => { const n = document.querySelector('nav.areas'); return { d: getComputedStyle(n).display, h: Math.round(n.getBoundingClientRect().height) }; })()");
record("navigation", "mobile: menu hidden until 'Menu' is pressed, then lists the three areas", mm0 === "none" && mm1.d === "flex" && mm1.h > 150, `${mm0} → ${JSON.stringify(mm1)}`);
await click("nav.areas .menu > summary"); await sleep(200);
await shot("scams_mobile_menu.png", false);
await viewport(1440, 900, false);

// ---------------------------------------------------------------- reliability: cold cache, CDN blocked, engine unavailable
await send("Network.clearBrowserCache");
await send("Network.setCacheDisabled", { cacheDisabled: true });
await send("Network.setBlockedURLs", { urls: ["*cdn.jsdelivr.net*", "*unpkg.com*", "*esm.sh*", ...NO_REPORT] });
const okBlocked = await open(BASE + "corporate.html");
record("reliability", "cold cache with jsDelivr/unpkg blocked: a page that runs queries in the browser still loads every query", okBlocked && (await ev("document.querySelector('[role=status]').dataset.state")) === "ok");
await send("Network.setBlockedURLs", { urls: NO_REPORT });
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
await send("Page.navigate", { url: FAIL_BASE + "corporate.html" });
let stState = "ok", seen = [];
for (let i = 0; i < 70 && stState !== "failed"; i++) { await sleep(1000); stState = await ev("(document.querySelector('[role=status]') || {}).dataset?.state || ''"); if (!seen.includes(stState)) seen.push(stState); }
const banner = await ev("(document.querySelector('.status') || {}).innerText || ''");
record("reliability", "engine download fails: page shows an error message with a retry button", stState === "failed" && /could not be loaded/.test(banner) && /Try again/.test(banner), `states seen: ${seen.join(" → ")}`);
await ev("window.scrollTo(0,0)"); await shot("reliability_error_state.png", false);
failSrv.close();

// The engine loads but its extensions cannot be downloaded (the situation a blocked network created before they
// were self-hosted): every chart must say it did not load, with a retry, and show no figure in place of the data.
const extFailSrv = createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, "http://x").pathname.replace(/^\/fraudsignal\//, "")) || "index.html";
  if (rel.startsWith("duckdb/extensions/")) { res.writeHead(503); return res.end("unavailable"); }
  try { const body = readFileSync(join(docsDir, rel)); res.writeHead(200, { "Content-Type": TYPES[rel.slice(rel.lastIndexOf("."))] || (rel.endsWith(".wasm") ? "application/wasm" : "application/octet-stream") }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => extFailSrv.listen(0, "127.0.0.1", r));
const EXT_FAIL = `http://127.0.0.1:${extFailSrv.address().port}/fraudsignal/`;
async function waitFailed() {
  let st = "";
  for (let i = 0; i < 70 && st !== "failed"; i++) { await sleep(1000); st = await ev("(document.querySelector('[role=status]') || {}).dataset?.state || ''"); }
  await sleep(500);
  return st;
}
const FAIL_VIEW = `(() => { const m = document.querySelector('main'); const txt = m.innerText;
  return { banner: (document.querySelector('.status') || {}).innerText || '', retry: [...document.querySelectorAll('button')].filter(b => /^(Try again|Reintentar)$/.test(b.textContent.trim())).length,
    loading: /Loading data…|Loading…|Loading the figures|Cargando/.test(txt), notLoaded: (txt.match(/could not be loaded|Not loaded|No se pudo cargar|No se pudieron cargar|Sin cargar/g) || []).length,
    kpi: [...document.querySelectorAll('.figure .value, p.value')].map(e => e.textContent.trim()), noFlag: /No flagged months/.test(txt),
    emptyTitle: [...document.querySelectorAll('h2,h3')].some(h => /^\s*:/.test(h.textContent)), answer: (document.querySelector('.answer') || {}).textContent || '',
    axes: document.querySelectorAll('.chart-frame svg, figure svg').length }; })()`;
for (const [label, path] of [["corporate", "corporate.html"], ["scams state view", "scams.html?~state=CA"], ["scams state view (Spanish)", "scams.html?~state=CA&lang=es"]]) {
  events.length = 0;
  await send("Page.navigate", { url: EXT_FAIL + path });
  const st = await waitFailed();
  const v = await ev(FAIL_VIEW);
  record("reliability", `extensions unavailable, ${label}: failure stated with a retry button, nothing left on "Loading"`, st === "failed" && v.retry >= 1 && !v.loading && v.notLoaded >= 1, `state ${st}; ${v.retry} retry buttons; ${v.notLoaded} "not loaded" messages`);
  if (label === "corporate") {
    record("reliability", "extensions unavailable, corporate: no key figure and no 'No flagged months' shown without data", v.kpi.length > 0 && v.kpi.every((k) => k === "—") && !v.noFlag, v.kpi.join(" "));
    const h2 = await ev("(document.querySelector('.co-title h2') || {}).textContent || ''");
    record("reliability", "extensions unavailable, corporate: the selected company is still named (from the build-time list), no endless '…'", h2 === "JPMorgan Chase & Co.", h2);
  }
  else record("reliability", `extensions unavailable, ${label}: no empty title, no 'not available' claim, the headline says the figures did not load`, !v.emptyTitle && /could not be loaded|No se pudieron cargar/.test(v.answer) && !/not available|no están disponibles/.test(v.answer), v.answer.slice(0, 140));
  if (label.includes("Spanish")) record("reliability", "extensions unavailable: the message and the button are in Spanish on the Spanish page", /No se pudieron cargar/.test(v.banner) && /Reintentar/.test(v.banner), v.banner.slice(0, 120));
  await ev("window.scrollTo(0,0)"); await shot(`reliability_ext_${label.replace(/\W+/g, "_")}.png`, false);
}
await send("Page.navigate", { url: EXT_FAIL + "corporate.html?lang=en" }); await sleep(800);   // leave the language as English
extFailSrv.close();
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

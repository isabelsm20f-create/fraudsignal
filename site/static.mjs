// Static pages: Home (docs/index.html) and Help (docs/help.html), run after site/prerender.mjs and site/images.py.
//
// The pages are rendered once per language with React on the build machine (react-dom/server) and shipped as
// plain HTML with both languages in the page; <html data-lang>, set before the page is drawn, shows one of them.
// The browser gets no React and no Malloy runtime: a ~6 KB script (site/pages/client.js) handles the menus, the
// language switch and the motion, and refreshes the latest FBI warning and the data status from the live
// exports (radar/alerts_latest.json, radar/radar_status.json, cfpb_snapshot.json).
// Every figure comes from site/pages/home.malloy, through build/prerender.json.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { LANG_BOOT, FONT_PRELOAD, esc, statusData, analyticsTag } from "./head.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const outArg = argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : "docs";
const PRIVATE = argv.includes("--private");
if (PRIVATE && !/^data_private\//.test(outArg)) throw new Error("static: a --private build must be written under data_private/");
const docs = join(root, outArg);
const tmp = join(root, "build");
mkdirSync(tmp, { recursive: true });

// ---- 1. render code (node) and client script (browser)
const renderOut = join(tmp, "static-render.mjs");
await build({
  stdin: {
    contents: `export { Home } from "./site/pages/Home.jsx"; export { Help } from "./site/pages/Help.jsx";
      export { renderToStaticMarkup } from "react-dom/server"; export { createElement } from "react"; export { t } from "./dashboards/_lib/i18n.js";`,
    resolveDir: root, loader: "jsx",
  },
  bundle: true, platform: "node", format: "esm", outfile: renderOut, loader: { ".js": "jsx", ".json": "json" },
  logLevel: "warning", packages: "external",
});
const R = await import(pathToFileURL(renderOut).href + `?v=${Date.now()}`);
const client = await build({
  entryPoints: [join(root, "site/pages/client.js")], bundle: true, minify: true, format: "iife", platform: "browser",
  target: ["es2019"], write: false, logLevel: "warning",
});
const CLIENT_JS = client.outputFiles[0].text;

// ---- 2. data
const PRE = JSON.parse(readFileSync(join(root, "build/prerender.json"), "utf8")).home;
if (!PRE) throw new Error("static: build/prerender.json has no home results; run node site/prerender.mjs first");
const IMG = existsSync(join(tmp, "images.json")) ? JSON.parse(readFileSync(join(tmp, "images.json"), "utf8")) : {};
const css = (await import(pathToFileURL(join(root, "dashboards/_lib/styles.js")).href)).css;
const STATUS = JSON.parse(readFileSync(join(root, "docs/radar/radar_status.json"), "utf8"));
const SNAP = JSON.parse(readFileSync(join(root, "docs/cfpb_snapshot.json"), "utf8"));
const cfg = JSON.parse(readFileSync(join(root, "site/site.config.json"), "utf8"));
const pub = (cfg.publicUrl || "").replace(/\/?$/, "/");
const iso = (v) => (v == null ? null : String(v).slice(0, 10));

const ic3 = [...PRE.home_ic3].sort((a, b) => b.report_year - a.report_year)[0];
const top = [...PRE.home_top_type].sort((a, b) => b.report_year - a.report_year).find((r) => r.top && r.top.length);
const alert = PRE.home_latest_alert[0];
const cov = PRE.home_coverage[0];
const audits = Object.values(STATUS.annual?.ic3_page_audits || {}).map((x) => x && x.checked).filter(Boolean).sort();
const ic3Checked = STATUS.annual?.offline ? audits[audits.length - 1] : STATUS.annual?.run_at;
const d = {
  ic3: { year: ic3.report_year, losses: ic3.reported_losses, unit: ic3.unit_label },
  top: { year: top.report_year, label: top.top[0].label, loss: top.top[0].victim_losses },
  alert: { date: iso(alert.published), title: alert.title, url: alert.url },
  companies: PRE.home_issuers[0].companies,
  states: PRE.home_states,
  status: {
    warnings: { first: iso(cov.first_warning), last: iso(cov.last_warning), checked: STATUS.alerts?.run_at || null },
    ic3: { first: PRE.home_ic3_years[0].first_year, last: PRE.home_ic3_years[0].last_year, checked: ic3Checked || null },
    ftc: { first: PRE.home_ftc[0].first_year, last: PRE.home_ftc[0].last_year },
    cfpb: { last: SNAP.last_complete_month, updated: SNAP.processed_at_utc },
  },
};
if (ic3.reported_losses == null || !top || !alert) throw new Error("static: a home-page figure is missing");

// ---- 3. pages
const ogImage = IMG["fs-hero-thread"]?.og || cfg.ogImage;
const ogAlt = IMG["fs-hero-thread"]?.available ? IMG["fs-hero-thread"].alt_en : "FraudSignal";
const PAGES = [
  { file: "index.html", url: "", component: R.Home, meta: "home", extra: "home" },
  { file: "help.html", url: "help.html", component: R.Help, meta: "help", extra: "static" },
];
for (const p of PAGES) {
  const title = { en: R.t(`${p.meta}.metaTitle`, null, "en"), es: R.t(`${p.meta}.metaTitle`, null, "es") };
  const desc = { en: R.t(`${p.meta}.metaDesc`, null, "en"), es: R.t(`${p.meta}.metaDesc`, null, "es") };
  const blocks = ["en", "es"].map((lang) =>
    `<div data-lang-block="${lang}" lang="${lang}">${R.renderToStaticMarkup(R.createElement(p.component, { lang, d, img: IMG, status: statusData(SNAP, STATUS) }))}</div>`).join("\n");
  const head = [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    LANG_BOOT,
    `<title>${esc(title.en)}</title>`,
    `<meta name="fs-title-en" content="${esc(title.en)}">`,
    `<meta name="fs-title-es" content="${esc(title.es)}">`,
    `<meta name="description" content="${esc(desc.en)}">`,
    `<meta property="og:title" content="${esc(title.en)}">`,
    `<meta property="og:description" content="${esc(desc.en)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(cfg.siteName)}">`,
    `<meta property="og:locale" content="en_US">`,
    `<meta property="og:locale:alternate" content="es_US">`,
    `<meta property="og:url" content="${esc(pub + p.url)}">`,
    `<meta property="og:image" content="${esc(pub + ogImage)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(ogAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<link rel="canonical" href="${esc(pub + p.url)}">`,
    `<link rel="alternate" hreflang="en" href="${esc(pub + p.url + (p.url ? "" : "") + "?lang=en")}">`,
    `<link rel="alternate" hreflang="es" href="${esc(pub + p.url + "?lang=es")}">`,
    `<meta name="theme-color" content="#F5F2EA">`,
    `<link rel="icon" href="./favicon.svg" type="image/svg+xml">`,
    FONT_PRELOAD,
    `<style id="fs-css">${css}</style>`,
    ...(PRIVATE ? [`<meta name="robots" content="noindex, nofollow">`] : []),
    analyticsTag(cfg, p.file.replace(/\.html$/, ""), PRIVATE),
  ].filter(Boolean).join("\n");
  const html = `<!DOCTYPE html>
<html lang="en" data-lang="en">
<head>
${head}
</head>
<body class="${p.extra}">
${blocks}
<script>${CLIENT_JS.replace(/<\/script/gi, "<\\/script")}</script>
</body>
</html>
`;
  writeFileSync(join(docs, p.file), PRIVATE ? html.replace("<title>", "<title>PRIVATE PREVIEW · ") : html);
  console.log(`static: ${p.file} (${(html.length / 1024).toFixed(0)} KB; no Malloy runtime)`);
}

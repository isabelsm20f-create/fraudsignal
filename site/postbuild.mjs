// Post-build for the static site (run after `malloyyo dashboard bundle --out docs`):
//  - replaces malloyyo's generic navigation shell with nothing (each page renders its own header),
//  - inlines the FraudSignal stylesheet in <head> (no flash of unstyled content) and drops site.css,
//  - adds page descriptions, a favicon, social-preview metadata and a <noscript> message,
//  - copies the fonts, inlines each page's Malloy query texts (build/queries.json) and the image list
//    (build/images.json), sets the page language before it is drawn (site/head.mjs),
//  - writes redirect pages for the Phase 1-8 addresses (index.html and help.html come from site/static.mjs),
//  - inlines each page's build-time query results (build/prerender.json, written by site/prerender.mjs),
//    so pages without filters appear without starting the in-browser database,
//  - checks the self-hosted DuckDB-WASM engine (`--duckdb bundled`) and keeps only the build that
//    current browsers use (exception-handling "eh"), with a licence notice.
// Open Graph URLs come from site/site.config.json: set "publicUrl" (e.g. https://<user>.github.io/fraudsignal/)
// before publishing so LinkedIn gets absolute og:url / og:image links.
import { readFileSync, writeFileSync, readdirSync, copyFileSync, existsSync, rmSync, statSync, mkdirSync } from "node:fs";
import { LANG_BOOT, FONT_PRELOAD, FAVICON_SVG, statusData, analyticsTag } from "./head.mjs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// --out <dir> (default docs) and --private (local preview with the aggregate market results; never docs/)
const argv = process.argv.slice(2);
const outArg = argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : "docs";
const PRIVATE = argv.includes("--private");
const docs = join(root, outArg);
if (PRIVATE && !/^data_private\//.test(outArg)) throw new Error("postbuild: a --private build must be written under data_private/ (gitignored)");
if (!PRIVATE && outArg !== "docs") throw new Error("postbuild: public builds go to docs/");
let marketScript = "";
if (PRIVATE) {
  const resPath = join(root, "data_private/market/results.json");
  if (!existsSync(resPath)) throw new Error("postbuild: run market/analysis.py first (data_private/market/results.json missing)");
  const R = JSON.parse(readFileSync(resPath, "utf8"));
  // aggregate statistics only; the panel and return files are never read here
  const keep = { generated: R.generated, sources: R.sources, publication_status: R.publication_status, primary: R.primary,
    effect: R.effect, robustness: R.robustness, leave_one_out: R.leave_one_out, exploratory: R.exploratory };
  marketScript = `<script>window.__FS_MARKET__ = ${JSON.stringify(keep).replace(/</g, "\\u003c")};</script>`;
}
const src = readFileSync(join(root, "dashboards/_lib/styles.js"), "utf8");
const { css } = await import("data:text/javascript," + encodeURIComponent(src));

// Figures in page descriptions and the social-image alt text come from the published data, so they stay right
// after each weekly data update: the number of monitored companies and the last complete month.
const xwalk = readFileSync(join(root, "reference/company_xwalk.csv"), "utf8").trim().split("\n");
const csvRow = (l) => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"')).slice(0, -1);
const xcol = csvRow(xwalk[0]).indexOf("issuer_id");
const N_COS = new Set(xwalk.slice(1).map((l) => csvRow(l)[xcol])).size;
const SNAP = JSON.parse(readFileSync(join(root, "docs/cfpb_snapshot.json"), "utf8"));
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LAST_MONTH = `${MONTHS_LONG[+SNAP.last_complete_month.slice(5, 7) - 1]} ${SNAP.last_complete_month.slice(0, 4)}`;
const I18N = JSON.parse(readFileSync(join(root, "i18n/en.json"), "utf8"));
const PAGES = {
  scams: { title: I18N.scams.metaTitle, desc: I18N.scams.metaDesc },
  states: { title: I18N.states.metaTitle, desc: I18N.states.metaDesc },
  warnings: { title: I18N.warnings.metaTitle, desc: I18N.warnings.metaDesc },
  corporate: { title: I18N["corp"].metaTitle, desc: `Three separate indicators of unusual fraud-complaint activity for ${N_COS} U.S. banks and payment companies, from CFPB complaints, to ${LAST_MONTH}.` },
  compare: { title: I18N["cmp"].metaTitle, desc: `Put up to four of ${N_COS} U.S. banks and payment apps side by side: what their customers report to the CFPB, how it is changing, and any unusual activity.` },
  trends: { title: I18N["trd"].metaTitle, desc: `National trends in CFPB complaints alleging fraud: the clearest recent rises and falls by type, payment method, state and institution, and a long-run explorer since 2018, to ${LAST_MONTH}.` },
  research: { title: I18N["lab"].metaTitle, desc: "How FraudSignal measures what it shows: methods, national trends, case studies and the Malloy model behind every number." },
  "case-studies": { title: I18N["cs"].metaTitle, desc: "Complaint activity around CFPB enforcement actions, case studies and the stock-return test." },
  methods: { title: I18N["mt"].metaTitle, desc: "How FraudSignal classifies complaints and reports, builds its indicators and handles the limits of each source." },
};
// Addresses used up to Phase 8: each becomes a small page that forwards to the new one (query and fragment kept).
const REDIRECTS = {
  overview: "./", geographic_intelligence: "./states.html", report: "./help.html",
  corporate_risk_monitor: "./corporate.html", methodology: "./methods.html", alternative_data_research: "./case-studies.html",
  fraud_intelligence: "./trends.html#explorer", // merged into National trends (Phase 9)
};
const QUERIES = existsSync(join(root, "build/queries.json")) ? JSON.parse(readFileSync(join(root, "build/queries.json"), "utf8")) : {};
const IMG = existsSync(join(root, "build/images.json")) ? JSON.parse(readFileSync(join(root, "build/images.json"), "utf8")) : {};
const ogImage = IMG["fs-hero-thread"]?.og || null;
const STATUS = statusData(SNAP, JSON.parse(readFileSync(join(root, "docs/radar/radar_status.json"), "utf8")));
// Build-time query results (site/prerender.mjs). Required: without them every page would fall back to the
// in-browser engine, which works but is slower, so a missing file means the build was run incompletely.
const prePath = join(root, "build/prerender.json");
if (!existsSync(prePath)) throw new Error("postbuild: build/prerender.json missing; run node site/prerender.mjs first (npm run build does)");
const PRE = JSON.parse(readFileSync(prePath, "utf8"));
const cfg = JSON.parse(readFileSync(join(root, "site/site.config.json"), "utf8"));
const pub = (cfg.publicUrl || "").replace(/\/?$/, cfg.publicUrl ? "/" : "");
if (!pub) console.warn("postbuild: site/site.config.json has no publicUrl yet; og:image and og:url are relative (fine locally, set it before publishing).");
const OG_ALT = ogImage ? IMG["fs-hero-thread"].alt_en : `FraudSignal: monthly CFPB complaints alleging fraud, January 2018 to ${LAST_MONTH}, with key figures.`;
const absUrl = (path) => (pub ? pub + path : "./" + path);

// ---- self-hosted DuckDB-WASM
const duck = join(docs, "duckdb");
const modelFiles = readFileSync(join(docs, "assets/model-files.js"), "utf8");
if (!modelFiles.includes('window.__DUCKDB_BASE__ = "./duckdb/"')) throw new Error("postbuild: build was not run with --duckdb bundled");
for (const f of ["duckdb-eh.wasm", "duckdb-browser-eh.worker.js"]) {
  if (!existsSync(join(duck, f))) throw new Error(`postbuild: docs/duckdb/${f} missing`);
}
// The "mvp" build only serves browsers without WebAssembly exception handling (pre-2022);
// dropping it saves 42 MB in the repository. Such browsers get the page's error message.
for (const f of ["duckdb-mvp.wasm", "duckdb-browser-mvp.worker.js"]) rmSync(join(duck, f), { force: true });
const duckPkg = JSON.parse(readFileSync(join(root, "node_modules/@duckdb/duckdb-wasm/package.json"), "utf8"));
writeFileSync(join(duck, "NOTICE.txt"),
  `DuckDB-WASM ${duckPkg.version} (${duckPkg.name}), redistributed unmodified.\n` +
  `Licence: ${duckPkg.license}, as declared by the package. Source and full licence text: https://github.com/duckdb/duckdb-wasm\n` +
  `DuckDB itself is MIT-licensed: https://github.com/duckdb/duckdb/blob/main/LICENSE\n`);
console.log(`postbuild: DuckDB-WASM ${duckPkg.version} self-hosted (${(statSync(join(duck, "duckdb-eh.wasm")).size / 1e6).toFixed(1)} MB eh build)`);

// ---- self-hosted DuckDB extensions (json, icu, parquet)
// By default the engine downloads these from extensions.duckdb.org, which some networks block (independent
// user test, 14 Dec 2026: the Corporate Risk Monitor and the Scams state view never loaded). The official,
// signed, unmodified binaries are kept in site/vendor/duckdb-extensions/ and served from this site.
const extSrc = join(root, "site/vendor/duckdb-extensions");
const extMan = JSON.parse(readFileSync(join(extSrc, "manifest.json"), "utf8"));
if (extMan.duckdb_wasm_package !== duckPkg.version)
  throw new Error(`postbuild: @duckdb/duckdb-wasm is ${duckPkg.version} but site/vendor/duckdb-extensions holds extensions for ${extMan.duckdb_wasm_package} (DuckDB ${extMan.duckdb_revision}). Replace them: see site/vendor/duckdb-extensions/README.md`);
for (const [rel, meta] of Object.entries(extMan.files)) {
  const buf = readFileSync(join(extSrc, rel));
  const sha = createHash("sha256").update(buf).digest("hex");
  if (sha !== meta.sha256) throw new Error(`postbuild: ${rel} does not match its SHA-256 in manifest.json`);
  mkdirSync(dirname(join(duck, "extensions", rel)), { recursive: true });
  writeFileSync(join(duck, "extensions", rel), buf);
}
mkdirSync(join(duck, "extensions", "LICENSES"), { recursive: true });
for (const f of readdirSync(join(extSrc, "LICENSES"))) copyFileSync(join(extSrc, "LICENSES", f), join(duck, "extensions", "LICENSES", f));
// Point the engine at them. malloyyo's static runtime has no setting for this, so its DuckDB connection class
// gets one extra method: before Malloy's own setup (which installs json and icu), set DuckDB's extension
// repository to ./duckdb/extensions on this site. parquet, loaded later on demand, comes from there too.
const EXT_HOOK = "async setup(){if(window.__DUCKDB_BASE__&&!this.__fsExt)this.__fsExt=(async()=>{await this.connecting;" +
  "const u=new URL(window.__DUCKDB_BASE__+\"extensions\",document.baseURI).href;" +
  "await this.runDuckDBQuery(`SET custom_extension_repository='${u}'`);" +
  "await this.runDuckDBQuery(`SET autoinstall_extension_repository='${u}'`)})();await this.__fsExt;return super.setup()}";
let hooked = 0;
for (const f of readdirSync(join(docs, "assets")).filter((f) => f.endsWith(".js"))) {
  const path = join(docs, "assets", f);
  const js = readFileSync(path, "utf8");
  const re = /(class extends [\w$]+\.DuckDBWASMConnection\{)(getBundles\(\)\{)/g;
  if (js.includes("this.__fsExt")) { hooked++; continue; }   // already done (postbuild run twice)
  const n = (js.match(re) || []).length;
  if (!n) continue;
  if (n !== 1) throw new Error(`postbuild: expected one DuckDB connection class in ${f}, found ${n}`);
  writeFileSync(path, js.replace(re, (m, a, b) => a + EXT_HOOK + b));
  hooked++;
}
if (hooked !== 1) throw new Error(`postbuild: could not find malloyyo's DuckDB connection class to serve the extensions locally (found ${hooked}); the malloyyo bundle may have changed`);
writeFileSync(join(duck, "NOTICE.txt"), readFileSync(join(duck, "NOTICE.txt"), "utf8") +
  `\nextensions/: DuckDB ${extMan.duckdb_revision} extensions ${Object.keys(extMan.files).map((r) => r.split("/").pop().split(".")[0]).join(", ")} (${extMan.platform}), ` +
  `official signed binaries from extensions.duckdb.org, redistributed unmodified. DuckDB is MIT-licensed; the extensions also contain ` +
  `ICU (Unicode License), Apache Thrift and the Apache Parquet format (Apache-2.0), Snappy (BSD-3-Clause), LZ4 (BSD-2-Clause), ` +
  `Brotli (MIT) and yyjson (MIT). Full licence texts: extensions/LICENSES/.\n`);
console.log(`postbuild: DuckDB extensions served locally (${Object.keys(extMan.files).length} files, hashes checked)`);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

writeFileSync(join(docs, "favicon.svg"), FAVICON_SVG);
// fonts (subset WOFF2 files made by site/fonts/make_fonts.py, with their OFL licences)
mkdirSync(join(docs, "fonts"), { recursive: true });
for (const f of readdirSync(join(root, "site/fonts")).filter((f) => /\.(woff2|txt)$/.test(f) && !/requirements/.test(f))) copyFileSync(join(root, "site/fonts", f), join(docs, "fonts", f));
if (PRIVATE && existsSync(join(root, "docs/img"))) {
  mkdirSync(join(docs, "img"), { recursive: true });
  for (const f of readdirSync(join(root, "docs/img"))) copyFileSync(join(root, "docs/img", f), join(docs, "img", f));
}

let n = 0;
for (const f of readdirSync(docs).filter((f) => f.endsWith(".html") && f !== "index.html" && f !== "help.html")) {
  const slug = f.replace(/\.html$/, "");
  if (REDIRECTS[slug]) continue;
  const page = PAGES[slug];
  if (!page) { console.warn(`postbuild: no metadata for ${f} (left as is)`); continue; }
  let html = readFileSync(join(docs, f), "utf8");
  const before = html.length;
  html = html.replace(/<nav class="dash-nav">[\s\S]*?<\/nav>\s*<script>[\s\S]*?<\/script>/, "");
  html = html.replace(/<link rel="stylesheet" href="\.\/assets\/site\.css">\s*/, "");
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`);
  const head = [
    `<meta name="description" content="${esc(page.desc)}">`,
    `<meta property="og:title" content="${esc(page.title)}">`,
    `<meta property="og:description" content="${esc(page.desc)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(cfg.siteName)}">`,
    `<meta property="og:url" content="${esc(absUrl(f))}">`,
    `<meta property="og:image" content="${esc(absUrl(ogImage || cfg.ogImage))}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(OG_ALT)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    ...(pub ? [`<link rel="canonical" href="${esc(absUrl(f))}">`] : []),
    `<meta name="theme-color" content="#F5F2EA">`,
    `<link rel="icon" href="./favicon.svg" type="image/svg+xml">`,
    FONT_PRELOAD,
    `<style id="fs-css">${css}</style>`,
    `<script>window.__FS_PRE__ = ${JSON.stringify(PRE[slug] || {}).replace(/</g, "\\u003c")};</script>`,
    `<script>window.__FS_QUERIES__ = ${JSON.stringify(QUERIES[slug] || {}).replace(/</g, "\\u003c")}; window.__FS_IMG__ = ${JSON.stringify(IMG).replace(/</g, "\\u003c")}; window.__FS_STATUS__ = ${JSON.stringify(STATUS)};</script>`,
    // the Research Lab's pages run filtered queries in the browser: warm the engine's cache from the hub
    ...(slug === "research" ? [`<link rel="prefetch" href="./duckdb/duckdb-eh.wasm" as="fetch" crossorigin>`, `<link rel="prefetch" href="./duckdb/duckdb-browser-eh.worker.js">`] : []),
    analyticsTag(cfg, slug, PRIVATE),
  ].filter(Boolean).join("\n");
  const priv = PRIVATE ? [`<meta name="robots" content="noindex, nofollow">`, ...(slug === "case-studies" ? [marketScript] : [])].join("\n") + "\n" : "";
  // language before first paint: right after <head> opens
  html = html.replace(/<head>/, "<head>\n" + LANG_BOOT);
  html = html.replace("</head>", head + "\n" + priv + "</head>");
  if (PRIVATE) html = html.replace(/<title>/, "<title>PRIVATE PREVIEW · ");
  html = html.replace('<div id="root"></div>',
    '<div id="root"></div>\n<noscript><p style="max-width:640px;margin:48px auto;padding:0 20px;font:16px/1.5 Georgia,serif;color:#263543">FraudSignal runs its queries in your browser and needs JavaScript. The underlying data and code are described on the methodology page.</p></noscript>');
  if (html.includes('class="dash-nav"')) throw new Error(`postbuild: navigation shell not removed from ${f}`);
  writeFileSync(join(docs, f), html);
  n++;
  console.log(`postbuild: ${f} (${before} → ${html.length} bytes)`);
}
// redirect pages for the old addresses (relative links, so they work under any path, e.g. /fraudsignal/)
for (const [old, to] of Object.entries(REDIRECTS)) {
  writeFileSync(join(docs, `${old}.html`), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>FraudSignal: this page has moved</title>
<meta name="robots" content="noindex"><link rel="canonical" href="${esc(absUrl(to.replace(/^\.\//, "")))}">
<script>(function(){var s=location.search;${old === "geographic_intelligence" ? 'if(/[?&](~|%7E)period=/i.test(s)&&!/[?&](~|%7E)map=/i.test(s))s+=(s?"&":"?")+"~map=cfpb";' : ""}var to=${JSON.stringify(to)},h=to.indexOf("#"),f=h<0?"":to.slice(h);if(h>=0)to=to.slice(0,h);location.replace(to+s+(location.hash||f))})();</script>
<meta http-equiv="refresh" content="0; url=${esc(to)}">
</head><body><p style="font:16px/1.5 Georgia,serif;max-width:600px;margin:48px auto;padding:0 20px">This page has moved: <a href="${esc(to)}">continue to the new page</a>.</p></body></html>
`);
}
for (const f of [cfg.ogImage, "og-image.jpg"]) if (PRIVATE && existsSync(join(root, "docs", f))) copyFileSync(join(root, "docs", f), join(docs, f));
console.log(`postbuild: ${n} pages processed; ${Object.keys(REDIRECTS).length} redirect pages written`);

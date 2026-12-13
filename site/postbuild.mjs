// Post-build for the static site (run after `malloyyo dashboard bundle --out docs`):
//  - replaces malloyyo's generic navigation shell with nothing (each page renders its own header),
//  - inlines the FraudSignal stylesheet in <head> (no flash of unstyled content) and drops site.css,
//  - adds page descriptions, a favicon, social-preview metadata and a <noscript> message,
//  - makes the Overview page the site's index.html,
//  - inlines each page's build-time query results (build/prerender.json, written by site/prerender.mjs),
//    so pages without filters appear without starting the in-browser database,
//  - checks the self-hosted DuckDB-WASM engine (`--duckdb bundled`) and keeps only the build that
//    current browsers use (exception-handling "eh"), with a licence notice.
// Open Graph URLs come from site/site.config.json: set "publicUrl" (e.g. https://<user>.github.io/fraudsignal/)
// before publishing so LinkedIn gets absolute og:url / og:image links.
import { readFileSync, writeFileSync, readdirSync, copyFileSync, existsSync, rmSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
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
const PAGES = {
  overview: { title: "FraudSignal — what Americans report about financial fraud", desc: `Compare complaints about ${N_COS} U.S. banks and payment apps, check fraud reports in your state, and see emerging complaint trends. Built from CFPB consumer complaints and updated weekly.` },
  compare: { title: "Compare institutions · FraudSignal", desc: `Put up to four of ${N_COS} U.S. banks and payment apps side by side: what their customers report to the CFPB, how it is changing, and any unusual activity.` },
  geographic_intelligence: { title: "Fraud by state · FraudSignal", desc: "How often people in each U.S. state report fraud to the CFPB, per 100,000 residents, what they report, and where to get help." },
  trends: { title: "Emerging trends · FraudSignal", desc: `The clearest rises and falls in CFPB complaints alleging fraud, by type, payment method, state and institution, to ${LAST_MONTH}.` },
  research: { title: "Research Lab · FraudSignal", desc: "The detailed analysis behind FraudSignal: company indicators, national trends, enforcement-action research and methods." },
  report: { title: "Report fraud and get help · FraudSignal", desc: "Where to report fraud, scams and identity theft in the United States: the CFPB, the FTC, IdentityTheft.gov and the FBI's IC3." },
  fraud_intelligence: { title: "National trends explorer · FraudSignal Research Lab", desc: "National trends in CFPB complaints alleging fraud, by fraud type and payment channel." },
  corporate_risk_monitor: { title: "Corporate Risk Monitor · FraudSignal Research Lab", desc: `Three separate indicators of unusual fraud-complaint activity for ${N_COS} U.S. banks and payment companies.` },
  alternative_data_research: { title: "Enforcement actions and market research · FraudSignal Research Lab", desc: "Complaint activity around CFPB enforcement actions, case studies and the stock-return test." },
  methodology: { title: "Methods and sources · FraudSignal Research Lab", desc: "How FraudSignal classifies CFPB complaints, builds its indicators and handles the limits of the data." },
};
// Build-time query results (site/prerender.mjs). Required: without them every page would fall back to the
// in-browser engine, which works but is slower, so a missing file means the build was run incompletely.
const prePath = join(root, "build/prerender.json");
if (!existsSync(prePath)) throw new Error("postbuild: build/prerender.json missing; run node site/prerender.mjs first (npm run build does)");
const PRE = JSON.parse(readFileSync(prePath, "utf8"));
const cfg = JSON.parse(readFileSync(join(root, "site/site.config.json"), "utf8"));
const pub = (cfg.publicUrl || "").replace(/\/?$/, cfg.publicUrl ? "/" : "");
if (!pub) console.warn("postbuild: site/site.config.json has no publicUrl yet; og:image and og:url are relative (fine locally, set it before publishing).");
const OG_ALT = `FraudSignal: monthly CFPB complaints alleging fraud, January 2018 to ${LAST_MONTH}, with key figures.`;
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

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

writeFileSync(join(docs, "favicon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="3" fill="#263543"/><text x="16" y="23.5" font-family="Georgia, 'Times New Roman', serif" font-size="22" fill="#FFFFFF" text-anchor="middle">F</text></svg>\n`);

let n = 0;
for (const f of readdirSync(docs).filter((f) => f.endsWith(".html") && f !== "index.html")) {
  const slug = f.replace(/\.html$/, "");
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
    `<meta property="og:url" content="${esc(absUrl(slug === "overview" ? "" : f))}">`,
    `<meta property="og:image" content="${esc(absUrl(cfg.ogImage))}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(OG_ALT)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    ...(pub ? [`<link rel="canonical" href="${esc(absUrl(slug === "overview" ? "" : f))}">`] : []),
    `<meta name="theme-color" content="#FFFFFF">`,
    `<link rel="icon" href="./favicon.svg" type="image/svg+xml">`,
    `<style id="fs-css">${css}</style>`,
    `<script>window.__FS_PRE__ = ${JSON.stringify(PRE[slug] || {}).replace(/</g, "\\u003c")};</script>`,
    // the Research Lab's pages run filtered queries in the browser: warm the engine's cache from the hub
    ...(slug === "research" ? [`<link rel="prefetch" href="./duckdb/duckdb-eh.wasm" as="fetch" crossorigin>`, `<link rel="prefetch" href="./duckdb/duckdb-browser-eh.worker.js">`] : []),
  ].join("\n");
  const priv = PRIVATE ? [`<meta name="robots" content="noindex, nofollow">`, ...(slug === "alternative_data_research" ? [marketScript] : [])].join("\n") + "\n" : "";
  html = html.replace("</head>", head + "\n" + priv + "</head>");
  if (PRIVATE) html = html.replace(/<title>/, "<title>PRIVATE PREVIEW · ");
  html = html.replace('<div id="root"></div>',
    '<div id="root"></div>\n<noscript><p style="max-width:640px;margin:48px auto;padding:0 20px;font:16px/1.5 Georgia,serif;color:#263543">FraudSignal runs its queries in your browser and needs JavaScript. The underlying data and code are described on the methodology page.</p></noscript>');
  if (html.includes('class="dash-nav"')) throw new Error(`postbuild: navigation shell not removed from ${f}`);
  writeFileSync(join(docs, f), html);
  n++;
  console.log(`postbuild: ${f} (${before} → ${html.length} bytes)`);
}
copyFileSync(join(docs, "overview.html"), join(docs, "index.html"));
if (PRIVATE && existsSync(join(root, "docs", cfg.ogImage))) copyFileSync(join(root, "docs", cfg.ogImage), join(docs, cfg.ogImage));
console.log(`postbuild: ${n} pages processed; overview.html copied to index.html`);

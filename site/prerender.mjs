// Build-time query results ("prerendering"), run after `malloyyo dashboard bundle` and before postbuild.
//
// Every named query in dashboards/<page>.malloy that does not depend on a filter control (a Malloy
// given) returns the same rows for every visitor until the next data update. This script runs those
// queries once, at build time, with the same Malloy model and the same Parquet files the site
// publishes, and writes the rows to build/prerender.json. postbuild.mjs inlines each page's rows into
// its HTML, and useQ() (dashboards/_lib/layout.jsx) uses them instead of starting the in-browser
// database. Pages whose queries are all prerendered therefore never download the 8 MB DuckDB engine;
// queries that depend on a filter still run in the browser as before.
//
// Rows are shaped exactly like the browser runtime's (malloyyo shared/json-rows.ts): dates and
// timestamps become ISO strings and BIGINTs within the safe range become numbers.
// The weekly update rebuilds the site after publishing new data, so these results never go stale.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SingleConnectionRuntime } from "@malloydata/malloy";
import { DuckDBConnection } from "@malloydata/db-duckdb";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "build", "prerender.json");
const OUT_Q = join(root, "build", "queries.json");   // query texts for the "Show the Malloy query" viewer

// --- row shaping: mirror of @malloydata/malloyyo dist/shared/json-rows.ts (MIT, The Malloy Foundation)
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER), MIN_SAFE = -MAX_SAFE;
function jsonValue(v) {
  if (typeof v === "bigint") return v <= MAX_SAFE && v >= MIN_SAFE ? Number(v) : v.toString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(jsonValue);
  if (v !== null && typeof v === "object" && v.constructor === Object) {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = jsonValue(x);
    return o;
  }
  return v;
}
const jsonRows = (result) => (!result.hasSchema ? result.toJSON().queryResult.result : result.data.toObject().map(jsonValue));

/** Top-level statements of a .malloy file: [{ kind: 'query'|'source', name, body }]. */
function statements(text) {
  const lines = text.split("\n");
  const out = [];
  let cur = null;
  for (const line of lines) {
    const m = /^(query|source):\s*([A-Za-z_]\w*)\s+is\b/.exec(line);
    if (m) { cur = { kind: m[1], name: m[2], body: line + "\n" }; out.push(cur); continue; }
    if (/^(import|##|#|\/\/|run:|given:)/.test(line)) { cur = null; continue; }   // annotations and comments end a statement
    if (cur) cur.body += line + "\n";
  }
  return out;
}

/** Names of queries whose result cannot depend on a given (no $GIVEN in them or in a local source they use). */
function filterFreeQueries(text) {
  const st = statements(text);
  const usesGiven = (s) => /\$[A-Z_][A-Z0-9_]*/.test(s);
  const dependentSources = new Set(st.filter((s) => s.kind === "source" && usesGiven(s.body)).map((s) => s.name));
  return st.filter((s) => s.kind === "query" && !usesGiven(s.body)
    && ![...dependentSources].some((n) => new RegExp(`\\b${n}\\b`).test(s.body))).map((s) => s.name);
}

const urlReader = { readURL: async (url) => readFileSync(fileURLToPath(url), "utf8") };
const connection = new DuckDBConnection({ name: "duckdb", databasePath: ":memory:", workingDirectory: root });
const runtime = new SingleConnectionRuntime({ connection, urlReader });

/** For each named query, its text plus the text of the page's own sources it uses (what the viewer shows). */
function queryTexts(text, rel) {
  const st = statements(text);
  const local = st.filter((s) => s.kind === "source");
  const out = {};
  for (const q of st.filter((s) => s.kind === "query")) {
    const used = local.filter((s) => new RegExp(`\\b${s.name}\\b`).test(q.body));
    out[q.name] = { text: [...used.map((s) => s.body.trim()), q.body.trim()].join("\n\n"), file: rel };
  }
  return out;
}

// dashboards/<slug>.malloy (React pages) and site/pages/<slug>.malloy (static pages: home)
const pages = [
  ...readdirSync(join(root, "dashboards")).filter((f) => f.endsWith(".malloy")).sort().map((f) => ["dashboards", f]),
  ...readdirSync(join(root, "site/pages")).filter((f) => f.endsWith(".malloy")).sort().map((f) => ["site/pages", f]),
];
const out = {};
const texts = {};
const t0 = Date.now();
for (const [dir, f] of pages) {
  const slug = f.replace(/\.malloy$/, "");
  if (out[slug]) throw new Error(`prerender: two pages named ${slug}`);
  const file = join(root, dir, f);
  const source = readFileSync(file, "utf8");
  texts[slug] = queryTexts(source, `${dir}/${f}`);
  const names = filterFreeQueries(source);
  const model = runtime.loadModel(pathToFileURL(file));
  out[slug] = {};
  for (const q of names) {
    const result = await model.loadQuery(`run: ${q}`).run({ rowLimit: 5000 });
    const rows = jsonRows(result);
    if (rows.length >= 5000) throw new Error(`prerender: ${slug}.${q} reached the 5,000-row limit`);
    out[slug][q] = rows;
  }
  const bytes = JSON.stringify(out[slug]).length;
  console.log(`prerender: ${slug}: ${names.length} queries, ${(bytes / 1024).toFixed(0)} KB`);
}
await connection.close?.();
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out));
writeFileSync(OUT_Q, JSON.stringify(texts));
console.log(`prerender: ${pages.length} pages in ${((Date.now() - t0) / 1000).toFixed(1)} s → build/prerender.json`);

// Page shell, editorial building blocks and filter controls shared by every page.
import React, { useEffect, useRef, useState } from "react";
import { filters, useGiven, useQuery } from "@malloyyo/dashboard";
import { css } from "./styles.js";
import { fmtInt, monShort } from "./format.js";
import { Header, Footer as SiteFooter, useLang, REPO } from "./shell.jsx";
import { t } from "./i18n.js";
import { initShell, initReveal } from "./behaviour.js";

export { useLang } from "./shell.jsx";
export { t, makeFmt, getLang, label } from "./i18n.js";

/** Interpolate React nodes into a translated string: rich("At {name}: {n}", { name: <b>X</b>, n: 3 }).
    Keeps sentences whole in the dictionaries, so word order can differ between languages. */
export function rich(str, vars = {}) {
  const parts = String(str).split(/\{(\w+)\}/);
  return parts.map((p, i) => (i % 2 ? <React.Fragment key={i}>{vars[p] != null ? vars[p] : `{${p}}`}</React.Fragment> : p));
}
/** t() + rich(): a dictionary sentence with React nodes in its placeholders. */
export const tj = (key, vars) => rich(t(key), vars);

/** Pages inside the Research Lab, for the breadcrumb (i18n keys). */
export const LAB = {
  fraud_intelligence: "lab.crumbExplorer",
  "case-studies": "lab.crumbCases",
  methods: "lab.crumbMethods",
};

// ---------------------------------------------------------------- data status
// Every useQ registers its state here so the page can tell the reader when the in-browser
// database is slow to start or fails (for example a network error while downloading it),
// instead of leaving empty charts on screen indefinitely.
const status = { pending: new Map(), errors: new Map(), succeeded: 0, subs: new Set() };
let qSeq = 0;
const notify = () => status.subs.forEach((f) => f());
export const SLOW_MS = 12000;
export const FAIL_MS = 45000;

// Build-time results (site/prerender.mjs, inlined by postbuild): rows of every query on this page that
// does not depend on a filter. Such a query returns the same rows for every visitor, so it is not run
// again in the browser, and a page whose queries are all prerendered never starts the 8 MB database engine.
const PRE = (typeof window !== "undefined" && window.__FS_PRE__) || {};
export const isPrerendered = (query) => Object.prototype.hasOwnProperty.call(PRE, query);

/** Query a named Malloy query from this page's .malloy file. opts.skip: do not run it (e.g. a state-level
    query before a state is chosen), so the in-browser database is only started when it is really needed. */
export function useQ(query, givens, opts = {}) {
  const pre = isPrerendered(query) ? PRE[query] : null;
  const r0 = useQuery({ query, givens, skip: !!pre || !!opts.skip });
  const r = pre ? { rows: pre, loading: false, error: undefined } : r0;
  const id = useRef(0);
  if (!id.current) id.current = ++qSeq;
  useEffect(() => {
    const k = id.current;
    if (r.loading && !opts.skip) status.pending.set(k, query); else status.pending.delete(k);
    if (r.error) status.errors.set(k, `${query}: ${String(r.error.message || r.error)}`); else status.errors.delete(k);
    if (!r.loading && !r.error && r.rows) status.succeeded++;
    notify();
  }, [r.loading, r.error, r.rows]);
  useEffect(() => () => { status.pending.delete(id.current); status.errors.delete(id.current); notify(); }, []);
  return { rows: opts.skip ? [] : r.rows || [], loading: !opts.skip && r.loading, error: r.error, first: opts.skip ? undefined : (r.rows || [])[0] };
}

function StatusBanner() {
  const [, force] = useState(0);
  const t0 = useRef(typeof performance !== "undefined" ? performance.now() : 0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    status.subs.add(f);
    const timers = [setTimeout(f, SLOW_MS + 50), setTimeout(f, FAIL_MS + 50)];
    return () => { status.subs.delete(f); timers.forEach(clearTimeout); };
  }, []);
  const elapsed = (typeof performance !== "undefined" ? performance.now() : 0) - t0.current;
  const errors = [...status.errors.values()];
  const waiting = status.pending.size > 0 || status.succeeded === 0;
  let state = null;
  if (errors.length) state = "failed";
  else if (waiting && elapsed > FAIL_MS) state = "failed";
  else if (waiting && elapsed > SLOW_MS) state = "slow";
  return (
    <div role="status" aria-live="polite" data-state={state || "ok"}>
      {state && (
        <div className={`status ${state}`}>
          <div className="wrap">
            {state === "slow" ? (
              <span><strong>{t("common.slowTitle")}</strong> {t("common.slowText")}</span>
            ) : (
              <span>
                <strong>{t("common.failTitle")}</strong> {t("common.failText")}
                {errors.length ? <span className="small"> ({errors[0].slice(0, 160)})</span> : null}
              </span>
            )}
            <button type="button" onClick={() => window.location.reload()}>{t("common.reload")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function StyleTag() {
  // The post-build step inlines the same CSS into <head>; in `malloyyo dashboard dev` this tag does it.
  if (typeof document !== "undefined" && document.getElementById("fs-css")) return null;
  return <style>{css}</style>;
}

/** Page frame for the dashboards. meta: i18n key prefix whose metaTitle is used as the document title.
    head: replaces the standard intro (title + standfirst), e.g. the Radar pages' header with an image. */
export function Page({ slug, kicker, title, standfirst, filterBar, hero, head, pageNav, meta, children }) {
  const lang = useLang();
  const lab = LAB[slug];
  useEffect(() => { initShell(); }, []);
  useEffect(() => { initReveal(); });
  useEffect(() => {
    if (meta) document.title = t(`${meta}.metaTitle`);
    document.documentElement.lang = lang;
  }, [lang, meta]);
  return (
    <>
      <StyleTag />
      <a className="skip" href="#main">{t("common.skip")}</a>
      <Header slug={slug} lang={lang} />
      <StatusBanner />
      <main id="main">
        {hero || head || (
          <div className="wrap intro">
            {lab ? (
              <p className="kicker crumb"><a href="./research.html">{t("nav.research.title")}</a><span aria-hidden="true"> / </span>{t(lab)}</p>
            ) : kicker && <p className="kicker">{kicker}</p>}
            <h1>{title}</h1>
            {standfirst && <p className="standfirst">{standfirst}</p>}
          </div>
        )}
        {pageNav && (
          <nav className="pagenav" aria-label={t("common.onThisPage")}>
            <div className="wrap">
              <span className="pn-label">{t("common.onThisPage")}</span>
              {pageNav.map((l) => <a key={l.href} href={l.href} className={l.strong ? "strong" : undefined}>{l.label}</a>)}
            </div>
          </nav>
        )}
        {filterBar && (
          <section className="filters" aria-label={t("common.filters")}>
            <div className="wrap">{filterBar}</div>
          </section>
        )}
        <div className="wrap">{children}</div>
      </main>
      <SiteFooter lang={lang} />
    </>
  );
}

/** The Malloy query behind a chart, shown on request (page queries are inlined by the build as
    window.__FS_QUERIES__ = { name: { text, file } }). Several names can be given. */
export function QueryView({ names }) {
  const Q = (typeof window !== "undefined" && window.__FS_QUERIES__) || {};
  const list = (Array.isArray(names) ? names : [names]).filter((n) => Q[n]);
  if (!list.length) return <div className="query"><p>{t("common.queryIntro")}</p><p className="qname">{[].concat(names).join(", ")}</p></div>;
  return (
    <div className="query">
      <p>{t("common.queryIntro")}</p>
      {list.map((n) => (
        <div key={n}>
          <pre lang="en"><code>{Q[n].text}</code></pre>
        </div>
      ))}
      <p><a href={`${REPO}/blob/main/${Q[list[0]].file}`}>{t("common.queryFile")}</a> · <span className="qname">{Q[list[0]].file}</span></p>
    </div>
  );
}

export function Section({ id, title, intro, children, collapsible = false, open = false }) {
  // Collapsible sections (progressive disclosure) open themselves when the address points at them (#id).
  const ref = useRef(null);
  useEffect(() => {
    if (!collapsible) return undefined;
    const sync = () => { if (ref.current && id && window.location.hash === "#" + id) ref.current.open = true; };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [collapsible, id]);
  if (collapsible) {
    return (
      <details className="section more fold" id={id} ref={ref} open={open || undefined}>
        <summary><h2 id={id ? id + "-h" : undefined}>{title}</h2></summary>
        <div className="body">
          {intro && <div className="section-head">{typeof intro === "string" ? <p>{intro}</p> : intro}</div>}
          {children}
        </div>
      </details>
    );
  }
  return (
    <section className="section" id={id} aria-labelledby={id ? id + "-h" : undefined}>
      {(title || intro) && (
        <div className="section-head">
          {title && <h2 id={id ? id + "-h" : undefined}>{title}</h2>}
          {intro && (typeof intro === "string" ? <p>{intro}</p> : intro)}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = ["blue", "sage", "lavender", "sand", "rose"];
/** items: [{ label, value, unit?, context, tone?, flagged? }] — a row of tinted key figures. */
export function Figures({ items, tones = TONES }) {
  return (
    <div className="figures" style={{ "--n": items.length }}>
      {items.map((f, i) => {
        const tone = f.tone || tones[i % tones.length];
        return (
          <div className={`figure tone-${tone}${f.flagged ? " flagged" : ""}`} key={i}>
            <p className="label">{f.label}</p>
            <p className="value">{f.value}{f.unit && f.value !== "…" ? <span className="unit">{f.unit}</span> : null}</p>
            {f.context && <p className="context">{f.context}</p>}
          </div>
        );
      })}
    </div>
  );
}

/** Expandable explanation block (native <details>, keyboard accessible). */
export function More({ title, children, open = false, id }) {
  return (
    <details className="more" id={id} open={open || undefined}>
      <summary>{title}</summary>
      <div className="body">{children}</div>
    </details>
  );
}

/**
 * A titled chart with units, legend, source line and a "Show data" table view.
 * table: { caption, columns: [{ key, label, numeric?, fmt? }], rows }
 */
export function ChartFrame({ title, sub, legend, source, table, error, children, id, query, tag }) {
  const [show, setShow] = useState(false);
  const [showQ, setShowQ] = useState(false);
  return (
    <figure className="chart" id={id} style={{ margin: "0 0 40px" }}>
      <div className="chart-head">
        {tag && <div style={{ marginBottom: 6 }}>{tag}</div>}
        <h3>{title}</h3>
        {sub && <p className="sub">{sub}</p>}
        {legend && (
          <ul className="legend">
            {legend.map((l, i) => (
              <li key={i}>
                <i className={l.type === "dash" ? "key-dash" : l.type === "box" ? "key-box" : l.type === "dot" ? "key-dot" : "key-line"}
                  style={l.type === "box" || l.type === "dot" ? { background: l.color } : { borderColor: l.color }} />
                {l.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      {error ? <div className="err">{t("common.chartError")} {String(error).slice(0, 200)}</div> : children}
      <figcaption className="chart-foot">
        <span>{source || t("common.srcCfpb")}</span>
        <span className="acts">
          {table && (
            <button type="button" aria-expanded={show} onClick={() => setShow((s) => !s)}>
              {show ? t("common.hideData") : t("common.showData")}
            </button>
          )}
          {query && (
            <button type="button" aria-expanded={showQ} onClick={() => setShowQ((s) => !s)}>
              {showQ ? t("common.hideQuery") : t("common.showQuery")}
            </button>
          )}
        </span>
      </figcaption>
      {table && show && <div style={{ marginTop: 12 }}><DataTable {...table} /></div>}
      {query && showQ && <QueryView names={query} />}
    </figure>
  );
}

export function DataTable({ caption, columns, rows, maxHeight = 420, rowKey, selected, rowClass, minWidth }) {
  return (
    <div className="table-wrap" style={{ maxHeight, overflowY: "auto" }} tabIndex={0} role="region" aria-label={caption || t("common.dataTable")}>
      <table className="data" style={minWidth ? { minWidth } : undefined}>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>{columns.map((c) => <th key={c.key} className={c.numeric ? "n" : undefined} scope="col">{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : i} className={[selected != null && rowKey && rowKey(r) === selected ? "sel" : "", rowClass ? rowClass(r) : ""].join(" ").trim() || undefined}>
              {columns.map((c) => (
                <td key={c.key} className={c.numeric ? "n" : undefined}>{c.render ? c.render(r) : c.fmt ? c.fmt(r[c.key]) : r[c.key] ?? "–"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Note({ kind = "", title, children }) {
  return (
    <aside className={`note ${kind}`}>
      {title && <p><strong>{title}</strong></p>}
      {children}
    </aside>
  );
}

// ---------------------------------------------------------------- controls bound to Malloy givens

/** The year filter's default: every year from 2018 on, open-ended so that a new year appears automatically. */
export const YEARS_ALL = ">= 2018";

/** Year range bound to YEAR_RANGE. The list of years runs from `min` to the year of the latest complete month
    in the published snapshot, so a new year is offered as soon as its first month is complete. Choosing the
    latest year stores an open-ended filter (">= lo") that keeps including later years after future updates. */
export function YearRange({ min = 2018, label }) {
  const g = useGiven("YEAR_RANGE");
  const meta = useQ("site_meta").first;
  const lc = meta && toYM(meta.last_complete_month);
  const max = lc ? lc.y : new Date().getUTCFullYear();
  const partial = lc && lc.m < 12;                       // the latest year is not complete yet
  const v = g.value || YEARS_ALL;
  const th = filters.threshold(v);
  const r = filters.numberRange(v) || (th && (th.op === ">=" || th.op === ">") ? { lo: th.op === ">" ? th.n + 1 : th.n, hi: max } : { lo: min, hi: max });
  const lo = Math.max(min, Math.min(r.lo, max)), hi = Math.max(min, Math.min(r.hi, max));
  const years = [];
  for (let y = min; y <= max; y++) years.push(y);
  const set = (a, b) => {
    const [x, y] = [Math.min(a, b), Math.max(a, b)];
    g.set(y >= max ? `>= ${x}` : filters.between(x, y));
  };
  return (
    <div className="field" role="group" aria-labelledby="yr-l">
      <span className="label" id="yr-l">{label || t("common.years")}</span>
      <div className="range-pair">
        <select aria-label={t("common.fromYear")} value={lo} onChange={(e) => set(+e.target.value, hi)}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="muted small">{t("common.to")}</span>
        <select aria-label={t("common.toYear")} value={hi} onChange={(e) => set(lo, +e.target.value)}>
          {years.map((y) => <option key={y} value={y}>{y === max && partial ? t("common.yearTo", { y, m: monShort(new Date(Date.UTC(y, lc.m - 1, 1))) }) : y}</option>)}
        </select>
      </div>
    </div>
  );
}

const toYM = (v) => { const s = String(v); return /^\d{4}-\d{2}/.test(s) ? { y: +s.slice(0, 4), m: +s.slice(5, 7) } : null; };

/** Single-value select for a filter<string> given; '' = no filter. options: [{ value, text }] */
export function GivenSelect({ name, label, options, allLabel, id }) {
  const g = useGiven(name);
  const cur = (g.value && (filters.values(g.value) || [])[0]) || "";
  const fid = id || `f-${name}`;
  return (
    <div className="field">
      <label htmlFor={fid}>{label}</label>
      <select id={fid} value={cur} onChange={(e) => g.set(e.target.value ? filters.oneOf(e.target.value) : "")}>
        {allLabel !== null && <option value="">{allLabel || t("common.all")}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.text ?? o.value}</option>)}
      </select>
    </div>
  );
}

export function GivenCheck({ name, label }) {
  const g = useGiven(name);
  return (
    <label className="check">
      <input type="checkbox" checked={!!g.value} onChange={(e) => g.set(e.target.checked)} />
      {label}
    </label>
  );
}

export function ResetButton({ values }) {
  const setters = Object.keys(values).map((k) => [k, useGiven(k).set]);
  return (
    <button type="button" className="reset" onClick={() => setters.forEach(([k, set]) => set(values[k]))}>
      {t("common.resetFilters")}
    </button>
  );
}

export const selectedValue = (v) => (v && (filters.values(v) || [])[0]) || "";
export { fmtInt };

// Page shell, editorial building blocks and filter controls shared by every page.
import React, { useEffect, useRef, useState } from "react";
import { filters, useGiven, useQuery } from "@malloyyo/dashboard";
import { css } from "./styles.js";
import { fmtDate, fmtInt, fmtMonthLong } from "./format.js";

// The three consumer tools, then the Research Lab. Report fraud is a separate link at the right.
export const NAV = [
  { slug: "compare", href: "./compare.html", label: "Compare institutions" },
  { slug: "geographic_intelligence", href: "./geographic_intelligence.html", label: "Fraud by state" },
  { slug: "trends", href: "./trends.html", label: "Emerging trends" },
  { slug: "research", href: "./research.html", label: "Research Lab" },
];
/** Pages inside the Research Lab (kept at their original addresses so shared links keep working). */
export const LAB = {
  corporate_risk_monitor: "Corporate Risk Monitor",
  fraud_intelligence: "National trends explorer",
  alternative_data_research: "Enforcement actions and market research",
  methodology: "Methods and sources",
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

/** Query a named Malloy query from this page's .malloy file. */
export function useQ(query, givens) {
  const pre = isPrerendered(query) ? PRE[query] : null;
  const r0 = useQuery({ query, givens, skip: !!pre });
  const r = pre ? { rows: pre, loading: false, error: undefined } : r0;
  const id = useRef(0);
  if (!id.current) id.current = ++qSeq;
  useEffect(() => {
    const k = id.current;
    if (r.loading) status.pending.set(k, query); else status.pending.delete(k);
    if (r.error) status.errors.set(k, `${query}: ${String(r.error.message || r.error)}`); else status.errors.delete(k);
    if (!r.loading && !r.error && r.rows) status.succeeded++;
    notify();
  }, [r.loading, r.error, r.rows]);
  useEffect(() => () => { status.pending.delete(id.current); status.errors.delete(id.current); notify(); }, []);
  return { rows: r.rows || [], loading: r.loading, error: r.error, first: (r.rows || [])[0] };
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
              <span>
                <strong>Still loading the data.</strong> On a first visit the browser downloads the database engine that runs
                this site's queries (about 8 MB compressed). Later visits use the browser cache.
              </span>
            ) : (
              <span>
                <strong>The data could not be loaded.</strong> This is usually a temporary network problem.
                {errors.length ? <span className="small"> ({errors[0].slice(0, 160)})</span> : null}
              </span>
            )}
            <button type="button" onClick={() => window.location.reload()}>Reload the page</button>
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

export function Page({ slug, kicker, title, standfirst, filterBar, hero, pageNav, children }) {
  const meta = useQ("site_meta").first;
  const lab = LAB[slug];
  const current = lab ? "research" : slug;
  return (
    <>
      <StyleTag />
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="wrap">
          <a className="wordmark" href="./" aria-label="FraudSignal, home">Fraud<span>Signal</span></a>
          <nav className="site-nav" aria-label="Sections">
            {NAV.map((n) => (
              <a key={n.slug} href={n.href} aria-current={n.slug === current ? "page" : undefined}>{n.label}</a>
            ))}
            <a className="nav-report" href="./report.html" aria-current={slug === "report" ? "page" : undefined}>Report fraud</a>
          </nav>
        </div>
      </header>
      <StatusBanner />
      <main id="main">
        {hero || (
          <div className="wrap intro">
            {lab ? (
              <p className="kicker crumb"><a href="./research.html">Research Lab</a><span aria-hidden="true"> / </span>{lab}</p>
            ) : kicker && <p className="kicker">{kicker}</p>}
            <h1>{title}</h1>
            {standfirst && <p className="standfirst">{standfirst}</p>}
          </div>
        )}
        {pageNav && (
          <nav className="pagenav" aria-label="On this page">
            <div className="wrap">
              <span className="pn-label">On this page</span>
              {pageNav.map((l) => <a key={l.href} href={l.href} className={l.strong ? "strong" : undefined}>{l.label}</a>)}
            </div>
          </nav>
        )}
        {filterBar && (
          <section className="filters" aria-label="Filters">
            <div className="wrap">{filterBar}</div>
          </section>
        )}
        <div className="wrap">{children}</div>
      </main>
      <Footer meta={meta} />
    </>
  );
}

export function Footer({ meta }) {
  return (
    <footer className="site-footer">
      <div className="wrap cols">
        <div>
          <p className="attr">
            <span className="who">Independent research project by Isabel Sanz Möller</span><br />
            MS Business Analytics — Gonzaga University
          </p>
          <p>
            Complaints in the CFPB database are consumer allegations. They are not verified findings of fraud.
            Nothing on this site is investment advice.
          </p>
        </div>
        <div>
          <p>
            Data: <a href="https://www.consumerfinance.gov/data-research/consumer-complaints/">CFPB Consumer Complaint Database</a>
            {meta ? <> (snapshot of {fmtDate(meta.snapshot_date)}; complete months to {fmtMonthLong(meta.last_complete_month)})</> : null};{" "}
            <a href="https://www.census.gov/programs-surveys/popest.html">U.S. Census Bureau population estimates</a>;{" "}
            <a href="https://www.consumerfinance.gov/enforcement/actions/">CFPB enforcement actions</a>.
          </p>
          {meta && meta.last_updated ? (
            <p className="data-status">
              Last successful update: {fmtDate(meta.last_updated)} (UTC). Coverage: complaints received {fmtDate(meta.date_received_min)} to{" "}
              {fmtDate(meta.date_received_max)}; analysis months January 2018 to {fmtMonthLong(meta.last_complete_month)}.{" "}
              <a href="./update_history.json">Update history (JSON)</a>
            </p>
          ) : null}
          <p className="foot-links">
            <a href="./report.html">Report fraud and get help</a> · <a href="./research.html">Research Lab</a> ·{" "}
            <a href="./methodology.html">Methodology and sources</a>
          </p>
        </div>
      </div>
    </footer>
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
export function ChartFrame({ title, sub, legend, source, table, error, children, id }) {
  const [show, setShow] = useState(false);
  return (
    <figure className="chart" id={id} style={{ margin: "0 0 40px" }}>
      <div className="chart-head">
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
      {error ? <div className="err">This chart could not be loaded: {String(error).slice(0, 200)}</div> : children}
      <figcaption className="chart-foot">
        <span>{source || "Source: CFPB Consumer Complaint Database."}</span>
        {table && (
          <button type="button" aria-expanded={show} onClick={() => setShow((s) => !s)}>
            {show ? "Hide data" : "Show data"}
          </button>
        )}
      </figcaption>
      {table && show && <div style={{ marginTop: 12 }}><DataTable {...table} /></div>}
    </figure>
  );
}

export function DataTable({ caption, columns, rows, maxHeight = 420, rowKey, selected, rowClass, minWidth }) {
  return (
    <div className="table-wrap" style={{ maxHeight, overflowY: "auto" }} tabIndex={0} role="region" aria-label={caption || "Data table"}>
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
export function YearRange({ min = 2018, label = "Years" }) {
  const g = useGiven("YEAR_RANGE");
  const meta = useQ("site_meta").first;
  const lc = meta && toYM(meta.last_complete_month);
  const max = lc ? lc.y : new Date().getUTCFullYear();
  const partial = lc && lc.m < 12;                       // the latest year is not complete yet
  const v = g.value || YEARS_ALL;
  const t = filters.threshold(v);
  const r = filters.numberRange(v) || (t && (t.op === ">=" || t.op === ">") ? { lo: t.op === ">" ? t.n + 1 : t.n, hi: max } : { lo: min, hi: max });
  const lo = Math.max(min, Math.min(r.lo, max)), hi = Math.max(min, Math.min(r.hi, max));
  const years = [];
  for (let y = min; y <= max; y++) years.push(y);
  const set = (a, b) => {
    const [x, y] = [Math.min(a, b), Math.max(a, b)];
    g.set(y >= max ? `>= ${x}` : filters.between(x, y));
  };
  return (
    <div className="field" role="group" aria-labelledby="yr-l">
      <span className="label" id="yr-l">{label}</span>
      <div className="range-pair">
        <select aria-label="From year" value={lo} onChange={(e) => set(+e.target.value, hi)}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="muted small">to</span>
        <select aria-label="To year" value={hi} onChange={(e) => set(lo, +e.target.value)}>
          {years.map((y) => <option key={y} value={y}>{y === max && partial ? `${y} (to ${MONTHS_SHORT[lc.m - 1]})` : y}</option>)}
        </select>
      </div>
    </div>
  );
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const toYM = (v) => { const s = String(v); return /^\d{4}-\d{2}/.test(s) ? { y: +s.slice(0, 4), m: +s.slice(5, 7) } : null; };

/** Single-value select for a filter<string> given; '' = no filter. options: [{ value, text }] */
export function GivenSelect({ name, label, options, allLabel = "All", id }) {
  const g = useGiven(name);
  const cur = (g.value && (filters.values(g.value) || [])[0]) || "";
  const fid = id || `f-${name}`;
  return (
    <div className="field">
      <label htmlFor={fid}>{label}</label>
      <select id={fid} value={cur} onChange={(e) => g.set(e.target.value ? filters.oneOf(e.target.value) : "")}>
        {allLabel != null && <option value="">{allLabel}</option>}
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
      Reset filters
    </button>
  );
}

export const selectedValue = (v) => (v && (filters.values(v) || [])[0]) || "";
export { fmtInt };

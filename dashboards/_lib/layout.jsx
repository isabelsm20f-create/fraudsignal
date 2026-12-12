// Page shell, editorial building blocks and filter controls shared by every page.
import React, { useEffect, useRef, useState } from "react";
import { filters, useGiven, useQuery } from "@malloyyo/dashboard";
import { css } from "./styles.js";
import { fmtDate, fmtInt, fmtMonthLong } from "./format.js";

export const NAV = [
  { slug: "overview", href: "./", label: "Overview" },
  { slug: "fraud_intelligence", href: "./fraud_intelligence.html", label: "Fraud Intelligence" },
  { slug: "geographic_intelligence", href: "./geographic_intelligence.html", label: "Geography" },
  { slug: "corporate_risk_monitor", href: "./corporate_risk_monitor.html", label: "Corporate Risk Monitor" },
  { slug: "alternative_data_research", href: "./alternative_data_research.html", label: "Research" },
  { slug: "methodology", href: "./methodology.html", label: "Methodology & Sources" },
];

// ---------------------------------------------------------------- data status
// Every useQ registers its state here so the page can tell the reader when the in-browser
// database is slow to start or fails (for example a network error while downloading it),
// instead of leaving empty charts on screen indefinitely.
const status = { pending: new Map(), errors: new Map(), succeeded: 0, subs: new Set() };
let qSeq = 0;
const notify = () => status.subs.forEach((f) => f());
export const SLOW_MS = 12000;
export const FAIL_MS = 45000;

/** Query a named Malloy query from this page's .malloy file. */
export function useQ(query, givens) {
  const r = useQuery({ query, givens });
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

export function Page({ slug, kicker, title, standfirst, filterBar, hero, children }) {
  const meta = useQ("site_meta").first;
  return (
    <>
      <StyleTag />
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="wrap">
          <a className="wordmark" href="./" aria-label="FraudSignal, home">Fraud<span>Signal</span></a>
          <nav className="site-nav" aria-label="Sections">
            {NAV.map((n) => (
              <a key={n.slug} href={n.href} aria-current={n.slug === slug ? "page" : undefined}>{n.label}</a>
            ))}
          </nav>
        </div>
      </header>
      <StatusBanner />
      <main id="main">
        {hero || (
          <div className="wrap intro">
            {kicker && <p className="kicker">{kicker}</p>}
            <h1>{title}</h1>
            {standfirst && <p className="standfirst">{standfirst}</p>}
          </div>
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
          <p><a href="./methodology.html">Methodology and sources</a></p>
        </div>
      </div>
    </footer>
  );
}

export function Section({ id, title, intro, children }) {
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

export function YearRange({ min = 2018, max = 2026, label = "Years" }) {
  const g = useGiven("YEAR_RANGE");
  const r = (g.value && filters.numberRange(g.value)) || { lo: min, hi: max };
  const years = [];
  for (let y = min; y <= max; y++) years.push(y);
  const set = (lo, hi) => g.set(filters.between(Math.min(lo, hi), Math.max(lo, hi)));
  return (
    <div className="field" role="group" aria-labelledby="yr-l">
      <span className="label" id="yr-l">{label}</span>
      <div className="range-pair">
        <select aria-label="From year" value={r.lo} onChange={(e) => set(+e.target.value, r.hi)}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="muted small">to</span>
        <select aria-label="To year" value={r.hi} onChange={(e) => set(r.lo, +e.target.value)}>
          {years.map((y) => <option key={y} value={y}>{y === 2026 ? "2026 (to date)" : y}</option>)}
        </select>
      </div>
    </div>
  );
}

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

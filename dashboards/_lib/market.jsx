// Stock-return module for the Research page. Self-contained so the rest of the page does not change
// when the market analysis changes.
//
// Public build (docs/): shows the specification fixed in advance and the status text below. No stock data,
// returns or results are bundled.
// Private local build (`npm run build:private`, output in data_private/, gitignored): site/postbuild.mjs injects
// window.__FS_MARKET__ with AGGREGATE statistics from market/analysis.py (data_private/market/results.json).
// No individual return is included, even privately. Publication of these aggregates waits for confirmation
// that the FactSet academic licence allows it. All wording below is computed from the results, so it stays
// correct whichever way the test comes out.
import React from "react";
import { DataTable, Note, Figures, ChartFrame } from "./layout.jsx";
import { useWidth } from "./charts.jsx";
import { C } from "./styles.js";
import { fmtInt, fmtMonth } from "./format.js";
import { t } from "./i18n.js";

const T = (k, v) => t(`mkt.${k}`, v);

export const MARKET_STATUS = {
  state: "analysis_private", // awaiting_data | analysis_private | published
  get title() { return T("statusTitle"); },
  get text() { return [T("status1"), T("status2")]; },
};

const SPEC_KEYS = ["hyp", "signal", "outcome", "why", "stat", "unc", "rep"];
/** The specification fixed in advance, in the page language. */
export const spec = () => SPEC_KEYS.map((k) => ({ k: T(`spec.${k}K`), v: T(`spec.${k}`) }));

/** Aggregate results, present only in the private local build. */
export const marketResults = () => (typeof window !== "undefined" && window.__FS_MARKET__) || null;

const sgn = (v, d = 2) => (v == null || Number.isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d));
const ciTxt = (c, d = 2) => T("ci", { lo: sgn(c[0], d), hi: sgn(c[1], d) });
const pTxt = (p) => (p == null ? "–" : p < 0.001 ? "< 0.001" : p.toFixed(p < 0.01 ? 3 : 2));
const excludesZero = (c) => c[0] > 0 || c[1] < 0;

/** Key-finding text for the Research page (public build: status only; private build: the result). */
export function marketFinding() {
  const R = marketResults();
  if (!R) return { tone: "rose", h: T("findH"), b: T("findB"), link: { href: "#market", text: T("findLink") } };
  const p = R.primary;
  return {
    tone: "rose",
    h: excludesZero(p.ci95) ? T("pFindAssoc") : T("pFindNull"),
    b: T("pFindB", { n: fmtInt(p.n_obs), rho: sgn(p.estimate, 3), ci: ciTxt(p.ci95, 3) }),
    link: { href: "#market", text: T("pFindLink") },
  };
}

/** Sentence for the page introduction (public: status; private: the completed test and its outcome). */
export function marketIntro() {
  const R = marketResults();
  if (!R) return T("intro");
  const p = R.primary;
  return T(excludesZero(p.ci95) ? "pIntroAssoc" : "pIntroNull", { n: fmtInt(p.n_obs) });
}

/** Horizontal interval plot: point estimate and 95% interval per row, with a zero line. */
function IntervalPlot({ rows, domain, fmt, ariaLabel }) {
  const [ref, width] = useWidth(560);
  const W = Math.max(width, 300);
  const narrow = W < 520;
  const labelW = narrow ? 0 : Math.min(260, W * 0.44);
  const mR = 58, rowH = narrow ? 46 : 34, top = 6, axisH = 28;
  const H = top + rows.length * rowH + axisH;
  const [d0, d1] = domain;
  const x = (v) => labelW + 6 + ((Math.max(d0, Math.min(d1, v)) - d0) / (d1 - d0)) * (W - labelW - mR - 12);
  const ticks = [0, 1, 2, 3, 4].map((i) => d0 + (i * (d1 - d0)) / 4);
  return (
    <div ref={ref} className="plot">
      <svg width={W} height={H} role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={top} y2={H - axisH + 4} stroke={Math.abs(t) < 1e-9 ? C.ink : C.grid} strokeWidth={Math.abs(t) < 1e-9 ? 1.25 : 1} />
            <text x={x(t)} y={H - 8} textAnchor="middle" fontSize="13" fill={C.axisText}>{fmt(t)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const yb = top + i * rowH;
          const y = narrow ? yb + 30 : yb + rowH / 2;
          const col = r.primary ? C.ink : C.blue;
          return (
            <g key={r.label}>
              <text x={narrow ? 6 : 0} y={narrow ? yb + 14 : y + 4.5} fontSize="13.5" fontWeight={r.primary ? 600 : 400} fill={C.ink}>{r.label}</text>
              <line x1={x(r.ci[0])} x2={x(r.ci[1])} y1={y} y2={y} stroke={col} strokeWidth={r.primary ? 3 : 2} strokeLinecap="round" />
              <circle cx={x(r.est)} cy={y} r={r.primary ? 6 : 5} fill={col} stroke="#fff" strokeWidth="2" />
              <text x={W - mR + 8} y={y + 4.5} fontSize="13" fill={C.inkSoft}>{fmt(r.est)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Results({ R }) {
  const p = R.primary, e = R.effect, fv = e.flagged_vs_unflagged;
  const assoc = excludesZero(p.ci95);
  const rob = R.robustness.filter((r) => !r.id.includes("slope"));
  const robAll = R.robustness;
  const robNull = robAll.every((r) => !excludesZero(r.ci95));
  const LABEL = (id) => { const v = T(`rob.${id}`); return v === `mkt.rob.${id}` ? null : v; };
  const rhoRows = [
    { label: T("primaryRow"), est: p.estimate, ci: p.ci95, primary: true },
    ...rob.map((r) => ({ label: LABEL(r.id) || r.label, est: r.estimate, ci: r.ci95 })),
  ];
  const lim = Math.max(0.2, ...rhoRows.map((r) => Math.max(Math.abs(r.ci[0]), Math.abs(r.ci[1]))));
  const dom = [-Math.ceil(lim * 10) / 10, Math.ceil(lim * 10) / 10];
  const md = fv.mean_difference_pp, mdd = fv.median_difference_pp, sl = e.slope_pp_per_sd;
  const grpRows = [
    { label: T("gMean"), est: md.estimate, ci: md.ci95, primary: true },
    { label: T("gMedian"), est: mdd.estimate, ci: mdd.ci95 },
    { label: T("gSlope"), est: sl.estimate, ci: sl.ci95 },
  ];
  const gl = Math.ceil(Math.max(...grpRows.map((r) => Math.max(Math.abs(r.ci[0]), Math.abs(r.ci[1])))));
  const loo = R.leave_one_out;
  const looMin = loo.reduce((a, b) => (b.estimate < a.estimate ? b : a)), looMax = loo.reduce((a, b) => (b.estimate > a.estimate ? b : a));
  const looSign = loo.every((x) => Math.sign(x.estimate) === Math.sign(p.estimate));
  const expl = R.exploratory;
  const minQ = Math.min(...expl.map((x) => x.q_bh));
  const nSig = expl.filter((x) => x.q_bh < 0.05).length;

  return (
    <div id="market-results">
      <Note kind="caution" title={T("privTitle")}>
        <p>{T("privText")}</p>
      </Note>

      <div className={`note ${assoc ? "finding" : "info"}`} style={{ margin: "0 0 18px" }}>
        <p style={{ fontFamily: "Georgia, serif", fontSize: 24, lineHeight: 1.25, margin: "0 0 8px" }}>
          {assoc ? T("headAssoc") : T("headNull")}
        </p>
        <p style={{ margin: 0 }}>{T("testLine", { rho: sgn(p.estimate, 3), ci: ciTxt(p.ci95, 3), p: pTxt(p.p_perm) })} {assoc ? T("ruleAssoc") : T("ruleNull")}</p>
      </div>

      <Figures items={[
        { tone: "lavender", label: T("fig1"), value: sgn(p.estimate, 3), context: T("int95", { ci: ciTxt(p.ci95, 3) }) },
        { tone: "blue", label: T("fig2"), value: fmtInt(p.n_obs), context: T("fig2c", { m: p.n_months, a: fmtMonth(p.first_signal_month + "-01"), b: fmtMonth(p.last_signal_month + "-01"), c: p.n_issuers }) },
        { tone: "sage", label: T("fig3"), value: pTxt(p.p_perm), context: T("fig3c") },
        { tone: "sand", label: T("fig4"), value: sgn(sl.estimate, 2), unit: T("pp"), context: T("fig4c", { ci: ciTxt(sl.ci95, 2) }) },
      ]} />

      {!assoc && (
        <div style={{ marginTop: 22 }}>
          <Note kind="finding" title={T("nullTitle")}>
            <p>{T("null1")}</p>
            <p>{T("null2", { lo: sgn(p.ci95[0], 2), hi: sgn(p.ci95[1], 2), slo: sgn(sl.ci95[0], 2), shi: sgn(sl.ci95[1], 2) })}</p>
          </Note>
        </div>
      )}

      <div className="grid-2" style={{ marginTop: 28 }}>
        <ChartFrame
          title={T("rhoTitle")}
          sub={T("rhoSub")}
          source={T("rhoSource")}
          table={{ columns: [{ key: "label", label: T("specCol") }, { key: "est", label: "ρ", numeric: true, fmt: (v) => sgn(v, 3) }, { key: "ci", label: T("int95Col"), render: (r) => ciTxt(r.ci, 3) }], rows: rhoRows }}
        >
          <IntervalPlot rows={rhoRows} domain={dom} fmt={(v) => sgn(v, 2)}
            ariaLabel={T("rhoAria", { n: rob.length }) + (robNull && !assoc ? T("rhoAriaNull") : "")} />
        </ChartFrame>
        <ChartFrame
          title={T("gapTitle")}
          sub={T("gapSub")}
          source={T("gapSource", { f: fmtInt(fv.flagged.n), u: fmtInt(fv.unflagged.n) })}
          table={{ columns: [{ key: "g", label: T("group") }, { key: "n", label: T("coMonths"), numeric: true, fmt: fmtInt }, { key: "m", label: T("meanPp"), numeric: true, fmt: (v) => sgn(v, 2) }, { key: "md", label: T("medianPp"), numeric: true, fmt: (v) => sgn(v, 2) }, { key: "s", label: T("sharePos"), numeric: true, fmt: (v) => `${Math.round(v * 100)}%` }],
            rows: [{ g: T("flagged"), n: fv.flagged.n, m: fv.flagged.mean_pp, md: fv.flagged.median_pp, s: fv.flagged.share_positive }, { g: T("notFlagged"), n: fv.unflagged.n, m: fv.unflagged.mean_pp, md: fv.unflagged.median_pp, s: fv.unflagged.share_positive }] }}
        >
          <IntervalPlot rows={grpRows} domain={[-gl, gl]} fmt={(v) => sgn(v, 1)}
            ariaLabel={T("gapAria")} />
          <p className="small muted" style={{ margin: "8px 0 0" }}>{T("gapNote", { fm: sgn(fv.flagged.mean_pp), um: sgn(fv.unflagged.mean_pp), fmd: sgn(fv.flagged.median_pp), umd: sgn(fv.unflagged.median_pp) })}</p>
        </ChartFrame>
      </div>

      <div className="grid-2" style={{ marginTop: 8 }}>
        <div className="prose">
          <h3>{T("looTitle")}</h3>
          <p>{T("loo", { lo: sgn(looMin.estimate, 3), loX: looMin.excluded, hi: sgn(looMax.estimate, 3), hiX: looMax.excluded })}{looSign ? T("looSign") : ""}. {robNull === !assoc ? T("robSame") : T("robDiff")}</p>
          <h3>{T("explTitle")}</h3>
          <p>{T("expl", { n: expl.length })} {nSig === 0 ? T("explNone", { q: minQ.toFixed(2) }) : T("explSome", { n: nSig })} {T("explNot")}</p>
        </div>
        <DataTable maxHeight={380} caption={T("explCaption")}
          columns={[{ key: "label", label: T("check") }, { key: "estimate", label: "ρ", numeric: true, fmt: (v) => sgn(v, 3) }, { key: "p_perm", label: "p", numeric: true, fmt: pTxt }, { key: "q_bh", label: "q", numeric: true, fmt: (v) => v.toFixed(2) }, { key: "n_obs", label: "n", numeric: true, fmt: fmtInt }]}
          rows={expl} />
      </div>

      <div className="grid-2 prose" style={{ marginTop: 18 }}>
        <div>
          <h3>{T("showsTitle")}</h3>
          <p>{assoc
            ? T("showsAssoc")
            : T("showsNull", { a: fmtMonth(p.first_signal_month + "-01"), b: fmtMonth(p.last_signal_month + "-01") }) + (robNull ? T("showsNullAll") : "") + "."}</p>
        </div>
        <div>
          <h3>{T("notTitle")}</h3>
          <p>{T("notText", { n: p.n_months })}</p>
        </div>
      </div>
    </div>
  );
}

/** sample: rs_market_sample row { issuer_months, companies, first_month, last_month } */
export function MarketModule({ sample }) {
  const R = marketResults();
  return (
    <>
      {R && <Results R={R} />}
      <div className="grid-3-2" style={R ? { marginTop: 28 } : undefined}>
        <DataTable maxHeight={9999} caption={T("specCaption")}
          columns={[{ key: "k", label: T("element") }, { key: "v", label: T("specCol") }]} rows={spec()} />
        <div>
          {!R && (
            <Note kind="caution" title={MARKET_STATUS.title}>
              {MARKET_STATUS.text.map((x, i) => <p key={i}>{x}</p>)}
            </Note>
          )}
          <Note kind="info" title={T("sideTitle")}>
            <p>{sample ? T("side", { n: fmtInt(sample.issuer_months), c: sample.companies, a: fmtMonth(sample.first_month), b: fmtMonth(sample.last_month) }) : "…"}</p>
          </Note>
          <p className="small muted">{T("followUps")}</p>
        </div>
      </div>
    </>
  );
}

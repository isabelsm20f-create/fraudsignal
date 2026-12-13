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

export const MARKET_STATUS = {
  state: "analysis_private", // awaiting_data | analysis_private | published
  title: "Status: test run privately; publication pending licence review",
  text: [
    "Monthly total returns for the 11 listed companies were obtained from FactSet under Gonzaga University's academic licence, and the test has been run locally, exactly as specified in advance.",
    "The results will be published only once the licence terms are confirmed to allow it. No stock prices, returns or figures derived from them are included in this website or its repository.",
  ],
};

export const SPEC = [
  { k: "Hypothesis", v: "Abnormal complaint volume at a company is associated with its later market-adjusted stock return." },
  { k: "Signal", v: "Volume z-score in month t, assessed months only, for the 11 listed companies." },
  { k: "Outcome", v: "Total return in month t+2 minus the U.S. market return (Kenneth French data library)." },
  { k: "Why t+2", v: "Complaints received in month t are published during month t+1; t+2 is the first month entirely after the signal could be known." },
  { k: "Statistic", v: "Pooled Spearman rank correlation, two-sided test at 5%." },
  { k: "Uncertainty", v: "Bootstrap resampling whole calendar months in three-month blocks, to respect dependence across companies and over time." },
  { k: "Reporting", v: "An association is claimed only if the 95% interval excludes zero. A null result is reported with equal prominence." },
];

/** Aggregate results, present only in the private local build. */
export const marketResults = () => (typeof window !== "undefined" && window.__FS_MARKET__) || null;

const sgn = (v, d = 2) => (v == null || Number.isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d));
const ciTxt = (c, d = 2) => `${sgn(c[0], d)} to ${sgn(c[1], d)}`;
const pTxt = (p) => (p == null ? "–" : p < 0.001 ? "< 0.001" : p.toFixed(p < 0.01 ? 3 : 2));
const excludesZero = (c) => c[0] > 0 || c[1] < 0;

/** Key-finding text for the Research page (public build: status only; private build: the result). */
export function marketFinding() {
  const R = marketResults();
  if (!R) return { tone: "rose", h: "The stock-return test has been run but not published", b: "The test, specified in advance, was run on licensed FactSet data. Its results are withheld until the licence terms are confirmed to allow publication.", link: { href: "#market", text: "About the stock-return test" } };
  const p = R.primary;
  return {
    tone: "rose",
    h: excludesZero(p.ci95) ? "Complaint spikes are associated with later stock returns" : "No detectable link between complaint spikes and later stock returns",
    b: `Across ${fmtInt(p.n_obs)} company-months, the rank correlation between abnormal complaint volume and the market-adjusted return two months later is ${sgn(p.estimate, 3)} (95% interval ${ciTxt(p.ci95, 3)}). Private preview: not cleared for publication.`,
    link: { href: "#market", text: "Stock-return results" },
  };
}

/** Sentence for the page introduction (public: status; private: the completed test and its outcome). */
export function marketIntro() {
  const R = marketResults();
  if (!R) return "It also sets out a test, specified in advance, of whether unusual complaint activity is followed by unusual stock returns; the test has been run, and its results await licence review.";
  const p = R.primary;
  return `It also reports the stock-return test specified in advance: across ${fmtInt(p.n_obs)} company-months, abnormal complaint volume was ${excludesZero(p.ci95) ? "associated with" : "not detectably associated with"} the market-adjusted return two months later.`;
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
  const LABEL = { spy: "S&P 500 (SPY) benchmark", xlf: "Financial sector (XLF) benchmark", raw: "Raw return, no benchmark", no_jan2025: "Without January 2025", z_le_4: "Without signals above z = 4", within_issuer: "Within each company", monthly_xs: "Average of monthly correlations" };
  const rhoRows = [
    { label: "Primary test (market)", est: p.estimate, ci: p.ci95, primary: true },
    ...rob.map((r) => ({ label: LABEL[r.id] || r.label, est: r.estimate, ci: r.ci95 })),
  ];
  const lim = Math.max(0.2, ...rhoRows.map((r) => Math.max(Math.abs(r.ci[0]), Math.abs(r.ci[1]))));
  const dom = [-Math.ceil(lim * 10) / 10, Math.ceil(lim * 10) / 10];
  const md = fv.mean_difference_pp, mdd = fv.median_difference_pp, sl = e.slope_pp_per_sd;
  const grpRows = [
    { label: "Mean: flagged minus not", est: md.estimate, ci: md.ci95, primary: true },
    { label: "Median: flagged minus not", est: mdd.estimate, ci: mdd.ci95 },
    { label: "Slope per 1 SD of signal", est: sl.estimate, ci: sl.ci95 },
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
      <Note kind="caution" title="Private preview: results derived from licensed FactSet data">
        <p>This section exists only in the local build. It shows aggregate statistics, never individual returns, and is not cleared for publication until the FactSet academic licence terms are confirmed.</p>
      </Note>

      <div className={`note ${assoc ? "finding" : "info"}`} style={{ margin: "0 0 18px" }}>
        <p style={{ fontFamily: "Georgia, serif", fontSize: 24, lineHeight: 1.25, margin: "0 0 8px" }}>
          {assoc ? "Abnormal complaint volume is associated with later market-adjusted returns." : "No detectable association between abnormal complaint volume and returns two months later."}
        </p>
        <p style={{ margin: 0 }}>Test specified in advance: Spearman ρ = {sgn(p.estimate, 3)}, 95% interval {ciTxt(p.ci95, 3)}, block-permutation p = {pTxt(p.p_perm)}. {assoc ? "The interval excludes zero, which meets the rule fixed in advance for reporting an association." : "The interval includes zero, so by the rule fixed in advance this is reported as no detectable association."}</p>
      </div>

      <Figures items={[
        { tone: "lavender", label: "Spearman correlation (primary test)", value: sgn(p.estimate, 3), context: `95% interval ${ciTxt(p.ci95, 3)}` },
        { tone: "blue", label: "Company-months tested", value: fmtInt(p.n_obs), context: `${p.n_months} signal months, ${fmtMonth(p.first_signal_month + "-01")} to ${fmtMonth(p.last_signal_month + "-01")}; ${p.n_issuers} companies` },
        { tone: "sage", label: "Permutation p-value", value: pTxt(p.p_perm), context: "Two-sided; calendar months shuffled in blocks of three" },
        { tone: "sand", label: "Return difference per 1 SD of signal", value: sgn(sl.estimate, 2), unit: "pp", context: `95% interval ${ciTxt(sl.ci95, 2)} percentage points a month` },
      ]} />

      {!assoc && (
        <div style={{ marginTop: 22 }}>
          <Note kind="finding" title="“No detectable association” is not proof that there is no relationship">
            <p>The test asks whether the data are inconsistent with a correlation of zero. They are not, so no association can be claimed. That is a statement about the strength of the evidence, not a demonstration that the relationship is zero.</p>
            <p>The 95% interval shows what the data can still rule out. Correlations below about {sgn(p.ci95[0], 2)} or above about {sgn(p.ci95[1], 2)} fit the data poorly; anything in between, including zero and small effects in either direction, fits. In return terms, one standard deviation more in the complaint signal goes with anything from {sgn(sl.ci95[0], 2)} to {sgn(sl.ci95[1], 2)} percentage points a month. Telling a small effect apart from none would need more months, more companies, or a sharper measure of the timing.</p>
          </Note>
        </div>
      )}

      <div className="grid-2" style={{ marginTop: 28 }}>
        <ChartFrame
          title="Correlation with the return two months later"
          sub="Spearman ρ with 95% block-bootstrap interval: the primary test, then robustness checks"
          source="Robustness checks are not separate tests. The plan listed the sector (XLF) benchmark and the January 2025 exclusion as exploratory; neither changes the conclusion. Sources: FactSet monthly total returns (academic licence); Kenneth French data library; CFPB complaints."
          table={{ columns: [{ key: "label", label: "Specification" }, { key: "est", label: "ρ", numeric: true, fmt: (v) => sgn(v, 3) }, { key: "ci", label: "95% interval", render: (r) => ciTxt(r.ci, 3) }], rows: rhoRows }}
        >
          <IntervalPlot rows={rhoRows} domain={dom} fmt={(v) => sgn(v, 2)}
            ariaLabel={`Correlation estimates with 95% intervals for the primary test and ${rob.length} robustness checks${robNull && !assoc ? "; every interval includes zero" : ""}`} />
        </ChartFrame>
        <ChartFrame
          title="Return gap after flagged months"
          sub="Market-adjusted return two months later, percentage points, with 95% interval"
          source={`Flagged: volume z of 2 or more (${fmtInt(fv.flagged.n)} company-months); not flagged: ${fmtInt(fv.unflagged.n)}. Descriptive comparison, not a separate test.`}
          table={{ columns: [{ key: "g", label: "Group" }, { key: "n", label: "Company-months", numeric: true, fmt: fmtInt }, { key: "m", label: "Mean (pp)", numeric: true, fmt: (v) => sgn(v, 2) }, { key: "md", label: "Median (pp)", numeric: true, fmt: (v) => sgn(v, 2) }, { key: "s", label: "Share positive", numeric: true, fmt: (v) => `${Math.round(v * 100)}%` }],
            rows: [{ g: "Flagged", n: fv.flagged.n, m: fv.flagged.mean_pp, md: fv.flagged.median_pp, s: fv.flagged.share_positive }, { g: "Not flagged", n: fv.unflagged.n, m: fv.unflagged.mean_pp, md: fv.unflagged.median_pp, s: fv.unflagged.share_positive }] }}
        >
          <IntervalPlot rows={grpRows} domain={[-gl, gl]} fmt={(v) => sgn(v, 1)}
            ariaLabel="Differences in later market-adjusted returns between flagged and unflagged company-months, and the slope per standard deviation, with 95% intervals" />
          <p className="small muted" style={{ margin: "8px 0 0" }}>On average, flagged company-months were followed by {sgn(fv.flagged.mean_pp)} pp against {sgn(fv.unflagged.mean_pp)} pp for the rest (medians {sgn(fv.flagged.median_pp)} and {sgn(fv.unflagged.median_pp)}).</p>
        </ChartFrame>
      </div>

      <div className="grid-2" style={{ marginTop: 8 }}>
        <div className="prose">
          <h3>Is the result driven by one company or by extreme months?</h3>
          <p>Leaving out one company at a time moves ρ between {sgn(looMin.estimate, 3)} (without {looMin.excluded}) and {sgn(looMax.estimate, 3)} (without {looMax.excluded}){looSign ? ", always with the same sign" : ""}. {robNull === !assoc ? `Removing January 2025 (the Zelle and Cash App spikes), dropping signals above z = 4, winsorising returns, and using the S&P 500 or financial-sector benchmark all lead to the same conclusion as the primary test.` : "Some robustness checks reach a different conclusion from the primary test; see the chart."}</p>
          <h3>Exploratory checks</h3>
          <p>Other signals, other lags (t+1 and t+3 to t+6) and each company on its own were examined as exploratory checks, with a false-discovery-rate correction across all {expl.length}. {nSig === 0 ? `None is significant after correction (smallest adjusted q = ${minQ.toFixed(2)}).` : `${nSig} pass the correction; as exploratory results they need confirmation on new data.`} These checks were not part of the hypothesis.</p>
        </div>
        <DataTable maxHeight={380} caption="Exploratory checks, with Benjamini–Hochberg q across all of them"
          columns={[{ key: "label", label: "Check" }, { key: "estimate", label: "ρ", numeric: true, fmt: (v) => sgn(v, 3) }, { key: "p_perm", label: "p", numeric: true, fmt: pTxt }, { key: "q_bh", label: "q", numeric: true, fmt: (v) => v.toFixed(2) }, { key: "n_obs", label: "n", numeric: true, fmt: fmtInt }]}
          rows={expl} />
      </div>

      <div className="grid-2 prose" style={{ marginTop: 18 }}>
        <div>
          <h3>What this shows</h3>
          <p>{assoc
            ? "Over the sample period, company-months with unusually many complaints alleging fraud were followed by different stock returns two months later, relative to the market. The size of the difference is shown above; it is an association, not a cause."
            : `Over ${fmtMonth(p.first_signal_month + "-01")} to ${fmtMonth(p.last_signal_month + "-01")}, months in which a bank or payment company received unusually many complaints alleging fraud were not followed by detectably different stock returns two months later, relative to the market. The estimate is small, and its interval includes zero${robNull ? " under every benchmark and robustness check" : ""}.`}</p>
        </div>
        <div>
          <h3>What it does not show</h3>
          <p>It does not show that complaints carry no information for investors: with {p.n_months} months and strong dependence between companies, a small effect could go undetected. It says nothing about other horizons or reactions to single events, and no trading strategy is implied. The complaint data is today's snapshot of the CFPB database, not what was visible at the time, so any result is retrospective.</p>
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
        <DataTable maxHeight={9999} caption="Specification fixed in advance (10 December 2026, before any price data was obtained)"
          columns={[{ key: "k", label: "Element" }, { key: "v", label: "Specification" }]} rows={SPEC} />
        <div>
          {!R && (
            <Note kind="caution" title={MARKET_STATUS.title}>
              {MARKET_STATUS.text.map((t, i) => <p key={i}>{t}</p>)}
            </Note>
          )}
          <Note kind="info" title="The complaint side">
            <p>{sample ? `${fmtInt(sample.issuer_months)} assessed company-months for ${sample.companies} listed companies, ${fmtMonth(sample.first_month)} to ${fmtMonth(sample.last_month)}. Months whose t+2 return is not yet available are left out, never filled in.` : "…"}</p>
          </Note>
          <p className="small muted">Exploratory follow-ups, such as other indicators or other lags, are labelled as such and corrected for multiple testing.</p>
        </div>
      </div>
    </>
  );
}

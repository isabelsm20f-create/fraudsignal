// FraudSignal design tokens and stylesheet. Plain JS (no JSX) so the post-build step can
// also import it and inline the CSS into each page's <head> (no flash of unstyled content).
//
// Colour roles
// - Surfaces and text: the brand palette as given.
// - Pastels (#A9BED5 …): accent rules and, mixed 30% with white, tinted panels ("tints").
//   Never a mark or text colour on their own: none reaches 3:1 against white.
//   Text on tints: ink (>= 10.5:1) or inkSoft #4F5B6B (>= 5.8:1); never `muted` (4.2:1 on tints).
// - Chart marks: deeper steps of the SAME five hues, checked with the dataviz validator
//   (lightness band, chroma floor, colour-blind separation >= 8 ΔE, normal-vision >= 15 ΔE,
//   >= 3:1 contrast). Order is fixed: never cycled.
// - Sequential (map): one-hue dusty-blue ramp, validated as ordinal.

export const C = {
  bg: "#FFFFFF",
  bg2: "#F5F5F2",
  ink: "#263543",
  inkSoft: "#4F5B6B",
  muted: "#667085",
  axisText: "#5A6577",
  line: "#E2E6EA",
  pastel: { blue: "#A9BED5", sage: "#B8C9B5", rose: "#DDB4AD", lavender: "#CEC4DF", sand: "#E9D6AE" },
  tint: { blue: "#E5ECF2", sage: "#EAEFE9", rose: "#F5E9E6", lavender: "#F0EDF5", sand: "#F8F3E7" },
  // categorical marks, fixed order: 1 blue, 2 sand, 3 rose, 4 lavender, 5 sage
  series: ["#4178B0", "#8A6911", "#CA796C", "#8C70B4", "#5C9053"],
  blue: "#4178B0",
  sand: "#8A6911",
  rose: "#CA796C",
  lavender: "#8C70B4",
  sage: "#5C9053",
  // sequential ramp (light -> dark), dusty-blue hue
  seq: ["#93B5DA", "#719BC7", "#5381B1", "#376899", "#224F7C"],
  // diverging for z-scores: blue arm (below baseline) · neutral · rose arm (above baseline)
  div: { lo2: "#638EBD", lo1: "#91B0D2", mid: "#DCDEE1", hi1: "#D59C93", hi2: "#C07267", hi3: "#A04F44" },
  grid: "#E9ECEF",
  axis: "#98A2B3",
};

export const FONT_SERIF = 'Georgia, "Times New Roman", Times, serif';
export const FONT_SANS =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif';

const tones = Object.keys(C.tint)
  .map((k) => `.tone-${k} { background: ${C.tint[k]}; --accent: ${C.pastel[k]}; }`)
  .join("\n");

export const css = `
:root { color-scheme: light; --header-h: 60px; }
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-padding-top: calc(var(--header-h) + 16px); }
html, body { margin: 0; background: ${C.bg}; color: ${C.ink}; }
body { font: 16px/1.55 ${FONT_SANS}; font-feature-settings: "kern"; -webkit-font-smoothing: antialiased; }
#root { min-height: 100vh; }
a { color: ${C.ink}; text-decoration-color: ${C.axis}; text-underline-offset: 3px; }
a:hover { text-decoration-color: ${C.ink}; }
:focus-visible { outline: 2px solid ${C.blue}; outline-offset: 2px; border-radius: 2px; }
.num, table td.n, table th.n { font-variant-numeric: tabular-nums lining-nums; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
.skip { position: absolute; left: -9999px; top: 8px; background: ${C.ink}; color: #fff; padding: 8px 12px; z-index: 40; }
.skip:focus { left: 12px; }
${tones}

.wrap { max-width: 1264px; margin: 0 auto; padding: 0 32px; }
@media (max-width: 720px) { .wrap { padding: 0 18px; } }

/* header: sticky */
.site-header { position: sticky; top: 0; z-index: 30; background: rgba(255,255,255,0.97); border-bottom: 1px solid ${C.line}; }
.site-header .wrap { display: flex; align-items: center; gap: 44px; min-height: var(--header-h); }
.wordmark { font-family: ${FONT_SERIF}; font-size: 25px; letter-spacing: -0.01em; color: ${C.ink}; text-decoration: none; white-space: nowrap; line-height: 1; }
.wordmark span { color: ${C.inkSoft}; font-style: italic; }
.site-nav { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; flex: 1; align-self: stretch; }
.site-nav::-webkit-scrollbar { display: none; }
.site-nav a { display: flex; align-items: center; font-size: 15px; font-weight: 500; color: #3D4B59; text-decoration: none; white-space: nowrap; padding: 0 12px; border-bottom: 3px solid transparent; border-top: 3px solid transparent; }
.site-nav a:hover { color: ${C.ink}; background: ${C.bg2}; }
.site-nav a[aria-current="page"] { color: ${C.ink}; font-weight: 600; border-bottom-color: ${C.ink}; }
.site-nav a:first-child { margin-left: -12px; }
@media (max-width: 900px) {
  :root { --header-h: 92px; }
  .site-header .wrap { gap: 0; flex-direction: column; align-items: stretch; padding-top: 10px; }
  .wordmark { align-self: flex-start; font-size: 22px; padding-bottom: 6px; }
  .site-nav { min-width: 0; max-width: 100%; min-height: 44px; }
  .site-nav a { font-size: 14.5px; padding: 0 10px; }
  .site-nav a:first-child { margin-left: -10px; }
}

/* status banner (data loading problems) */
.status { border-bottom: 1px solid ${C.line}; font-size: 14.5px; }
.status .wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; padding-top: 10px; padding-bottom: 10px; }
.status button { font: inherit; font-size: 14px; font-weight: 600; color: ${C.ink}; background: #fff; border: 1px solid ${C.ink}; border-radius: 2px; padding: 5px 12px; cursor: pointer; }
.status.slow { background: ${C.tint.sand}; }
.status.failed { background: ${C.tint.rose}; }
/* the runtime's developer error panel duplicates the banner when the data engine fails to load */
body:has([role=status][data-state=failed]) pre[style*="crimson"] { display: none; }

/* page intro */
.intro { padding-top: 40px; padding-bottom: 28px; }
.kicker { font-size: 12.5px; font-weight: 600; letter-spacing: 0.09em; text-transform: uppercase; color: ${C.inkSoft}; margin: 0 0 12px; }
h1 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: 44px; line-height: 1.1; letter-spacing: -0.015em; margin: 0 0 16px; max-width: 980px; }
.standfirst { font-size: 19px; line-height: 1.5; color: #3D4B59; max-width: 860px; margin: 0; }
@media (max-width: 720px) { h1 { font-size: 31px; } .standfirst { font-size: 17px; } .intro { padding-top: 26px; padding-bottom: 20px; } }

h2 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: 30px; line-height: 1.18; letter-spacing: -0.01em; margin: 0 0 6px; }
h3 { font-size: 17px; font-weight: 600; line-height: 1.35; margin: 0; }
p { margin: 0 0 14px; }
.prose { max-width: 760px; }
.prose.wide, .grid-2.prose, .grid-3-2.prose, .grid-2-1.prose { max-width: none; }
.prose p, .prose li { color: #33414F; }
.prose ul { padding-left: 20px; margin: 0 0 14px; }
.prose li { margin-bottom: 6px; }
.muted { color: ${C.muted}; }
.soft { color: ${C.inkSoft}; }   /* secondary text on tinted panels */
.small { font-size: 14px; }

/* sections */
.section { padding: 36px 0 4px; border-top: 1px solid ${C.line}; }
.section:first-of-type { border-top: 0; }
.section-head { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin-bottom: 22px; max-width: 860px; }
.section-head p { color: #3D4B59; margin: 0; }
.grid-2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 44px; }
.grid-3-2 { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 44px; }
.grid-2-1 { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 44px; }
@media (max-width: 960px) { .grid-2, .grid-3-2, .grid-2-1 { grid-template-columns: minmax(0, 1fr); gap: 32px; } }

/* filters */
.filters { background: ${C.bg2}; border-bottom: 1px solid ${C.line}; }
.filters .wrap { display: flex; flex-wrap: wrap; gap: 12px 28px; align-items: flex-end; padding-top: 14px; padding-bottom: 14px; }
.field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.field > label, .field > .label { font-size: 12.5px; font-weight: 600; color: ${C.inkSoft}; letter-spacing: 0.02em; }
.field select { font: inherit; font-size: 15px; color: ${C.ink}; background: ${C.bg}; border: 1px solid #B9C2CC; border-radius: 2px; padding: 8px 32px 8px 11px; min-width: 120px; max-width: 320px;
  appearance: none; -webkit-appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23263543' stroke-width='1.5'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 11px center; }
.field select:hover { border-color: ${C.ink}; }
.field.big select { font-size: 17px; font-weight: 600; padding: 10px 36px 10px 12px; min-width: 300px; max-width: 420px; }
.range-pair { display: flex; align-items: center; gap: 8px; }
.range-pair select { min-width: 88px; }
.check { display: flex; gap: 9px; align-items: center; font-size: 14.5px; padding: 8px 0; cursor: pointer; }
.check input { width: 16px; height: 16px; accent-color: ${C.ink}; margin: 0; }
.reset { font: inherit; font-size: 14px; background: none; border: 0; color: ${C.ink}; text-decoration: underline; text-decoration-color: ${C.axis}; text-underline-offset: 3px; cursor: pointer; padding: 8px 0; }
.pagenav { background: ${C.bg2}; border-bottom: 1px solid ${C.line}; }
.pagenav .wrap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 22px; padding-top: 12px; padding-bottom: 12px; font-size: 15px; }
.pagenav .pn-label { font-size: 12.5px; font-weight: 600; letter-spacing: 0.09em; text-transform: uppercase; color: ${C.inkSoft}; margin-right: 4px; }
.pagenav a { color: ${C.ink}; text-decoration: none; border-bottom: 1px solid transparent; }
.pagenav a:hover, .pagenav a:focus-visible { border-bottom-color: ${C.ink}; }
.pagenav a.strong { font-weight: 600; background: ${C.tint.rose}; padding: 2px 8px; border-bottom: 2px solid ${C.pastel.rose}; }
.findings .go { margin: 10px 0 0; font-size: 15px; }
.filter-note { font-size: 13px; color: ${C.inkSoft}; flex-basis: 100%; margin: -2px 0 0; }

/* key figures: tinted cells with a pastel rule */
.figures { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 3px; margin: 0 0 30px; }
.figure { padding: 16px 20px 18px; border-top: 3px solid var(--accent, ${C.pastel.blue}); }
.figure .label { font-size: 13.5px; font-weight: 600; color: ${C.inkSoft}; margin: 0 0 8px; line-height: 1.35; }
.figure .value { font-size: 40px; line-height: 1.05; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums lining-nums; margin: 0 0 8px; color: ${C.ink}; }
.figure .value .unit { font-size: 17px; font-weight: 500; letter-spacing: 0; color: ${C.inkSoft}; margin-left: 4px; }
.figure .context { font-size: 13.5px; color: ${C.inkSoft}; margin: 0; line-height: 1.4; }
.figure.flagged .value { color: #8A3B30; }
@media (max-width: 960px) { .figures { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
@media (max-width: 480px) { .figures { grid-template-columns: minmax(0, 1fr); } .figure .value { font-size: 34px; } }

/* chart frame */
.chart { margin: 0 0 36px; min-width: 0; }
.chart-head { margin: 0 0 12px; }
.chart-head h3 { font-size: 18px; }
.chart-head .sub { font-size: 14.5px; color: ${C.muted}; margin: 3px 0 0; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 20px; font-size: 14px; color: ${C.ink}; margin: 10px 0 0; padding: 0; list-style: none; }
.legend li { display: inline-flex; align-items: center; gap: 7px; }
.key-line { width: 20px; height: 0; border-top: 2.5px solid; display: inline-block; }
.key-dash { width: 20px; height: 0; border-top: 2.5px dashed; display: inline-block; }
.key-box { width: 14px; height: 10px; display: inline-block; border-radius: 1px; box-shadow: inset 0 0 0 1px rgba(38,53,67,0.12); }
.key-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; box-shadow: 0 0 0 2px #fff; }
.chart-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 18px; font-size: 12.5px; color: ${C.muted}; margin-top: 10px; padding-top: 8px; border-top: 1px solid ${C.line}; }
.chart-foot button { font: inherit; font-size: 12.5px; color: ${C.ink}; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; text-decoration-color: ${C.axis}; text-underline-offset: 3px; }
.plot { position: relative; width: 100%; }
.plot svg { display: block; overflow: visible; }
.plot svg text { font-family: ${FONT_SANS}; font-variant-numeric: tabular-nums; }
.plot .loading { opacity: 0.45; transition: opacity .15s; }
.empty { font-size: 14px; color: ${C.muted}; padding: 30px 0; }
.placeholder { display: flex; align-items: center; justify-content: center; background: ${C.bg2}; color: ${C.inkSoft}; font-size: 14px; border: 1px dashed #D5DAE0; }
.err { font-size: 14px; color: #8A2E22; background: ${C.tint.rose}; padding: 12px 14px; border-left: 3px solid ${C.rose}; }

/* tooltip */
.tip { position: absolute; pointer-events: none; z-index: 5; background: #fff; border: 1px solid #CDD3DA; box-shadow: 0 2px 8px rgba(38,53,67,.08);
  padding: 8px 10px; font-size: 13px; line-height: 1.4; min-width: 150px; max-width: 280px; color: ${C.ink}; }
.tip .t { font-size: 12px; color: ${C.muted}; margin-bottom: 4px; }
.tip .row { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
.tip .row .k { display: inline-flex; align-items: center; gap: 6px; color: ${C.muted}; }
.tip .row .v { font-weight: 600; font-variant-numeric: tabular-nums; }
.tip .note { font-size: 12px; color: ${C.muted}; margin-top: 4px; border-top: 1px solid ${C.line}; padding-top: 4px; }

/* tables */
.table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
table.data { border-collapse: collapse; width: 100%; font-size: 14.5px; }
table.data caption { text-align: left; font-size: 13px; color: ${C.muted}; padding: 0 0 8px; }
table.data th { text-align: left; font-weight: 600; font-size: 12.5px; color: ${C.inkSoft}; border-bottom: 1px solid ${C.ink}; padding: 8px 12px 8px 0; vertical-align: bottom; }
table.data td { border-bottom: 1px solid ${C.line}; padding: 9px 12px 9px 0; vertical-align: top; }
table.data td.n, table.data th.n { text-align: right; white-space: nowrap; }
table.data tr.group td { font-weight: 600; color: ${C.ink}; border-bottom: 1px solid ${C.ink}; padding-top: 18px; font-size: 13px; }
table.data tbody tr.sel td { background: ${C.tint.blue}; }
table.data tbody tr.sel td .dim, table.data tbody tr.sel td.dim { color: ${C.inkSoft}; }
.focus-target:focus { outline: none; }
.focus-target:focus-visible { outline: 2px solid ${C.blue}; outline-offset: -2px; }
.table-wrap:focus-visible { outline: 2px solid ${C.blue}; outline-offset: 2px; }
table.data tr.total td { font-weight: 600; border-top: 1px solid ${C.ink}; }
table.data button.link { font: inherit; background: none; border: 0; padding: 0; color: ${C.ink}; cursor: pointer; text-align: left; text-decoration: underline; text-decoration-color: ${C.line}; text-underline-offset: 3px; }
table.data button.link:hover { text-decoration-color: ${C.ink}; }
.dim { color: ${C.muted}; }
.flag { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; color: #8A3B30; white-space: nowrap; }
.flag::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: ${C.rose}; }
.bar-cell { display: flex; align-items: center; gap: 8px; justify-content: flex-end; }
.bar-cell i { display: inline-block; height: 8px; background: ${C.pastel.blue}; border-radius: 0 2px 2px 0; }

/* notes and highlights */
.note { background: ${C.tint.sand}; border-left: 3px solid ${C.pastel.sand}; padding: 16px 20px; margin: 0 0 30px; font-size: 15px; color: #33414F; max-width: 900px; }
.note strong { color: ${C.ink}; }
.note p:last-child { margin-bottom: 0; }
.note.finding { background: ${C.tint.lavender}; border-left-color: ${C.pastel.lavender}; }
.note.caution { background: ${C.tint.rose}; border-left-color: ${C.pastel.rose}; }
.note.info { background: ${C.tint.blue}; border-left-color: ${C.pastel.blue}; }

/* key findings list */
.findings { list-style: none; padding: 0; margin: 0 0 8px; display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 3px; }
.findings li { padding: 18px 20px 20px; border-top: 3px solid var(--accent); }
.findings .n { font-family: ${FONT_SERIF}; font-size: 15px; color: ${C.inkSoft}; margin: 0 0 6px; }
.findings .h { font-family: ${FONT_SERIF}; font-size: 21px; line-height: 1.25; margin: 0 0 8px; }
.findings .b { font-size: 15px; color: #33414F; margin: 0; }
.findings .b a { white-space: nowrap; }
@media (max-width: 960px) { .findings { grid-template-columns: minmax(0, 1fr); } }

/* expandable explanations */
details.more { border-top: 1px solid ${C.line}; border-bottom: 1px solid ${C.line}; margin: 0 0 28px; }
details.more > summary { cursor: pointer; list-style: none; padding: 14px 0; font-weight: 600; font-size: 16px; display: flex; justify-content: space-between; gap: 12px; }
details.more > summary::-webkit-details-marker { display: none; }
details.more > summary::after { content: "Show"; font-weight: 500; font-size: 14px; color: ${C.inkSoft}; text-decoration: underline; text-decoration-color: ${C.axis}; text-underline-offset: 3px; }
details.more[open] > summary::after { content: "Hide"; }
details.more > .body { padding: 4px 0 18px; }

details.more.fold { border-bottom: 0; margin: 0; padding: 0; }
details.more.fold > summary { padding: 22px 0; align-items: baseline; }
details.more.fold > summary h2 { margin: 0; }
details.more.fold > .body { padding: 0 0 28px; }

/* company header */
.co-head { display: flex; flex-wrap: wrap; gap: 6px 26px; align-items: baseline; margin: 0 0 18px; }
.co-head dl { display: flex; flex-wrap: wrap; gap: 4px 22px; margin: 0; font-size: 14px; }
.co-head dt { color: ${C.muted}; display: inline; }
.co-head dd { display: inline; margin: 0 0 0 6px; }
.co-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 18px; margin: 0 0 6px; }
.co-title h2 { font-size: 34px; margin: 0; }
.co-title .peer { font-size: 14px; color: ${C.inkSoft}; }

/* hero (overview) */
.hero { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: 52px; padding-top: 40px; padding-bottom: 32px; align-items: start; }
.hero h1 { font-size: 46px; }
.coverage { padding: 20px 22px 18px; border-top: 3px solid ${C.pastel.blue}; }
.coverage h2 { font-family: ${FONT_SANS}; font-size: 12.5px; font-weight: 600; letter-spacing: 0.09em; text-transform: uppercase; color: ${C.inkSoft}; margin: 0 0 10px; }
.coverage dl { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.coverage dl > div { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 14px; align-items: baseline; padding: 10px 0; border-top: 1px solid rgba(38,53,67,0.12); }
.coverage dl > div:first-child { border-top: 0; }
.coverage dt { font-size: 26px; font-weight: 600; letter-spacing: -0.015em; font-variant-numeric: tabular-nums lining-nums; line-height: 1.1; }
.coverage dd { margin: 0; font-size: 14px; color: #33414F; line-height: 1.4; }
@media (max-width: 960px) { .hero { grid-template-columns: minmax(0, 1fr); gap: 26px; } .hero h1 { font-size: 34px; } }
@media (max-width: 480px) { .coverage dl > div { grid-template-columns: minmax(0, 1fr); gap: 2px; } }

/* section links (overview) */
.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; margin: 0 0 3px; }
.tile { display: grid; grid-template-rows: auto auto 1fr auto; padding: 22px 24px 20px; border-top: 3px solid var(--accent); text-decoration: none; color: ${C.ink}; min-height: 210px; }
.tile .no { font-family: ${FONT_SERIF}; font-size: 15px; color: ${C.inkSoft}; }
.tile .t { font-family: ${FONT_SERIF}; font-size: 26px; line-height: 1.2; margin: 4px 0 8px; }
.tile .d { font-size: 15px; color: #33414F; margin: 0 0 14px; max-width: 520px; }
.tile .k { display: flex; align-items: baseline; gap: 10px; border-top: 1px solid rgba(38,53,67,0.14); padding-top: 12px; font-size: 14px; color: ${C.inkSoft}; }
.tile .k b { font-size: 22px; color: ${C.ink}; font-variant-numeric: tabular-nums lining-nums; letter-spacing: -0.01em; }
.tile .go { margin-left: auto; font-weight: 600; color: ${C.ink}; white-space: nowrap; }
.tile:hover .t { text-decoration: underline; text-decoration-color: ${C.ink}; text-underline-offset: 5px; text-decoration-thickness: 1px; }

.methods-link { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 16px 24px; background: ${C.bg2}; text-decoration: none; color: ${C.ink}; }
.methods-link .t { font-family: ${FONT_SERIF}; font-size: 19px; }
.methods-link .d { font-size: 14.5px; color: #3D4B59; flex: 1; }
@media (max-width: 760px) { .tiles { grid-template-columns: minmax(0, 1fr); } .tile { min-height: 0; } .methods-link { flex-direction: column; gap: 4px; } }

/* header: report link, breadcrumb */
.site-nav a.nav-report { margin-left: auto; align-self: center; height: 36px; border: 1px solid ${C.ink}; border-radius: 2px; padding: 0 14px; font-weight: 600; color: ${C.ink}; }
.site-nav a.nav-report:hover { background: ${C.ink}; color: #fff; }
.site-nav a.nav-report[aria-current="page"] { background: ${C.ink}; color: #fff; }
@media (max-width: 900px) { .site-nav a.nav-report { height: 32px; margin-left: 8px; } }
.crumb a { color: ${C.inkSoft}; text-decoration-color: ${C.pastel.blue}; }
.crumb span { color: ${C.axis}; }

/* buttons and segmented controls */
.btn { display: inline-flex; align-items: center; gap: 8px; font: inherit; font-size: 15px; font-weight: 600; color: #fff; background: ${C.ink}; border: 1px solid ${C.ink}; border-radius: 2px; padding: 9px 16px; text-decoration: none; cursor: pointer; white-space: nowrap; }
.btn:hover { background: #33475A; }
.btn.ghost { background: #fff; color: ${C.ink}; }
.btn.ghost:hover { background: ${C.bg2}; }
.seg { display: inline-flex; flex-wrap: wrap; border: 1px solid #B9C2CC; border-radius: 2px; overflow: hidden; }
.seg label { position: relative; font-size: 14px; padding: 7px 13px; cursor: pointer; border-left: 1px solid #D5DAE0; background: #fff; color: ${C.inkSoft}; }
.seg label:first-child { border-left: 0; }
.seg input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg label:has(input:checked) { background: ${C.ink}; color: #fff; font-weight: 600; }
.seg label:has(input:focus-visible) { outline: 2px solid ${C.blue}; outline-offset: -2px; }
.controls { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: flex-end; margin: 0 0 18px; }
.controls .field > .label { margin-bottom: 0; }

/* home */
.home-hero { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 56px; padding-top: 52px; padding-bottom: 40px; align-items: center; }
.home-hero h1 { font-size: 54px; line-height: 1.06; margin-bottom: 18px; }
.home-hero .standfirst { font-size: 20px; }
.home-hero .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 26px; }
.pulse { padding: 22px 24px 14px; border-top: 3px solid ${C.pastel.blue}; }
.pulse .lbl { font-size: 13px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: ${C.inkSoft}; margin: 0 0 6px; }
.pulse .big { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; margin: 0 0 4px; }
.pulse .big b { font-size: 46px; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums lining-nums; line-height: 1; }
.pulse .big span { font-size: 15px; color: #33414F; }
.pulse .chg { font-weight: 600; color: ${C.ink}; }
.pulse .cap { font-size: 12.5px; color: ${C.inkSoft}; margin: 6px 0 0; }
.tasks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; margin: 0 0 28px; }
.task { display: flex; flex-direction: column; padding: 24px 24px 22px; border-top: 3px solid var(--accent); min-height: 290px; }
.task .no { font-family: ${FONT_SERIF}; font-size: 15px; color: ${C.inkSoft}; margin: 0; }
.task h2 { font-size: 27px; margin: 4px 0 8px; }
.task h2 a { text-decoration: none; }
.task h2 a:hover { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 5px; }
.task .d { font-size: 15.5px; color: #33414F; margin: 0 0 16px; }
.task .live { margin-top: auto; border-top: 1px solid rgba(38,53,67,0.14); padding-top: 14px; }
.task .live .v { font-size: 30px; font-weight: 600; letter-spacing: -0.015em; font-variant-numeric: tabular-nums lining-nums; line-height: 1.1; }
.task .live .k { font-size: 14px; color: ${C.inkSoft}; margin: 2px 0 14px; }
.task .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.task .row select { font: inherit; font-size: 15px; flex: 1; min-width: 150px; color: ${C.ink}; background: #fff; border: 1px solid #B9C2CC; border-radius: 2px; padding: 8px 10px; }
.home-note { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px 28px; font-size: 14.5px; color: #3D4B59; padding: 16px 0; border-top: 1px solid ${C.line}; }
.home-note p { margin: 0; max-width: 760px; }
@media (max-width: 960px) { .home-hero { grid-template-columns: minmax(0, 1fr); gap: 28px; padding-top: 30px; } .home-hero h1 { font-size: 38px; } .tasks { grid-template-columns: minmax(0, 1fr); } .task { min-height: 0; } }

/* institution picker */
.picker { display: flex; flex-wrap: wrap; gap: 10px 26px; align-items: flex-start; }
.picker .grp { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.picker .grp-l { font-size: 12.5px; font-weight: 600; color: ${C.inkSoft}; letter-spacing: 0.02em; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { display: inline-flex; align-items: center; gap: 7px; font: inherit; font-size: 14px; color: ${C.ink}; background: #fff; border: 1px solid #B9C2CC; border-radius: 16px; padding: 5px 12px; cursor: pointer; }
.chip:hover { border-color: ${C.ink}; }
.chip[aria-pressed="true"] { border-color: ${C.ink}; background: ${C.bg2}; font-weight: 600; box-shadow: inset 0 0 0 1px ${C.ink}; }
.chip i { width: 10px; height: 10px; border-radius: 50%; background: transparent; box-shadow: inset 0 0 0 1px #B9C2CC; }
.chip[aria-pressed="true"] i { box-shadow: 0 0 0 2px #fff; }
.chip:disabled { opacity: 0.45; cursor: not-allowed; }
.presets { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; font-size: 14px; color: ${C.inkSoft}; margin-top: 4px; flex-basis: 100%; }
.presets button { font: inherit; font-size: 14px; background: none; border: 0; padding: 2px 0; color: ${C.ink}; text-decoration: underline; text-decoration-color: ${C.axis}; text-underline-offset: 3px; cursor: pointer; }

/* side-by-side institution cards */
.cmp-cols { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 3px; margin: 0 0 26px; }
.cmp-card { background: ${C.bg2}; padding: 18px 20px 16px; border-top: 4px solid var(--c); min-width: 0; }
.cmp-card h3 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: 23px; line-height: 1.2; margin: 0; }
.cmp-card .sub { font-size: 13px; color: ${C.inkSoft}; margin: 2px 0 12px; }
.cmp-card dl { margin: 0; display: grid; gap: 0; }
.cmp-card dl > div { padding: 9px 0; border-top: 1px solid rgba(38,53,67,0.12); }
.cmp-card dt { font-size: 12.5px; color: ${C.inkSoft}; font-weight: 600; }
.cmp-card dd { margin: 2px 0 0; font-size: 15px; }
.cmp-card dd b { font-size: 24px; font-weight: 600; letter-spacing: -0.01em; font-variant-numeric: tabular-nums lining-nums; margin-right: 6px; }
@media (max-width: 960px) { .cmp-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .cmp-cols { grid-template-columns: minmax(0, 1fr); } }
.diffs { list-style: none; padding: 0; margin: 0 0 30px; display: grid; gap: 3px; }
.diffs li { background: ${C.tint.lavender}; border-left: 3px solid ${C.pastel.lavender}; padding: 12px 18px; font-size: 16px; color: #2E3B49; }
.diffs li b { font-weight: 600; }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin: 0 6px 1px 0; vertical-align: baseline; }
table.data .chg-up { font-weight: 600; }
table.data td .few { color: ${C.muted}; font-size: 13px; }

/* unusual-activity strip */
.strip { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.strip > div { min-width: 0; }
.strip .who { font-size: 14px; font-weight: 600; margin: 0 0 4px; display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
.strip .who .cnt { font-weight: 400; color: ${C.inkSoft}; margin-left: 8px; }

/* emerging trends */
.trend-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 3px; margin: 0 0 30px; }
.tcard { display: flex; flex-direction: column; padding: 16px 18px 14px; background: ${C.bg2}; border-top: 3px solid var(--accent, ${C.pastel.rose}); min-width: 0; }
.tcard.rise { --accent: ${C.pastel.rose}; }
.tcard.fall { --accent: ${C.pastel.blue}; }
.tcard .dim { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: ${C.inkSoft}; margin: 0 0 4px; }
.tcard h3 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: 21px; line-height: 1.2; margin: 0 0 6px; }
.tcard h3 a { text-decoration: none; }
.tcard h3 a:hover { text-decoration: underline; text-underline-offset: 4px; }
.tcard .chg { font-size: 32px; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums lining-nums; line-height: 1.1; margin: 0 0 2px; }
.tcard .chg small { font-size: 14px; font-weight: 500; color: ${C.inkSoft}; letter-spacing: 0; margin-left: 6px; }
.tcard .txt { font-size: 14px; color: #33414F; margin: 6px 0 8px; }
.tcard .foot { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; color: ${C.inkSoft}; }
.badge { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; padding: 2px 8px; border-radius: 10px; background: #fff; border: 1px solid #CDD3DA; color: ${C.ink}; white-space: nowrap; }
.badge::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: ${C.axis}; }
.badge.high::before { background: ${C.ink}; }
.period { display: flex; flex-wrap: wrap; gap: 6px 24px; align-items: baseline; font-size: 15px; color: #33414F; margin: 0 0 18px; }
.period b { color: ${C.ink}; }
.empty-card { padding: 18px 20px; background: ${C.bg2}; font-size: 15px; color: #33414F; margin: 0 0 30px; }

/* state page */
.state-top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 44px; align-items: start; }
.state-card { padding: 22px 24px 20px; border-top: 3px solid ${C.pastel.sage}; }
.state-card h2 { font-size: 32px; margin: 0 0 4px; }
.state-card .rate { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin: 10px 0 2px; }
.state-card .rate b { font-size: 48px; font-weight: 600; letter-spacing: -0.02em; line-height: 1; font-variant-numeric: tabular-nums lining-nums; }
.state-card .rate span { font-size: 15px; color: #33414F; }
.state-card .vs { font-size: 17px; margin: 10px 0 4px; }
.state-card h3 { margin: 18px 0 8px; font-size: 15px; }
.hbars { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.hbars li { display: grid; grid-template-columns: minmax(0, 1fr) 54px; gap: 2px 10px; align-items: center; font-size: 14px; }
.hbars .lab { grid-column: 1 / -1; display: flex; justify-content: space-between; gap: 8px; }
.hbars .lab .nat { color: ${C.inkSoft}; font-size: 12.5px; white-space: nowrap; }
.hbars .track { position: relative; height: 10px; background: rgba(38,53,67,0.07); border-radius: 0 2px 2px 0; }
.hbars .fill { position: absolute; left: 0; top: 0; bottom: 0; background: ${C.blue}; border-radius: 0 3px 3px 0; }
.hbars .tick { position: absolute; top: -3px; bottom: -3px; width: 2px; background: ${C.ink}; }
.hbars .val { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.links-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; font-size: 15px; }
.links-list a { font-weight: 600; }
@media (max-width: 960px) { .state-top { grid-template-columns: minmax(0, 1fr); gap: 26px; } }

/* report fraud */
.help-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; margin: 0 0 30px; }
.help { padding: 20px 22px 18px; border-top: 3px solid var(--accent); }
.help h2 { font-size: 23px; margin: 0 0 8px; }
.help p { font-size: 15px; color: #33414F; }
.help ol { padding-left: 20px; margin: 0 0 4px; font-size: 15px; color: #33414F; }
.help li { margin-bottom: 8px; }
.help li a { font-weight: 600; }
@media (max-width: 760px) { .help-grid { grid-template-columns: minmax(0, 1fr); } }

/* footer */
.site-footer { background: ${C.bg2}; border-top: 1px solid ${C.line}; margin-top: 56px; padding: 34px 0 40px; font-size: 13.5px; color: ${C.muted}; }
.site-footer .cols { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 32px; }
.site-footer .attr { color: ${C.ink}; font-size: 14px; line-height: 1.6; }
.site-footer .attr .who { font-family: ${FONT_SERIF}; font-size: 16px; }
.site-footer p { margin: 0 0 8px; }
.site-footer a { color: ${C.muted}; }
@media (max-width: 720px) { .site-footer .cols { grid-template-columns: minmax(0, 1fr); } }

@media (prefers-reduced-motion: reduce) { * { transition: none !important; scroll-behavior: auto !important; } }
@media print { .filters, .site-nav, .chart-foot button, .status { display: none; } .site-header { position: static; } }
`;

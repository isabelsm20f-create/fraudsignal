// FraudSignal design system (Phase 9): tokens and the site stylesheet. Plain JS (no JSX) so the post-build
// step and the static-page generator can import it and inline the CSS into each page's <head>.
//
// Palette (approved): ivory #F5F2EA, ink #263543, brick #A6534C, dusty blue #B2C3D2, sage #C4D0BE.
// Measured contrast (WCAG):
//   ink on ivory 11.2:1 · inkSoft #46525F >= 6.4:1 on every surface · muted #5A6573 >= 4.78:1 on every surface
//   brick #A6534C on ivory 4.74:1 / paper 5.04:1 (text OK); on tinted panels use brickDeep #8F433D (>= 5.57:1)
//   dusty (1.61:1) and sage (1.43:1) are NEVER text or chart marks: backgrounds and tints only.
// Chart marks: ink for the data, brick for the one item the sentence is about. Where several series must be told
// apart, the categorical set below, in fixed order; it passed every check of the dataviz validator on ivory and
// white (13 Dec 2026): lightness band, chroma, colour-blind dE >= 13.4, normal-vision dE >= 19.0, contrast >= 3:1.
// Map: one-hue ramp from dusty to ink (relative luminance strictly decreasing: .654 .442 .274 .149 .034).

export const C = {
  // surfaces
  bg: "#F5F2EA",          // ivory: page
  paper: "#FBF9F4",       // raised: menus, tooltips
  bg2: "#ECE7DB",         // panel: filter bar, quiet blocks
  // text
  ink: "#263543",
  inkSoft: "#46525F",
  muted: "#5A6573",
  axisText: "#5A6573",
  // accents
  brick: "#A6534C",
  brickDeep: "#8F433D",
  dusty: "#B2C3D2",
  sage: "#C4D0BE",
  line: "#D9D3C5",
  grid: "#E2DCCF",
  axis: "#9A9282",
  // pastel accent rules and tinted panels (kept for the Corporate and Research pages)
  pastel: { blue: "#B2C3D2", sage: "#C4D0BE", rose: "#D9AFA9", lavender: "#C9C1D6", sand: "#DCCCA6" },
  tint: { blue: "#E3E9EE", sage: "#E6EBE2", rose: "#F1E4E1", lavender: "#ECE8F1", sand: "#F1EAD9" },
  // categorical marks, fixed order (validated): 1 blue, 2 red, 3 purple, 4 green; 5th only with direct labels
  series: ["#2D6A9F", "#C0503C", "#9A6BBF", "#4A9A6E", "#8C6A1E"],
  blue: "#2D6A9F",
  rose: "#C0503C",
  lavender: "#9A6BBF",
  green: "#4A9A6E",
  sand: "#8C6A1E",
  // sequential (map), light -> dark
  seq: ["#C9D5E0", "#9FB4C8", "#7592AF", "#4C6F91", "#263543"],
  // diverging (z-scores): blue arm below baseline, neutral, brick arm above
  div: { lo2: "#4C6F91", lo1: "#9FB4C8", mid: "#E2DCCF", hi1: "#D9AFA9", hi2: "#BF7A70", hi3: "#A6534C" },
};

export const FONT_SERIF = '"Newsreader", "Iowan Old Style", Georgia, "Times New Roman", serif';
export const FONT_SANS = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif';

const tones = Object.keys(C.tint)
  .map((k) => `.tone-${k} { background: ${C.tint[k]}; --accent: ${C.pastel[k]}; }`)
  .join("\n");

const fontFaces = `
@font-face { font-family: "Newsreader"; src: url("./fonts/newsreader.woff2") format("woff2"); font-weight: 400 600; font-style: normal; font-display: swap; }
@font-face { font-family: "Newsreader"; src: url("./fonts/newsreader-italic.woff2") format("woff2"); font-weight: 400 500; font-style: italic; font-display: swap; }
@font-face { font-family: "Inter"; src: url("./fonts/inter.woff2") format("woff2"); font-weight: 400 650; font-style: normal; font-display: swap; }
`;

export const css = `${fontFaces}
:root { color-scheme: light; --header-h: 64px; --gutter: 40px; --max: 1240px; }
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-padding-top: calc(var(--header-h) + 20px); }
html, body { margin: 0; background: ${C.bg}; color: ${C.ink}; }
body { font: 16px/1.6 ${FONT_SANS}; font-feature-settings: "kern", "calt"; -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
#root { min-height: 100vh; }
img { max-width: 100%; display: block; }
a { color: ${C.ink}; text-decoration: underline; text-decoration-color: ${C.brick}; text-decoration-thickness: 1px; text-underline-offset: 3px; transition: text-decoration-color .12s, color .12s; }
a:hover { color: ${C.brickDeep}; text-decoration-thickness: 2px; }
:focus-visible { outline: 2px solid ${C.brick}; outline-offset: 3px; border-radius: 1px; }
.num, table td.n, table th.n { font-variant-numeric: tabular-nums lining-nums; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
.skip { position: absolute; left: -9999px; top: 8px; background: ${C.ink}; color: ${C.bg}; padding: 10px 14px; z-index: 60; }
.skip:focus { left: 12px; }
${tones}

.wrap { max-width: var(--max); margin: 0 auto; padding: 0 var(--gutter); }
@media (max-width: 760px) { :root { --gutter: 20px; } }

/* ---------------------------------------------------------------- header */
.site-header { position: sticky; top: 0; z-index: 40; background: rgba(245,242,234,0.96); backdrop-filter: saturate(1.1) blur(6px); border-bottom: 1px solid ${C.line}; }
.site-header .bar { display: flex; align-items: center; gap: 28px; min-height: var(--header-h); }
.wordmark { font-family: ${FONT_SERIF}; font-size: 27px; font-weight: 400; letter-spacing: -0.012em; color: ${C.ink}; text-decoration: none; white-space: nowrap; line-height: 1; }
.wordmark em { font-style: italic; color: ${C.brick}; }
.wordmark:hover { color: ${C.ink}; }
.areas { display: flex; align-items: stretch; gap: 4px; flex: 1; align-self: stretch; }
.menu { position: relative; display: flex; }
.menu > summary { list-style: none; display: flex; align-items: center; gap: 8px; cursor: pointer; padding: 0 12px; font-size: 15px; font-weight: 500; color: ${C.ink}; border-bottom: 2px solid transparent; white-space: nowrap; user-select: none; }
.menu > summary::-webkit-details-marker { display: none; }
.menu > summary::after { content: ""; width: 6px; height: 6px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: translateY(-2px) rotate(45deg); transition: transform .15s; }
.menu[open] > summary::after { transform: translateY(1px) rotate(-135deg); }
.menu > summary:hover, .menu[open] > summary { border-bottom-color: ${C.ink}; }
.menu.current > summary { border-bottom-color: ${C.brick}; }
.menu .panel { position: absolute; top: calc(100% + 1px); left: 0; width: 380px; background: ${C.paper}; border: 1px solid ${C.line}; box-shadow: 0 18px 40px -20px rgba(38,53,67,.35); padding: 22px 24px 18px; }
.menu .panel .lede { font-size: 14px; color: ${C.inkSoft}; margin: 0 0 12px; }
.menu .panel ul { list-style: none; margin: 0; padding: 0; }
.menu .panel li { border-top: 1px solid ${C.line}; }
.menu .panel a { display: block; padding: 10px 0; font-family: ${FONT_SERIF}; font-size: 19px; line-height: 1.3; text-decoration: none; color: ${C.ink}; }
.menu .panel a:hover, .menu .panel a[aria-current="page"] { color: ${C.brickDeep}; }
.menu .panel a[aria-current="page"]::before { content: ""; display: inline-block; width: 14px; height: 1px; background: ${C.brick}; vertical-align: middle; margin-right: 8px; }
.bar-end { display: flex; align-items: center; gap: 22px; margin-left: auto; }
.help-link { font-size: 15px; font-weight: 600; color: ${C.ink}; text-decoration: none; border-bottom: 2px solid ${C.brick}; padding: 2px 0; white-space: nowrap; }
.help-link:hover, .help-link[aria-current="page"] { color: ${C.brickDeep}; }
.lang { display: inline-flex; align-items: center; gap: 2px; font-size: 13px; }
.lang button { font: inherit; font-weight: 600; letter-spacing: .06em; background: none; border: 0; padding: 8px 5px; color: ${C.muted}; cursor: pointer; }
.lang button[aria-pressed="true"] { color: ${C.ink}; text-decoration: underline; text-decoration-color: ${C.brick}; text-underline-offset: 5px; text-decoration-thickness: 2px; }
.lang .sep { color: ${C.axis}; }
.nav-toggle { display: none; }
@media (max-width: 1020px) {
  .site-header .bar { gap: 14px; }
  .areas { display: none; }
  .nav-toggle { display: block; }
  .nav-toggle > summary { list-style: none; cursor: pointer; font-size: 15px; font-weight: 600; padding: 10px 0; }
  .nav-toggle > summary::-webkit-details-marker { display: none; }
  .site-header:has(.nav-toggle[open]) .areas { display: flex; flex-direction: column; position: absolute; left: 0; right: 0; top: 100%; background: ${C.paper}; border-bottom: 1px solid ${C.line}; padding: 8px var(--gutter) 24px; max-height: calc(100vh - var(--header-h)); overflow-y: auto; gap: 0; }
  .areas .menu { display: block; border-top: 1px solid ${C.line}; }
  .areas .menu > summary { padding: 16px 0; font-family: ${FONT_SERIF}; font-size: 22px; justify-content: space-between; border-bottom: 0; }
  .areas .menu .panel { position: static; width: auto; border: 0; box-shadow: none; padding: 0 0 12px; background: none; }
  .wordmark { font-size: 24px; }
  .bar-end { gap: 14px; }
}
@media (max-width: 420px) { .bar-end .help-link { display: none; } }

/* ---------------------------------------------------------------- language notice, status banner */
.lang-notice { background: ${C.tint.blue}; border-bottom: 1px solid ${C.line}; font-size: 14.5px; }
.lang-notice .wrap { padding-top: 10px; padding-bottom: 10px; }
.status { border-bottom: 1px solid ${C.line}; font-size: 14.5px; }
.status .wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; padding-top: 10px; padding-bottom: 10px; }
.status button, .err button, .placeholder.failed button { font: inherit; font-size: 14px; font-weight: 600; color: ${C.ink}; background: ${C.paper}; border: 1px solid ${C.ink}; border-radius: 2px; padding: 5px 12px; cursor: pointer; }
.status.slow { background: ${C.tint.sand}; }
.status.failed { background: ${C.tint.rose}; }
body:has([role=status][data-state=failed]) pre[style*="crimson"] { display: none; }

/* ---------------------------------------------------------------- type */
.kicker { font-size: 12.5px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: ${C.brickDeep}; margin: 0 0 14px; }
h1 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: clamp(36px, 4.6vw, 58px); line-height: 1.06; letter-spacing: -0.018em; margin: 0 0 18px; max-width: 980px; }
h2 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: clamp(26px, 2.6vw, 34px); line-height: 1.15; letter-spacing: -0.01em; margin: 0 0 8px; }
h3 { font-size: 17px; font-weight: 600; line-height: 1.35; margin: 0; }
p { margin: 0 0 14px; }
.standfirst { font-size: clamp(18px, 1.6vw, 21px); line-height: 1.5; color: ${C.inkSoft}; max-width: 720px; margin: 0; }
.intro { padding-top: 56px; padding-bottom: 36px; }
@media (max-width: 760px) { .intro { padding-top: 32px; padding-bottom: 24px; } }
.prose { max-width: 720px; }
.prose.wide, .grid-2.prose, .grid-3-2.prose, .grid-2-1.prose { max-width: none; }
.prose p, .prose li { color: #33404D; }
.prose ul, .prose ol { padding-left: 20px; margin: 0 0 14px; }
.prose li { margin-bottom: 6px; }
.muted { color: ${C.muted}; }
.soft { color: ${C.inkSoft}; }
.small { font-size: 14px; }
.serif { font-family: ${FONT_SERIF}; }
.crumb a { color: ${C.inkSoft}; }
.crumb span { color: ${C.axis}; }

/* answer sentence: the page's first, computed finding */
.answer { font-family: ${FONT_SERIF}; font-size: clamp(22px, 2.2vw, 29px); line-height: 1.32; max-width: 880px; margin: 0 0 10px; color: ${C.ink}; }
.answer b, .answer strong { font-weight: 500; color: ${C.brickDeep}; }
.answer-note { font-size: 14px; color: ${C.muted}; margin: 0 0 32px; max-width: 760px; }

/* source and unit tag shown with every number */
.src { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 11.5px; font-weight: 600; letter-spacing: .09em; text-transform: uppercase; color: ${C.muted}; }
.src i { font-style: normal; width: 14px; height: 1px; background: ${C.brick}; display: inline-block; }

/* ---------------------------------------------------------------- sections */
.section { padding: 48px 0 8px; border-top: 1px solid ${C.line}; }
.section:first-of-type { border-top: 0; }
.section-head { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin-bottom: 26px; max-width: 820px; }
.section-head p { color: ${C.inkSoft}; margin: 0; }
.grid-2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 48px; }
.grid-3-2 { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 48px; }
.grid-2-1 { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 48px; }
@media (max-width: 960px) { .grid-2, .grid-3-2, .grid-2-1 { grid-template-columns: minmax(0, 1fr); gap: 32px; } }

/* ---------------------------------------------------------------- filters */
.filters { background: ${C.bg2}; border-top: 1px solid ${C.line}; border-bottom: 1px solid ${C.line}; }
.filters .wrap { display: flex; flex-wrap: wrap; gap: 12px 28px; align-items: flex-end; padding-top: 14px; padding-bottom: 14px; }
.field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.field > label, .field > .label { font-size: 12px; font-weight: 600; color: ${C.inkSoft}; letter-spacing: 0.06em; text-transform: uppercase; }
.field select, .field input[type=search] { font: inherit; font-size: 15px; color: ${C.ink}; background-color: ${C.paper}; border: 1px solid #B8B0A0; border-radius: 2px; padding: 8px 34px 8px 11px; min-width: 120px; max-width: 340px; }
.field input[type=search] { padding-right: 11px; min-width: 260px; }
.field select { appearance: none; -webkit-appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23263543' stroke-width='1.5'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 11px center; }
.field select:hover, .field input[type=search]:hover { border-color: ${C.ink}; }
.field.big select { font-size: 17px; font-weight: 600; padding: 10px 36px 10px 12px; min-width: 280px; }
@media (max-width: 520px) { .field input[type=search], .field.big select { min-width: 0; width: 100%; } }
.range-pair { display: flex; align-items: center; gap: 8px; }
.range-pair select { min-width: 88px; }
.check { display: flex; gap: 9px; align-items: center; font-size: 14.5px; padding: 8px 0; cursor: pointer; }
.check input { width: 16px; height: 16px; accent-color: ${C.ink}; margin: 0; }
.reset { font: inherit; font-size: 14px; background: none; border: 0; color: ${C.ink}; text-decoration: underline; text-decoration-color: ${C.brick}; text-underline-offset: 3px; cursor: pointer; padding: 8px 0; }
.pagenav { background: ${C.bg}; border-bottom: 1px solid ${C.line}; }
.pagenav .wrap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 22px; padding-top: 12px; padding-bottom: 12px; font-size: 15px; }
.pagenav .pn-label { font-size: 12px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: ${C.inkSoft}; margin-right: 4px; }
.pagenav a { color: ${C.ink}; text-decoration: none; border-bottom: 1px solid transparent; }
.pagenav a:hover, .pagenav a:focus-visible { border-bottom-color: ${C.brick}; }
.pagenav a.strong { font-weight: 600; border-bottom: 2px solid ${C.brick}; }
.findings .go { margin: 10px 0 0; font-size: 15px; }
.filter-note { font-size: 13px; color: ${C.inkSoft}; flex-basis: 100%; margin: -2px 0 0; }

/* ---------------------------------------------------------------- key figures (editorial: rules, no boxes) */
.figures { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 0 32px; margin: 0 0 36px; }
.figure { padding: 16px 0 18px; border-top: 2px solid ${C.ink}; background: none !important; }
.figure .label { font-size: 13.5px; font-weight: 600; color: ${C.inkSoft}; margin: 0 0 8px; line-height: 1.35; }
.figure .value { font-family: ${FONT_SERIF}; font-size: 44px; line-height: 1.02; font-weight: 400; letter-spacing: -0.02em; font-variant-numeric: lining-nums; margin: 0 0 8px; color: ${C.ink}; }
.figure .value .unit { font-family: ${FONT_SANS}; font-size: 16px; font-weight: 500; letter-spacing: 0; color: ${C.inkSoft}; margin-left: 6px; }
.figure .context { font-size: 13.5px; color: ${C.inkSoft}; margin: 0; line-height: 1.45; }
.figure.flagged { border-top-color: ${C.brick}; }
.figure.flagged .value { color: ${C.brickDeep}; }
@media (max-width: 960px) { .figures { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
@media (max-width: 480px) { .figures { grid-template-columns: minmax(0, 1fr); } .figure .value { font-size: 36px; } }

/* ---------------------------------------------------------------- charts */
.chart { margin: 0 0 40px; min-width: 0; }
.chart-head { margin: 0 0 14px; }
.chart-head h3 { font-size: 18px; }
.chart-head .sub { font-size: 14.5px; color: ${C.muted}; margin: 4px 0 0; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 20px; font-size: 14px; color: ${C.ink}; margin: 10px 0 0; padding: 0; list-style: none; }
.legend li { display: inline-flex; align-items: center; gap: 7px; }
.key-line { width: 20px; height: 0; border-top: 2.5px solid; display: inline-block; }
.key-dash { width: 20px; height: 0; border-top: 2.5px dashed; display: inline-block; }
.key-box { width: 14px; height: 10px; display: inline-block; border-radius: 1px; box-shadow: inset 0 0 0 1px rgba(38,53,67,0.12); }
.key-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; box-shadow: 0 0 0 2px ${C.bg}; }
.chart-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 18px; font-size: 12.5px; color: ${C.muted}; margin-top: 12px; padding-top: 8px; border-top: 1px solid ${C.line}; }
.chart-foot .acts { display: inline-flex; flex-wrap: wrap; gap: 6px 18px; }
.chart-foot button { font: inherit; font-size: 12.5px; color: ${C.ink}; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; text-decoration-color: ${C.brick}; text-underline-offset: 3px; }
.plot { position: relative; width: 100%; }
.plot svg { display: block; overflow: visible; }
.plot svg text { font-family: ${FONT_SANS}; font-variant-numeric: tabular-nums; }
.plot .loading { opacity: 0.45; transition: opacity .15s; }
.empty { font-size: 14px; color: ${C.muted}; padding: 30px 0; }
.placeholder { display: flex; align-items: center; justify-content: center; background: ${C.bg2}; color: ${C.inkSoft}; font-size: 14px; border: 1px dashed ${C.line}; }
.err { font-size: 14px; color: ${C.brickDeep}; background: ${C.tint.rose}; padding: 12px 14px; border-left: 2px solid ${C.brick}; }
.err p { margin: 0 0 10px; }
.placeholder.failed { flex-direction: column; gap: 12px; text-align: center; padding: 16px; color: ${C.brickDeep}; background: ${C.tint.rose}; border-color: ${C.brick}; }
.placeholder.failed p { margin: 0; max-width: 46ch; }
details.tech { margin-top: 8px; color: ${C.inkSoft}; }
details.tech summary { cursor: pointer; }

/* query viewer: the Malloy query behind a chart */
.query { margin: 12px 0 0; border-left: 2px solid ${C.brick}; background: ${C.paper}; padding: 12px 16px 14px; }
.query p { font-size: 13.5px; color: ${C.inkSoft}; margin: 0 0 8px; }
.query pre { margin: 0 0 8px; font: 12.5px/1.55 ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: ${C.ink}; white-space: pre-wrap; overflow-x: auto; max-height: 380px; }
.query .qname { font: 600 12.5px ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: ${C.brickDeep}; }

/* tooltip */
.tip { position: absolute; pointer-events: none; z-index: 5; background: ${C.paper}; border: 1px solid ${C.line}; box-shadow: 0 6px 18px -8px rgba(38,53,67,.3);
  padding: 8px 10px; font-size: 13px; line-height: 1.4; min-width: 150px; max-width: 290px; color: ${C.ink}; }
.tip .t { font-size: 12px; color: ${C.muted}; margin-bottom: 4px; }
.tip .row { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
.tip .row .k { display: inline-flex; align-items: center; gap: 6px; color: ${C.muted}; }
.tip .row .v { font-weight: 600; font-variant-numeric: tabular-nums; }
.tip .note { font-size: 12px; color: ${C.muted}; margin-top: 4px; border-top: 1px solid ${C.line}; padding-top: 4px; }

/* ---------------------------------------------------------------- tables */
.table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
table.data { border-collapse: collapse; width: 100%; font-size: 14.5px; }
table.data caption { text-align: left; font-size: 13px; color: ${C.muted}; padding: 0 0 8px; }
table.data th { text-align: left; font-weight: 600; font-size: 12px; letter-spacing: .04em; color: ${C.inkSoft}; border-bottom: 1px solid ${C.ink}; padding: 8px 12px 8px 0; vertical-align: bottom; }
table.data td { border-bottom: 1px solid ${C.line}; padding: 9px 12px 9px 0; vertical-align: top; }
table.data td.n, table.data th.n { text-align: right; white-space: nowrap; }
table.data tr.group td { font-weight: 600; color: ${C.ink}; border-bottom: 1px solid ${C.ink}; padding-top: 18px; font-size: 13px; }
table.data tbody tr.sel td { background: ${C.tint.blue}; }
table.data tbody tr.sel td .dim, table.data tbody tr.sel td.dim { color: ${C.inkSoft}; }
.focus-target:focus { outline: none; }
.focus-target:focus-visible { outline: 2px solid ${C.brick}; outline-offset: -2px; }
.table-wrap:focus-visible { outline: 2px solid ${C.brick}; outline-offset: 2px; }
table.data tr.total td { font-weight: 600; border-top: 1px solid ${C.ink}; }
table.data button.link { font: inherit; background: none; border: 0; padding: 0; color: ${C.ink}; cursor: pointer; text-align: left; text-decoration: underline; text-decoration-color: ${C.line}; text-underline-offset: 3px; }
table.data button.link:hover { text-decoration-color: ${C.brick}; }
.dim { color: ${C.muted}; }
.flag { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; color: ${C.brickDeep}; white-space: nowrap; }
.flag::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: ${C.brick}; }
.bar-cell { display: flex; align-items: center; gap: 8px; justify-content: flex-end; }
.bar-cell i { display: inline-block; height: 8px; background: ${C.dusty}; border-radius: 0 2px 2px 0; }

/* ---------------------------------------------------------------- notes */
.note { background: ${C.paper}; border-left: 2px solid ${C.dusty}; padding: 16px 20px; margin: 0 0 30px; font-size: 15px; color: #33404D; max-width: 900px; }
.note strong { color: ${C.ink}; }
.note p:last-child { margin-bottom: 0; }
.note.finding { border-left-color: ${C.ink}; }
.note.caution { border-left-color: ${C.brick}; background: ${C.tint.rose}; }
.note.info { border-left-color: ${C.dusty}; background: ${C.tint.blue}; }

/* key findings list (Research pages) */
.findings { list-style: none; padding: 0; margin: 0 0 8px; display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 0 32px; }
.findings li { padding: 18px 0 20px; border-top: 2px solid ${C.ink}; background: none !important; }
.findings .n { font-family: ${FONT_SERIF}; font-size: 15px; color: ${C.brickDeep}; margin: 0 0 6px; }
.findings .h { font-family: ${FONT_SERIF}; font-size: 22px; line-height: 1.25; margin: 0 0 8px; }
.findings .b { font-size: 15px; color: #33404D; margin: 0; }
.findings .b a { white-space: nowrap; }
@media (max-width: 960px) { .findings { grid-template-columns: minmax(0, 1fr); } }

/* expandable explanations (progressive disclosure) */
details.more { border-top: 1px solid ${C.line}; border-bottom: 1px solid ${C.line}; margin: 0 0 28px; }
details.more > summary { cursor: pointer; list-style: none; padding: 16px 0; font-weight: 600; font-size: 16px; display: flex; justify-content: space-between; gap: 12px; }
details.more > summary::-webkit-details-marker { display: none; }
details.more > summary::after { content: "+"; font-family: ${FONT_SERIF}; font-weight: 400; font-size: 26px; line-height: .8; color: ${C.brick}; }
details.more[open] > summary::after { content: "–"; }
details.more > .body { padding: 4px 0 20px; }
details.more.fold { border-bottom: 0; margin: 0; padding: 0; }
details.more.fold > summary { padding: 24px 0; align-items: baseline; }
details.more.fold > summary h2 { margin: 0; }
details.more.fold > .body { padding: 0 0 28px; }

/* ---------------------------------------------------------------- buttons */
.btn { display: inline-flex; align-items: center; gap: 10px; font: inherit; font-size: 15px; font-weight: 600; color: ${C.bg}; background: ${C.ink}; border: 1px solid ${C.ink}; border-radius: 1px; padding: 12px 20px; text-decoration: none; cursor: pointer; white-space: nowrap; transition: background .15s; }
.btn:hover { background: #33475A; color: ${C.bg}; }
.btn.ghost { background: transparent; color: ${C.ink}; }
.btn.ghost:hover { background: ${C.paper}; color: ${C.ink}; }
.btn.text { background: none; border-color: transparent; color: ${C.ink}; padding-left: 0; padding-right: 0; text-decoration: underline; text-decoration-color: ${C.brick}; text-underline-offset: 5px; }
.arrow::after { content: "→"; font-weight: 400; transition: transform .15s; display: inline-block; }
.arrow:hover::after { transform: translateX(3px); }
.seg { display: inline-flex; flex-wrap: wrap; border: 1px solid #B8B0A0; border-radius: 2px; overflow: hidden; background: ${C.paper}; }
.seg label { position: relative; font-size: 14px; padding: 7px 13px; cursor: pointer; border-left: 1px solid ${C.line}; color: ${C.inkSoft}; }
.seg label:first-child { border-left: 0; }
.seg input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg label:has(input:checked) { background: ${C.ink}; color: ${C.bg}; font-weight: 600; }
.seg label:has(input:focus-visible) { outline: 2px solid ${C.brick}; outline-offset: -2px; }
.controls { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: flex-end; margin: 0 0 18px; }
.controls .field > .label { margin-bottom: 0; }
.badge { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; letter-spacing: .04em; padding: 2px 8px; border-radius: 10px; background: ${C.paper}; border: 1px solid ${C.line}; color: ${C.inkSoft}; white-space: nowrap; }
.badge.lang-en { border-color: ${C.dusty}; background: ${C.tint.blue}; color: ${C.ink}; }
.badge.high::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: ${C.ink}; }

/* ---------------------------------------------------------------- image slots (original art; placeholder until provided) */
.img-slot { position: relative; overflow: hidden; background: #EFEBE1; margin: 0; }
.img-slot picture, .img-slot img { width: 100%; height: 100%; object-fit: cover; object-position: var(--pos, 50% 50%); display: block; }
.img-slot.contain { background: transparent; }
.img-slot.contain img { object-fit: contain; }
.img-slot .ph { position: absolute; inset: 0; display: block; }
.img-slot .ph svg { width: 100%; height: 100%; display: block; }
.img-slot .ph-label { position: absolute; left: 14px; bottom: 12px; font: 600 11px/1.3 ui-monospace, Menlo, monospace; letter-spacing: .04em; color: ${C.muted}; }
.img-slot.drift img { transform: translateY(var(--drift, 0px)) scale(1.06); will-change: transform; }
/* Editorial integration (Phase 9 images). The photographs share the site's warm light, so instead of framed boxes
   they dissolve into the ivory page through soft masks; the red thread stays inside the photographs. No text is
   set over a photograph. Masks: --fade-l / --fade-r / --fade-t / --fade-b (0 = none). */
.img-slot.bleed { background: transparent; --fade-l: 0%; --fade-r: 0%; --fade-t: 0%; --fade-b: 0%;
  -webkit-mask-image: linear-gradient(to right, transparent 0, #000 var(--fade-l), #000 calc(100% - var(--fade-r)), transparent 100%), linear-gradient(to bottom, transparent 0, #000 var(--fade-t), #000 calc(100% - var(--fade-b)), transparent 100%);
  -webkit-mask-composite: source-in;
  mask-image: linear-gradient(to right, transparent 0, #000 var(--fade-l), #000 calc(100% - var(--fade-r)), transparent 100%), linear-gradient(to bottom, transparent 0, #000 var(--fade-t), #000 calc(100% - var(--fade-b)), transparent 100%);
  mask-composite: intersect; }
.img-slot.bleed.is-placeholder { -webkit-mask-image: none; mask-image: none; background: #EFEBE1; }
/* reveal: the photograph opens like a curtain, once, as it scrolls into view */
html.reveal-on .reveal .img-slot.bleed:not(.is-placeholder) img, html.reveal-on .img-slot.bleed.reveal-self img { clip-path: inset(0 0 0 14%); opacity: .0; transition: clip-path 1.1s cubic-bezier(.2,.7,.2,1), opacity .9s ease; }
html.reveal-on .reveal.in .img-slot.bleed img, html.reveal-on .img-slot.bleed.reveal-self.in img { clip-path: inset(0 0 0 0); opacity: 1; }
.img-credit { font-size: 12px; color: ${C.muted}; letter-spacing: .02em; }

/* ---------------------------------------------------------------- static pages: both languages in the page */
html[data-lang="es"] [data-lang-block="en"], html:not([data-lang="es"]) [data-lang-block="es"] { display: none; }

/* ---------------------------------------------------------------- home */
.home main { position: relative; overflow-x: clip; }
.hero { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); min-height: min(86vh, 860px); align-items: stretch; }
.hero-text { display: flex; flex-direction: column; justify-content: center; padding: 64px 56px 80px max(var(--gutter), calc((100vw - var(--max)) / 2 + var(--gutter))); }
.hero h1 { font-size: clamp(42px, 4.6vw, 74px); line-height: 1.0; letter-spacing: -0.026em; margin: 0 0 30px; }
.hero h1 span { display: block; }
.hero h1 .l2 { font-style: italic; color: ${C.brick}; }
.hero .standfirst { max-width: 540px; }
.hero .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 24px; margin-top: 38px; }
.hero .img-slot { min-height: 520px; }
.hero .img-slot.bleed { --fade-l: 22%; --fade-b: 9%; }
html.reveal-on .reveal { opacity: 0; transform: translateY(14px); transition: opacity .7s ease, transform .7s ease; }
html.reveal-on .reveal.in { opacity: 1; transform: none; }
@media (max-width: 960px) {
  .hero { grid-template-columns: minmax(0, 1fr); min-height: 0; }
  .hero .img-slot { min-height: 0; aspect-ratio: 4 / 5; max-height: 52vh; width: 100%; order: -1; }
  .hero .img-slot.bleed { --fade-l: 0%; --fade-b: 22%; margin-left: 0; }
  .hero-text { padding: 34px var(--gutter) 52px; }
}
.band { padding-top: 104px; padding-bottom: 104px; }
.band:last-child { padding-bottom: 32px; }  /* the footer's own margin follows */  /* vertical only: .wrap keeps the side gutters */
.band.tight { padding-top: 72px; }
@media (max-width: 760px) { .band { padding-top: 64px; padding-bottom: 64px; } }
.band-head { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 8fr); gap: 48px; margin-bottom: 44px; align-items: end; }
.band-head h2 { font-size: clamp(30px, 3.2vw, 46px); margin: 0; }
.band-head p { margin: 0; color: ${C.inkSoft}; font-size: 17px; max-width: 620px; }
@media (max-width: 960px) { .band-head { grid-template-columns: minmax(0, 1fr); gap: 12px; } }
.facts { list-style: none; margin: 0; padding: 0; }
.facts li { display: grid; grid-template-columns: 56px minmax(0, 5fr) minmax(0, 6fr); gap: 0 36px; padding: 34px 0 36px; border-top: 1px solid ${C.ink}; align-items: baseline; }
.facts li:last-child { border-bottom: 1px solid ${C.line}; }
.facts .no { font-family: ${FONT_SERIF}; font-style: italic; font-size: 24px; color: ${C.brick}; }
.facts .big { font-family: ${FONT_SERIF}; font-size: clamp(38px, 4.4vw, 64px); line-height: 1.0; letter-spacing: -0.025em; margin: 0; }
.facts .big.words { font-size: clamp(28px, 3vw, 42px); line-height: 1.08; letter-spacing: -0.015em; }
.facts .big.long { font-size: clamp(22px, 2.1vw, 30px); line-height: 1.2; letter-spacing: -0.008em; }
.facts .big a { text-decoration: none; }
.facts .big a:hover { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 6px; }
.facts .txt { font-size: 18px; line-height: 1.5; color: ${C.ink}; margin: 0 0 10px; }
.facts .note2 { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 18px; font-size: 13.5px; color: ${C.muted}; margin: 0; }
@media (max-width: 760px) { .facts li { grid-template-columns: 34px minmax(0, 1fr); } .facts .body { grid-column: 2; margin-top: 12px; } }
.areas-home { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 0 64px; }
.area h3 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: clamp(30px, 2.8vw, 40px); line-height: 1.08; letter-spacing: -0.012em; margin: 0 0 10px; }
.area p { font-size: 17px; color: ${C.inkSoft}; max-width: 560px; }
.qlist { list-style: none; margin: 18px 0 0; padding: 0; }
.qlist li { border-top: 1px solid ${C.line}; }
.qlist li:last-child { border-bottom: 1px solid ${C.line}; }
.qlist a { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 13px 0; text-decoration: none; font-family: ${FONT_SERIF}; font-size: 20px; line-height: 1.3; }
.qlist a::after { content: "→"; font-family: ${FONT_SANS}; font-size: 16px; color: ${C.brick}; transition: transform .15s; }
.qlist a:hover::after { transform: translateX(4px); }
.area-side { display: grid; gap: 56px; align-content: start; }
.area-side .area { border-top: 2px solid ${C.ink}; padding-top: 24px; }
/* Areas without photographs: variety from the palette. Fraud Radar is the dark, high-contrast panel (ink, ivory
   text); the two analytical areas sit on pale tints of the dusty blue and sage, each with its own rule colour. */
.area { transition: transform .35s ease, box-shadow .35s ease; }
.area-main { background: ${C.ink}; color: ${C.bg}; padding: clamp(28px, 4vw, 52px); align-self: start; }
.area-main .kicker { color: ${C.pastel.rose}; }
.area-main h3 { color: ${C.bg}; font-size: clamp(32px, 3.2vw, 46px); max-width: 15ch; }
.area-main .qlist { margin-top: 30px; }
.area-main .qlist li { border-top-color: rgba(245, 242, 234, .22); }
.area-main .qlist li:last-child { border-bottom-color: rgba(245, 242, 234, .22); }
.area-main .qlist a { color: ${C.bg}; }
.area-main .qlist a::after { color: ${C.pastel.rose}; }
.area-main .qlist a:hover { color: #fff; }
.area-main :focus-visible { outline-color: ${C.bg}; }
.area-side .area.area-corp { background: ${C.tint.blue}; border-top-color: ${C.blue}; padding: 26px 28px 22px; }
.area-side .area.area-lab { background: ${C.tint.sage}; border-top-color: ${C.green}; padding: 26px 28px 22px; }
@media (hover: hover) { .area:hover, html.reveal-on .area.reveal.in:hover { transform: translateY(-3px); box-shadow: 0 18px 36px -26px rgba(38,53,67,.55); } }
/* "If it happened to you": the photograph of two hands sharing one thread; the text sits below it */
.help-band { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); }
.help-band .img-slot.bleed { aspect-ratio: 16 / 7; --fade-t: 14%; --fade-b: 30%; --fade-l: 14%; --fade-r: 12%; }
.help-band .copy { max-width: 620px; margin: 8px auto 0; text-align: center; position: relative; }
.help-band h2 { font-size: clamp(30px, 3.4vw, 50px); line-height: 1.05; letter-spacing: -0.02em; margin: 0 0 16px; }
.help-band h2 em { color: ${C.brick}; }
.help-band p { color: ${C.inkSoft}; }
.help-band .actions { display: flex; justify-content: center; gap: 14px 24px; flex-wrap: wrap; margin-top: 22px; }
@media (max-width: 960px) {
  .help-band .img-slot.bleed { aspect-ratio: 4 / 3; --fade-l: 0%; --fade-r: 0%; --pos: 50% 55%; }
  .help-band .copy { margin-top: 4px; text-align: left; }
  .help-band .actions { justify-content: flex-start; }
}
@media (max-width: 960px) { .areas-home { grid-template-columns: minmax(0, 1fr); gap: 64px; } }
.state-band { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 64px; align-items: center; }
/* the number of places in the data, set large in place of a picture */
.state-count { border-top: 2px solid ${C.brick}; padding-top: 18px; max-width: 460px; }
.state-count .n { font-family: ${FONT_SERIF}; font-size: clamp(96px, 13vw, 184px); line-height: .9; letter-spacing: -0.04em; color: ${C.brick}; margin: 0 0 14px; font-variant-numeric: lining-nums; }
.state-count .l { font-family: ${FONT_SERIF}; font-size: clamp(20px, 1.8vw, 26px); line-height: 1.25; margin: 0 0 14px; color: ${C.ink}; }
.state-count .c { font-size: 13px; color: ${C.muted}; margin: 0; }
.state-band figcaption { font-size: 13px; color: ${C.muted}; margin-top: 12px; max-width: 460px; }
.state-form { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; margin-top: 28px; }
.state-form label { display: block; width: 100%; font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: ${C.inkSoft}; }
.state-form select { font: inherit; font-size: 17px; color: ${C.ink}; background-color: ${C.paper}; border: 1px solid #B8B0A0; border-radius: 1px; padding: 11px 40px 11px 14px; min-width: 260px; appearance: none; -webkit-appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23263543' stroke-width='1.5'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 14px center; }
@media (max-width: 960px) { .state-band { grid-template-columns: minmax(0, 1fr); gap: 28px; } }
@media (max-width: 520px) { .state-form select { min-width: 0; width: 100%; } }

/* data status (shared: home and methods) */
.dstatus { width: 100%; border-collapse: collapse; font-size: 15px; }
.dstatus th, .dstatus td { text-align: left; padding: 15px 20px 15px 0; border-top: 1px solid ${C.line}; vertical-align: top; }
.dstatus thead th { font-size: 12px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: ${C.inkSoft}; border-top: 0; border-bottom: 1px solid ${C.ink}; padding-top: 0; }
.dstatus tbody th { font-family: ${FONT_SERIF}; font-weight: 400; font-size: 20px; }
.dstatus td .ok { display: block; font-size: 13px; color: ${C.muted}; margin-top: 2px; }
@media (max-width: 720px) { .dstatus thead { display: none; } .dstatus tr { display: grid; grid-template-columns: minmax(0,1fr); padding: 12px 0; border-top: 1px solid ${C.line}; } .dstatus th, .dstatus td { border: 0; padding: 2px 0; } }

/* glossary */
.glossary { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0 28px; margin: 0; }
.glossary > div { border-top: 1px solid ${C.ink}; padding: 14px 0; }
.glossary dt { font-family: ${FONT_SERIF}; font-size: 20px; margin: 0 0 6px; }
.glossary dd { margin: 0; font-size: 14px; color: ${C.inkSoft}; line-height: 1.5; }
.glossary > div.strong { border-top-color: ${C.brick}; }
.glossary > div.strong dt { color: ${C.brickDeep}; }
@media (max-width: 1020px) { .glossary { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .glossary { grid-template-columns: minmax(0, 1fr); } }

/* ---------------------------------------------------------------- radar pages */
.page-head { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 56px; align-items: end; padding-top: 56px; padding-bottom: 40px; }
.page-head .img-slot { aspect-ratio: 16 / 10; }
/* page heads: the photograph runs to the edge of the window and up to the header line, dissolving to the left and below */
.page-head:has(> .img-slot.bleed) { align-items: center; }
.page-head .img-slot.bleed { --fade-l: 34%; --fade-b: 22%; align-self: stretch; aspect-ratio: auto; min-height: 360px;
  margin: -56px calc(-1 * max(var(--gutter), calc((100vw - var(--max)) / 2 + var(--gutter)))) -40px -40px; }
.page-head .img-credit { grid-column: 2; margin: -28px 0 0; text-align: right; }
.page-head.no-img { grid-template-columns: minmax(0, 1fr); }
@media (max-width: 960px) { .page-head { grid-template-columns: minmax(0, 1fr); gap: 24px; padding-top: 32px; padding-bottom: 28px; } .page-head .img-slot { display: none; } }
.rank { list-style: none; margin: 0; padding: 0; }
.rank li { display: grid; grid-template-columns: minmax(0, 15fr) minmax(0, 18fr) 116px; gap: 4px 18px; align-items: center; padding: 9px 0; border-top: 1px solid ${C.line}; }
.rank li:first-child { border-top: 1px solid ${C.ink}; }
.rank .who { min-width: 0; }
.rank .who b { font-weight: 600; font-size: 15px; display: block; line-height: 1.3; }
.rank .who small { font-size: 12.5px; color: ${C.muted}; }
.rank .track { position: relative; height: 12px; }
.rank .fill { position: absolute; left: 0; top: 0; bottom: 0; background: ${C.ink}; border-radius: 0 3px 3px 0; min-width: 2px; transition: width .2s ease; }
.rank li.sel .fill { background: ${C.brick}; }
.rank .val { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; font-size: 15px; }
.rank li.clickable { cursor: pointer; }
.rank li.clickable:hover .who b { text-decoration: underline; text-decoration-color: ${C.brick}; text-underline-offset: 3px; }
.rank li.sel .who b { color: ${C.brickDeep}; }
.rank li .na { color: ${C.muted}; font-weight: 400; font-size: 13px; }
.rank button.who { all: unset; cursor: pointer; display: block; min-width: 0; }
.rank button.who:focus-visible { outline: 2px solid ${C.brick}; outline-offset: 3px; }
@media (max-width: 720px) { .rank li { grid-template-columns: minmax(0, 1fr) 100px; } .rank .track { grid-column: 1 / -1; grid-row: 2; } }
.panel-src { border-top: 2px solid ${C.ink}; padding-top: 20px; margin: 0 0 56px; }
.panel-src > header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 18px; margin-bottom: 20px; }
.panel-src > header h2 { margin: 0; font-size: clamp(24px, 2.2vw, 30px); }
.kv { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 0 28px; margin: 0 0 28px; }
.kv > div { border-top: 1px solid ${C.line}; padding: 12px 0 0; }
.kv dt { font-size: 13px; font-weight: 600; color: ${C.inkSoft}; margin: 0 0 4px; }
.kv dd { margin: 0; font-family: ${FONT_SERIF}; font-size: 36px; line-height: 1.1; letter-spacing: -0.015em; }
.kv dd small { font-family: ${FONT_SANS}; font-size: 13px; color: ${C.muted}; letter-spacing: 0; display: block; margin-top: 4px; line-height: 1.4; }
@media (max-width: 720px) { .kv { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .kv dd { font-size: 28px; } }
.warn-list { list-style: none; margin: 0; padding: 0; }
.warn-list li { display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 4px 28px; padding: 18px 0; border-top: 1px solid ${C.line}; }
.warn-list li:first-child { border-top: 2px solid ${C.ink}; }
.warn-list time { font-size: 14px; color: ${C.muted}; font-variant-numeric: tabular-nums; padding-top: 4px; }
.warn-list a { font-family: ${FONT_SERIF}; font-size: 21px; line-height: 1.3; text-decoration: none; }
.warn-list a:hover { text-decoration: underline; text-decoration-color: ${C.brick}; }
.warn-list .meta { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; margin-top: 6px; font-size: 13px; color: ${C.muted}; }
.warn-list li.lead a { font-size: clamp(25px, 2.5vw, 34px); line-height: 1.2; }
@media (max-width: 640px) { .warn-list li { grid-template-columns: minmax(0, 1fr); } }

/* help (static) */
.now-box { border: 1px solid ${C.brick}; border-left-width: 4px; background: ${C.paper}; padding: 28px 32px; margin: 0 0 64px; max-width: 920px; }
.now-box h2 { font-size: 30px; margin: 0 0 14px; }
.now-box ol { margin: 0; padding-left: 22px; font-size: 18px; line-height: 1.55; }
.now-box li { margin-bottom: 8px; }
.resources { list-style: none; margin: 0 0 56px; padding: 0; }
.resources li { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 4px 32px; padding: 20px 0; border-top: 1px solid ${C.line}; }
.resources li:first-child { border-top: 2px solid ${C.ink}; }
.resources a { font-family: ${FONT_SERIF}; font-size: 22px; line-height: 1.25; }
.resources p { margin: 0; color: ${C.inkSoft}; }
@media (max-width: 720px) { .resources li { grid-template-columns: minmax(0, 1fr); } }
.habits { list-style: none; counter-reset: h; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 48px; }
.habits li { counter-increment: h; display: grid; grid-template-columns: 44px minmax(0, 1fr); padding: 16px 0; border-top: 1px solid ${C.line}; font-size: 17px; }
.habits li::before { content: counter(h); font-family: ${FONT_SERIF}; font-style: italic; font-size: 24px; color: ${C.brick}; line-height: 1.1; }
@media (max-width: 760px) { .habits { grid-template-columns: minmax(0, 1fr); } }

/* ---------------------------------------------------------------- footer */
.site-footer { background: ${C.ink}; color: #D8DEE5; margin-top: 72px; padding: 60px 0 48px; font-size: 14px; }
@media (max-width: 760px) { .site-footer { margin-top: 48px; } }
.home .site-footer, .static .site-footer { margin-top: 0; }
.site-footer .cols { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 4fr) minmax(0, 3fr); gap: 44px; }
.site-footer .attr { color: ${C.bg}; font-size: 14.5px; line-height: 1.6; margin: 0 0 18px; }
.site-footer .attr .who { font-family: ${FONT_SERIF}; font-size: 20px; }
.site-footer .wordmark { color: ${C.bg}; font-size: 30px; display: inline-block; margin-bottom: 18px; }
.site-footer .wordmark em { color: #DE9B92; }
.site-footer p { margin: 0 0 10px; }
.site-footer a { color: #EEF1F4; text-decoration-color: #DE9B92; }
.site-footer a:hover { color: #FFFFFF; }
.site-footer ul { list-style: none; margin: 0; padding: 0; }
.site-footer li { margin: 0 0 8px; }
.site-footer .lang button { color: #B8C1CB; }
.site-footer .lang button[aria-pressed="true"] { color: ${C.bg}; text-decoration-color: #DE9B92; }
.site-footer .credit { font-size: 12.5px; color: #B8C1CB; border-top: 1px solid rgba(255,255,255,.16); margin-top: 36px; padding-top: 18px; }
@media (max-width: 900px) { .site-footer .cols { grid-template-columns: minmax(0, 1fr); gap: 24px; } }

/* ---------------------------------------------------------------- Corporate and Research pages (classes kept) */
.co-head { display: flex; flex-wrap: wrap; gap: 6px 26px; align-items: baseline; margin: 0 0 18px; }
.co-head dl { display: flex; flex-wrap: wrap; gap: 4px 22px; margin: 0; font-size: 14px; }
.co-head dt { color: ${C.muted}; display: inline; }
.co-head dd { display: inline; margin: 0 0 0 6px; }
.co-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 18px; margin: 0 0 6px; }
.co-title h2 { font-size: 36px; margin: 0; }
.co-title .peer { font-size: 14px; color: ${C.inkSoft}; }
.hero-old { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: 52px; padding-top: 48px; padding-bottom: 32px; align-items: start; }
@media (max-width: 960px) { .hero-old { grid-template-columns: minmax(0, 1fr); gap: 26px; } }
.coverage { padding: 20px 0 18px; border-top: 2px solid ${C.ink}; background: none !important; }
.coverage h2 { font-family: ${FONT_SANS}; font-size: 12px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: ${C.inkSoft}; margin: 0 0 10px; }
.coverage dl { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.coverage dl > div { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 14px; align-items: baseline; padding: 10px 0; border-top: 1px solid ${C.line}; }
.coverage dl > div:first-child { border-top: 0; }
.coverage dt { font-family: ${FONT_SERIF}; font-size: 28px; letter-spacing: -0.015em; line-height: 1.1; }
.coverage dd { margin: 0; font-size: 14px; color: #33404D; line-height: 1.4; }
@media (max-width: 480px) { .coverage dl > div { grid-template-columns: minmax(0, 1fr); gap: 2px; } }
.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 40px; margin: 0 0 3px; }
.tile { display: grid; grid-template-rows: auto auto 1fr auto; padding: 22px 0 20px; border-top: 2px solid ${C.ink}; text-decoration: none; color: ${C.ink}; min-height: 200px; background: none !important; }
.tile .no { font-family: ${FONT_SERIF}; font-style: italic; font-size: 16px; color: ${C.brickDeep}; }
.tile .t { font-family: ${FONT_SERIF}; font-size: 28px; line-height: 1.15; margin: 4px 0 8px; }
.tile .d { font-size: 15px; color: #33404D; margin: 0 0 14px; max-width: 520px; }
.tile .k { display: flex; align-items: baseline; gap: 10px; border-top: 1px solid ${C.line}; padding-top: 12px; font-size: 14px; color: ${C.inkSoft}; }
.tile .k b { font-size: 22px; color: ${C.ink}; font-variant-numeric: tabular-nums lining-nums; }
.tile .go { margin-left: auto; font-weight: 600; color: ${C.ink}; white-space: nowrap; }
.tile:hover .t { text-decoration: underline; text-decoration-color: ${C.brick}; text-underline-offset: 5px; text-decoration-thickness: 1px; }
.methods-link { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 18px 0; border-top: 1px solid ${C.ink}; border-bottom: 1px solid ${C.line}; text-decoration: none; color: ${C.ink}; }
.methods-link .t { font-family: ${FONT_SERIF}; font-size: 21px; }
.methods-link .d { font-size: 14.5px; color: ${C.inkSoft}; flex: 1; }
@media (max-width: 760px) { .tiles { grid-template-columns: minmax(0, 1fr); } .tile { min-height: 0; } .methods-link { flex-direction: column; gap: 4px; } }
.picker { display: flex; flex-wrap: wrap; gap: 10px 26px; align-items: flex-start; }
.picker .grp { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.picker .grp-l { font-size: 12px; font-weight: 600; color: ${C.inkSoft}; letter-spacing: 0.06em; text-transform: uppercase; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { display: inline-flex; align-items: center; gap: 7px; font: inherit; font-size: 14px; color: ${C.ink}; background: ${C.paper}; border: 1px solid #B8B0A0; border-radius: 16px; padding: 5px 12px; cursor: pointer; }
.chip:hover { border-color: ${C.ink}; }
.chip[aria-pressed="true"] { border-color: ${C.ink}; background: ${C.bg}; font-weight: 600; box-shadow: inset 0 0 0 1px ${C.ink}; }
.chip i { width: 10px; height: 10px; border-radius: 50%; background: transparent; box-shadow: inset 0 0 0 1px #B8B0A0; }
.chip[aria-pressed="true"] i { box-shadow: 0 0 0 2px ${C.paper}; }
.chip:disabled { opacity: 0.45; cursor: not-allowed; }
.presets { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; font-size: 14px; color: ${C.inkSoft}; margin-top: 4px; flex-basis: 100%; }
.presets button { font: inherit; font-size: 14px; background: none; border: 0; padding: 2px 0; color: ${C.ink}; text-decoration: underline; text-decoration-color: ${C.brick}; text-underline-offset: 3px; cursor: pointer; }
.cmp-cols { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 0 28px; margin: 0 0 26px; }
.cmp-card { padding: 18px 0 16px; border-top: 4px solid var(--c); min-width: 0; background: none !important; }
.cmp-card h3 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: 25px; line-height: 1.2; margin: 0; }
.cmp-card .sub { font-size: 13px; color: ${C.inkSoft}; margin: 2px 0 12px; }
.cmp-card dl { margin: 0; display: grid; gap: 0; }
.cmp-card dl > div { padding: 9px 0; border-top: 1px solid ${C.line}; }
.cmp-card dt { font-size: 12.5px; color: ${C.inkSoft}; font-weight: 600; }
.cmp-card dd { margin: 2px 0 0; font-size: 15px; }
.cmp-card dd b { font-family: ${FONT_SERIF}; font-size: 26px; font-weight: 400; letter-spacing: -0.01em; margin-right: 6px; }
@media (max-width: 960px) { .cmp-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .cmp-cols { grid-template-columns: minmax(0, 1fr); } }
.diffs { list-style: none; padding: 0; margin: 0 0 30px; display: grid; gap: 0; }
.diffs li { border-top: 1px solid ${C.line}; padding: 12px 0; font-size: 16px; color: #2E3B49; background: none !important; }
.diffs li b { font-weight: 600; }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin: 0 6px 1px 0; vertical-align: baseline; }
table.data .chg-up { font-weight: 600; }
table.data td .few { color: ${C.muted}; font-size: 13px; }
.strip { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.strip > div { min-width: 0; }
.strip .who { font-size: 14px; font-weight: 600; margin: 0 0 4px; display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
.strip .who .cnt { font-weight: 400; color: ${C.inkSoft}; margin-left: 8px; }
.trend-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 0 28px; margin: 0 0 30px; }
.tcard { display: flex; flex-direction: column; padding: 16px 0 14px; border-top: 2px solid var(--accent, ${C.ink}); min-width: 0; background: none !important; }
.tcard.rise { --accent: ${C.brick}; }
.tcard.fall { --accent: ${C.dusty}; }
.tcard .dim { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: ${C.inkSoft}; margin: 0 0 4px; }
.tcard h3 { font-family: ${FONT_SERIF}; font-weight: 400; font-size: 22px; line-height: 1.2; margin: 0 0 6px; }
.tcard h3 a { text-decoration: none; }
.tcard h3 a:hover { text-decoration: underline; text-underline-offset: 4px; }
.tcard .chg { font-family: ${FONT_SERIF}; font-size: 34px; letter-spacing: -0.02em; line-height: 1.1; margin: 0 0 2px; }
.tcard .chg small { font-family: ${FONT_SANS}; font-size: 14px; font-weight: 500; color: ${C.inkSoft}; letter-spacing: 0; margin-left: 6px; }
.tcard .txt { font-size: 14px; color: #33404D; margin: 6px 0 8px; }
.tcard .foot { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; color: ${C.inkSoft}; }
.in-short { max-width: 820px; font-size: 16px; line-height: 1.55; color: #33404D; margin: 4px 0 30px; padding-left: 14px; border-left: 2px solid ${C.ink}; }
.in-short b { color: ${C.ink}; }
.sub-h { font-family: ${FONT_SERIF}; font-size: 22px; font-weight: 500; line-height: 1.25; margin: 34px 0 14px; color: ${C.ink}; }
.section > .wrap > .sub-h:first-child, .subsection:first-of-type > .sub-h { margin-top: 8px; }
.sub-intro { max-width: 720px; color: #33404D; margin: -6px 0 16px; }
.subsection { margin-top: 18px; }
.explorer-filters { display: flex; flex-wrap: wrap; gap: 12px 28px; align-items: flex-end; background: ${C.bg2}; border: 1px solid ${C.line}; padding: 14px 18px; margin: 0 0 24px; }
.explorer-filters .filter-note { flex: 1 1 260px; margin: 0; align-self: center; }
.period { display: flex; flex-wrap: wrap; gap: 6px 24px; align-items: baseline; font-size: 15px; color: #33404D; margin: 0 0 18px; }
.period b { color: ${C.ink}; }
.empty-card { padding: 18px 0; border-top: 1px solid ${C.line}; font-size: 15px; color: #33404D; margin: 0 0 30px; }
.state-top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 48px; align-items: start; }
.state-card { padding: 22px 0 20px; border-top: 2px solid ${C.ink}; background: none !important; }
.state-card h2 { font-size: 32px; margin: 0 0 4px; }
.state-card .rate { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin: 10px 0 2px; }
.state-card .rate b { font-family: ${FONT_SERIF}; font-size: 52px; font-weight: 400; letter-spacing: -0.02em; line-height: 1; }
.state-card .rate span { font-size: 15px; color: #33404D; }
.state-card .vs { font-size: 17px; margin: 10px 0 4px; }
.state-card h3 { margin: 18px 0 8px; font-size: 15px; }
.hbars { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.hbars li { display: grid; grid-template-columns: minmax(0, 1fr) 64px; gap: 2px 10px; align-items: center; font-size: 14px; }
.hbars .lab { grid-column: 1 / -1; display: flex; justify-content: space-between; gap: 8px; }
.hbars .lab .nat { color: ${C.inkSoft}; font-size: 12.5px; white-space: nowrap; }
.hbars .track { position: relative; height: 10px; background: rgba(38,53,67,0.07); border-radius: 0 2px 2px 0; }
.hbars .fill { position: absolute; left: 0; top: 0; bottom: 0; background: ${C.ink}; border-radius: 0 3px 3px 0; }
.hbars .tick { position: absolute; top: -3px; bottom: -3px; width: 2px; background: ${C.brick}; }
.hbars .val { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.links-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; font-size: 15px; }
.links-list a { font-weight: 600; }
@media (max-width: 960px) { .state-top { grid-template-columns: minmax(0, 1fr); gap: 26px; } }
.help-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 40px; margin: 0 0 30px; }
.help { padding: 20px 0 18px; border-top: 2px solid ${C.ink}; background: none !important; }
.help h2 { font-size: 24px; margin: 0 0 8px; }
.help p, .help ol { font-size: 15px; color: #33404D; }
.help ol { padding-left: 20px; margin: 0 0 4px; }
.help li { margin-bottom: 8px; }
@media (max-width: 760px) { .help-grid { grid-template-columns: minmax(0, 1fr); } }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }
  .reveal { opacity: 1 !important; transform: none !important; }
  .img-slot.drift img { transform: none !important; }
  html.reveal-on .img-slot.bleed img { clip-path: none !important; opacity: 1 !important; }
}
@media print {
  .reveal, html.reveal-on .reveal { opacity: 1 !important; transform: none !important; transition: none !important; }
  html.reveal-on .img-slot.bleed img, .img-slot.drift img { clip-path: none !important; opacity: 1 !important; transform: none !important; }
}
@media print { .filters, .areas, .bar-end, .chart-foot button, .status, .nav-toggle { display: none !important; } .site-header { position: static; } .site-footer { background: none; color: ${C.ink}; } }
`;

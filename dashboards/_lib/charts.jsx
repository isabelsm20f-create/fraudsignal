// FraudSignal chart components: plain SVG drawn from Malloy query rows.
// Conventions (dataviz method): 2px lines, >=8px markers with a 2px white ring, bars <= 24px
// with a 4px rounded data end, hairline solid gridlines, one y-axis per chart, a hover/keyboard
// layer on every chart, and a table view (rendered by ChartFrame) so no value is tooltip-only.
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import usStates from "us-atlas/states-10m.json";
import { C } from "./styles.js";
import { fmtInt, fmtMonth, fmtTick, toDate, monShort } from "./format.js";
import { t } from "./i18n.js";
import { useDataState, retry } from "./status.js";

// ---------------------------------------------------------------- helpers

export function useWidth(fallback = 640) {
  const ref = useRef(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const set = () => { const cw = Math.floor(ref.current.getBoundingClientRect().width); if (cw > 0) setW(cw); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function linear([d0, d1], [r0, r1]) {
  const k = (r1 - r0) / (d1 - d0 || 1);
  const f = (v) => r0 + (v - d0) * k;
  f.invert = (p) => d0 + (p - r0) / k;
  return f;
}

export function niceTicks(min, max, count = 5) {
  if (!isFinite(min) || !isFinite(max)) return [0];
  if (min === max) { max = min + 1; }
  const step0 = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const err = step0 / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

function timeTicks(t0, t1, width) {
  const d0 = new Date(t0), d1 = new Date(t1);
  const years = d1.getUTCFullYear() - d0.getUTCFullYear();
  const maxTicks = Math.max(2, Math.floor(width / 64));
  const out = [];
  if (years >= 3) {
    const every = Math.ceil((years + 1) / maxTicks);
    for (let y = d0.getUTCFullYear() + (d0.getUTCMonth() > 0 ? 1 : 0); y <= d1.getUTCFullYear(); y += every)
      out.push({ t: Date.UTC(y, 0, 1), label: String(y) });
  } else {
    const months = years * 12 + d1.getUTCMonth() - d0.getUTCMonth();
    const every = [1, 2, 3, 6, 12].find((m) => months / m <= maxTicks) || 12;
    for (let i = 0; i <= months; i++) {
      const d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + i, 1));
      if (d.getUTCMonth() % every === 0) out.push({ t: +d, label: d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : monShort(d) });
    }
  }
  return out;
}

const textWidth = (s, px = 12) => String(s).length * px * 0.58;

function pathFor(points) {
  // points: [[x, y|null], ...]; gaps break the line
  let d = "", pen = false;
  for (const [x, y] of points) {
    if (y == null || !isFinite(y)) { pen = false; continue; }
    d += `${pen ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** Tooltip box positioned inside a relatively positioned .plot */
function Tip({ x, y, width, children }) {
  const left = Math.min(Math.max(x + 14, 0), Math.max(0, width - 230));
  const flip = x + 14 + 230 > width;
  return (
    <div className="tip" style={{ left: flip ? Math.max(0, x - 244) : left, top: Math.max(0, y) }} role="presentation">
      {children}
    </div>
  );
}

/** Reserved-height placeholder while data loads, so the page does not jump when charts arrive. */
export function Placeholder({ height = 200, loading = true, innerRef, text }) {
  const state = useDataState();
  if (loading && state === "failed") {
    // Loading has failed: say so (no empty axes, no zeros), and offer a retry.
    return (
      <div ref={innerRef} className="placeholder failed" style={{ height }} role="alert">
        <p>{t("common.notLoaded")}</p>
        <button type="button" onClick={retry}>{t("common.retry")}</button>
      </div>
    );
  }
  return loading
    ? <div ref={innerRef} className="placeholder" style={{ height }} aria-busy="true">{text || t("common.loadingData")}</div>
    : <div ref={innerRef} className="empty">{text || t("common.noDataSel")}</div>;
}

/** Inline "Loading…" that turns into "not loaded" if loading fails, for short text slots. */
export function LoadingNote({ className = "muted small" }) {
  const state = useDataState();
  return <p className={className}>{state === "failed" ? t("common.notLoaded") : t("common.loading")}</p>;
}

export function TipRows({ title, rows, note }) {
  return (
    <>
      {title && <div className="t">{title}</div>}
      {rows.map((r, i) => (
        <div className="row" key={i}>
          <span className="k">
            {r.color && (r.box ? <i className="key-box" style={{ background: r.color }} /> : <i className="key-line" style={{ borderColor: r.color, borderTopStyle: r.dash ? "dashed" : "solid" }} />)}
            {r.k}
          </span>
          <span className="v">{r.v}</span>
        </div>
      ))}
      {note && <div className="note">{note}</div>}
    </>
  );
}

// ---------------------------------------------------------------- line chart

/**
 * series: [{ key, label, color, dash?, values: [{ x, y }] }]   x: Date|ISO (time) or number (linear)
 * band:   { label, color, values: [{ x, y0, y1 }] }            shaded expected range
 * markers:[{ x, y, color, label }]                              flagged points
 * refLines:[{ y, label }]   vlines:[{ x, label }]
 */
export function LineChart({
  series, band, markers = [], refLines = [], vlines = [], height = 260, xType = "time",
  yFmt = fmtTick, valueFmt = fmtInt, xFmt, yMin, yMax, ariaLabel, tipExtra, compact = false, loading = false,
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const X = (v) => (xType === "time" ? +toDate(v) : v);
  const xf = xFmt || (xType === "time" ? fmtMonth : String);

  const prepared = useMemo(() => series.map((s) => ({ ...s, pts: s.values.map((v) => ({ x: X(v.x), y: v.y })) })), [series]);
  const xs = useMemo(() => {
    const set = new Set();
    prepared.forEach((s) => s.pts.forEach((p) => set.add(p.x)));
    if (band) band.values.forEach((v) => set.add(X(v.x)));
    return [...set].sort((a, b) => a - b);
  }, [prepared, band]);

  if (!xs.length) return <Placeholder innerRef={ref} height={height} loading={loading} />;

  const ys = [];
  prepared.forEach((s) => s.pts.forEach((p) => p.y != null && isFinite(p.y) && ys.push(p.y)));
  if (band) band.values.forEach((v) => { if (v.y0 != null) ys.push(v.y0); if (v.y1 != null) ys.push(v.y1); });
  refLines.forEach((r) => ys.push(r.y));
  markers.forEach((m) => ys.push(m.y));
  let lo = yMin != null ? yMin : Math.min(0, ...ys);
  let hi = yMax != null ? yMax : Math.max(...ys);
  if (yMax == null && hi <= lo) hi = lo + 1;
  const ticks = niceTicks(lo, hi, compact ? 3 : 5);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);

  const mL = Math.max(...ticks.map((t) => textWidth(yFmt(t), 13))) + 12;
  const mR = 14, mT = 12, mB = 28;
  const W = Math.max(width, 200), H = height;
  const x = linear([xs[0], xs[xs.length - 1]], [mL, W - mR]);
  const y = linear([lo, hi], [H - mB, mT]);
  const xticks = xType === "time" ? timeTicks(xs[0], xs[xs.length - 1], W - mL - mR) : niceTicks(xs[0], xs[xs.length - 1], Math.max(2, Math.min(12, Math.floor((W - mL - mR) / 60)))).map((t) => ({ t, label: xf(t) })).filter((t) => t.t >= xs[0] && t.t <= xs[xs.length - 1]);

  const idxAt = (px) => {
    const v = x.invert(px);
    let best = 0;
    for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - v) < Math.abs(xs[best] - v)) best = i;
    return best;
  };
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(idxAt(e.clientX - r.left));
  };
  const onKey = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      setHover((h) => Math.min(xs.length - 1, Math.max(0, (h == null ? xs.length - 1 : h) + (e.key === "ArrowRight" ? 1 : -1))));
    } else if (e.key === "Home") { e.preventDefault(); setHover(0); }
    else if (e.key === "End") { e.preventDefault(); setHover(xs.length - 1); }
    else if (e.key === "Escape") setHover(null);
  };

  const hx = hover != null ? xs[hover] : null;
  const valueAt = (s, t) => { const p = s.pts.find((p) => p.x === t); return p ? p.y : null; };
  const bandAt = (t) => band && band.values.find((v) => X(v.x) === t);
  const tipRows = hx == null ? [] : [
    ...prepared.map((s) => ({ k: s.label, v: valueFmt(valueAt(s, hx)), color: s.color, dash: s.dash })),
    ...(band && bandAt(hx) && bandAt(hx).y0 != null ? [{ k: band.label, v: `${valueFmt(bandAt(hx).y0)} – ${valueFmt(bandAt(hx).y1)}`, color: band.color, box: true }] : []),
  ];
  const extra = hx != null && tipExtra ? tipExtra(hx, hover) : null;
  const live = hx == null ? "" : `${xf(hx)}: ${tipRows.map((r) => `${r.k} ${r.v}`).join(", ")}${extra ? ". " + extra : ""}`;

  return (
    <div className="plot" ref={ref}>
      <svg width={W} height={H} role="group" aria-label={ariaLabel} className={loading ? "loading" : ""}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={mL} x2={W - mR} y1={y(t)} y2={y(t)} stroke={t === 0 ? C.axis : C.grid} strokeWidth="1" />
            <text x={mL - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="13" fill={C.axisText}>{yFmt(t)}</text>
          </g>
        ))}
        {xticks.map((t) => (
          <text key={t.t} x={x(t.t)} y={H - 8} textAnchor="middle" fontSize="13" fill={C.axisText}>{t.label}</text>
        ))}
        {band && (
          <path
            d={(() => {
              const v = band.values.filter((b) => b.y0 != null && b.y1 != null).map((b) => ({ t: X(b.x), y0: b.y0, y1: b.y1 }));
              // split into contiguous runs
              const runs = []; let run = [];
              const pos = new Map(xs.map((t, i) => [t, i]));
              v.forEach((b, i) => { if (i > 0 && pos.get(b.t) !== pos.get(v[i - 1].t) + 1) { runs.push(run); run = []; } run.push(b); });
              if (run.length) runs.push(run);
              return runs.map((r) => `M${r.map((b) => `${x(b.t).toFixed(1)},${y(b.y1).toFixed(1)}`).join("L")}L${r.slice().reverse().map((b) => `${x(b.t).toFixed(1)},${y(b.y0).toFixed(1)}`).join("L")}Z`).join("");
            })()}
            fill={band.color}
            opacity="0.45"
          />
        )}
        {vlines.map((v, i) => {
          const px = x(X(v.x));
          if (px < mL - 1 || px > W - mR + 1) return null;
          return (
            <g key={i}>
              <line x1={px} x2={px} y1={mT} y2={H - mB} stroke={C.axis} strokeWidth="1" />
              {v.label && !compact && <text x={px + 4} y={mT + 9} fontSize="12.5" fill={C.axisText}>{v.label}</text>}
            </g>
          );
        })}
        {refLines.map((r, i) => (
          <g key={i}>
            <line x1={mL} x2={W - mR} y1={y(r.y)} y2={y(r.y)} stroke={C.muted} strokeWidth="1" />
          </g>
        ))}
        {prepared.map((s) => (
          <path key={s.key} d={pathFor(s.pts.map((p) => [x(p.x), p.y == null ? null : y(p.y)]))} fill="none" stroke={s.color}
            strokeWidth={s.width || 2} strokeDasharray={s.dash ? "5 4" : undefined} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {/* reference-line labels sit at the left end, above the line, with a halo in the page colour, drawn after
            the series so a line passing through never hides them */}
        {refLines.filter((r) => r.label).map((r, i) => (
          <text key={`rl${i}`} x={mL + 6} y={y(r.y) - 6} textAnchor="start" fontSize="12.5" fill={C.axisText}
            stroke={C.bg} strokeWidth="4" strokeLinejoin="round" paintOrder="stroke">{r.label}</text>
        ))}
        {markers.map((m, i) => (
          <circle key={i} cx={x(X(m.x))} cy={y(m.y)} r="4.5" fill={m.color || C.rose} stroke="#fff" strokeWidth="2" />
        ))}
        {hx != null && (
          <g pointerEvents="none">
            <line x1={x(hx)} x2={x(hx)} y1={mT} y2={H - mB} stroke={C.ink} strokeWidth="1" opacity="0.35" />
            {prepared.map((s) => { const v = valueAt(s, hx); return v == null ? null : <circle key={s.key} cx={x(hx)} cy={y(v)} r="4" fill={s.color} stroke="#fff" strokeWidth="2" />; })}
          </g>
        )}
        <rect x={mL} y={0} width={Math.max(0, W - mL - mR)} height={H - mB} fill="transparent" tabIndex={0} role="application" aria-roledescription={t("common.chartRole")} className="focus-target"
          aria-label={`${ariaLabel}. ${t("common.chartKeys")}`}
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)} style={{ cursor: "crosshair" }} />
      </svg>
      {hx != null && (
        <Tip x={x(hx)} y={mT} width={W}>
          <TipRows title={xf(hx)} rows={tipRows} note={extra} />
        </Tip>
      )}
      <div className="sr-only" aria-live="polite">{live}</div>
    </div>
  );
}

// ---------------------------------------------------------------- horizontal bars

/** rows: [{ key, label, value, color?, tip? }] — one series, single hue, value at the bar tip. */
export function BarChart({ rows, fmt = fmtInt, color = C.blue, ariaLabel, maxLabel = 230, onSelect, selected, loading = false }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (!rows.length) return <Placeholder innerRef={ref} height={160} loading={loading} />;
  const narrow = width < 520;
  const labelW = narrow ? 0 : Math.min(maxLabel, Math.max(...rows.map((r) => textWidth(r.label, 13.5))) + 12);
  const valW = Math.max(...rows.map((r) => textWidth(fmt(r.value), 13))) + 10;
  const rowH = narrow ? 44 : 32, bar = 16;
  const W = Math.max(width, 240), H = rows.length * rowH + 4;
  const max = Math.max(...rows.map((r) => r.value || 0), 0) || 1;
  const x = linear([0, max], [labelW, W - valW]);
  return (
    <div className="plot" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={ariaLabel} className={loading ? "loading" : ""}>
        <line x1={labelW} x2={labelW} y1={0} y2={H} stroke={C.axis} strokeWidth="1" />
        {rows.map((r, i) => {
          const top = i * rowH + (narrow ? 20 : (rowH - bar) / 2);
          const w = Math.max(0, x(r.value || 0) - labelW);
          const rad = Math.min(4, w);
          const fill = r.color || color;
          const isSel = selected != null && selected === r.key;
          return (
            <g key={r.key || r.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
              onClick={onSelect ? () => onSelect(r.key) : undefined} style={{ cursor: onSelect ? "pointer" : "default" }}>
              <rect x={0} y={i * rowH} width={W} height={rowH} fill={hover === i || isSel ? "#F3F5F8" : "transparent"} />
              <text x={narrow ? 0 : labelW - 10} y={narrow ? i * rowH + 13 : top + bar / 2} dy="0.34em" textAnchor={narrow ? "start" : "end"} fontSize="13.5" fill={C.ink}>{r.label}</text>
              {w > 0 && <path d={`M${labelW},${top}h${w - rad}a${rad},${rad} 0 0 1 ${rad},${rad}v${bar - 2 * rad}a${rad},${rad} 0 0 1 -${rad},${rad}h-${w - rad}Z`} fill={fill} />}
              <text x={labelW + w + 6} y={top + bar / 2} dy="0.34em" fontSize="13" fill={C.ink} fontWeight="600">{fmt(r.value)}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && rows[hover].tip && (
        <Tip x={Math.min(x(rows[hover].value || 0), W - 240)} y={hover * rowH + rowH} width={W}>{rows[hover].tip}</Tip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- dumbbell (two periods per category)

/** rows: [{ label, a, b }]; a = earlier period (sand), b = later period (blue). */
export function Dumbbell({ rows, aLabel, bLabel, fmt = fmtInt, ariaLabel, changeFmt, loading = false }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (!rows.length) return <Placeholder innerRef={ref} height={360} loading={loading} />;
  const narrow = width < 520;
  const labelW = narrow ? 0 : Math.min(230, Math.max(...rows.map((r) => textWidth(r.label, 13.5))) + 14);
  const rowH = narrow ? 46 : 34;
  const W = Math.max(width, 240), mR = 64, H = rows.length * rowH + 26;
  const max = Math.max(...rows.flatMap((r) => [r.a || 0, r.b || 0])) || 1;
  const ticks = niceTicks(0, max, Math.max(2, Math.floor((W - labelW) / 110)));
  const x = linear([0, ticks[ticks.length - 1]], [labelW + 6, W - mR]);
  return (
    <div className="plot" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={0} y2={H - 22} stroke={t === 0 ? C.axis : C.grid} />
            <text x={x(t)} y={H - 6} textAnchor="middle" fontSize="13" fill={C.axisText}>{fmtTick(t)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const cy = i * rowH + (narrow ? 30 : rowH / 2);
          const ch = r.a ? r.b / r.a - 1 : null;
          return (
            <g key={r.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={0} y={i * rowH} width={W} height={rowH} fill={hover === i ? "#F3F5F8" : "transparent"} />
              <text x={narrow ? 0 : labelW - 10} y={narrow ? i * rowH + 13 : cy} dy="0.34em" textAnchor={narrow ? "start" : "end"} fontSize="13.5" fill={C.ink}>{r.label}</text>
              <line x1={x(r.a || 0)} x2={x(r.b || 0)} y1={cy} y2={cy} stroke="#B9C1CB" strokeWidth="2" />
              <circle cx={x(r.a || 0)} cy={cy} r="5" fill={C.sand} stroke="#fff" strokeWidth="2" />
              <circle cx={x(r.b || 0)} cy={cy} r="5" fill={C.blue} stroke="#fff" strokeWidth="2" />
              <text x={W - 4} y={cy} dy="0.34em" textAnchor="end" fontSize="13" fontWeight="600" fill={C.ink}>{changeFmt ? changeFmt(ch) : ""}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <Tip x={x(rows[hover].b || 0)} y={hover * rowH + rowH} width={W}>
          <TipRows title={rows[hover].label} rows={[
            { k: bLabel, v: fmt(rows[hover].b), color: C.blue, box: true },
            { k: aLabel, v: fmt(rows[hover].a), color: C.sand, box: true },
          ]} />
        </Tip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- US state choropleth

const STATES = feature(usStates, usStates.objects.states).features;

/** values: Map(stateName -> value); breaks: ascending upper bounds of the first n-1 classes; colors: n colours. */
export function Choropleth({ values, breaks, colors, fmt, selected, onSelect, ariaLabel, tipFor, loading = false }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const W = Math.max(width, 280), H = Math.round(W * 0.62);
  const { paths } = useMemo(() => {
    const fc = { type: "FeatureCollection", features: STATES.filter((f) => f.properties.name !== "Puerto Rico") };
    const proj = geoAlbersUsa().fitSize([W, H], fc);
    const gp = geoPath(proj);
    return { paths: STATES.map((f) => ({ name: f.properties.name, d: gp(f), c: gp.centroid(f) })).filter((p) => p.d) };
  }, [W, H]);
  const colorFor = (v) => {
    if (v == null || !isFinite(v)) return "#F0F1F3";
    let i = breaks.findIndex((b) => v < b);
    if (i < 0) i = colors.length - 1;
    return colors[i];
  };
  const hv = hover && paths.find((p) => p.name === hover);
  return (
    <div className="plot" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={ariaLabel} className={loading ? "loading" : ""}>
        {paths.map((p) => (
          <path key={p.name} d={p.d} fill={colorFor(values.get(p.name))} stroke="#fff" strokeWidth="1"
            onPointerEnter={() => setHover(p.name)} onPointerLeave={() => setHover(null)}
            onClick={onSelect ? () => onSelect(p.name) : undefined} style={{ cursor: onSelect ? "pointer" : "default" }} />
        ))}
        {paths.filter((p) => p.name === selected || p.name === hover).map((p) => (
          <path key={"o" + p.name} d={p.d} fill="none" stroke={C.ink} strokeWidth={p.name === selected ? 2 : 1.25} pointerEvents="none" />
        ))}
      </svg>
      {hv && (
        <Tip x={hv.c[0]} y={Math.max(0, hv.c[1] - 10)} width={W}>
          {tipFor ? tipFor(hv.name) : <TipRows title={hv.name} rows={[{ k: "Value", v: fmt(values.get(hv.name)) }]} />}
        </Tip>
      )}
    </div>
  );
}

export function ClassLegend({ breaks, colors, fmt }) {
  const labels = colors.map((_, i) =>
    i === 0 ? t("common.under", { v: fmt(breaks[0]) }) : i === colors.length - 1 ? t("common.orMore", { v: fmt(breaks[i - 1]) }) : `${fmt(breaks[i - 1])} – ${fmt(breaks[i])}`);
  return (
    <ul className="legend" aria-label={t("common.mapKey")}>
      {colors.map((c, i) => <li key={i}><i className="key-box" style={{ background: c }} />{labels[i]}</li>)}
    </ul>
  );
}

// ---------------------------------------------------------------- heat map (companies x months)

/** cells: [{ row, rowLabel, col (Date|ISO), value, flag, ok, tip }] ; colorFor(value, cell) */
export function Heatmap({ rows, cols, cells, colorFor, ariaLabel, onRowSelect, selectedRow, groupOf, loading = false }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (!cells.length || !rows.length) return <Placeholder innerRef={ref} height={380} loading={loading || !rows.length} />;
  const narrow = width < 640;
  const labelW = narrow ? 110 : 210;
  const W = Math.max(width, 320);
  const cw = Math.max(6, (W - labelW) / cols.length);
  const ch = 22, gap = 2;
  let yy = 18;
  const layout = [];
  let lastGroup = null;
  rows.forEach((r) => {
    const g = groupOf ? groupOf(r.key) : null;
    if (g !== lastGroup) { if (lastGroup !== null) yy += 14; lastGroup = g; }
    layout.push({ ...r, y: yy });
    yy += ch;
  });
  const H = yy + 22;
  const byKey = new Map(cells.map((c) => [`${c.row}|${+toDate(c.col)}`, c]));
  const colT = cols.map((c) => +toDate(c));
  const hc = hover && byKey.get(hover);
  return (
    <div className="plot" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={ariaLabel}>
        {colT.map((t, j) => {
          const d = new Date(t);
          return d.getUTCMonth() === 0 || j === 0
            ? <text key={t} x={labelW + j * cw} y={11} fontSize="12.5" fill={C.axisText}>{j === 0 && d.getUTCMonth() !== 0 ? fmtMonth(d) : d.getUTCFullYear()}</text>
            : null;
        })}
        {layout.map((r) => (
          <g key={r.key}>
            <text x={labelW - 8} y={r.y + ch / 2} dy="0.34em" textAnchor="end" fontSize="12.5"
              fill={C.ink} fontWeight={selectedRow === r.key ? 700 : 400}
              style={{ cursor: onRowSelect ? "pointer" : "default" }} onClick={onRowSelect ? () => onRowSelect(r.key) : undefined}>
              {narrow ? r.short || r.label : r.label}
            </text>
            {colT.map((t, j) => {
              const c = byKey.get(`${r.key}|${t}`);
              const k = `${r.key}|${t}`;
              const x0 = labelW + j * cw;
              return (
                <g key={t} onPointerEnter={() => setHover(k)} onPointerLeave={() => setHover(null)}>
                  <rect x={x0} y={r.y} width={Math.max(1, cw - gap)} height={ch - gap} fill={c ? colorFor(c.value, c) : "#F7F7F7"} />
                  {c && c.flag && <circle cx={x0 + (cw - gap) / 2} cy={r.y + (ch - gap) / 2} r={Math.min(3, cw / 4)} fill="#fff" />}
                  {hover === k && <rect x={x0 - 0.5} y={r.y - 0.5} width={Math.max(1, cw - gap) + 1} height={ch - gap + 1} fill="none" stroke={C.ink} strokeWidth="1.5" />}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {hc && (
        <Tip x={labelW + colT.indexOf(+toDate(hc.col)) * cw} y={layout.find((r) => r.key === hc.row).y + ch + 4} width={W}>{hc.tip}</Tip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- small multiples

/** panels: [{ key, title, series, ... }] — each panel is a compact LineChart with its own scale. */
export function SmallMultiples({ panels, min = 230, height = 130, ...rest }) {
  if (!panels.length) return <Placeholder height={2 * height + 60} loading={rest.loading} />;
  // keep every panel's plot on the same baseline when one title wraps to two lines
  const twoLines = panels.some((p) => String(p.title).length > 26);
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: "22px 28px" }}>
      {panels.map((p) => (
        <div key={p.key}>
          <h4 style={{ fontSize: 14, fontWeight: 600, margin: "0 0 2px", lineHeight: 1.35, minHeight: twoLines ? "2.7em" : undefined }}>{p.title}</h4>
          {p.sub && <div className="small muted" style={{ marginBottom: 4 }}>{p.sub}</div>}
          <LineChart compact height={height} ariaLabel={p.aria || p.title} {...rest} {...p} />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- sparkline (trend cards, home page)

/** values: numbers, oldest first. shade: [{ from, to }] index ranges drawn as pale bands (the compared periods). */
export function Sparkline({ values, shade = [], height = 46, color = C.blue, fill = C.tint.blue, ariaLabel }) {
  const [ref, width] = useWidth(240);
  const W = Math.max(width, 120), H = height, pad = 3;
  if (!values || !values.length) return <div ref={ref} style={{ height }} />;
  const max = Math.max(...values, 1);
  const x = (i) => pad + (i / Math.max(1, values.length - 1)) * (W - 2 * pad);
  const y = (v) => H - pad - (v / max) * (H - 2 * pad);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <div ref={ref} className="plot" style={{ height }}>
      <svg width={W} height={H} role="img" aria-label={ariaLabel}>
        {shade.map((s, i) => (
          <rect key={i} x={x(s.from) - 2} y={0} width={Math.max(4, x(s.to) - x(s.from) + 4)} height={H} fill={s.color || C.tint.sand} />
        ))}
        {fill && <path d={`${line}L${x(values.length - 1).toFixed(1)},${H - pad}L${x(0).toFixed(1)},${H - pad}Z`} fill={fill} opacity="0.7" />}
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r="3.5" fill={color} stroke="#fff" strokeWidth="2" />
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- dot plot (several series per category row)

/** rows: [{ key, label, values: [{ key, label, v, color, n? }] }] — one dot per series; series keep their colour. */
export function DotPlot({ rows, fmt = (v) => `${Math.round(v * 100)}%`, tickFmt, ariaLabel, max: maxIn, note }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (!rows.length) return <Placeholder innerRef={ref} height={160} loading={false} />;
  const narrow = width < 560;
  const labelW = narrow ? 0 : Math.min(250, Math.max(...rows.map((r) => textWidth(r.label, 13.5))) + 14);
  const rowH = narrow ? 50 : 36, mR = 16;
  const W = Math.max(width, 260), H = rows.length * rowH + 24;
  const all = rows.flatMap((r) => r.values.map((v) => v.v)).filter((v) => v != null && isFinite(v));
  const ticks = niceTicks(0, maxIn ?? Math.max(...all, 0.01), Math.max(2, Math.floor((W - labelW) / 90)));
  const x = linear([0, ticks[ticks.length - 1]], [labelW + 8, W - mR]);
  const nS = Math.max(...rows.map((r) => r.values.length), 1);
  return (
    <div className="plot" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={0} y2={H - 20} stroke={t === 0 ? C.axis : C.grid} />
            <text x={x(t)} y={H - 4} textAnchor="middle" fontSize="12.5" fill={C.axisText}>{(tickFmt || fmt)(t)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const top = i * rowH, cy = top + (narrow ? 32 : rowH / 2);
          const vals = r.values.filter((v) => v.v != null && isFinite(v.v));
          const lo = Math.min(...vals.map((v) => v.v)), hi = Math.max(...vals.map((v) => v.v));
          return (
            <g key={r.key || r.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={0} y={top} width={W} height={rowH} fill={hover === i ? "#F3F5F8" : "transparent"} />
              <text x={narrow ? 0 : labelW - 6} y={narrow ? top + 13 : cy} dy="0.34em" textAnchor={narrow ? "start" : "end"} fontSize="13.5" fill={C.ink}>{r.label}</text>
              {vals.length > 1 && <line x1={x(lo)} x2={x(hi)} y1={cy} y2={cy} stroke="#C9D0D8" strokeWidth="2" />}
              {r.values.map((v, j) => v.v == null || !isFinite(v.v) ? null : (
                <circle key={v.key} cx={x(v.v)} cy={cy + (j - (nS - 1) / 2) * 3} r="6" fill={v.color} stroke="#fff" strokeWidth="2" />
              ))}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <Tip x={x(Math.max(...rows[hover].values.map((v) => v.v || 0)))} y={hover * rowH + rowH - 4} width={W}>
          <TipRows title={rows[hover].label} note={note}
            rows={rows[hover].values.map((v) => ({ k: v.label, v: v.v == null ? "–" : `${fmt(v.v)}${v.n != null ? ` (${fmtInt(v.n)})` : ""}`, color: v.color, box: true }))} />
        </Tip>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- flag strip (unusual activity, 24 months)

/** months: ISO strings; rows: [{ label, cells: [{ flag, assessed, tip }] }]; one row per indicator. */
export function FlagStrip({ months, rows, color = C.rose, ariaLabel }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const labelW = width < 520 ? 70 : 110;
  const W = Math.max(width, 260), rowH = 20, H = rows.length * rowH + 18;
  const cw = (W - labelW) / Math.max(1, months.length);
  return (
    <div className="plot" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={ariaLabel}>
        {months.map((m, j) => {
          const d = toDate(m);
          return d.getUTCMonth() === 0 || j === 0
            ? <text key={m} x={labelW + j * cw + 1} y={H - 3} fontSize="12" fill={C.axisText}>{j === 0 && d.getUTCMonth() !== 0 ? fmtMonth(d) : d.getUTCFullYear()}</text> : null;
        })}
        {rows.map((r, i) => (
          <g key={r.label}>
            <text x={labelW - 8} y={i * rowH + rowH / 2} dy="0.34em" textAnchor="end" fontSize="12.5" fill={C.ink}>{r.label}</text>
            <line x1={labelW} x2={W} y1={i * rowH + rowH / 2} y2={i * rowH + rowH / 2} stroke={C.grid} />
            {r.cells.map((c, j) => {
              const cx = labelW + j * cw + cw / 2, cy = i * rowH + rowH / 2;
              return (
                <g key={j} onPointerEnter={() => setHover({ i, j })} onPointerLeave={() => setHover(null)}>
                  <rect x={labelW + j * cw} y={i * rowH} width={cw} height={rowH} fill="transparent" />
                  {c.flag ? <circle cx={cx} cy={cy} r={Math.min(6, cw / 2 - 1)} fill={color} stroke="#fff" strokeWidth="2" />
                    : c.assessed ? <circle cx={cx} cy={cy} r="2" fill="#AEB7C2" />
                    : <circle cx={cx} cy={cy} r="2.5" fill="none" stroke="#C9D0D8" />}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {hover && rows[hover.i].cells[hover.j].tip && (
        <Tip x={labelW + hover.j * cw} y={hover.i * rowH + rowH} width={W}>{rows[hover.i].cells[hover.j].tip}</Tip>
      )}
    </div>
  );
}

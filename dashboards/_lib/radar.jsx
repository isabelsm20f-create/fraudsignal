// Building blocks for the Fraud Radar pages: page head with image slot, ranked lists, segmented controls.
import React, { useState } from "react";
import { ImageSlot } from "./shell.jsx";
import { t } from "./i18n.js";

/** Page head: kicker, question title, standfirst, optional answer slot, optional image (hidden on small screens). */
export function RadarHead({ kicker, title, standfirst, image, lang, children }) {
  return (
    <div className={`wrap page-head${image ? "" : " no-img"}`}>
      <div>
        <p className="kicker">{kicker}</p>
        <h1>{title}</h1>
        {standfirst && <p className="standfirst">{standfirst}</p>}
        {children}
      </div>
      {image && <ImageSlot name={image} lang={lang} className="bleed reveal reveal-self" sizes="(max-width: 960px) 100vw, 44vw" eager />}
    </div>
  );
}

/** Ranked horizontal bars (editorial: thin bars, values right-aligned, one highlighted row).
    items: [{ key, label, sub, value, display, sel, lang }]; values may be null (shown as "not published", never 0). */
export function RankList({ items, onSelect, max, ariaLabel, limit, moreLabel, lessLabel }) {
  const [all, setAll] = useState(false);
  const top = max != null ? max : Math.max(0, ...items.map((i) => (i.value != null && isFinite(i.value) ? i.value : 0)));
  const shown = limit && !all ? items.slice(0, limit) : items;
  return (
    <>
      <ol className="rank" aria-label={ariaLabel}>
        {shown.map((i) => {
          const ok = i.value != null && isFinite(i.value);
          const w = ok && top > 0 ? Math.max(0.4, (i.value / top) * 100) : 0;
          const who = (
            <>
              <b lang={i.lang}>{i.label}</b>
              {i.sub && <small>{i.sub}</small>}
            </>
          );
          return (
            <li key={i.key} className={`${i.sel ? "sel" : ""}${onSelect ? " clickable" : ""}`.trim() || undefined}
              onClick={onSelect ? () => onSelect(i.key) : undefined}>
              {onSelect ? (
                <button type="button" className="who" aria-pressed={!!i.sel} onClick={(e) => { e.stopPropagation(); onSelect(i.key); }}>{who}</button>
              ) : <span className="who">{who}</span>}
              <span className="track" aria-hidden="true">{ok && <span className="fill" style={{ width: `${w}%` }} />}</span>
              <span className="val">{ok ? i.display : <span className="na">{i.missing || "–"}</span>}</span>
            </li>
          );
        })}
      </ol>
      {limit && items.length > limit && (
        <p style={{ margin: "12px 0 0" }}>
          <button type="button" className="reset" onClick={() => setAll((a) => !a)} aria-expanded={all}>
            {all ? lessLabel : `${moreLabel} (${items.length})`}
          </button>
        </p>
      )}
    </>
  );
}

/** Segmented control (radio group). options: [{ value, label }] */
export function Seg({ name, label, value, onChange, options }) {
  return (
    <div className="field" role="radiogroup" aria-label={label}>
      <span className="label" aria-hidden="true">{label}</span>
      <div className="seg">
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </div>
  );
}

export function Select({ id, label, value, onChange, options, big }) {
  return (
    <div className={`field${big ? " big" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** "show more" labels */
export const more = (lang) => ({ moreLabel: lang === "es" ? "Ver todos" : "Show all", lessLabel: lang === "es" ? "Ver menos" : "Show fewer" });
export { t };

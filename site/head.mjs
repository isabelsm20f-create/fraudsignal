// Pieces of <head> shared by the static pages (site/static.mjs) and the dashboards (site/postbuild.mjs).

/** Runs before the page is drawn: chooses the language (?lang= > saved choice > browser > English), so the
    right language shows at once and <html lang> is correct for screen readers. Same order as dashboards/_lib/i18n.js. */
export const LANG_BOOT = `<script>(function(){var d=document.documentElement,l=null;try{var q=new URLSearchParams(location.search).get("lang");if(q==="en"||q==="es"){l=q;localStorage.setItem("fs-lang",q)}else{var s=localStorage.getItem("fs-lang");if(s==="en"||s==="es")l=s}}catch(e){}if(!l){var n=(navigator.languages&&navigator.languages[0])||navigator.language||"";l=/^es\\b/i.test(n)?"es":"en"}d.lang=l;d.setAttribute("data-lang",l);window.__FS_LANG__=l;d.classList.add("js")})();</script>`;

/** The two text fonts used above the fold (the italic loads when needed). */
export const FONT_PRELOAD = [
  `<link rel="preload" href="./fonts/newsreader.woff2" as="font" type="font/woff2" crossorigin>`,
  `<link rel="preload" href="./fonts/inter.woff2" as="font" type="font/woff2" crossorigin>`,
].join("\n");

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="3" fill="#263543"/><text x="16" y="23.5" font-family="Georgia, 'Times New Roman', serif" font-size="22" fill="#F5F2EA" text-anchor="middle">F</text></svg>\n`;

/** Data status shown in every footer: from the published CFPB snapshot and the Radar status file. */
export function statusData(snap, radar) {
  return {
    cfpb: { updated: snap.processed_at_utc, min: snap.date_received_min, max: snap.date_received_max, last: snap.last_complete_month },
    alerts: radar?.alerts?.run_at || null,
  };
}

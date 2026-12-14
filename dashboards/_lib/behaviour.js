// Small interface behaviours shared by the React pages and the static Home and Help pages.
// No animation runs when the visitor asks for reduced motion.

const reduced = () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let shellReady = false;
/** Menus are native <details>: keyboard and screen-reader friendly without script. This only adds the
    expected niceties: one menu open at a time, Escape and a click elsewhere close it. */
export function initShell() {
  if (shellReady || typeof document === "undefined") return;
  shellReady = true;
  document.documentElement.classList.remove("no-js");
  const menus = () => [...document.querySelectorAll("details[data-menu]")];
  document.addEventListener("toggle", (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.matches("[data-menu]") || !d.open) return;
    menus().forEach((m) => { if (m !== d && !m.contains(d) && !d.contains(m) && !m.classList.contains("nav-toggle")) m.open = false; });
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = menus().filter((m) => m.open);
    open.forEach((m) => { m.open = false; });
    if (open.length) open[open.length - 1].querySelector("summary")?.focus();
  });
  document.addEventListener("click", (e) => {
    menus().forEach((m) => { if (m.open && !m.contains(e.target) && !(m.classList.contains("nav-toggle") && e.target.closest(".areas"))) m.open = false; });
  });
}

/** Fade sections in once as they enter the viewport. */
export function initReveal(root = document) {
  const els = [...root.querySelectorAll(".reveal:not(.in)")];
  if (!els.length) return;
  if (reduced() || !("IntersectionObserver" in window)) { els.forEach((el) => el.classList.add("in")); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  els.forEach((el) => io.observe(el));
}


/** Gentle parallax for one image (moves at most `max` px). Off under reduced motion. */
export function initDrift(el, max = 24) {
  if (!el || reduced()) return;
  el.classList.add("drift");
  const img = () => el.querySelector("img");
  const tick = () => {
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight;
    const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
    el.style.setProperty("--drift", `${(-p * max).toFixed(1)}px`);
  };
  let raf = 0;
  window.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; tick(); }); }, { passive: true });
  tick();
  return img;
}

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

/** The red thread on the home page: one path that leaves the hero image where the photographed thread exits
    it, then runs down the left margin past each section. It is drawn as the reader scrolls (stroke-dashoffset),
    and simply shown complete under reduced motion. Purely decorative (aria-hidden). */
export function initThread(svg) {
  if (!svg) return;
  const path = svg.querySelector("path");
  const host = svg.parentElement;
  let len = 0, top = 0, height = 0;
  const layout = () => {
    const hostBox = host.getBoundingClientRect();
    const W = hostBox.width, H = host.scrollHeight;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.style.height = H + "px";
    const hero = host.querySelector(".hero");
    const img = hero && hero.querySelector(".img-slot");
    const bands = [...host.querySelectorAll("[data-thread-stop]")];
    const rel = (el) => { const b = el.getBoundingClientRect(); return { x: b.left - hostBox.left, y: b.top - hostBox.top, w: b.width, h: b.height }; };
    const narrow = W < 960;
    const gx = narrow ? 7 : Math.max(18, (W - 1240) / 2 + 14);   // left margin of the content column
    let d;
    if (img && !narrow) {
      const r = rel(img);
      // where the photographed thread leaves the frame: data-thread-exit (0-1 in the original image), mapped through
      // object-fit: cover and the focus point (object-position); falls back to two-thirds across the bottom
      let sx = r.x + r.w * 0.66, sy = r.y + r.h;
      const th = (img.dataset.threadExit || "").split(",").map(Number), ratio = Number(img.dataset.ratio);
      if (th.length === 2 && th.every(isFinite) && ratio > 0) {
        const pos = (getComputedStyle(img.querySelector("img") || img).objectPosition || "50% 50%").split(" ").map((v) => parseFloat(v) / 100);
        const s = Math.max(r.w / ratio, r.h) / 1;                    // rendered image height under "cover"
        const rw = s * ratio, rh = s;
        const ox = (r.w - rw) * (isFinite(pos[0]) ? pos[0] : 0.5), oy = (r.h - rh) * (isFinite(pos[1]) ? pos[1] : 0.5);
        sx = r.x + ox + th[0] * rw;
        sy = r.y + Math.min(r.h, oy + th[1] * rh);
      }
      // starts just inside the image's faded bottom edge so the drawn and the photographed thread overlap
      // then crosses to the margin inside the empty band padding below the hero, above the next heading
      d = `M ${sx} ${sy - 60} C ${sx} ${sy + 10}, ${sx - 30} ${sy + 46}, ${(sx + gx) / 2} ${sy + 52} S ${gx} ${sy + 58}, ${gx} ${sy + 150}`;
    } else {
      // small screens: the thread starts below the hero text and stays in the left margin (never across text)
      const r = hero ? rel(hero) : { y: 0, h: 0 };
      const sy = r.y + r.h;
      d = `M ${gx} ${sy} L ${gx} ${sy + 120}`;
    }
    let y = Number(d.split(" ").slice(-1)[0]);
    bands.forEach((b, i) => {
      const r = rel(b);
      const yy = r.y + Math.min(r.h, 160) * 0.5;
      if (yy <= y + 40) return;
      const sway = (i % 2 ? 1 : -1) * (narrow ? 6 : 16);
      d += ` C ${gx + sway} ${y + (yy - y) * 0.35}, ${gx - sway} ${y + (yy - y) * 0.7}, ${gx} ${yy}`;
      y = yy;
    });
    const end = H - 4;
    d += ` C ${gx + 10} ${y + (end - y) * 0.4}, ${gx - 6} ${y + (end - y) * 0.8}, ${gx} ${end}`;
    path.setAttribute("d", d);
    len = path.getTotalLength();
    path.style.strokeDasharray = `${len}`;
    top = hostBox.top + window.scrollY;
    height = H;
    draw();
  };
  const draw = () => {
    if (reduced()) { path.style.strokeDashoffset = "0"; return; }
    const seen = window.scrollY + window.innerHeight * 0.85 - top;
    const p = Math.max(0, Math.min(1, seen / height));
    path.style.strokeDashoffset = `${len * (1 - p)}`;
  };
  let raf = 0;
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
  layout();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", () => requestAnimationFrame(layout));
  window.addEventListener("load", layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  // images arriving later change the layout
  host.querySelectorAll("img").forEach((im) => im.addEventListener("load", layout, { once: true }));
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

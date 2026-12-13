// Render site/og/og.html to docs/og-image.png (1200x630) with headless Chrome and a throwaway profile.
import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const prof = mkdtempSync(join(tmpdir(), "fs-og-")); const port = 9750 + Math.floor(Math.random() * 40);
import { existsSync } from "node:fs";
// Chrome: $CHROME_PATH, else the usual macOS and Linux locations (GitHub's Ubuntu runners ship google-chrome).
const CHROME = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium-browser", "/usr/bin/chromium"].find((p) => p && existsSync(p));
if (!CHROME) throw new Error("render_og: Chrome not found; set CHROME_PATH");
const chrome = spawn(CHROME, [...(process.env.CI ? ["--no-sandbox"] : []), "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
let v; for (let i = 0; i < 200 && !v; i++) { await sleep(250); try { v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch {} }
const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: pathToFileURL(join(root, "site/og/og.html")).href }); await sleep(1500);
await send("Runtime.evaluate", { expression: "document.fonts.ready.then(() => true)", awaitPromise: true });
// layout guard: nothing may overflow the 1200x630 card (a font fallback could otherwise push text off it)
const ov = await send("Runtime.evaluate", { returnByValue: true, expression:
  "[...document.querySelectorAll('.page *')].filter(e => { const r = e.getBoundingClientRect(); return r.right > 1201 || r.bottom > 631 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).whiteSpace === 'nowrap'; }).map(e => e.className || e.tagName)" });
if ((ov.result.result.value || []).length) { console.error("render_og: content overflows the card:", ov.result.result.value); chrome.kill(); process.exit(1); }
const r = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
writeFileSync(join(root, "docs/og-image.png"), Buffer.from(r.result.data, "base64"));
console.log("docs/og-image.png written (1200x630)");
ws.close(); chrome.kill(); await sleep(300); rmSync(prof, { recursive: true, force: true });

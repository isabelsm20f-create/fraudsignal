// Local preview that mimics GitHub Pages project hosting: serves docs/ under /fraudsignal/.
// Usage: node site/serve.mjs [port]   → http://localhost:8765/fraudsignal/
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const docs = join(dirname(fileURLToPath(import.meta.url)), "..", process.argv[3] || "docs"); // optional 2nd arg: folder to serve
const port = Number(process.argv[2] || 8765);
const BASE = "/fraudsignal/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".parquet": "application/octet-stream", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm" };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/" || url.pathname === "/fraudsignal") { res.writeHead(302, { Location: BASE }); return res.end(); }
  if (!url.pathname.startsWith(BASE)) { res.writeHead(404); return res.end("Not found (the site lives under /fraudsignal/)"); }
  let rel = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (rel.endsWith("/")) rel += "index.html";
  const file = normalize(join(docs, rel));
  if (!file.startsWith(docs)) { res.writeHead(403); return res.end(); }
  let st;
  try { st = await stat(file); } catch { st = null; }
  if (!st || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
  try {
    // The project sits in iCloud Drive, which can evict files ("dataless") at any moment; a read then
    // waits for the download or fails transiently. Retry before reporting an error (local preview only).
    let body, lastErr;
    for (let i = 0; i < 6 && !body; i++) {
      try { body = await readFile(file); } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
    }
    if (!body) throw lastErr;
    const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    const type = TYPES[extname(file)] || "application/octet-stream";
    if (range) {
      const start = range[1] ? +range[1] : body.length - +range[2];
      const end = range[1] && range[2] ? +range[2] : body.length - 1;
      res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${body.length}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes" });
      return res.end(req.method === "HEAD" ? undefined : body.subarray(start, end + 1));
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": body.length, "Accept-Ranges": "bytes", "Cache-Control": "no-cache" });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (e) {
    console.error(`read failed: ${rel}: ${e && e.code}`);
    res.writeHead(503, { "Content-Type": "text/plain", "Retry-After": "2" });
    res.end("Temporarily unavailable");
  }
}).listen(port, "127.0.0.1", () => console.log(`FraudSignal preview: http://localhost:${port}${BASE}`));

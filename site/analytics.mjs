// Switch Cloudflare Web Analytics on or off in site/site.config.json (then rebuild and commit).
//   npm run analytics -- on <32-character site token from the Cloudflare dashboard>
//   npm run analytics -- off
// The token is not a secret: it appears in every page that loads the beacon.
import { readFileSync, writeFileSync } from "node:fs";
const [mode, token = ""] = process.argv.slice(2);
const path = new URL("./site.config.json", import.meta.url);
const cfg = JSON.parse(readFileSync(path, "utf8"));
if (mode === "on") {
  const tok = token.trim().replace(/^.*"token"\s*:\s*"([0-9a-f]+)".*$/is, "$1");   // also accepts the pasted snippet
  if (!/^[0-9a-f]{32}$/i.test(tok)) { console.error("That does not look like a Cloudflare Web Analytics site token (32 hexadecimal characters)."); process.exit(1); }
  Object.assign(cfg.analytics, { enabled: true, token: tok });
} else if (mode === "off") {
  Object.assign(cfg.analytics, { enabled: false, token: "" });
} else { console.error("Usage: npm run analytics -- on <token> | off"); process.exit(1); }
writeFileSync(path, JSON.stringify(cfg, null, 2) + "\n");
console.log(`Analytics ${mode}. Next: npm run build, run the tests, commit site/site.config.json and docs/.`);

// Usage: node tests/compile.mjs <file.malloy> [...]  — prints problems (exit 1 if any error).
import { connect } from './lib/mcp.mjs';
const mcp = await connect(process.cwd());
let bad = 0;
for (const f of process.argv.slice(2)) {
  const r = await mcp.call('compile_file', { path: f });
  const probs = (r.problems ?? []).filter((p) => p.severity !== 'debug');
  const errs = probs.filter((p) => p.severity === 'error');
  bad += errs.length;
  console.log(`${errs.length ? 'FAIL' : 'ok  '} ${f}` + (probs.length ? '\n  ' + probs.map((p) => `[${p.severity}] ${p.message} @${JSON.stringify(p.at?.range?.start ?? p.at ?? '')}`).join('\n  ') : ''));
  if (process.env.SHOW) console.log(JSON.stringify(r, null, 1).slice(0, 4000));
}
mcp.close();
process.exit(bad ? 1 : 0);

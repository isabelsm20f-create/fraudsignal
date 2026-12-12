// Runs a batch of Malloy queries through the local malloyyo engine (the same one the dashboards use).
// Usage: node tests/run_malloy.mjs <requests.json>   → prints {id: {ok, rows, problems}} as JSON.
// Each request: { id, model_ref, malloy, givens? }.
import { readFileSync } from 'node:fs';
import { connect } from './lib/mcp.mjs';

const requests = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const mcp = await connect(process.cwd());
const out = {};
for (const r of requests) {
  const args = { model_ref: r.model_ref, malloy: r.malloy, execute: true, max_rows: 10000 };
  if (r.givens) args.givens = r.givens;
  const res = await mcp.call('query', args);
  out[r.id] = typeof res === 'string'
    ? { ok: false, problems: [{ message: res }] }
    : { ok: res.ok, rows: res.rows ?? [], problems: res.problems ?? [] };
}
mcp.close();
process.stdout.write(JSON.stringify(out));

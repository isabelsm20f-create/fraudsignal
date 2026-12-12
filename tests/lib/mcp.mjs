// Minimal stdio client for the local `malloyyo mcp --develop` server (compile / query / yo_help).
// Used by the model tests so every Malloy query runs through the same engine the dashboards use.
import { spawn } from 'node:child_process';

export async function connect(cwd) {
  const p = spawn('npx', ['malloyyo', 'mcp', '--develop'], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', id = 0;
  const pending = new Map();
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    }
  });
  const req = (method, params) => new Promise((r) => {
    const mid = ++id; pending.set(mid, r);
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: mid, method, params }) + '\n');
  });
  await req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fraudsignal-tests', version: '1' } });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const call = async (name, args) => {
    const r = await req('tools/call', { name, arguments: args });
    if (r.error) throw new Error(JSON.stringify(r.error));
    const text = (r.result?.content ?? []).map((c) => c.text).join('\n');
    try { return JSON.parse(text); } catch { return text; }
  };
  return { call, close: () => p.kill() };
}

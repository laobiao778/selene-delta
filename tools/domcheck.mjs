import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, createReadStream, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
const page = process.argv[2] || 'selene-delta.html';
const PORT = 9531;
const userDir = mkdtempSync(join(tmpdir(), 'selene-dc-'));
const root = resolve('.');
const server = http.createServer((req, res) => {
  const p = join(root, decodeURIComponent((req.url || '/').split('?')[0]) === '/' ? page : decodeURIComponent((req.url || '/').split('?')[0]));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': (extname(p) === '.html' ? 'text/html' : 'text/javascript') + '; charset=utf-8' });
  createReadStream(p).pipe(res);
});
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const proc = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion', '--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--window-size=1280,800', '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT, 'about:blank'
  ], { stdio: 'ignore' });
  // HARD TIMEOUT: never leave a headless chrome behind
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} console.error('HARD TIMEOUT — killed chrome'); process.exit(2); }, 75000);
  proc.on('exit', () => clearTimeout(hardKill));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ws, id = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
  let target;
  for (let i = 0; i < 60; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); target = l.find((t) => t.type === 'page'); if (target) break; } catch (e) {} }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.on('open', r));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      console.log('EXC', d.text, d.lineNumber, d.columnNumber, (d.exception && d.exception.description || '').split('\n').slice(0, 4).join(' | '));
    } else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      console.log('CONSOLE', m.params.type, (m.params.args || []).map((a) => a.value ?? a.description).join(' ').slice(0, 300));
    }
  });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
  await sleep(5000);
  const r = await send('Runtime.evaluate', {
    expression: `(() => { const s = document.querySelectorAll('script'); const out=[]; s.forEach((x,i)=>out.push({i, src:x.src, inlineLen:(x.textContent||'').length, hasLt:(x.textContent||'').includes('</')})); return JSON.stringify({n:s.length, out, ua: navigator.userAgent.slice(0,60)}); })()`,
    returnByValue: true
  });
  console.log('SCRIPTS', r.result && r.result.result && r.result.result.value);
  proc.kill(); server.close(); try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
});

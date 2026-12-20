import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
const PORT = 10060;
const page = 'selene-delta.html?test=1';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-mo-'));
const server = http.createServer((req, res) => {
  const p = join(root, decodeURIComponent((req.url || '/').split('?')[0]) === '/' ? page : decodeURIComponent((req.url || '/').split('?')[0]));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': (extname(p) === '.html' ? 'text/html' : 'text/plain') + '; charset=utf-8' });
  createReadStream(p).pipe(res);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const proc = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--window-size=390,844', '--hide-scrollbars', '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT, 'about:blank'
  ], { stdio: 'ignore' });
  setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} process.exit(2); }, 240000);
  let ws, id = 0; const pending = new Map();
  const send = (m, p = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p })); });
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async (n) => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync('shots/m-' + n + '.png', Buffer.from(s.result.data, 'base64')); console.log('shot', n); };
  try {
    let t; for (let i = 0; i < 80; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); t = l.find((x) => x.type === 'page'); if (t) break; } catch (e) {} }
    ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(15000);
    await shot('intro');
    await ev('MG.game.startGame(true); MG.ctx.hud && MG.ctx.hud.showTouch(true)');
    await sleep(5000);
    await shot('hud');
    await ev('MG.ctx.overlays.openMap()'); await sleep(2500); await shot('map');
    await ev('MG.ctx.overlays.closeTop()'); await sleep(600);
    await ev('MG.ctx.overlays.openArchive()'); await sleep(2000); await shot('archive');
    await ev('MG.ctx.overlays.closeTop()'); await sleep(500);
    await ev('MG.ctx.overlays.openSettings()'); await sleep(1500); await shot('settings');
    console.log('SETTINGS', await ev(`(()=>{const seg=document.querySelector('.ov-settings .set-seg');const row=seg.closest('.set-row');const sr=seg.getBoundingClientRect(),rr=row.getBoundingClientRect();return JSON.stringify({q:MG.state.q,overflow:Math.round(sr.right-rr.right),chips:[...seg.querySelectorAll('.seg-btn')].map(b=>Math.round(b.getBoundingClientRect().width)),note:[...document.querySelectorAll('.set-note')].map(n=>n.textContent).find(t=>t.includes('当前水平'))});})()`));
    console.log('CHECK', await ev('JSON.stringify({scrollW: document.documentElement.scrollWidth, innerW: innerWidth, touch: !!document.querySelector(".hud-touch")})'));
  } catch (e) { console.error(e); } finally { try { ws?.close(); } catch (e) {} proc.kill(); server.close(); try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
});

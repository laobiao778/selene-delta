// A/B a feature: boot the game, screenshot; then hide a named object by regex and screenshot again.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
const PORT = 9840;
const expr = process.argv[2] || '';
const hide = process.argv[3] || '';
const page = 'selene-delta.html?skipintro=1&test=1';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-ab-'));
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
    '--window-size=1280,800', '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT, 'about:blank'
  ], { stdio: 'ignore' });
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} process.exit(2); }, 120000);
  proc.on('exit', () => clearTimeout(hardKill));
  let ws, id = 0; const pending = new Map();
  const send = (m, p = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p })); });
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const shot = async (n) => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync('shots/' + n + '.png', Buffer.from(s.result.data, 'base64')); console.log('shot', n); };
  try {
    let t; for (let i = 0; i < 80; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); t = l.find((x) => x.type === 'page'); if (t) break; } catch (e) {} }
    ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(9000);
    await ev('MG.game.startGame(true)');
    await ev('MG.game.cam.intro.blend=1;MG.game.cam.intro.active=false;MG.game.cam.intro.target=1');
    if (expr) await ev(expr);
    await ev('MG.game.cam.dist=MG.game.cam.distTarget; MG.game.snapCamera()');
    await sleep(3000); await ev('MG.game.snapCamera()'); await sleep(800);
    await shot('ab-before');
    if (hide) {
      const n = await ev(`(()=>{let n=0;const re=new RegExp(${JSON.stringify(hide)});MG.scene.traverse(o=>{if(re.test(o.name||'')){o.visible=false;n++;}});return n;})()`);
      console.log('hidden', n);
      await sleep(1500); await ev('MG.game.snapCamera()'); await sleep(600);
      await shot('ab-after');
    }
  } catch (e) { console.error(e); } finally { try { ws?.close(); } catch (e) {} proc.kill(); server.close(); try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
});

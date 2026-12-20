// Capture every overlay against the live 3D scene (real integration).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
const PORT = 10030;
const W = 1440, H = 900;
const page = 'selene-delta.html?test=1';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-ov-'));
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
    `--window-size=${W},${H}`, '--hide-scrollbars', '--force-device-scale-factor=1',
    '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT, 'about:blank'
  ], { stdio: 'ignore' });
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} console.error('TIMEOUT'); process.exit(2); }, 280000);
  proc.on('exit', () => clearTimeout(hardKill));
  let ws, id = 0; const pending = new Map(); const errors = [];
  const send = (m, p = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p })); });
  const ev = async (e) => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) { console.log('EVALERR', r.result.exceptionDetails.text, (r.result.exceptionDetails.exception?.description || '').slice(0, 160)); return null; }
    return r.result?.result?.value;
  };
  const shot = async (n) => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync('shots/final-' + n + '.png', Buffer.from(s.result.data, 'base64')); console.log('shot', n); };
  try {
    let t; for (let i = 0; i < 80; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); t = l.find((x) => x.type === 'page'); if (t) break; } catch (e) {} }
    ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || '').slice(0, 140));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value ?? a.description).join(' ').slice(0, 180));
    });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(13000);
    await shot('intro-title');
    await ev('MG.game.startGame(false)');
    await sleep(6000);
    // simulate some discovery for the archive/map
    await ev('MG.game.scan("hub"); MG.game.scan("hab"); MG.game.scan("dish"); MG.game.scan("landing")');
    await ev('MG.game.collectAllShards && MG.game.collectAllShards()');
    await sleep(5000);
    await shot('hud-live');
    await ev('MG.ctx.overlays.openMap()');
    await sleep(2500);
    await shot('map');
    await ev('MG.ctx.overlays.closeTop()'); await sleep(700);
    await ev('MG.ctx.overlays.openArchive()');
    await sleep(2500);
    await shot('archive');
    await ev('MG.ctx.overlays.closeTop()'); await sleep(700);
    await ev('MG.ctx.overlays.openSettings()');
    await sleep(1500);
    await shot('settings');
    await ev('MG.ctx.overlays.closeTop()'); await sleep(700);
    await ev('MG.game.setPhotoMode(true)');
    await sleep(1200);
    await shot('photo');
    await ev(`MG.events.emit('photo:capture', {filter:'原始', fov:58})`);
    await sleep(1200);
    await ev('MG.game.setPhotoMode(false)'); await sleep(500);
    await ev('MG.ctx.overlays.openGallery()');
    await sleep(1500);
    await shot('gallery');
    await ev('MG.ctx.overlays.closeTop()');
    console.log('GALLERY', await ev(`JSON.stringify({photos: MG.state.photos.length, overlays: Object.keys(MG.ctx.overlays).length})`));
    console.log('ERRORS', errors.length, errors.slice(0, 6).join(' | '));
  } catch (e) { console.error(e); } finally { try { ws?.close(); } catch (e) {} proc.kill(); server.close(); try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
});

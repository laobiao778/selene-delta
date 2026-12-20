// Dev harness: serve the project, open headless Chrome via CDP, capture console +
// runtime state, drive the game briefly, save screenshots.
// Usage: node tools/probe.mjs [--w 1440] [--h 900] [--keys w,d] [--wait 3000] [--shot name]
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > -1 ? process.argv[i + 1] : d;
};
const W = Number(arg('w', 1440)), H = Number(arg('h', 900));
const waitMs = Number(arg('wait', 5000));
const shot = arg('shot', 'shots/probe.png');
const keysArg = arg('keys', '');
const mouseDrag = arg('drag', '');
const evalArg = arg('eval', '');
const page = arg('page', 'index.html');
const PORT = Number(arg('port', 9444));
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-cdp-'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const p = join(root, url === '/' ? page : url);
  if (!existsSync(p)) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'Content-Type': types[extname(p)] || 'application/octet-stream' });
  createReadStream(p).pipe(res);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/${page}`;
  const proc = spawn(CHROME, [
    '--headless=new', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion', '--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--enable-webgl', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--hide-scrollbars',
    '--force-device-scale-factor=1', '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT + '',
    '--autoplay-policy=no-user-gesture-required', 'about:blank'
  ], { stdio: 'ignore' });
  // HARD TIMEOUT: never leave a headless chrome behind
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} console.error('HARD TIMEOUT — killed chrome'); process.exit(2); }, 75000);
  proc.on('exit', () => clearTimeout(hardKill));

  let ws, id = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  try {
    let target;
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      try {
        const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
        target = list.find((t) => t.type === 'page');
        if (target) break;
      } catch (e) {}
    }
    if (!target) throw new Error('no chrome target');
    const WebSocket = (await import('ws')).default;
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && pending.has(m.id)) { pending.get(m.id).res(m.result || {}); pending.delete(m.id); }
      else if (m.method === 'Runtime.consoleAPICalled') {
        const args = (m.params.args || []).map((a) => a.value ?? a.description ?? a.type).join(' ');
        console.log(`[console.${m.params.type}] ${args}`);
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        console.log('[EXCEPTION]', d.text, d.exception?.description || '', d.url || '', d.lineNumber ?? '');
      } else if (m.method === 'Log.entryAdded') {
        const e = m.params.entry;
        if (e.level !== 'verbose') console.log(`[log.${e.level}] ${e.text}`);
      }
    });
    await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
    await send('Page.navigate', { url });
    await sleep(waitMs);
    if (evalArg) {
      const r = await send('Runtime.evaluate', { expression: evalArg, returnByValue: true, awaitPromise: true });
      console.log('[eval]', JSON.stringify(r.result?.value ?? r, null, 2).slice(0, 6000));
    }
    if (mouseDrag) {
      const [x1, y1, x2, y2] = mouseDrag.split(',').map(Number);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 10; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * i / 10, y: y1 + (y2 - y1) * i / 10, button: 'left', buttons: 1 });
        await sleep(16);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
    }
    const keyMap = { w: ['KeyW', 87], a: ['KeyA', 65], s: ['KeyS', 83], d: ['KeyD', 68], e: ['KeyE', 69], p: ['KeyP', 80], m: ['KeyM', 77], q: ['KeyQ', 81], f: ['KeyF', 70], r: ['KeyR', 82] };
    for (const k of keysArg.split(',').filter(Boolean)) {
      const [code, vk] = keyMap[k] || [k, 0];
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k.toUpperCase(), windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
      await sleep(Math.max(1200, waitMs / 3));
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k.toUpperCase(), windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    }
    const snap = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(shot, Buffer.from(snap.data, 'base64'));
    console.log('saved', shot);
    const state = await send('Runtime.evaluate', {
      expression: `(() => { try { return JSON.stringify({ fps: MG.fps, q: MG.state.q, rover: MG.state.roverPos && {x:MG.state.roverPos.x,z:MG.state.roverPos.z}, err: window.__lastError||null }); } catch(e){ return String(e); } })()`,
      returnByValue: true
    });
    console.log('[state]', state.result?.value);
  } catch (e) {
    console.error('PROBE ERROR', e);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    proc.kill();
    server.close();
    try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {}
    process.exit(0);
  }
});

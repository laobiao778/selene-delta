// Scripted visual capture: boot with test mode, then place the camera at named
// viewpoints and screenshot each. Uses CDP + a single Chrome instance.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';

const page = process.argv[2] || 'selene-delta.html?skipintro=1&test=1';
const prefix = process.argv[3] || 'cap';
const PORT = Number(process.argv[4] || 9600);
const W = Number(process.argv[5] || 1280), H = Number(process.argv[6] || 800);
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-sh-'));
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const p = join(root, url === '/' ? 'selene-delta.html' : url);
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': (extname(p) === '.html' ? 'text/html' : 'text/plain') + '; charset=utf-8' });
  createReadStream(p).pipe(res);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const proc = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    `--window-size=${W},${H}`, '--hide-scrollbars', '--force-device-scale-factor=1',
    '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT, 'about:blank'
  ], { stdio: 'ignore' });
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} console.error('HARD TIMEOUT'); process.exit(2); }, 280000);
  proc.on('exit', () => clearTimeout(hardKill));
  let ws, id = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evalJS = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) { console.log('EVAL ERR', r.result.exceptionDetails.text, r.result.exceptionDetails.exception?.description?.slice(0, 200)); return null; }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const pendingShots = [];
  const shot = async (name) => {
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const path = `shots/${name}.png`;
    writeFileSync(path, Buffer.from(s.result.data, 'base64'));
    console.log('shot', name);
  };
  try {
    let target;
    for (let i = 0; i < 80; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); target = l.find((t) => t.type === 'page'); if (target) break; } catch (e) {} }
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        console.log('EXC', d.text, '@', d.lineNumber, (d.exception?.description || '').split('\n').slice(0, 2).join(' | ').slice(0, 240));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        console.log('CONSOLE.ERROR', (m.params.args || []).map((a) => a.value ?? a.description).join(' ').slice(0, 240));
      }
    });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(9000);
    console.log('STATE', await evalJS(`JSON.stringify({started:MG.game.started,frames:MG.clock.frame,err:window.__lastError,q:MG.state.q})`));

    const VIEWS = [
      ['start', `(() => { MG.game.startGame(true); MG.game.systems.rover.teleport(2,35.5,Math.PI); MG.game.cam.dist=MG.game.cam.distTarget; MG.game.snapCamera(); })()`],
      ['pad', `(() => { MG.game.systems.rover.teleport(6,40,Math.PI-0.5); MG.game.cam.yaw=-0.9; MG.game.cam.pitch=0.28; MG.game.cam.distTarget=12; })()`],
      ['station', `(() => { MG.game.systems.rover.teleport(-30,-40,2.4); MG.game.cam.yaw=2.4+Math.PI; MG.game.cam.pitch=0.2; MG.game.cam.distTarget=14; })()`],
      ['obelisk', `(() => { MG.game.systems.rover.teleport(-196,78,2.6); MG.game.systems.rover.locked=true; const ob=MG.game.systems.tech.obeliskPosition; MG.game.cam.yaw=Math.atan2(-(ob.x-MG.game.systems.rover.position.x), -(ob.z-MG.game.systems.rover.position.z)); MG.game.cam.pitch=0.10; MG.game.cam.distTarget=15; })()`],
      ['relay', `(() => { MG.game.systems.rover.teleport(-140,-106,2.9); MG.game.systems.rover.locked=true; MG.game.cam.yaw=Math.atan2(-(-152+140), -(-118+106)); MG.game.cam.pitch=0.12; MG.game.cam.distTarget=13; })()`],
      ['wreck', `(() => { MG.game.systems.rover.teleport(-62,-150,3.9); MG.game.cam.yaw=3.9+Math.PI; MG.game.cam.pitch=0.2; MG.game.cam.distTarget=12; })()`],
      ['lookup', `(() => { MG.game.systems.rover.teleport(2,35.5,Math.PI); MG.game.cam.pitch=0.95; MG.game.cam.distTarget=12; MG.game.cam.yaw=Math.PI; })()`]
    ];
    for (const [name, code] of VIEWS) {
      await evalJS(code);
      await evalJS('MG.game.cam.dist=MG.game.cam.distTarget; MG.game.snapCamera()');
      await sleep(3500);
      await evalJS('MG.game.snapCamera()');
      await sleep(1200);
      await shot(prefix + '-' + name);
    }
    console.log('DONE');
  } catch (e) {
    console.error('SHOTS ERROR', e);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    proc.kill(); server.close();
    try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {}
    process.exit(0);
  }
});

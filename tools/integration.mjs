// End-to-end integration test against the built single file.
// Boots, starts the game, drives, scans, activates relays, triggers the finale.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';

const page = process.argv[2] || 'selene-delta.html';
const PORT = 9561;
const W = 1440, H = 900;
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-int-'));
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
    '--headless=new', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion', '--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    `--window-size=${W},${H}`, '--hide-scrollbars', '--force-device-scale-factor=1',
    '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT, '--autoplay-policy=no-user-gesture-required', 'about:blank'
  ], { stdio: 'ignore' });
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} console.error('HARD TIMEOUT'); process.exit(2); }, 110000);
  proc.on('exit', () => clearTimeout(hardKill));
  let ws, id = 0; const pending = new Map(); const errors = [];
  const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evalJS = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text + ' ' + (r.result.exceptionDetails.exception?.description || '') };
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const shot = async (name) => {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync('shots/' + name + '.png', Buffer.from(s.result.data, 'base64'));
    console.log('shot', name);
  };
  const key = async (code, vk, down = true) => send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: code.replace('Key', ''), windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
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
        const line = (d.exception && d.exception.description || '').split('\n').slice(0, 3).join(' | ');
        errors.push(d.text + ' @' + d.lineNumber + ' ' + line);
        console.log('EXC', d.text, '@', d.lineNumber, line.slice(0, 300));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        console.log('CONSOLE.ERROR', (m.params.args || []).map((a) => a.value ?? a.description).join(' ').slice(0, 300));
      }
    });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(6000);
    console.log('BOOT', JSON.stringify(await evalJS(`(() => { try { return { game: !!window.MG, systems: Object.keys(MG.game.systems), err: window.__lastError, hud: !!MG.ctx.hud, overlays: !!MG.ctx.overlays, scannables: MG.ctx.scannables.length, terminals: MG.ctx.terminals.length }; } catch (e) { return String(e); } })()`)));
    await shot('int-0-intro');
    await evalJS(`MG.game.startGame(false)`);
    await sleep(3500);
    await shot('int-1-start');
    // drive forward + steer
    await key('KeyW', 87, true);
    await sleep(2600);
    await key('KeyD', 68, true);
    await sleep(900);
    await key('KeyD', 68, false);
    await sleep(2200);
    await key('KeyW', 87, false);
    await sleep(800);
    await shot('int-2-driving');
    console.log('DRIVE', JSON.stringify(await evalJS(`(() => { try { const r = MG.game.systems.rover; return { pos: r ? [r.position.x, r.position.y, r.position.z].map(n=>+n.toFixed(1)) : null, speed: r && +r.speed.toFixed(2), fps: MG.fps, odo: MG.state.odometer.toFixed(1) }; } catch(e){ return String(e); } })()`)));
    // scan the archive terminal directly
    await evalJS(`(() => { const a = MG.ctx.scannables.find(s=>s.id==='archive'); if (a) { MG.game.systems.rover.teleport(a.position.x + 3, a.position.z + 3, 2.5); } })()`);
    await sleep(900);
    await shot('int-3-archive-approach');
    await key('KeyE', 69, true); await sleep(2500); await key('KeyE', 69, false);
    await sleep(1500);
    await shot('int-4-archive-open');
    console.log('SCAN', JSON.stringify(await evalJS(`(() => ({ discovered: [...MG.state.discovered], archiveOpen: MG.ctx.overlays.isArchiveOpen() }))()`)));
    await evalJS(`MG.ctx.overlays.closeTop()`);
    await sleep(600);
    // map
    await evalJS(`MG.ctx.overlays.openMap()`);
    await sleep(1200);
    await shot('int-5-map');
    await evalJS(`MG.ctx.overlays.closeTop()`);
    await sleep(500);
    // photo mode
    await evalJS(`MG.game.setPhotoMode(true)`);
    await sleep(800);
    await shot('int-6-photo');
    await evalJS(`MG.game.setPhotoMode(false)`);
    // relays + finale
    await evalJS(`(() => { const t = MG.game.systems.tech; if(!t) return 'no tech'; for (const id of ['relay-a','relay-b','relay-c']) { t.activateRelay(id); MG.state.relays.add(id); } MG.state.flags.allRelays = true; const p = t.obeliskPosition; MG.game.systems.rover.teleport(p.x + 30, p.z + 34, 3.6); MG.game.systems.rover.locked = true; })()`);
    await sleep(2200);
    await shot('int-7-obelisk');
    await evalJS(`MG.game.triggerFinale()`);
    await sleep(3000);
    await shot('int-8-finale-cine');
    await sleep(4500);
    await shot('int-9-finale-card');
    console.log('END', JSON.stringify(await evalJS(`(() => ({ finale: MG.ctx.overlays.isFinaleOpen(), relays: MG.state.relays.size, awake: MG.state.flags.obeliskAwake, fps: MG.fps }))()`)));
    console.log('ERRORS', errors.length, errors.slice(0, 6).join('\n'));
  } catch (e) {
    console.error('INTEGRATION ERROR', e);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    proc.kill(); server.close();
    try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {}
    process.exit(0);
  }
});

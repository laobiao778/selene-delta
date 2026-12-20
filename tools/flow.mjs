// Drive the whole progression via the public API, capturing each beat.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
const PORT = 9910;
const page = 'selene-delta.html?skipintro=1&test=1';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-fl-'));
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
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} console.error('TIMEOUT'); process.exit(2); }, 260000);
  proc.on('exit', () => clearTimeout(hardKill));
  let ws, id = 0; const pending = new Map(); const errors = [];
  const send = (m, p = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p })); });
  const ev = async (e) => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) { console.log('EVALERR', r.result.exceptionDetails.text, (r.result.exceptionDetails.exception?.description || '').slice(0, 200)); return null; }
    return r.result?.result?.value;
  };
  const shot = async (n) => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync('shots/' + n + '.png', Buffer.from(s.result.data, 'base64')); console.log('shot', n); };
  try {
    let t; for (let i = 0; i < 80; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); t = l.find((x) => x.type === 'page'); if (t) break; } catch (e) {} }
    ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || '').slice(0, 140)); }
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') { errors.push((m.params.args || []).map((a) => a.value ?? a.description).join(' ').slice(0, 180)); }
    });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(10000);
    console.log('BOOT', await ev(`JSON.stringify({started:MG.game.started,scannables:MG.ctx.scannables.length,terminals:MG.ctx.terminals.length,systems:Object.keys(MG.game.systems)})`));
    // collect one shard by walking onto it
    const shard = await ev(`(()=>{const t=MG.game.systems.tech;const s=t.shards.find(x=>!x.collected);MG.game.systems.rover.teleport(s.position.x+0.4,s.position.z+0.4,0);return JSON.stringify({id:s.id,x:s.position.x,z:s.position.z});})()`);
    console.log('SHARD', shard);
    await sleep(4500);
    console.log('AFTER_SHARD', await ev(`JSON.stringify({shards:[...MG.state.shards],shardCount:MG.game.systems.tech.shards.filter(s=>s.collected).length})`));
    // scan archive terminal
    await ev(`(()=>{const a=MG.ctx.scannables.find(s=>s.id==='archive');MG.game.systems.rover.teleport(a.position.x+2,a.position.z+3,0);})()`);
    await sleep(2500);
    await ev('MG.game.scan("archive")');
    await sleep(5000);
    console.log('AFTER_SCAN', await ev(`JSON.stringify({disc:[...MG.state.discovered],archiveOpen:MG.ctx.overlays.isArchiveOpen()})`));
    await shot('flow-1-archive');
    await ev(`MG.ctx.overlays.closeTop()`);
    await sleep(800);
    // relays
    for (const id of ['relay-a','relay-b','relay-c']) {
      const r = await ev(`(()=>{const t=MG.game.systems.tech;const p=t.getRelayPosition?t.getRelayPosition('${id}'):null;const e=MG.ctx.scannables.find(s=>s.id==='${id}');const q=p||e.position;MG.game.systems.rover.teleport(q.x+3,q.z+3,0);return JSON.stringify({x:q.x,z:q.z});})()`);
      console.log('RELAY_POS', id, r);
      await sleep(1800);
      await ev(`MG.game.scan('${id}')`);
      await sleep(3000);
      console.log('RELAY_STATE', id, await ev(`JSON.stringify({relays:[...MG.state.relays],all:MG.state.flags.allRelays})`));
    }
    await sleep(1500);
    await shot('flow-2-relays');
    await ev(`MG.ctx.overlays.closeTop()`);
    await sleep(600);
    // go to obelisk and trigger
    await ev(`(()=>{const t=MG.game.systems.tech;const ob=t.obeliskPosition;MG.game.systems.rover.teleport(ob.x+30,ob.z+30,0);MG.game.systems.rover.locked=true;MG.game.cam.yaw=Math.atan2(30,30);MG.game.cam.pitch=0.05;MG.game.cam.distTarget=16;})()`);
    await sleep(2500);
    await shot('flow-3-at-obelisk');
    await ev(`MG.game.triggerFinale()`);
    await sleep(3500);
    await shot('flow-4-awakening');
    await sleep(4500);
    await shot('flow-5-finale');
    console.log('END', await ev(`JSON.stringify({finale:MG.ctx.overlays.isFinaleOpen(),awake:MG.state.flags.obeliskAwake,relays:MG.state.relays.size,shards:MG.state.shards.size,disc:MG.state.discovered.size})`));
    console.log('ERRORS', errors.length, errors.slice(0, 8).join(' | '));
  } catch (e) { console.error('FLOW ERROR', e); }
  finally { try { ws?.close(); } catch (e) {} proc.kill(); server.close(); try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
});

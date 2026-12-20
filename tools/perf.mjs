import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
const PORT = 9780;
const page = process.argv[2] || 'selene-delta.html?skipintro=1&test=1';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-pf-'));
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
  const hardKill = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} process.exit(2); }, 180000);
  proc.on('exit', () => clearTimeout(hardKill));
  let ws, id = 0; const pending = new Map();
  const send = (m, p = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p })); });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) return { err: r.result.exceptionDetails.text };
    return r.result?.result?.value;
  };
  try {
    let target;
    for (let i = 0; i < 80; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); target = l.find((t) => t.type === 'page'); if (target) break; } catch (e) {} }
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.text, m.params.exceptionDetails.lineNumber);
    });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(10000);
    const info = await ev(`JSON.stringify((()=>{
      const r = MG.renderer.info;
      const counts = {};
      MG.scene.traverse(o=>{ if(o.isMesh||o.isPoints||o.isSprite||o.isLine){ counts[o.type]=(counts[o.type]||0)+1; } });
      const sys = MG.game.systems;
      const tri = {}; for (const k in sys) { const s = sys[k]; if (s && s.group) { let t=0; s.group.traverse(o=>{ if(o.geometry && o.geometry.index) t += o.geometry.index.count/3; else if(o.geometry && o.geometry.attributes && o.geometry.attributes.position) t += o.geometry.attributes.position.count/3; }); tri[k]=Math.round(t); } }
      return { render: r.render, memory: r.memory, counts, tri, pixelRatio: MG.renderer.getPixelRatio(), size: MG.renderer.getSize(new THREE.Vector2()).toArray(), q: MG.state.q, post: Object.keys(MG.post) };
    })())`);
    console.log('PERF', info);
    // profile system update cost
    const timing = await ev(`JSON.stringify((()=>{
      const sys = MG.game.systems; const out={};
      for (const k in sys) { const s=sys[k]; if(!s||!s.update) continue; const t0=performance.now(); for(let i=0;i<30;i++) s.update(0.016, i*0.016); out[k]=+((performance.now()-t0)/30).toFixed(2); }
      return out;
    })())`);
    console.log('UPDATE_MS', timing);
    // full render cost (CPU submission) at test res
    const rtime = await ev(`JSON.stringify((()=>{ const t0=performance.now(); for(let i=0;i<10;i++) MG.post.render(0.016, i*0.016); return { perFrameMs:+((performance.now()-t0)/10).toFixed(1) }; })())`);
    console.log('RENDER_CPU_MS', rtime);
    await sleep(500);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync('shots/perf.png', Buffer.from(shot.result.data, 'base64'));
  } catch (e) { console.error(e); }
  finally { try { ws?.close(); } catch (e) {} proc.kill(); server.close(); try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
});

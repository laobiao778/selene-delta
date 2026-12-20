import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
const PORT = 9985;
const page = 'selene-delta.html?skipintro=1&test=1';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-lb-'));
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
    '--window-size=900,600', '--user-data-dir=' + userDir, '--remote-debugging-port=' + PORT, 'about:blank'
  ], { stdio: 'ignore' });
  setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} process.exit(2); }, 120000);
  let ws, id = 0; const pending = new Map();
  const send = (m, p = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p })); });
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
  try {
    let t; for (let i = 0; i < 80; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); t = l.find((x) => x.type === 'page'); if (t) break; } catch (e) {} }
    ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
    ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${page}` });
    await sleep(9000);
    const out = await ev(`JSON.stringify((()=>{
      const res=[];
      MG.scene.traverse(o=>{
        if(!o.geometry) return;
        if(!o.geometry.boundingSphere) { try { o.geometry.computeBoundingSphere(); } catch(e){ return; } }
        const bs=o.geometry.boundingSphere;
        if(!bs) return;
        const s=o.getWorldScale(new THREE.Vector3());
        const r=bs.radius*Math.max(s.x,s.y,s.z);
        if(r>9) {
          const p=o.getWorldPosition(new THREE.Vector3());
          res.push({t:o.type,name:o.name||'',r:+r.toFixed(1),pos:[+p.x.toFixed(0),+p.y.toFixed(0),+p.z.toFixed(0)],mat:o.material&&o.material.type});
        }
      });
      return res.slice(0,60);
    })())`);
    console.log('LONG', out);
  } catch (e) { console.error(e); } finally { try { ws?.close(); } catch (e) {} proc.kill(); server.close(); try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
});

// Temporary local screenshot harness (dev only; not shipped in the artifact).
// Usage: node screenshot.mjs [file] [out] [waitMs] [w] [h]
import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import http from 'node:http';

const file = process.argv[2] || 'index.html';
const out = process.argv[3] || 'shots/shot.png';
const waitMs = Number(process.argv[4] || 9000);
const W = Number(process.argv[5] || 1440);
const H = Number(process.argv[6] || 900);

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = resolve('.');
const userDir = mkdtempSync(join(tmpdir(), 'selene-chrome-'));

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const p = join(root, url === '/' ? file : url);
  if (!existsSync(p)) { res.writeHead(404); res.end('nope'); return; }
  const ext = p.slice(p.lastIndexOf('.'));
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
  import('node:fs').then(({ createReadStream }) => createReadStream(p).pipe(res));
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/${file}`;
  const args = [
    '--headless=new', '--disable-gpu-sandbox', '--no-sandbox', '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
    '--window-size=' + W + ',' + H, '--hide-scrollbars', '--force-device-scale-factor=1',
    '--user-data-dir=' + userDir, '--remote-debugging-port=9333',
    `--screenshot=${resolve(out)}`, `--virtual-time-budget=${waitMs}`,
    url
  ];
  const proc = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stderr.on('data', (d) => { log += d.toString(); });
  proc.on('exit', (code) => {
    console.log('chrome exit', code);
    const low = log.toLowerCase();
    ['error', 'warn', 'webgl', 'shader'].forEach((k) => {
      const lines = log.split('\n').filter((l) => l.toLowerCase().includes(k)).slice(0, 12);
      if (lines.length) console.log(`--- ${k} ---\n` + lines.join('\n'));
    });
    server.close();
    try { rmSync(userDir, { recursive: true, force: true }); } catch (e) {}
  });
});

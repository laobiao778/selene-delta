// Concatenate the dev modules into ONE self-contained artifact html.
// - three.js r160 UMD stays an external CDN <script> (exact version, jsDelivr).
// - all game CSS + JS inlined, in load order.
// - artifact page contract: no doctype/html/head/body; skeleton supplies them.
import { readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const JS_ORDER = [
  'core.js', 'kit.js', 'world.js', 'data.js', 'post.js',
  'terrain.js', 'sky.js', 'station.js', 'landmarks.js', 'tech.js',
  'rover.js', 'drone.js', 'audio.js', 'hud.js', 'overlays.js', 'main.js'
];
const CSS_ORDER = ['base.css', 'hud.css', 'overlays.css'];

const read = (p) => readFileSync(p, 'utf8');
let css = '';
for (const f of CSS_ORDER) {
  if (!existsSync('src/' + f)) { console.warn('WARNING missing css:', f); continue; }
  css += `/* ==== ${f} ==== */\n` + read('src/' + f) + '\n';
}
let js = '';
const missing = [];
for (const f of JS_ORDER) {
  const path = 'src/' + f;
  if (!existsSync(path)) { missing.push(f); continue; }
  try { execFileSync(process.execPath, ['--check', path], { stdio: 'pipe' }); }
  catch (e) { missing.push(f + ' (syntax)'); continue; }
  js += `\n/* ================= ${f} ================= */\n` + read(path) + '\n';
}
if (missing.length) console.warn('WARNING missing modules:', missing.join(', '));

const TITLE = 'SELENE-Δ 月面前哨';
const SEARCH = 'SELENE-Δ 月面前哨是一款可自由漫游的月球表面探险游戏。驾驶六轮月球探测车月兔七号，在2087年的静海前哨周围探索基地，扫描九个站点，采集十二枚数据棱镜，点亮三座中继信标，最后唤醒环形山深处的无名方碑。含雷达地图、全息档案、摄影模式与科幻月球场景。也被称为月球探索游戏、月面驾驶、科幻漫游。';

const html = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${TITLE}</title>
<meta name="claude:search" content="${SEARCH}">
<meta name="description" content="驾驶月球探测车，在静海前哨自由探索、扫描与唤醒方碑。">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Noto+Sans+SC:wght@300;400;500;700&display=swap">
<style>
${css}
</style>
<div id="app">
  <canvas id="gl"></canvas>
  <div id="hud"></div>
  <div id="overlays"></div>
</div>
<div id="fatal"><div class="box"><strong>SIGNAL LOST</strong><p>游戏渲染器无法初始化。请使用支持 WebGL2 的现代浏览器，并确认网络可以加载 CDN 资源。</p></div></div>
<script src="https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.min.js"></script>
<script>
${js}
</script>
`;

writeFileSync('selene-delta.html', html);
const kb = (statSync('selene-delta.html').size / 1024).toFixed(0);
console.log(`built selene-delta.html (${kb} KB)${missing.length ? ' — MISSING: ' + missing.join(',') : ''}`);
if (process.argv.includes('--strict') && missing.length) {
  console.error('STRICT BUILD FAILED — modules missing or syntactically invalid.');
  process.exit(1);
}
if (process.argv.includes('--strict')) {
  // guard the artifact contract: three pinned, no bare import/export, all ids present
  const bad = [];
  if (!/three@0\.160\.1/.test(html)) bad.push('three version not pinned');
  if (/^\s*(import|export)\s/m.test(js)) bad.push('import/export in concatenated JS');
  for (const id of ['<title>', 'claude:search', 'id="app"', 'id="gl"', 'id="hud"', 'id="overlays"']) {
    if (!html.includes(id)) bad.push('missing ' + id);
  }
  if (bad.length) { console.error('CONTRACT CHECK FAILED:', bad.join('; ')); process.exit(1); }
  console.log('strict checks passed.');
}

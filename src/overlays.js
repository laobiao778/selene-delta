/*
 * SELENE-Δ — full-screen overlays
 * Boot sequence, title/intro, holo map, archive, settings, gallery, photo chrome, finale.
 * One primary overlay at a time (photo chrome may coexist only with itself). Classic script.
 * Registers MG.systems.overlays.create(ctx).
 */
(function () {
  'use strict';
  const MG = window.MG;
  if (!MG) return;
  const U = MG.U;
  const systems = (MG.systems = MG.systems || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const CATS = {
    station: { label: '前哨站', color: '#7cf7e6', glyph: '◈' },
    landmark: { label: '遗迹与残骸', color: '#ffb26b', glyph: '△' },
    relay: { label: '中继信标', color: '#ff6a2b', glyph: '⌁' },
    obelisk: { label: '无名方碑', color: '#b79bff', glyph: '◇' },
    shard: { label: '数据棱镜', color: '#ccfff8', glyph: '▣' }
  };
  const CAT_ORDER = ['station', 'landmark', 'relay', 'obelisk', 'shard'];

  systems.overlays = {
    create(ctx) {
      ctx = ctx || {};
      const root = (function ensureRoot() {
        let r = document.getElementById('overlays');
        if (!r) {
          r = document.createElement('div');
          r.id = 'overlays';
          (document.getElementById('app') || document.body).appendChild(r);
        }
        return r;
      })();

      /* ---------------------------------------------------------------- */
      /* DOM helpers                                                      */
      /* ---------------------------------------------------------------- */
      const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
      };
      const btn = (cls, text, aria) => {
        const b = el('button', cls, text);
        b.type = 'button';
        if (aria) b.setAttribute('aria-label', aria);
        return b;
      };
      const corners = () => {
        const c = el('div', 'ov-corners');
        ['tl', 'tr', 'bl', 'br'].forEach((k) => c.appendChild(el('span', 'brk ' + k)));
        return c;
      };
      const eyebrow = (text) => {
        const p = el('p', 'ov-eyebrow', text);
        return p;
      };
      const lockSvg = () => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 12 14');
        svg.setAttribute('aria-hidden', 'true');
        svg.classList.add('lock-ic');
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M3.2 6.2V4.6A2.8 2.8 0 0 1 8.8 4.6v1.6M2 6.2h8v6H2z');
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke', 'currentColor');
        p.setAttribute('stroke-width', '1.1');
        svg.appendChild(p);
        return svg;
      };

      const closeTimers = new Map();
      const shown = {
        boot: false, intro: false, map: false, archive: false, settings: false,
        gallery: false, photo: false, finale: false
      };
      // Every panel starts hidden so it holds no hit area until opened.
      let cinematic = false;
      let letterbox = 0;
      let hints = MG.state.settings.showHints !== false;

      function syncLive() {
        const live = anyOpen();
        root.classList.toggle('is-live', live);
        document.body.classList.toggle('is-overlay', live);
      }
      function openEl(node, delayFocus) {
        const t = closeTimers.get(node);
        if (t) { clearTimeout(t); closeTimers.delete(node); }
        node.hidden = false;
        node.classList.remove('is-closing');
        node.classList.add('is-open');
        syncLive();
        if (delayFocus != null) {
          setTimeout(() => {
            if (node.hidden) return;
            try { node.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
          }, delayFocus);
        }
      }
      function closeEl(node, instant) {
        if (!node || node.hidden) return;
        node.classList.remove('is-open');
        node.classList.add('is-closing');
        const prev = closeTimers.get(node);
        if (prev) clearTimeout(prev);
        const tt = setTimeout(() => {
          node.hidden = true;
          node.classList.remove('is-closing');
          closeTimers.delete(node);
        }, instant ? 0 : 280);
        closeTimers.set(node, tt);
        syncLive();
      }
      function closeAllExcept(keep) {
        const map = { intro: shown.intro, map: shown.map, archive: shown.archive, settings: shown.settings, gallery: shown.gallery, photo: shown.photo, finale: shown.finale };
        Object.keys(map).forEach((k) => {
          if (k !== keep && map[k]) {
            if (k === 'intro') closeIntro();
            else if (k === 'map') closeMap();
            else if (k === 'archive') closeArchive();
            else if (k === 'settings') closeSettings();
            else if (k === 'gallery') closeGallery();
            else if (k === 'photo') setPhotoMode(false);
            else if (k === 'finale') finishFinale();
          }
        });
      }

      /* ---------------------------------------------------------------- */
      /* Shared chrome: film grain + cinematic bars                        */
      /* ---------------------------------------------------------------- */
      const grainUrl = (function grain() {
        try {
          const size = 128;
          const c = U.makeCanvas(size);
          const g = U.ctx2d(c);
          const img = g.createImageData(size, size);
          const rnd = U.rng(2087);
          for (let i = 0; i < img.data.length; i += 4) {
            const v = 40 + rnd() * 215;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
            img.data[i + 3] = 255;
          }
          g.putImageData(img, 0, 0);
          return c.toDataURL('image/png');
        } catch (e) { return ''; }
      })();
      const grain = el('div', 'ov-grain');
      if (grainUrl) grain.style.backgroundImage = 'url(' + grainUrl + ')';
      root.appendChild(grain);
      const scan = el('div', 'ov-scan');
      root.appendChild(scan);

      const cine = el('div', 'ov-cine');
      cine.setAttribute('aria-hidden', 'true');
      const cineTop = el('div', 'ov-cine-bar top');
      const cineBot = el('div', 'ov-cine-bar bottom');
      cine.appendChild(cineTop); cine.appendChild(cineBot);
      root.appendChild(cine);

      /* ---------------------------------------------------------------- */
      /* BOOT                                                              */
      /* ---------------------------------------------------------------- */
      const BOOT_LINES = [
        { i: '00', label: 'SELENE-Δ // 静海前哨', status: '唤醒', cls: 'live', at: 0.04 },
        { i: '01', label: '生命维持', status: '正常', cls: 'ok', at: 0.24 },
        { i: '02', label: '深空链路', status: '离线', cls: 'warn', at: 0.5 },
        { i: '03', label: '月兔七号', status: '就绪', cls: 'ok', at: 0.72 }
      ];
      const bootEl = el('section', 'ov ov-boot');
      bootEl.setAttribute('aria-label', '系统启动序列');
      const bootInner = el('div', 'boot-inner');
      const bootTop = el('div', 'boot-top');
      bootTop.appendChild(el('span', 'boot-mono', 'BOOT SEQUENCE · 2087.061'));
      bootTop.appendChild(el('span', 'boot-mono dim', 'SELENE-Δ / MARE TRANQUILLITATIS'));
      bootInner.appendChild(bootTop);
      const bootWord = el('div', 'boot-word');
      bootWord.innerHTML = 'SELENE-<i>Δ</i>';
      const bootSub = el('p', 'boot-sub', '月面前哨 · 深空拓殖署');
      bootWord.appendChild(bootSub);
      bootInner.appendChild(bootWord);
      const bootLog = el('div', 'boot-log');
      const bootLineEls = BOOT_LINES.map((b) => {
        const row = el('div', 'boot-line');
        row.appendChild(el('span', 'boot-idx', b.i));
        const label = el('span', 'boot-label');
        label.innerHTML = b.label + (b.i === '00' ? '' : ' <em>...</em>');
        row.appendChild(label);
        row.appendChild(el('span', 'boot-status ' + b.cls, b.status));
        row.dataset.at = String(b.at);
        bootLog.appendChild(row);
        return row;
      });
      bootInner.appendChild(bootLog);
      const bootBottom = el('div', 'boot-bottom');
      const bootBar = el('div', 'boot-bar');
      bootBar.appendChild(el('i', 'boot-fill'));
      const bootStatus = el('div', 'boot-statusline');
      bootStatus.appendChild(el('span', 'boot-phase', '初始化'));
      bootStatus.appendChild(el('b', 'boot-pct', '00%'));
      bootBottom.appendChild(bootBar);
      bootBottom.appendChild(bootStatus);
      bootInner.appendChild(bootBottom);
      bootEl.appendChild(bootInner);
      root.appendChild(bootEl);

      let bootProgress = 0;
      let bootDriven = false;
      let bootTimer = null;
      let bootDone = false;

      function applyBootProgress(p) {
        bootProgress = clamp(p, 0, 1);
        const fill = bootBar.firstChild;
        if (fill) fill.style.width = (bootProgress * 100).toFixed(1) + '%';
        const pct = bootStatus.querySelector('.boot-pct');
        if (pct) pct.textContent = String(Math.round(bootProgress * 100)).padStart(2, '0') + '%';
        const phase = bootStatus.querySelector('.boot-phase');
        if (phase) {
          phase.textContent = bootProgress >= 0.98 ? '就绪' : bootProgress > 0.5 ? '同步链路' : '初始化';
        }
        bootLineEls.forEach((row) => {
          row.classList.toggle('is-on', bootProgress >= Number(row.dataset.at));
        });
      }
      function showBoot(progress, label) {
        shown.boot = true;
        bootDone = false;
        bootDriven = false;
        bootEl.hidden = false;
        bootEl.classList.remove('is-done', 'is-closing');
        bootEl.classList.add('is-open');
        syncLive();
        applyBootProgress(typeof progress === 'number' ? progress : 0);
        if (label && bootStatus) {
          const ph = bootStatus.querySelector('.boot-phase');
          if (ph) ph.textContent = label;
        }
        if (bootTimer) clearInterval(bootTimer);
        bootTimer = setInterval(() => {
          if (!bootDriven && bootProgress < 1) {
            applyBootProgress(bootProgress + 0.028);
          }
        }, 40);
      }
      function setBootProgress(p, label) {
        if (!shown.boot) showBoot(typeof p === 'number' ? p : 0, label);
        bootDriven = true;
        applyBootProgress(p);
        if (label) {
          const ph = bootStatus.querySelector('.boot-phase');
          if (ph) ph.textContent = label;
        }
      }
      function finishBoot() {
        if (!shown.boot) return;
        bootDriven = true;
        bootDone = true;
        if (bootTimer) { clearInterval(bootTimer); bootTimer = null; }
        bootEl.classList.add('is-done');
        bootEl.classList.remove('is-open');
        setTimeout(() => {
          if (bootDone) {
            bootEl.hidden = true;
            shown.boot = false;
            bootEl.classList.remove('is-done');
            syncLive();
          }
        }, 760);
      }
      applyBootProgress(0);

      /* ---------------------------------------------------------------- */
      /* INTRO                                                             */
      /* ---------------------------------------------------------------- */
      const introEl = el('section', 'ov ov-intro');
      introEl.setAttribute('aria-label', '任务标题');
      introEl.setAttribute('tabindex', '-1');
      const introBackdrop = el('div', 'ov-backdrop');
      introEl.appendChild(introBackdrop);
      const introBarsTop = el('div', 'intro-bar top');
      const introBarsBot = el('div', 'intro-bar bottom');
      introEl.appendChild(introBarsTop);
      introEl.appendChild(introBarsBot);
      const introFrame = el('div', 'intro-frame');
      const introTop = el('div', 'intro-top');
      introTop.appendChild(eyebrow('SELENE-Δ · MARE TRANQUILLITATIS · 2087'));
      const introTopStatus = el('div', 'intro-status');
      introTopStatus.appendChild(el('i', 'pulse-dot'));
      introTopStatus.appendChild(el('span', 'mono', 'OUTPOST LINK'));
      introTopStatus.appendChild(el('b', 'mono ok', 'STANDBY'));
      introTop.appendChild(introTopStatus);
      introFrame.appendChild(introTop);

      const introMain = el('div', 'intro-main');
      const introCopy = el('div', 'intro-copy');
      const introTitleRow = el('div', 'intro-title-row');
      const introTitle = el('h1', 'intro-title', '月面前哨');
      introTitleRow.appendChild(introTitle);
      introTitleRow.appendChild(el('span', 'intro-delta', 'Δ'));
      introCopy.appendChild(introTitleRow);
      const introLatin = el('p', 'intro-latin', 'MARE OUTPOST · LUNAR FAR SIDE · 2087');
      introCopy.appendChild(introLatin);

      const introStoryWrap = el('div', 'intro-story-wrap');
      introStoryWrap.appendChild(el('p', 'intro-kicker', 'MISSION BRIEF · 任务简报'));
      const introStory = el('div', 'intro-story');
      const intro = (MG.data && MG.data.intro) || {};
      const paragraphs = Array.isArray(intro.paragraphs) ? intro.paragraphs : [];
      paragraphs.forEach((p, i) => {
        const para = el('p', i === 0 ? 'lead' : '', p);
        introStory.appendChild(para);
      });
      introStoryWrap.appendChild(introStory);
      introCopy.appendChild(introStoryWrap);

      const introActions = el('div', 'intro-actions');
      const startBtn = btn('ov-btn primary', '', '开始任务');
      startBtn.innerHTML = '<span>开始任务</span><i class="arr">→</i>';
      startBtn.setAttribute('data-act', 'start');
      const skipBtn = btn('ov-btn ghost', '直接出发', '直接出发');
      introActions.appendChild(startBtn);
      introActions.appendChild(skipBtn);
      const keyHint = el('div', 'intro-keyhint');
      keyHint.innerHTML = '<span class="keycap">ENTER</span><span>按回车开始任务</span>';
      introActions.appendChild(keyHint);
      introCopy.appendChild(introActions);
      introMain.appendChild(introCopy);

      const introSide = el('aside', 'intro-side');
      const sideRows = [
        ['站点 / STATION', '静海前哨'],
        ['坐标 / COORD', '0.7°N 31.4°E'],
        ['月昼 / SOL', '114'],
        ['地表温度 / SURFACE', '+121°C / −173°C'],
        ['链路 / LINK', '0.82']
      ];
      sideRows.forEach(([k, v], i) => {
        const row = el('div', 'side-row' + (i === 0 ? ' first' : ''));
        row.appendChild(el('span', 'side-k', k));
        const val = el('span', 'side-v', v);
        if (i === 4) {
          const bar = el('span', 'side-bar');
          bar.appendChild(el('i'));
          val.appendChild(bar);
        }
        row.appendChild(val);
        introSide.appendChild(row);
      });
      introSide.appendChild(el('p', 'side-note', 'CREW 07 · 仅存一名乘员 · 无人值守'));
      introMain.appendChild(introSide);
      introFrame.appendChild(introMain);

      const introBottom = el('div', 'intro-bottom');
      const introControls = el('div', 'intro-controls');
      const controlLines = (intro.controlLines || []);
      controlLines.forEach(([k, label]) => {
        const ctl = el('div', 'ctl');
        const kbd = el('kbd', 'keycap', k);
        ctl.appendChild(kbd);
        ctl.appendChild(el('span', '', label));
        introControls.appendChild(ctl);
      });
      introBottom.appendChild(introControls);
      const introCredits = el('div', 'intro-credits');
      introCredits.appendChild(el('p', 'credits-main', '2087 · 月昼 114 · 静海前哨 · 北纬 0.7°'));
      introCredits.appendChild(el('p', 'credits-sub', 'SELENE-Δ OUTPOST COMMAND · 深空拓殖署'));
      introBottom.appendChild(introCredits);
      introFrame.appendChild(introBottom);
      introEl.appendChild(introFrame);
      root.appendChild(introEl);

      const startCallbacks = new Set();
      let introStarting = false;
      function showIntro() {
        closeAllExcept('intro');
        shown.intro = true;
        introStarting = false;
        openEl(introEl, 80);
      }
      function closeIntro() {
        if (!shown.intro) return;
        shown.intro = false;
        closeEl(introEl);
      }
      function requestStart() {
        if (!shown.intro || introStarting) return;
        introStarting = true;
        closeIntro();
        startCallbacks.forEach((fn) => {
          try { fn(); } catch (e) { console.warn('[selene] start callback failed', e); }
        });
      }
      function onStartRequested(fn) {
        if (typeof fn !== 'function') return () => {};
        startCallbacks.add(fn);
        return () => startCallbacks.delete(fn);
      }
      introEl.addEventListener('click', (e) => {
        if (!shown.intro) return;
        if (e.target && e.target.closest('button')) return;
        requestStart();
      });
      startBtn.addEventListener('click', requestStart);
      skipBtn.addEventListener('click', requestStart);

      /* ---------------------------------------------------------------- */
      /* MAP                                                               */
      /* ---------------------------------------------------------------- */
      const mapEl = el('section', 'ov ov-map');
      mapEl.setAttribute('aria-label', '全息地图');
      mapEl.setAttribute('tabindex', '-1');
      mapEl.appendChild(el('div', 'ov-backdrop'));
      const mapStage = el('div', 'map-stage');
      const mapFrame = el('div', 'map-frame');
      mapFrame.setAttribute('tabindex', '0');
      mapFrame.setAttribute('role', 'application');
      mapFrame.setAttribute('aria-label', '月面全息地图，方向键平移，加减号缩放，回车设置航点');
      const mapCanvas = el('canvas', 'map-canvas');
      mapCanvas.setAttribute('aria-hidden', 'true');
      mapFrame.appendChild(mapCanvas);
      const mapTopLabel = el('div', 'map-toplabels');
      mapTopLabel.appendChild(el('span', 'map-tag', 'MARE TRANQUILLITATIS'));
      mapTopLabel.appendChild(el('span', 'map-tag dim', '600 × 600 M'));
      mapFrame.appendChild(mapTopLabel);
      const mapCursor = el('div', 'map-cursor ui-mono', '—');
      mapFrame.appendChild(mapCursor);
      const mapNorth = el('div', 'map-north');
      mapNorth.innerHTML = '<i></i><span>N</span>';
      mapFrame.appendChild(mapNorth);
      const mapZoom = el('div', 'map-zoom');
      const zoomOutBtn = btn('zoom-btn', '−', '缩小地图');
      const zoomLabel = el('span', 'zoom-label ui-mono', '×1.5');
      const zoomInBtn = btn('zoom-btn', '+', '放大地图');
      mapZoom.appendChild(zoomOutBtn);
      mapZoom.appendChild(zoomLabel);
      mapZoom.appendChild(zoomInBtn);
      mapFrame.appendChild(mapZoom);
      const mapNote = el('div', 'map-note');
      mapFrame.appendChild(mapNote);
      const mapHint = el('div', 'map-hint');
      mapHint.innerHTML = '<span class="keycap">CLICK</span><span>设置航点</span><span class="sep"></span><span class="keycap">DRAG</span><span>平移</span><span class="sep"></span><span class="keycap">WHEEL</span><span>缩放</span>';
      mapFrame.appendChild(mapHint);
      mapFrame.appendChild(corners());
      mapStage.appendChild(mapFrame);
      mapEl.appendChild(mapStage);

      const mapSide = el('aside', 'map-side');
      const mapSideHead = el('header', 'map-side-head');
      const mapSideTitle = el('div');
      mapSideTitle.appendChild(eyebrow('HOLOGRAPHIC MAP · SELENE-Δ'));
      const mapTitle = el('h2', 'map-title', '全息地形图');
      mapSideTitle.appendChild(mapTitle);
      mapSideHead.appendChild(mapSideTitle);
      const mapCloseBtn = btn('ov-close inline', '×', '关闭地图');
      mapSideHead.appendChild(mapCloseBtn);
      mapSide.appendChild(mapSideHead);

      const mapStats = el('div', 'map-stats');
      const exploreStat = el('div', 'map-stat');
      exploreStat.appendChild(el('span', 'ms-k', '已探索 / EXPLORED'));
      const explorePct = el('b', 'ms-v ui-mono', '0%');
      exploreStat.appendChild(explorePct);
      const barWrap = el('span', 'ms-bar');
      const exploreBar = el('i');
      barWrap.appendChild(exploreBar);
      exploreStat.appendChild(barWrap);
      mapStats.appendChild(exploreStat);
      const coordStat = el('div', 'map-stat');
      coordStat.appendChild(el('span', 'ms-k', '站区坐标 / GRID ORIGIN'));
      coordStat.appendChild(el('b', 'ms-v ui-mono', '0.0 / 0.0'));
      mapStats.appendChild(coordStat);
      mapSide.appendChild(mapStats);

      const relayBlock = el('div', 'map-relays');
      relayBlock.appendChild(el('p', 'map-block-cap', '中继信标 / RELAYS'));
      const relayRows = el('div', 'map-relay-rows');
      relayBlock.appendChild(relayRows);
      mapSide.appendChild(relayBlock);

      const poiBlock = el('div', 'map-pois');
      poiBlock.appendChild(el('p', 'map-block-cap', '可标记目标 / TARGETS'));
      const poiList = el('div', 'map-poi-list');
      poiBlock.appendChild(poiList);
      mapSide.appendChild(poiBlock);

      const mapLegend = el('div', 'map-legend');
      mapLegend.innerHTML =
        '<span><i class="lg station">◈</i>前哨站</span>' +
        '<span><i class="lg landmark">△</i>遗迹</span>' +
        '<span><i class="lg relay">⌁</i>中继</span>' +
        '<span><i class="lg obelisk">◇</i>方碑</span>' +
        '<span><i class="lg shard">▣</i>棱镜</span>' +
        '<span><i class="lg waypoint">⊕</i>航点</span>';
      mapSide.appendChild(mapLegend);
      const mapFoot = el('footer', 'map-foot');
      const clearWpBtn = btn('map-clear', '清除航点', '清除当前航点');
      mapFoot.appendChild(clearWpBtn);
      const poiToggle = btn('map-clear map-poi-toggle', '目标列表', '展开目标列表');
      poiToggle.setAttribute('aria-expanded', 'false');
      mapFoot.appendChild(poiToggle);
      mapFoot.appendChild(el('span', 'mono dim', 'ESC / M 关闭'));
      mapSide.appendChild(mapFoot);
      mapEl.appendChild(mapSide);
      root.appendChild(mapEl);

      const mapView = { zoom: 1.5, panX: 0, panY: 0 };
      let mapSize = 0;
      let mapDpr = 1;
      let mapPois = [];
      let mapRover = null;
      let mapDrag = null;
      let mapNoteTimer = null;

      function layoutMap() {
        const w = mapFrame.clientWidth || mapStage.clientWidth || 0;
        if (!w) return false;
        mapSize = Math.round(w);
        mapDpr = Math.min(window.devicePixelRatio || 1, 2);
        mapCanvas.width = Math.round(mapSize * mapDpr);
        mapCanvas.height = Math.round(mapSize * mapDpr);
        mapCanvas.style.width = mapSize + 'px';
        mapCanvas.style.height = mapSize + 'px';
        return true;
      }

      function roverNow() {
        const rp = MG.state.roverPos;
        if (rp && isFinite(rp.x) && isFinite(rp.z)) return { x: rp.x, z: rp.z, heading: rp.heading || 0 };
        if (ctx.rover && ctx.rover.position) {
          const p = ctx.rover.position;
          return { x: p.x, z: p.z, heading: ctx.rover.heading || 0 };
        }
        return null;
      }

      function loreOf(id) { return (MG.lore && MG.lore[id]) || null; }
      function catOf(id, fallback) {
        const lo = loreOf(id);
        return (lo && lo.category) || fallback || 'station';
      }

      function buildMapPois() {
        const list = [];
        const seen = new Set();
        const scand = Array.isArray(ctx.scannables) ? ctx.scannables : [];
        scand.forEach((s) => {
          if (!s || !s.id || seen.has(s.id)) return;
          const lo = loreOf(s.id);
          const pos = s.position;
          if (!pos) return;
          seen.add(s.id);
          list.push({
            id: s.id,
            label: (lo && lo.title) || s.label || s.id,
            en: (lo && lo.en) || '',
            cat: (lo && lo.category) || s.category || 'station',
            x: pos.x, z: pos.z
          });
        });
        if (!list.length) {
          const L = MG.CONFIG.layout;
          const stationIds = ['hub', 'hab', 'lab', 'greenhouse', 'airlock', 'solar', 'dish', 'landing', 'cargo', 'archive'];
          stationIds.forEach((id) => {
            const p = L[id];
            if (!p) return;
            list.push({ id, label: (loreOf(id) || {}).title || id, cat: 'station', x: p.x, z: p.z });
          });
          Object.keys(L.landmarks).forEach((id) => {
            const p = L.landmarks[id];
            list.push({ id, label: (loreOf(id) || {}).title || id, cat: 'landmark', x: p.x, z: p.z });
          });
          L.relays.forEach((r) => list.push({ id: r.id, label: (loreOf(r.id) || {}).title || r.id, cat: 'relay', x: r.x, z: r.z }));
          list.push({ id: 'obelisk', label: (loreOf('obelisk') || {}).title || '无名方碑', cat: 'obelisk', x: L.obelisk.x, z: L.obelisk.z });
        }
        // Guarantee relays + obelisk exist for state display.
        const L = MG.CONFIG.layout;
        L.relays.forEach((r) => {
          if (!list.some((p) => p.id === r.id)) list.push({ id: r.id, label: (loreOf(r.id) || {}).title || r.id, cat: 'relay', x: r.x, z: r.z });
        });
        if (!list.some((p) => p.id === 'obelisk')) {
          list.push({ id: 'obelisk', label: (loreOf('obelisk') || {}).title || '无名方碑', cat: 'obelisk', x: L.obelisk.x, z: L.obelisk.z });
        }
        return list;
      }

      function mapMetrics() {
        const S = mapSize || 1;
        const visHalf = 450 / mapView.zoom; // world units visible from centre to edge
        const scale = (S / 2) / visHalf;
        const maxPan = Math.max(0, (300 - visHalf) * scale);
        mapView.panX = clamp(mapView.panX, -maxPan, maxPan);
        mapView.panY = clamp(mapView.panY, -maxPan, maxPan);
        return { S, visHalf, scale, maxPan, cx: S / 2 + mapView.panX, cy: S / 2 + mapView.panY };
      }
      function worldToScreen(m, x, z) { return [m.cx + x * m.scale, m.cy + z * m.scale]; }

      function makeHatch() {
        const c = U.makeCanvas(10);
        const g = U.ctx2d(c);
        g.fillStyle = 'rgba(3,8,11,0.86)';
        g.fillRect(0, 0, 10, 10);
        g.strokeStyle = 'rgba(124,247,230,0.075)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(-2, 10); g.lineTo(10, -2);
        g.stroke();
        return c;
      }
      const hatchCanvas = makeHatch();

      function drawIcon(g, poi, x, y, dim) {
        const color = (CATS[poi.cat] || CATS.station).color;
        g.save();
        g.translate(x, y);
        g.lineWidth = 1.25;
        g.strokeStyle = color;
        g.fillStyle = color;
        if (poi.cat === 'relay') {
          const active = MG.state.relays && MG.state.relays.has(poi.id);
          g.globalAlpha = active ? 1 : dim ? 0.35 : 0.55;
          g.beginPath();
          g.moveTo(0, 6); g.lineTo(0, -3);
          g.stroke();
          g.beginPath();
          g.arc(0, -5.2, 3.4, 0, Math.PI * 2);
          if (active) {
            g.fillStyle = color;
            g.fill();
            g.globalAlpha = 0.25;
            g.beginPath(); g.arc(0, -5.2, 8, 0, Math.PI * 2); g.stroke();
          } else {
            g.stroke();
            g.beginPath(); g.moveTo(-2.4, -7.6); g.lineTo(2.4, -2.8); g.stroke();
          }
        } else if (poi.cat === 'obelisk') {
          g.globalAlpha = dim ? 0.5 : 0.95;
          g.beginPath();
          g.moveTo(0, -6.5); g.lineTo(4.4, 0); g.lineTo(0, 6.5); g.lineTo(-4.4, 0);
          g.closePath();
          g.stroke();
          g.globalAlpha = 0.22;
          g.beginPath(); g.arc(0, 0, 10.5, 0, Math.PI * 2); g.stroke();
        } else if (poi.cat === 'landmark') {
          g.globalAlpha = dim ? 0.4 : 0.9;
          g.beginPath();
          g.moveTo(0, -5.6); g.lineTo(5, 4); g.lineTo(-5, 4);
          g.closePath();
          g.stroke();
          g.globalAlpha *= 0.5;
          g.fill();
        } else if (poi.cat === 'shard') {
          g.globalAlpha = 0.85;
          g.rotate(Math.PI / 4);
          g.strokeRect(-2.6, -2.6, 5.2, 5.2);
        } else {
          const big = poi.id === 'hub' || poi.id === 'archive';
          const r = big ? 3.6 : 2.6;
          g.globalAlpha = dim ? 0.42 : 0.9;
          g.rotate(Math.PI / 4);
          g.strokeRect(-r, -r, r * 2, r * 2);
          if (poi.id === 'hub') {
            g.rotate(-Math.PI / 4);
            g.globalAlpha = 0.9;
            g.fillRect(-1.4, -1.4, 2.8, 2.8);
          }
        }
        g.restore();
      }

      function drawMap() {
        if (!mapSize) return;
        const g = mapCanvas.getContext('2d');
        if (!g) return;
        const m = mapMetrics();
        g.setTransform(mapDpr, 0, 0, mapDpr, 0, 0);
        g.clearRect(0, 0, m.S, m.S);
        const bg = g.createRadialGradient(m.S * 0.5, m.S * 0.45, m.S * 0.05, m.S * 0.5, m.S * 0.5, m.S * 0.7);
        bg.addColorStop(0, '#071313');
        bg.addColorStop(1, '#03080a');
        g.fillStyle = bg;
        g.fillRect(0, 0, m.S, m.S);

        const mapImg = MG.world && MG.world.minimap;
        if (mapImg) {
          const x0 = m.cx - 300 * m.scale;
          const y0 = m.cy - 300 * m.scale;
          g.imageSmoothingEnabled = true;
          g.globalAlpha = 0.94;
          g.drawImage(mapImg, x0, y0, 600 * m.scale, 600 * m.scale);
          g.globalAlpha = 1;
        }

        // contour-ish crater rings
        const craters = (MG.world && MG.world.craters) || [];
        g.lineWidth = 1;
        craters.forEach((c) => {
          const [px, py] = worldToScreen(m, c.x, c.z);
          const r = c.r * m.scale;
          if (px + r < 0 || py + r < 0 || px - r > m.S || py - r > m.S || r < 3) return;
          g.strokeStyle = 'rgba(124,247,230,0.07)';
          g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = 'rgba(124,247,230,0.04)';
          g.beginPath(); g.arc(px, py, r * 0.62, 0, Math.PI * 2); g.stroke();
        });

        // explored fog
        const ex = MG.explore;
        if (ex && ex.cells) {
          const cell = (ex.extent * 2) / ex.size;
          const pat = g.createPattern(hatchCanvas, 'repeat');
          g.fillStyle = pat || 'rgba(3,8,11,0.86)';
          const pad = 0.6;
          for (let cz = 0; cz < ex.size; cz++) {
            for (let cx = 0; cx < ex.size; cx++) {
              if (ex.cells[cz * ex.size + cx]) continue;
              const wx = -ex.extent + cx * cell;
              const wz = -ex.extent + cz * cell;
              const [px, py] = worldToScreen(m, wx, wz);
              const s = cell * m.scale + pad;
              if (px + s < 0 || py + s < 0 || px > m.S || py > m.S) continue;
              g.fillRect(px, py, s, s);
            }
          }
          // lift explored cells with a faint holo wash
          g.fillStyle = 'rgba(31,143,138,0.09)';
          for (let cz = 0; cz < ex.size; cz++) {
            for (let cx = 0; cx < ex.size; cx++) {
              if (!ex.cells[cz * ex.size + cx]) continue;
              const wx = -ex.extent + cx * cell;
              const wz = -ex.extent + cz * cell;
              const [px, py] = worldToScreen(m, wx, wz);
              const s = cell * m.scale + pad;
              if (px + s < 0 || py + s < 0 || px > m.S || py > m.S) continue;
              g.fillRect(px, py, s, s);
            }
          }
          // frontier edge
          g.strokeStyle = 'rgba(124,247,230,0.10)';
          g.lineWidth = 1;
          g.beginPath();
          for (let cz = 0; cz < ex.size; cz++) {
            for (let cx = 0; cx < ex.size; cx++) {
              if (!ex.cells[cz * ex.size + cx]) continue;
              const wx = -ex.extent + cx * cell;
              const wz = -ex.extent + cz * cell;
              const [px, py] = worldToScreen(m, wx, wz);
              const s = cell * m.scale;
              if (px + s < 0 || py + s < 0 || px > m.S || py > m.S) continue;
              if (cz === 0 || !ex.cells[(cz - 1) * ex.size + cx]) { g.moveTo(px, py); g.lineTo(px + s, py); }
              if (cz === ex.size - 1 || !ex.cells[(cz + 1) * ex.size + cx]) { g.moveTo(px, py + s); g.lineTo(px + s, py + s); }
              if (cx === 0 || !ex.cells[cz * ex.size + cx - 1]) { g.moveTo(px, py); g.lineTo(px, py + s); }
              if (cx === ex.size - 1 || !ex.cells[cz * ex.size + cx + 1]) { g.moveTo(px + s, py); g.lineTo(px + s, py + s); }
            }
          }
          g.stroke();
        }

        // grid
        const step = 60;
        for (let v = -300; v <= 300; v += step) {
          const major = v % 180 === 0;
          const [vx] = worldToScreen(m, v, 0);
          const [, vz] = worldToScreen(m, 0, v);
          g.strokeStyle = major ? 'rgba(124,247,230,0.15)' : 'rgba(124,247,230,0.06)';
          g.lineWidth = major ? 1 : 0.75;
          g.beginPath();
          g.moveTo(vx, 0); g.lineTo(vx, m.S);
          g.moveTo(0, vz); g.lineTo(m.S, vz);
          g.stroke();
        }
        // coordinate ticks along top / left
        g.font = '500 8px "Chakra Petch", "Noto Sans SC", sans-serif';
        g.fillStyle = 'rgba(148,170,167,0.55)';
        g.textAlign = 'center';
        g.textBaseline = 'top';
        for (let v = -240; v <= 240; v += 120) {
          const [vx] = worldToScreen(m, v, 0);
          if (vx < 14 || vx > m.S - 14) continue;
          g.fillText(v === 0 ? '0' : (v > 0 ? '+' + v : '−' + Math.abs(v)), vx, 7);
        }
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        for (let v = -240; v <= 240; v += 120) {
          const [, vz] = worldToScreen(m, 0, v);
          if (vz < 14 || vz > m.S - 14) continue;
          g.fillText(v === 0 ? '0' : (v > 0 ? '+' + v : '−' + Math.abs(v)), m.S - 7, vz);
        }

        // play-area boundary + pad ring
        const [ox, oy] = worldToScreen(m, 0, 0);
        g.save();
        g.setLineDash([3, 6]);
        g.strokeStyle = 'rgba(255,178,107,0.4)';
        g.lineWidth = 1;
        g.beginPath(); g.arc(ox, oy, 300 * m.scale, 0, Math.PI * 2); g.stroke();
        g.restore();
        g.strokeStyle = 'rgba(124,247,230,0.30)';
        g.beginPath(); g.arc(ox, oy, 46 * m.scale, 0, Math.PI * 2); g.stroke();
        g.setLineDash([2, 4]);
        g.strokeStyle = 'rgba(124,247,230,0.14)';
        g.beginPath(); g.arc(ox, oy, 68 * m.scale, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);

        // waypoint line
        const wp = MG.state.waypoint;
        const rover = mapRover;
        if (wp && isFinite(wp.x) && isFinite(wp.z)) {
          const [wx, wy] = worldToScreen(m, wp.x, wp.z);
          if (rover) {
            const [rx, ry] = worldToScreen(m, rover.x, rover.z);
            g.save();
            g.setLineDash([2, 5]);
            g.strokeStyle = 'rgba(255,178,107,0.42)';
            g.lineWidth = 1;
            g.beginPath();
            g.moveTo(rx, ry);
            g.lineTo(wx, wy);
            g.stroke();
            g.restore();
            const mx = (rx + wx) / 2, my = (ry + wy) / 2;
            const dist = Math.hypot(wp.x - rover.x, wp.z - rover.z);
            g.font = '500 9px "JetBrains Mono", monospace';
            g.fillStyle = 'rgba(255,178,107,0.75)';
            g.textAlign = 'left';
            g.textBaseline = 'middle';
            g.fillText(Math.round(dist) + ' M', mx + 8, my);
          }
          g.strokeStyle = '#ffb26b';
          g.lineWidth = 1.25;
          g.beginPath(); g.arc(wx, wy, 7.5, 0, Math.PI * 2); g.stroke();
          g.beginPath();
          g.moveTo(wx - 11, wy); g.lineTo(wx + 11, wy);
          g.moveTo(wx, wy - 11); g.lineTo(wx, wy + 11);
          g.stroke();
          g.fillStyle = 'rgba(255,178,107,0.9)';
          g.fillRect(wx - 1.5, wy - 1.5, 3, 3);
        }

        // station cluster label (drawn early so individual POI labels sit above it)
        if (mapView.zoom < 2.1) {
          const [ox2, oy2] = worldToScreen(m, 0, 0);
          g.font = '600 10px "Chakra Petch", "Noto Sans SC", sans-serif';
          g.fillStyle = 'rgba(124,247,230,0.85)';
          g.textAlign = 'center';
          g.textBaseline = 'top';
          g.fillText('SELENE-Δ 前哨站', ox2, oy2 + 22);
        }

        // POIs
        mapPois.forEach((poi) => {
          const [px, py] = worldToScreen(m, poi.x, poi.z);
          if (px < -20 || py < -20 || px > m.S + 20 || py > m.S + 20) return;
          const disc = MG.state.discovered && MG.state.discovered.has(poi.id);
          const near = rover && Math.hypot(rover.x - poi.x, rover.z - poi.z) < 18;
          const dim = !disc && !near && poi.cat !== 'station';
          drawIcon(g, poi, px, py, dim);
          const isRelay = poi.cat === 'relay';
          const isObelisk = poi.cat === 'obelisk';
          const isLandmark = poi.cat === 'landmark';
          const showLabel = isRelay || isObelisk ||
            (isLandmark && mapView.zoom > 1.9) ||
            (poi.cat === 'station' && mapView.zoom > 2.1 &&
              (poi.id === 'hub' || poi.id === 'archive' || poi.id === 'dish' || poi.id === 'solar'));
          if (!showLabel) return;
          const label = dim ? '未勘测' : poi.label;
          g.font = (isRelay || isObelisk ? '600 10px ' : '500 10px ') + '"Chakra Petch", "Noto Sans SC", sans-serif';
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          const tw = g.measureText(label).width;
          let lx = px + 10;
          if (lx + tw > m.S - 6) lx = px - 10 - tw;
          const ly = py - 10;
          g.fillStyle = 'rgba(4,8,10,0.74)';
          g.fillRect(lx - 3, ly - 7, tw + 6, 13);
          g.fillStyle = dim ? 'rgba(148,170,167,0.55)' : (CATS[poi.cat] || CATS.station).color;
          g.globalAlpha = dim ? 0.7 : 0.92;
          g.fillText(label, lx, ly);
          g.globalAlpha = 1;
        });

        // uncollected shards
        const shardLayout = MG.CONFIG.layout.shards || [];
        shardLayout.forEach((s) => {
          if (MG.state.shards && MG.state.shards.has(s.id)) return;
          const [px, py] = worldToScreen(m, s.x, s.z);
          if (px < 0 || py < 0 || px > m.S || py > m.S) return;
          g.save();
          g.translate(px, py);
          g.rotate(Math.PI / 4);
          g.strokeStyle = 'rgba(204,255,248,0.7)';
          g.lineWidth = 1;
          g.strokeRect(-2, -2, 4, 4);
          g.restore();
        });

        // rover
        if (rover) {
          const [rx, ry] = worldToScreen(m, rover.x, rover.z);
          const h = rover.heading || 0;
          g.save();
          g.translate(rx, ry);
          g.rotate(Math.PI - h);
          // view cone
          g.fillStyle = 'rgba(124,247,230,0.07)';
          g.beginPath();
          g.moveTo(0, 0);
          g.arc(0, 0, 26 * m.scale, -Math.PI / 2 - 0.46, -Math.PI / 2 + 0.46);
          g.closePath();
          g.fill();
          // arrow
          g.fillStyle = '#eaf6f2';
          g.beginPath();
          g.moveTo(0, -7);
          g.lineTo(5, 4);
          g.lineTo(0, 1.6);
          g.lineTo(-5, 4);
          g.closePath();
          g.fill();
          g.strokeStyle = 'rgba(124,247,230,0.75)';
          g.lineWidth = 1;
          g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = 'rgba(124,247,230,0.3)';
          g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2); g.stroke();
          g.restore();
          g.font = '600 9px "Chakra Petch", sans-serif';
          g.fillStyle = 'rgba(234,246,242,0.9)';
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          g.fillText('ROVER 07', rx + 14, ry + 12);
        }

        // station cluster label (drawn last, avoids label collision)  // removed duplicate

        // frame vignette
        const vg = g.createRadialGradient(m.S / 2, m.S / 2, m.S * 0.38, m.S / 2, m.S / 2, m.S * 0.72);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, 'rgba(0,0,0,0.45)');
        g.fillStyle = vg;
        g.fillRect(0, 0, m.S, m.S);
      }

      function refreshMapStats() {
        const ex = MG.explore;
        const pct = ex && typeof ex.pct === 'function' ? Math.round(ex.pct() * 100) : 0;
        explorePct.textContent = pct + '%';
        exploreBar.style.width = Math.max(1.5, pct) + '%';
        const r = mapRover;
        coordStat.querySelector('.ms-v').textContent = r ? U.fmtCoord(r.x) + ' / ' + U.fmtCoord(r.z) : '0.0 / 0.0';
      }

      function buildMapSidebar() {
        relayRows.textContent = '';
        const L = MG.CONFIG.layout;
        L.relays.forEach((r) => {
          const active = MG.state.relays && MG.state.relays.has(r.id);
          const row = el('div', 'relay-status' + (active ? ' is-on' : ''));
          row.appendChild(el('i', 'relay-dot'));
          const nm = el('span', 'relay-name');
          nm.textContent = (loreOf(r.id) || {}).title || ('信标 ' + r.id);
          row.appendChild(nm);
          row.appendChild(el('span', 'relay-tag', active ? '在线' : '离线'));
          relayRows.appendChild(row);
        });

        poiList.textContent = '';
        const r = mapRover;
        const ordered = mapPois.slice().sort((a, b) => {
          if (!r) return a.cat === b.cat ? a.label.localeCompare(b.label) : CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat);
          return Math.hypot(a.x - r.x, a.z - r.z) - Math.hypot(b.x - r.x, b.z - r.z);
        });
        ordered.forEach((poi) => {
          const disc = MG.state.discovered && MG.state.discovered.has(poi.id);
          const near = r && Math.hypot(r.x - poi.x, r.z - poi.z) < 18;
          const b = btn('map-row' + (!disc && !near && poi.cat !== 'station' && poi.cat !== 'obelisk' ? ' is-dim' : ''), '', '定位 ' + poi.label);
          const cat = CATS[poi.cat] || CATS.station;
          const glyph = el('i', 'map-row-glyph', cat.glyph);
          glyph.style.color = cat.color;
          b.appendChild(glyph);
          const txt = el('span', 'map-row-txt');
          txt.appendChild(el('b', '', poi.label));
          txt.appendChild(el('em', '', (loreOf(poi.id) || {}).en || (CATS[poi.cat] || CATS.station).label));
          b.appendChild(txt);
          b.appendChild(el('span', 'map-row-dist ui-mono', r ? Math.round(Math.hypot(poi.x - r.x, poi.z - r.z)) + ' M' : ''));
          b.addEventListener('click', () => {
            focusPoi(poi);
            setMapWaypoint(poi.x, poi.z, poi.label, { silent: true });
          });
          poiList.appendChild(b);
        });
        refreshMapStats();
      }

      function focusPoi(poi) {
        mapView.zoom = Math.max(mapView.zoom, 2.2);
        const m = mapMetrics();
        mapView.panX = -poi.x * m.scale;
        mapView.panY = -poi.z * m.scale;
        mapMetrics();
        renderMapAll();
      }

      function renderMapAll() {
        if (!mapSize && !layoutMap()) return;
        drawMap();
        refreshMapStats();
        const zl = zoomLabel;
        if (zl) zl.textContent = '×' + mapView.zoom.toFixed(1);
      }

      function mapNoteShow(text, kind) {
        mapNote.textContent = text;
        mapNote.className = 'map-note is-on' + (kind === 'warn' ? ' is-warn' : '');
        if (mapNoteTimer) clearTimeout(mapNoteTimer);
        mapNoteTimer = setTimeout(() => { mapNote.className = 'map-note'; }, 1900);
      }

      function showPing(x, y) {
        const ping = el('span', 'map-ping');
        ping.style.left = x + 'px';
        ping.style.top = y + 'px';
        mapFrame.appendChild(ping);
        setTimeout(() => { if (ping.parentNode) ping.parentNode.removeChild(ping); }, 760);
      }

      function setMapWaypoint(x, z, label, opts) {
        opts = opts || {};
        if (Math.hypot(x, z) > 300) {
          if (!opts.silent) mapNoteShow('超出探索边界 · OUT OF RANGE', 'warn');
          return;
        }
        // Snap the label to the nearest POI when close.
        let name = label;
        if (!name) {
          let best = null, bd = 26;
          mapPois.forEach((p) => {
            const dd = Math.hypot(p.x - x, p.z - z);
            if (dd < bd) { bd = dd; best = p; }
          });
          name = best ? best.label : '自定义航点';
        }
        if (MG.setWaypoint) MG.setWaypoint(x, z, name);
        else MG.state.waypoint = { x, z, label: name };
        if (!opts.silent) {
          const m = mapMetrics();
          const [sx, sy] = worldToScreen(m, x, z);
          showPing(sx, sy);
          mapNoteShow(name === '自定义航点' ? '已设置自定义航点' : '已设置航点 · ' + name);
          ctx.audio && ctx.audio.ui && ctx.audio.ui();
        }
        drawMap();
        buildMapSidebar();
      }

      function openMap() {
        if (shown.map) return;
        closeAllExcept('map');
        shown.map = true;
        mapRover = roverNow();
        mapPois = buildMapPois();
        mapView.zoom = 1.5;
        mapView.panX = 0;
        mapView.panY = 0;
        mapEl.hidden = false;
        mapEl.classList.remove('is-closing');
        mapEl.classList.add('is-open');
        syncLive();
        setTimeout(() => {
          if (!shown.map) return;
          if (layoutMap()) renderMapAll();
          buildMapSidebar();
          try { mapFrame.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }, 30);
      }
      function closeMap() {
        if (!shown.map) return;
        shown.map = false;
        closeEl(mapEl);
        mapDrag = null;
      }
      function toggleMap() { if (shown.map) closeMap(); else openMap(); }

      zoomInBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        mapView.zoom = clamp(mapView.zoom + 0.15, 1.5, 3);
        renderMapAll();
      });
      zoomOutBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        mapView.zoom = clamp(mapView.zoom - 0.15, 1.5, 3);
        renderMapAll();
      });
      mapCloseBtn.addEventListener('click', closeMap);
      clearWpBtn.addEventListener('click', () => {
        if (MG.setWaypoint) MG.setWaypoint(null);
        else MG.state.waypoint = null;
        drawMap();
        buildMapSidebar();
        mapNoteShow('航点已清除');
      });
      poiToggle.addEventListener('click', () => {
        const open = !mapEl.classList.contains('is-poi-open');
        mapEl.classList.toggle('is-poi-open', open);
        poiToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });

      function canvasPoint(e) {
        const rect = mapCanvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
      }
      mapCanvas.addEventListener('pointerdown', (e) => {
        if (e.button != null && e.button !== 0) return;
        e.preventDefault();
        const p = canvasPoint(e);
        mapDrag = { sx: p.x, sy: p.y, panX: mapView.panX, panY: mapView.panY, moved: false };
        try { mapCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        mapFrame.classList.add('is-dragging');
      });
      mapCanvas.addEventListener('pointermove', (e) => {
        const p = canvasPoint(e);
        const m = mapMetrics();
        const wx = (p.x - m.cx) / m.scale;
        const wz = (p.y - m.cy) / m.scale;
        if (Math.abs(wx) <= 300 && Math.abs(wz) <= 300) {
          mapCursor.textContent = 'X ' + U.fmtCoord(wx) + '  Z ' + U.fmtCoord(wz);
        } else mapCursor.textContent = '—';
        if (!mapDrag) return;
        const dx = p.x - mapDrag.sx;
        const dy = p.y - mapDrag.sy;
        if (Math.abs(dx) + Math.abs(dy) > 3) mapDrag.moved = true;
        mapView.panX = mapDrag.panX + dx;
        mapView.panY = mapDrag.panY + dy;
        drawMap();
      });
      function endMapDrag(e) {
        if (!mapDrag) return;
        const wasClick = !mapDrag.moved;
        const p = canvasPoint(e);
        mapFrame.classList.remove('is-dragging');
        try { mapCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        mapDrag = null;
        if (!wasClick) { renderMapAll(); return; }
        const m = mapMetrics();
        const wx = (p.x - m.cx) / m.scale;
        const wz = (p.y - m.cy) / m.scale;
        setMapWaypoint(wx, wz, null, {});
      }
      mapCanvas.addEventListener('pointerup', endMapDrag);
      mapCanvas.addEventListener('pointercancel', () => { mapDrag = null; mapFrame.classList.remove('is-dragging'); });
      mapCanvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        mapView.zoom = clamp(mapView.zoom + (e.deltaY > 0 ? -0.15 : 0.15), 1.5, 3);
        renderMapAll();
      }, { passive: false });
      mapCanvas.addEventListener('pointerleave', () => { mapCursor.textContent = '—'; });

      /* ---------------------------------------------------------------- */
      /* ARCHIVE                                                           */
      /* ---------------------------------------------------------------- */
      const archEl = el('section', 'ov ov-archive');
      archEl.setAttribute('aria-label', '档案索引');
      archEl.setAttribute('tabindex', '-1');
      archEl.appendChild(el('div', 'ov-backdrop'));
      const archTop = el('header', 'arch-top');
      const archHead = el('div', 'arch-head');
      archHead.appendChild(eyebrow('ARCHIVE TERMINAL · 记忆库'));
      archHead.appendChild(el('h2', 'arch-title', '档案索引'));
      archTop.appendChild(archHead);
      const archTabs = el('div', 'arch-tabs');
      const tabEntries = btn('arch-tab is-on', '档案', '档案索引');
      const tabLogs = btn('arch-tab', '航行日志', '航行日志');
      archTabs.appendChild(tabEntries);
      archTabs.appendChild(tabLogs);
      archTop.appendChild(archTabs);
      const archProgress = el('div', 'arch-progress');
      const archProgressText = el('span', 'arch-progress-text');
      archProgressText.innerHTML = '已归档 <b>0</b> / 0';
      const archProgressBar = el('span', 'arch-progress-bar');
      archProgressBar.appendChild(el('i'));
      archProgress.appendChild(archProgressText);
      archProgress.appendChild(archProgressBar);
      archTop.appendChild(archProgress);
      const archCloseBtn = btn('ov-close', '×', '关闭档案');
      archTop.appendChild(archCloseBtn);
      archEl.appendChild(archTop);

      const archBody = el('div', 'arch-body');
      const archListPane = el('aside', 'arch-list-pane');
      const archFilters = el('div', 'arch-filters');
      archListPane.appendChild(archFilters);
      const archRows = el('div', 'arch-rows');
      archListPane.appendChild(archRows);
      archBody.appendChild(archListPane);
      const archRead = el('article', 'arch-read');
      archRead.setAttribute('aria-live', 'polite');
      archBody.appendChild(archRead);
      archEl.appendChild(archBody);
      archEl.appendChild(corners());
      root.appendChild(archEl);

      let archTab = 'entries';
      let archFilter = 'all';
      let archEntries = [];
      let archSelId = null;
      let archLogId = null;
      let archLogs = (MG.data && MG.data.logs) || [];

      function categoryMeta(key) { return (MG.data && MG.data.categories && MG.data.categories[key]) || CATS[key] || CATS.station; }

      function collectArchiveEntries() {
        const out = [];
        const seen = new Set();
        const scand = Array.isArray(ctx.scannables) ? ctx.scannables : [];
        scand.forEach((s) => {
          if (!s || !s.id || seen.has(s.id)) return;
          const lo = loreOf(s.id);
          if (!lo) return;
          seen.add(s.id);
          out.push({ id: s.id, lore: lo, position: s.position || null });
        });
        if (!out.length) {
          Object.keys(MG.lore || {}).forEach((id) => {
            if (id === 'shard-any') return;
            out.push({ id, lore: MG.lore[id], position: null });
          });
        }
        if (MG.state.discovered) {
          MG.state.discovered.forEach((id) => {
            if (id === 'shard-any' || seen.has(id) || !loreOf(id)) return;
            seen.add(id);
            out.push({ id, lore: loreOf(id), position: null });
          });
        }
        out.sort((a, b) => {
          const ca = CAT_ORDER.indexOf(a.lore.category), cb = CAT_ORDER.indexOf(b.lore.category);
          if (ca !== cb) return ca - cb;
          return String(a.lore.title).localeCompare(String(b.lore.title));
        });
        return out;
      }

      function buildArchFilters() {
        archFilters.textContent = '';
        const all = btn('arch-chip is-on', '全部', '显示全部类别');
        all.dataset.cat = 'all';
        archFilters.appendChild(all);
        CAT_ORDER.forEach((key) => {
          const meta = categoryMeta(key);
          const b = btn('arch-chip', '', '筛选 ' + meta.label);
          b.dataset.cat = key;
          b.innerHTML = '<i>' + meta.glyph + '</i><span>' + meta.label + '</span>';
          archFilters.appendChild(b);
        });
        archFilters.querySelectorAll('.arch-chip').forEach((b) => {
          b.classList.toggle('is-on', b.dataset.cat === archFilter);
          b.addEventListener('click', () => {
            archFilter = b.dataset.cat;
            archFilters.querySelectorAll('.arch-chip').forEach((x) => x.classList.toggle('is-on', x === b));
            renderArchRows();
          });
        });
      }

      function rowFor(entry) {
        const id = entry.id;
        const disc = MG.state.discovered && MG.state.discovered.has(id);
        const meta = categoryMeta(entry.lore.category);
        const b = btn('arch-row' + (disc ? '' : ' is-locked') + (id === archSelId ? ' is-sel' : ''), '', disc ? '阅读 ' + entry.lore.title : '未收录条目 ' + id);
        b.dataset.id = id;
        const glyph = el('span', 'arch-glyph', meta.glyph);
        glyph.style.color = meta.color;
        b.appendChild(glyph);
        const txt = el('span', 'arch-row-txt');
        if (disc) {
          txt.appendChild(el('b', '', entry.lore.title));
          txt.appendChild(el('em', '', entry.lore.en || ''));
        } else {
          txt.appendChild(el('b', 'redacted', '▒▒▒▒▒'));
          txt.appendChild(el('em', '', 'UNRECORDED'));
        }
        b.appendChild(txt);
        if (!disc) b.appendChild(lockSvg());
        b.addEventListener('click', () => selectArchive(id, true));
        return b;
      }

      function renderArchRows() {
        archRows.textContent = '';
        if (archTab === 'logs') {
          archLogs.forEach((log) => {
            const b = btn('arch-row log' + (log.id === archLogId ? ' is-sel' : ''), '', '阅读日志 ' + log.title);
            const glyph = el('span', 'arch-glyph', '⌁');
            glyph.style.color = 'var(--amber)';
            b.appendChild(glyph);
            const txt = el('span', 'arch-row-txt');
            txt.appendChild(el('b', '', log.title));
            txt.appendChild(el('em', '', 'SIGNAL LOG · ' + log.day));
            b.appendChild(txt);
            b.appendChild(el('span', 'arch-log-day ui-mono', log.day));
            b.addEventListener('click', () => selectArchive(log.id, true));
            archRows.appendChild(b);
          });
          return;
        }
        const visible = archEntries.filter((e) => archFilter === 'all' || e.lore.category === archFilter);
        let lastCat = null;
        visible.forEach((entry) => {
          const cat = entry.lore.category;
          if (cat !== lastCat) {
            lastCat = cat;
            const meta = categoryMeta(cat);
            const gh = el('div', 'arch-group');
            const gLeft = el('span', 'arch-group-name');
            const gi = el('i', '', meta.glyph);
            gi.style.color = meta.color;
            gLeft.appendChild(gi);
            gLeft.appendChild(document.createTextNode(meta.label));
            gh.appendChild(gLeft);
            const count = visible.filter((e) => e.lore.category === cat).length;
            gh.appendChild(el('span', 'arch-group-count ui-mono', String(count).padStart(2, '0')));
            archRows.appendChild(gh);
          }
          archRows.appendChild(rowFor(entry));
        });
        const sel = archRows.querySelector('.arch-row.is-sel');
        if (sel) sel.scrollIntoView({ block: 'nearest' });
      }

      function archStamp(id) {
        const n = 57 + (U.hashString(id) % 18);
        return '2087.' + String(n).padStart(3, '0');
      }

      function updateArchProgress() {
        const total = archEntries.length;
        let n = 0;
        archEntries.forEach((e) => { if (MG.state.discovered && MG.state.discovered.has(e.id)) n++; });
        archProgressText.innerHTML = '已归档 <b>' + n + '</b> / ' + total;
        archProgressBar.querySelector('i').style.width = total ? Math.round((n / total) * 100) + '%' : '0%';
      }

      function selectArchive(id, scroll) {
        if (archTab === 'entries') {
          if (!archEntries.some((e) => e.id === id)) return;
          archSelId = id;
        } else {
          if (!archLogs.some((l) => l.id === id)) return;
          archLogId = id;
        }
        renderArchRows();
        renderArchRead();
        if (scroll) {
          const sel = archRows.querySelector('.arch-row.is-sel');
          if (sel) sel.scrollIntoView({ block: 'nearest' });
        }
      }

      function renderArchRead() {
        archRead.textContent = '';
        archRead.classList.remove('is-reveal');
        let revealTimer = null;
        const reveal = () => {
          // Transition-based reveal: start offset, then settle on the next frames.
          if (revealTimer) clearTimeout(revealTimer);
          archRead.classList.remove('is-reveal');
          const settle = () => archRead.classList.add('is-reveal');
          requestAnimationFrame(() => requestAnimationFrame(settle));
          revealTimer = setTimeout(settle, 140);
        };
        if (archTab === 'logs') {
          const log = archLogs.find((l) => l.id === archLogId) || archLogs[0];
          if (!log) return;
          archLogId = log.id;
          archRead.classList.add('is-instant');
          const head = el('div', 'arch-read-head');
          head.appendChild(el('span', 'arch-cat-chip', 'SIGNAL LOG · 航行日志'));
          head.appendChild(el('h3', 'arch-read-title', log.title));
          head.appendChild(el('p', 'arch-read-latin', 'SELENE-Δ CREW LOG'));
          head.appendChild(el('p', 'arch-read-stamp ui-mono', log.day + ' · 静海前哨 · 乘员 07'));
          archRead.appendChild(head);
          archRead.appendChild(el('hr', 'ui-hair'));
          const body = el('div', 'arch-read-body');
          body.appendChild(el('p', '', log.text));
          archRead.appendChild(body);
          const foot = el('footer', 'arch-read-foot');
          foot.appendChild(el('span', 'mono dim', 'LOG ' + log.day));
          foot.appendChild(el('span', 'mono dim', 'ARCHIVE · READ ONLY'));
          archRead.appendChild(foot);
          reveal();
          return;
        }
        const entry = archEntries.find((e) => e.id === archSelId) || archEntries[0];
        if (!entry) {
          archRead.appendChild(el('p', 'arch-empty', '记忆库为空。'));
          return;
        }
        archRead.classList.remove('is-instant');
        archSelId = entry.id;
        const lo = entry.lore;
        const meta = categoryMeta(lo.category);
        const disc = MG.state.discovered && MG.state.discovered.has(entry.id);
        const head = el('div', 'arch-read-head');
        const chip = el('span', 'arch-cat-chip', meta.glyph + ' ' + meta.label);
        chip.style.setProperty('--cat', meta.color);
        head.appendChild(chip);
        if (disc) {
          head.appendChild(el('h3', 'arch-read-title', lo.title));
          head.appendChild(el('p', 'arch-read-latin', lo.en || ''));
          head.appendChild(el('p', 'arch-read-stamp ui-mono',
            '归档时间 ' + archStamp(entry.id) + ' · 静海 · ' + (lo.kind || '记录')));
        } else {
          head.appendChild(el('h3', 'arch-read-title redacted', '▒▒▒▒▒▒'));
          head.appendChild(el('p', 'arch-read-latin', 'UNRECORDED · NO DATA'));
          head.appendChild(el('p', 'arch-read-stamp ui-mono', '归档时间 ——— · 静海 · 未扫描'));
        }
        archRead.appendChild(head);
        archRead.appendChild(el('hr', 'ui-hair'));
        const body = el('div', 'arch-read-body');
        if (disc) {
          body.appendChild(el('p', '', lo.text || ''));
          body.appendChild(el('p', 'arch-read-meta', 'CATEGORY / ' + (lo.category || '—').toUpperCase() + ' · KIND / ' + (lo.kind || '—')));
        } else {
          body.appendChild(el('p', 'arch-locked-note', '该条目尚未归档。靠近目标，按下 E 键完成现场扫描。'));
          const red = el('div', 'arch-redact-lines');
          for (let i = 0; i < 4; i++) red.appendChild(el('span', '', '▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒'));
          body.appendChild(red);
        }
        archRead.appendChild(body);
        const foot = el('footer', 'arch-read-foot');
        if (disc) {
          const locate = btn('ov-btn locate', '', '定位 ' + lo.title);
          locate.innerHTML = '<i class="loc-ic">◎</i><span>定位</span>';
          locate.addEventListener('click', () => archiveLocate(entry.id));
          foot.appendChild(locate);
          foot.appendChild(el('span', 'mono dim', 'SELENE-Δ ARCHIVE · ENTRY ' + String(entry.id).toUpperCase()));
        } else {
          foot.appendChild(el('span', 'mono dim', 'NO SIGNAL · 未收录'));
          foot.appendChild(el('span', 'mono dim', 'SELENE-Δ ARCHIVE'));
        }
        archRead.appendChild(foot);
        reveal();
      }

      function archiveLocate(id) {
        const entry = archEntries.find((e) => e.id === id);
        MG.events.emit('archive:locate', id);
        if (entry && entry.position && MG.setWaypoint) {
          MG.setWaypoint(entry.position.x, entry.position.z, entry.lore.title);
        }
        ctx.audio && ctx.audio.ui && ctx.audio.ui();
        closeArchive();
      }

      function setArchTab(tab) {
        archTab = tab;
        tabEntries.classList.toggle('is-on', tab === 'entries');
        tabLogs.classList.toggle('is-on', tab === 'logs');
        archFilters.hidden = tab !== 'entries';
        archProgress.hidden = tab !== 'entries';
        renderArchRows();
        renderArchRead();
      }
      tabEntries.addEventListener('click', () => setArchTab('entries'));
      tabLogs.addEventListener('click', () => setArchTab('logs'));
      archCloseBtn.addEventListener('click', closeArchive);

      function openArchive(focusId) {
        if (shown.archive) {
          if (focusId) selectArchive(focusId, true);
          return;
        }
        closeAllExcept('archive');
        shown.archive = true;
        archEntries = collectArchiveEntries();
        if (typeof focusId === 'string' && focusId) {
          archTab = 'entries';
          archSelId = focusId;
          if (!archEntries.some((e) => e.id === focusId)) archSelId = null;
        }
        if (!archSelId) {
          const disc = archEntries.find((e) => MG.state.discovered && MG.state.discovered.has(e.id));
          archSelId = (disc || archEntries[0] || {}).id || null;
        }
        if (!archLogId) archLogId = (archLogs[0] || {}).id || null;
        buildArchFilters();
        setArchTab('entries');
        updateArchProgress();
        openEl(archEl, 80);
        setTimeout(() => {
          if (!shown.archive) return;
          const sel = archRows.querySelector('.arch-row.is-sel');
          if (sel) sel.scrollIntoView({ block: 'nearest' });
        }, 220);
      }
      function closeArchive() {
        if (!shown.archive) return;
        shown.archive = false;
        closeEl(archEl);
      }

      /* ---------------------------------------------------------------- */
      /* SETTINGS                                                          */
      /* ---------------------------------------------------------------- */
      const setEl = el('section', 'ov ov-settings');
      setEl.setAttribute('aria-label', '设置');
      setEl.setAttribute('tabindex', '-1');
      setEl.appendChild(el('div', 'ov-backdrop'));
      const setPanel = el('div', 'set-panel');
      setPanel.setAttribute('role', 'dialog');
      setPanel.setAttribute('aria-modal', 'true');
      setPanel.setAttribute('aria-label', '系统设置');
      const setHead = el('header', 'set-head');
      const setHeadTxt = el('div');
      setHeadTxt.appendChild(eyebrow('SYSTEM CONFIG · SELENE-Δ'));
      setHeadTxt.appendChild(el('h2', 'set-title', '设置'));
      setHead.appendChild(setHeadTxt);
      const setCloseBtn = btn('ov-close inline', '×', '关闭设置');
      setHead.appendChild(setCloseBtn);
      setPanel.appendChild(setHead);
      const setBody = el('div', 'set-body');
      setPanel.appendChild(setBody);
      setEl.appendChild(setPanel);
      root.appendChild(setEl);

      function setRow(zh, en, control, desc) {
        const row = el('div', 'set-row');
        const label = el('div', 'set-label');
        label.appendChild(el('span', 'set-zh', zh));
        label.appendChild(el('span', 'set-en', en));
        if (desc) label.appendChild(el('span', 'set-desc', desc));
        row.appendChild(label);
        const ctl = el('div', 'set-ctl');
        if (control) ctl.appendChild(control);
        row.appendChild(ctl);
        return row;
      }
      function makeToggle(initial, onChange) {
        const b = btn('set-switch', '');
        b.setAttribute('role', 'switch');
        const knob = el('i', 'switch-knob');
        const track = el('span', 'switch-track');
        track.appendChild(knob);
        b.appendChild(track);
        const set = (on) => {
          b.classList.toggle('is-on', !!on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        };
        set(initial);
        b.addEventListener('click', () => {
          const next = !b.classList.contains('is-on');
          set(next);
          onChange(next);
          ctx.audio && ctx.audio.ui && ctx.audio.ui();
        });
        return b;
      }
      function makeSlider(min, max, step, value, fmt, onChange) {
        const wrap = el('div', 'set-slider');
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(min); input.max = String(max); input.step = String(step);
        input.value = String(value);
        input.setAttribute('aria-label', '设置数值');
        const out = el('b', 'set-slider-out ui-mono', fmt(value));
        const fill = () => {
          const t = (Number(input.value) - min) / (max - min);
          input.style.setProperty('--fill', Math.round(t * 100) + '%');
          out.textContent = fmt(Number(input.value));
        };
        fill();
        input.addEventListener('input', () => { fill(); onChange(Number(input.value)); });
        wrap.appendChild(input);
        wrap.appendChild(out);
        return wrap;
      }
      function segControl(options, value, onChange) {
        const seg = el('div', 'set-seg');
        seg.setAttribute('role', 'group');
        const btns = options.map(([v, label, en]) => {
          const b = btn('seg-btn', '', label);
          b.dataset.v = v;
          b.innerHTML = '<span>' + label + '</span><em>' + en + '</em>';
          b.setAttribute('aria-pressed', v === value ? 'true' : 'false');
          b.classList.toggle('is-on', v === value);
          b.addEventListener('click', () => {
            btns.forEach((x) => {
              const on = x === b;
              x.classList.toggle('is-on', on);
              x.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            onChange(v);
          });
          seg.appendChild(b);
          return b;
        });
        return seg;
      }

      // Quality
      const qualityRow = setRow('画质', 'RENDER QUALITY');
      const qualityNote = el('p', 'set-note', '');
      qualityNote.style.textAlign = 'right';
      qualityNote.style.margin = '-6px 0 14px';
      const describeQuality = () => {
        const tier = MG.state.q || 'high';
        const q = tier === 'ultra' ? '4K / ULTRA' : String(tier).toUpperCase();
        const r = MG.renderer && MG.renderer.getPixelRatio ? MG.renderer.getPixelRatio() : 1;
        const w = Math.round((window.innerWidth || 0) * r);
        const h = Math.round((window.innerHeight || 0) * r);
        qualityNote.textContent = '当前水平 · ' + q + ' · ' + w + '×' + h;
      };
      const seg = segControl([
        ['auto', '自动', 'AUTO'], ['ultra', '4K', '4K'], ['high', '高', 'HIGH'],
        ['medium', '中', 'MED'], ['low', '低', 'LOW']
      ], MG.state.settings.quality || 'auto', (v) => {
        MG.setQuality(v);
        // renderer resize lands on the next frame; show the new ratio immediately
        requestAnimationFrame(describeQuality);
      });
      qualityRow.querySelector('.set-ctl').appendChild(seg);
      setBody.appendChild(qualityRow);
      describeQuality();
      setBody.appendChild(qualityNote);

      // Sensitivity
      const sensRow = setRow('鼠标灵敏度', 'LOOK SENSITIVITY');
      const sensSlider = makeSlider(0.2, 2.5, 0.05, MG.state.settings.sens != null ? MG.state.settings.sens : 1,
        (v) => '×' + v.toFixed(2), (v) => MG.setSetting('sens', v));
      sensRow.querySelector('.set-ctl').appendChild(sensSlider);
      setBody.appendChild(sensRow);

      // Invert Y
      const invertRow = setRow('垂直反转', 'INVERT Y AXIS');
      const invertToggle = makeToggle(MG.state.settings.invertY, (v) => MG.setSetting('invertY', v));
      invertRow.querySelector('.set-ctl').appendChild(invertToggle);
      setBody.appendChild(invertRow);

      // FOV
      const fovRow = setRow('视野', 'FIELD OF VIEW');
      const fovSlider = makeSlider(45, 75, 1, MG.state.settings.fov != null ? MG.state.settings.fov : 58,
        (v) => v + '°', (v) => MG.setSetting('fov', v));
      fovRow.querySelector('.set-ctl').appendChild(fovSlider);
      setBody.appendChild(fovRow);

      // Sound
      const soundRow = setRow('声音', 'AUDIO');
      const soundToggle = makeToggle(!MG.state.settings.muted, (on) => {
        MG.setSetting('muted', !on);
        if (ctx.audio && ctx.audio.setMuted) {
          try { ctx.audio.setMuted(!on); } catch (e) { /* ignore */ }
        }
      });
      soundRow.querySelector('.set-ctl').appendChild(soundToggle);
      setBody.appendChild(soundRow);

      // Hints
      const hintRow = setRow('显示提示', 'INTERFACE HINTS');
      const hintToggle = makeToggle(MG.state.settings.showHints !== false, (on) => {
        MG.setSetting('showHints', on);
        hintControls(on);
      });
      hintRow.querySelector('.set-ctl').appendChild(hintToggle);
      setBody.appendChild(hintRow);

      // Controls table
      const ctrlSection = el('div', 'set-section');
      const ctrlHead = el('div', 'set-section-head');
      ctrlHead.appendChild(el('span', 'set-zh', '控制一览'));
      ctrlHead.appendChild(el('span', 'set-en', 'CONTROL REFERENCE'));
      ctrlSection.appendChild(ctrlHead);
      const ctrlTable = el('div', 'set-controls');
      (intro.controlLines || []).forEach(([k, label]) => {
        const r = el('div', 'set-ctrl-row');
        const kk = el('kbd', 'keycap', k);
        r.appendChild(kk);
        r.appendChild(el('span', '', label));
        ctrlTable.appendChild(r);
      });
      ctrlSection.appendChild(ctrlTable);
      setBody.appendChild(ctrlSection);

      // Reset progress
      const dangerSection = el('div', 'set-section danger');
      const dangerHead = el('div', 'set-section-head');
      dangerHead.appendChild(el('span', 'set-zh', '重置进度'));
      dangerHead.appendChild(el('span', 'set-en', 'RESET PROGRESS'));
      dangerSection.appendChild(dangerHead);
      dangerSection.appendChild(el('p', 'set-note', '清除全部扫描、棱镜、中继与航点记录。此操作不可撤销。'));
      const dangerRow = el('div', 'set-danger-row');
      const resetBtn = btn('reset-btn', '重置进度');
      const resetTimer = el('span', 'reset-timer ui-mono', '');
      dangerRow.appendChild(resetBtn);
      dangerRow.appendChild(resetTimer);
      dangerSection.appendChild(dangerRow);
      setBody.appendChild(dangerSection);

      let resetArmed = false;
      let resetCountdown = null;
      function disarmReset() {
        resetArmed = false;
        if (resetCountdown) clearInterval(resetCountdown);
        resetCountdown = null;
        resetBtn.classList.remove('is-armed');
        resetBtn.textContent = '重置进度';
        resetTimer.textContent = '';
      }
      resetBtn.addEventListener('click', () => {
        if (resetArmed) {
          disarmReset();
          try { MG.resetProgress(); } catch (e) { /* ignore */ }
          try { location.reload(); } catch (e) { /* ignore */ }
          return;
        }
        resetArmed = true;
        resetBtn.classList.add('is-armed');
        resetBtn.textContent = '确认重置？';
        let left = 3;
        resetTimer.textContent = left + '.0';
        resetCountdown = setInterval(() => {
          left -= 0.1;
          if (left <= 0) { disarmReset(); return; }
          resetTimer.textContent = left.toFixed(1);
        }, 100);
      });
      setCloseBtn.addEventListener('click', closeSettings);

      function refreshSettings() {
        const s = MG.state.settings;
        const q = s.quality || 'auto';
        seg.querySelectorAll('.seg-btn').forEach((b) => {
          const on = b.dataset.v === q;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        describeQuality();
        const sensInput = sensSlider.querySelector('input');
        sensInput.value = String(s.sens != null ? s.sens : 1);
        sensInput.dispatchEvent(new Event('input', { bubbles: false }));
        const fovInput = fovSlider.querySelector('input');
        fovInput.value = String(s.fov != null ? s.fov : 58);
        fovInput.dispatchEvent(new Event('input', { bubbles: false }));
        const setSw = (node, on) => {
          node.classList.toggle('is-on', !!on);
          node.setAttribute('aria-checked', on ? 'true' : 'false');
        };
        setSw(invertToggle, s.invertY);
        setSw(soundToggle, !s.muted);
        setSw(hintToggle, s.showHints !== false);
        disarmReset();
      }

      function openSettings() {
        if (shown.settings) return;
        closeAllExcept('settings');
        shown.settings = true;
        refreshSettings();
        openEl(setEl, 60);
        setTimeout(() => {
          if (!shown.settings) return;
          const first = setBody.querySelector('button');
          if (first) first.focus({ preventScroll: true });
        }, 260);
      }
      function closeSettings() {
        if (!shown.settings) return;
        shown.settings = false;
        disarmReset();
        closeEl(setEl);
      }

      /* ---------------------------------------------------------------- */
      /* GALLERY                                                           */
      /* ---------------------------------------------------------------- */
      const galEl = el('section', 'ov ov-gallery');
      galEl.setAttribute('aria-label', '影像档案');
      galEl.setAttribute('tabindex', '-1');
      galEl.appendChild(el('div', 'ov-backdrop'));
      const galTop = el('header', 'gal-top');
      const galHead = el('div');
      galHead.appendChild(eyebrow('CAPTURED IMAGERY · ROVER 07'));
      galHead.appendChild(el('h2', 'gal-title', '影像档案'));
      galTop.appendChild(galHead);
      const galCount = el('div', 'gal-count');
      galCount.innerHTML = '<b>0</b><span>/ 12</span>';
      galTop.appendChild(galCount);
      const galCloseBtn = btn('ov-close', '×', '关闭影像档案');
      galTop.appendChild(galCloseBtn);
      galEl.appendChild(galTop);
      const galBody = el('div', 'gal-body');
      const galGrid = el('div', 'gal-grid');
      const galEmpty = el('div', 'gal-empty');
      galEmpty.hidden = true;
      galEmpty.appendChild(el('p', 'gal-empty-kicker', 'NO IMAGERY · 尚无影像'));
      galEmpty.appendChild(el('h3', 'gal-empty-title', '还没有记录任何月面影像'));
      galEmpty.appendChild(el('p', 'gal-empty-note', '按下 P 进入摄影模式。调整构图、滤镜与视野，然后按下快门。'));
      const galEnterPhoto = btn('ov-btn primary', '', '进入摄影模式');
      galEnterPhoto.innerHTML = '<span>进入摄影模式</span><i class="arr">→</i>';
      galEmpty.appendChild(galEnterPhoto);
      galBody.appendChild(galGrid);
      galBody.appendChild(galEmpty);
      galEl.appendChild(galBody);
      galEl.appendChild(corners());
      root.appendChild(galEl);

      const lightbox = el('div', 'gal-light');
      lightbox.setAttribute('role', 'dialog');
      lightbox.setAttribute('aria-modal', 'true');
      lightbox.setAttribute('aria-label', '查看照片');
      lightbox.hidden = true;
      const lightInner = el('div', 'gal-light-inner');
      const lightImg = el('img', 'gal-light-img');
      lightImg.alt = '捕获的月面影像';
      lightInner.appendChild(lightImg);
      const lightMeta = el('div', 'gal-light-meta');
      const lightInfo = el('div', 'gal-light-info');
      const lightIdx = el('p', 'gal-light-idx ui-mono', 'FRAME 01');
      const lightCap = el('p', 'gal-light-cap');
      lightInfo.appendChild(lightIdx);
      lightInfo.appendChild(lightCap);
      const lightDelete = btn('gal-delete', '删除', '删除这张照片');
      const lightClose = btn('ov-close', '×', '关闭照片');
      lightMeta.appendChild(lightInfo);
      lightMeta.appendChild(lightDelete);
      lightMeta.appendChild(lightClose);
      lightInner.appendChild(lightMeta);
      lightbox.appendChild(lightInner);
      galEl.appendChild(lightbox);

      let lightPhoto = null;
      let lightIndex = 0;
      let lightOpen = false;

      function renderGallery() {
        const photos = MG.state.photos || [];
        galCount.innerHTML = '<b>' + photos.length + '</b><span>/ 12</span>';
        galGrid.textContent = '';
        galGrid.hidden = !photos.length;
        galEmpty.hidden = !!photos.length;
        photos.forEach((p, i) => {
          const b = btn('shot', '', '查看照片 ' + (i + 1));
          const img = el('img', 'shot-img');
          img.src = p.url;
          img.alt = '月面影像 ' + (i + 1);
          b.appendChild(img);
          const meta = p.meta || {};
          const strip = el('span', 'shot-strip');
          strip.appendChild(el('i', 'shot-idx ui-mono', String(i + 1).padStart(2, '0')));
          const info = el('span', 'shot-info');
          info.appendChild(el('b', 'shot-place', meta.place || '静海 · 前哨站'));
          info.appendChild(el('em', 'shot-tags', [meta.time || '2087', meta.filter || '原始'].join(' · ')));
          strip.appendChild(info);
          strip.appendChild(el('span', 'shot-corner', '⊕'));
          b.appendChild(strip);
          b.addEventListener('click', () => openLightbox(p, i));
          galGrid.appendChild(b);
        });
        // Unused frame slots keep the strip designed when only a few photos exist.
        const slots = Math.max(0, Math.min(5, 6 - photos.length));
        for (let i = 0; i < slots; i++) {
          const slot = el('div', 'shot-slot');
          slot.setAttribute('aria-hidden', 'true');
          slot.appendChild(el('span', 'slot-no ui-mono', String(photos.length + i + 1).padStart(2, '0')));
          slot.appendChild(el('span', 'slot-cap', 'EMPTY FRAME'));
          galGrid.appendChild(slot);
        }
      }

      function openLightbox(photo, index) {
        lightPhoto = photo;
        lightIndex = index;
        lightOpen = true;
        const meta = photo.meta || {};
        lightImg.src = photo.url;
        lightIdx.textContent = 'FRAME ' + String(index + 1).padStart(2, '0') + ' / ' + String((MG.state.photos || []).length).padStart(2, '0');
        lightCap.textContent = [meta.place || '静海 · 前哨站', meta.time || '2087', meta.filter || '原始'].join('  ·  ');
        lightbox.hidden = false;
        lightbox.classList.add('is-open');
        lightClose.focus({ preventScroll: true });
      }
      function closeLightbox() {
        if (!lightOpen) return;
        lightOpen = false;
        lightbox.classList.remove('is-open');
        lightbox.hidden = true;
        lightPhoto = null;
        renderGallery();
      }
      function deleteLightboxPhoto() {
        if (!lightPhoto) return;
        const photos = MG.state.photos || [];
        const idx = photos.indexOf(lightPhoto);
        if (idx >= 0) photos.splice(idx, 1);
        closeLightbox();
      }
      lightClose.addEventListener('click', closeLightbox);
      lightDelete.addEventListener('click', deleteLightboxPhoto);
      lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });

      galEnterPhoto.addEventListener('click', () => {
        closeGallery();
        setPhotoMode(true);
      });

      function openGallery() {
        if (shown.gallery) return;
        closeAllExcept('gallery');
        shown.gallery = true;
        renderGallery();
        openEl(galEl, 60);
      }
      function closeGallery() {
        if (!shown.gallery) return;
        if (lightOpen) closeLightbox();
        shown.gallery = false;
        closeEl(galEl);
      }

      /* ---------------------------------------------------------------- */
      /* PHOTO MODE                                                        */
      /* ---------------------------------------------------------------- */
      const photoEl = el('section', 'ov ov-photo');
      photoEl.setAttribute('aria-label', '摄影模式');
      const photoTint = el('div', 'photo-tint');
      photoEl.appendChild(photoTint);
      const grid = el('div', 'ph-thirds');
      [1, 2].forEach((i) => grid.appendChild(el('span', 'v v' + i)));
      [1, 2].forEach((i) => grid.appendChild(el('span', 'h h' + i)));
      photoEl.appendChild(grid);
      photoEl.appendChild(corners());
      const phTop = el('div', 'ph-top');
      const phTopLeft = el('div', 'ph-top-left');
      phTopLeft.appendChild(el('i', 'ph-rec-dot'));
      phTopLeft.appendChild(el('span', 'ph-mode', '摄影模式 · PHOTO MODE'));
      phTop.appendChild(phTopLeft);
      const phTopRight = el('div', 'ph-top-right');
      const phFilterRead = el('span', 'ph-read', 'FILTER 原始');
      const phLensRead = el('span', 'ph-read ui-mono', '36 MM · F/2.8');
      const phFovRead = el('span', 'ph-read ui-mono', 'FOV 58°');
      phTopRight.appendChild(phFilterRead);
      phTopRight.appendChild(phLensRead);
      phTopRight.appendChild(phFovRead);
      phTop.appendChild(phTopRight);
      photoEl.appendChild(phTop);

      const phBottom = el('div', 'ph-bottom');
      const phControls = el('div', 'ph-controls');
      const phFilters = el('div', 'ph-filters');
      const FILTERS = [
        { id: 'raw', label: '原始', en: 'RAW' },
        { id: 'day', label: '月昼', en: 'SOLAR' },
        { id: 'cool', label: '冷调', en: 'EARTHLIGHT' },
        { id: 'film', label: '胶片', en: 'FILM' }
      ];
      let photoFilter = FILTERS[0];
      const filterBtns = FILTERS.map((f) => {
        const b = btn('ph-chip', '', '滤镜 ' + f.label);
        b.innerHTML = '<i></i><span>' + f.label + '</span><em>' + f.en + '</em>';
        b.classList.toggle('is-on', f.id === photoFilter.id);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          photoFilter = f;
          filterBtns.forEach((x) => x.classList.toggle('is-on', x === b));
          photoTint.className = 'photo-tint' + (f.id === 'raw' ? '' : ' is-' + f.id);
          phFilterRead.textContent = 'FILTER ' + f.label;
          photoMeta.filter = f.label;
          ctx.audio && ctx.audio.ui && ctx.audio.ui();
        });
        phFilters.appendChild(b);
        return b;
      });
      phControls.appendChild(phFilters);

      const phFov = el('div', 'ph-fov');
      phFov.appendChild(el('span', 'ph-fov-k', 'FOV'));
      const phFovInput = document.createElement('input');
      phFovInput.type = 'range';
      phFovInput.min = '45'; phFovInput.max = '75'; phFovInput.step = '1';
      phFovInput.value = String(MG.state.settings.fov != null ? MG.state.settings.fov : 58);
      phFovInput.setAttribute('aria-label', '摄影视野');
      const phFovVal = el('b', 'ph-fov-val ui-mono', '58°');
      phFovInput.addEventListener('input', () => {
        const v = Number(phFovInput.value);
        phFovInput.style.setProperty('--fill', Math.round(((v - 45) / 30) * 100) + '%');
        phFovVal.textContent = v + '°';
        phFovRead.textContent = 'FOV ' + v + '°';
        photoFov = v;
        photoMeta.focal = Math.round(2100 / v);
        photoMeta.fov = v;
        phLensRead.textContent = photoMeta.focal + ' MM · F/' + Number(photoMeta.aperture || 2.8).toFixed(1);
        if (ctx.camera && ctx.camera.isPerspectiveCamera) {
          ctx.camera.fov = v;
          ctx.camera.updateProjectionMatrix();
        }
        MG.events.emit('photo:fov', v);
      });
      phFov.appendChild(phFovInput);
      phFov.appendChild(phFovVal);
      phControls.appendChild(phFov);

      const shutter = btn('ph-shutter', '', '拍摄照片');
      shutter.innerHTML = '<i></i>';
      phControls.appendChild(shutter);
      phBottom.appendChild(phControls);
      const phHint = el('div', 'ph-hint');
      phHint.innerHTML = '<span class="keycap">P</span><span>退出摄影模式</span><span class="sep"></span><span class="keycap">ESC</span><span>关闭</span>';
      phBottom.appendChild(phHint);
      photoEl.appendChild(phBottom);
      const phFlash = el('div', 'ph-flash');
      photoEl.appendChild(phFlash);
      root.appendChild(photoEl);

      let captureFn = null;
      let photoFov = MG.state.settings.fov != null ? MG.state.settings.fov : 58;
      const photoMeta = {
        aperture: 2.8,
        focal: Math.round(2100 / (photoFov || 58)),
        filter: '原始',
        fov: photoFov
      };

      function syncPhotoChrome() {
        const m = photoMeta;
        phFilterRead.textContent = 'FILTER ' + (m.filter || '原始');
        phLensRead.textContent = (m.focal || 36) + ' MM · F/' + Number(m.aperture || 2.8).toFixed(1);
        phFovInput.value = String(photoFov);
        phFovInput.style.setProperty('--fill', Math.round(((photoFov - 45) / 30) * 100) + '%');
        phFovVal.textContent = Math.round(photoFov) + '°';
        phFovRead.textContent = 'FOV ' + Math.round(photoFov) + '°';
      }

      function setPhotoMode(on) {
        on = !!on;
        if (on === shown.photo) return;
        shown.photo = on;
        document.body.classList.toggle('is-photo', on);
        if (on) {
          closeAllExcept('photo');
          shown.photo = true;
          document.body.classList.add('is-photo');
          syncPhotoChrome();
          openEl(photoEl, 0);
          try { photoEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        } else {
          closeEl(photoEl, true);
          document.body.classList.remove('is-photo');
        }
      }
      function setPhotoMeta(meta) {
        if (!meta || typeof meta !== 'object') return;
        ['aperture', 'focal', 'filter', 'fov'].forEach((k) => {
          if (meta[k] != null) photoMeta[k] = meta[k];
        });
        if (meta.fov != null) photoFov = Number(meta.fov) || photoFov;
        if (meta.filter) {
          const hit = FILTERS.find((f) => f.label === meta.filter || f.id === meta.filter);
          if (hit) {
            photoFilter = hit;
            filterBtns.forEach((x, i) => x.classList.toggle('is-on', FILTERS[i] === hit));
            photoTint.className = 'photo-tint' + (hit.id === 'raw' ? '' : ' is-' + hit.id);
          }
        }
        syncPhotoChrome();
      }
      function onCapture(fn) { captureFn = typeof fn === 'function' ? fn : null; }

      function flashPhoto() {
        phFlash.classList.remove('is-on');
        void phFlash.offsetWidth;
        phFlash.classList.add('is-on');
        setTimeout(() => phFlash.classList.remove('is-on'), 380);
      }
      function doCapture() {
        flashPhoto();
        const meta = {
          filter: photoFilter.label,
          filterId: photoFilter.id,
          fov: Math.round(photoFov),
          focal: Math.round(2100 / (photoFov || 58)),
          aperture: Number(photoMeta.aperture || 2.8)
        };
        photoMeta.filter = meta.filter;
        photoMeta.focal = meta.focal;
        ctx.audio && ctx.audio.ui && ctx.audio.ui();
        try { MG.events.emit('photo:capture', meta); } catch (e) { /* ignore */ }
        if (captureFn) {
          try { captureFn(meta); } catch (e) { console.warn('[selene] capture callback failed', e); }
        }
      }
      shutter.addEventListener('click', (e) => { e.stopPropagation(); doCapture(); });
      [shutter, phFovInput].forEach((n) => {
        n.addEventListener('pointerdown', (e) => e.stopPropagation());
      });
      photoEl.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button, input, .ph-chip')) e.stopPropagation();
      });

      function hintControls(on) {
        hints = !!on;
        root.classList.toggle('is-no-hints', !hints);
      }

      /* ---------------------------------------------------------------- */
      /* FINALE                                                            */
      /* ---------------------------------------------------------------- */
      const finEl = el('section', 'ov ov-finale');
      finEl.setAttribute('aria-label', '终章');
      finEl.setAttribute('tabindex', '-1');
      finEl.appendChild(el('div', 'fin-backdrop'));
      const finStage = el('div', 'fin-stage');
      const finMark = el('div', 'fin-mark');
      finMark.innerHTML = 'SELENE-<i>Δ</i> · 终章';
      finStage.appendChild(finMark);
      const finLinesWrap = el('div', 'fin-lines');
      finStage.appendChild(finLinesWrap);
      const finCounter = el('div', 'fin-counter ui-mono', '');
      finStage.appendChild(finCounter);
      const finEnd = el('div', 'fin-end');
      finEnd.appendChild(eyebrow('MARE TRANQUILLITATIS · 2087'));
      finEnd.appendChild(el('h2', 'fin-end-title', '静海 · 2087'));
      finEnd.appendChild(el('p', 'fin-end-sub', '任务完成 · 感谢探索'));
      const finBtn = btn('ov-btn primary', '', '继续漫游');
      finBtn.innerHTML = '<span>继续漫游</span><i class="arr">→</i>';
      finEnd.appendChild(finBtn);
      finEnd.appendChild(el('p', 'fin-end-credit', 'SELENE-Δ OUTPOST COMMAND · 深空拓殖署'));
      finStage.appendChild(finEnd);
      finEl.appendChild(finStage);
      const finSkipHint = el('div', 'fin-skip ui-mono', 'CLICK / ESC 跳过');
      finEl.appendChild(finSkipHint);
      root.appendChild(finEl);

      // Panels hold no hit area until opened.
      Array.prototype.forEach.call(root.children, (n) => {
        if (n.classList && n.classList.contains('ov')) n.hidden = true;
      });

      let finLines = [];
      let finOnEnd = null;
      let finTimers = [];
      let finEndShown = false;
      let finPrevLetterbox = 0;
      let finEndCalled = false;

      function clearFinTimers() {
        finTimers.forEach((t) => clearTimeout(t));
        finTimers = [];
      }
      function finResetLines() {
        finLinesWrap.textContent = '';
        finLines = [];
        finCounter.textContent = '';
      }
      function showFinale(lines, opts) {
        closeAllExcept('finale');
        finPrevLetterbox = letterbox;
        finEndCalled = false;
        finEndShown = false;
        finOnEnd = opts && typeof opts.onEnd === 'function' ? opts.onEnd : null;
        const arr = (Array.isArray(lines) && lines.length ? lines : ((MG.data && MG.data.finale) || []))
          .filter((l) => typeof l === 'string' && l);
        finResetLines();
        arr.forEach((text, i) => {
          const p = el('p', 'fin-line', text);
          p.dataset.i = String(i);
          finLinesWrap.appendChild(p);
          finLines.push(p);
        });
        finCounter.textContent = finLines.length ? '01 / ' + String(finLines.length).padStart(2, '0') : '';
        shown.finale = true;
        finEl.hidden = false;
        finEl.classList.remove('is-end', 'is-closing');
        finEl.classList.add('is-open');
        setLetterbox(0.12);
        document.body.classList.add('is-cinematic');
        syncLive();
        clearFinTimers();
        if (!finLines.length) { showFinEnd(); return; }
        const step = (i) => {
          if (!shown.finale || finEndShown) return;
          finLines.forEach((p, k) => {
            p.classList.toggle('is-on', k === i);
            if (k < i) p.classList.add('is-out');
          });
          finCounter.textContent = String(i + 1).padStart(2, '0') + ' / ' + String(finLines.length).padStart(2, '0');
          if (i + 1 < finLines.length) {
            finTimers.push(setTimeout(() => {
              if (!shown.finale || finEndShown) return;
              finLines[i].classList.remove('is-on');
              finLines[i].classList.add('is-out');
            }, 3200));
            finTimers.push(setTimeout(() => step(i + 1), 4000));
          } else {
            finTimers.push(setTimeout(() => { if (shown.finale) showFinEnd(); }, 4000));
          }
        };
        finTimers.push(setTimeout(() => step(0), 650));
      }
      function showFinEnd() {
        if (finEndShown) return;
        finEndShown = true;
        clearFinTimers();
        finLines.forEach((p) => { p.classList.remove('is-on'); p.classList.add('is-out'); });
        finEl.classList.add('is-end');
        finSkipHint.textContent = 'ESC / 点击继续';
        finBtn.focus({ preventScroll: true });
      }
      function finishFinale() {
        if (!shown.finale) return;
        clearFinTimers();
        shown.finale = false;
        finEl.classList.remove('is-open');
        finEl.hidden = true;
        setLetterbox(finPrevLetterbox);
        if (!cinematic) document.body.classList.remove('is-cinematic');
        finEndShown = false;
        finEl.classList.remove('is-end');
        syncLive();
        const cb = finOnEnd;
        finOnEnd = null;
        if (cb && !finEndCalled) {
          finEndCalled = true;
          try { cb(); } catch (e) { console.warn('[selene] finale callback failed', e); }
        }
      }
      finBtn.addEventListener('click', (e) => { e.stopPropagation(); finishFinale(); });
      finEl.addEventListener('click', (e) => {
        if (!shown.finale || e.target.closest('button')) return;
        if (!finEndShown) showFinEnd();
      });

      /* ---------------------------------------------------------------- */
      /* LETTERBOX + CINEMATIC                                             */
      /* ---------------------------------------------------------------- */
      function setLetterbox(k) {
        letterbox = clamp(k || 0, 0, 0.4);
        const post = MG.systems.post;
        const postLive = !!(post && post.setLetterbox && post.ready);
        // If the render pipeline can letterbox itself, don't double-stack CSS bars.
        const cssK = postLive ? 0 : letterbox;
        root.style.setProperty('--ov-cine', (cssK * 50).toFixed(3) + 'vh');
        cine.classList.toggle('is-on', cssK > 0.001);
        cine.setAttribute('aria-hidden', cssK > 0.001 ? 'false' : 'true');
        if (postLive) {
          try { post.setLetterbox(letterbox); } catch (e) { /* ignore */ }
        }
      }
      function startCinematic() {
        cinematic = true;
        document.body.classList.add('is-cinematic');
        setLetterbox(0.12);
      }
      function endCinematic() {
        cinematic = false;
        document.body.classList.remove('is-cinematic');
        setLetterbox(0);
      }

      /* ---------------------------------------------------------------- */
      /* GLOBAL KEYS + ACCESSIBILITY                                       */
      /* ---------------------------------------------------------------- */
      function topOpenEl() {
        if (shown.finale) return finEl;
        if (shown.intro) return introEl;
        if (shown.gallery) return galEl;
        if (shown.settings) return setEl;
        if (shown.archive) return archEl;
        if (shown.map) return mapEl;
        if (shown.photo) return photoEl;
        if (shown.boot) return bootEl;
        return null;
      }
      function isTyping(e) {
        const t = e.target;
        if (!t) return false;
        if (t.tagName === 'INPUT') return t.type !== 'range';
        return t.tagName === 'TEXTAREA' || t.isContentEditable === true;
      }
      function cycleFocus(e) {
        const top = topOpenEl();
        if (!top) return;
        const nodes = Array.prototype.slice.call(
          top.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex="0"]')
        ).filter((n) => !n.hidden && n.offsetParent !== null);
        if (!nodes.length) return;
        const idx = nodes.indexOf(document.activeElement);
        const dir = e.shiftKey ? -1 : 1;
        const next = nodes[(idx + dir + nodes.length) % nodes.length] || nodes[0];
        next.focus({ preventScroll: false });
        e.preventDefault();
      }
      function moveArchiveSel(dir) {
        const arr = Array.prototype.slice.call(archRows.querySelectorAll('.arch-row'));
        if (!arr.length) return;
        if (archTab === 'entries') {
          const idx = arr.findIndex((n) => n.dataset.id === archSelId);
          const next = arr[clamp(idx + dir, 0, arr.length - 1)];
          if (next && next.dataset.id) selectArchive(next.dataset.id, true);
        } else {
          const idx = Math.max(0, archLogs.findIndex((l) => l.id === archLogId));
          const next = archLogs[clamp(idx + dir, 0, archLogs.length - 1)];
          if (next) selectArchive(next.id, true);
        }
      }
      function adjustRange(input, delta) {
        const min = Number(input.min), max = Number(input.max), step = Number(input.step) || 1;
        const v = clamp(Number(input.value) + delta * step, min, max);
        input.value = String(v);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      function onKey(e) {
        const code = e.code;
        if (!anyOpen()) return;
        if (isTyping(e)) return;

        if (code === 'Tab') { cycleFocus(e); return; }

        if (code === 'Escape') {
          if (shown.finale) {
            if (!finEndShown) showFinEnd(); else finishFinale();
            e.preventDefault();
            return;
          }
          if (shown.gallery && lightOpen) { closeLightbox(); e.preventDefault(); return; }
          if (shown.intro) return; // intro is dismissed by starting, not Esc
          if (shown.boot) return;
          if (shown.photo) { setPhotoMode(false); e.preventDefault(); return; }
          if (anyOpen()) { e.preventDefault(); closeTop(); }
          return;
        }

        if (shown.intro && (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')) {
          e.preventDefault();
          requestStart();
          return;
        }

        if (shown.settings || shown.photo) {
          const ae = document.activeElement;
          if (ae && ae.tagName === 'INPUT' && ae.type === 'range') {
            if (code === 'ArrowLeft' || code === 'ArrowDown') { adjustRange(ae, -1); e.preventDefault(); return; }
            if (code === 'ArrowRight' || code === 'ArrowUp') { adjustRange(ae, 1); e.preventDefault(); return; }
          }
        }

        if (shown.map) {
          if (code === 'KeyM') { closeMap(); e.preventDefault(); return; }
          if (code === 'Equal' || code === 'NumpadAdd') { mapView.zoom = clamp(mapView.zoom + 0.15, 1.5, 3); renderMapAll(); e.preventDefault(); return; }
          if (code === 'Minus' || code === 'NumpadSubtract') { mapView.zoom = clamp(mapView.zoom - 0.15, 1.5, 3); renderMapAll(); e.preventDefault(); return; }
          if (code.indexOf('Arrow') === 0) {
            const m = mapMetrics();
            const d = Math.max(12, mapSize * 0.06);
            if (code === 'ArrowLeft') mapView.panX += d;
            if (code === 'ArrowRight') mapView.panX -= d;
            if (code === 'ArrowUp') mapView.panY += d;
            if (code === 'ArrowDown') mapView.panY -= d;
            renderMapAll();
            e.preventDefault();
            return;
          }
          if (code === 'Enter' || code === 'NumpadEnter') {
            const m = mapMetrics();
            setMapWaypoint((mapSize / 2 - m.cx) / m.scale, (mapSize / 2 - m.cy) / m.scale, null, {});
            e.preventDefault();
            return;
          }
        }

        if (shown.archive && (code === 'ArrowDown' || code === 'ArrowUp' || code === 'Home' || code === 'End')) {
          if (code === 'ArrowDown') moveArchiveSel(1);
          else if (code === 'ArrowUp') moveArchiveSel(-1);
          else {
            const sel = archRows.querySelector('.arch-row');
            if (sel) {
              if (archTab === 'entries') selectArchive(sel.dataset.id, true);
            }
          }
          e.preventDefault();
          return;
        }

        if (shown.gallery && !lightOpen && (code === 'Enter' || code === 'Space')) {
          const first = galGrid.querySelector('.shot');
          if (first && document.activeElement === galEl) { first.click(); e.preventDefault(); }
        }
      }
      window.addEventListener('keydown', onKey, { passive: false });

      function onResize() {
        if (!shown.map) return;
        if (layoutMap()) renderMapAll();
      }
      window.addEventListener('resize', onResize);

      /* ---------------------------------------------------------------- */
      /* PUBLIC API                                                        */
      /* ---------------------------------------------------------------- */
      function anyOpen() {
        return shown.boot || shown.intro || shown.map || shown.archive || shown.settings ||
          shown.gallery || shown.photo || shown.finale;
      }
      function closeTop() {
        if (shown.boot) { finishBoot(); return; }
        if (shown.finale) { finishFinale(); return; }
        if (shown.settings) { closeSettings(); return; }
        if (shown.archive) { closeArchive(); return; }
        if (shown.gallery) { closeGallery(); return; }
        if (shown.map) { closeMap(); return; }
        if (shown.photo) { setPhotoMode(false); return; }
        if (shown.intro) { requestStart(); return; }
      }
      function isMapOpen() { return shown.map; }
      function isArchiveOpen() { return shown.archive; }
      function isSettingsOpen() { return shown.settings; }
      function isGalleryOpen() { return shown.gallery; }
      function isPhotoMode() { return shown.photo; }
      function isFinaleOpen() { return shown.finale; }
      function isIntroOpen() { return shown.intro; }
      function isCinematic() { return cinematic; }
      function addPhoto(dataUrl, meta) {
        const ok = MG.addPhoto(dataUrl, meta);
        if (shown.gallery) renderGallery();
        return ok;
      }
      function receiveCapture(dataUrl, meta) { return addPhoto(dataUrl, meta); }

      hintControls(MG.state.settings.showHints !== false);

      return {
        showBoot, setBootProgress, finishBoot,
        showIntro, isIntroOpen, onStartRequested, closeIntro,
        startCinematic, endCinematic, isCinematic,
        openMap, closeMap, toggleMap, isMapOpen,
        openArchive, closeArchive, isArchiveOpen,
        openSettings, closeSettings, isSettingsOpen,
        openGallery, addPhoto, isGalleryOpen,
        setPhotoMode, isPhotoMode, setPhotoMeta, onCapture, receiveCapture,
        showFinale, isFinaleOpen,
        setLetterbox, anyOpen, closeTop,
        hintControls
      };
    }
  };
})();

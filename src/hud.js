/*
 * SELENE-Δ · 月面前哨 — HUD
 * Mission-console glass: radar, compass, status, telemetry, discovery, world-space
 * target brackets, scan UI, prompts, toasts, subtitles, location banner, touch controls.
 * Classic script. Registers MG.systems.hud. No imports/exports.
 */
(function () {
  'use strict';
  const MG = window.MG;
  if (!MG) return;
  const U = MG.U;
  const THREE = MG.THREE;
  const TAU = Math.PI * 2;
  const clamp = U.clamp;
  const reduced = !!(MG.env && MG.env.reducedMotion);

  const COL = {
    cyan: '#7cf7e6', cyanHot: '#ccfff8', paper: '#e8f4f0', muted: '#94aaa7',
    amber: '#ffb26b', alert: '#ff6b5e', violet: '#b79bff', orange: '#ff6a2b'
  };

  const ICON = {
    map: '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/><path d="M9 4v16M4 12h16"/></svg>',
    archive: '<svg viewBox="0 0 24 24"><path d="M7 3h10v18H7z"/><path d="M10 8h4.5M10 12h4.5M10 16h3"/></svg>',
    photo: '<svg viewBox="0 0 24 24"><path d="M3 7.5h18v10H3z"/><circle cx="12" cy="12.5" r="3"/></svg>',
    sound: '<svg viewBox="0 0 24 24"><path d="M4 9.6h3.4L12 5v14l-4.6-4.6H4z"/><path d="M15.8 9.8c1.6 1.3 1.6 3.3 0 4.6"/></svg>',
    scan: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="6.4"/></svg>',
    bolt: '<svg viewBox="0 0 24 24"><path d="M13.2 3 7 13.4h4.2L9.6 21l7-11h-4.3z"/></svg>',
    brake: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.2"/><path d="M12 4.8v14.4M4.8 12h14.4"/></svg>'
  };

  const make = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  const setText = (node, v) => {
    if (!node) return;
    v = String(v);
    if (node.__txt !== v) { node.__txt = v; node.textContent = v; }
  };
  const setStyle = (node, prop, v) => {
    if (!node) return;
    const key = '__s_' + prop;
    if (node[key] === v) return;
    node[key] = v;
    node.style[prop] = v;
  };
  const setClass = (node, cls, on) => { if (node) node.classList.toggle(cls, !!on); };
  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };
  const fmtGroup = (v) => {
    v = Math.max(0, Math.round(v || 0));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  };
  const degOf = (rad) => {
    let d = (rad * 180) / Math.PI;
    d = ((d % 360) + 360) % 360;
    return d;
  };
  /* World bearings: north is -Z and east is +X (matches the lore and the holo map,
     which draws north-up). Rover forward is (sin h, cos h), so its bearing — 0 at
     north, 90 at east, clockwise — is atan2(fx, -fz) = PI - h. */
  const bearingOf = (heading) => {
    let b = Math.PI - heading;
    b = ((b % TAU) + TAU) % TAU;
    return b;
  };
  const normAngle = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;

  MG.systems = MG.systems || {};

  MG.systems.hud = {
    create(ctx) {
      ctx = ctx || {};
      const S = {
        vw: window.innerWidth || 1440,
        vh: window.innerHeight || 900,
        mobile: (window.innerWidth || 1440) < 760,
        t: 0,
        heading: 0,
        headingTarget: 0,
        headingInit: false,
        tel: { speed: 0, gear: 'D', battery: 0.72, odometer: 0, throttle: 0, boost: 0.6, pitch: 0, roll: 0, wheels: [] },
        radar: { rover: { x: 0, z: 0, heading: 0 }, waypoint: null, entities: [], range: 320 },
        targets: [],
        pool: [],
        scan: { active: false, progress: 0, label: '', target: null },
        scanPos: { x: -9999, y: -9999 },
        scanBucket: -1,
        discovery: { pct: 0, scans: 0, scansTotal: 15, shards: 0, shardsTotal: 12, relays: 0, relaysTotal: 3 },
        ringCur: 0,
        signal: 1,
        paused: false,
        touch: false,
        flash: 0,
        flashKind: 'white',
        sweep: 0,
        lastRadar: -1,
        lastCompass: -1,
        lastClock: -1,
        clockText: '',
        subQ: [],
        subBusy: false,
        toastTimers: new Map(),
        bannerTimer: 0,
        _pv: new THREE.Vector3(),
        _pc: new THREE.Vector3()
      };

      /* ================================================================ */
      /* Root + static layers                                             */
      /* ================================================================ */
      let root = document.getElementById('hud');
      if (!root) {
        root = document.createElement('div');
        root.id = 'hud';
        (document.getElementById('app') || document.body).appendChild(root);
      }
      root.classList.add('hud-root');
      root.setAttribute('aria-label', 'SELENE-Δ 驾驶与任务界面');

      const scanlines = make('div', 'hud-scanlines', root);
      scanlines.setAttribute('aria-hidden', 'true');
      const flashEl = make('div', 'hud-flash', root);
      flashEl.setAttribute('aria-hidden', 'true');

      /* ================================================================ */
      /* 1 · Radar                                                        */
      /* ================================================================ */
      const tl = make('div', 'hud-corner hud-corner--tl', root);
      const radar = make('section', 'hud-radar', tl);
      radar.setAttribute('aria-label', '雷达 · LRR-9');
      const rHead = make('div', 'hud-radar-head', radar);
      make('span', 'hud-eyebrow', rHead, 'RADAR · LRR-9');
      const rangeEl = make('span', 'hud-radar-range', rHead, '');
      rangeEl.innerHTML = '<span>RNG</span><b>320 m</b>';
      const rDisc = make('div', 'hud-radar-disc', radar);
      const radarCanvas = make('canvas', 'hud-radar-canvas', rDisc);
      radarCanvas.setAttribute('aria-hidden', 'true');
      const rFoot = make('div', 'hud-radar-foot', radar);
      const coordEl = make('span', 'hud-radar-coord hud-mono', rFoot, 'X +000.0 · Z +000.0');
      const rHdg = make('span', 'hud-radar-hdg hud-mono', rFoot, '000°');

      /* ================================================================ */
      /* 2 · Compass strip                                                */
      /* ================================================================ */
      const compass = make('section', 'hud-compass', root);
      compass.setAttribute('aria-label', '罗盘');
      const compassCanvas = make('canvas', 'hud-compass-canvas', compass);
      compassCanvas.setAttribute('aria-hidden', 'true');
      const cRead = make('div', 'hud-compass-read', compass);
      const degEl = make('span', 'hud-compass-deg hud-mono', cRead, '047°');
      const sunMeta = make('span', 'hud-compass-meta', cRead);
      make('span', 'hud-eyebrow', sunMeta, 'SUN EL');
      const sunVal = make('b', 'hud-mono', sunMeta, '+20°');
      const tMeta = make('span', 'hud-compass-meta', cRead);
      make('span', 'hud-eyebrow', tMeta, 'T+');
      const tVal = make('b', 'hud-mono', tMeta, '00:00');

      /* ================================================================ */
      /* 3 · Status                                                       */
      /* ================================================================ */
      const status = make('section', 'hud-status hud-panel', root);
      status.setAttribute('aria-label', '任务状态');
      const stHead = make('div', 'hud-status-head', status);
      const brand = make('div', 'hud-brand', stHead);
      brand.innerHTML = '云速科技 <em>·</em> SELENE-<i>Δ</i>';
      const live = make('div', 'hud-status-live', stHead);
      make('i', 'hud-dot is-cyan', live);
      make('span', 'hud-eyebrow', live, 'LIVE');
      const clockRow = make('div', 'hud-status-clock', status);
      const clockMain = make('div', 'hud-clock', clockRow);
      clockMain.innerHTML = '2087 <span class="hud-clock-sep">·</span> 月昼 <b>114</b>';
      make('div', 'hud-clock-sub hud-eyebrow', clockRow, 'MARE TRANQUILLITATIS');
      const sigRow = make('div', 'hud-signal', status);
      make('span', 'hud-eyebrow', sigRow, 'SIGNAL');
      const sigBars = make('div', 'hud-signal-bars', sigRow);
      const sigSegs = [];
      for (let i = 0; i < 5; i++) sigSegs.push(make('i', 'hud-sig-seg', sigBars));
      const sigVal = make('span', 'hud-signal-val hud-mono', sigRow, '84');

      const brandFoot = make('div', 'hud-brand-foot', status);
      brandFoot.innerHTML = '云速科技 · 业务微信 <b>chy455483500</b>';
      const btnRow = make('div', 'hud-status-btns', status);
      const mkBtn = (parent, ui, label, key, icon, aria, wide) => {
        const b = make('button', 'hud-btn' + (wide ? ' hud-btn--wide' : ''), parent);
        b.type = 'button';
        b.dataset.ui = ui;
        b.setAttribute('aria-label', aria);
        b.title = aria;
        const ic = make('span', 'hud-btn-ic', b);
        ic.innerHTML = icon;
        const body = make('span', 'hud-btn-body', b);
        make('span', 'hud-btn-label', body, label);
        if (key) make('kbd', 'hud-btn-key', body, key);
        return b;
      };
      const bMap = mkBtn(btnRow, 'map', '地图', 'M', ICON.map, '打开全息地图 (M)');
      const bArchive = mkBtn(btnRow, 'archive', '档案', 'TAB', ICON.archive, '打开任务档案 (TAB)');
      const bPhoto = mkBtn(btnRow, 'photo', '摄影', 'P', ICON.photo, '进入摄影模式 (P)');
      const bSound = mkBtn(btnRow, 'sound', '声音', '', ICON.sound, '切换界面音效');
      bSound.setAttribute('aria-pressed', 'false');

      /* ================================================================ */
      /* 4 · Telemetry                                                    */
      /* ================================================================ */
      const tel = make('section', 'hud-tel hud-panel', root);
      tel.setAttribute('aria-label', '车辆遥测');
      const telHead = make('div', 'hud-tel-head', tel);
      const telTitle = make('div', 'hud-tel-title', telHead);
      make('span', 'hud-eyebrow', telTitle, 'SELENE-Δ · ROVER 07');
      make('span', 'hud-tel-sub', telTitle, '月兔七号 · 六轮巡视车');
      const telState = make('div', 'hud-tel-state', telHead);
      make('i', 'hud-dot is-cyan hud-blink', telState);
      make('span', 'hud-eyebrow', telState, 'DRIVE');
      const telMain = make('div', 'hud-tel-main', tel);
      const speedWrap = make('div', 'hud-speed', telMain);
      const speedEl = make('span', 'hud-speed-num', speedWrap, '0.0');
      make('span', 'hud-speed-unit hud-eyebrow', speedWrap, 'KM/H');
      const gearWrap = make('div', 'hud-gear', telMain);
      make('span', 'hud-eyebrow', gearWrap, 'GEAR');
      const gearEl = make('span', 'hud-gear-val hud-mono', gearWrap, 'D');
      make('div', 'hud-hair', tel);
      const batWrap = make('div', 'hud-meter', tel);
      const batHead = make('div', 'hud-meter-head', batWrap);
      make('span', 'hud-eyebrow', batHead, 'BATTERY · 同位素电池');
      const batVal = make('span', 'hud-meter-val hud-mono', batHead, '72%');
      const batBar = make('div', 'hud-bar hud-bar--bat', batWrap);
      const batFill = make('i', '', batBar);
      const telGrid = make('div', 'hud-tel-grid', tel);
      const odoCell = make('div', 'hud-cell', telGrid);
      make('span', 'hud-eyebrow', odoCell, 'ODOMETER');
      const odoVal = make('span', 'hud-cell-val hud-mono', odoCell);
      const hdgCell = make('div', 'hud-cell', telGrid);
      make('span', 'hud-eyebrow', hdgCell, 'HEADING');
      const hdgVal = make('span', 'hud-cell-val hud-mono', hdgCell);
      const telLower = make('div', 'hud-tel-lower', tel);
      const att = make('div', 'hud-att', telLower);
      att.setAttribute('aria-hidden', 'true');
      const attHorizon = make('div', 'hud-att-horizon', att);
      make('span', 'hud-att-reticle', att);
      const attLabel = make('div', 'hud-att-label hud-eyebrow', telLower);
      attLabel.innerHTML = 'ATT <b class="hud-mono">P+0.0°</b> / <b class="hud-mono">R+0.0°</b>';
      const wheelWrap = make('div', 'hud-wheels', telLower);
      make('span', 'hud-eyebrow', wheelWrap, 'WHEEL LOAD');
      const wheelBars = make('div', 'hud-wheelbars', wheelWrap);
      const wheelFills = [];
      for (let i = 0; i < 6; i++) {
        const col = make('div', 'hud-wheel', wheelBars);
        wheelFills.push(make('i', '', col));
      }
      const boostWrap = make('div', 'hud-meter hud-meter--boost', tel);
      const boostHead = make('div', 'hud-meter-head', boostWrap);
      make('span', 'hud-eyebrow', boostHead, 'BOOST · 推进余量');
      const boostVal = make('span', 'hud-meter-val hud-mono', boostHead, '64%');
      const boostBar = make('div', 'hud-bar hud-bar--boost', boostWrap);
      const boostFill = make('i', '', boostBar);
      const namePlate = make('div', 'hud-nameplate', tel);
      namePlate.innerHTML = '<span>SELENE-Δ</span> ROVER 07 <span class="hud-name-sep">·</span> 月兔七号';

      /* ================================================================ */
      /* 5 · Discovery                                                    */
      /* ================================================================ */
      const disc = make('section', 'hud-disc hud-panel', root);
      disc.setAttribute('aria-label', '探索成果');
      const discHead = make('div', 'hud-disc-head', disc);
      make('span', 'hud-eyebrow', discHead, 'DISCOVERY · 探索');
      make('i', 'hud-dot is-amber', discHead);
      const discBody = make('div', 'hud-disc-body', disc);
      const ring = make('div', 'hud-ring', discBody);
      ring.innerHTML =
        '<svg viewBox="0 0 120 120" aria-hidden="true">' +
        '<circle class="hud-ring-track" cx="60" cy="60" r="52"></circle>' +
        '<circle class="hud-ring-ticks" cx="60" cy="60" r="57"></circle>' +
        '<circle class="hud-ring-fill" cx="60" cy="60" r="52"></circle>' +
        '</svg>';
      const ringFill = ring.querySelector('.hud-ring-fill');
      const ringCenter = make('div', 'hud-ring-center', ring);
      const pctEl = make('span', 'hud-ring-pct hud-mono', ringCenter, '0%');
      make('span', 'hud-ring-label', ringCenter, '探索度');
      const discStats = make('div', 'hud-disc-stats', discBody);
      const statScan = make('div', 'hud-stat', discStats);
      make('span', 'hud-stat-label', statScan).innerHTML = '扫描<em>SCANS</em>';
      const statScanVal = make('b', 'hud-stat-val hud-mono', statScan, '0<small>/15</small>');
      const statShard = make('div', 'hud-stat', discStats);
      make('span', 'hud-stat-label', statShard).innerHTML = '棱镜<em>PRISMS</em>';
      const statShardVal = make('b', 'hud-stat-val hud-mono', statShard, '0<small>/12</small>');
      const statRelay = make('div', 'hud-stat hud-stat--relay', discStats);
      make('span', 'hud-stat-label', statRelay).innerHTML = '中继<em>RELAYS</em>';
      const relayPips = make('span', 'hud-relay-pips', statRelay);
      const relayPipsEls = [];
      for (let i = 0; i < 3; i++) relayPipsEls.push(make('i', 'hud-relay-pip', relayPips));
      const statRelayVal = make('b', 'hud-stat-val hud-mono', statRelay, '0<small>/3</small>');
      const bArchive2 = mkBtn(disc, 'archive', '档案 ARCHIVE', 'TAB', ICON.archive, '打开任务档案 (TAB)', true);

      /* ================================================================ */
      /* 6 · Reticle, targets, scan, prompt                               */
      /* ================================================================ */
      const reticle = make('div', 'hud-reticle', root);
      reticle.setAttribute('aria-hidden', 'true');
      reticle.innerHTML =
        '<i class="hud-ret-dot"></i>' +
        '<span class="hud-ret-c hud-ret-c--tl"></span><span class="hud-ret-c hud-ret-c--tr"></span>' +
        '<span class="hud-ret-c hud-ret-c--bl"></span><span class="hud-ret-c hud-ret-c--br"></span>';
      const targetsWrap = make('div', 'hud-targets', root);
      targetsWrap.setAttribute('aria-hidden', 'true');
      const targetPool = [];
      for (let i = 0; i < 12; i++) {
        const el = make('div', 'hud-target', targetsWrap);
        const frame = make('div', 'hud-target-frame', el);
        ['tl', 'tr', 'bl', 'br'].forEach((k) => make('span', 'hud-target-c hud-target-c--' + k, frame));
        const arrow = make('span', 'hud-target-arrow', el);
        arrow.innerHTML = '<i></i>';
        const chip = make('div', 'hud-target-chip', el);
        const lab = make('span', 'hud-target-label', chip, '');
        const dist = make('span', 'hud-target-dist hud-mono', chip, '');
        const check = make('span', 'hud-target-check', chip, '✓');
        targetPool.push({
          el, frame, arrow, chip, lab, dist, check,
          size: 48, cls: '', alpha: -1, x: null, y: null, txt: '', dtxt: '', chipOn: false
        });
      }

      const scan = make('div', 'hud-scan', root);
      scan.innerHTML =
        '<div class="hud-scan-ringwrap">' +
        '<svg class="hud-scan-svg" viewBox="0 0 176 176" aria-hidden="true">' +
        '<circle class="hud-scan-track" cx="88" cy="88" r="76"></circle>' +
        '<circle class="hud-scan-ticks" cx="88" cy="88" r="82"></circle>' +
        '<circle class="hud-scan-fill" cx="88" cy="88" r="76"></circle>' +
        '</svg>' +
        '<div class="hud-scan-veil"><i class="hud-scan-sweep"></i></div>' +
        '<div class="hud-scan-pct hud-mono">0%</div>' +
        '</div>' +
        '<div class="hud-scan-head">' +
        '<span class="hud-eyebrow hud-scan-eyebrow">SCANNING · 扫描中</span>' +
        '<span class="hud-scan-label"></span>' +
        '</div>' +
        '<div class="hud-scan-data">' +
        '<span class="hud-scan-line"></span><span class="hud-scan-line"></span><span class="hud-scan-line"></span>' +
        '</div>';
      const scanWrap = scan.querySelector('.hud-scan-ringwrap');
      const scanFillEl = scan.querySelector('.hud-scan-fill');
      const scanLabelEl = scan.querySelector('.hud-scan-label');
      const scanPctEl = scan.querySelector('.hud-scan-pct');
      const scanLines = scan.querySelectorAll('.hud-scan-line');
      const SCAN_R = 76, SCAN_C = TAU * SCAN_R;

      const prompt = make('div', 'hud-prompt', root);
      const promptKey = make('kbd', 'hud-prompt-key', prompt, 'E');
      const promptText = make('span', 'hud-prompt-text', prompt, '');

      /* ================================================================ */
      /* 7 · Toasts / subtitle / banner / pause / touch                   */
      /* ================================================================ */
      const toastWrap = make('div', 'hud-toasts', root);
      toastWrap.setAttribute('aria-live', 'polite');
      toastWrap.setAttribute('aria-atomic', 'false');

      const sub = make('div', 'hud-sub', root);
      sub.setAttribute('aria-live', 'polite');
      const subSpeaker = make('span', 'hud-sub-speaker', sub, '');
      const subText = make('span', 'hud-sub-text', sub, '');

      const bannerEl = make('div', 'hud-banner', root);
      bannerEl.innerHTML =
        '<div class="hud-banner-rule"></div>' +
        '<div class="hud-banner-eyebrow hud-eyebrow"></div>' +
        '<div class="hud-banner-title"></div>' +
        '<div class="hud-banner-sub"></div>' +
        '<div class="hud-banner-rule"></div>';
      const bannerEyebrow = bannerEl.querySelector('.hud-banner-eyebrow');
      const bannerTitle = bannerEl.querySelector('.hud-banner-title');
      const bannerSub = bannerEl.querySelector('.hud-banner-sub');

      const pauseChip = make('div', 'hud-pause', root);
      pauseChip.innerHTML = '<i class="hud-dot is-amber"></i><span>已暂停</span><em>PAUSED</em>';

      let touchWrap = null, joy = null, joyKnob = null, joyIdle = 0;

      /* ================================================================ */
      /* Canvas setup                                                     */
      /* ================================================================ */
      const rctx = radarCanvas.getContext('2d');
      const cctx = compassCanvas.getContext('2d');
      const DPR = 2;
      let discSize = 210, range = 320;
      let fogCanvas = null, lastFogPct = -1;

      const L = (MG.CONFIG && MG.CONFIG.layout) || { relays: [], shards: [] };
      const relaysLayout = L.relays || [];
      const shardsLayout = L.shards || [];
      const obeliskPos = L.obelisk || { x: 0, z: 0 };
      const sunDir = MG.CONFIG && MG.CONFIG.sunDir;
      const sunEl = sunDir ? Math.round(Math.asin(clamp(sunDir.y, -1, 1)) * 180 / Math.PI) : 20;
      if (sunVal) sunVal.textContent = (sunEl >= 0 ? '+' : '−') + Math.abs(sunEl) + '°';

      function sizeCanvases() {
        discSize = S.mobile ? 132 : 210;
        radarCanvas.width = Math.round(discSize * DPR);
        radarCanvas.height = Math.round(discSize * DPR);
        radarCanvas.style.width = discSize + 'px';
        radarCanvas.style.height = discSize + 'px';
        const cw = S.mobile ? 300 : 420;
        compassCanvas.width = Math.round(cw * DPR);
        compassCanvas.height = Math.round(44 * DPR);
        compassCanvas.style.width = cw + 'px';
        compassCanvas.style.height = '44px';
        S.cw = cw;
      }
      sizeCanvases();

      /* ================================================================ */
      /* Radar rendering                                                  */
      /* ================================================================ */
      function ensureFog() {
        const ex = MG.explore;
        if (!ex || !ex.cells) return null;
        const pct = ex.pct();
        if (pct === lastFogPct && fogCanvas) return fogCanvas;
        lastFogPct = pct;
        const sz = ex.size || 64;
        if (!fogCanvas) fogCanvas = document.createElement('canvas');
        fogCanvas.width = sz; fogCanvas.height = sz;
        const fg = fogCanvas.getContext('2d');
        fg.clearRect(0, 0, sz, sz);
        fg.fillStyle = 'rgba(2,5,9,0.94)';
        for (let z = 0; z < sz; z++) {
          for (let x = 0; x < sz; x++) {
            if (!ex.cells[z * sz + x]) fg.fillRect(x, z, 1, 1);
          }
        }
        return fogCanvas;
      }

      function drawRadar() {
        const g = rctx;
        if (!g) return;
        const D = discSize;
        const C = D / 2;
        const u = D / 210;
        const R = C - 8 * u;
        const rover = S.radar.rover || { x: 0, z: 0, heading: S.heading };
        range = S.radar.range || 320;
        const B0 = bearingOf(S.heading);   // rover bearing, radar is heading-up
        const k = R / range;

        g.setTransform(DPR, 0, 0, DPR, 0, 0);
        g.clearRect(0, 0, D, D);
        g.save();
        g.beginPath(); g.arc(C, C, R, 0, TAU); g.clip();

        const bg = g.createRadialGradient(C, C, 6 * u, C, C, R);
        bg.addColorStop(0, 'rgba(10,19,24,0.92)');
        bg.addColorStop(0.72, 'rgba(5,11,16,0.9)');
        bg.addColorStop(1, 'rgba(2,5,9,0.94)');
        g.fillStyle = bg;
        g.fillRect(0, 0, D, D);

        const map = MG.world && MG.world.minimap;
        const fog = ensureFog();
        if (map) {
          g.save();
          g.translate(C, C);
          /* north-up raster (x = east, y = south) rotated so the rover's bearing
             points up. No vertical flip: canvas +y already equals world +z. */
          g.rotate(-B0);
          const span = 600 * k;
          g.globalAlpha = 0.82;
          g.drawImage(map, -300 * k, -300 * k, span, span);
          g.globalAlpha = 1;
          if (fog) {
            g.imageSmoothingEnabled = false;
            g.drawImage(fog, -300 * k, -300 * k, span, span);
            g.imageSmoothingEnabled = true;
          }
          g.restore();
        }

        /* rings + crosshair */
        g.strokeStyle = 'rgba(170,220,214,0.13)';
        g.lineWidth = 1 * u;
        g.beginPath(); g.arc(C, C, R * 0.42, 0, TAU); g.stroke();
        g.beginPath(); g.arc(C, C, R * 0.72, 0, TAU); g.stroke();
        g.setLineDash([2 * u, 6 * u]);
        g.strokeStyle = 'rgba(170,220,214,0.1)';
        g.beginPath(); g.arc(C, C, R * 0.88, 0, TAU); g.stroke();
        g.setLineDash([]);
        g.strokeStyle = 'rgba(170,220,214,0.06)';
        g.beginPath();
        g.moveTo(C - R, C); g.lineTo(C + R, C);
        g.moveTo(C, C - R); g.lineTo(C, C + R);
        g.stroke();

        /* sweep wedge */
        if (!reduced) {
          g.save();
          g.translate(C, C);
          g.rotate(S.sweep);
          g.beginPath(); g.arc(0, 0, R, 0, TAU);
          const cg = g.createConicGradient(-1.05, 0, 0);
          cg.addColorStop(0, 'rgba(124,247,230,0)');
          cg.addColorStop(0.04, 'rgba(124,247,230,0.04)');
          cg.addColorStop(0.1, 'rgba(124,247,230,0.085)');
          cg.addColorStop(0.165, 'rgba(170,255,244,0.19)');
          cg.addColorStop(0.175, 'rgba(190,255,248,0)');
          cg.addColorStop(1, 'rgba(190,255,248,0)');
          g.fillStyle = cg;
          g.fill();
          g.strokeStyle = 'rgba(200,255,248,0.34)';
          g.lineWidth = 1 * u;
          g.beginPath(); g.moveTo(0, 0); g.lineTo(R, 0); g.stroke();
          g.restore();
        }

        /* world → radar. Bearing-of-point minus bearing-of-rover gives the clockwise
           offset, so a point on the rover's right lands on the radar's right. */
        const bx = (wx, wz) => {
          const dx = wx - rover.x, dz = wz - rover.z;
          const d = Math.hypot(dx, dz);
          const delta = normAngle(Math.atan2(dx, -dz) - B0);
          const rr = Math.min(d, R - 7 * u);
          return [C + Math.sin(delta) * rr, C - Math.cos(delta) * rr, d];
        };
        const tri = (x, y, s, fill, stroke, alpha) => {
          g.globalAlpha = alpha == null ? 1 : alpha;
          g.beginPath();
          g.moveTo(x, y - s);
          g.lineTo(x + s * 0.86, y + s * 0.62);
          g.lineTo(x - s * 0.86, y + s * 0.62);
          g.closePath();
          if (fill) { g.fillStyle = fill; g.fill(); }
          if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1 * u; g.stroke(); }
          g.globalAlpha = 1;
        };
        const square = (x, y, s, fill, stroke) => {
          if (fill) { g.fillStyle = fill; g.fillRect(x - s, y - s, s * 2, s * 2); }
          if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1 * u; g.strokeRect(x - s + 0.5, y - s + 0.5, s * 2 - 1, s * 2 - 1); }
        };
        const diamond = (x, y, s, fill, stroke) => {
          g.beginPath();
          g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y);
          g.closePath();
          if (fill) { g.fillStyle = fill; g.fill(); }
          if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1 * u; g.stroke(); }
        };

        /* station + landmarks */
        const ents = S.radar.entities || [];
        for (let i = 0; i < ents.length; i++) {
          const e = ents[i];
          if (!e) continue;
          const ex = e.x != null ? e.x : (e.position && e.position.x);
          const ez = e.z != null ? e.z : (e.position && e.position.z);
          if (typeof ex !== 'number' || typeof ez !== 'number') continue;
          const kind = e.kind || e.category || '';
          if (kind === 'relay' || kind === 'obelisk' || kind === 'shard') continue;
          const p = bx(ex, ez);
          const a = p[2] > range ? 0.22 : 0.92;
          tri(p[0], p[1], 3.4 * u, rgba(COL.cyan, 0.24 * a + 0.06), rgba(COL.cyan, 0.7 * a), a);
        }

        /* relays */
        const activeRelays = MG.state && MG.state.relays;
        for (let i = 0; i < relaysLayout.length; i++) {
          const r = relaysLayout[i];
          const p = bx(r.x, r.z);
          const on = activeRelays && activeRelays.has(r.id);
          const a = p[2] > range * 1.04 ? 0.24 : 1;
          if (on) {
            g.save();
            g.shadowColor = rgba(COL.amber, 0.85);
            g.shadowBlur = 9;
            square(p[0], p[1], 3 * u, rgba(COL.orange, 0.95), rgba(COL.amber, 1));
            g.restore();
            g.globalAlpha = a * (0.3 + 0.22 * Math.sin(S.t * 2.2 + i * 2));
            g.strokeStyle = rgba(COL.amber, 0.6);
            g.lineWidth = 1 * u;
            g.beginPath(); g.arc(p[0], p[1], 6.5 * u, 0, TAU); g.stroke();
            g.globalAlpha = 1;
          } else {
            square(p[0], p[1], 2.8 * u, rgba(COL.orange, 0.1 * a), rgba(COL.orange, 0.7 * a));
          }
        }

        /* shards */
        const gotShards = MG.state && MG.state.shards;
        for (let i = 0; i < shardsLayout.length; i++) {
          const sh = shardsLayout[i];
          const p = bx(sh.x, sh.z);
          if (p[2] > range * 1.04) continue;
          const got = gotShards && gotShards.has(sh.id);
          g.fillStyle = rgba(COL.cyanHot, got ? 0.14 : 0.62);
          g.beginPath(); g.arc(p[0], p[1], 1.5 * u, 0, TAU); g.fill();
        }

        /* obelisk */
        const awake = MG.state && MG.state.flags && MG.state.flags.obeliskAwake;
        {
          const p = bx(obeliskPos.x, obeliskPos.z);
          g.save();
          if (awake) { g.shadowColor = rgba(COL.violet, 0.9); g.shadowBlur = 10; }
          diamond(p[0], p[1], 4.6 * u, rgba(COL.violet, awake ? 0.95 : 0.18), rgba(COL.violet, p[2] > range ? 0.3 : 0.9));
          g.restore();
        }

        /* drone */
        const dronePos = (ctx.drone && ctx.drone.position) || (MG.state && MG.state.dronePos);
        if (dronePos && typeof dronePos.x === 'number') {
          const p = bx(dronePos.x, dronePos.z);
          if (p[2] < 70) {
            g.save();
            g.shadowColor = rgba(COL.cyan, 0.9); g.shadowBlur = 7;
            g.fillStyle = rgba(COL.cyanHot, 0.95);
            g.beginPath(); g.arc(p[0], p[1], 2 * u, 0, TAU); g.fill();
            g.restore();
          }
        }

        /* waypoint */
        const wp = S.radar.waypoint;
        if (wp && typeof wp.x === 'number') {
          const p = bx(wp.x, wp.z);
          const ang = Math.atan2(p[0] - C, -(p[1] - C));
          g.save();
          g.translate(p[0], p[1]);
          g.rotate(ang);
          g.fillStyle = rgba(COL.amber, 0.95);
          g.beginPath();
          g.moveTo(0, -5 * u); g.lineTo(4.4 * u, 2.2 * u); g.lineTo(0, 0.6 * u); g.lineTo(-4.4 * u, 2.2 * u);
          g.closePath(); g.fill();
          g.restore();
          const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(S.t * 2.6);
          g.strokeStyle = rgba(COL.amber, 0.16 + 0.28 * (1 - pulse));
          g.lineWidth = 1.2 * u;
          g.beginPath(); g.arc(p[0], p[1], (6 + pulse * 4) * u, 0, TAU); g.stroke();
          g.strokeStyle = rgba(COL.amber, 0.4);
          g.beginPath(); g.arc(p[0], p[1], 4 * u, 0, TAU); g.stroke();
        }

        /* cardinal letters, heading-up */
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '600 ' + Math.round(11 * u) + 'px "Chakra Petch", sans-serif';
        const cards = ['N', 'E', 'S', 'W'];
        for (let i = 0; i < 4; i++) {
          const b = (i * TAU) / 4;
          const delta = normAngle(b - B0);
          const x = C + Math.sin(delta) * (R - 12 * u);
          const y = C - Math.cos(delta) * (R - 12 * u);
          g.fillStyle = i === 0 ? 'rgba(232,244,240,0.95)' : 'rgba(148,170,167,0.72)';
          g.fillText(cards[i], x, y);
        }

        /* rover chevron */
        g.save();
        g.shadowColor = rgba(COL.cyan, 0.7);
        g.shadowBlur = 8;
        tri(C, C + 0.6 * u, 4.6 * u, 'rgba(232,244,240,0.98)', rgba(COL.cyan, 0.95), 1);
        g.restore();
        g.strokeStyle = rgba(COL.cyan, 0.32);
        g.lineWidth = 1 * u;
        g.beginPath(); g.arc(C, C, 9 * u, 0, TAU); g.stroke();

        g.restore(); /* unclip */

        /* bezel */
        g.strokeStyle = 'rgba(170,220,214,0.38)';
        g.lineWidth = 1;
        g.beginPath(); g.arc(C, C, R + 1.5 * u, 0, TAU); g.stroke();
        g.strokeStyle = 'rgba(124,247,230,0.12)';
        g.beginPath(); g.arc(C, C, R + 5 * u, 0, TAU); g.stroke();

        /* fixed ticks every 30° */
        for (let i = 0; i < 12; i++) {
          const a = (i * TAU) / 12 - Math.PI / 2;
          const long = i % 3 === 0;
          const r0 = R + 4 * u, r1 = R + (long ? 9 : 6.5) * u;
          g.strokeStyle = long ? 'rgba(232,244,240,0.6)' : 'rgba(170,220,214,0.28)';
          g.lineWidth = long ? 1.4 : 1;
          g.beginPath();
          g.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0);
          g.lineTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1);
          g.stroke();
        }
        /* north pointer — the radar is heading-up, so this must orbit with the
           bearing too (it used to sit pinned at the top, implying north was up) */
        {
          const nAng = -B0;
          const nx = Math.sin(nAng), ny = -Math.cos(nAng);
          const px2 = -ny, py2 = nx; // perpendicular
          g.fillStyle = rgba(COL.cyan, 0.85);
          g.beginPath();
          g.moveTo(C + nx * (R + 11 * u), C + ny * (R + 11 * u));
          g.lineTo(C + nx * (R + 4.5 * u) - px2 * 3.2 * u, C + ny * (R + 4.5 * u) - py2 * 3.2 * u);
          g.lineTo(C + nx * (R + 4.5 * u) + px2 * 3.2 * u, C + ny * (R + 4.5 * u) + py2 * 3.2 * u);
          g.closePath(); g.fill();
        }
      }

      /* ================================================================ */
      /* Compass rendering                                                */
      /* ================================================================ */
      function drawCompass() {
        const g = cctx;
        if (!g) return;
        const W = S.cw || 420, H = 44;
        g.setTransform(DPR, 0, 0, DPR, 0, 0);
        g.clearRect(0, 0, W, H);
        const cx = W / 2;
        const hd = degOf(bearingOf(S.heading));
        const scale = S.mobile ? 2.2 : 3.05;
        const halfSpan = W / 2 / scale;
        const yNum = 16, yTick0 = 26, yTick1 = 33, yTickMajor = 37;

        /* baseline hairline */
        g.strokeStyle = 'rgba(170,220,214,0.16)';
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(0, H - 1.5); g.lineTo(W, H - 1.5); g.stroke();

        g.textAlign = 'center';
        g.textBaseline = 'middle';

        /* ticks + numbers */
        const start = Math.ceil((hd - halfSpan) / 5) * 5;
        for (let a = start; a <= hd + halfSpan; a += 5) {
          const x = cx + (a - hd) * scale;
          const norm = ((a % 360) + 360) % 360;
          const major = norm % 15 === 0;
          const edge = 1 - Math.pow(Math.abs(a - hd) / halfSpan, 3) * 0.85;
          g.strokeStyle = major
            ? 'rgba(232,244,240,' + (0.5 * edge).toFixed(3) + ')'
            : 'rgba(148,170,167,' + (0.28 * edge).toFixed(3) + ')';
          g.lineWidth = major ? 1.4 : 1;
          g.beginPath();
          g.moveTo(x, yTick0);
          g.lineTo(x, major ? yTickMajor : yTick1);
          g.stroke();
          if (major) {
            g.fillStyle = 'rgba(232,244,240,' + (0.72 * edge).toFixed(3) + ')';
            g.font = '500 ' + (S.mobile ? 8 : 8.5) + 'px "JetBrains Mono", monospace';
            g.fillText(String(norm === 0 ? '000' : (norm < 100 ? '0' : '') + norm), x, yNum);
          }
          /* cardinal letters every 45° */
          if (norm % 45 === 0) {
            const cards = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
            const letter = cards[(norm / 45) | 0];
            g.fillStyle = norm === 0 ? 'rgba(232,244,240,' + edge.toFixed(3) + ')'
              : 'rgba(124,247,230,' + (0.62 * edge).toFixed(3) + ')';
            g.font = '600 ' + (S.mobile ? 9 : 10) + 'px "Chakra Petch", sans-serif';
            g.fillText(letter, x, 7);
          }
        }

        /* centre marker */
        g.strokeStyle = 'rgba(124,247,230,0.5)';
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, 11); g.stroke();
        g.fillStyle = rgba(COL.cyan, 0.95);
        g.beginPath();
        g.moveTo(cx, 0); g.lineTo(cx - 3.4, 6.5); g.lineTo(cx + 3.4, 6.5);
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(124,247,230,0.35)';
        g.fillRect(cx - 12, H - 4, 24, 1);
      }

      /* ================================================================ */
      /* Target projection                                                */
      /* ================================================================ */
      const _c0 = { x: 0, y: 0 };
      function projectWorld(pos, cam, out) {
        const v = S._pv;
        if (pos && pos.isVector3) {
          v.copy(pos);
        } else {
          const x = pos && pos.x;
          const z = pos && pos.z;
          if (typeof x !== 'number' || typeof z !== 'number') return false;
          let y = pos.y;
          if (typeof y !== 'number') {
            y = (MG.world && MG.world.heightAt) ? MG.world.heightAt(x, z) : 6;
            y += 1.5;
          }
          v.set(x, y, z);
        }
        const pc = S._pc.copy(v).applyMatrix4(cam.matrixWorldInverse);
        const dist = Math.max(0.5, Math.hypot(pc.x, pc.y, pc.z));
        v.project(cam);
        const sx = (v.x * 0.5 + 0.5) * S.vw;
        const sy = (-v.y * 0.5 + 0.5) * S.vh;
        const inFront = pc.z < -0.4;
        out.x = sx;
        out.y = sy;
        out.dist = dist;
        out.front = inFront;
        out.ndc = v.z;
        out.camX = pc.x;
        out.camY = pc.y;
        return true;
      }

      function setTargetsUI() {
        const cam = ctx.camera;
        const list = S.targets;
        const pool = S.pool;
        pool.length = 0;
        if (!cam || !list || !list.length) {
          for (let i = 0; i < targetPool.length; i++) setClass(targetPool[i].el, 'is-off', true);
          return;
        }
        cam.updateMatrixWorld();
        if (cam.matrixWorldInverse) cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
        const cx = S.vw / 2;
        /* keep target labels/markers out of the top HUD band (compass readout on
           desktop, radar + status panel on mobile) — without this, a marker for a
           site high in view collides with the compass' T+ clock */
        const topSafe = S.mobile ? 118 : 126;
        const cy = (topSafe + S.vh) / 2;
        const margin = 46;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (!item) continue;
          const pos = item.position || item;
          if (!projectWorld(pos, cam, _c0)) continue;
          const data = pool.length < 40 ? {} : null;
          if (!data) continue;
          pool.push(data);
          data.item = item;
          data.x = _c0.x;
          data.y = _c0.y;
          data.dist = _c0.dist;
          data.front = _c0.front;
          data.camX = _c0.camX;
          data.camY = _c0.camY;
          data.edge = false;
          if (!data.front) {
            data.edge = true;
            let dx = data.camX, dy = -data.camY;
            if (Math.abs(dx) + Math.abs(dy) < 0.001) { dx = 0; dy = 1; }
            const ang = Math.atan2(dy, dx);
            data.ang = ang;
            const rc = Math.min(cx, (S.vh - topSafe) / 2) * 0.82;
            data.x = cx + Math.cos(ang) * rc;
            data.y = cy - Math.sin(ang) * rc;
          } else {
            const outside = data.x < margin || data.x > S.vw - margin || data.y < topSafe || data.y > S.vh - margin;
            if (outside) {
              data.edge = true;
              const ang = Math.atan2(data.y - cy, data.x - cx);
              data.ang = ang;
              const rx = (S.vw / 2 - margin) / Math.max(0.0001, Math.abs(Math.cos(ang)));
              const ry = ((S.vh - topSafe) / 2 - margin) / Math.max(0.0001, Math.abs(Math.sin(ang)));
              const rr = Math.min(rx, ry);
              data.x = cx + Math.cos(ang) * rr;
              data.y = cy + Math.sin(ang) * rr;
            }
          }
          if (pool.length >= 40) break;
        }
        /* nearest 12 */
        pool.sort((a, b) => a.dist - b.dist);
        const n = Math.min(12, pool.length);
        for (let i = 0; i < targetPool.length; i++) {
          const t = targetPool[i];
          if (i >= n) { setClass(t.el, 'is-off', true); continue; }
          const d = pool[i];
          if (!d) { setClass(t.el, 'is-off', true); continue; }
          const item = d.item;
          setClass(t.el, 'is-off', false);
          setClass(t.el, 'is-edge', d.edge);
          const known = !!item.discovered || (MG.state && MG.state.discovered && MG.state.discovered.has(item.id));
          setClass(t.el, 'is-known', known);
          const kind = item.category || item.kind || 'station';
          const cls = 'kind-' + (kind === 'landmark' ? 'landmark' : kind);
          if (t.cls !== cls) {
            if (t.cls) t.el.classList.remove(t.cls);
            t.el.classList.add(cls);
            t.cls = cls;
          }
          const size = d.edge ? 26 : clamp(210 / Math.sqrt(Math.max(4, d.dist)), 22, 72);
          if (Math.abs(size - t.size) > 0.6) {
            t.size = size;
            t.frame.style.setProperty('--s', size.toFixed(1) + 'px');
          }
          if (t.x === null || Math.abs(t.x - d.x) > 0.35 || Math.abs(t.y - d.y) > 0.35) {
            t.x = d.x; t.y = d.y;
            t.el.style.transform = 'translate3d(' + d.x.toFixed(1) + 'px,' + d.y.toFixed(1) + 'px,0)';
          }
          const alpha = d.edge ? 0.7 : known ? 0.62 : 1;
          if (Math.abs(alpha - t.alpha) > 0.02) {
            t.alpha = alpha;
            t.el.style.opacity = String(alpha);
          }
          const label = item.label || item.id || '';
          setText(t.lab, label);
          setText(t.dist, d.edge ? Math.round(d.dist) + ' M' : Math.round(d.dist) + ' M');
          if (t.chipOn !== !d.edge) {
            t.chipOn = !d.edge;
            setClass(t.chip, 'is-hidden', d.edge);
          }
          if (d.edge) {
            t.arrow.style.transform = 'rotate(' + ((d.ang * 180) / Math.PI + 90).toFixed(1) + 'deg)';
          }
        }
      }

      /* ================================================================ */
      /* Scan UI                                                         */
      /* ================================================================ */
      function updateScan(dt) {
        const sc = S.scan;
        if (!sc.active) return;
        const p = clamp(sc.progress || 0, 0, 1);
        scanFillEl.style.strokeDasharray = SCAN_C.toFixed(1);
        scanFillEl.style.strokeDashoffset = (SCAN_C * (1 - p)).toFixed(1);
        setText(scanPctEl, Math.round(p * 100) + '%');
        /* anchor the scan stack to the targeted object in screen space */
        const cam = ctx.camera;
        let tx = S.vw / 2 - 140;
        let ty = S.vh * 0.46 - 74;
        if (cam && sc.target) {
          const pos = sc.target.position || sc.target;
          if (projectWorld(pos, cam, _c0) && _c0.front) {
            tx = _c0.x - 140;
            ty = _c0.y - 74;
          }
        }
        tx = clamp(tx, 8, S.vw - 288);
        ty = clamp(ty, 52, S.vh - 308);
        if (Math.abs(tx - S.scanPos.x) > 0.5 || Math.abs(ty - S.scanPos.y) > 0.5) {
          S.scanPos.x = tx; S.scanPos.y = ty;
          scan.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0)';
        }
        const bucket = Math.floor(S.t * 7);
        if (bucket !== S.scanBucket) {
          S.scanBucket = bucket;
          const seed = (bucket * 7) % 3;
          const match = (0.86 + ((bucket * 37) % 13) / 100).toFixed(2);
          const thermal = (((bucket * 11) % 40) - 12) / 10;
          const rows = [
            'SPECTRAL MATCH ' + match,
            'THERMAL Δ ' + (thermal >= 0 ? '+' : '−') + Math.abs(thermal).toFixed(1) + ' K',
            ['GEOMETRY LOCK', 'STRUCTURE IDX', 'SIGNAL COHERENT'][(seed + 3) % 3]
          ];
          for (let i = 0; i < scanLines.length; i++) setText(scanLines[i], rows[i] || '');
        }
      }

      /* ================================================================ */
      /* Telemetry DOM updates                                            */
      /* ================================================================ */
      function speedText(speed) {
        const kmh = Math.abs(speed) * 3.6;
        return kmh < 10 ? kmh.toFixed(1) : String(Math.round(kmh));
      }
      function gearText() {
        const g = S.tel.gear;
        if (g === 'R' || g === 'P' || g === 'N' || g === 'D') return g;
        if (S.tel.speed < -0.2) return 'R';
        if (Math.abs(S.tel.speed) < 0.15) return 'P';
        return 'D';
      }
      function applyTelemetry() {
        const t = S.tel;
        setText(speedEl, speedText(t.speed));
        setText(gearEl, gearText());
        const bat = clamp(t.battery, 0, 1);
        setStyle(batFill, 'width', (bat * 100).toFixed(1) + '%');
        setText(batVal, Math.round(bat * 100) + '%');
        setClass(batBar, 'is-low', bat < 0.2);
        setText(odoVal, fmtGroup(t.odometer));
        setText(boostVal, Math.round(clamp(t.boost, 0, 1) * 100) + '%');
        setStyle(boostFill, 'width', (clamp(t.boost, 0, 1) * 100).toFixed(1) + '%');
        /* attitude */
        const pitchDeg = (t.pitch || 0) * 180 / Math.PI;
        const rollDeg = (t.roll || 0) * 180 / Math.PI;
        setStyle(attHorizon, 'transform',
          'rotate(' + rollDeg.toFixed(2) + 'deg) translateY(' + clamp(pitchDeg * 1.1, -40, 40).toFixed(2) + 'px)');
        attLabel.innerHTML = 'ATT <b class="hud-mono">P' + (pitchDeg >= 0 ? '+' : '−') +
          Math.abs(pitchDeg).toFixed(1) + '°</b> / <b class="hud-mono">R' + (rollDeg >= 0 ? '+' : '−') +
          Math.abs(rollDeg).toFixed(1) + '°</b>';
        /* 6 wheel loads */
        const w = t.wheels && t.wheels.length ? t.wheels : [0.5, 0.5, 0.5, 0.5];
        for (let i = 0; i < 6; i++) {
          let v;
          if (w.length >= 6) v = w[i];
          else if (w.length === 4) v = w[i < 2 ? 0 : i < 4 ? 1 : 2];
          else v = w[i % w.length];
          v = clamp(Number(v) || 0, 0, 1);
          setStyle(wheelFills[i], 'height', (14 + v * 86).toFixed(0) + '%');
          setStyle(wheelFills[i], 'opacity', String(0.4 + v * 0.6));
        }
      }

      /* ================================================================ */
      /* Buttons                                                          */
      /* ================================================================ */
      const overlays = ctx.overlays;
      const callOverlay = (name, fallback) => {
        try {
          if (overlays && typeof overlays[name] === 'function') { overlays[name](); return; }
        } catch (e) { /* ignore */ }
        MG.events.emit(fallback);
      };
      const wire = (btn, fn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          fn();
        });
      };
      wire(bMap, () => callOverlay('toggleMap', 'ui:map'));
      wire(bArchive, () => callOverlay('openArchive', 'ui:archive'));
      wire(bArchive2, () => callOverlay('openArchive', 'ui:archive'));
      wire(bPhoto, () => {
        try {
          if (overlays && typeof overlays.setPhotoMode === 'function') {
            const on = overlays.isPhotoMode ? overlays.isPhotoMode() : false;
            overlays.setPhotoMode(!on);
            setClass(bPhoto, 'is-on', !on);
            return;
          }
        } catch (e) { /* ignore */ }
        MG.events.emit('ui:photo');
      });
      const syncSound = () => {
        const muted = !!(MG.state && MG.state.settings && MG.state.settings.muted);
        setClass(bSound, 'is-on', !muted);
        setClass(bSound, 'is-muted', muted);
        bSound.setAttribute('aria-pressed', muted ? 'false' : 'true');
      };
      syncSound();
      wire(bSound, () => {
        let muted = !!(MG.state && MG.state.settings && MG.state.settings.muted);
        muted = !muted;
        try { if (MG.setSetting) MG.setSetting('muted', muted); } catch (e) { /* ignore */ }
        try { if (ctx.audio && ctx.audio.setMuted) ctx.audio.setMuted(muted); } catch (e) { /* ignore */ }
        MG.events.emit('ui:mute', { muted });
        syncSound();
      });

      /* ================================================================ */
      /* Subtitle / toast / banner                                        */
      /* ================================================================ */
      function showSubLine(line) {
        S.subBusy = true;
        setText(subSpeaker, line.speaker || '');
        setText(subText, line.text || '');
        sub.classList.remove('is-on', 'is-drone', 'is-rover');
        if (line.speaker === '萤-3') sub.classList.add('is-drone');
        else if (line.speaker === 'SELENE-Δ') sub.classList.add('is-rover');
        sub.classList.add('is-on');
        const dur = clamp(Number(line.dur) || 4200, 1200, 12000);
        const timer = setTimeout(() => {
          sub.classList.remove('is-on');
          const t2 = setTimeout(() => {
            S.subBusy = false;
            const next = S.subQ.shift();
            if (next) showSubLine(next);
          }, reduced ? 20 : 260);
          line._t2 = t2;
        }, dur);
        line._t1 = timer;
      }
      function pushSubtitle(speaker, text, duration) {
        const line = { speaker: String(speaker || ''), text: String(text || ''), dur: duration || 4200 };
        if (!line.text) return;
        if (S.subBusy) { S.subQ.push(line); return; }
        showSubLine(line);
      }

      const KIND_COL = {
        scan: 'is-cyan', shard: 'is-pale', relay: 'is-amber', obelisk: 'is-violet',
        landmark: 'is-amber', alert: 'is-alert', info: 'is-cyan', signal: 'is-cyan'
      };
      function toast(title, body, kind) {
        const el = make('div', 'hud-toast', toastWrap);
        el.setAttribute('role', 'status');
        const dot = make('i', 'hud-toast-dot ' + (KIND_COL[kind] || 'is-cyan'), el);
        dot.setAttribute('aria-hidden', 'true');
        const txt = make('div', 'hud-toast-txt', el);
        make('b', 'hud-toast-title', txt, title || '');
        if (body) make('span', 'hud-toast-body', txt, body);
        const kids = toastWrap.children;
        while (kids.length > 3) {
          const old = kids[0];
          const tt = S.toastTimers.get(old);
          if (tt) clearTimeout(tt);
          S.toastTimers.delete(old);
          toastWrap.removeChild(old);
        }
        requestAnimationFrame(() => el.classList.add('is-in'));
        const timer = setTimeout(() => {
          el.classList.add('is-out');
          const t2 = setTimeout(() => {
            if (el.parentNode) el.parentNode.removeChild(el);
            S.toastTimers.delete(el);
          }, reduced ? 20 : 320);
          S.toastTimers.set(el, t2);
        }, 4500);
        S.toastTimers.set(el, timer);
      }

      function banner(eyebrow, title, subText2, duration) {
        if (S.bannerTimer) clearTimeout(S.bannerTimer);
        setText(bannerEyebrow, eyebrow || '');
        setText(bannerTitle, title || '');
        setText(bannerSub, subText2 || '');
        setClass(bannerEyebrow, 'is-hidden', !eyebrow);
        setClass(bannerSub, 'is-hidden', !subText2);
        bannerEl.classList.remove('is-on');
        requestAnimationFrame(() => bannerEl.classList.add('is-on'));
        const dur = clamp(Number(duration) || 4200, 1400, 9000);
        S.bannerTimer = setTimeout(() => {
          bannerEl.classList.remove('is-on');
          S.bannerTimer = 0;
        }, dur);
      }

      /* ================================================================ */
      /* Discovery ring                                                   */
      /* ================================================================ */
      function applyDiscoveryCounts() {
        const d = S.discovery;
        statScanVal.innerHTML = d.scans + '<small>/' + d.scansTotal + '</small>';
        statShardVal.innerHTML = d.shards + '<small>/' + d.shardsTotal + '</small>';
        statRelayVal.innerHTML = d.relays + '<small>/' + d.relaysTotal + '</small>';
        for (let i = 0; i < relayPipsEls.length; i++) {
          setClass(relayPipsEls[i], 'is-on', i < d.relays);
        }
      }

      /* ================================================================ */
      /* Touch controls                                                   */
      /* ================================================================ */
      function buildTouch() {
        if (touchWrap) return;
        touchWrap = make('div', 'hud-touch', root);
        touchWrap.setAttribute('aria-hidden', 'true');
        joy = make('div', 'hud-joy', touchWrap);
        const ringSvg = make('div', 'hud-joy-ring', joy);
        ringSvg.innerHTML = '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="56"></circle><circle cx="60" cy="60" r="30" class="dash"></circle><path d="M60 4v12M60 104v12M4 60h12M104 60h12"></path></svg>';
        make('span', 'hud-joy-label hud-eyebrow', joy, 'DRIVE');
        joyKnob = make('i', 'hud-joy-knob', joy);
        const look = make('div', 'hud-look', touchWrap);
        look.innerHTML = '<span class="hud-eyebrow">LOOK · 环视</span>';
        MG.input.setTouchLook(0, 0);
        const actions = make('div', 'hud-actions', touchWrap);
        const mkAct = (ui, label, key, icon, cls) => {
          const b = make('button', 'hud-act ' + (cls || ''), actions);
          b.type = 'button';
          b.dataset.ui = ui;
          b.setAttribute('aria-label', label);
          const ic = make('span', 'hud-act-ic', b);
          ic.innerHTML = icon;
          make('span', 'hud-act-label', b, label);
          if (key) make('kbd', 'hud-act-key', b, key);
          return b;
        };
        const aScan = mkAct('scan', '扫描', 'E', ICON.scan);
        const aBoost = mkAct('boost', '加速', '', ICON.bolt);
        const aBrake = mkAct('brake', '刹车', '', ICON.brake);
        const aPhoto = mkAct('photo', '拍照', '', ICON.photo);
        const aMap = mkAct('map', '地图', '', ICON.map);
        const stopAll = () => {
          MG.input.setTouchMove(0, 0);
          MG.input.touch.active = false;
          MG.input.touch.boost = false;
          MG.input.touch.brake = false;
          setClass(aBoost, 'is-on', false);
          setClass(aBrake, 'is-on', false);
          setStyle(joyKnob, 'transform', 'translate(-50%,-50%)');
        };
        aScan.addEventListener('click', (e) => {
          e.preventDefault();
          MG.events.emit('ui:interact');
        });
        aPhoto.addEventListener('click', (e) => { e.preventDefault(); MG.events.emit('ui:photo'); });
        aMap.addEventListener('click', (e) => { e.preventDefault(); MG.events.emit('ui:map'); });
        const hold = (btn, on, off) => {
          btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            btn.classList.add('is-on');
            on();
          });
          const end = (e) => {
            if (e) e.preventDefault();
            btn.classList.remove('is-on');
            off();
          };
          btn.addEventListener('pointerup', end);
          btn.addEventListener('pointercancel', end);
          btn.addEventListener('pointerleave', (e) => { if (btn.classList.contains('is-on')) end(e); });
        };
        hold(aBoost, () => { MG.input.touch.active = true; MG.input.touch.boost = true; }, () => { MG.input.touch.boost = false; });
        hold(aBrake, () => { MG.input.touch.active = true; MG.input.touch.brake = true; }, () => { MG.input.touch.brake = false; });

        /* joystick drag */
        let jActive = false, jRect = null, jCenter = null, jR = 1;
        const jMove = (e) => {
          if (!jActive) return;
          const dx = e.clientX - jCenter.x;
          const dy = e.clientY - jCenter.y;
          const d = Math.hypot(dx, dy);
          const k = d > jR ? jR / d : 1;
          const nx = dx * k, ny = dy * k;
          setStyle(joyKnob, 'transform', 'translate(calc(-50% + ' + nx.toFixed(1) + 'px), calc(-50% + ' + ny.toFixed(1) + 'px))');
          MG.input.setTouchMove(nx / jR, ny / jR);
        };
        joy.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          jActive = true;
          jRect = joy.getBoundingClientRect();
          jCenter = { x: jRect.left + jRect.width / 2, y: jRect.top + jRect.height / 2 };
          jR = jRect.width * 0.33;
          joy.classList.add('is-on');
          try { joy.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          jMove(e);
        });
        joy.addEventListener('pointermove', (e) => { if (jActive) { e.preventDefault(); jMove(e); } });
        const jEnd = (e) => {
          if (!jActive) return;
          jActive = false;
          if (e) e.preventDefault();
          joy.classList.remove('is-on');
          MG.input.setTouchMove(0, 0);
          MG.input.touch.active = false;
          setStyle(joyKnob, 'transform', 'translate(-50%,-50%)');
        };
        joy.addEventListener('pointerup', jEnd);
        joy.addEventListener('pointercancel', jEnd);

        /* look drag */
        let lActive = false, lx = 0, ly = 0;
        look.addEventListener('pointerdown', (e) => {
          lActive = true; lx = e.clientX; ly = e.clientY;
          look.classList.add('is-on');
          try { look.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        });
        look.addEventListener('pointermove', (e) => {
          if (!lActive) return;
          const dx = e.clientX - lx, dy = e.clientY - ly;
          lx = e.clientX; ly = e.clientY;
          if (Math.abs(dx) + Math.abs(dy) > 0.01) MG.input.setTouchLook(dx * 0.0045, dy * 0.0045);
        });
        const lEnd = () => { lActive = false; look.classList.remove('is-on'); };
        look.addEventListener('pointerup', lEnd);
        look.addEventListener('pointercancel', lEnd);
        stopAll();
      }

      /* ================================================================ */
      /* Public API                                                       */
      /* ================================================================ */
      const api = {
        update(dt, t) {
          dt = Math.min(Number(dt) || 0, 0.05);
          S.t = typeof t === 'number' ? t : S.t + dt;
          if (!S.headingInit) { S.heading = S.headingTarget; S.headingInit = true; }
          S.heading = U.dampAngle(S.heading, S.headingTarget, 10, dt);
          S.sweep = (S.sweep + dt * 0.95) % TAU;

          /* mission clock */
          const sec = Math.floor(S.t);
          if (sec !== S.lastClock) {
            S.lastClock = sec;
            const s2 = 7200 + sec; /* mission clock starts 02:00:00 */
            const mm = Math.floor(s2 / 60), ss = s2 % 60;
            const hh = Math.floor(mm / 60);
            const txt = U.pad2(hh) + ':' + U.pad2(mm % 60) + ':' + U.pad2(ss);
            setText(tVal, txt);
            S.clockText = txt;
          }

          /* compass readout */
          const hdDeg = degOf(bearingOf(S.heading));
          const hdText = U.pad2(Math.round(hdDeg) % 360) + '°';
          setText(degEl, hdText);
          setText(rHdg, hdText);
          setText(hdgVal, hdText);

          /* radar throttle ~24fps */
          if (S.t - S.lastRadar > 1 / 24) {
            S.lastRadar = S.t;
            drawRadar();
            const rv = S.radar.rover || { x: 0, z: 0 };
            setText(coordEl, 'X ' + U.fmtCoord(rv.x) + ' · Z ' + U.fmtCoord(rv.z));
          }
          /* compass throttle ~24fps */
          if (S.t - S.lastCompass > 1 / 24) {
            S.lastCompass = S.t;
            drawCompass();
          }

          setTargetsUI();
          updateScan(dt);

          /* discovery ring + counts */
          const pctNow = clamp(S.discovery.pct || 0, 0, 1);
          if (Math.abs(pctNow - S.ringCur) > 0.0005) {
            S.ringCur = U.damp(S.ringCur, pctNow, 6, dt);
            const off = (1 - S.ringCur) * TAU * 52;
            ringFill.style.strokeDasharray = (TAU * 52).toFixed(1);
            ringFill.style.strokeDashoffset = off.toFixed(2);
            const pctTxt = Math.round(S.ringCur * 100) + '%';
            setText(pctEl, pctTxt);
            ring.style.setProperty('--p', S.ringCur.toFixed(3));
          }

          /* flash decay */
          if (S.flash > 0.001) {
            S.flash *= Math.exp(-dt * 5.2);
            setStyle(flashEl, 'opacity', S.flash.toFixed(3));
          } else if (S.flash !== 0) {
            S.flash = 0;
            setStyle(flashEl, 'opacity', '0');
          }
        },

        setTelemetry(t) {
          if (!t || typeof t !== 'object') return;
          const tel = S.tel;
          if (typeof t.speed === 'number' && isFinite(t.speed)) tel.speed = t.speed;
          if (typeof t.gear === 'string') tel.gear = t.gear.slice(0, 1).toUpperCase();
          if (typeof t.battery === 'number') tel.battery = clamp(t.battery > 1 ? t.battery / 100 : t.battery, 0, 1);
          if (typeof t.odometer === 'number') tel.odometer = Math.max(0, t.odometer);
          if (typeof t.throttle === 'number') tel.throttle = clamp(t.throttle, -1, 1);
          if (typeof t.boost === 'number') tel.boost = clamp(t.boost > 1 ? t.boost / 100 : t.boost, 0, 1);
          if (typeof t.pitch === 'number') tel.pitch = t.pitch;
          if (typeof t.roll === 'number') tel.roll = t.roll;
          if (Array.isArray(t.wheels)) tel.wheels = t.wheels.slice(0, 6);
          if (typeof t.heading === 'number') S.headingTarget = t.heading;
          applyTelemetry();
        },

        setCompass(heading) {
          if (typeof heading !== 'number' || !isFinite(heading)) return;
          S.headingTarget = heading;
          if (!S.headingInit) { S.heading = heading; S.headingInit = true; }
        },

        setRadar(r) {
          if (!r || typeof r !== 'object') return;
          if (r.rover && typeof r.rover === 'object') {
            S.radar.rover = {
              x: Number(r.rover.x) || 0,
              z: Number(r.rover.z) || 0,
              heading: typeof r.rover.heading === 'number' ? r.rover.heading : S.heading
            };
          }
          if ('waypoint' in r) {
            S.radar.waypoint = r.waypoint && typeof r.waypoint.x === 'number' ? r.waypoint : null;
          }
          if (Array.isArray(r.entities)) S.radar.entities = r.entities;
          if (typeof r.range === 'number' && r.range > 0) {
            S.radar.range = r.range;
            rangeEl.innerHTML = '<span>RNG</span> <b>' + Math.round(r.range) + ' m</b>';
          }
        },

        setPrompt(text, key) {
          const on = !!text;
          prompt.classList.toggle('is-on', on);
          if (on) {
            setText(promptKey, key || 'E');
            setText(promptText, text);
          }
        },

        setScan(o) {
          o = o || {};
          const active = !!o.active;
          const was = S.scan.active;
          S.scan.active = active;
          S.scan.progress = clamp(Number(o.progress) || 0, 0, 1);
          S.scan.label = o.label != null ? String(o.label) : S.scan.label;
          S.scan.target = o.target || (active ? S.scan.target : null);
          scan.classList.toggle('is-on', active);
          if (active) {
            setText(scanLabelEl, S.scan.label || '');
            S.scanBucket = -1;
            if (!was) {
              S.scanPos.x = -9999; S.scanPos.y = -9999;
              scan.style.transform = 'translate3d(-9999px,0,0)';
            }
            try { if (ctx.audio && ctx.audio.scanStart && !was) ctx.audio.scanStart(); } catch (e) { /* ignore */ }
          } else if (was) {
            try { if (ctx.audio && ctx.audio.scanStop) ctx.audio.scanStop(); } catch (e) { /* ignore */ }
          }
        },

        setTargets(items) {
          S.targets = Array.isArray(items) ? items : [];
        },

        toast(title, body, kind) { toast(title, body, kind); },

        subtitle(speaker, text, duration) { pushSubtitle(speaker, text, duration); },

        setDiscovery(d) {
          if (!d || typeof d !== 'object') return;
          const cur = S.discovery;
          if (typeof d.pct === 'number') cur.pct = clamp(d.pct > 1 ? d.pct / 100 : d.pct, 0, 1);
          if (typeof d.scans === 'number') cur.scans = Math.max(0, Math.round(d.scans));
          if (typeof d.scansTotal === 'number') cur.scansTotal = Math.max(1, Math.round(d.scansTotal));
          if (typeof d.shards === 'number') cur.shards = Math.max(0, Math.round(d.shards));
          if (typeof d.shardsTotal === 'number') cur.shardsTotal = Math.max(1, Math.round(d.shardsTotal));
          if (typeof d.relays === 'number') cur.relays = clamp(Math.round(d.relays), 0, 3);
          if (typeof d.relaysTotal === 'number') cur.relaysTotal = Math.max(1, Math.round(d.relaysTotal));
          applyDiscoveryCounts();
        },

        setRelayProgress(n, total) {
          const d = S.discovery;
          d.relays = clamp(Math.round(Number(n) || 0), 0, 3);
          if (typeof total === 'number' && total > 0) d.relaysTotal = Math.round(total);
          applyDiscoveryCounts();
          if (S.ringCur) { /* ring remains driven by pct */ }
        },

        banner(eyebrow, title, subText2, duration) { banner(eyebrow, title, subText2, duration); },

        scanFlash() {
          S.flashKind = 'cyan';
          flashEl.classList.add('hud-flash--cyan');
          S.flash = Math.max(S.flash, 0.42);
          setStyle(flashEl, 'opacity', S.flash.toFixed(3));
        },

        setPaused(on) {
          S.paused = !!on;
          root.classList.toggle('hud-is-paused', S.paused);
          pauseChip.classList.toggle('is-on', S.paused);
          if (S.paused) {
            try { MG.input.setTouchMove(0, 0); MG.input.touch.active = false; } catch (e) { /* ignore */ }
          }
        },

        showTouch(on) {
          S.touch = !!on;
          root.classList.toggle('hud-is-touch', S.touch);
          if (S.touch) {
            buildTouch();
            touchWrap.classList.add('is-on');
            try { MG.input.touch.active = true; } catch (e) { /* ignore */ }
          } else if (touchWrap) {
            touchWrap.classList.remove('is-on');
            try { MG.input.touch.active = false; } catch (e) { /* ignore */ }
          }
        },

        setSignal(v) {
          v = clamp(Number(v) || 0, 0, 1);
          S.signal = v;
          const n = Math.round(v * 5);
          for (let i = 0; i < sigSegs.length; i++) setClass(sigSegs[i], 'is-on', i < n);
          setText(sigVal, String(Math.round(v * 100)));
          sigBars.setAttribute('aria-label', '信号强度 ' + Math.round(v * 100) + '%');
        },

        flash(v, kind) {
          S.flash = clamp(Number(v) || 0, 0, 1);
          if (kind === 'cyan') flashEl.classList.add('hud-flash--cyan');
          else if (kind === 'white') flashEl.classList.remove('hud-flash--cyan');
          setStyle(flashEl, 'opacity', S.flash.toFixed(3));
        }
      };

      /* ================================================================ */
      /* Resize + initial paint                                           */
      /* ================================================================ */
      function onResize() {
        S.vw = window.innerWidth || 1440;
        S.vh = window.innerHeight || 900;
        S.mobile = S.vw < 760;
        sizeCanvases();
        S.lastRadar = -1;
        S.lastCompass = -1;
        ringFill.style.strokeDasharray = (TAU * 52).toFixed(1);
      }
      window.addEventListener('resize', onResize, { passive: true });
      onResize();
      applyTelemetry();
      applyDiscoveryCounts();
      api.setSignal(0.84);
      api.setTargets([]);
      requestAnimationFrame(() => {
        drawRadar();
        drawCompass();
        const off = TAU * 52;
        ringFill.style.strokeDasharray = off.toFixed(1);
        ringFill.style.strokeDashoffset = off.toFixed(1);
      });

      /* sync photo/sound button state once overlays are known */
      if (overlays && typeof overlays.isPhotoMode === 'function') {
        try { setClass(bPhoto, 'is-on', overlays.isPhotoMode()); } catch (e) { /* ignore */ }
      }

      return api;
    }
  };
})();

/*
 * SELENE-Δ · 月面前哨 — core runtime
 * Global namespace, config, math/noise, texture helpers, events, state, persistence, input.
 * Classic script. Depends on global THREE (r160 UMD). No imports/exports.
 */
(function () {
  'use strict';

  const THREE = window.THREE;
  if (!THREE) { console.error('[selene] THREE missing'); return; }
  const MG = (window.MG = window.MG || {});
  MG.THREE = THREE;
  MG.VERSION = '2087.1';
  MG.systems = MG.systems || {};

  /* ------------------------------------------------------------------ */
  /* Environment                                                         */
  /* ------------------------------------------------------------------ */
  const env = (MG.env = {
    mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches),
    touch: ('ontouchstart' in window) || navigator.maxTouchPoints > 0,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    /* Actual backing-store density available on this display. The 4K tier renders
       at this ratio even when it exceeds 2 (Windows 200% scaling, 5K/6K panels). */
    nativeDpr: Math.max(1, window.devicePixelRatio || 1),
    maxAniso: 16,
    smallScreen: window.innerWidth < 760
  });

  /* ------------------------------------------------------------------ */
  /* Config: palette, light directions, layout                           */
  /* ------------------------------------------------------------------ */
  const CONFIG = (MG.CONFIG = {
    title: 'SELENE-Δ 月面前哨',
    subtitle: '静海 · 2087',
    palette: {
      ink: '#05070c',
      night: '#0a0f17',
      ceramic: '#e7e3d8',
      ceramicShade: '#c9c3b4',
      graphite: '#2b2f36',
      graphiteLight: '#454b54',
      orange: '#ff6a2b',
      rust: '#b8471f',
      cyan: '#7cf7e6',
      cyanDeep: '#1fc9c0',
      amber: '#ffb26b',
      warm: '#ffcf9a',
      alert: '#ff6b5e',
      violet: '#9d7bff',
      regolith: '#a8a29a',
      rock: '#6d675f',
      rockDark: '#45413b',
      earth: '#8ec5f0'
    },
    sunDir: new THREE.Vector3(0.52, 0.34, 0.78).normalize(),
    earthDir: new THREE.Vector3(-0.62, 0.42, -0.66).normalize(),
    layout: {
      pad: { x: 0, z: 0, r: 46, blend: 68, y: 6 },
      hub: { x: 0, z: 0, r: 9 },
      hab: { x: -19, z: 6, r: 7 },
      lab: { x: 17, z: 9, r: 6.5 },
      greenhouse: { x: 26, z: -7, r: 5.5 },
      airlock: { x: 0, z: 17 },
      solar: { x: -33, z: -4 },
      dish: { x: 24, z: -23 },
      landing: { x: -13, z: -30 },
      cargo: { x: 30, z: 24 },
      archive: { x: 7.5, z: 6.5 },
      obelisk: { x: -214, z: 56, r: 24 },
      relays: [
        { id: 'relay-a', x: -152, z: -118 },
        { id: 'relay-b', x: 188, z: -72 },
        { id: 'relay-c', x: 56, z: 208 }
      ],
      landmarks: {
        wreck: { x: -72, z: -168 },
        probe: { x: -46, z: 236 },
        observatory: { x: 164, z: -198 },
        lookout: { x: -122, z: 44 }
      },
      shards: [
        { id: 'shard-1', x: 34, z: 12 },
        { id: 'shard-2', x: -28, z: 20 },
        { id: 'shard-3', x: -58, z: -44 },
        { id: 'shard-4', x: -96, z: -86 },
        { id: 'shard-5', x: 86, z: 58 },
        { id: 'shard-6', x: 120, z: -34 },
        { id: 'shard-7', x: 196, z: -58 },
        { id: 'shard-8', x: -160, z: -104 },
        { id: 'shard-9', x: 44, z: 196 },
        { id: 'shard-10', x: -188, z: 84 },
        { id: 'shard-11', x: -84, z: -158 },
        { id: 'shard-12', x: 176, z: -186 }
      ],
      spawn: { x: 2, z: 35.5, heading: Math.PI },
      boundary: 300
    },
    light: {
      sun: '#fff2df',
      fill: '#5f83b8',
      ambient: '#1a2230',
      sunIntensity: 3.4,
      fillIntensity: 0.42,
      ambientIntensity: 0.16
    },
    fog: { color: '#0a0d14', density: 0.00125 }
  });

  /* ------------------------------------------------------------------ */
  /* Tiny utilities                                                      */
  /* ------------------------------------------------------------------ */
  const PI = Math.PI;
  const TAU = PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const saturate = (v) => clamp(v, 0, 1);
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
  const remap = (v, a, b, c, d) => lerp(c, d, saturate(invLerp(a, b, v)));
  const smoothstep = (e0, e1, x) => {
    const t = saturate((x - e0) / (e1 - e0 || 1e-6));
    return t * t * (3 - 2 * t);
  };
  const smootherstep = (e0, e1, x) => {
    const t = saturate((x - e0) / (e1 - e0 || 1e-6));
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));
  const dampAngle = (cur, target, lambda, dt) =>
    cur + angleDelta(cur, target) * (1 - Math.exp(-lambda * dt));
  const angleDelta = (a, b) => {
    let d = (b - a) % TAU;
    if (d > PI) d -= TAU;
    if (d < -PI) d += TAU;
    return d;
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInCubic = (t) => t * t * t;
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
  const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);
  const easeOutBack = (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };
  const pulse = (t, speed, min, max) => lerp(min, max, 0.5 + 0.5 * Math.sin(t * speed));
  const pick = (arr, rnd) => arr[Math.floor((rnd ? rnd() : Math.random()) * arr.length)];
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
  const fmtClock = (s) => {
    s = Math.max(0, Math.floor(s));
    const m = Math.floor(s / 60), h = Math.floor(m / 60);
    return (h > 0 ? pad2(h) + ':' : '') + pad2(m % 60) + ':' + pad2(s % 60);
  };
  const fmtCoord = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1).padStart(5, '0');
  const deg = (r) => (r * 180) / PI;
  const rad = (d) => (d * PI) / 180;
  const roundTo = (v, step) => Math.round(v / step) * step;
  const dist2 = (x1, z1, x2, z2) => Math.hypot(x2 - x1, z2 - z1);

  /* seeded PRNG + hash noise */
  const mulberry32 = (seed) => {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const hashString = (str) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  const hash2 = (xi, yi, seed) => {
    let h = (Math.imul(xi | 0, 374761393) + Math.imul(yi | 0, 668265263) + Math.imul(seed | 0, 144665)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  };
  const noise2 = (x, y, seed = 0) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
  const fbm = (x, y, oct = 4, lac = 2, gain = 0.5, seed = 0) => {
    let amp = 0.5, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * noise2(x * freq, y * freq, seed + i * 131);
      norm += amp;
      amp *= gain; freq *= lac;
    }
    return norm > 0 ? sum / norm : 0;
  };
  const ridged = (x, y, oct = 4, seed = 0) => {
    let amp = 0.5, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const n = 1 - Math.abs(noise2(x * freq, y * freq, seed + i * 71) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5; freq *= 2.03;
    }
    return norm > 0 ? sum / norm : 0;
  };
  const smoothNoise = (x, y, seed) => noise2(x, y, seed);
  const randRange = (rnd, a, b) => a + (b - a) * rnd();
  const shuffle = (arr, rnd) => {
    const r = rnd || Math.random;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  };

  /* ------------------------------------------------------------------ */
  /* Canvas + texture helpers                                            */
  /* ------------------------------------------------------------------ */
  const makeCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h || w;
    return c;
  };
  const ctx2d = (canvas, opts) => {
    const c = canvas.getContext('2d', opts || {});
    return c;
  };
  const toTexture = (canvas, opts) => {
    opts = opts || {};
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (opts.repeat) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    }
    tex.anisotropy = opts.aniso || MG.env.maxAniso || 8;
    tex.needsUpdate = true;
    if (opts.name) tex.name = opts.name;
    return tex;
  };
  const radialTexture = (size, stops, opts) => {
    const c = makeCanvas(size);
    const g = ctx2d(c);
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([t, col]) => grd.addColorStop(t, col));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    const tex = toTexture(c, opts);
    tex.name = 'radial';
    return tex;
  };
  const _glowCache = new Map();
  const glowSprite = (color, size, intensity, opts) => {
    opts = opts || {};
    const power = opts.power == null ? 2.2 : opts.power;
    const key = color + '|' + power;
    let tex = _glowCache.get(key);
    if (!tex) {
      const px = 128;
      const c = makeCanvas(px);
      const g = ctx2d(c);
      const grd = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
      const col = new THREE.Color(color);
      const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
      grd.addColorStop(0, `rgba(${rgb},1)`);
      grd.addColorStop(0.18, `rgba(${rgb},${0.55 * intensity || 0.55})`);
      grd.addColorStop(0.45, `rgba(${rgb},${0.16 * intensity || 0.16})`);
      grd.addColorStop(1, `rgba(${rgb},0)`);
      tex = toTexture(c, { srgb: true });
      _glowCache.set(key, tex);
    }
    const mat = new THREE.SpriteMaterial({
      map: tex, color: 0xffffff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 1, fog: !!opts.fog
    });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(size, size, 1);
    spr.userData.isGlow = true;
    return spr;
  };
  const textTexture = (text, opts) => {
    opts = opts || {};
    const font = opts.font || 'Chakra Petch';
    const weight = opts.weight || 600;
    const size = opts.size || 64;
    const ls = opts.letterSpacing == null ? 0.08 : opts.letterSpacing;
    const pad = opts.padding == null ? size * 0.4 : opts.padding;
    const lines = Array.isArray(text) ? text : String(text).split('\n');
    const c = makeCanvas(8, 8);
    let g = ctx2d(c);
    const fontStr = `${weight} ${size}px "${font}", "Noto Sans SC", sans-serif`;
    g.font = fontStr;
    let maxW = 0;
    lines.forEach((ln) => {
      const w = g.measureText(ln).width + Math.max(0, ln.length - 1) * size * ls;
      if (w > maxW) maxW = w;
    });
    const lineH = size * 1.18;
    const w = Math.ceil(maxW + pad * 2);
    const h = Math.ceil(lineH * lines.length + pad * 2);
    c.width = Math.max(2, w); c.height = Math.max(2, h);
    g = ctx2d(c);
    if (opts.background) { g.fillStyle = opts.background; g.fillRect(0, 0, w, h); }
    g.font = fontStr;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = opts.color || '#ffffff';
    lines.forEach((ln, i) => {
      const y = pad + lineH * (i + 0.5);
      if (ls <= 0) { g.fillText(ln, w / 2, y); return; }
      const total = g.measureText(ln).width + Math.max(0, ln.length - 1) * size * ls;
      let x = (w - total) / 2;
      for (const ch of ln) {
        const cw = g.measureText(ch).width;
        g.fillText(ch, x + cw / 2, y);
        x += cw + size * ls;
      }
    });
    const tex = toTexture(c, { srgb: true });
    tex.userData = { aspect: w / h, width: w, height: h };
    return tex;
  };
  const noiseTexture = (size, opts) => {
    opts = opts || {};
    const c = makeCanvas(size);
    const g = ctx2d(c);
    const img = g.createImageData(size, size);
    const seed = opts.seed || 7;
    const contrast = opts.contrast == null ? 1 : opts.contrast;
    const base = opts.base == null ? 128 : opts.base;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = noise2(x * (opts.scale || 0.08), y * (opts.scale || 0.08), seed) * 0.6 +
          noise2(x * 0.31, y * 0.31, seed + 9) * 0.4;
        const v = clamp(base + (n - 0.5) * 255 * contrast, 0, 255);
        const i = (y * size + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = toTexture(c, { srgb: false, repeat: opts.repeat || [1, 1], aniso: opts.aniso });
    tex.name = 'noise';
    return tex;
  };
  const hazardTexture = (opts) => {
    opts = opts || {};
    const size = opts.size || 256;
    const c = makeCanvas(size);
    const g = ctx2d(c);
    g.fillStyle = opts.base || '#171a1f';
    g.fillRect(0, 0, size, size);
    g.save();
    g.translate(size / 2, size / 2);
    g.rotate(opts.angle == null ? -PI / 4 : opts.angle);
    g.fillStyle = opts.stripe || '#ff6a2b';
    const w = size * (opts.width || 0.16);
    for (let i = -size * 1.5; i < size * 1.5; i += w * 2.6) {
      g.fillRect(i, -size, w, size * 2);
    }
    g.restore();
    const tex = toTexture(c, { srgb: true, repeat: opts.repeat || [1, 1] });
    tex.name = 'hazard';
    return tex;
  };
  const drawCanvas = (w, h, draw, opts) => {
    const c = makeCanvas(w, h);
    draw(ctx2d(c), w, h);
    return toTexture(c, opts);
  };
  const disposeObject = (root) => {
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      mats.forEach((m) => {
        for (const k in m) {
          const v = m[k];
          if (v && v.isTexture) v.dispose();
        }
        m.dispose();
      });
    });
  };

  /* ------------------------------------------------------------------ */
  /* U namespace                                                         */
  /* ------------------------------------------------------------------ */
  MG.U = {
    PI, TAU, clamp, saturate, lerp, invLerp, remap, smoothstep, smootherstep, damp, dampAngle,
    angleDelta, easeOutCubic, easeInCubic, easeInOutCubic, easeOutQuart, easeOutExpo,
    easeInOutQuart, easeOutBack, pulse, pick, pad2, fmtInt, fmtClock, fmtCoord, deg, rad,
    roundTo, dist2, mulberry32, rng: mulberry32, hashString, hash2, noise2, fbm, ridged,
    smoothNoise, randRange, shuffle,
    makeCanvas, ctx2d, toTexture, radialTexture, glowSprite, textTexture, noiseTexture,
    hazardTexture, drawCanvas, disposeObject,
    tmp: {
      v1: new THREE.Vector3(), v2: new THREE.Vector3(), v3: new THREE.Vector3(),
      q1: new THREE.Quaternion(), e1: new THREE.Euler(), m1: new THREE.Matrix4(),
      c1: new THREE.Color(), c2: new THREE.Color()
    }
  };
  const U = MG.U;

  /* ------------------------------------------------------------------ */
  /* Events                                                              */
  /* ------------------------------------------------------------------ */
  const handlers = new Map();
  MG.events = {
    on(name, fn) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(fn);
      return () => MG.events.off(name, fn);
    },
    off(name, fn) {
      const s = handlers.get(name);
      if (s) s.delete(fn);
    },
    once(name, fn) {
      const off = MG.events.on(name, (p) => { off(); fn(p); });
      return off;
    },
    emit(name, payload) {
      const s = handlers.get(name);
      if (!s) return;
      s.forEach((fn) => {
        try { fn(payload); } catch (e) { console.warn('[selene] event handler failed:', name, e); }
      });
    },
    clear(name) { if (name) handlers.delete(name); else handlers.clear(); }
  };
  MG.log = (msg) => console.info('[selene] ' + msg);

  /* ------------------------------------------------------------------ */
  /* State, quality, persistence                                         */
  /* ------------------------------------------------------------------ */
  const SAVE_KEY = 'selene.delta.save.v1';
  const defaultSettings = {
    quality: 'auto', sens: 1, invertY: false, muted: false, fov: 58, showHints: true
  };
  const QUALITY_TIERS = ['ultra', 'high', 'medium', 'low'];
  const resolveQuality = (pref) => {
    if (pref === 'ultra' || pref === 'high' || pref === 'medium' || pref === 'low') return pref;
    if (MG.env.mobile) return 'medium';
    return 'ultra'; // desktop default is the 4K tier
  };
  const state = (MG.state = {
    q: resolveQuality('auto'),
    settings: Object.assign({}, defaultSettings),
    discovered: new Set(),
    shards: new Set(),
    relays: new Set(),
    flags: { started: false, introSeen: false, finaleSeen: false, obeliskAwake: false, allRelays: false },
    odometer: 0,
    waypoint: null,
    photos: []
  });

  const sanitizeArray = (v, maxLen) =>
    Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, maxLen) : [];

  MG.save = function save() {
    try {
      const s = state;
      const data = {
        v: 1,
        discovered: Array.from(s.discovered).slice(0, 200),
        shards: Array.from(s.shards).slice(0, 50),
        relays: Array.from(s.relays).slice(0, 10),
        flags: Object.assign({}, s.flags),
        odometer: Math.max(0, s.odometer || 0),
        settings: Object.assign({}, s.settings),
        waypoint: s.waypoint ? { x: s.waypoint.x, z: s.waypoint.z, label: String(s.waypoint.label || '').slice(0, 40) } : null
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch (e) { return false; }
  };
  MG.load = function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return false;
      sanitizeArray(data.discovered, 200).forEach((id) => state.discovered.add(id));
      sanitizeArray(data.shards, 50).forEach((id) => state.shards.add(id));
      sanitizeArray(data.relays, 10).forEach((id) => state.relays.add(id));
      if (data.flags && typeof data.flags === 'object') {
        Object.keys(state.flags).forEach((k) => {
          if (typeof data.flags[k] === 'boolean') state.flags[k] = data.flags[k];
        });
      }
      if (typeof data.odometer === 'number' && isFinite(data.odometer)) state.odometer = Math.max(0, data.odometer);
      if (data.settings && typeof data.settings === 'object') {
        const s = data.settings;
        if (['auto', 'ultra', 'high', 'medium', 'low'].includes(s.quality)) state.settings.quality = s.quality;
        if (typeof s.sens === 'number') state.settings.sens = clamp(s.sens, 0.2, 2.5);
        if (typeof s.invertY === 'boolean') state.settings.invertY = s.invertY;
        if (typeof s.muted === 'boolean') state.settings.muted = s.muted;
        if (typeof s.fov === 'number') state.settings.fov = clamp(s.fov, 45, 75);
        if (typeof s.showHints === 'boolean') state.settings.showHints = s.showHints;
      }
      if (data.waypoint && typeof data.waypoint.x === 'number' && typeof data.waypoint.z === 'number') {
        state.waypoint = { x: data.waypoint.x, z: data.waypoint.z, label: data.waypoint.label || '' };
      }
      state.q = resolveQuality(state.settings.quality);
      return true;
    } catch (e) { return false; }
  };
  MG.resetProgress = function resetProgress() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    state.discovered.clear();
    state.shards.clear();
    state.relays.clear();
    state.odometer = 0;
    state.waypoint = null;
    state.photos.length = 0;
    Object.keys(state.flags).forEach((k) => { state.flags[k] = false; });
  };
  MG.QUALITY_TIERS = QUALITY_TIERS;
  MG.setQuality = function setQuality(pref) {
    state.settings.quality = pref;
    state.q = resolveQuality(pref);
    MG.events.emit('quality', state.q);
    MG.save();
    return state.q;
  };
  MG.setSetting = function setSetting(key, value) {
    if (!(key in state.settings)) return;
    state.settings[key] = value;
    if (key === 'quality') { state.q = resolveQuality(value); MG.events.emit('quality', state.q); }
    MG.save();
  };
  MG.setWaypoint = function setWaypoint(x, z, label) {
    state.waypoint = (x == null) ? null : { x, z, label: label || '' };
    MG.events.emit('waypoint', state.waypoint);
    MG.save();
    return state.waypoint;
  };
  MG.addPhoto = function addPhoto(dataUrl, meta) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return false;
    state.photos.unshift({ id: 'p' + Date.now().toString(36), url: dataUrl, meta: meta || {} });
    if (state.photos.length > 12) state.photos.length = 12;
    return true;
  };

  /* ------------------------------------------------------------------ */
  /* Input                                                               */
  /* ------------------------------------------------------------------ */
  const down = new Set();
  const pressed = new Set();
  const MOVE_KEYS = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE', 'KeyM', 'KeyP', 'KeyR', 'KeyF',
    'KeyH', 'KeyG', 'Tab', 'Escape', 'KeyI', 'KeyC', 'KeyV'
  ]);
  const input = (MG.input = {
    down,
    touch: { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, boost: false, brake: false, active: false },
    setTouchMove(x, y) { input.touch.move.x = clamp(x, -1, 1); input.touch.move.y = clamp(y, -1, 1); input.touch.active = true; },
    setTouchLook(dx, dy) { input.touch.look.x += dx; input.touch.look.y += dy; },
    consumeLook() { const l = { x: input.touch.look.x, y: input.touch.look.y }; input.touch.look.x = 0; input.touch.look.y = 0; return l; },
    isDown(code) { return down.has(code); },
    wasPressed(code) { return pressed.has(code); },
    endFrame() { pressed.clear(); input.touch.look.x = 0; input.touch.look.y = 0; },
    axes() {
      let throttle = 0, steer = 0;
      if (down.has('KeyW') || down.has('ArrowUp')) throttle += 1;
      if (down.has('KeyS') || down.has('ArrowDown')) throttle -= 1;
      if (down.has('KeyA') || down.has('ArrowLeft')) steer -= 1;
      if (down.has('KeyD') || down.has('ArrowRight')) steer += 1;
      if (input.touch.active) {
        throttle += -input.touch.move.y;
        steer += input.touch.move.x;
      }
      return { throttle: clamp(throttle, -1, 1), steer: clamp(steer, -1, 1) };
    }
  });

  const isTyping = (e) => {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  };
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    if (MOVE_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    pressed.add(e.code);
    if (e.code === 'Tab' || e.code === 'Escape') {
      // handled by main/overlays; pressing Tab must not move focus out of the game
      if (e.code === 'Tab') e.preventDefault();
    }
  }, { passive: false });
  window.addEventListener('keyup', (e) => { down.delete(e.code); });
  window.addEventListener('blur', () => { down.clear(); pressed.clear(); input.touch.active = false; input.touch.move.x = 0; input.touch.move.y = 0; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { down.clear(); pressed.clear(); }
  });

  /* ------------------------------------------------------------------ */
  /* Shared animation clock helpers                                      */
  /* ------------------------------------------------------------------ */
  MG.clock = { t: 0, dt: 0, frame: 0 };
  MG.wait = (ms) => new Promise((res) => setTimeout(res, ms));
  MG.nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));

  MG.load();
  MG.log('core ready · quality=' + state.q + ' · ' + MG.VERSION);
})();

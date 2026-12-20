

/* ================= core.js ================= */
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
    maxAniso: 8,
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
  const resolveQuality = (pref) => {
    if (pref === 'high' || pref === 'medium' || pref === 'low') return pref;
    if (MG.env.mobile) return 'medium';
    return 'high';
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
        if (['auto', 'high', 'medium', 'low'].includes(s.quality)) state.settings.quality = s.quality;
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


/* ================= kit.js ================= */
/*
 * SELENE-Δ — shared art kit
 * Materials, environment map, and reusable hard-surface primitives so every module
 * builds from the same visual vocabulary (ceramic shells, graphite frames, orange trim,
 * cyan emissive tech, hazard decals, greebles, beacons, decals, cables, dish, solars).
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const P = MG.CONFIG.palette;

  const kit = (MG.kit = {});
  let inited = false;
  const tex = {};
  const mats = {};

  /* ---------------------------------------------------------------- */
  /* Procedural textures                                              */
  /* ---------------------------------------------------------------- */
  function buildTextures() {
    if (tex.ready) return;
    // Fine regolith-ish surface noise used on painted hulls.
    tex.dust = (function () {
      const s = 256;
      return U.drawCanvas(s, s, (g) => {
        const img = g.createImageData(s, s);
        for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
          let n = U.fbm(x * 0.06, y * 0.06, 4, 2, 0.5, 11);
          n = 0.7 + n * 0.3 + U.noise2(x * 0.9, y * 0.9, 3) * 0.06;
          const v = Math.round(U.clamp(n, 0, 1) * 255);
          const i = (y * s + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
      }, { srgb: true, repeat: [6, 6], aniso: 4 });
    })();

    // Panel seams + faint grime for ceramic modules.
    tex.panels = U.drawCanvas(512, 512, (g, w, h) => {
      g.fillStyle = '#e9e5da'; g.fillRect(0, 0, w, h);
      // subtle dirt gradient
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(120,110,96,0.12)');
      grd.addColorStop(0.55, 'rgba(120,110,96,0.02)');
      grd.addColorStop(1, 'rgba(90,84,74,0.18)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      const rnd = U.rng(77);
      for (let i = 0; i < 240; i++) {
        g.fillStyle = `rgba(80,74,64,${0.02 + rnd() * 0.05})`;
        const x = rnd() * w, y = rnd() * h, r = 1 + rnd() * 8;
        g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      }
      // panel seams
      g.strokeStyle = 'rgba(70,66,58,0.34)'; g.lineWidth = 2;
      for (let x = 0; x <= w; x += w / 4) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y <= h; y += h / 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
      for (let x = 1; x <= w; x += w / 4) { g.beginPath(); g.moveTo(x + 1, 0); g.lineTo(x + 1, h); g.stroke(); }
      // rivets
      g.fillStyle = 'rgba(60,56,50,0.35)';
      for (let x = w / 8; x < w; x += w / 4) for (let y = h / 8; y < h; y += h / 4) {
        g.beginPath(); g.arc(x, y, 2.2, 0, 6.283); g.fill();
      }
    }, { srgb: true, repeat: [2, 2] });

    tex.hazard = U.hazardTexture({ base: '#1c1f24', stripe: P.orange, width: 0.14, size: 256, repeat: [4, 1] });

    tex.solar = U.drawCanvas(512, 256, (g, w, h) => {
      g.fillStyle = '#0a1224'; g.fillRect(0, 0, w, h);
      const cw = w / 8, ch = h / 4;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
        const grd = g.createLinearGradient(x * cw, y * ch, x * cw + cw, y * ch + ch);
        grd.addColorStop(0, '#16233c'); grd.addColorStop(0.5, '#0d1830'); grd.addColorStop(1, '#1a2946');
        g.fillStyle = grd;
        g.fillRect(x * cw + 2, y * ch + 2, cw - 4, ch - 4);
        g.strokeStyle = 'rgba(120,160,220,0.25)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x * cw + 2, y * ch + ch / 2); g.lineTo(x * cw + cw - 2, y * ch + ch / 2); g.stroke();
      }
      g.strokeStyle = 'rgba(180,200,230,0.35)'; g.lineWidth = 2;
      for (let x = 0; x <= w; x += cw) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y <= h; y += ch) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    }, { srgb: true, repeat: [1, 1] });

    tex.gridScreen = U.drawCanvas(256, 256, (g, w, h) => {
      g.fillStyle = '#031014'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(124,247,230,0.22)'; g.lineWidth = 1;
      for (let x = 0; x <= w; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y <= h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = 'rgba(124,247,230,0.8)';
      for (let i = 0; i < 15; i++) {
        const r = U.rng(900 + i);
        g.fillRect(r() * w, r() * h, 10 + r() * 40, 2);
      }
      g.strokeStyle = 'rgba(124,247,230,0.5)'; g.lineWidth = 2;
      g.strokeRect(10, 10, w - 20, h - 20);
      g.fillStyle = 'rgba(124,247,230,0.9)'; g.font = '600 18px monospace';
      g.fillText('Δ 0.77', 22, 40);
    }, { srgb: true });

    tex.rock = (function () {
      const s = 256;
      return U.drawCanvas(s, s, (g) => {
        const img = g.createImageData(s, s);
        for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
          let n = U.fbm(x * 0.045, y * 0.045, 4, 2.1, 0.52, 5);
          n = 0.35 + n * 0.65;
          const p = (x / s) * 6.283, q = (y / s) * 6.283;
          n *= 0.85 + 0.15 * Math.sin(p * 3 + q * 2 + n * 8);
          const i = (y * s + x) * 4;
          const v = Math.round(U.clamp(n, 0, 1) * 255);
          img.data[i] = v; img.data[i + 1] = v * 0.98; img.data[i + 2] = v * 0.94; img.data[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
      }, { srgb: true, repeat: [1, 1] });
    })();

    tex.ready = true;
  }

  /* ---------------------------------------------------------------- */
  /* Environment map for PBR reflections                              */
  /* ---------------------------------------------------------------- */
  function buildEnvironment(renderer, scene) {
    if (kit.envMap || !renderer) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(60, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x080b12, side: THREE.BackSide })
    );
    envScene.add(sky);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(55, 32),
      new THREE.MeshBasicMaterial({ color: 0x6f6a61 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4;
    envScene.add(ground);
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff4e0 })
    );
    sun.position.copy(MG.CONFIG.sunDir).multiplyScalar(45);
    envScene.add(sun);
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x8ec5f0 })
    );
    earth.position.copy(MG.CONFIG.earthDir).multiplyScalar(45);
    envScene.add(earth);
    const warm = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb26b })
    );
    warm.position.set(20, -2, 38);
    envScene.add(warm);
    try {
      const rt = pmrem.fromScene(envScene, 0.04);
      kit.envMap = rt.texture;
      if (scene) { scene.environment = kit.envMap; scene.environmentIntensity = 0.55; }
    } catch (e) {
      console.warn('[selene] env map unavailable', e);
    }
    pmrem.dispose();
    envScene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }

  /* ---------------------------------------------------------------- */
  /* Materials                                                        */
  /* ---------------------------------------------------------------- */
  function buildMaterials() {
    if (mats.ready) return;
    const std = (o) => {
      const m = new THREE.MeshStandardMaterial(o);
      if (kit.envMap) m.envMap = kit.envMap;
      m.envMapIntensity = o.envMapIntensity == null ? 0.7 : o.envMapIntensity;
      return m;
    };
    mats.ceramic = std({
      color: 0xe4dfd2, map: tex.panels, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.55
    });
    mats.ceramicPlain = std({ color: 0xded9cc, roughness: 0.66, metalness: 0.03 });
    mats.ceramicDirty = std({
      color: 0xc9c1ae, map: tex.dust, roughness: 0.82, metalness: 0.02,
      map: tex.dust, color: new THREE.Color(0xc7bfad)
    });
    mats.graphite = std({ color: 0x2a2e35, roughness: 0.46, metalness: 0.62 });
    mats.graphiteMatte = std({ color: 0x23262c, roughness: 0.74, metalness: 0.32 });
    mats.metal = std({ color: 0x9aa1a9, roughness: 0.34, metalness: 0.92 });
    mats.metalDark = std({ color: 0x5c636c, roughness: 0.42, metalness: 0.86 });
    mats.orange = std({ color: 0xff6a2b, roughness: 0.5, metalness: 0.12, emissive: 0x1a0500 });
    mats.rust = std({ color: 0x8f3a1d, roughness: 0.86, metalness: 0.2 });
    mats.gold = std({ color: 0xc9973f, roughness: 0.3, metalness: 1.0, map: tex.dust, envMapIntensity: 1.1 });
    mats.rubber = std({ color: 0x14161a, roughness: 0.92, metalness: 0.05 });
    mats.white = std({ color: 0xf2eee6, roughness: 0.58, metalness: 0.03 });
    mats.tread = std({ color: 0x23262b, roughness: 0.78, metalness: 0.45 });
    mats.solar = std({ color: 0xffffff, map: tex.solar, roughness: 0.28, metalness: 0.55, emissive: 0x0a1730, emissiveIntensity: 0.35, envMapIntensity: 1.0 });
    mats.glass = new THREE.MeshPhysicalMaterial({
      color: 0x9fd3d8, transparent: true, opacity: 0.22, roughness: 0.06, metalness: 0.1,
      envMap: kit.envMap || null, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.08,
      side: THREE.DoubleSide, depthWrite: false
    });
    mats.glassDark = new THREE.MeshPhysicalMaterial({
      color: 0x0d1a22, transparent: true, opacity: 0.55, roughness: 0.12, metalness: 0.55,
      envMap: kit.envMap || null, envMapIntensity: 1.2, clearcoat: 1
    });
    mats.ice = new THREE.MeshPhysicalMaterial({
      color: 0xbfe8ff, transparent: true, opacity: 0.62, roughness: 0.15, metalness: 0.1,
      transmission: 0, envMap: kit.envMap || null, envMapIntensity: 1.4
    });
    mats.screen = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xffffff, emissiveMap: tex.gridScreen, emissiveIntensity: 1.35,
      roughness: 0.3, metalness: 0.2
    });
    mats.hazard = std({ color: 0xffffff, map: tex.hazard, roughness: 0.6, metalness: 0.1 });
    mats.rock = std({ color: 0x8b857c, map: tex.rock, roughness: 0.96, metalness: 0.02, envMapIntensity: 0.25 });
    mats.rockDark = std({ color: 0x5b564e, map: tex.rock, roughness: 0.98, metalness: 0.02, envMapIntensity: 0.18 });

    const emit = (color, intensity) => new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 0.4, metalness: 0.1
    });
    mats.cyan = emit(0x7cf7e6, 3.2);
    mats.cyanSoft = emit(0x4fd8d0, 1.4);
    mats.warm = emit(0xffc98a, 2.4);
    mats.orangeEmis = emit(0xff6a2b, 2.6);
    mats.red = emit(0xff4a3d, 3.0);
    mats.violet = emit(0x9d7bff, 2.6);
    mats.marker = new THREE.MeshBasicMaterial({ color: 0x7cf7e6, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    mats.texFor = (t, o) => {
      const m = new THREE.MeshBasicMaterial(Object.assign({ map: t, transparent: true, depthWrite: false }, o || {}));
      m.toneMapped = false;
      return m;
    };
    mats.ready = true;
  }

  /* ---------------------------------------------------------------- */
  /* Primitive helpers                                                */
  /* ---------------------------------------------------------------- */
  function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    if (x !== undefined) m.position.set(x, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  function roundedShape(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    r = Math.min(r, Math.min(w, h) / 2);
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  /** Beveled box. w,h along XY plane, depth along Z, centered. */
  function bevelBox(w, h, d, bevel, mat) {
    const b = Math.min(bevel == null ? 0.06 : bevel, Math.min(w, h, d) * 0.3);
    const geo = new THREE.ExtrudeGeometry(roundedShape(w, h, b * 1.5), {
      depth: Math.max(0.001, d - b * 2), bevelEnabled: true, bevelThickness: b, bevelSize: b,
      bevelSegments: 2, curveSegments: 4, steps: 1
    });
    geo.translate(0, 0, -(d - b * 2) / 2);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat || mats.ceramic);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /** Cylinder wrapper. axis 'y' | 'x' | 'z' */
  function cylinder(rTop, rBottom, h, mat, seg, opts) {
    opts = opts || {};
    const g = new THREE.CylinderGeometry(rTop, rBottom, h, seg || 24, opts.heightSeg || 1, !!opts.open);
    const m = new THREE.Mesh(g, mat || mats.metal);
    m.castShadow = true; m.receiveShadow = true;
    if (opts.axis === 'x') m.rotation.z = Math.PI / 2;
    else if (opts.axis === 'z') m.rotation.x = Math.PI / 2;
    return m;
  }

  function sphere(r, mat, w, h) {
    return mesh(new THREE.SphereGeometry(r, w || 24, h || 16), mat || mats.metal);
  }

  /** Cylindrical strut from a to b (Vector3). */
  function strut(a, b, radius, mat, seg) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, seg || 8), mat || mats.metalDark);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  function torus(r, tube, mat, arc, radial, tubular) {
    const g = new THREE.TorusGeometry(r, tube, radial || 10, tubular || 40, arc == null ? Math.PI * 2 : arc);
    return mesh(g, mat || mats.metal);
  }

  function rings(r, tube, mat, count, axis) {
    const g = new THREE.Group();
    for (let i = 0; i < count; i++) {
      const t = torus(r + i * tube * 2.2, tube, mat, null, 8, 48);
      if (axis === 'x') t.rotation.y = Math.PI / 2;
      else if (axis === 'z') t.rotation.x = Math.PI / 2;
      g.add(t);
    }
    return g;
  }

  /** A hatch: rim + door plate + hand wheel + bolts. Faces +Z. */
  function hatch(r, mat) {
    const g = new THREE.Group();
    const rim = torus(r, r * 0.09, mat || mats.graphite, null, 10, 36);
    rim.position.z = 0.02;
    g.add(rim);
    const door = cylinder(r * 0.9, r * 0.9, 0.08, mats.graphiteMatte, 28, { axis: 'z' });
    door.position.z = 0.02;
    g.add(door);
    const wheel = torus(r * 0.34, r * 0.035, mats.orange, null, 8, 24);
    const spokeA = bevelBox(r * 0.62, r * 0.05, r * 0.05, 0.01, mats.orange);
    const spokeB = bevelBox(r * 0.05, r * 0.62, r * 0.05, 0.01, mats.orange);
    const hub = new THREE.Group();
    hub.position.z = 0.08;
    hub.add(wheel, spokeA, spokeB);
    g.add(hub);
    const boltGeo = new THREE.CylinderGeometry(r * 0.035, r * 0.035, 0.04, 6);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = new THREE.Mesh(boltGeo, mats.metal);
      b.rotation.x = Math.PI / 2;
      b.position.set(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74, 0.06);
      g.add(b);
    }
    g.userData.wheel = hub;
    return g;
  }

  /** Pipe / cable through points. */
  function cable(points, radius, mat, opts) {
    opts = opts || {};
    const curve = new THREE.CatmullRomCurve3(points, !!opts.closed, 'catmullrom', opts.tension == null ? 0.4 : opts.tension);
    const geo = new THREE.TubeGeometry(curve, opts.segments || Math.max(12, points.length * 6), radius || 0.035, 6, !!opts.closed);
    const m = new THREE.Mesh(geo, mat || mats.rubber);
    m.castShadow = true;
    return m;
  }

  /** Industrial greeble cluster laid out on a panel, facing +Z, anchored bottom-left. */
  function greeble(w, h, seed, mat) {
    const g = new THREE.Group();
    const rnd = U.rng(seed || 1);
    const m1 = mat || mats.graphite;
    const m2 = mats.metalDark;
    const count = 6 + Math.floor(rnd() * 9);
    for (let i = 0; i < count; i++) {
      const kind = rnd();
      let o;
      const bw = 0.12 + rnd() * Math.min(0.7, w * 0.5);
      const bh = 0.08 + rnd() * Math.min(0.5, h * 0.5);
      const bd = 0.04 + rnd() * 0.16;
      if (kind < 0.55) {
        o = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), rnd() > 0.5 ? m1 : m2);
        o.position.z = bd / 2;
      } else if (kind < 0.78) {
        o = new THREE.Mesh(new THREE.CylinderGeometry(bw * 0.3, bw * 0.3, bd * 1.6, 10), m2);
        o.rotation.x = Math.PI / 2;
        o.position.z = bd * 0.8;
      } else {
        o = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.6, bh * 0.25, bd * 0.6), mats.orange);
        o.position.z = bd / 2;
      }
      o.position.x = (rnd() - 0.5) * w * 0.86;
      o.position.y = (rnd() - 0.5) * h * 0.86;
      o.castShadow = true; o.receiveShadow = true;
      g.add(o);
    }
    // vent slats
    if (rnd() > 0.4) {
      const vent = new THREE.Group();
      const vw = Math.min(w * 0.4, 0.7), vh = Math.min(h * 0.4, 0.5);
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(vw, vh / 9, 0.03), m2);
        s.position.y = (i / 5 - 0.4) * vh;
        vent.add(s);
      }
      vent.position.set((rnd() - 0.5) * w * 0.5, (rnd() - 0.5) * h * 0.5, 0.09);
      g.add(vent);
    }
    return g;
  }

  /** Text decal on a plane. size in meters (height); width follows aspect. */
  function textPlane(text, opts) {
    opts = opts || {};
    const t = U.textTexture(text, {
      font: opts.font || 'Chakra Petch', weight: opts.weight || 700, size: opts.size || 72,
      color: opts.color || '#1c1e22', letterSpacing: opts.letterSpacing == null ? 0.12 : opts.letterSpacing,
      padding: opts.padding
    });
    const h = opts.height || 0.4;
    const w = h * t.userData.aspect;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      opacity: opts.opacity == null ? 1 : opts.opacity
    }));
    m.renderOrder = 2;
    return m;
  }

  function labelSign(lines, opts) {
    opts = opts || {};
    const t = U.textTexture(lines, {
      font: opts.font || 'Chakra Petch', weight: 600, size: opts.size || 44,
      color: opts.color || '#f2eee6', background: opts.background || 'rgba(8,12,18,0.82)',
      padding: 26, letterSpacing: 0.05
    });
    const h = opts.height || 0.5;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * t.userData.aspect, h), new THREE.MeshBasicMaterial({
      map: t, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide
    }));
    m.renderOrder = 3;
    return m;
  }

  /** Lightning-style glow beacon: sprite + core; optional real point light. */
  function beacon(color, size, opts) {
    opts = opts || {};
    const g = new THREE.Group();
    const col = new THREE.Color(color == null ? P.cyan : color);
    const core = new THREE.Mesh(new THREE.SphereGeometry(opts.coreSize || 0.09, 10, 8), new THREE.MeshBasicMaterial({ color: col }));
    core.toneMapped = false;
    g.add(core);
    const glow = U.glowSprite(col.getHex(), size || 1.4, 1.0, { fog: false });
    g.add(glow);
    if (opts.light) {
      const pl = new THREE.PointLight(col.getHex(), opts.lightIntensity || 6, opts.lightDistance || 14, 2);
      g.add(pl);
      g.userData.light = pl;
    }
    g.userData.core = core;
    g.userData.glow = glow;
    g.userData.baseColor = col.clone();
    g.userData.phase = opts.phase == null ? Math.random() * 6.28 : opts.phase;
    g.userData.speed = opts.speed == null ? 2.2 : opts.speed;
    g.userData.flicker = opts.flicker || 0;
    g.userData.update = function (t, mul) {
      const k = mul == null ? 1 : mul;
      const fl = g.userData.flicker
        ? (Math.sin(t * 13 + g.userData.phase) > 0.75 ? 0.35 : 1) * (0.8 + 0.2 * Math.sin(t * 2.1))
        : 1;
      const p = 0.78 + 0.22 * Math.sin(t * g.userData.speed + g.userData.phase);
      g.userData.glow.material.opacity = p * k * fl;
      if (g.userData.light) g.userData.light.intensity = (opts.lightIntensity || 6) * p * k * fl;
      core.scale.setScalar(0.85 + 0.15 * p);
    };
    return g;
  }

  /** Volumetric-looking light cone (additive, soft edges via alpha texture). */
  const coneTexture = (function () {
    let t = null;
    return function () {
      if (t) return t;
      t = U.drawCanvas(64, 128, (g, w, h) => {
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, 'rgba(255,255,255,0.95)');
        grd.addColorStop(0.35, 'rgba(190,220,255,0.28)');
        grd.addColorStop(1, 'rgba(160,200,255,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(w / 2 - 4, 0); g.lineTo(w / 2 + 4, 0);
        g.lineTo(w - 4, h); g.lineTo(4, h);
        g.closePath(); g.fill();
      }, { srgb: true });
      return t;
    };
  })();

  function lightCone(length, radius, color, opacity) {
    const geo = new THREE.ConeGeometry(radius, length, 24, 1, true);
    geo.translate(0, -length / 2, 0);
    const mat = new THREE.MeshBasicMaterial({
      map: coneTexture(), color: color == null ? 0xcfe4ff : color, transparent: true,
      opacity: opacity == null ? 0.16 : opacity, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = Math.PI; // point down -Y
    m.userData.length = length;
    return m;
  }

  function solarPanel(w, h) {
    const g = new THREE.Group();
    const base = bevelBox(w, h, 0.08, 0.02, mats.graphite);
    base.rotation.x = -Math.PI / 2;
    g.add(base);
    const cells = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, h * 0.94), mats.solar);
    cells.rotation.x = -Math.PI / 2;
    cells.position.y = 0.05;
    cells.receiveShadow = true;
    g.add(cells);
    // frame rails
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.07), mats.metalDark);
      rail.position.set(0, 0.02, s * h / 2);
      g.add(rail);
    }
    return g;
  }

  function dish(radius) {
    const g = new THREE.Group();
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push(new THREE.Vector2(t * radius, t * t * radius * 0.24));
    }
    const geo = new THREE.LatheGeometry(pts, 40);
    const surface = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: 0xd8d4c8, roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide,
      envMap: kit.envMap || null, envMapIntensity: 0.6
    }));
    surface.castShadow = true; surface.receiveShadow = true;
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = -radius * 0.24;
    g.add(surface);
    const rim = torus(radius, radius * 0.03, mats.metalDark, null, 6, 48);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
    const feed = strut(new THREE.Vector3(0, -radius * 0.2, 0), new THREE.Vector3(0, radius * 0.34, 0), radius * 0.025, mats.metalDark, 6);
    g.add(feed);
    const horn = cylinder(radius * 0.06, radius * 0.09, radius * 0.14, mats.graphite, 10);
    horn.position.y = radius * 0.36;
    g.add(horn);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const from = new THREE.Vector3(Math.cos(a) * radius * 0.86, -radius * 0.2, Math.sin(a) * radius * 0.86);
      const to = new THREE.Vector3(Math.cos(a) * radius * 0.18, -radius * 0.02, Math.sin(a) * radius * 0.18);
      g.add(strut(from, to, radius * 0.012, mats.metalDark, 4));
    }
    return g;
  }

  function tank(radius, length, mat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 8, 18), mat || mats.ceramic);
    g.add(body);
    for (const y of [-length * 0.28, length * 0.28]) {
      const band = torus(radius * 1.005, radius * 0.035, mats.metalDark, null, 6, 24);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      g.add(band);
    }
    return g;
  }

  function railing(length, height) {
    const g = new THREE.Group();
    const h = height || 1;
    const posts = Math.max(2, Math.round(length / 1.6));
    for (let i = 0; i <= posts; i++) {
      const x = -length / 2 + (i / posts) * length;
      const p = cylinder(0.03, 0.03, h, mats.metalDark, 6);
      p.position.set(x, h / 2, 0);
      g.add(p);
    }
    for (const y of [h, h * 0.55]) {
      const r = cylinder(0.025, 0.025, length, mats.metalDark, 6, { axis: 'x' });
      r.position.y = y;
      g.add(r);
    }
    return g;
  }

  function ladder(height, width) {
    const g = new THREE.Group();
    const w = width || 0.5;
    const h = height || 3;
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.06), mats.metalDark);
      r.position.set(s * w / 2, h / 2, 0);
      g.add(r);
    }
    const n = Math.floor(h / 0.32);
    for (let i = 1; i < n; i++) {
      const step = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, w, 6), mats.metalDark);
      step.rotation.z = Math.PI / 2;
      step.position.set(0, i * 0.32, 0);
      g.add(step);
    }
    return g;
  }

  function antenna(height) {
    const g = new THREE.Group();
    const h = height || 3;
    const mast = cylinder(0.025, 0.045, h, mats.metalDark, 8);
    mast.position.y = h / 2;
    g.add(mast);
    for (let i = 1; i <= 3; i++) {
      const y = (i / 3.4) * h;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.35 - i * 0.04, 5), mats.metal);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(0.1, y, 0);
      g.add(arm);
      const arm2 = arm.clone(); arm2.rotation.z = Math.PI / 2; arm2.rotation.y = Math.PI / 2;
      arm2.position.set(0, y, 0.1);
      g.add(arm2);
    }
    const tip = beacon(0xff4a3d, 0.7, { coreSize: 0.05, speed: 1.3 });
    tip.position.y = h;
    g.add(tip);
    g.userData.tip = tip;
    return g;
  }

  function floodlight(color, length, radius) {
    const g = new THREE.Group();
    const housing = bevelBox(0.34, 0.26, 0.22, 0.04, mats.graphite);
    g.add(housing);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 12), new THREE.MeshBasicMaterial({ color: 0xfff1d6 }));
    lens.position.z = 0.115;
    g.add(lens);
    const cone = lightCone(length || 9, radius || 3.4, color || 0xd6e4ff, 0.1);
    cone.rotation.x = 0;
    cone.position.z = 0.1;
    cone.rotation.y = Math.PI;
    // Build cone along +Z instead of -Y.
    cone.rotation.set(Math.PI / 2, 0, 0);
    g.add(cone);
    g.userData.cone = cone;
    return g;
  }

  function crate(w, h, d, mat) {
    const g = new THREE.Group();
    const b = bevelBox(w, h, d, 0.04, mat || mats.ceramicDirty);
    g.add(b);
    // edge frames
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, d + 0.03), mats.graphite);
      f.position.set(sx * w / 2, sy * h / 2, 0);
      g.add(f);
    }
    const label = textPlane('Δ-07', { height: Math.min(h * 0.3, 0.16), color: '#33363c', letterSpacing: 0.06 });
    label.position.set(0, 0, d / 2 + 0.012);
    g.add(label);
    return g;
  }

  function wheel(radius, width, matTire) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 24, 1, false), matTire || mats.rubber);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true; tire.receiveShadow = true;
    g.add(tire);
    // treads
    const treadGeo = new THREE.BoxGeometry(width * 0.96, radius * 0.16, radius * 0.22);
    const count = 18;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const t = new THREE.Mesh(treadGeo, mats.graphiteMatte);
      t.position.set(0, Math.cos(a) * radius * 0.99, Math.sin(a) * radius * 0.99);
      t.rotation.x = -a;
      t.castShadow = true;
      g.add(t);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width * 1.02, 14), mats.metalDark);
    hub.rotation.z = Math.PI / 2;
    g.add(hub);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.06, radius * 0.06, width * 1.04, 6), mats.metal);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(0, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
      g.add(bolt);
    }
    g.userData.spin = tire;
    return g;
  }

  function setShadows(root, cast, receive) {
    root.traverse((o) => {
      if (o.isMesh) { o.castShadow = cast !== false; o.receiveShadow = receive !== false; }
    });
    return root;
  }

  kit.init = function init(renderer, scene) {
    if (inited) return kit;
    inited = true;
    buildTextures();
    buildEnvironment(renderer, scene);
    buildMaterials();
    kit.mats = mats;
    kit.tex = tex;
    return kit;
  };

  Object.assign(kit, {
    buildTextures, buildEnvironment, buildMaterials, mesh, bevelBox, roundedShape, cylinder, sphere,
    strut, torus, rings, hatch, cable, greeble, textPlane, labelSign, beacon, lightCone,
    solarPanel, dish, tank, railing, ladder, antenna, floodlight, crate, wheel, setShadows
  });
  kit.materials = mats; // lazily filled by init; access kit.mats after init is safer
})();


/* ================= world.js ================= */
/*
 * SELENE-Δ — world field
 * Analytic lunar heightfield used by everything (terrain mesh, rover, props, minimap).
 * Pad flattening, crater bowls + rims, outpost site pads, distant ridge, minimap raster,
 * exploration grid, clear-area queries.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const L = MG.CONFIG.layout;

  const SEED = 2087;
  const PAD_Y = L.pad.y;
  const PAD_R = L.pad.r;
  const PAD_BLEND = L.pad.blend;

  /* ---------------------------------------------------------------- */
  /* Named + procedural craters                                        */
  /* ---------------------------------------------------------------- */
  const craters = [];
  function addCrater(x, z, r, depth, rim, seedOff) {
    craters.push({ x, z, r, depth, rim, seed: seedOff || 1 });
  }
  // Obelisk crater: a deep, broad bowl with a broken rim.
  addCrater(L.obelisk.x, L.obelisk.z, 24, 7.5, 2.2, 31);
  // Hand-placed large craters for silhouette interest.
  addCrater(96, 118, 26, 5.4, 1.4, 11);
  addCrater(-118, -206, 32, 6.2, 1.8, 12);
  addCrater(232, 146, 20, 4.2, 1.1, 13);
  addCrater(-246, -128, 18, 3.6, 1.0, 14);
  addCrater(58, -232, 15, 3.2, 0.8, 15);
  addCrater(-206, 196, 14, 2.8, 0.7, 16);
  addCrater(260, -12, 9, 2.0, 0.5, 17);
  addCrater(-168, 8, 8, 1.6, 0.4, 18);
  // Procedural small craters scattered by seeded rejection sampling.
  (function scatterCraters() {
    const rnd = U.rng(SEED + 5);
    let tries = 0;
    while (craters.length < 46 && tries < 600) {
      tries++;
      const a = rnd() * Math.PI * 2;
      const rr = 70 + Math.sqrt(rnd()) * 220;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (U.dist2(x, z, 0, 0) < 78) continue;
      let ok = true;
      for (const c of craters) {
        if (U.dist2(x, z, c.x, c.z) < (c.r + 14) * 1.1) { ok = false; break; }
      }
      if (!ok) continue;
      addCrater(x, z, 3.5 + rnd() * 9, 0.9 + rnd() * 2.4, 0.3 + rnd() * 0.7, 40 + craters.length);
    }
  })();

  /* ---------------------------------------------------------------- */
  /* Outpost + site flat pads                                          */
  /* ---------------------------------------------------------------- */
  const sitePads = [];
  function addSitePad(x, z, r, blend, lift) {
    sitePads.push({ x, z, r, blend, lift: lift == null ? 0 : lift });
  }
  addSitePad(L.archive.x, L.archive.z, 5, 9, 0);
  Object.keys(L.landmarks).forEach((k) => addSitePad(L.landmarks[k].x, L.landmarks[k].z, 9, 16, 0));
  L.relays.forEach((r) => addSitePad(r.x, r.z, 7, 14, 0));

  /* ---------------------------------------------------------------- */
  /* Base terrain (before pads)                                        */
  /* ---------------------------------------------------------------- */
  function ridgeMass(x, z, d) {
    if (d < 260) return 0;
    const k = U.smoothstep(260, 470, d);
    const ang = Math.atan2(z, x);
    const band = 0.55 + 0.45 * U.fbm(Math.cos(ang) * 3.1 + 8, Math.sin(ang) * 3.1 + 2, 4, 2.1, 0.55, SEED + 71);
    const ridge = U.ridged(x * 0.0042 + 3.3, z * 0.0042 - 1.7, 4, SEED + 9);
    return k * k * (14 + ridge * 68 * band);
  }

  function baseHeight(x, z) {
    const d = Math.sqrt(x * x + z * z);
    // broad rolling regolith
    let h = (U.fbm(x * 0.0045 + 11.3, z * 0.0045 - 7.1, 4, 2.07, 0.52, SEED) - 0.5) * 5.6;
    h += (U.fbm(x * 0.016 - 3.4, z * 0.016 + 9.8, 3, 2.2, 0.5, SEED + 4) - 0.5) * 1.1;
    // fine undulation
    h += (U.fbm(x * 0.07, z * 0.07, 2, 2.0, 0.5, SEED + 8) - 0.5) * 0.22;
    // distant ridge
    h += ridgeMass(x, z, d);
    // craters
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      const dx = x - c.x, dz = z - c.z;
      const dd = Math.sqrt(dx * dx + dz * dz);
      if (dd > c.r * 1.55) continue;
      const q = dd / c.r;
      const warp = 1 + (U.noise2(x * 0.05 + c.seed, z * 0.05, c.seed) - 0.5) * 0.16;
      const qw = q * warp;
      if (qw < 1) {
        const floor = -c.depth * (1 - qw * qw * qw) * (0.82 + 0.18 * U.noise2(x * 0.12, z * 0.12, c.seed));
        h += floor;
        // central mound for big craters
        if (c.r > 18) h += c.depth * 0.16 * Math.exp(-Math.pow(qw / 0.22, 2));
      } else {
        const t = U.saturate((qw - 1) / 0.55);
        const rimK = (1 - t) * (1 - t);
        h += c.rim * rimK * (0.7 + 0.3 * U.noise2(x * 0.09, z * 0.09, c.seed + 7));
      }
    }
    return h;
  }

  /* ---------------------------------------------------------------- */
  /* Final field: base + pads                                          */
  /* ---------------------------------------------------------------- */
  function heightAt(x, z) {
    let h = baseHeight(x, z);
    // Outpost pad: perfectly flat, softly blended.
    const dPad = Math.sqrt(x * x + z * z);
    if (dPad < PAD_BLEND + 6) {
      const k = 1 - U.smoothstep(PAD_R, PAD_BLEND, dPad);
      h = U.lerp(h, PAD_Y, k);
    }
    // Local site pads: gentle flattening to the surrounding level (keeps props stable).
    for (let i = 0; i < sitePads.length; i++) {
      const s = sitePads[i];
      const d = Math.sqrt((x - s.x) * (x - s.x) + (z - s.z) * (z - s.z));
      if (d < s.blend) {
        const k = 1 - U.smoothstep(s.r, s.blend, d);
        if (k > 0) {
          const ref = baseHeight(s.x, s.z) + s.lift;
          h = U.lerp(h, ref, k);
        }
      }
    }
    return h;
  }

  /* ---------------------------------------------------------------- */
  /* Normals                                                           */
  /* ---------------------------------------------------------------- */
  const _n = new THREE.Vector3();
  function normalAt(x, z, out) {
    const e = 0.6;
    const hL = heightAt(x - e, z), hR = heightAt(x + e, z);
    const hD = heightAt(x, z - e), hU = heightAt(x, z + e);
    const v = out || _n;
    return v.set(hL - hR, 2 * e, hD - hU).normalize();
  }
  function slopeAt(x, z) {
    const n = normalAt(x, z, new THREE.Vector3());
    return 1 - n.y;
  }

  /* ---------------------------------------------------------------- */
  /* Clearance: keep scatter off pads, pads, sites, spawn              */
  /* ---------------------------------------------------------------- */
  const reserved = [];
  reserved.push({ x: 0, z: 0, r: 72 });
  Object.values(L.landmarks).forEach((p) => reserved.push({ x: p.x, z: p.z, r: 20 }));
  L.relays.forEach((p) => reserved.push({ x: p.x, z: p.z, r: 14 }));
  reserved.push({ x: L.obelisk.x, z: L.obelisk.z, r: 34 });
  function isClear(x, z, radius) {
    radius = radius || 0;
    for (let i = 0; i < reserved.length; i++) {
      const r = reserved[i];
      if (U.dist2(x, z, r.x, r.z) < r.r + radius) return false;
    }
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* Minimap raster (hypsometric + hillshade)                          */
  /* ---------------------------------------------------------------- */
  const MAP_SIZE = 256;
  const MAP_EXTENT = 300; // covers [-300,300]
  let minimap = null;
  let minimapInfo = null;
  function buildMinimap() {
    const S = MAP_SIZE;
    const c = U.makeCanvas(S);
    const g = U.ctx2d(c);
    const img = g.createImageData(S, S);
    const step = (MAP_EXTENT * 2) / S;
    const hs = new Float32Array(S * S);
    let minH = 1e9, maxH = -1e9;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const x = -MAP_EXTENT + (px + 0.5) * step;
        const z = -MAP_EXTENT + (py + 0.5) * step;
        const h = heightAt(x, z);
        hs[py * S + px] = h;
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }
    const lx = -0.65, ly = 0.55, lz = -0.55;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const h = hs[py * S + px];
        const t = U.saturate((h - minH) / (maxH - minH || 1));
        // night-vision holo palette: deep teal low, pale cyan high
        let r = U.lerp(8, 116, t * t);
        let gg = U.lerp(20, 196, t);
        let b = U.lerp(26, 186, t);
        const hl = hs[py * S + Math.max(0, px - 1)];
        const hr = hs[py * S + Math.min(S - 1, px + 1)];
        const hd = hs[Math.max(0, py - 1) * S + px];
        const hu = hs[Math.min(S - 1, py + 1) * S + px];
        const nx = (hl - hr) / (2 * step), nz = (hd - hu) / (2 * step);
        const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
        const shade = U.saturate((nx * lx + 1 * ly + nz * lz) * inv * 1.35 + 0.12);
        r *= 0.35 + shade * 0.9;
        gg *= 0.35 + shade * 0.9;
        b *= 0.35 + shade * 0.9;
        // contour bands
        const band = (h * 0.85) % 1;
        const line = band < 0.055 ? 1.18 : 1;
        const i = (py * S + px) * 4;
        img.data[i] = U.clamp(r * line, 0, 255);
        img.data[i + 1] = U.clamp(gg * line, 0, 255);
        img.data[i + 2] = U.clamp(b * line, 0, 255);
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // pad + site rings
    const toPx = (v) => ((v + MAP_EXTENT) / (MAP_EXTENT * 2)) * S;
    g.strokeStyle = 'rgba(124,247,230,0.55)';
    g.lineWidth = 1;
    g.beginPath(); g.arc(toPx(0), toPx(0), (PAD_R / (MAP_EXTENT * 2)) * S, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,178,107,0.5)';
    Object.values(L.landmarks).forEach((p) => {
      g.beginPath(); g.arc(toPx(p.x), toPx(p.z), 2.2, 0, Math.PI * 2); g.stroke();
    });
    minimap = c;
    minimapInfo = { size: S, extent: MAP_EXTENT, minH, maxH, step };
    return c;
  }

  /* ---------------------------------------------------------------- */
  /* Exploration grid                                                  */
  /* ---------------------------------------------------------------- */
  const EXP = 64; // 64x64 cells over [-300,300]
  const explored = new Uint8Array(EXP * EXP);
  let exploredCount = 0;
  const explore = (MG.explore = {
    size: EXP,
    extent: MAP_EXTENT,
    cells: explored,
    mark(x, z, r) {
      r = r || 18;
      const cell = (MAP_EXTENT * 2) / EXP;
      const x0 = Math.max(0, Math.floor((x - r + MAP_EXTENT) / cell));
      const x1 = Math.min(EXP - 1, Math.floor((x + r + MAP_EXTENT) / cell));
      const z0 = Math.max(0, Math.floor((z - r + MAP_EXTENT) / cell));
      const z1 = Math.min(EXP - 1, Math.floor((z + r + MAP_EXTENT) / cell));
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
        const i = cz * EXP + cx;
        if (!explored[i]) { explored[i] = 1; exploredCount++; }
      }
    },
    sample(x, z) {
      if (x < -MAP_EXTENT || x > MAP_EXTENT || z < -MAP_EXTENT || z > MAP_EXTENT) return false;
      const cell = (MAP_EXTENT * 2) / EXP;
      const cx = Math.min(EXP - 1, Math.max(0, Math.floor((x + MAP_EXTENT) / cell)));
      const cz = Math.min(EXP - 1, Math.max(0, Math.floor((z + MAP_EXTENT) / cell)));
      return explored[cz * EXP + cx] === 1;
    },
    pct() { return exploredCount / (EXP * EXP); },
    reset() { explored.fill(0); exploredCount = 0; }
  });

  /* ---------------------------------------------------------------- */
  /* Public world API                                                  */
  /* ---------------------------------------------------------------- */
  const world = (MG.world = {
    heightAt, normalAt, baseHeight, slopeAt, isClear,
    craters, sitePads, reserved,
    mapExtent: MAP_EXTENT,
    padY: PAD_Y,
    get minimap() { return minimap; },
    get minimapInfo() { return minimapInfo; },
    buildMinimap,
    /** Find a clear, walkable point near (x,z): rings outward. */
    findClear(x, z, r, maxDist) {
      r = r || 1.2;
      const step = 2.5;
      const max = maxDist || 30;
      if (isClear(x, z, r)) return { x, z };
      for (let d = step; d < max; d += step) {
        const n = Math.max(8, Math.round((Math.PI * 2 * d) / step));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
          if (isClear(px, pz, r)) return { x: px, z: pz };
        }
      }
      return { x, z };
    },
    /** Loose Y placement for a prop: terrain surface with optional sink. */
    placeY(x, z, sink) { return heightAt(x, z) - (sink || 0); }
  });

  /* Ridge wall beyond the boundary: gentle push-back for any mover. */
  world.boundary = L.boundary;
  world.clampToBoundary = function (pos, radius) {
    const lim = L.boundary - (radius || 0);
    const d = Math.hypot(pos.x, pos.z);
    if (d > lim) {
      const k = lim / d;
      pos.x *= k; pos.z *= k;
      return true;
    }
    return false;
  };

  explore.mark(0, 0, 46);
  explore.mark(L.spawn.x, L.spawn.z, 24);
})();


/* ================= data.js ================= */
/*
 * SELENE-Δ — narrative data
 * Lore entries keyed by scannable id, shard texts, relay texts, archive logs, intro copy.
 * All citizen-facing text is Chinese; technical micro-labels stay Latin.
 */
(function () {
  'use strict';
  const MG = window.MG;

  const lore = (MG.lore = {
    /* ---------------- Outpost (station.js) ---------------- */
    hub: {
      title: '中央枢纽 · 静海站',
      en: 'CENTRAL HUB',
      category: 'station',
      kind: '结构',
      text: 'SELENE-Δ 的中央枢纽，也是全站唯一在月昼与月夜之间不间断供电的舱段。双层壳体之间填充了十二厘米的烧结月壤，用来挡住昼夜近三百度的温差。舱门内侧刻着建站那年的全体名单，四十七个名字，如今只剩下十一个还留在月面。'
    },
    hab: {
      title: '居住舱 · 晨昏线',
      en: 'HABITAT MODULE',
      category: 'station',
      kind: '居住',
      text: '六名乘员的私人舱室围成一圈，中央是一间不到九平方米的公共室。舷窗朝地球，锁定了永远停在同一方位的蓝色。太阳风警报那天，乘员从这里撤离，桌上还留着半壶没喝完的茶。'
    },
    lab: {
      title: '月壤实验室',
      en: 'REGOLITH LAB',
      category: 'station',
      kind: '科研',
      text: '实验室负责烧结月壤、提取氧与金属。三号样品柜里封着一段从方碑表面取下的黑色岩芯，硬度超出所有已知月岩，切割它的金刚石锯片至今还卡在里面。值班记录的最后一行写着：样品在发热。'
    },
    greenhouse: {
      title: '温室 · 第一片叶子',
      en: 'GREENHOUSE',
      category: 'station',
      kind: '生态',
      text: '在月面种活一株小麦，人类花了四十年。温室的补光灯永远是粉紫色的，因为在月昼的强光里，只有这盏灯的颜色能让乘员想起地球的黄昏。撤离时没人忍心关掉它。'
    },
    airlock: {
      title: '气闸 · 十七号门',
      en: 'AIRLOCK 17',
      category: 'station',
      kind: '通道',
      text: '全站最大的气闸，能同时容纳两台探测车。内侧墙上的每一道划痕都对应一次出舱任务，最早的一道刻于 2061 年，最晚的一道停在三周前。门框上方的黄灯一直在闪，像是有人忘了关。'
    },
    solar: {
      title: '太阳能阵列 · 月昼供电',
      en: 'SOLAR ARRAY',
      category: 'station',
      kind: '能源',
      text: '一百二十八块面板，倾角随太阳高度自动调整。月昼十四天，阵列的发电量足以让全站满负荷运转；月夜十四天，则靠三组同位素电池。阵列西侧的两块面板在撤离后被微陨石击穿，缺口边缘已经熔成了一层玻璃。'
    },
    dish: {
      title: '深空通信天线 · 指向地球',
      en: 'DEEP SPACE DISH',
      category: 'station',
      kind: '通信',
      text: '十二米口径，锁定的不是地球，而是拉格朗日点上的中继卫星。撤离之后，它仍在按程序每十九分钟转动一次，向无人的中继发送静默握手。三周里，回传的只有一段规律的低频结构信号，像是从月壳深处传上来的心跳。'
    },
    landing: {
      title: '降落场 · 月兔七号的起点',
      en: 'LANDING PAD',
      category: 'station',
      kind: '起降',
      text: '七年前，月兔七号从这座着陆器上被吊装到月面。着陆器的四条支腿至今仍压出半米深的凹坑，因为着陆时的反推把表层的松散月壤全部吹开了。现在它是一处安静的地标，燃料早已排空。'
    },
    cargo: {
      title: '货运场 · 未拆封的补给',
      en: 'CARGO YARD',
      category: 'station',
      kind: '物流',
      text: '三只集装箱里装着下一批乘员的生活物资，封条完好。撤离命令下达得太急，没人来得及把它们推进仓。箱子外侧的温控指示灯还在工作，仿佛下一班接驳船随时会来。'
    },
    archive: {
      title: '档案终端 · 静海站记忆库',
      en: 'ARCHIVE TERMINAL',
      category: 'station',
      kind: '档案',
      text: '全站的数据都汇总在这台终端里：舱压曲线、月壤样本、乘员日记，以及那段无法解释的结构信号。撤离前，乘员把档案设为公开只读，像是在给后来的人留一封很长的信。'
    },

    /* ---------------- Relays (tech.js) ---------------- */
    'relay-a': {
      title: '中继信标 A · 西谷',
      en: 'RELAY A',
      category: 'relay',
      kind: '中继',
      text: '信标 A 立在静海西侧的谷地里，覆盖站区与方碑之间的盲区。它的信号灯是暗的——需要探测车靠近，用车身接口向它注入一段同步码，才能重新唤醒。'
    },
    'relay-b': {
      title: '中继信标 B · 北岭',
      en: 'RELAY B',
      category: 'relay',
      kind: '中继',
      text: '信标 B 是三者中最高的一座，天线指向东南方的方碑。它的电池还剩百分之十七，铭牌上串着一行被磨掉的序列号。唤醒它，等于在静海北侧重新点亮一盏灯。'
    },
    'relay-c': {
      title: '中继信标 C · 南缘',
      en: 'RELAY C',
      category: 'relay',
      kind: '中继',
      text: '信标 C 的基座里嵌着一枚被动共振腔，靠近时能听到极轻的嗡鸣。它是三座信标里最早建成的，比人类第一次踏足静海还要早——这一点，没有人解释得清。'
    },

    /* ---------------- Obelisk (tech.js) ---------------- */
    obelisk: {
      title: '无名方碑',
      en: 'THE MONOLITH',
      category: 'obelisk',
      kind: '遗迹',
      text: '方碑高约十八米，表面是一种比钻石更硬的黑岩，没有任何接缝。它不属于已知的任何人造物，也没有被任何一次月面任务记录过。三座中继组成的三角一旦闭合，它就醒了。'
    },

    /* ---------------- Landmarks (landmarks.js) ---------------- */
    wreck: {
      title: '废弃探测车 · 未归队',
      en: 'LOST ROVER',
      category: 'landmark',
      kind: '残骸',
      text: '这不是月兔系列。它的轮毂造型、悬架结构和编号字体都对不上任何一版设计图。车身上没有撞击痕，也没有事故记录——它只是停在这里，像在等一个再也不会来的指令。'
    },
    probe: {
      title: '低温钻探器 · 永夜区样本',
      en: 'CRYO DRILL PROBE',
      category: 'landmark',
      kind: '科研',
      text: '钻探器停在南缘的一处永久阴影带里，钻杆已经做到三百二十米深。样本管外壁结着一层霜——在几乎没有大气的月面，霜意味着下面确实有冰。它的指示灯还在以极慢的频率呼吸。'
    },
    observatory: {
      title: '太阳风观测站',
      en: 'SOLAR WIND OBSERVATORY',
      category: 'landmark',
      kind: '观测',
      text: '观测站已经连续七年记录太阳风粒子的通量。撤离之后，它的数据仍在往星上缓存里写，只是没有人来读了。站顶的薄箔天线被粒子轰出了网格状的坑。'
    },
    lookout: {
      title: '环形山瞭望点',
      en: 'RIM LOOKOUT',
      category: 'landmark',
      kind: '地标',
      text: '站在这里能看见方碑所在的环形山。乘员把一座旧的天线基座改成了瞭望台，用橙色油漆在岩壁上刷了一条水平线——那是月平线，也是他们下班前最后看一眼的地方。'
    },

    /* ---------------- Tech extras ---------------- */
    'shard-any': {
      title: '数据棱镜',
      en: 'DATA PRISM',
      category: 'shard',
      kind: '数据',
      text: '一枚悬浮的数据棱镜，内部封存着一段被丢弃的观测记录。靠近即可自动采集。'
    }
  });

  const shardNames = (MG.data = MG.data || {});
  shardNames.shardNames = [
    '月壤样品 · 静海 07', '舱压曲线 · 缺口', '未发送的最后一封信', '方碑表面热成像',
    '温室光谱 · 粉色偏移', '太阳风通量 · 异常峰值', '月兔七号首航日志', '环形山声纹',
    '中继同步码 · 残段', '乘员七号的口哨', '着陆器反推羽流', '月壳低频结构信号'
  ];
  shardNames.shardTexts = [
    '第 07 号样品取自静海中部，颗粒比预期更圆。像是被水磨过。',
    '舱压曲线在撤离前九小时有一次异常波动，幅度很小，频率却与方碑的嗡鸣一致。',
    '致地面：如果你们读到这封，请转告我妻子，月亮其实没有想象中那么冷。',
    '热成像显示方碑内部有一个持续的热源，温度恒定在摄氏二十一度。',
    '温室的光谱记录里，粉色补光灯下的小麦生长速度比白光快了百分之十一。',
    '太阳风通量出现了一次不属于任何已知活动的峰值，持续了七分钟。',
    '首航日志第一页只有一句话：轮子着地的时候，我听见了一声很轻的叹息。',
    '环形山的声纹被录成了一段低频。放大之后，它听起来像两个音节，重复了三次。',
    '这是中继同步码的残段。三座信标各持一段，拼起来就是一把钥匙。',
    '乘员七号在出舱时会吹口哨，音频档案里存了四十七段。最后一段在撤离前一晚。',
    '反推羽流把着陆点周围的月壤吹成了放射状，形状像一朵花。',
    '方碑下方三百米处存在一个低密度空腔，反射波显示它是有边界的。'
  ];
  shardNames.relayTexts = {
    'relay-a': '信标 A 苏醒。你听见一段被压得很低的同步码，像有人在很远的地方敲了一下金属。',
    'relay-b': '信标 B 苏醒。扇区灯依次亮起，三公里的月面被切成一条条橙色的光带。',
    'relay-c': '信标 C 苏醒。基座里的共振腔开始震动，频率和方碑的嗡鸣完全一致。'
  };
  shardNames.relayAll = '三角闭合。静海的三束光在方碑上方交汇，空气中出现了一段不属于任何语言的音节。';

  shardNames.intro = {
    eyebrow: 'SELENE-Δ · 静海前哨',
    title: '月面前哨',
    sub: '2087 年，静海。',
    paragraphs: [
      '你在月昼的第四天醒来。乘员们三天前因太阳风警报紧急撤离，把整座前哨留给了你和月兔七号。',
      '值班表上只剩下一条指令：确认中继站状态。可深空天线在三周前收到一段规律的低频结构信号，来源指向环形山深处的一座无名方碑。',
      '驾驶月兔七号，沿着环形山的边缘走一圈。扫描感兴趣的东西，收集散落的数据棱镜，点亮三座中继信标。然后，去看看那座方碑。'
    ],
    controlLines: [
      ['W A S D / 方向键', '驾驶 · 转向'],
      ['SHIFT', '加速'],
      ['鼠标拖动 / Q E', '环视'],
      ['滚轮', '缩放镜头'],
      ['E', '扫描 · 交互'],
      ['M', '全息地图'],
      ['TAB', '档案'],
      ['P', '摄影模式']
    ],
    start: '开始任务',
    skip: '直接出发'
  };

  shardNames.logs = [
    { id: 'log-1', day: '2087.061', title: '值班第一天', text: '轮到我留下来。其实没什么可怕的，月面很安静，安静到能听见自己心跳。' },
    { id: 'log-2', day: '2087.064', title: '信号', text: '深空天线又捕获了一次结构信号。频率很低，像心跳。我把它存进了档案。' },
    { id: 'log-3', day: '2087.067', title: '中继', text: '三座信标都离线了。如果要去方碑，得先把它们一个一个唤醒。' },
    { id: 'log-4', day: '2087.069', title: '方碑', text: '我离它还有两百多米。它没有影子，或者说它的影子是反的。我不敢再靠近。' },
    { id: 'log-5', day: '2087.071', title: '萤-3', text: '我把萤-3放出去了。它比我想象的更能说话，也许是我太安静了。' },
    { id: 'log-6', day: '2087.074', title: '今晚', text: '如果三座信标同时亮起，我就把车开到环形山边上，看一眼。就一眼。' }
  ];
  shardNames.finale = [
    '三束光在方碑上方交汇。',
    '静海的月壤开始发光，像有人在下面点亮了一整片星空。',
    '方碑的表面裂开第一道纹路，露出一段比人类历史更长的刻痕。',
    '你没有读懂它。但你确定，它一直在等一个愿意走近的人。',
    '萤-3 在你耳边轻轻说：我们回家吧，明天再来。'
  ];
  shardNames.categories = {
    station: { label: '前哨站', color: '#7cf7e6', glyph: '◈' },
    landmark: { label: '遗迹与残骸', color: '#ffb26b', glyph: '△' },
    relay: { label: '中继信标', color: '#ff6a2b', glyph: '⌁' },
    obelisk: { label: '无名方碑', color: '#b79bff', glyph: '◇' },
    shard: { label: '数据棱镜', color: '#ccfff8', glyph: '▣' }
  };
  shardNames.hints = {
    hub: '中央枢纽的灯还亮着。要不要靠近扫一下？',
    hab: '居住舱的舷窗朝着地球。进去看看吗？',
    lab: '实验室里有一段不该存在的岩芯。',
    greenhouse: '温室里的补光灯还开着，乘员走得真急。',
    airlock: '气闸的警示灯在闪，不知道是故障还是谁忘了关。',
    solar: '太阳能阵列的缺口边缘被熔成了玻璃，像是被什么东西击中过。',
    dish: '天线还在每十九分钟转一次。它到底在跟谁说话？',
    landing: '着陆场那边有月兔七号的第一道车辙。',
    cargo: '货运场的补给还没拆封，下一班接驳船大概不会来了。',
    archive: '档案终端在弧形窗下面。那里可能有撤离前的记录。',
    wreck: '西北方向的深坑里有一台不是我们的探测车。',
    probe: '南缘的阴影带里，有个东西在结霜。',
    observatory: '东北方向有一座观测站，天线被太阳风打烂了。',
    lookout: '西边环形山的边缘，有人用橙色油漆画了一条线。',
    'relay-a': '信标 A 停在西谷里。先把灯点起来吧。',
    'relay-b': '北岭那座信标高一些，电池快没电了。',
    'relay-c': '南缘的信标基座会响。你有没有听见？',
    obelisk: '如果你把三座中继都点亮，方碑应该会回应我们。',
    shard: '有一枚数据棱镜就在附近，悬浮着，像一块冰。'
  };
  shardNames.scanHint = {
    station: '按 E 扫描舱段',
    landmark: '按 E 记录遗迹',
    relay: '按 E 唤醒中继',
    obelisk: '按 E 观测方碑',
    shard: '靠近自动采集'
  };
  shardNames.droneName = '萤-3';
  shardNames.roverName = '月兔七号';
})();


/* ================= post.js ================= */
/*
 * SELENE-Δ — custom render pipeline
 * HDR scene target (MSAA) → soft-knee bright pass → 3-level separable gaussian bloom
 * → composite: lens distortion + chromatic aberration + ACES tonemap + sRGB + grade
 *   (teal shadows / warm highlights) + vignette + film grain + scanlines + letterbox.
 * No addons. Own shaders. Handles resize + quality + context loss.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;

  const post = (MG.systems.post = {});
  MG.post = post;

  const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

  const BRIGHT_FRAG = `
uniform sampler2D tDiffuse;
uniform float threshold;
uniform float knee;
uniform float exposure;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb * exposure;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp(l - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float contrib = max(soft, l - threshold) / max(l, 1e-4);
  gl_FragColor = vec4(c * contrib, 1.0);
}`;

  const BLUR_FRAG = `
uniform sampler2D tDiffuse;
uniform vec2 dir;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
  sum += texture2D(tDiffuse, vUv + dir * 1.384615) .rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv - dir * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv + dir * 3.230769).rgb * 0.070270;
  sum += texture2D(tDiffuse, vUv - dir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}`;

  const DOWN_FRAG = `
uniform sampler2D tDiffuse;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 4.0;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x, -texel.y)).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x, -texel.y)).rgb;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x,  texel.y)).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x,  texel.y)).rgb;
  gl_FragColor = vec4(sum / 8.0, 1.0);
}`;

  const UP_FRAG = `
uniform sampler2D tDiffuse;
uniform sampler2D tBase;
uniform vec2 texel;
uniform float radius;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 4.0;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x, -texel.y) * radius).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x, -texel.y) * radius).rgb;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x,  texel.y) * radius).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x,  texel.y) * radius).rgb;
  vec3 base = texture2D(tBase, vUv).rgb;
  gl_FragColor = vec4(base + sum / 8.0, 1.0);
}`;

  const COMPOSITE_FRAG = `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 resolution;
uniform float time;
uniform float bloomStrength;
uniform float exposure;
uniform float vignette;
uniform float grain;
uniform float scanline;
uniform float aberration;
uniform float distortion;
uniform float flash;
uniform float letterbox;
uniform vec3 flashColor;
uniform float speedFX;
uniform float saturation;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float fade;
varying vec2 vUv;

vec3 aces(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec2 uv = vUv;
  vec2 centered = uv - 0.5;
  float r2 = dot(centered, centered);

  // subtle barrel distortion
  vec2 duv = uv + centered * r2 * distortion;

  // speed streaks
  if (speedFX > 0.001) {
    vec2 sdir = normalize(centered + 1e-5) * 0.0016 * speedFX;
    float w = 0.0;
    vec2 acc = vec2(0.0);
    for (int i = 1; i <= 5; i++) {
      float fi = float(i);
      acc += duv - sdir * fi * fi * 0.5;
      w += 1.0;
    }
    // sample but weight center high
    vec3 streak = vec3(0.0);
    for (int i = 1; i <= 4; i++) {
      float fi = float(i);
      streak += texture2D(tScene, duv - sdir * fi).rgb;
    }
    streak /= 4.0;
    // handled below via mix on final color
  }

  // chromatic aberration
  float ca = aberration * (0.35 + r2 * 1.8);
  vec3 scene;
  scene.r = texture2D(tScene, duv + centered * ca).r;
  scene.g = texture2D(tScene, duv).g;
  scene.b = texture2D(tScene, duv - centered * ca).b;

  if (speedFX > 0.001) {
    vec2 sdir = normalize(centered + 1e-5) * 0.0022 * speedFX;
    vec3 streak = vec3(0.0);
    for (int i = 1; i <= 5; i++) {
      streak += texture2D(tScene, duv - sdir * float(i)).rgb;
    }
    streak /= 5.0;
    scene = mix(scene, streak, 0.28 * speedFX);
  }

  vec3 bloom;
  bloom.r = texture2D(tBloom, duv + centered * ca * 1.6).r;
  bloom.g = texture2D(tBloom, duv).g;
  bloom.b = texture2D(tBloom, duv - centered * ca * 1.6).b;

  vec3 color = scene + bloom * bloomStrength;
  color *= exposure;
  color = aces(color);

  // grade: teal shadows, warm highlights, filmic contrast
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 shadow = color + shadowTint * (1.0 - smoothstep(0.0, 0.42, luma)) * 0.16;
  vec3 high = shadow + highlightTint * smoothstep(0.45, 1.0, luma) * 0.08;
  color = high;
  color = mix(vec3(luma), color, saturation);
  color = (color - 0.5) * 1.045 + 0.5;

  // vignette
  float vig = smoothstep(0.95, 0.28, r2 * (1.0 + vignette));
  color *= mix(1.0, vig, clamp(vignette * 1.35, 0.0, 1.0));

  color = toSRGB(max(color, 0.0));

  // grain (animated, luminance dependent)
  float g = hash21(uv * resolution + fract(time) * 91.7);
  color += (g - 0.5) * grain * (0.55 + 0.45 * (1.0 - luma));

  // scanlines
  color *= 1.0 - scanline * (0.5 + 0.5 * sin(uv.y * resolution.y * 3.14159));

  // flash
  color = mix(color, flashColor, clamp(flash, 0.0, 1.0));

  // fade / letterbox
  color *= 1.0 - fade;
  float bars = letterbox * 0.5;
  float barMask = step(bars, uv.y) * step(uv.y, 1.0 - bars);
  color *= barMask;

  gl_FragColor = vec4(color, 1.0);
}`;

  let renderer, camera, scene;
  let sceneRT, brightRT, downRT = [], upRT = [];
  let brightMat, blurMat, downMat, upMat, compMat, quad, quadScene, quadCam;
  let quality = 'high';
  let levels = 4;
  const uniforms = {
    tScene: { value: null }, tBloom: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    time: { value: 0 }, bloomStrength: { value: 0.62 }, exposure: { value: 1.05 },
    vignette: { value: 0.55 }, grain: { value: 0.035 }, scanline: { value: 0.012 },
    aberration: { value: 0.0016 }, distortion: { value: 0.035 }, flash: { value: 0 },
    letterbox: { value: 0 }, flashColor: { value: new THREE.Color(0xcfe8ff) },
    speedFX: { value: 0 }, saturation: { value: 1.06 },
    shadowTint: { value: new THREE.Color(0.06, 0.16, 0.22) },
    highlightTint: { value: new THREE.Color(0.16, 0.1, 0.03) },
    fade: { value: 0 }
  };

  const mkRT = (w, h, opts) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), Object.assign({
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false
  }, opts || {}));

  function makeQuad() {
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    quadScene = new THREE.Scene();
    quadScene.add(quad);
    quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  function build(w, h) {
    const pr = renderer.getPixelRatio();
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    const samples = quality === 'high' ? 4 : quality === 'medium' ? 2 : 0;
    if (sceneRT) sceneRT.dispose();
    sceneRT = mkRT(W, H, { samples, depthBuffer: true, stencilBuffer: false });
    const bw = Math.max(1, W >> 1), bh = Math.max(1, H >> 1);
    if (brightRT) brightRT.dispose();
    brightRT = mkRT(bw, bh, { depthBuffer: false });
    downRT.forEach((r) => r.dispose());
    upRT.forEach((r) => r.dispose());
    downRT = []; upRT = [];
    levels = quality === 'low' ? 2 : 4;
    let cw = bw, ch = bh;
    for (let i = 0; i < levels; i++) {
      downRT.push(mkRT(cw, ch, { depthBuffer: false }));
      upRT.push(mkRT(cw, ch, { depthBuffer: false }));
      cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1);
    }
    uniforms.resolution.value.set(W, H);
    compMat.uniforms.resolution.value.set(W, H);
    // Actually composite renders to screen; resolution should be CSS-ish pixel dims
  }

  post.init = function init(_renderer, _scene, _camera) {
    renderer = _renderer; scene = _scene; camera = _camera;
    makeQuad();

    brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, threshold: { value: 0.72 }, knee: { value: 0.35 },
        exposure: { value: 1.0 }
      },
      vertexShader: VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false
    });
    blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false
    });
    downMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2() } },
      vertexShader: VERT, fragmentShader: DOWN_FRAG, depthTest: false, depthWrite: false
    });
    upMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tBase: { value: null }, texel: { value: new THREE.Vector2() }, radius: { value: 1.0 } },
      vertexShader: VERT, fragmentShader: UP_FRAG, depthTest: false, depthWrite: false
    });
    compMat = new THREE.ShaderMaterial({
      uniforms: uniforms, vertexShader: VERT, fragmentShader: COMPOSITE_FRAG,
      depthTest: false, depthWrite: false
    });
    post.material = compMat;
    post.uniforms = uniforms;
    const sz = renderer.getSize(new THREE.Vector2());
    build(sz.x, sz.y);
    post.ready = true;
  };

  function pass(mat, target) {
    quad.material = mat;
    renderer.setRenderTarget(target || null);
    renderer.render(quadScene, quadCam);
  }

  post.resize = function resize(w, h) {
    if (!post.ready) return;
    build(w || window.innerWidth, h || window.innerHeight);
  };
  post.setQuality = function setQuality(q) {
    quality = q || 'high';
    post.resize(window.innerWidth, window.innerHeight);
  };
  post.setLetterbox = function (k) { uniforms.letterbox.value = k; };
  post.flash = function (v) { uniforms.flash.value = Math.max(uniforms.flash.value, v); };
  post.setExposure = function (e) { uniforms.exposure.value = e; };
  post.setFade = function (v) { uniforms.fade.value = v; };
  post.setSpeedFX = function (v) { uniforms.speedFX.value = v; };
  post.bloomStrength = function (v) { uniforms.bloomStrength.value = v; };

  const _size = new THREE.Vector2();
  post.render = function render(dt, t) {
    if (!post.ready) return;
    renderer.getSize(_size);
    // 1. scene → HDR target
    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    // 2. bright pass
    brightMat.uniforms.tDiffuse.value = sceneRT.texture;
    pass(brightMat, brightRT);

    // 3. downsample chain
    let src = brightRT;
    for (let i = 0; i < downRT.length; i++) {
      downMat.uniforms.tDiffuse.value = src.texture;
      downMat.uniforms.texel.value.set(1 / src.width, 1 / src.height);
      pass(downMat, downRT[i]);
      src = downRT[i];
    }

    // 4. blur last level + upsample chain
    let strong = downRT[downRT.length - 1];
    blurMat.uniforms.tDiffuse.value = strong.texture;
    blurMat.uniforms.dir.value.set(1 / strong.width, 0);
    pass(blurMat, upRT[upRT.length - 1]);
    blurMat.uniforms.tDiffuse.value = upRT[upRT.length - 1].texture;
    blurMat.uniforms.dir.value.set(0, 1 / strong.height);
    pass(blurMat, strong);
    let bloomTex = strong.texture;
    for (let i = downRT.length - 2; i >= 0; i--) {
      upMat.uniforms.tDiffuse.value = bloomTex;
      upMat.uniforms.tBase.value = downRT[i].texture;
      upMat.uniforms.texel.value.set(1 / downRT[i].width * 1.0, 1 / downRT[i].height * 1.0);
      upMat.uniforms.radius.value = 1.0;
      pass(upMat, upRT[i]);
      bloomTex = upRT[i].texture;
    }

    // 5. composite to screen
    uniforms.tScene.value = sceneRT.texture;
    uniforms.tBloom.value = bloomTex;
    uniforms.resolution.value.set(_size.x * renderer.getPixelRatio(), _size.y * renderer.getPixelRatio());
    uniforms.time.value = t;
    uniforms.flash.value *= Math.max(0, 1 - dt * 3.2);
    pass(compMat, null);
    renderer.setRenderTarget(null);
  };

  post.dispose = function () {
    [sceneRT, brightRT].forEach((r) => r && r.dispose());
    downRT.forEach((r) => r.dispose());
    upRT.forEach((r) => r.dispose());
  };
})();


/* ================= rover.js ================= */
/*
 * SELENE-Δ — 月兔七号 rover (hero asset + vehicle dynamics)
 * Six-wheel rocker-bogie style chassis, articulated suspension, spinning wheels,
 * chassis pitch/roll on terrain, dust, headlights, beacon. Arcade feel: responsive but
 * weighty, with boost, braking, and a gentle body sway.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const P = MG.CONFIG.palette;
  const L = MG.CONFIG.layout;

  const rover = (MG.systems.rover = {});
  let mats = null;

  function buildRover() {
    mats = MG.kit.mats;
    const root = new THREE.Group();
    root.name = 'rover-root';
    // body pivot lets us lean without moving wheels
    const body = new THREE.Group();
    body.name = 'rover-body';
    root.add(body);

    /* ---- Chassis frame ---- */
    const chassis = MG.kit.bevelBox(2.9, 0.42, 4.3, 0.12, mats.graphite);
    chassis.position.y = 1.0;
    body.add(chassis);
    // lower skid plate
    const skid = MG.kit.bevelBox(2.5, 0.2, 3.6, 0.06, mats.graphiteMatte);
    skid.position.y = 0.86;
    body.add(skid);
    // upper deck
    const deck = MG.kit.bevelBox(2.3, 0.18, 2.6, 0.08, mats.metalDark);
    deck.position.set(0, 1.34, -0.2);
    body.add(deck);
    // side rails / orange accents
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 3.9), mats.orange);
      rail.position.set(s * 1.47, 1.06, 0);
      rail.castShadow = true;
      body.add(rail);
    }

    /* ---- Cabin / pressure pod (front) ---- */
    const pod = MG.kit.bevelBox(2.1, 1.5, 2.5, 0.32, mats.ceramic);
    pod.position.set(0, 1.86, 0.72);
    body.add(pod);
    // chamfered nose
    const nose = MG.kit.bevelBox(1.7, 1.0, 0.9, 0.26, mats.ceramicPlain);
    nose.position.set(0, 1.7, 1.98);
    nose.rotation.x = -0.22;
    body.add(nose);
    // canopy glass — big, curved-ish slab
    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(-0.85, 0);
    canopyShape.lineTo(0.85, 0);
    canopyShape.lineTo(0.78, 0.62);
    canopyShape.quadraticCurveTo(0.5, 0.86, 0, 0.9);
    canopyShape.quadraticCurveTo(-0.5, 0.86, -0.78, 0.62);
    canopyShape.lineTo(-0.85, 0);
    const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 8 });
    const canopy = new THREE.Mesh(canopyGeo, mats.glass);
    canopy.position.set(0, 2.05, 1.32);
    canopy.rotation.x = -0.42;
    canopy.renderOrder = 5;
    body.add(canopy);
    // canopy frame
    const frame = new THREE.Group();
    const cfMat = mats.graphite;
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.07, 0.07), cfMat);
    c1.position.set(0, 0.0, 0.04); frame.add(c1);
    for (let i = -2; i <= 2; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.9, 0.05), cfMat);
      rib.position.set(i * 0.37, 0.42, 0.05);
      frame.add(rib);
    }
    frame.position.copy(canopy.position);
    frame.rotation.copy(canopy.rotation);
    body.add(frame);
    // interior warm glow plane behind glass
    const warmGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.55), new THREE.MeshBasicMaterial({
      color: 0xffc98a, transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false
    }));
    warmGlow.position.set(0, 2.42, 1.28);
    warmGlow.rotation.x = -0.42;
    body.add(warmGlow);
    // small dashboard lights
    for (let i = 0; i < 4; i++) {
      const dl = new THREE.Mesh(new THREE.CircleGeometry(0.028, 8), i % 2 ? mats.cyan : mats.orange);
      dl.position.set(-0.36 + i * 0.24, 2.24, 1.55);
      body.add(dl);
    }

    /* ---- Rear equipment module ---- */
    const rear = MG.kit.bevelBox(1.9, 0.95, 1.15, 0.16, mats.ceramicDirty);
    rear.position.set(0, 1.66, -1.62);
    body.add(rear);
    // radiators / grilles
    for (let i = 0; i < 4; i++) {
      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.06), mats.metalDark);
      grille.position.set(0, 1.78 + i * 0.12, -2.2);
      body.add(grille);
    }
    // sample rack cylinders
    for (let i = 0; i < 3; i++) {
      const can = MG.kit.cylinder(0.13, 0.13, 0.34, mats.metal, 12, { axis: 'z' });
      can.position.set(-0.55 + i * 0.55, 1.4, -2.28);
      body.add(can);
    }

    /* ---- Mast / sensor head ---- */
    const mastBase = MG.kit.cylinder(0.09, 0.12, 0.16, mats.graphite, 10);
    mastBase.position.set(0.72, 2.66, 0.55);
    body.add(mastBase);
    const mast = MG.kit.cylinder(0.055, 0.055, 0.7, mats.metalDark, 8);
    mast.position.set(0.72, 3.05, 0.55);
    body.add(mast);
    const mastHead = new THREE.Group();
    mastHead.position.set(0.72, 3.46, 0.55);
    body.add(mastHead);
    const headHousing = MG.kit.bevelBox(0.46, 0.24, 0.3, 0.05, mats.graphite);
    mastHead.add(headHousing);
    const lensHousing = MG.kit.cylinder(0.09, 0.09, 0.16, mats.metal, 12, { axis: 'z' });
    lensHousing.position.set(0, 0, 0.2);
    mastHead.add(lensHousing);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 14), new THREE.MeshBasicMaterial({ color: 0x9ffcf0, toneMapped: false }));
    lens.position.set(0, 0, 0.285);
    mastHead.add(lens);
    for (const s of [-1, 1]) {
      const side = MG.kit.bevelBox(0.01, 0.1, 0.2, 0.01, mats.graphiteMatte);
      side.position.set(s * 0.235, 0, 0.02);
      mastHead.add(side);
    }
    // scan light cone
    const scanLight = MG.kit.beacon(P.cyan, 0.5, { coreSize: 0.02, light: true, lightIntensity: 2.2, lightDistance: 7 });
    scanLight.position.set(0, 0, 0.32);
    mastHead.add(scanLight);

    /* ---- Antennas & equipment ---- */
    const whip = MG.kit.antenna(1.4);
    whip.scale.setScalar(0.7);
    whip.position.set(-0.7, 1.38, -0.9);
    body.add(whip);
    const greeb = MG.kit.greeble(1.6, 0.7, 23, mats.graphiteMatte);
    greeb.position.set(0, 1.44, 0.0);
    greeb.rotation.x = -Math.PI / 2;
    body.add(greeb);
    // tool arm folded on the side
    const armPivot = new THREE.Group();
    armPivot.position.set(-1.35, 1.3, 0.6);
    body.add(armPivot);
    const seg1 = MG.kit.bevelBox(0.16, 0.16, 0.9, 0.03, mats.metalDark);
    seg1.position.z = -0.45;
    armPivot.add(seg1);
    const seg2 = MG.kit.bevelBox(0.12, 0.12, 0.6, 0.03, mats.metalDark);
    seg2.position.set(0, -0.1, -0.9);
    seg2.rotation.x = 0.5;
    armPivot.add(seg2);
    const drill = MG.kit.cylinder(0.05, 0.08, 0.24, mats.metal, 10);
    drill.position.set(0, -0.3, -1.2);
    drill.rotation.x = 0.5;
    armPivot.add(drill);

    /* ---- Headlights ---- */
    const headlights = [];
    for (const s of [-1, 1]) {
      const hl = new THREE.Group();
      hl.position.set(s * 0.62, 1.55, 2.36);
      const housing = MG.kit.cylinder(0.12, 0.13, 0.1, mats.graphite, 14, { axis: 'z' });
      hl.add(housing);
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), new THREE.MeshBasicMaterial({ color: 0xfff2d6, toneMapped: false }));
      lamp.position.z = 0.07;
      hl.add(lamp);
      const spot = new THREE.SpotLight(0xfff0d0, 26, 34, 0.52, 0.45, 1.6);
      spot.position.set(0, 0, 0.1);
      const target = new THREE.Object3D();
      target.position.set(0, -1.4, 8);
      hl.add(target);
      spot.target = target;
      hl.add(spot);
      const glow = U.glowSprite(0xfff2d6, 0.9, 0.8);
      glow.position.z = 0.12;
      hl.add(glow);
      body.add(hl);
      headlights.push({ group: hl, spot, glow });
    }
    // tail lights
    for (const s of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.03), mats.red);
      tl.position.set(s * 0.72, 1.3, -2.22);
      body.add(tl);
    }

    /* ---- Beacon on top ---- */
    const beacon = MG.kit.beacon(P.orange, 0.9, { coreSize: 0.06, speed: 2.8, light: false });
    beacon.position.set(-0.88, 2.98, -0.4);
    body.add(beacon);

    /* ---- Wheels + suspension ---- */
    // layout: front z=1.45, mid z=0, rear z=-1.45; x = ±1.62
    const wheelR = 0.52;
    const wheels = [];
    const wheelGroups = [];
    const susNodes = [];
    const zs = [1.5, 0, -1.5];
    for (const s of [-1, 1]) {
      for (const z of zs) {
        const pivot = new THREE.Group();
        pivot.position.set(s * 1.55, wheelR + 0.12, z);
        root.add(pivot);
        const w = MG.kit.wheel(wheelR, 0.42, mats.rubber);
        pivot.add(w);
        // hub cap
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.45, 12), mats.orange);
        cap.rotation.z = Math.PI / 2;
        pivot.add(cap);
        wheels.push({ obj: w, pivot, side: s, z, radius: wheelR, spin: 0 });
        wheelGroups.push(pivot);
      }
      // rocker arm connecting the three wheels on each side
      const arm = new THREE.Group();
      const beam = MG.kit.bevelBox(0.14, 0.14, 3.05, 0.03, mats.metalDark);
      beam.position.set(0, wheelR + 0.12, 0);
      arm.add(beam);
      arm.position.set(s * 1.55, 0, 0);
      root.add(arm);
      susNodes.push(arm);
      // pivot joints
      for (const z of zs) {
        const joint = MG.kit.cylinder(0.09, 0.09, 0.2, mats.metal, 10, { axis: 'x' });
        joint.position.set(s * 1.55, wheelR + 0.12, z);
        root.add(joint);
      }
      // suspension struts from arm up to body
      for (const z of zs) {
        const strut = MG.kit.strut(
          new THREE.Vector3(s * 1.55, wheelR + 0.12, z),
          new THREE.Vector3(s * 1.18, 1.15, z * 0.82),
          0.035, mats.metalDark, 6
        );
        root.add(strut);
      }
    }

    /* ---- Shadow + dust ---- */
    const shadowBlob = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 6.2),
      new THREE.MeshBasicMaterial({
        map: U.radialTexture(128, [[0, 'rgba(0,0,0,0.55)'], [0.55, 'rgba(0,0,0,0.22)'], [1, 'rgba(0,0,0,0)']], { srgb: true }),
        transparent: true, depthWrite: false
      })
    );
    shadowBlob.rotation.x = -Math.PI / 2;
    shadowBlob.position.y = 0.045;
    shadowBlob.renderOrder = 1;
    root.add(shadowBlob);

    const dust = makeDustSystem();
    root.add(dust.points);

    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    shadowBlob.castShadow = false;
    canopy.castShadow = false;
    warmGlow.castShadow = false;

    return {
      root, body, wheels, wheelGroups, susNodes, headlights, beacon, scanLight, mastHead, dust, shadowBlob
    };
  }

  /* ---------------------------------------------------------------- */
  /* Dust                                                              */
  /* ---------------------------------------------------------------- */
  function makeDustSystem() {
    const N = 120;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    const life = new Float32Array(N);
    const vel = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = U.radialTexture(64, [[0, 'rgba(214,205,190,0.9)'], [0.5, 'rgba(190,182,168,0.35)'], [1, 'rgba(170,162,150,0)']], { srgb: true });
    const mat = new THREE.PointsMaterial({
      size: 0.42, map: tex, transparent: true, depthWrite: false, opacity: 0.5,
      blending: THREE.NormalBlending, color: 0xd8d2c4, sizeAttenuation: true
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    let cursor = 0;
    const rnd = U.rng(912);
    return {
      points, spawn(x, y, z, vx, vz, amount) {
        for (let k = 0; k < amount; k++) {
          const i = cursor;
          cursor = (cursor + 1) % N;
          pos[i * 3] = x + (rnd() - 0.5) * 0.9;
          pos[i * 3 + 1] = y + rnd() * 0.25;
          pos[i * 3 + 2] = z + (rnd() - 0.5) * 0.9;
          vel[i * 3] = vx * 0.18 + (rnd() - 0.5) * 0.8;
          vel[i * 3 + 1] = 0.4 + rnd() * 0.8;
          vel[i * 3 + 2] = vz * 0.18 + (rnd() - 0.5) * 0.8;
          life[i] = 0.7 + rnd() * 0.6;
        }
        geo.attributes.position.needsUpdate = true;
      },
      update(dt) {
        for (let i = 0; i < N; i++) {
          if (life[i] <= 0) continue;
          life[i] -= dt;
          pos[i * 3] += vel[i * 3] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          vel[i * 3] *= 1 - dt * 0.8;
          vel[i * 3 + 1] -= dt * 0.55;
          vel[i * 3 + 2] *= 1 - dt * 0.8;
          if (life[i] <= 0) { pos[i * 3 + 1] = -9999; }
        }
        geo.attributes.position.needsUpdate = true;
      }
    };
  }

  /* ---------------------------------------------------------------- */
  /* Vehicle physics + visuals                                         */
  /* ---------------------------------------------------------------- */
  const S = {
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    heading: 0,
    yawRate: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    pitch: 0,
    roll: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    wheelSpin: 0,
    boost: 1,
    boosting: false,
    onPad: true,
    wheelLoads: [0.25, 0.25, 0.25, 0.25],
    headlightOn: true
  };
  const MAX_SPEED = 23;       // m/s
  const REVERSE_SPEED = 8;
  const BOOST_MAX = 34;
  const ACCEL = 7.2;
  const REVERSE_ACCEL = 5.0;
  const BRAKE = 20;
  const DRAG = 0.55;
  const TURN = 1.75;
  const camState = { yaw: Math.PI + 0.25, pitch: 0.26, dist: 9.5, distTarget: 9.5, fov: 58 };

  rover.create = function create(ctx) {
    const rig = buildRover();
    ctx.scene.add(rig.root);
    rover.rig = rig;
    rover.ctx = ctx;

    S.pos.set(L.spawn.x, MG.world.heightAt(L.spawn.x, L.spawn.z), L.spawn.z);
    S.heading = L.spawn.heading;
    rig.root.position.copy(S.pos);
    rig.root.rotation.y = S.heading;

    const _n = new THREE.Vector3();
    const _a = new THREE.Vector3();
    const _b = new THREE.Vector3();
    const _c = new THREE.Vector3();
    let dustClock = 0;
    let time = 0;
    let scanPulseT = 0;
    let scanActive = false;
    let boostLocked = false;

    const api = {
      get position() { return rig.root.position; },
      get heading() { return S.heading; },
      get speed() { return S.speed; },
      get pitch() { return S.pitch; },
      get roll() { return S.roll; },
      get boost() { return S.boost; },
      get wheelLoads() { return S.wheelLoads; },
      get onPad() { return S.onPad; },
      state: S,
      camera: camState,
      setHeadlights(on) {
        S.headlightOn = on;
        rig.headlights.forEach((h) => { h.spot.visible = on; h.glow.visible = on; });
      },
      toggleHeadlights() { api.setHeadlights(!S.headlightOn); },
      teleport(x, z, heading) {
        S.pos.set(x, MG.world.heightAt(x, z), z);
        S.heading = heading == null ? S.heading : heading;
        S.vel.set(0, 0, 0);
        S.speed = 0;
        rig.root.position.copy(S.pos);
        rig.root.rotation.y = S.heading;
      },
      scanPulse() { scanPulseT = 1; },
      setScanning(active) { scanActive = active; },
      /** Screen-space camera control from main: feed look deltas + zoom. */
      orbit(dx, dy, dyaw) {
        camState.yaw -= dx * 0.0034;
        camState.pitch = U.clamp(camState.pitch + dy * 0.0026, -0.08, 1.15);
        if (dyaw) camState.yaw += dyaw;
      },
      zoom(delta) {
        camState.distTarget = U.clamp(camState.distTarget + delta, 4.2, 18);
      },
      setCamera(dist, pitch, yaw) {
        if (dist != null) camState.distTarget = dist;
        if (pitch != null) camState.pitch = pitch;
        if (yaw != null) camState.yaw = yaw;
      },
      update(dt, t) {
        time = t;
        const input = MG.input.axes();
        const boostKey = MG.input.isDown('ShiftLeft') || MG.input.isDown('ShiftRight') || (MG.input.touch && MG.input.touch.boost);
        const brakeKey = MG.input.isDown('Space') || (MG.input.touch && MG.input.touch.brake);
        const active = !api.locked;

        let throttle = active ? input.throttle : 0;
        let steerInput = active ? input.steer : 0;

        // Steering with speed falloff
        const steerRate = TURN * (1 - U.saturate(Math.abs(S.speed) / 42) * 0.55);
        S.steer = U.damp(S.steer, steerInput, 7, dt);
        const dir = S.speed < -0.2 ? -1 : 1;
        S.yawRate = S.steer * steerRate * dir * U.saturate(Math.abs(S.speed) / 2.2 + 0.12);
        S.heading += S.yawRate * dt;

        // Longitudinal
        const boosting = boostKey && S.boost > 0.02 && throttle > 0 && !brakeKey;
        S.boosting = boosting;
        if (boosting) {
          S.boost = Math.max(0, S.boost - dt * 0.24);
          if (S.boost < 0.02) boostLocked = true;
        } else {
          S.boost = Math.min(1, S.boost + dt * (boostLocked ? 0.05 : 0.11));
          if (S.boost > 0.35) boostLocked = false;
        }
        const maxFwd = boosting ? BOOST_MAX : MAX_SPEED;
        if (throttle > 0.01) {
          if (S.speed < 0) S.speed = Math.min(0, S.speed + BRAKE * dt);
          else S.speed += ACCEL * (boosting ? 1.75 : 1) * throttle * dt * (1 - U.saturate(S.speed / maxFwd) * 0.68);
        } else if (throttle < -0.01) {
          if (S.speed > 0.2) S.speed = Math.max(0, S.speed - BRAKE * 0.85 * dt);
          else S.speed = Math.max(-REVERSE_SPEED, S.speed - REVERSE_ACCEL * -throttle * dt);
        } else {
          S.speed = U.damp(S.speed, 0, 1.35 + Math.abs(S.speed) * 0.04, dt);
        }
        if (brakeKey) S.speed = U.damp(S.speed, 0, 5.5, dt);
        S.speed = U.clamp(S.speed, -REVERSE_SPEED, maxFwd);
        S.speed -= S.speed * DRAG * 0.06 * dt;

        // Integrate on terrain
        const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
        const nextX = S.pos.x + fx * S.speed * dt;
        const nextZ = S.pos.z + fz * S.speed * dt;
        const nextH = MG.world.heightAt(nextX, nextZ);
        const currH = S.pos.y;
        const slope = (nextH - currH) / Math.max(0.001, Math.abs(S.speed * dt));
        // slow down on steep climbs
        if (slope > 0.55) S.speed *= 1 - U.saturate((slope - 0.55) * 0.9) * dt * 4;
        S.pos.x = nextX;
        S.pos.z = nextZ;
        const boundaryHit = MG.world.clampToBoundary(S.pos, 2);
        if (boundaryHit) S.speed *= 0.9;
        S.pos.y = U.damp(S.pos.y, MG.world.heightAt(S.pos.x, S.pos.z), 18, dt);

        // Attitude from terrain (three probes) + suspension sway
        MG.world.normalAt(S.pos.x, S.pos.z, _n);
        const targetPitch = Math.asin(U.clamp(_n.z, -1, 1)) * 0.9;
        const targetRoll = Math.asin(U.clamp(-_n.x, -1, 1)) * 0.9;
        S.pitch = U.damp(S.pitch, targetPitch, 6, dt);
        S.roll = U.damp(S.roll, targetRoll, 6, dt);
        const accelSway = U.clamp((S.speed - (S.prevSpeed || 0)) / Math.max(dt, 0.001) / 20, -1, 1);
        S.prevSpeed = S.speed;
        S.bodyPitch = U.damp(S.bodyPitch, targetPitch + accelSway * 0.045 + (boosting ? -0.018 : 0), 7, dt);
        S.bodyRoll = U.damp(S.bodyRoll, targetRoll - S.yawRate * 0.055, 7, dt);

        rig.root.position.copy(S.pos);
        rig.root.rotation.y = S.heading;
        // Align whole rover to normal smoothly (so wheels follow slopes)
        rig.root.rotation.x = 0;
        rig.root.rotation.z = 0;
        rig.body.rotation.x = -S.bodyPitch;
        rig.body.rotation.z = -S.bodyRoll;
        rig.body.position.y = Math.sin(t * 9.5) * 0.008 * U.saturate(Math.abs(S.speed) / 10);

        // wheel spin
        const dist = S.speed * dt;
        S.wheelSpin += dist / 0.52;
        rig.wheels.forEach((w) => {
          w.obj.rotation.x = S.wheelSpin * (w.side === 1 ? 1 : 1);
          // steer front wheel pair
          if (w.z > 0.5) w.pivot.rotation.y = U.damp(w.pivot.rotation.y, -S.steer * 0.42, 9, dt);
          else if (w.z < -0.5) w.pivot.rotation.y = U.damp(w.pivot.rotation.y, S.steer * 0.18, 9, dt);
          else w.pivot.rotation.y = U.damp(w.pivot.rotation.y, 0, 9, dt);
          // paint wheel loads from terrain height under each wheel
        });
        // per-wheel terrain contact (approx loads)
        const offs = [[1, 1.5], [-1, 1.5], [1, 0], [-1, 0], [1, -1.5], [-1, -1.5]];
        let loads = [0, 0, 0, 0];
        for (let i = 0; i < offs.length; i++) {
          const [sx, sz] = offs[i];
          const wx = S.pos.x + Math.cos(S.heading) * sx * 1.55 - Math.sin(S.heading) * sz;
          const wz = S.pos.z - Math.sin(S.heading) * sx * 1.55 - Math.cos(S.heading) * sz;
          const wh = MG.world.heightAt(wx, wz);
          const load = U.saturate(0.5 + (S.pos.y - wh) * 0.9);
          const idx = i < 2 ? 0 : i < 4 ? 1 : 2;
          loads[idx] = Math.max(loads[idx], load);
        }
        for (let i = 0; i < 4; i++) S.wheelLoads[i] = U.damp(S.wheelLoads[i], loads[Math.min(2, i)] * 0.7 + 0.2, 4, dt);

        // suspension bob
        rig.wheels.forEach((w, i) => {
          const bob = Math.sin(t * 12 + i * 1.7) * 0.01 * U.saturate(Math.abs(S.speed) / 8);
          w.pivot.position.y = 0.64 + bob;
        });

        // pad / dust
        const padR = L.pad.r;
        S.onPad = (S.pos.x * S.pos.x + S.pos.z * S.pos.z) < (padR - 2) * (padR - 2) && Math.abs(S.pos.y - L.pad.y) < 1.5;
        const speedAbs = Math.abs(S.speed);
        if (!S.onPad && speedAbs > 2.4 && !S.airborne) {
          dustClock -= dt;
          const interval = boosting ? 0.018 : 0.035;
          if (dustClock <= 0) {
            dustClock = interval;
            const back = -fz * 2.1, backX = -fx * 2.1;
            rig.dust.spawn(
              S.pos.x + backX + (Math.random() - 0.5) * 0.6,
              S.pos.y + 0.2,
              S.pos.z + back + (Math.random() - 0.5) * 0.6,
              -fx * speedAbs, -fz * speedAbs, boosting ? 3 : 2
            );
          }
        }
        rig.dust.update(dt);

        // headlights follow body tilt slightly
        rig.headlights.forEach((h, i) => {
          h.spot.intensity = S.headlightOn ? (boosting ? 30 : 24) : 0;
          h.spot.target.position.y = -1.6 - Math.sin(S.pitch) * 6;
          h.group.rotation.x = -S.bodyPitch * 0.5;
        });

        // beacon flicker
        rig.beacon.userData.update(t, 0.85 + speedAbs * 0.02);
        rig.scanLight.userData.update(t, scanActive ? 1.7 : 0.75);
        if (scanPulseT > 0) {
          scanPulseT -= dt * 1.6;
          rig.scanLight.userData.glow.material.opacity = 0.4 + scanPulseT * 0.6;
        }
        // mast head tracks slightly
        rig.mastHead.rotation.y = U.damp(rig.mastHead.rotation.y, -S.steer * 0.25 + Math.sin(t * 0.7) * 0.16, 3, dt);
        rig.mastHead.rotation.x = U.damp(rig.mastHead.rotation.x, Math.sin(t * 0.9) * 0.03, 3, dt);

        // odometer
        MG.state.odometer += speedAbs * dt;

        // camera target FOV during boost
        camState.fov = U.damp(camState.fov, (MG.state.settings.fov || 58) + (boosting ? 8 : 0), 3.2, dt);

        // expose data
        rover.data = {
          x: S.pos.x, y: S.pos.y, z: S.pos.z, heading: S.heading, speed: S.speed,
          boost: S.boost, pitch: S.pitch, roll: S.roll, onPad: S.onPad, steering: S.steer
        };
        MG.state.roverPos = { x: S.pos.x, y: S.pos.y, z: S.pos.z, heading: S.heading };
      }
    };
    api.locked = false;
    rover.api = api;
    MG.state.roverPos = { x: S.pos.x, y: S.pos.y, z: S.pos.z, heading: S.heading };
    return api;
  };
})();


/* ================= drone.js ================= */
/*
 * SELENE-Δ — 萤-3 companion drone
 * A small hovering AI companion: faceted ceramic ovoid, graphite visor band with a cyan
 * emissive eye, three curved ring-thruster arms, whip antenna, orange accent, under-glow
 * cone and a faint thruster trail. Follows the rover with critically damped spring lag,
 * banks into turns, bobs gently, avoids terrain and projects hologram text plates.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const P = MG.CONFIG.palette;
  const L = MG.CONFIG.layout;
  const TAU = Math.PI * 2;

  const drone = (MG.systems.drone = {});

  /* ------------------------------------------------------------------ */
  /* Local geometry helpers (never leak)                                 */
  /* ------------------------------------------------------------------ */
  function facetedOvoid(rx, ry, rz, detail) {
    const g = new THREE.SphereGeometry(1, detail || 14, Math.max(6, (detail || 14) - 4));
    g.scale(rx, ry, rz);
    const m = g.toNonIndexed();
    m.computeVertexNormals();
    return m;
  }

  /* ------------------------------------------------------------------ */
  /* Original atmospheric lines (quiet, poetic, restrained)              */
  /* ------------------------------------------------------------------ */
  const ATMOS = [
    '静海今天很安静。安静到能听见自己的心跳。',
    '地照把月壤照得像一层薄霜。',
    '车辙在这里会停留很久，很久。',
    '从这里看，地球只有拇指那么大。',
    '太阳风又起了，粒子打在车壳上，像很轻的雨。',
    '我们走过的路，在地图上只剩一条细线。',
    '如果此刻有声，大概也是这种声音。',
    '方碑的方向，总是在山的后面。'
  ];
  const HINT_COOLDOWN = 35;
  const ATMOS_COOLDOWN = 55;

  /* ------------------------------------------------------------------ */
  /* Build                                                               */
  /* ------------------------------------------------------------------ */
  function buildDrone() {
    const mats = MG.kit.mats;
    const root = new THREE.Group();
    root.name = 'drone-root';
    const body = new THREE.Group(); // bob / bank parent
    root.add(body);

    /* All units meters. Local +Z is forward. Body ~0.5 m. */
    // Main ovoid hull
    const hull = new THREE.Mesh(facetedOvoid(0.255, 0.18, 0.335, 18), mats.ceramicPlain);
    hull.castShadow = true; hull.receiveShadow = true;
    body.add(hull);
    // Upper ceramic cap, subtly offset
    const cap = new THREE.Mesh(facetedOvoid(0.222, 0.125, 0.288, 14), mats.white);
    cap.position.y = 0.072;
    cap.castShadow = true; cap.receiveShadow = true;
    body.add(cap);
    // Graphite belly
    const belly = new THREE.Mesh(facetedOvoid(0.232, 0.075, 0.298, 14), mats.graphite);
    belly.position.y = -0.062;
    belly.castShadow = true;
    body.add(belly);

    // Visor band: dark wrapping shell around the eye
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x091215, roughness: 0.16, metalness: 0.35,
      envMap: MG.kit.envMap || null, envMapIntensity: 1.0,
      emissive: 0x03181a, emissiveIntensity: 0.5
    });
    const bandGeo = new THREE.CylinderGeometry(0.208, 0.218, 0.1, 28, 1, true, -1.2, 2.4);
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.rotation.set(0, Math.PI / 2, 0);
    band.scale.set(1.18, 1, 1);
    band.position.set(0, 0.028, 0);
    band.castShadow = true;
    body.add(band);
    // visor brow rim
    const browRim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 6, 28, 2.2), mats.metalDark);
    browRim.rotation.set(0, Math.PI / 2, 0.46);
    browRim.position.set(0, 0.055, 0.015);
    body.add(browRim);

    // Eye assembly
    const eye = new THREE.Group();
    eye.position.set(0, 0.038, 0.24);
    body.add(eye);
    const eyeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.055, 22), mats.graphite);
    eyeHousing.rotation.x = Math.PI / 2;
    eyeHousing.castShadow = true;
    eye.add(eyeHousing);
    const eyeLens = new THREE.Mesh(new THREE.CircleGeometry(0.073, 26), new THREE.MeshBasicMaterial({
      color: 0x9ffff2, toneMapped: false
    }));
    eyeLens.position.z = 0.031;
    eye.add(eyeLens);
    const iris = new THREE.Mesh(new THREE.RingGeometry(0.024, 0.049, 26), new THREE.MeshBasicMaterial({
      color: 0xeafffb, transparent: true, opacity: 0.9, toneMapped: false,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    iris.position.z = 0.0325;
    eye.add(iris);
    const eyeGlow = U.glowSprite(0x7cf7e6, 0.5, 1.0, { fog: false });
    eyeGlow.position.z = 0.055;
    eye.add(eyeGlow);
    const eyeLight = new THREE.PointLight(0x7cf7e6, 1.3, 5.5, 2);
    eyeLight.position.set(0, 0.02, 0.36);
    eye.add(eyeLight);
    // small brow slit (gives a friendly "expression" without anthropomorphising)
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.011, 0.01), mats.graphiteMatte);
    brow.position.set(0, 0.1, 0.222);
    body.add(brow);

    // Orange accents
    const accent = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), mats.orangeEmis);
    accent.position.set(0, -0.128, 0.2);
    accent.scale.set(1, 0.65, 0.7);
    body.add(accent);
    const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.013, 0.085), mats.orange);
    accentStripe.position.set(0.232, 0.0, -0.05);
    body.add(accentStripe);

    // Whip antenna
    const antPts = [];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8;
      antPts.push(new THREE.Vector3(-0.02 + k * 0.055, 0.13 + k * 0.27 - k * k * 0.05, -0.125 + k * 0.02));
    }
    const antCurve = new THREE.CatmullRomCurve3(antPts);
    const ant = new THREE.Mesh(new THREE.TubeGeometry(antCurve, 12, 0.0052, 5, false), mats.metalDark);
    ant.castShadow = true;
    body.add(ant);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb27a, toneMapped: false }));
    bead.position.copy(antPts[8]);
    body.add(bead);
    const beadGlow = U.glowSprite(0xff9a52, 0.15, 0.85, { fog: false });
    beadGlow.position.copy(bead.position);
    body.add(beadGlow);

    // Three curved arms with ring thrusters pointing down
    const arms = [];
    const thrusterDiscs = [];
    const armCount = 3;
    for (let i = 0; i < armCount; i++) {
      const a = (i / armCount) * TAU + Math.PI * 0.22;
      const armPivot = new THREE.Group();
      armPivot.position.set(Math.cos(a) * 0.205, -0.018, Math.sin(a) * 0.205);
      armPivot.rotation.y = -a + Math.PI / 2;
      body.add(armPivot);

      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.095, 0.035, 0),
        new THREE.Vector3(0.185, 0.006, 0),
        new THREE.Vector3(0.252, -0.05, 0)
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0115, 5, false), mats.graphite);
      arm.castShadow = true; arm.receiveShadow = true;
      armPivot.add(arm);
      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), mats.metal);
      joint.castShadow = true;
      armPivot.add(joint);

      const ring = new THREE.Group();
      ring.position.set(0.252, -0.055, 0);
      armPivot.add(ring);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.032, 16), mats.graphite);
      housing.castShadow = true;
      ring.add(housing);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.0065, 6, 20), mats.metal);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.017;
      ring.add(rim);
      const discMat = new THREE.MeshBasicMaterial({
        color: 0x9ffff2, transparent: true, opacity: 0.85, toneMapped: false,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.04, 18), discMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.y = -0.003;
      ring.add(disc);
      const discGlow = U.glowSprite(0x7cf7e6, 0.24, 0.9, { fog: false });
      discGlow.position.y = -0.05;
      ring.add(discGlow);
      thrusterDiscs.push({ ring, disc, glow: discGlow, mat: discMat });
      arms.push({ pivot: armPivot, phase: a, ring });
    }

    // Under-glow soft cone, pointing down
    const under = new THREE.Group();
    under.position.set(0, -0.125, 0);
    const cone = MG.kit.lightCone(1.5, 0.5, 0x8ef4e6, 0.05);
    cone.rotation.set(0, 0, 0); // lightCone geometry already aims -Y at rotation 0
    under.add(cone);
    const underGlow = U.glowSprite(0x7cf7e6, 0.32, 0.5, { fog: false });
    underGlow.position.y = 0.01;
    under.add(underGlow);
    body.add(under);

    // Thruster particle trail
    const TRAIL_N = 44;
    const trailGeo = new THREE.BufferGeometry();
    const tPos = new Float32Array(TRAIL_N * 3);
    const tVel = new Float32Array(TRAIL_N * 3);
    const tLife = new Float32Array(TRAIL_N);
    for (let i = 0; i < TRAIL_N; i++) { tLife[i] = 0; tPos[i * 3 + 1] = -9999; }
    trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    const trailTex = U.radialTexture(48,
      [[0, 'rgba(160,255,244,0.9)'], [0.45, 'rgba(110,220,214,0.3)'], [1, 'rgba(80,180,180,0)']],
      { srgb: true });
    const trailMat = new THREE.PointsMaterial({
      size: 0.075, map: trailTex, transparent: true, opacity: 0.45, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0xb8fff4, sizeAttenuation: true
    });
    const trail = new THREE.Points(trailGeo, trailMat);
    trail.frustumCulled = false;
    root.add(trail);

    // Hologram text plate
    const holoGroup = new THREE.Group();
    holoGroup.visible = false;
    body.add(holoGroup);
    const holoFrameMat = new THREE.MeshBasicMaterial({
      color: 0x7cf7e6, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false
    });
    const holoFrame = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.3), holoFrameMat);
    holoGroup.add(holoFrame);
    const holoLineMat = new THREE.MeshBasicMaterial({
      color: 0x9ffff2, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    });
    const holoRule = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.005), holoLineMat);
    holoRule.position.set(0, -0.13, 0.001);
    holoGroup.add(holoRule);
    const holoDot = new THREE.Mesh(new THREE.CircleGeometry(0.011, 10), holoLineMat);
    holoDot.position.set(-0.42, 0.13, 0.001);
    holoGroup.add(holoDot);
    const holoTextMat = new THREE.MeshBasicMaterial({
      map: null, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      toneMapped: false, opacity: 1
    });
    const holoText = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.2), holoTextMat);
    holoText.position.set(0, 0.008, 0.002);
    holoGroup.add(holoText);
    holoGroup.position.set(0, 0.36, 0.015);
    // soft projection cone down from the plate
    const holoCone = MG.kit.lightCone(1.05, 0.32, 0x7cf7e6, 0.028);
    holoCone.rotation.set(0, 0, 0);
    holoCone.position.y = 0.28;
    holoGroup.add(holoCone);

    // Shadows: all PBR meshes cast; additive/basic bits do not
    root.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      const basic = m && (m.isMeshBasicMaterial || m.transparent);
      o.castShadow = !basic;
      o.receiveShadow = !basic;
    });
    hull.castShadow = cap.castShadow = band.castShadow = eyeHousing.castShadow = true;

    return {
      root, body, eye, eyeLens, iris, eyeGlow, eyeLight, arms, thrusterDiscs,
      under, underGlow, trail, trailGeo, tPos, tVel, tLife,
      holoGroup, holoText, holoTextMat, holoFrame, holoFrameMat, holoLineMat, holoCone,
      beadGlow, accent
    };
  }

  /* ------------------------------------------------------------------ */
  /* create()                                                            */
  /* ------------------------------------------------------------------ */
  drone.create = function create(ctx) {
    const rig = buildDrone();
    ctx.scene.add(rig.root);

    const rover = ctx.rover || null;
    const roverPos = (rover && rover.position)
      ? rover.position
      : new THREE.Vector3(L.spawn.x, MG.world.heightAt(L.spawn.x, L.spawn.z), L.spawn.z);
    const h0 = (rover && rover.heading != null) ? rover.heading : L.spawn.heading;

    // Start already settled at the behind-right offset.
    const fwdX0 = Math.sin(h0), fwdZ0 = Math.cos(h0);
    const rightX0 = Math.cos(h0), rightZ0 = -Math.sin(h0);
    const initPos = new THREE.Vector3(
      roverPos.x - fwdX0 * 3.5 + rightX0 * -2.2,
      roverPos.y + 2.8,
      roverPos.z - fwdZ0 * 3.5 + rightZ0 * -2.2
    );
    initPos.y = Math.max(initPos.y, MG.world.heightAt(initPos.x, initPos.z) + 1.15);
    rig.root.position.copy(initPos);

    // Reusable temporaries — allocation-light update
    const _v = new THREE.Vector3();
    const _v2 = new THREE.Vector3();
    const _look = new THREE.Vector3();
    const _camDir = new THREE.Vector3();

    const S = {
      pos: initPos.clone(),
      vel: new THREE.Vector3(),
      target: initPos.clone(),
      roverVel: new THREE.Vector3(),
      lastRoverPos: roverPos.clone(),
      lastHeading: h0,
      heading: h0,
      yawRate: 0,
      prevSpeed: 0,
      bob: 0,
      roll: 0,
      pitch: 0,
      trailClock: 0,
      trailCursor: 0,
      active: true,
      hint: null,
      sayUntil: -1,
      sayStart: -1,
      sayDuration: 0,
      lastSayAt: -9,
      lastSayText: '',
      holoTextKey: '',
      holoTextTex: null,
      holoFade: 0,
      lastHintAt: -14,
      lastAtmosAt: -30,
      lastAtmosIdx: -1,
      spoke: [],
      hintCtx: null,
      _terrain: 0,
      tPos: rig.tPos, tVel: rig.tVel, tLife: rig.tLife
    };

    /* ---------------- Hologram text ---------------- */
    function setHoloText(text) {
      if (text === S.holoTextKey && S.holoTextTex) return;
      S.holoTextKey = text;
      if (S.holoTextTex) S.holoTextTex.dispose();
      S.holoTextTex = U.textTexture(text, {
        font: 'Noto Sans SC', weight: 500, size: 46, color: '#dcfff9',
        letterSpacing: 0.012, padding: 22
      });
      rig.holoTextMat.map = S.holoTextTex;
      rig.holoTextMat.needsUpdate = true;
      const aspect = (S.holoTextTex.userData && S.holoTextTex.userData.aspect) || 4;
      const h = 0.2;
      const w = U.clamp(h * aspect, 0.3, 1.0);
      rig.holoText.geometry.dispose();
      rig.holoText.geometry = new THREE.PlaneGeometry(w, h);
      rig.holoFrame.geometry.dispose();
      rig.holoFrame.geometry = new THREE.PlaneGeometry(w + 0.09, h + 0.1);
    }

    /* ---------------- Contextual hints ---------------- */
    function buildHintCtx() {
      const list = [];
      const src = ctx.scannables || [];
      for (let i = 0; i < src.length; i++) {
        const s = src[i];
        if (!s || !s.position || !s.id) continue;
        // shards are handled separately via MG.state.shards
        if (s.category === 'shard' || String(s.id).indexOf('shard-') === 0) continue;
        list.push(s);
      }
      return list;
    }

    function pickHint(rx, rz) {
      const settings = MG.state.settings || {};
      if (!settings.showHints) return null;
      const flags = MG.state.flags || {};
      if (!flags.started) return null;
      if (flags.finaleSeen || (flags.allRelays && flags.obeliskAwake)) return null;

      // 1) An uncollected shard very close
      const shards = L.shards || [];
      let bestD = 25;
      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        if (MG.state.shards.has(s.id)) continue;
        const d = Math.hypot(s.x - rx, s.z - rz);
        if (d < bestD) bestD = d;
      }
      if (bestD < 25 && MG.data.hints && MG.data.hints.shard) {
        return { id: 'shard-near', text: MG.data.hints.shard, kind: 'shard' };
      }

      // 2) Nearest undiscovered scannable within 140 m
      if (!S.hintCtx) S.hintCtx = buildHintCtx();
      let best = null, bestScore = 140;
      for (let i = 0; i < S.hintCtx.length; i++) {
        const s = S.hintCtx[i];
        if (MG.state.discovered && MG.state.discovered.has(s.id)) continue;
        if (s.category === 'relay' && MG.state.relays && MG.state.relays.has(s.id)) continue;
        const d = Math.hypot(s.position.x - rx, s.position.z - rz);
        if (d < bestScore) { bestScore = d; best = s; }
      }
      if (best && MG.data.hints && MG.data.hints[best.id]) {
        return { id: best.id, text: MG.data.hints[best.id], kind: 'poi', label: best.label, distance: bestScore };
      }
      return null;
    }

    /* ---------------- Public API ---------------- */
    const api = {
      group: rig.root,
      get position() { return rig.root.position; },
      get state() { return S; },
      setActive(b) {
        S.active = !!b;
        rig.root.visible = S.active;
      },
      isActive() { return S.active; },
      say(text, duration) {
        if (text == null || text === '') return;
        text = String(text);
        const now = MG.clock ? MG.clock.t : S.lastSayAt;
        // Cooldown so it cannot spam: same line within 1.4 s, or any line within 0.45 s.
        if (text === S.lastSayText && now - S.lastSayAt < 1.4) return;
        if (now - S.lastSayAt < 0.45) return;
        const dur = U.clamp(Number(duration) || 4.2, 1.2, 12);
        S.lastSayAt = now;
        S.lastSayText = text;
        S.sayStart = now;
        S.sayUntil = now + dur;
        S.sayDuration = dur;
        if (S.active) setHoloText(text);
        MG.events.emit('drone:say', { speaker: MG.data.droneName, text, duration: dur });
      },
      hint(text) {
        if (text == null || text === '') return;
        S.hint = String(text);
        MG.events.emit('drone:hint', { text: S.hint, speaker: MG.data.droneName });
      },
      update(dt, t) { update(dt, t); }
    };

    /* ---------------- Per-frame update ---------------- */
    function update(dt, t) {
      if (!(dt > 0)) dt = 0.016;
      if (!S.active) { rig.root.visible = false; return; }
      rig.root.visible = true;

      // Rover state (guard absent optional methods / vectors)
      const rp = (rover && rover.position) ? rover.position : (MG.state.roverPos || roverPos);
      const rHeading = (rover && rover.heading != null)
        ? rover.heading
        : (MG.state.roverPos && MG.state.roverPos.heading != null ? MG.state.roverPos.heading : S.lastHeading);
      const rSpeed = (rover && rover.speed != null) ? rover.speed : 0;
      const isBoosting = !!(rover && rover.state && rover.state.boosting);

      // Rover velocity estimate (2D + vertical lightly)
      const invDt = 1 / dt;
      _v.set((rp.x - S.lastRoverPos.x) * invDt, (rp.y - S.lastRoverPos.y) * invDt, (rp.z - S.lastRoverPos.z) * invDt);
      if (_v.lengthSq() > 900) _v.set(0, 0, 0); // teleport guard
      S.roverVel.lerp(_v, 1 - Math.exp(-6 * dt));
      S.lastRoverPos.set(rp.x, rp.y, rp.z);

      // Yaw rate estimate + heading follow (looking roughly where the rover faces)
      let dYaw = U.angleDelta(S.lastHeading, rHeading);
      S.lastHeading = rHeading;
      S.yawRate = U.damp(S.yawRate, U.clamp(dYaw / dt, -2.4, 2.4), 6, dt);
      S.heading += U.angleDelta(S.heading, rHeading) * (1 - Math.exp(-3.0 * dt));

      // Behind-right offset relative to rover heading
      const fwdX = Math.sin(rHeading), fwdZ = Math.cos(rHeading);
      const rightX = Math.cos(rHeading), rightZ = -Math.sin(rHeading);
      const speedAbs = Math.abs(rSpeed);
      const speedK = U.saturate((speedAbs - 3) / 25); // 0..1 when fast
      const back = 3.5 + speedK * 1.7;
      const side = -2.2 - speedK * 0.35;
      const lift = 2.8 + speedK * 0.25;

      _v2.set(
        rp.x - fwdX * back + rightX * side,
        rp.y + lift,
        rp.z - fwdZ * back + rightZ * side
      );
      // Anticipate rover momentum slightly
      _v2.addScaledVector(S.roverVel, 0.15);
      // Terrain safety at target
      const groundTarget = MG.world.heightAt(_v2.x, _v2.z);
      if (_v2.y < groundTarget + 1.2) _v2.y = groundTarget + 1.2;
      S.target.copy(_v2);

      // Critically damped spring (independent axes; mild extra drag)
      const kH = 7.0, kV = 4.8;
      const cH = 2 * Math.sqrt(kH), cV = 2 * Math.sqrt(kV);
      const ax = (S.target.x - S.pos.x) * kH - S.vel.x * cH;
      const az = (S.target.z - S.pos.z) * kH - S.vel.z * cH;
      const ay = (S.target.y - S.pos.y) * kV - S.vel.y * cV;
      S.vel.x += ax * dt;
      S.vel.y += ay * dt;
      S.vel.z += az * dt;
      S.pos.x += S.vel.x * dt;
      S.pos.y += S.vel.y * dt;
      S.pos.z += S.vel.z * dt;
      S.vel.multiplyScalar(Math.exp(-1.15 * dt));

      // Never clip terrain
      const ground = MG.world.heightAt(S.pos.x, S.pos.z);
      S._terrain = ground;
      if (S.pos.y < ground + 0.95) {
        S.pos.y = ground + 0.95;
        if (S.vel.y < 0) S.vel.y = 0;
      }
      // Never clip the rover: push out of a soft sphere
      const dxr = S.pos.x - rp.x, dyr = S.pos.y - rp.y, dzr = S.pos.z - rp.z;
      const rd = Math.sqrt(dxr * dxr + dyr * dyr * 0.55 + dzr * dzr);
      if (rd < 3.0 && rd > 1e-4) {
        const push = (3.0 - rd) / rd;
        S.pos.x += dxr * push;
        S.pos.z += dzr * push;
        if (S.pos.y < rp.y + 2.1) S.pos.y += (rp.y + 2.1 - S.pos.y) * 0.4;
        if (S.vel.y < 0) S.vel.y *= 0.5;
      }
      // Stay inside world boundary
      if (MG.world.clampToBoundary) MG.world.clampToBoundary(S.pos, 2.5);

      rig.root.position.copy(S.pos);

      // Banking into turns; pitch from acceleration / speed
      const bankTarget = U.clamp(-S.yawRate * speedAbs * 0.014 - S.yawRate * 0.05, -0.45, 0.45);
      S.roll = U.damp(S.roll, bankTarget, 4.5, dt);
      const accel = (rSpeed - S.prevSpeed) / Math.max(dt, 1e-3);
      S.prevSpeed = rSpeed;
      const pitchTarget = U.clamp(-accel * 0.004 - speedK * 0.11 + (isBoosting ? -0.05 : 0), -0.26, 0.26);
      S.pitch = U.damp(S.pitch, pitchTarget, 4, dt);
      S.bob = Math.sin(t * 1.5) * 0.042 + Math.sin(t * 2.31 + 1.3) * 0.016;
      rig.body.position.y = S.bob;
      rig.body.rotation.set(S.pitch, U.angleDelta(S.heading, rHeading) * 0.25, S.roll, 'YXZ');

      // Eye look: forward, biased toward the rover when nearby
      _look.set(rp.x, rp.y + 1.1, rp.z).sub(S.pos);
      const eyeYaw = Math.atan2(_look.x, _look.z);
      const relYaw = U.angleDelta(S.heading, eyeYaw);
      const nearK = U.saturate(1 - Math.hypot(rp.x - S.pos.x, rp.z - S.pos.z) / 20);
      rig.eye.rotation.y = U.damp(rig.eye.rotation.y, U.clamp(relYaw, -1.15, 1.15) * (0.34 + nearK * 0.4), 5, dt);
      rig.eye.rotation.x = U.damp(
        rig.eye.rotation.x,
        U.clamp(-Math.atan2(_look.y, Math.hypot(_look.x, _look.z)) * 0.5, -0.4, 0.4), 4, dt);

      // Eye pulse / blink
      const blinkPhase = (t * 0.29 + 0.37) % 1;
      const blink = blinkPhase < 0.03 ? 0.12 : 1;
      const speaking = S.sayUntil > t;
      const eyePulse = 0.84 + 0.16 * Math.sin(t * 2.0) + (speaking ? 0.22 : 0);
      rig.eyeLens.material.color.setRGB(0.5 * eyePulse, Math.min(1.3, eyePulse), Math.min(1.25, eyePulse * 0.94));
      rig.eyeLens.scale.setScalar(blink);
      rig.iris.material.opacity = U.clamp(0.7 + 0.22 * Math.sin(t * 3.1), 0, 1);
      rig.eyeGlow.material.opacity = U.clamp(0.86 + 0.12 * Math.sin(t * 1.7) + (speaking ? 0.22 : 0), 0, 1.2);
      rig.eyeLight.intensity = 1.0 + 0.28 * Math.sin(t * 1.9) + (speaking ? 0.8 : 0);

      // Thrusters
      for (let i = 0; i < rig.thrusterDiscs.length; i++) {
        const d = rig.thrusterDiscs[i];
        const ph = t * 8.5 + i * 2.1;
        const k = 0.6 + 0.4 * Math.abs(Math.sin(ph));
        d.mat.opacity = 0.5 + 0.4 * k;
        d.glow.material.opacity = 0.32 + 0.38 * k;
        d.glow.scale.setScalar(0.18 + 0.06 * k);
        d.ring.rotation.z = S.roll * 0.55;
        d.ring.rotation.x = -S.pitch * 0.4;
        const arm = rig.arms[i];
        arm.ring.position.y = -0.055 + Math.sin(t * 3.0 + arm.phase) * 0.0035;
      }
      rig.underGlow.material.opacity = 0.3 + 0.1 * Math.sin(t * 2.3) + speedK * 0.14;
      rig.beadGlow.material.opacity = 0.5 + 0.32 * Math.sin(t * 4.1);
      rig.accent.material.emissiveIntensity = 2.1 + 0.5 * Math.sin(t * 2.2);

      // Thruster trail
      S.trailClock -= dt;
      if (S.trailClock <= 0) {
        S.trailClock = 0.07;
        for (let n = 0; n < 1; n++) {
          const i = S.trailCursor;
          S.trailCursor = (S.trailCursor + 1) % S.tLife.length;
          const a = Math.random() * TAU;
          const rr = 0.19 + Math.random() * 0.09;
          S.tPos[i * 3] = S.pos.x + Math.cos(a) * rr;
          S.tPos[i * 3 + 1] = S.pos.y - 0.155;
          S.tPos[i * 3 + 2] = S.pos.z + Math.sin(a) * rr;
          S.tVel[i * 3] = (Math.random() - 0.5) * 0.18;
          S.tVel[i * 3 + 1] = -0.5 - Math.random() * 0.25;
          S.tVel[i * 3 + 2] = (Math.random() - 0.5) * 0.18;
          S.tLife[i] = 0.45 + Math.random() * 0.3;
        }
        rig.trailGeo.attributes.position.needsUpdate = true;
      }
      let anyAlive = false;
      for (let i = 0; i < S.tLife.length; i++) {
        if (S.tLife[i] <= 0) continue;
        anyAlive = true;
        S.tLife[i] -= dt;
        S.tPos[i * 3] += S.tVel[i * 3] * dt;
        S.tPos[i * 3 + 1] += S.tVel[i * 3 + 1] * dt;
        S.tPos[i * 3 + 2] += S.tVel[i * 3 + 2] * dt;
        S.tVel[i * 3] *= 1 - dt * 1.6;
        S.tVel[i * 3 + 2] *= 1 - dt * 1.6;
        if (S.tLife[i] <= 0) S.tPos[i * 3 + 1] = -9999;
      }
      if (anyAlive) rig.trailGeo.attributes.position.needsUpdate = true;
      rig.trail.material.opacity = 0.3 + 0.15 * (1 + Math.sin(t * 2.1));

      // Hologram plate
      if (S.sayUntil > t) {
        const age = t - S.sayStart;
        const remain = S.sayUntil - t;
        S.holoFade = Math.min(U.saturate(age / 0.22), U.saturate(remain / 0.55));
        rig.holoGroup.visible = S.holoFade > 0.01;
        rig.holoGroup.position.y = 0.36 - (1 - U.saturate(age / 0.5)) * 0.02;
        const cam = ctx.camera;
        if (cam) {
          _camDir.copy(cam.position).sub(S.pos);
          _camDir.y = 0;
          if (_camDir.lengthSq() > 1e-4) {
            _camDir.normalize();
            rig.holoGroup.rotation.y = Math.atan2(_camDir.x, _camDir.z);
          }
        }
        rig.holoGroup.rotation.x = -0.13;
        rig.holoTextMat.opacity = S.holoFade * 0.96;
        rig.holoFrameMat.opacity = S.holoFade * 0.12;
        rig.holoLineMat.opacity = S.holoFade * 0.9;
        rig.holoCone.material.opacity = S.holoFade * 0.032;
        // gentle flicker
        rig.holoTextMat.opacity *= 0.96 + 0.04 * Math.sin(t * 41);
      } else if (rig.holoGroup.visible) {
        S.holoFade = Math.max(0, S.holoFade - dt * 2.6);
        rig.holoTextMat.opacity = S.holoFade * 0.96;
        rig.holoFrameMat.opacity = S.holoFade * 0.12;
        rig.holoLineMat.opacity = S.holoFade * 0.9;
        rig.holoCone.material.opacity = S.holoFade * 0.032;
        if (S.holoFade <= 0.01) rig.holoGroup.visible = false;
      }

      // Contextual hints / atmosphere — at most one every ~35 s
      if (t - S.lastHintAt > HINT_COOLDOWN) {
        const overlaysOpen = ctx.overlays && ctx.overlays.anyOpen && ctx.overlays.anyOpen();
        if (!overlaysOpen && S.sayUntil <= t) {
          const h = pickHint(rp.x, rp.z);
          if (h) {
            S.lastHintAt = t;
            if (S.spoke.indexOf(h.id) < 0) S.spoke.push(h.id);
            api.hint(h.text);
            api.say(h.text, 5.0);
          } else if (t - S.lastAtmosAt > ATMOS_COOLDOWN) {
            // Nothing nearby: occasionally a quiet atmospheric line, never the same twice in a row
            let idx = Math.floor(Math.random() * ATMOS.length);
            if (idx === S.lastAtmosIdx) idx = (idx + 1 + Math.floor(Math.random() * (ATMOS.length - 1))) % ATMOS.length;
            S.lastAtmosIdx = idx;
            S.lastAtmosAt = t;
            S.lastHintAt = t;
            api.say(ATMOS[idx], 5.2);
          }
        }
      }
    }

    return api;
  };
})();


/* ================= main.js ================= */
/*
 * SELENE-Δ — main
 * Boot, renderer, camera, input, interaction state machine, story beats, photo capture.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const L = MG.CONFIG.layout;

  const $ = (sel) => document.querySelector(sel);
  const canvas = $('#gl');

  /* ---------------------------------------------------------------- */
  /* Renderer                                                          */
  /* ---------------------------------------------------------------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, powerPreference: 'high-performance',
      preserveDrawingBuffer: true, stencil: false
    });
  } catch (e) {
    document.getElementById('fatal').classList.add('on');
    return;
  }
  if (!renderer.capabilities.isWebGL2) MG.log('WebGL2 unavailable — visuals may degrade');
  renderer.setPixelRatio(Math.min(MG.env.dpr, MG.state.q === 'high' ? 2 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.setClearColor(0x04060a, 1);
  MG.renderer = renderer;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03050a);
  scene.fog = new THREE.FogExp2(new THREE.Color(MG.CONFIG.fog.color), MG.CONFIG.fog.density);
  MG.scene = scene;

  const camera = new THREE.PerspectiveCamera(MG.state.settings.fov || 58, window.innerWidth / window.innerHeight, 0.2, 4000);
  camera.position.set(0, 20, 60);
  MG.camera = camera;

  MG.kit.init(renderer, scene);

  /* ---------------------------------------------------------------- */
  /* Lights                                                            */
  /* ---------------------------------------------------------------- */
  const sun = new THREE.DirectionalLight(MG.CONFIG.light.sun, MG.CONFIG.light.sunIntensity);
  sun.castShadow = true;
  const shadowSize = MG.state.q === 'high' ? 2048 : MG.state.q === 'medium' ? 1536 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const sc = sun.shadow.camera;
  const shadowExtent = MG.state.q === 'high' ? 72 : 60;
  sc.left = -shadowExtent; sc.right = shadowExtent; sc.top = shadowExtent; sc.bottom = -shadowExtent;
  sc.near = 1; sc.far = 500;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 1.2;
  sun.shadow.blurSamples = 8;
  scene.add(sun);
  scene.add(sun.target);
  MG.sunLight = sun;

  const fill = new THREE.DirectionalLight(MG.CONFIG.light.fill, MG.CONFIG.light.fillIntensity);
  fill.position.copy(MG.CONFIG.earthDir).multiplyScalar(120);
  scene.add(fill);
  const hemi = new THREE.HemisphereLight(0x5a6f96, 0x151a20, MG.CONFIG.light.ambientIntensity);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(MG.CONFIG.light.ambient, 0.35);
  scene.add(ambient);
  MG.lights = { sun, fill, hemi, ambient };

  /* ---------------------------------------------------------------- */
  /* Post                                                              */
  /* ---------------------------------------------------------------- */
  MG.post.init(renderer, scene, camera);
  MG.post.setExposure(1.06);
  MG.post.setQuality(MG.state.q);

  /* ---------------------------------------------------------------- */
  /* Systems                                                           */
  /* ---------------------------------------------------------------- */
  const ctx = {
    THREE, scene, camera, renderer, world: MG.world,
    sunLight: sun, sunDir: MG.CONFIG.sunDir, earthDir: MG.CONFIG.earthDir,
    scannables: [], terminals: [], group: new THREE.Group(),
    audio: null, hud: null, overlays: null, rover: null, drone: null, post: MG.post
  };
  scene.add(ctx.group);
  MG.ctx = ctx;

  const systems = {};
  function createSystem(name, key) {
    const def = MG.systems[key || name];
    if (!def || !def.create) { console.warn('[selene] missing system', name); return null; }
    try {
      const inst = def.create(ctx);
      systems[name] = inst;
      if (name === 'audio') { ctx.audio = inst; MG.audio = inst; }
      if (name === 'hud') ctx.hud = inst;
      if (name === 'overlays') ctx.overlays = inst;
      if (name === 'rover') { ctx.rover = inst; MG.rover = inst; }
      if (name === 'drone') ctx.drone = inst;
      MG.log('system ' + name + ' ✓');
      return inst;
    } catch (e) {
      console.error('[selene] failed to create ' + name, e);
      window.__lastError = name + ': ' + (e && e.message);
      return null;
    }
  }

  // Order matters: static world, then rover, then UI.
  createSystem('terrain');
  createSystem('sky');
  createSystem('station');
  createSystem('landmarks');
  createSystem('tech');
  createSystem('rover');
  createSystem('drone');
  createSystem('audio');
  createSystem('hud');
  createSystem('overlays');
  const tech = systems.tech;
  const rover = systems.rover;
  const drone = systems.drone;
  const hud = systems.hud;
  const overlays = systems.overlays;
  const audio = systems.audio;
  const sky = systems.sky;

  /* ---------------------------------------------------------------- */
  /* Waypoint world marker                                             */
  /* ---------------------------------------------------------------- */
  const waypointGroup = new THREE.Group();
  waypointGroup.visible = false;
  const wpBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.5, 30, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffb26b, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false
    })
  );
  wpBeam.position.y = 15;
  waypointGroup.add(wpBeam);
  const wpGlow = U.glowSprite(0xffb26b, 2.6, 0.9);
  wpGlow.position.y = 1.2;
  waypointGroup.add(wpGlow);
  const wpRing = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.0, 40),
    new THREE.MeshBasicMaterial({ color: 0xffb26b, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
  );
  wpRing.rotation.x = -Math.PI / 2;
  wpRing.position.y = 0.12;
  waypointGroup.add(wpRing);
  scene.add(waypointGroup);

  function updateWaypointMarker() {
    const wp = MG.state.waypoint;
    if (!wp) { waypointGroup.visible = false; return; }
    waypointGroup.visible = true;
    waypointGroup.position.set(wp.x, MG.world.heightAt(wp.x, wp.z), wp.z);
  }
  MG.events.on('waypoint', updateWaypointMarker);
  updateWaypointMarker();

  /* ---------------------------------------------------------------- */
  /* Camera rig                                                        */
  /* ---------------------------------------------------------------- */
  const cam = {
    yaw: L.spawn.heading + Math.PI, // behind rover
    pitch: 0.24,
    dist: 10.5,
    distTarget: 10.5,
    lookY: 1.9,
    shake: 0,
    cinematic: null,
    lastLook: 0,
    fov: MG.state.settings.fov || 58
  };
  const camTarget = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();

  function setCameraImmediate() {
    if (!rover) return;
    const rp = rover.position;
    cam.yaw = rover.heading + Math.PI;
    camTarget.set(rp.x, rp.y + 1.6, rp.z);
    camera.position.set(
      rp.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
      rp.y + 1.6 + Math.sin(cam.pitch) * cam.dist,
      rp.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist
    );
    camLook.copy(camTarget);
    camera.lookAt(camTarget);
  }

  function updateCamera(dt, t) {
    if (!rover) return;
    const rp = rover.position;
    // cinematic override
    if (cam.cinematic) {
      const c = cam.cinematic;
      c.t += dt;
      const k = U.saturate(c.t / c.dur);
      const e = U.easeInOutCubic(k);
      const ang = c.startAngle + (c.sweep || 0.4) * e;
      const radius = U.lerp(c.startDist || 40, c.endDist || 26, e);
      const height = U.lerp(c.startY || 18, c.endY || 9, e);
      camera.position.set(c.center.x + Math.cos(ang) * radius, c.center.y + height, c.center.z + Math.sin(ang) * radius);
      camera.lookAt(c.look.x, c.look.y + U.lerp(0, 6, e), c.look.z);
      camera.fov = U.damp(camera.fov, c.fov || 48, 1.2, dt);
      camera.updateProjectionMatrix();
      if (c.onUpdate) c.onUpdate(k);
      if (c.t >= c.dur && c.onDone) { const done = c.onDone; cam.cinematic = null; done(); }
      return;
    }
    // orbit input
    const look = MG.input.consumeLook();
    if (MG.input.isDown('KeyQ')) cam.yaw -= dt * 1.7;
    if (Math.abs(look.x) > 0.01 || Math.abs(look.y) > 0.01) {
      cam.yaw -= look.x * 0.004 * MG.state.settings.sens;
      cam.pitch = U.clamp(cam.pitch + look.y * 0.004 * (MG.state.settings.invertY ? -1 : 1) * MG.state.settings.sens, -0.12, 1.22);
      cam.lastLook = t;
    }
    if (pointerLook.x || pointerLook.y) {
      cam.yaw -= pointerLook.x * 0.004 * MG.state.settings.sens;
      cam.pitch = U.clamp(cam.pitch + pointerLook.y * 0.004 * (MG.state.settings.invertY ? -1 : 1) * MG.state.settings.sens, -0.12, 1.22);
      pointerLook.x = 0; pointerLook.y = 0;
      cam.lastLook = t;
    }
    // gentle auto-recenter behind the rover while driving forward
    const speed = Math.abs(rover.speed);
    if (speed > 2.5 && t - cam.lastLook > 2.4 && !photo.active) {
      cam.yaw = U.dampAngle(cam.yaw, rover.heading + Math.PI, 0.55, dt);
    }
    cam.dist = U.damp(cam.dist, cam.distTarget, 5, dt);
    // desired position
    const targetY = rp.y + 1.7 + Math.sin(rover.pitch) * -2.2;
    camTarget.set(rp.x, targetY, rp.z);
    const cosP = Math.cos(cam.pitch);
    camPos.set(
      rp.x + Math.sin(cam.yaw) * cosP * cam.dist,
      rp.y + 1.6 + Math.sin(cam.pitch) * cam.dist,
      rp.z + Math.cos(cam.yaw) * cosP * cam.dist
    );
    // keep camera above terrain
    const ground = MG.world.heightAt(camPos.x, camPos.z) + 1.2;
    if (camPos.y < ground) camPos.y = ground;
    camera.position.lerp(camPos, 1 - Math.exp(-7.5 * dt));
    // look
    camLook.lerp(camTarget, 1 - Math.exp(-10 * dt));
    camera.lookAt(camLook);
    // subtle speed shake
    const boostShake = rover.speed > 26 ? (rover.speed - 26) * 0.0012 : 0;
    if (boostShake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * boostShake;
      camera.position.y += (Math.random() - 0.5) * boostShake;
    }
    // fov
    const targetFov = (MG.state.settings.fov || 58) + U.saturate((rover.speed - 14) / 20) * 6;
    camera.fov = U.damp(camera.fov, targetFov, 2.5, dt);
    camera.updateProjectionMatrix();
  }

  /* ---------------------------------------------------------------- */
  /* Input: pointer look + wheel zoom                                  */
  /* ---------------------------------------------------------------- */
  const pointerLook = { x: 0, y: 0 };
  let dragging = false, lastX = 0, lastY = 0, pointerId = null;
  const isOverlay = () => overlays && overlays.anyOpen && overlays.anyOpen();

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    if (isOverlay()) return;
    dragging = true; pointerId = e.pointerId;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    pointerLook.x += dx; pointerLook.y += dy;
  });
  const endDrag = (e) => {
    if (pointerId != null && e && e.pointerId !== pointerId) return;
    dragging = false; pointerId = null;
    canvas.style.cursor = 'grab';
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  canvas.style.cursor = 'grab';
  canvas.addEventListener('wheel', (e) => {
    if (isOverlay()) return;
    e.preventDefault();
    cam.distTarget = U.clamp(cam.distTarget + Math.sign(e.deltaY) * 1.1, 5, 20);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------------------------------------------------------------- */
  /* Interaction / scan state machine                                  */
  /* ---------------------------------------------------------------- */
  const state = MG.state;
  const interact = {
    near: null,
    progress: 0,
    active: false,
    lastTarget: null,
    cooldown: 0,
    completed: 0,
    lastPct: -1
  };
  const SCAN_TIME = 1.9;
  const SCAN_RANGE_PAD = 5.5;

  function getScannables() {
    return ctx.scannables.filter((s) => s && s.position);
  }
  function nearestScannable(pos, pad) {
    let best = null, bestD = Infinity;
    const list = getScannables();
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const d = Math.hypot(pos.x - s.position.x, pos.z - s.position.z);
      const r = (s.radius || 10) + (pad || 0);
      if (d < r && d < bestD) { best = s; bestD = d; }
    }
    return best ? { s: best, d: bestD } : null;
  }
  function nearestShard(pos, pad) {
    if (!tech || !tech.shards) return null;
    let best = null, bestD = Infinity;
    const list = tech.shards;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      if (!sh || sh.collected) continue;
      const p = sh.position;
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < (pad || 3.2) && d < bestD) { best = sh; bestD = d; }
    }
    return best;
  }

  function labelFor(s) {
    const lore = MG.lore && MG.lore[s.id];
    return (lore && lore.title) || s.label || s.id;
  }
  function categoryOf(s) {
    if (s.category) return s.category;
    if (s.id && s.id.startsWith('relay')) return 'relay';
    if (s.id === 'obelisk') return 'obelisk';
    return 'station';
  }

  function scanFeedback(s) {
    const cat = categoryOf(s);
    if (s.id && s.id.startsWith('relay')) {
      if (!state.relays.has(s.id) && tech && tech.activateRelay) {
        tech.activateRelay(s.id);
        state.relays.add(s.id);
        MG.save();
        audio?.relay?.(state.relays.size);
        hud?.setRelayProgress(state.relays.size, 3);
        hud?.toast('中继已唤醒', labelFor(s) + ' · ' + state.relays.size + ' / 3', 'relay');
        drone?.say?.('信标亮了。' + (state.relays.size < 3 ? '还剩 ' + (3 - state.relays.size) + ' 座。' : '三角闭合了。'), 5);
        MG.events.emit('relay', { id: s.id, n: state.relays.size });
        if (state.relays.size >= 3 && !state.flags.allRelays) {
          state.flags.allRelays = true;
          MG.save();
          MG.events.emit('relays:all');
          sky?.pulseSignal?.();
          MG.post.flash(0.18);
          setTimeout(() => hud?.banner('三角闭合', '无名方碑', 'THE MONOLITH · 信号已回应', 5200), 700);
          setTimeout(() => drone?.say?.('三束光在方碑上方交汇了。它醒了。去看看。', 7), 1600);
          if (tech) MG.setWaypoint(tech.obeliskPosition.x, tech.obeliskPosition.z, '无名方碑');
        }
      } else if (state.relays.has(s.id)) {
        hud?.toast('信标在线', labelFor(s) + ' 已在工作', 'relay');
      }
      return;
    }
    if (s.id === 'obelisk') {
      triggerFinale();
      return;
    }
    // ordinary discovery
    const isNew = !state.discovered.has(s.id);
    state.discovered.add(s.id);
    MG.save();
    audio?.scanDone?.();
    hud?.scanFlash?.();
    hud?.setDiscovery({
      pct: MG.explore.pct(), scans: state.discovered.size, scansTotal: getScannables().length,
      shards: state.shards.size, shardsTotal: 12
    });
    if (isNew) {
      const lore = MG.lore[s.id];
      hud?.toast('扫描完成', labelFor(s) + ' · 已归档', 'scan');
      if (lore) hud?.subtitle(MG.data.droneName, quoteFromLore(lore), 6.5);
      if (tech && tech.scanPulse) tech.scanPulse(s.position, categoryOf(s));
      rover?.scanPulse?.();
      if (s.id === 'archive') {
        setTimeout(() => overlays?.openArchive?.(), 900);
      }
      if (state.discovered.size === 1) {
        setTimeout(() => drone?.say?.('档案会自动归档。地图上按 M 能看见我们走过的地方。', 6), 2500);
      }
    } else {
      hud?.toast('已归档', labelFor(s) + ' · 档案无变化', 'info');
    }
  }
  function quoteFromLore(lore) {
    const text = lore.text || '';
    const sentences = text.split(/(?<=[。！？])/).filter(Boolean);
    return sentences[0] || text.slice(0, 40);
  }

  const exploreMilestones = new Set();
  function updateInteraction(dt, t) {
    if (!rover) return;
    const pos = rover.position;
    const paused = isOverlay() || photo.active || finale.active || !!cam.cinematic;
    // shards auto-collect
    if (!paused) {
      const shard = nearestShard(pos, 3.4);
      if (shard) collectShard(shard);
    }
    if (paused) {
      if (interact.active) { interact.active = false; hud?.setScan({ active: false }); rover?.setScanning?.(false); audio?.scanStop?.(); }
      interact.near = null;
      hud?.setPrompt?.(null);
      return;
    }
    const near = nearestScannable(pos, SCAN_RANGE_PAD);
    interact.near = near ? near.s : null;
    const target = near ? near.s : null;
    // HUD prompt
    if (target) {
      const cat = categoryOf(target);
      const isRelay = target.id && target.id.startsWith('relay');
      let verb = '扫描';
      if (cat === 'obelisk') verb = '观测';
      else if (isRelay) verb = state.relays.has(target.id) ? '查看' : '唤醒';
      else if (target.id === 'archive') verb = '打开终端';
      hud?.setPrompt?.(verb + ' ' + labelFor(target), 'E');
    } else {
      hud?.setPrompt?.(null);
    }
    // scan progress
    const eDown = MG.input.isDown('KeyE');
    if (target && eDown) {
      if (!interact.active) {
        interact.active = true;
        interact.progress = 0;
        interact.lastTarget = target;
        audio?.scanStart?.();
        rover?.setScanning?.(true);
        hud?.setScan({ active: true, progress: 0, label: labelFor(target), target });
      }
      if (interact.lastTarget !== target) {
        interact.progress = 0;
        interact.lastTarget = target;
        hud?.setScan({ active: true, progress: 0, label: labelFor(target), target });
      }
      interact.progress += dt / SCAN_TIME;
      hud?.setScan?.({ active: true, progress: Math.min(1, interact.progress), label: labelFor(target), target });
      if (interact.progress >= 1) {
        interact.active = false;
        audio?.scanStop?.();
        rover?.setScanning?.(false);
        hud?.setScan({ active: false });
        scanFeedback(target);
        interact.completed++;
      }
    } else {
      if (interact.active) {
        interact.active = false;
        audio?.scanStop?.();
        rover?.setScanning?.(false);
        hud?.setScan({ active: false });
      }
    }

    // discovery stats + exploration
    MG.explore.mark(pos.x, pos.z, 18);
    const pct = MG.explore.pct();
    if (pct !== interact.lastPct) {
      interact.lastPct = pct;
    }
    const milestones = [0.2, 0.4, 0.6, 0.75];
    for (const m of milestones) {
      if (pct >= m && !exploreMilestones.has(m)) {
        exploreMilestones.add(m);
        hud?.toast('测绘更新', '静海已探索 ' + Math.round(pct * 100) + '%', 'map');
      }
    }
  }

  function collectShard(shard) {
    if (!tech || !tech.collectShard) return;
    tech.collectShard(shard.id);
    state.shards.add(shard.id);
    MG.save();
    audio?.pickup?.();
    hud?.flash?.();
    hud?.toast('数据棱镜', '已采集 ' + state.shards.size + ' / 12', 'shard');
    hud?.setDiscovery({ pct: MG.explore.pct(), scans: state.discovered.size, scansTotal: getScannables().length, shards: state.shards.size, shardsTotal: 12 });
    if (state.shards.size === 1) setTimeout(() => drone?.say?.('数据棱镜里存着旧记录。你刚才收下的那段，是三周前的。', 6), 1800);
    if (state.shards.size === 12) {
      hud?.banner('棱镜齐备', '12 / 12', 'DATA ARCHIVE COMPLETE', 5000);
      setTimeout(() => drone?.say?.('十二枚棱镜，拼起来是一整段记录。你想听听它说了什么吗。', 7), 1200);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Finale                                                            */
  /* ---------------------------------------------------------------- */
  const finale = { active: false, played: false };
  function triggerFinale() {
    if (finale.active) return;
    if (!state.flags.allRelays) {
      hud?.toast('方碑沉默', '需要先点亮三座中继信标', 'obelisk');
      drone?.say?.('它没有回应。先把三座中继点亮吧。', 5);
      return;
    }
    if (finale.played) {
      hud?.toast('方碑', '它已经醒了。', 'obelisk');
      return;
    }
    finale.active = true;
    finale.played = true;
    state.flags.obeliskAwake = true;
    MG.save();
    rover.locked = true;
    const ob = tech ? tech.obeliskPosition : new THREE.Vector3(L.obelisk.x, MG.world.heightAt(L.obelisk.x, L.obelisk.z), L.obelisk.z);
    overlays?.startCinematic?.();
    MG.post.setSpeedFX(0);
    if (tech) {
      tech.awakenObelisk();
      let lvl = 0;
      const lvlTimer = setInterval(() => {
        lvl = Math.min(1, lvl + 0.02);
        tech.setObeliskLevel(lvl);
        if (lvl >= 1) clearInterval(lvlTimer);
      }, 40);
    }
    sky?.setAurora?.(1);
    sky?.flashSky?.();
    sky?.pulseSignal?.();
    MG.post.flash(0.5);
    audio?.finalThump?.();
    cam.cinematic = {
      t: 0, dur: 7.5,
      center: new THREE.Vector3(ob.x, ob.y + 2, ob.z),
      look: new THREE.Vector3(ob.x, ob.y + 10, ob.z),
      startAngle: Math.atan2(camera.position.z - ob.z, camera.position.x - ob.x),
      sweep: 0.85, startDist: 48, endDist: 30, startY: 16, endY: 7, fov: 44
    };
    hud?.banner('无名方碑', '它醒了', 'THE MONOLITH · 静海 · 2087', 6000);
    setTimeout(() => {
      overlays?.showFinale?.(MG.data.finale, {
        onEnd() {
          finale.active = false;
          rover.locked = false;
          overlays?.endCinematic?.();
          cam.yaw = rover.heading + Math.PI;
          cam.distTarget = 10.5;
          cam.pitch = 0.24;
          state.flags.finaleSeen = true;
          MG.save();
          hud?.toast('自由漫游', '你可以继续在静海探索', 'info');
        }
      });
    }, 5200);
  }

  /* ---------------------------------------------------------------- */
  /* Photo mode                                                        */
  /* ---------------------------------------------------------------- */
  const photo = { active: false };
  const FILTERS = {
    '原始': 'none',
    '月昼': 'contrast(1.12) saturate(1.1) brightness(1.05)',
    '冷调': 'saturate(0.8) hue-rotate(-12deg) contrast(1.08) brightness(0.98)',
    '胶片': 'sepia(0.22) contrast(1.16) saturate(0.9) brightness(1.02)'
  };
  function setPhotoMode(on) {
    photo.active = !!on;
    overlays?.setPhotoMode?.(photo.active);
    if (photo.active) {
      rover.locked = true;
      audio?.ui?.();
    } else {
      rover.locked = finale.active;
    }
  }
  MG.events.on('ui:photo', () => setPhotoMode(!photo.active));
  MG.events.on('photo:capture', (meta) => capturePhoto(meta || {}));
  function capturePhoto(meta) {
    try {
      const w = renderer.domElement.width, h = renderer.domElement.height;
      const c = U.makeCanvas(w, h);
      const g = c.getContext('2d');
      const filterName = meta.filter || '原始';
      g.filter = FILTERS[filterName] || 'none';
      MG.post.render(0, MG.clock.t);
      g.drawImage(renderer.domElement, 0, 0);
      const url = c.toDataURL('image/jpeg', 0.9);
      const metaOut = {
        place: nearestPlaceName(rover.position) || '静海 · 前哨站',
        time: '2087 · 月昼 114',
        filter: filterName,
        focal: meta.fov ? Math.round(900 / Math.tan((meta.fov * Math.PI / 180) / 2) / 2) : 24,
        coord: U.fmtCoord(rover.position.x) + ' / ' + U.fmtCoord(rover.position.z)
      };
      MG.addPhoto(url, metaOut);
      overlays?.addPhoto?.(url, metaOut);
      MG.post.flash(0.9);
      audio?.scanDone?.();
      hud?.toast('照片已保存', '摄影档案 · ' + metaOut.place, 'photo');
    } catch (e) {
      console.warn('[selene] capture failed', e);
      hud?.toast('无法保存', '当前浏览器限制了画布导出', 'alert');
    }
  }
  function nearestPlaceName(p) {
    let best = null, bd = Infinity;
    const list = getScannables();
    for (const s of list) {
      const d = Math.hypot(p.x - s.position.x, p.z - s.position.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best && bd < 60 ? labelFor(best) : null;
  }

  /* ---------------------------------------------------------------- */
  /* Overlay / global key handling                                     */
  /* ---------------------------------------------------------------- */
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const code = e.code;
    if (code === 'Escape') {
      if (overlays && overlays.anyOpen && overlays.anyOpen()) { overlays.closeTop(); e.preventDefault(); }
      else if (photo.active) setPhotoMode(false);
      return;
    }
    if (overlays && overlays.anyOpen && overlays.anyOpen()) return;
    switch (code) {
      case 'KeyM': overlays?.toggleMap?.(); e.preventDefault(); break;
      case 'Tab': overlays?.isArchiveOpen?.() ? overlays.closeArchive() : overlays?.openArchive?.(); e.preventDefault(); break;
      case 'KeyP': setPhotoMode(!photo.active); e.preventDefault(); break;
      case 'KeyF': rover?.toggleHeadlights?.(); audio?.ui?.(); break;
      case 'KeyR': {
        if (!rover) break;
        rover.teleport?.(L.spawn.x, L.spawn.z, L.spawn.heading);
        hud?.toast('已召回', '月兔七号返回前哨站', 'info');
        break;
      }
      case 'KeyK': overlays?.openSettings?.(); break;
      case 'KeyH': {
        MG.setSetting('showHints', !MG.state.settings.showHints);
        hud?.toast('提示', MG.state.settings.showHints ? '已开启' : '已关闭', 'info');
        break;
      }
    }
  });

  MG.events.on('ui:interact', () => {
    MG.input.down.add('KeyE');
    setTimeout(() => MG.input.down.delete('KeyE'), 260);
  });
  MG.events.on('ui:map', () => overlays?.toggleMap?.());
  MG.events.on('ui:archive', () => overlays?.openArchive?.());
  MG.events.on('ui:mute', () => {
    const m = !MG.state.settings.muted;
    MG.setSetting('muted', m);
    audio?.setMuted?.(m);
    hud?.toast('声音', m ? '已静音' : '已开启', 'info');
  });
  MG.events.on('archive:locate', (id) => {
    const s = getScannables().find((x) => x.id === id);
    if (s) {
      MG.setWaypoint(s.position.x, s.position.z, labelFor(s));
      overlays?.closeTop?.();
      hud?.toast('航点已设定', labelFor(s), 'map');
    }
  });

  // Start flow
  let started = false;
  function startGame(fast) {
    if (started) return;
    started = true;
    state.flags.started = true;
    state.flags.introSeen = true;
    MG.save();
    audio?.init?.();
    audio?.setMuted?.(state.settings.muted);
    overlays?.finishBoot?.();
    overlays?.endCinematic?.();
    MG.post.setLetterbox(0);
    hud?.setPaused?.(false);
    cam.cinematic = null;
    setCameraImmediate();
    cam.yaw = rover.heading + Math.PI + 0.35;
    cam.dist = 14; cam.distTarget = 10.5;
    MG.post.flash(0.28);
    if (!fast) {
      setTimeout(() => hud?.banner('静海 · 月昼 114', 'SELENE-Δ 前哨站', 'MARE TRANQUILLITATIS · 北纬 0.7°', 5200), 500);
      setTimeout(() => drone?.say?.('早上好，驾驶员。乘员们三天前撤离了，现在整座前哨只剩我们两个。', 7), 1800);
      setTimeout(() => drone?.say?.('中央枢纽那边有台档案终端。你可以先去看看，顺便熟悉一下车。', 7), 9000);
    }
    if (overlays && overlays.hintControls) overlays.hintControls(true);
    setTimeout(() => {
      if (overlays && overlays.hintControls) overlays.hintControls(false);
    }, 14000);
  }
  if (overlays && overlays.onStartRequested) {
    overlays.onStartRequested(() => startGame(false));
  }

  // Wire drone events -> HUD
  MG.events.on('drone:say', (p) => {
    if (!p) return;
    hud?.subtitle?.(p.speaker || '萤-3', p.text, p.duration || 6);
  });
  MG.events.on('drone:hint', (p) => {
    if (!p) return;
    hud?.toast?.('萤-3', p.text || p, 'info');
  });
  MG.events.on('quality', (q) => {
    MG.post.setQuality(q);
    renderer.setPixelRatio(Math.min(MG.env.dpr, q === 'high' ? 2 : 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    MG.post.resize(window.innerWidth, window.innerHeight);
    const size = q === 'high' ? 2048 : q === 'medium' ? 1536 : 1024;
    sun.shadow.mapSize.set(size, size);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  });

  /* ---------------------------------------------------------------- */
  /* Resize                                                            */
  /* ---------------------------------------------------------------- */
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    MG.post.resize(w, h);
  }
  window.addEventListener('resize', onResize);
  onResize();

  /* ---------------------------------------------------------------- */
  /* Shadow follow                                                     */
  /* ---------------------------------------------------------------- */
  const shadowTarget = new THREE.Vector3();
  function updateSunShadow() {
    if (!rover) return;
    const p = rover.position;
    const texel = (shadowExtent * 2) / shadowSize;
    shadowTarget.set(Math.round(p.x / texel) * texel, p.y, Math.round(p.z / texel) * texel);
    sun.target.position.copy(shadowTarget);
    sun.position.copy(MG.CONFIG.sunDir).multiplyScalar(200).add(shadowTarget);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

  /* ---------------------------------------------------------------- */
  /* Boot sequence                                                     */
  /* ---------------------------------------------------------------- */
  let bootDone = false;
  (async function boot() {
    try {
      if (overlays && overlays.showBoot) overlays.showBoot(0.05, '初始化渲染管线');
      hud?.showTouch?.(MG.env.touch && window.innerWidth < 900);
    } catch (e) { console.warn(e); }
    for (let i = 0; i < 3; i++) {
      if (overlays && overlays.setBootProgress) overlays.setBootProgress(0.2 + i * 0.2, i === 1 ? '载入静海地形' : '校准月面光照');
      updateSunShadow();
      setCameraImmediate();
      MG.post.render(0.016, 0);
      await MG.nextFrame();
    }
    if (overlays && overlays.setBootProgress) overlays.setBootProgress(0.95, '链路就绪');
    await MG.wait(280);
    bootDone = true;
    if (overlays && overlays.finishBoot) overlays.finishBoot();
    await MG.wait(220);
    const skipIntro = state.flags.introSeen && state.flags.started;
    if (overlays && overlays.showIntro) {
      if (skipIntro) {
        startGame(true);
      } else {
        overlays.showIntro();
      }
    } else {
      startGame(true);
    }
  })();

  /* ---------------------------------------------------------------- */
  /* Frame loop                                                        */
  /* ---------------------------------------------------------------- */
  const clock = new THREE.Clock();
  let elapsed = 0;
  let fpsAccum = 0, fpsFrames = 0;
  MG.fps = 60;
  const HUD_UPDATE = 1 / 30;
  let hudAccum = 0;

  function frame() {
    requestAnimationFrame(frame);
    const rawDt = clock.getDelta();
    const dt = Math.min(0.05, rawDt);
    elapsed += dt;
    MG.clock.t = elapsed; MG.clock.dt = dt; MG.clock.frame++;

    const paused = isOverlay() || photo.active;
    const simDt = paused ? Math.min(dt, 0.016) : dt;

    for (const key in systems) {
      const s = systems[key];
      if (!s || !s.update) continue;
      try { s.update(paused ? simDt * 0.25 : dt, elapsed); }
      catch (e) { if (!s.__err) { s.__err = true; console.error('[selene] update ' + key, e); window.__lastError = key + ': ' + e.message; } }
    }

    if (audio && rover) audio.engine?.(Math.abs(rover.speed), rover.state && rover.state.boosting);
    if (audio) audio.update?.(dt);

    if (bootDone) updateInteraction(dt, elapsed);

    updateCamera(dt, elapsed);
    updateSunShadow();

    MG.post.setSpeedFX(rover ? U.saturate((Math.abs(rover.speed) - 18) / 18) * 0.9 : 0);
    MG.post.setLetterbox(overlays && overlays.isFinaleOpen && overlays.isFinaleOpen() ? 0.1 : (overlays && overlays.isCinematic && overlays.isCinematic() ? 0.08 : 0));

    MG.post.render(dt, elapsed);

    hudAccum += dt;
    if (hud && hudAccum >= HUD_UPDATE) {
      hudAccum = 0;
      try {
        hud.update(dt, elapsed);
        if (rover) {
          const heading = rover.heading;
          hud.setTelemetry({
            speed: Math.abs(rover.speed), heading, battery: 0.86 - (state.odometer / 40000),
            odometer: state.odometer, throttle: MG.input.axes().throttle, boost: rover.boost,
            pitch: rover.pitch, roll: rover.roll, wheels: rover.wheelLoads,
            gear: rover.speed < -0.2 ? 'R' : Math.abs(rover.speed) < 0.15 ? 'P' : 'D'
          });
          hud.setCompass(heading);
          hud.setRadar({
            rover: { x: rover.position.x, z: rover.position.z, heading },
            waypoint: state.waypoint,
            entities: getScannables().map((s) => ({
              x: s.position.x, z: s.position.z, kind: categoryOf(s), label: labelFor(s),
              active: s.id && s.id.startsWith('relay') ? state.relays.has(s.id) : undefined,
              shard: categoryOf(s) === 'shard' && !state.shards.has(s.id)
            })),
            range: 320
          });
          hud.setSignal(0.72 + 0.2 * Math.sin(elapsed * 0.7) + (state.relays.size * 0.05));
          const targets = getScannables()
            .filter((s) => Math.hypot(s.position.x - rover.position.x, s.position.z - rover.position.z) < 120)
            .slice(0, 12)
            .map((s) => ({
              position: s.position, label: labelFor(s), id: s.id,
              discovered: state.discovered.has(s.id) || (s.id && s.id.startsWith('relay') && state.relays.has(s.id)),
              category: categoryOf(s)
            }));
          hud.setTargets(targets);
        }
        hud.setDiscovery({
          pct: MG.explore.pct(), scans: state.discovered.size, scansTotal: getScannables().length,
          shards: state.shards.size, shardsTotal: 12
        });
        hud.setRelayProgress(state.relays.size, 3);
        hud.setPaused(paused && !photo.active);
      } catch (e) { if (!window.__huderr) { window.__huderr = String(e); console.error(e); } }
    }

    MG.input.endFrame();

    fpsAccum += rawDt; fpsFrames++;
    if (fpsAccum > 1) { MG.fps = Math.round(fpsFrames / fpsAccum); fpsAccum = 0; fpsFrames = 0; }
  }
  setCameraImmediate();
  requestAnimationFrame(frame);

  MG.game = {
    startGame, triggerFinale, setPhotoMode, systems, ctx, cam, interact,
    get started() { return started; }
  };
  MG.log('main ready · systems: ' + Object.keys(systems).join(', '));
})();



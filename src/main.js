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
  const bootParams = new URLSearchParams(location.search);
  const forcedQuality = bootParams.get('q');
  if (forcedQuality && ['ultra', 'high', 'medium', 'low'].includes(forcedQuality)) {
    MG.state.q = forcedQuality;
    MG.state.settings.quality = forcedQuality;
  }
  /* ---------------------------------------------------------------- */
  /* Resolution policy                                                 */
  /* ---------------------------------------------------------------- */
  /* The 4K tier renders a ~3840x2160 backing store regardless of window
     size: on smaller windows that is supersampling, on a 4K display it is
     1:1. Everything downstream (post chain, bloom, grain) inherits it.    */
  const ULTRA_PIXELS = 3840 * 2160;
  const ULTRA_MAX_RATIO = 3;
  function targetPixelRatio(q) {
    if (q === 'ultra') {
      const css = Math.max(1, (window.innerWidth || 1) * (window.innerHeight || 1));
      const r = Math.sqrt(ULTRA_PIXELS / css);
      return Math.min(ULTRA_MAX_RATIO, Math.max(1, r));
    }
    return Math.min(MG.env.dpr, q === 'high' ? 2 : 1.5);
  }
  function applyResolution(q) {
    renderer.setPixelRatio(targetPixelRatio(q));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    MG.post.resize(window.innerWidth, window.innerHeight);
  }

  const skipIntroParam = bootParams.get('skipintro') === '1';
  const testMode = bootParams.get('test') === '1';
  window.__seleneTest = testMode;
  const noShadow = testMode || bootParams.get('noshadow') === '1';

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
  renderer.setPixelRatio(targetPixelRatio(MG.state.q));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = !noShadow;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.setClearColor(0x04060a, 1);
  MG.renderer = renderer;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03050a);
  scene.fog = new THREE.FogExp2(new THREE.Color(MG.CONFIG.fog.color), MG.CONFIG.fog.density);
  scene.fog.color.setHex(0x0b0f16);
  MG.scene = scene;

  const camera = new THREE.PerspectiveCamera(MG.state.settings.fov || 58, window.innerWidth / window.innerHeight, 0.2, 4000);
  camera.position.set(0, 20, 60);
  MG.camera = camera;

  MG.kit.init(renderer, scene);

  /* ---------------------------------------------------------------- */
  /* Lights                                                            */
  /* ---------------------------------------------------------------- */
  const sun = new THREE.DirectionalLight(MG.CONFIG.light.sun, MG.CONFIG.light.sunIntensity);
  sun.castShadow = !noShadow;
  const shadowSize = testMode ? 512 : MG.state.q === 'ultra' ? 4096 : MG.state.q === 'high' ? 2048 : MG.state.q === 'medium' ? 1536 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const sc = sun.shadow.camera;
  const shadowExtent = MG.state.q === 'ultra' ? 82 : MG.state.q === 'high' ? 72 : 60;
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
  MG.post.setExposure(1.10);
  MG.post.setQuality(testMode ? 'low' : MG.state.q);
  if (testMode) renderer.setPixelRatio(0.7);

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
    holdUntil: 0,
    fov: MG.state.settings.fov || 58,
    intro: { active: true, angle: 0.9, dist: 52, height: 24, blend: 0, target: 0 },
    blending: 0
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
    // title-screen orbit around the outpost, blending into the chase cam on start
    if (cam.intro) {
      const i = cam.intro;
      i.blend = U.damp(i.blend, i.target, i.target > 0.5 ? 1.25 : 40, dt);
      if (i.target > 0.5 && i.blend > 0.985) i.active = false;
      if (i.active || i.blend < 0.999) {
        i.angle += dt * 0.045;
        const icx = 0, icz = -2;
        const ix = icx + Math.cos(i.angle) * i.dist;
        const iz = icz + Math.sin(i.angle) * i.dist;
        const iy = MG.world.heightAt(ix, iz) + i.height;
        const introPosX = ix, introPosY = Math.max(iy, 22), introPosZ = iz;
        // chase target
        const cosP = Math.cos(cam.pitch);
        const cx = rp.x + Math.sin(cam.yaw) * cosP * cam.dist;
        const cy = rp.y + 1.6 + Math.sin(cam.pitch) * cam.dist;
        const cz = rp.z + Math.cos(cam.yaw) * cosP * cam.dist;
        const k = U.easeInOutCubic(U.saturate(i.blend));
        camera.position.set(
          U.lerp(introPosX, cx, k),
          U.lerp(introPosY, cy, k),
          U.lerp(introPosZ, cz, k)
        );
        const lookX = U.lerp(0, rp.x, k), lookZ = U.lerp(-2, rp.z, k);
        const lookY = U.lerp(9, rp.y + 1.7, k);
        camLook.set(lookX, lookY, lookZ);
        camera.lookAt(camLook);
        camera.fov = U.damp(camera.fov, U.lerp(46, (MG.state.settings.fov || 58) + U.saturate((rover.speed - 14) / 20) * 6, k), 2.2, dt);
        camera.updateProjectionMatrix();
        if (cam.cinematic) { /* finale overrides intro */ }
        else return;
      }
    }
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
    if (cam.lastLook > 1e8 && ((cam.holdUntil && t > cam.holdUntil) || Math.abs(rover.speed) > 1.5 || Math.abs(look.x) + Math.abs(look.y) > 0.5 || pointerLook.x || pointerLook.y)) {
      cam.lastLook = t;
    }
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
    if (speed > 2.5 && t - cam.lastLook > 2.4 && cam.lastLook < 1e8 && !photo.active) {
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
    lastPct: -1,
    requestScanFrames: 0
  };
  const SCAN_TIME = 1.9;
  const SCAN_RANGE_PAD = 5.5;

  function isCollected(s) {
    if (!s || !s.id) return false;
    if (s.category === 'shard') return state.shards.has(s.id) || (s.collected === true);
    return false;
  }
  function getScannables() {
    return ctx.scannables.filter((s) => s && s.position);
  }
  function getActiveScannables() {
    return getScannables().filter((s) => !isCollected(s));
  }
  function archiveTotal() {
    let n = 0;
    getScannables().forEach((s) => { if (s.category !== 'shard') n++; });
    return n;
  }
  function nearestScannable(pos, pad) {
    let best = null, bestD = Infinity;
    const list = getActiveScannables();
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
    /* proximity pickup is checked every frame; radius is generous on touch */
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
        audio?.setRelayTone?.(state.relays.size);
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
      pct: MG.explore.pct(), scans: state.discovered.size, scansTotal: archiveTotal(),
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
    if (interact.requestScanFrames > 0) interact.requestScanFrames--;
    const eDown = MG.input.isDown('KeyE') || interact.requestScanFrames > 0;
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
        interact.requestScanFrames = 0;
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
    hud?.setDiscovery({ pct: MG.explore.pct(), scans: state.discovered.size, scansTotal: archiveTotal(), shards: state.shards.size, shardsTotal: 12 });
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
    audio?.setRelayTone?.(3);
    const ob = tech ? tech.obeliskPosition : new THREE.Vector3(L.obelisk.x, MG.world.heightAt(L.obelisk.x, L.obelisk.z), L.obelisk.z);
    overlays?.startCinematic?.();
    if (cam.intro) { cam.intro.active = false; cam.intro.blend = 1; cam.intro.target = 1; }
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
  // Shutter callback registered by overlays: it asks main for the frame, then shows it.
  if (overlays && overlays.onCapture) {
    overlays.onCapture((meta) => capturePhoto(meta || {}, true));
  }
  function capturePhoto(meta, viaCallback) {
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
      if (viaCallback && overlays && overlays.receiveCapture) overlays.receiveCapture(url, metaOut);
      else overlays?.addPhoto?.(url, metaOut);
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
  const unlockAudio = () => { if (started) audio?.init?.(); };
  window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
  window.addEventListener('keydown', unlockAudio, { once: true });
  function startGame(fast) {
    if (started) return;
    started = true;
    state.flags.started = true;
    state.flags.introSeen = true;
    MG.save();
    audio?.init?.();
    audio?.setMuted?.(state.settings.muted);
    overlays?.finishBoot?.();
    overlays?.closeIntro?.();
    overlays?.endCinematic?.();
    MG.post.setLetterbox(0);
    hud?.setPaused?.(false);
    cam.cinematic = null;
    setCameraImmediate();
    // Opening shot: a low REAR three-quarter of the rover. It must sit behind the
    // vehicle, not in front of it: a front camera mirrors left/right against the
    // controls, so every steer in the first seconds reads backwards. From behind we
    // still get the hero rover against the outpost it is facing.
    cam.yaw = rover.heading + Math.PI - 0.72;   // behind and off to one side
    cam.pitch = 0.14;
    cam.dist = 9.4;
    cam.distTarget = 10.8;
    camera.position.set(
      rover.position.x + Math.sin(cam.yaw) * 9.4,
      rover.position.y + 3.4,
      rover.position.z + Math.cos(cam.yaw) * 9.4
    );
    camera.lookAt(rover.position.x + Math.sin(rover.heading) * 1.5, rover.position.y + 2.1, rover.position.z + Math.cos(rover.heading) * 1.5);
    cam.holdUntil = (MG.clock.t || 0) + 6.5;  // hold the framed shot, then settle behind
    cam.lastLook = 1e9;
    if (cam.intro) { cam.intro.active = false; cam.intro.blend = 1; cam.intro.target = 1; }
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
    applyResolution(q);
    const size = q === 'ultra' ? 4096 : q === 'high' ? 2048 : q === 'medium' ? 1536 : 1024;
    sun.shadow.mapSize.set(size, size);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  });

  /* ---------------------------------------------------------------- */
  /* Resize                                                            */
  /* ---------------------------------------------------------------- */
  /* declared before onResize's first call; adaptQuality() drives it later */
  const adaptive = { lowStreak: 0, highStreak: 0, level: 0, last: 0 };
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    /* the 4K tier targets a constant pixel budget, so a resize changes the
       ratio (unless adaptive quality has already stepped in) */
    if (MG.state.q === 'ultra' && adaptive.level === 0 && !testMode) {
      renderer.setPixelRatio(targetPixelRatio('ultra'));
    }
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
    const bootStart = performance.now();
    for (let i = 0; i < 3; i++) {
      if (overlays && overlays.setBootProgress) overlays.setBootProgress(0.2 + i * 0.2, i === 1 ? '载入静海地形' : '校准月面光照');
      updateSunShadow();
      setCameraImmediate();
      MG.post.render(0.016, 0);
      if (performance.now() - bootStart > 3200) break; // slow GPUs: don't stall on warm-up
      await MG.nextFrame();
    }
    if (overlays && overlays.setBootProgress) overlays.setBootProgress(0.95, '链路就绪');
    await MG.wait(280);
    bootDone = true;
    if (overlays && overlays.finishBoot) overlays.finishBoot();
    const skipIntro = skipIntroParam;
    if (skipIntro) {
      startGame(true);
      return;
    }
    await MG.wait(220);
    if (overlays && overlays.showIntro) {
      overlays.showIntro();
    } else {
      startGame(true);
    }
  })();

  /* ---------------------------------------------------------------- */
  /* Adaptive quality: keep frame rate playable on real hardware       */
  /* ---------------------------------------------------------------- */
  function adaptQuality(fps) {
    const now = performance.now();
    if (now - adaptive.last < 2500) return;
    if (fps < 45) { adaptive.lowStreak++; adaptive.highStreak = 0; }
    else if (fps > 58) { adaptive.highStreak++; adaptive.lowStreak = 0; }
    else { adaptive.lowStreak = 0; adaptive.highStreak = 0; }
    if (adaptive.lowStreak >= 2 && adaptive.level < 2) {
      adaptive.level++;
      adaptive.last = now; adaptive.lowStreak = 0;
      /* step down gently, but never below ~1440p of backing store */
      const css = Math.max(1, window.innerWidth * window.innerHeight);
      const floor = Math.min(targetPixelRatio(MG.state.q), Math.max(0.75, Math.sqrt((2560 * 1440) / css)));
      const pr = renderer.getPixelRatio() * 0.85;
      renderer.setPixelRatio(Math.max(floor, pr));
      MG.post.resize(window.innerWidth, window.innerHeight);
    } else if (adaptive.highStreak >= 6 && adaptive.level > 0) {
      adaptive.level--;
      adaptive.last = now; adaptive.highStreak = 0;
      renderer.setPixelRatio(targetPixelRatio(MG.state.q));
      MG.post.resize(window.innerWidth, window.innerHeight);
    }
  }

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
            entities: getActiveScannables().map((s) => ({
              x: s.position.x, z: s.position.z, kind: categoryOf(s), label: labelFor(s),
              active: s.id && s.id.startsWith('relay') ? state.relays.has(s.id) : undefined,
              shard: categoryOf(s) === 'shard' && !state.shards.has(s.id)
            })),
            range: 320
          });
          hud.setSignal(0.72 + 0.2 * Math.sin(elapsed * 0.7) + (state.relays.size * 0.05));
          const targets = getActiveScannables()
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
          pct: MG.explore.pct(), scans: state.discovered.size, scansTotal: archiveTotal(),
          shards: state.shards.size, shardsTotal: 12
        });
        hud.setRelayProgress(state.relays.size, 3);
        hud.setPaused(paused && !photo.active);
      } catch (e) { if (!window.__huderr) { window.__huderr = String(e); console.error(e); } }
    }

    MG.input.endFrame();

    fpsAccum += rawDt; fpsFrames++;
    if (fpsAccum > 1) {
      MG.fps = Math.round(fpsFrames / fpsAccum); fpsAccum = 0; fpsFrames = 0;
      if (!window.__seleneTest) adaptQuality(MG.fps);
    }
  }
  setCameraImmediate();
  requestAnimationFrame(frame);

  MG.game = {
    startGame, triggerFinale, setPhotoMode, systems, ctx, cam, interact, photoMode: photo,
    get started() { return started; },
    setIntroBlend(v) { if (cam.intro) { cam.intro.blend = v; cam.intro.active = v < 1; cam.intro.target = 1; } },
    /** QA hook: scan a scannable by id without the proximity/hold loop. */
    scan(id) {
      const s = getScannables().find((x) => x.id === id);
      if (s) { scanFeedback(s); return true; }
      return false;
    },
    collectAllShards() {
      getScannables().filter((s) => s.category === 'shard').forEach((s) => {
        if (!state.shards.has(s.id) && tech && tech.collectShard) {
          tech.collectShard(s.id);
          state.shards.add(s.id);
        }
      });
      MG.save();
    },
    snapCamera() {
      if (!rover) return;
      const rp = rover.position;
      const cosP = Math.cos(cam.pitch);
      camera.position.set(
        rp.x + Math.sin(cam.yaw) * cosP * cam.dist,
        rp.y + 1.6 + Math.sin(cam.pitch) * cam.dist,
        rp.z + Math.cos(cam.yaw) * cosP * cam.dist
      );
      const ground = MG.world.heightAt(camera.position.x, camera.position.z) + 1.2;
      if (camera.position.y < ground) camera.position.y = ground;
      camLook.set(rp.x, rp.y + 1.7, rp.z);
      camera.lookAt(camLook);
      camera.fov = MG.state.settings.fov || 58;
      camera.updateProjectionMatrix();
    },
    renderOnce() { MG.post.render(0.016, elapsed); }
  };

  // Viewer update hook: preserve progress across a live republish (if present).
  if (window.claude && window.claude.hot && typeof window.claude.hot.snapshot === 'function') {
    const snapshot = () => ({
      discovered: Array.from(state.discovered),
      shards: Array.from(state.shards),
      relays: Array.from(state.relays),
      flags: state.flags,
      odometer: state.odometer,
      waypoint: state.waypoint
    });
    window.claude.hot.snapshot(snapshot);
    try {
      const incoming = window.claude.hot.data;
      if (incoming && typeof incoming === 'object') {
        if (Array.isArray(incoming.discovered)) incoming.discovered.forEach((id) => state.discovered.add(id));
        if (Array.isArray(incoming.shards)) incoming.shards.forEach((id) => state.shards.add(id));
        if (Array.isArray(incoming.relays)) incoming.relays.forEach((id) => state.relays.add(id));
        if (incoming.flags) Object.assign(state.flags, incoming.flags);
        if (typeof incoming.odometer === 'number') state.odometer = incoming.odometer;
        if (incoming.waypoint) state.waypoint = incoming.waypoint;
      }
    } catch (e) {}
  }
  MG.log('main ready · systems: ' + Object.keys(systems).join(', '));
})();

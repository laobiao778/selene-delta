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

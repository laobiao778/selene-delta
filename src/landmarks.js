/*
 * SELENE-Δ — 遗迹与残骸 · remote landmarks
 * Four hand-built exploration sites, each a hero prop in its own little site:
 *   wreck       废弃探测车 · 未归队       (-72,-168)  a dead rover that is not ours
 *   probe       低温钻探器 · 永夜区样本   (-46, 236)  cryo drill rig, frost, cold light
 *   observatory 太阳风观测站              (164,-198)  foil antennae, dome, slow dish
 *   lookout     环形山瞭望点              (-122, 44)  painted rim lookout over the obelisk crater
 * Primitives + procedural canvases only. Seeded scatter. Everything sunk into MG.world.heightAt.
 * One real point light per site at most; the rest of the glow is emissive + additive sprites.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const L = MG.CONFIG.layout;
  const PI = Math.PI;
  const TAU = PI * 2;

  const landmarks = (MG.systems.landmarks = {});
  const TX = {};
  const M = {};
  let K = null;
  let MATS = null;

  const anim = {
    pulses: [],     // kit.beacon groups
    leds: [],       // { mat, gm, base, phase, speed, mode }
    spins: [],      // { obj, axis, speed }
    sways: [],      // { obj, ax, az, amp, speed, phase }
    iceMats: [],    // emissive ice materials
    vapor: [],      // particle systems
    pennants: [],   // cloth
    fans: []
  };

  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _q2 = new THREE.Quaternion();
  const AXIS_Z = new THREE.Vector3(0, 0, 1);
  const _dummy = new THREE.Object3D();
  // active site origin (world), set by each build function; lets helpers take local coords
  const SITE = { x: 0, z: 0, y: 0 };

  /* ================================================================== */
  /*  Small build helpers                                               */
  /* ================================================================== */
  // Material cache: identical parameter sets share one material so static merges
  // collapse into a handful of draw calls and GPU state changes.
  const _matCache = new Map();
  const _matKey = (o) => {
    const ks = Object.keys(o).sort();
    let k = '';
    for (let i = 0; i < ks.length; i++) {
      const v = o[ks[i]];
      if (v && v.isTexture) k += ks[i] + ':tex:' + v.uuid + ';';
      else if (v && v.isColor) k += ks[i] + ':#' + v.getHexString() + ';';
      else if (v && v.toArray) k += ks[i] + ':' + v.toArray().join(',') + ';';
      else k += ks[i] + ':' + v + ';';
    }
    return k;
  };
  function std(o) {
    const key = _matKey(o);
    const hit = _matCache.get(key);
    if (hit) return hit;
    const m = new THREE.MeshStandardMaterial(o);
    if (K && K.envMap) {
      m.envMap = K.envMap;
      m.envMapIntensity = o.envMapIntensity == null ? 0.55 : o.envMapIntensity;
    }
    _matCache.set(key, m);
    return m;
  }
  function basic(color, opts) {
    const m = new THREE.MeshBasicMaterial(Object.assign({ color: color }, opts || {}));
    m.toneMapped = false;
    return m;
  }
  function add(parent, child, x, y, z) {
    if (x !== undefined) child.position.set(x, y || 0, z || 0);
    parent.add(child);
    return child;
  }
  function box(w, h, d, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function boxAt(parent, w, h, d, mat, x, y, z) {
    return add(parent, box(w, h, d, mat), x, y, z);
  }
  function bbox(w, h, d, bevel, mat) { return K.bevelBox(w, h, d, bevel, mat); }
  function cyl(rt, rb, h, mat, seg, axis) { return K.cylinder(rt, rb, h, mat, seg || 10, { axis: axis }); }
  function cylAt(parent, rt, rb, h, mat, x, y, z, seg, axis) {
    return add(parent, cyl(rt, rb, h, mat, seg, axis), x, y, z);
  }
  function torusAt(parent, r, tube, mat, x, y, z, axis, radial, tubular) {
    const t = K.torus(r, tube, mat, null, radial || 4, tubular || 14);
    if (axis === 'x') t.rotation.y = PI / 2;
    else if (axis === 'z') t.rotation.x = PI / 2;
    else if (axis === 'flat') t.rotation.x = PI / 2;
    return add(parent, t, x, y, z);
  }
  function rod(parent, ax, ay, az, bx, by, bz, r, mat, seg) {
    const s = K.strut(new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz), r, mat, seg || 6);
    parent.add(s);
    return s;
  }
  function tankLite(radius, length, mat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12, 1, true), mat);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 5, 0, TAU, 0, PI / 2), mat);
      cap.scale.y = 0.6;
      cap.position.y = s * length / 2;
      if (s < 0) cap.rotation.x = PI;
      cap.castShadow = true; cap.receiveShadow = true;
      g.add(cap);
    }
    return g;
  }
  function groupAt(parent, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x || 0, y || 0, z || 0);
    parent.add(g);
    return g;
  }
  function label(text, opts) { return K.textPlane(text, opts || {}); }
  function softDotTex(size, color) {
    return U.radialTexture(size || 64, [
      [0, color || 'rgba(255,255,255,1)'],
      [0.25, 'rgba(190,232,255,0.5)'],
      [0.65, 'rgba(140,200,255,0.12)'],
      [1, 'rgba(0,0,0,0)']
    ], { srgb: true });
  }

  /* A read-at-distance beacon: emissive core + additive sprite, no point light. */
  function beaconAt(parent, x, y, z, color, size, opts) {
    opts = opts || {};
    const b = K.beacon(color, size, {
      coreSize: opts.coreSize || 0.09,
      speed: opts.speed == null ? 1.5 : opts.speed,
      phase: opts.phase == null ? 0 : opts.phase,
      flicker: opts.flicker || 0,
      light: false
    });
    b.position.set(x, y, z);
    noMerge(b);
    parent.add(b);
    anim.pulses.push(b);
    return b;
  }

  /* Blinking science LED with its own sprite halo. */
  function led(parent, x, y, z, color, size, speed, phase) {
    const r = size || 0.05;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), basic(color));
    dot.position.set(x, y, z);
    noMerge(dot);
    parent.add(dot);
    const gm = new THREE.SpriteMaterial({
      map: softDotTex(64), color: color, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true
    });
    gm.toneMapped = false;
    const glow = new THREE.Sprite(gm);
    glow.scale.setScalar(r * 14);
    glow.position.set(x, y, z);
    parent.add(glow);
    anim.leds.push({ mat: dot.material, gm: gm, base: 1, speed: speed == null ? 1.2 : speed, phase: phase || 0 });
    return dot;
  }

  /* Tiny emissive bulb on a stalk (reads warm up close, glows far away). */
  function lamp(parent, x, y, z, color, size, glowSize) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size || 0.07, 10, 8), basic(color));
    m.position.set(x, y, z);
    noMerge(m);
    parent.add(m);
    const g = U.glowSprite(color, glowSize || (size || 0.07) * 20, 1.0, { fog: true });
    g.position.set(x, y, z);
    parent.add(g);
    return m;
  }

  /* Ground decal conformed to the terrain normal. Coords are site-local. */
  function groundDecal(tex, w, d, lx, lz, rot, opts) {
    opts = opts || {};
    const wx = SITE.x + lx, wz = SITE.z + lz;
    const n = MG.world.normalAt(wx, wz, _n.clone());
    const mat = std({
      map: tex, transparent: true, opacity: opts.opacity == null ? 1 : opts.opacity,
      color: opts.color || 0xffffff, roughness: 1, metalness: 0,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      side: THREE.DoubleSide, alphaTest: 0.015
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.position.set(lx, MG.world.heightAt(wx, wz) - SITE.y + (opts.lift == null ? 0.045 : opts.lift), lz);
    _q.setFromUnitVectors(AXIS_Z, n);
    _q2.setFromAxisAngle(n, rot || 0);
    m.quaternion.copy(_q2).multiply(_q);
    m.receiveShadow = true;
    m.renderOrder = 1;
    return m;
  }

  /* Ribbon strip following the terrain (tracks / cable conduits / painted paths). */
  function ribbon(points, width, mat, lift) {
    const N = points.length;
    const pos = new Float32Array(N * 2 * 3);
    const idx = [];
    for (let i = 0; i < N; i++) {
      const p = points[i];
      const a = points[Math.max(0, i - 1)], b = points[Math.min(N - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const l = width * 0.5;
      for (let s = 0; s < 2; s++) {
        const off = s ? l : -l;
        const x = p.x + nx * off, z = p.z + nz * off;
        const y = MG.world.heightAt(x, z) + (lift == null ? 0.05 : lift);
        const k = (i * 2 + s) * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      }
      if (i < N - 1) {
        const a0 = i * 2, a1 = i * 2 + 1, b0 = i * 2 + 2, b1 = i * 2 + 3;
        idx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    m.renderOrder = 1;
    return m;
  }

  /* Cheap rising vapour / dust field. */
  function particleField(parent, x, y, z, count, opts) {
    opts = opts || {};
    const pos = new Float32Array(count * 3);
    const seed = opts.seed || 1;
    const rnd = U.rng(seed);
    const spread = opts.spread || 0.8;
    const height = opts.height || 4;
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = x + (rnd() - 0.5) * spread;
      pos[i * 3 + 1] = y + rnd() * height;
      pos[i * 3 + 2] = z + (rnd() - 0.5) * spread;
      speeds[i] = (opts.speed || 0.25) * (0.5 + rnd());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: opts.size || 0.15, map: opts.tex || TX.dotSoft, color: opts.color || 0xbfe8ff,
      transparent: true, opacity: opts.opacity == null ? 0.5 : opts.opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      fog: opts.fog !== false
    });
    mat.toneMapped = false;
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    parent.add(p);
    anim.vapor.push({ points: p, pos: pos, speeds: speeds, count: count, baseY: y, height: height, spread: spread, x: x, z: z, drift: opts.drift || 0.15, phase: rnd() * TAU });
    return p;
  }

  /* Terrain-sunk rock instance scatter (world coords). */
  function scatterRocks(parent, cx, cz, seed, count, rMin, rMax, sMin, sMax, opts) {
    opts = opts || {};
    const geo = rockGeo(seed, opts.detail == null ? 0 : opts.detail);
    const im = new THREE.InstancedMesh(geo, opts.mat || MATS.rock, count);
    im.castShadow = true; im.receiveShadow = true;
    const rnd = U.rng(seed * 7 + 13);
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      const r = rMin + Math.sqrt(rnd()) * (rMax - rMin);
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const s = sMin + rnd() * (sMax - sMin);
      const h = MG.world.heightAt(SITE.x + x, SITE.z + z) - SITE.y;
      _dummy.position.set(x, h - s * (opts.sink == null ? 0.42 : opts.sink), z);
      _dummy.rotation.set(rnd() * 0.4 - 0.2, rnd() * TAU, rnd() * 0.4 - 0.2);
      _dummy.scale.set(s * (0.8 + rnd() * 0.5), s * (0.6 + rnd() * 0.45), s * (0.8 + rnd() * 0.5));
      _dummy.updateMatrix();
      im.setMatrixAt(i, _dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    parent.add(im);
    return im;
  }

  function rockGeo(seed, detail) {
    const g = new THREE.IcosahedronGeometry(1, detail == null ? 1 : detail);
    const p = g.attributes.position;
    const s = seed || 1;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 0.66 + 0.52 * U.noise2(x * 1.9 + s * 0.37, z * 1.7 + y * 1.3, s);
      p.setXYZ(i, x * n, y * n * 0.84, z * n);
    }
    g.computeVertexNormals();
    return g;
  }

  function heroRock(seed, sx, sy, sz, mat, detail) {
    const m = new THREE.Mesh(rockGeo(seed, detail == null ? 1 : detail), mat || MATS.rock);
    m.scale.set(sx, sy, sz);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /* ------------------------------------------------------------------ */
  /* Static geometry merge: same-material meshes become one draw call.   */
  /* Animated subtrees are tagged with userData.noMerge and skipped.      */
  /* ------------------------------------------------------------------ */
  function noMerge(obj) {
    obj.userData.noMerge = true;
    return obj;
  }

  function mergeStatic(root) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const buckets = new Map();
    const remove = [];
    const m4 = new THREE.Matrix4();
    const skip = (o) => {
      let p = o;
      while (p && p !== root) {
        if (p.userData && p.userData.noMerge) return true;
        p = p.parent;
      }
      return false;
    };
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
      if (Array.isArray(o.material)) return;
      const mat = o.material;
      if (!mat) return;
      // additive glows and alpha decals stay separate (they need sorting), but
      // ordinary transparent ground decals can merge since they share depth settings.
      if (mat.blending === THREE.AdditiveBlending) return;
      if (mat.transparent && mat.depthWrite !== false && o.renderOrder > 0) return;
      if (o.userData.noMerge) return;
      if (skip(o)) return;
      const key = mat.uuid + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + '|' + o.renderOrder;
      let b = buckets.get(key);
      if (!b) {
        b = { mat: mat, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, geos: [] };
        buckets.set(key, b);
      }
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      m4.multiplyMatrices(inv, o.matrixWorld);
      g.applyMatrix4(m4);
      const pos = g.attributes.position;
      if (!pos) { g.dispose(); return; }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
      }
      for (const a of Object.keys(g.attributes)) {
        if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
      }
      b.geos.push(g);
      remove.push(o);
    });
    remove.forEach((o) => { if (o.parent) o.parent.remove(o); });

    buckets.forEach((b) => {
      let total = 0;
      b.geos.forEach((g) => { total += g.attributes.position.count; });
      if (!total) return;
      const pos = new Float32Array(total * 3);
      const nor = new Float32Array(total * 3);
      const uv = new Float32Array(total * 2);
      let off = 0;
      b.geos.forEach((g) => {
        const c = g.attributes.position.count;
        pos.set(g.attributes.position.array, off * 3);
        nor.set(g.attributes.normal.array, off * 3);
        uv.set(g.attributes.uv.array, off * 2);
        off += c;
        g.dispose();
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, b.mat);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      mesh.renderOrder = b.order;
      mesh.userData.merged = true;
      root.add(mesh);
    });
    return root;
  }

  /* ================================================================== */
  /*  Textures                                                          */
  /* ================================================================== */
  function buildTextures() {
    if (TX.ready) return;
    TX.ready = true;

    // Fade falloff: alpha mask for contact shadows / scorch decals.
    TX.fade = U.radialTexture(256, [
      [0, '#ffffff'], [0.42, '#efefef'], [0.72, '#707070'], [0.92, '#131313'], [1, '#000000']
    ], { srgb: false, name: 'lm-fade' });

    // Soft particle dot.
    TX.dotSoft = U.radialTexture(64, [
      [0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.55)'],
      [0.7, 'rgba(255,255,255,0.1)'], [1, 'rgba(255,255,255,0)']
    ], { srgb: true });

    // Scorched / grimy hull panel for the dead rover.
    TX.scorch = U.drawCanvas(512, 512, (g, w, h) => {
      g.fillStyle = '#8d867b'; g.fillRect(0, 0, w, h);
      const rnd = U.rng(441);
      // dirt gradient
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(40,38,34,0.35)');
      grd.addColorStop(0.45, 'rgba(60,55,48,0.1)');
      grd.addColorStop(1, 'rgba(26,24,22,0.55)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      // panel seams
      g.strokeStyle = 'rgba(30,28,26,0.55)'; g.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const x = (i / 6) * w + 8;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const y = (i / 4) * h + 10;
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      }
      // blotchy burn / stains
      for (let i = 0; i < 90; i++) {
        const x = rnd() * w, y = rnd() * h, r = 6 + rnd() * 60;
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        const dark = rnd() > 0.55;
        rg.addColorStop(0, dark ? 'rgba(20,16,13,0.34)' : 'rgba(160,140,112,0.16)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
      // impact pits
      for (let i = 0; i < 40; i++) {
        const x = rnd() * w, y = rnd() * h, r = 1 + rnd() * 4;
        g.fillStyle = 'rgba(12,10,9,0.7)';
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.fillStyle = 'rgba(200,190,170,0.35)';
        g.beginPath(); g.arc(x - r * 0.35, y - r * 0.35, r * 0.55, 0, TAU); g.fill();
      }
      // stencil text, faint
      g.save();
      g.globalAlpha = 0.42;
      g.fillStyle = '#24221f';
      g.font = '700 40px "Chakra Petch", sans-serif';
      g.fillText('LUNAR SURVEY', 42, 132);
      g.font = '700 64px "Chakra Petch", sans-serif';
      g.fillText('04', 42, 210);
      g.globalAlpha = 0.28;
      g.fillStyle = '#c9c3b4';
      g.font = '600 28px "Chakra Petch", sans-serif';
      g.fillText('UNIT 04 · DO NOT RECOVER', 42, 402);
      g.restore();
      // rust streaks
      for (let i = 0; i < 28; i++) {
        const x = rnd() * w, y = rnd() * h * 0.7;
        const len = 30 + rnd() * 150;
        const rg = g.createLinearGradient(x, y, x, y + len);
        rg.addColorStop(0, 'rgba(120,54,24,0.28)');
        rg.addColorStop(1, 'rgba(120,54,24,0)');
        g.fillStyle = rg; g.fillRect(x, y, 2 + rnd() * 4, len);
      }
    }, { srgb: true, repeat: [0.28, 0.28] });

    // Faded orange paint (lookout) — worn, chipped.
    TX.chippedOrange = U.drawCanvas(512, 512, (g, w, h) => {
      g.fillStyle = '#c24d1f'; g.fillRect(0, 0, w, h);
      const rnd = U.rng(902);
      for (let i = 0; i < 260; i++) {
        const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 26;
        g.fillStyle = `rgba(150,140,124,${0.1 + rnd() * 0.55})`;
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
      // sun-bleached top band
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(230,190,160,0.32)');
      grd.addColorStop(0.6, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(70,40,25,0.5)'; g.lineWidth = 2;
      for (let i = 0; i < 7; i++) {
        let x = rnd() * w, y = rnd() * h;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += rnd() * 22 - 11; y += rnd() * 18 - 4; g.lineTo(x, y); }
        g.stroke();
      }
    }, { srgb: true, repeat: [1, 1] });

    // Pitted foil for the observatory (scratched insulation, micro-meteor pocks).
    TX.foil = U.drawCanvas(512, 512, (g, w, h) => {
      g.fillStyle = '#b9b3a4'; g.fillRect(0, 0, w, h);
      const rnd = U.rng(303);
      for (let i = 0; i < 300; i++) {
        const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 36;
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        const v = rnd();
        rg.addColorStop(0, v > 0.5 ? 'rgba(240,238,230,0.3)' : 'rgba(84,80,72,0.28)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
      // crumple creases
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.2;
      for (let i = 0; i < 90; i++) {
        let x = rnd() * w, y = rnd() * h;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += rnd() * 30 - 15; y += rnd() * 30 - 15; g.lineTo(x, y); }
        g.stroke();
      }
      // pits: dark core + bright rim
      for (let i = 0; i < 70; i++) {
        const x = rnd() * w, y = rnd() * h, r = 1.2 + rnd() * 3.6;
        g.fillStyle = 'rgba(20,18,16,0.85)';
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(240,238,228,0.5)'; g.lineWidth = 1;
        g.beginPath(); g.arc(x - 0.6, y - 0.6, r + 0.8, 0, TAU); g.stroke();
      }
    }, { srgb: true, repeat: [1, 1] });

    // Frost / ice sheet: pale cyan-white with crystalline grain (used on canisters + ground).
    TX.frost = U.drawCanvas(256, 256, (g, w, h) => {
      g.fillStyle = '#dff4ff'; g.fillRect(0, 0, w, h);
      const rnd = U.rng(515);
      for (let i = 0; i < 240; i++) {
        const x = rnd() * w, y = rnd() * h;
        g.strokeStyle = `rgba(${180 + rnd() * 60 | 0},${220 + rnd() * 35 | 0},255,${0.25 + rnd() * 0.5})`;
        g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 3; k++) {
          const a = rnd() * TAU, l = 3 + rnd() * 12;
          g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        }
        g.stroke();
      }
      const grd = g.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.72);
      grd.addColorStop(0, 'rgba(255,255,255,0.4)');
      grd.addColorStop(1, 'rgba(140,190,220,0.16)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }, { srgb: true, repeat: [2, 2] });

    // Regolith scorch patch (annular, darker than ground).
    TX.scorchGround = U.drawCanvas(256, 256, (g, w, h) => {
      const rnd = U.rng(731);
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x / w - 0.5) * 2, dy = (y / h - 0.5) * 2;
        const r = Math.min(1, Math.hypot(dx, dy));
        const n = U.fbm(x * 0.028, y * 0.028, 4, 2.1, 0.55, 23);
        let a = U.saturate(1 - r);
        a = Math.pow(a, 1.3) * (0.55 + n * 0.5);
        a = U.smoothstep(0.0, 0.35, a);
        const i = (y * w + x) * 4;
        // disturbed regolith reads as slightly darker warm grey, never black
        const c = 150 + n * 46;
        img.data[i] = c; img.data[i + 1] = c * 0.96; img.data[i + 2] = c * 0.88;
        img.data[i + 3] = a * 150;
      }
      g.putImageData(img, 0, 0);
      // scattered glassy beads
      for (let i = 0; i < 34; i++) {
        const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.44 * w;
        g.fillStyle = 'rgba(54,50,44,0.35)';
        g.beginPath(); g.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 1 + rnd() * 2.0, 0, TAU); g.fill();
      }
    }, { srgb: true });

    // Solar-wind sensor grid screen: cold cyan bars.
    TX.sensorScreen = U.drawCanvas(256, 128, (g, w, h) => {
      g.fillStyle = '#02100f'; g.fillRect(0, 0, w, h);
      const rnd = U.rng(615);
      g.strokeStyle = 'rgba(124,247,230,0.7)'; g.lineWidth = 2;
      g.beginPath();
      for (let x = 0; x < w; x += 4) {
        const v = 40 + Math.sin(x * 0.07) * 18 + rnd() * 20;
        (x === 0) ? g.moveTo(x, h - v) : g.lineTo(x, h - v);
      }
      g.stroke();
      g.fillStyle = 'rgba(124,247,230,0.9)'; g.font = '600 15px monospace';
      g.fillText('SOLAR WIND 1.4e8', 12, 24);
      g.fillStyle = 'rgba(255,178,107,0.85)';
      g.fillText('FLUX Δ +0.07', 12, 46);
      g.strokeStyle = 'rgba(124,247,230,0.35)'; g.lineWidth = 1;
      for (let y = 0; y < h; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    }, { srgb: true });

    // Painted horizontal line texture for the lookout slab (paper tape, worn).
    TX.tick = U.drawCanvas(128, 64, (g, w, h) => {
      g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff6a2b'; g.fillRect(0, 26, w, 12);
      g.fillStyle = 'rgba(255,210,180,0.4)'; g.fillRect(0, 26, w, 3);
    }, { srgb: true });

    // Stencil plate for the site name.
    TX.stencil = U.drawCanvas(512, 160, (g, w, h) => {
      g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d9d4c4';
      g.font = '700 56px "Chakra Petch", monospace';
      g.fillText('LM-04', 16, 70);
      g.font = '600 24px "Chakra Petch", monospace';
      g.fillStyle = '#ffb26b';
      g.fillText('UNREGISTERED HULL', 16, 112);
    }, { srgb: true });
  }

  /* ================================================================== */
  /*  Materials                                                         */
  /* ================================================================== */
  function buildMaterials() {
    if (M.ready) return;
    M.ready = true;

    // Dead-hull ceramic, scorched, grainy. Belongs to someone else.
    M.hullDead = std({
      color: 0xe2d8c4, map: TX.scorch, roughness: 0.76, metalness: 0.06, envMapIntensity: 0.45
    });
    M.hullDeadDark = std({
      color: 0xb9ad98, map: TX.scorch, roughness: 0.84, metalness: 0.04, envMapIntensity: 0.35
    });
    M.hullMetal = std({ color: 0x8c8578, roughness: 0.74, metalness: 0.42, map: TX.scorch, envMapIntensity: 0.38 });
    M.hullRust = std({ color: 0x8d4526, roughness: 0.92, metalness: 0.18, envMapIntensity: 0.2 });
    M.hollow = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, metalness: 0, envMapIntensity: 0.0 });
    M.voidBlack = new THREE.MeshBasicMaterial({ color: 0x010203 });
    M.voidBlack.toneMapped = false;

    // Frost & ice
    M.frost = std({ color: 0xd7efff, map: TX.frost, roughness: 0.34, metalness: 0.05, envMapIntensity: 0.9 });
    M.ice = new THREE.MeshPhysicalMaterial({
      color: 0xc4e6f2, roughness: 0.14, metalness: 0.0, transparent: true, opacity: 0.6,
      envMap: K.envMap || null, envMapIntensity: 1.0, clearcoat: 1, clearcoatRoughness: 0.06,
      emissive: 0x3a8fa8, emissiveIntensity: 0.14, side: THREE.DoubleSide, depthWrite: true
    });
    M.iceShard = new THREE.MeshPhysicalMaterial({
      color: 0xcfeaf5, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.34,
      envMap: K.envMap || null, envMapIntensity: 1.1, clearcoat: 1, clearcoatRoughness: 0.05,
      emissive: 0x3f9fbf, emissiveIntensity: 0.12, depthWrite: false
    });
    anim.iceMats.push(M.ice, M.iceShard);

    // Observatory foil
    M.foil = std({ color: 0xdcd6c8, map: TX.foil, roughness: 0.4, metalness: 0.72, envMapIntensity: 1.0 });
    M.foilDark = std({ color: 0x9b937f, map: TX.foil, roughness: 0.52, metalness: 0.62, envMapIntensity: 0.7 });
    M.foilWarm = std({ color: 0xe0cdb2, map: TX.foil, roughness: 0.34, metalness: 0.9, envMapIntensity: 1.3, emissive: 0x2a1404, emissiveIntensity: 0.25 });

    // Lookout
    M.painted = std({ color: 0xffb090, map: TX.chippedOrange, roughness: 0.78, metalness: 0.08, envMapIntensity: 0.35 });
    M.rockWarm = std({
      color: 0xa49a8a, map: K.tex.rock, roughness: 0.97, metalness: 0.02, envMapIntensity: 0.22
    });
    M.rock = K.mats.rockDark;

    // Ledger boards / data boxes
    M.cream = std({ color: 0xc4bfb2, map: TX.foil, roughness: 0.66, metalness: 0.12, envMapIntensity: 0.4 });
    M.screenCold = std({ color: 0x000000, emissive: 0xffffff, emissiveMap: TX.sensorScreen, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.1 });
    M.screenDim = std({ color: 0x000000, emissive: 0x0d3b32, emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.1 });

    M.orangePaint = std({ color: 0xff6a2b, roughness: 0.6, metalness: 0.15, emissive: 0x1a0500, emissiveIntensity: 0.4 });
    M.darkMetal = std({ color: 0x33363c, roughness: 0.68, metalness: 0.5, envMapIntensity: 0.45 });
    M.coldMetal = std({ color: 0x8fa6b3, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.1 });
    M.cableCold = std({ color: 0x1b2a33, roughness: 0.8, metalness: 0.2 });
    M.cable = std({ color: 0x24211e, roughness: 0.92, metalness: 0.05 });
    M.strap = std({ color: 0x3a3229, roughness: 0.95, metalness: 0.02 });

    // Emissive accents
    M.glowCyan = basic(0xbff8ff);
    M.glowCold = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0x7fe4ff, emissiveIntensity: 2.2, roughness: 0.4, metalness: 0.1
    });
    M.glowColdSoft = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0x3fbfe6, emissiveIntensity: 0.9, roughness: 0.5, metalness: 0.1
    });
    M.glowWarm = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xffb066, emissiveIntensity: 1.7, roughness: 0.4, metalness: 0.1
    });
    M.glowAmber = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xff8c3a, emissiveIntensity: 2.0, roughness: 0.4, metalness: 0.1
    });
    M.glowRed = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xff4a3d, emissiveIntensity: 2.2, roughness: 0.4, metalness: 0.1
    });
  }

  /* ================================================================== */
  /*  Extra textures (site-specific)                                    */
  /* ================================================================== */
  function buildSiteTextures() {
    if (TX.siteReady) return;
    TX.siteReady = true;

    // Boot print — clear, wide, a little alien in size.
    TX.boot = U.drawCanvas(128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const sole = (x, y, ww, hh, r) => {
        g.beginPath();
        g.moveTo(x + r, y);
        g.lineTo(x + ww - r, y); g.quadraticCurveTo(x + ww, y, x + ww, y + r);
        g.lineTo(x + ww, y + hh - r); g.quadraticCurveTo(x + ww, y + hh, x + ww - r, y + hh);
        g.lineTo(x + r, y + hh); g.quadraticCurveTo(x, y + hh, x, y + hh - r);
        g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
        g.fill();
      };
      g.fillStyle = 'rgba(0,0,0,0.82)';
      sole(18, 10, 92, 140, 26);       // forefoot
      sole(30, 160, 68, 80, 24);       // heel
      // tread bars
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
      for (let i = 0; i < 6; i++) g.fillRect(22, 30 + i * 20, 84, 6);
      for (let i = 0; i < 3; i++) g.fillRect(36, 174 + i * 20, 56, 6);
      g.globalCompositeOperation = 'source-over';
      // outer dust rim
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3;
      g.beginPath(); g.ellipse(64, 90, 52, 86, 0, 0, TAU); g.stroke();
    }, { srgb: true });

    // Rubble / gravel albedo variation strip
    TX.cairn = U.drawCanvas(256, 256, (g, w, h) => {
      g.fillStyle = '#9c9588'; g.fillRect(0, 0, w, h);
      const rnd = U.rng(881);
      for (let i = 0; i < 160; i++) {
        const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 12;
        const v = 90 + rnd() * 80 | 0;
        g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.5)`;
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
    }, { srgb: true, repeat: [2, 2] });

    // perforated dish mesh alpha
    TX.mesh = U.drawCanvas(128, 128, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
        g.beginPath(); g.arc(x + ((y / 8) % 2) * 4, y, 2.4, 0, TAU); g.fill();
      }
    }, { srgb: false, repeat: [4, 4] });

    // Pennant cloth stripes (lookout).
    TX.pennant = U.drawCanvas(256, 128, (g, w, h) => {
      g.fillStyle = '#b65227'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(235,222,196,0.72)';
      g.fillRect(0, h * 0.42, w, h * 0.16);
      g.fillStyle = 'rgba(20,18,16,0.5)';
      g.font = '700 34px "Chakra Petch", monospace';
      g.fillText('LM-07', 16, 42);
      const rnd = U.rng(93);
      for (let i = 0; i < 60; i++) {
        g.fillStyle = `rgba(200,190,170,${0.06 + rnd() * 0.2})`;
        g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 10, 1 + rnd() * 3);
      }
    }, { srgb: true });

    // Survey stencil plate for observatory.
    TX.obsPlate = U.drawCanvas(512, 200, (g, w, h) => {
      g.fillStyle = '#cfc8b6'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#23251f';
      g.font = '700 54px "Chakra Petch", monospace';
      g.fillText('SOLAR WIND', 24, 70);
      g.fillText('OBSERVATORY', 24, 130);
      g.fillStyle = '#ff6a2b';
      g.font = '600 26px "Chakra Petch", monospace';
      g.fillText('SW-03 · 2080 — 2087', 24, 172);
      const rnd = U.rng(444);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(120,112,96,${0.08 + rnd() * 0.22})`;
        g.beginPath(); g.arc(rnd() * w, rnd() * h, 2 + rnd() * 10, 0, TAU); g.fill();
      }
    }, { srgb: true });
  }

  /* ================================================================== */
  /*  Shared site helpers                                               */
  /* ================================================================== */
  function soilMound(cx, cz, r0, r1, height, seed, mat) {
    const wx = SITE.x + cx, wz = SITE.z + cz;
    const N = 56;
    const pos = [];
    const idx = [];
    const rnd = U.rng(seed);
    const rings = 5;
    for (let k = 0; k <= rings; k++) {
      const t = k / rings;
      const r = r0 + (r1 - r0) * t;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        const n = U.noise2(Math.cos(a) * 2.2 + seed, Math.sin(a) * 2.2, seed);
        const rr = r + (n - 0.5) * (r1 - r0) * 0.22;
        const x = wx + Math.cos(a) * rr;
        const z = wz + Math.sin(a) * rr;
        const mound = Math.sin(t * PI) * height * (0.75 + n * 0.5);
        pos.push(x - SITE.x, MG.world.heightAt(x, z) - SITE.y + mound + 0.02, z - SITE.z);
      }
    }
    for (let k = 0; k < rings; k++) {
      for (let i = 0; i < N; i++) {
        const a0 = k * N + i, a1 = k * N + (i + 1) % N;
        const b0 = (k + 1) * N + i, b1 = (k + 1) * N + (i + 1) % N;
        idx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat || std({
      color: 0xa9a297, map: K.tex.rock, roughness: 1, metalness: 0,
      envMapIntensity: 0.2, side: THREE.DoubleSide
    }));
    m.receiveShadow = true;
    m.castShadow = false;
    return m;
  }

  function bootTrail(parent, pts, size, fade) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const d = groundDecal(TX.boot, size * 0.46, size, p.x, p.z, p.a || 0, {
        opacity: fade * (0.55 + 0.45 * (i / pts.length)), color: 0x5c564c, lift: 0.035
      });
      d.receiveShadow = false;
      d.renderOrder = 2;
      parent.add(d);
    }
  }

  /* ================================================================== */
  /*  SITE 1 — 废弃探测车 · 未归队                                      */
  /* ================================================================== */
  function deadWheel(r, w, matRim, matHub) {
    const g = new THREE.Group();
    // narrow mesh wheel, nothing like the player's fat rubber treads
    const rim = K.torus(r, r * 0.055, matRim, null, 6, 28);
    g.add(rim);
    const inner = K.torus(r * 0.79, r * 0.032, matRim, null, 5, 24);
    inner.position.x = 0;
    g.add(inner);
    // lattice spokes: 8 angled rods between hub and rim
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const b = a + 0.55;
      rod(g,
        0, Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24,
        0, Math.cos(b) * r * 0.94, Math.sin(b) * r * 0.94,
        r * 0.022, matRim, 4);
      rod(g,
        0, Math.cos(b) * r * 0.24, Math.sin(b) * r * 0.24,
        0, Math.cos(a + 1.1) * r * 0.94, Math.sin(a + 1.1) * r * 0.94,
        r * 0.018, matRim, 4);
    }
    // hub
    const hub = cyl(r * 0.26, r * 0.3, w * 0.8, matHub, 14, 'x');
    g.add(hub);
    const cap = K.sphere(r * 0.2, matHub, 10, 8);
    cap.position.x = w * 0.45;
    g.add(cap);
    // orange index stripe on hub
    const stripe = K.torus(r * 0.16, r * 0.02, M.orangePaint, null, 5, 14);
    stripe.rotation.y = PI / 2;
    stripe.position.x = w * 0.46;
    g.add(stripe);
    // sparse cleats on the outer rim
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const c = box(r * 0.13, r * 0.07, r * 0.2, matRim);
      c.position.set(0, Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02);
      c.rotation.x = -a;
      g.add(c);
    }
    return g;
  }

  function buildWreck(wx, wz) {
    SITE.x = wx; SITE.z = wz; SITE.y = MG.world.heightAt(wx, wz);
    const root = new THREE.Group();
    root.name = 'lm-wreck';
    root.position.set(wx, MG.world.heightAt(wx, wz), wz);
    // long axis quartering toward the approach camera; nose-left reads best.
    root.rotation.y = 1.0;
    root.scale.setScalar(1.32);

    const mats = K.mats;
    const hull = M.hullDead;
    const hullDark = M.hullDeadDark;
    const metal = M.hullMetal;
    const rust = M.hullRust;

    // shallow bed the wreck settled into
    root.add(soilMound(0, 0, 2.6, 5.6, 0.3, 71));
    // scorched stain on the ground around the rear
    const scorch = groundDecal(TX.scorchGround, 7.0, 6.0, -0.4, -3.6, 0.3, { opacity: 0.24, lift: 0.03 });
    root.add(scorch);

    /* ---- main hull, half buried, nose down ---- */
    const body = new THREE.Group();
    body.position.set(0, -0.7, 0);
    body.rotation.x = 0.11;       // nose dipped
    body.rotation.z = 0.06;       // listing
    body.scale.setScalar(1.22);
    root.add(body);

    const spine = bbox(2.05, 0.62, 4.6, 0.22, hullDark);
    spine.position.set(0, 0.92, 0);
    body.add(spine);
    // side bulge panels give the hull a rounded, not-boxy profile
    for (const sgn of [-1, 1]) {
      const bulge = bbox(0.42, 0.5, 3.6, 0.18, hull);
      bulge.position.set(sgn * 0.94, 0.92, -0.1);
      bulge.rotation.z = sgn * 0.06;
      body.add(bulge);
      // rub rail
      const rail = box(0.06, 0.09, 3.4, rust);
      rail.position.set(sgn * 1.16, 0.78, -0.1);
      body.add(rail);
    }
    // rounded roof plate
    const roof = bbox(1.72, 0.26, 3.9, 0.18, hull);
    roof.position.set(0, 1.28, -0.55);
    body.add(roof);
    // lower belly plate
    const belly = bbox(1.9, 0.34, 4.2, 0.1, metal);
    belly.position.set(0, 0.62, 0.1);
    body.add(belly);
    // upper equipment deck, broken in two
    const deckA = bbox(1.85, 0.32, 2.2, 0.1, hull);
    deckA.position.set(0, 1.3, -1.1);
    deckA.rotation.z = 0.03;
    body.add(deckA);
    const deckB = bbox(1.7, 0.26, 1.2, 0.08, hullDark);
    deckB.position.set(0.08, 1.22, 0.72);
    deckB.rotation.set(0.22, 0.12, -0.12);
    body.add(deckB);

    // forward cab: an empty, burnt-out hollow facing camera-left
    const cab = new THREE.Group();
    cab.position.set(0, 1.06, 1.62);
    cab.rotation.x = -0.06;
    body.add(cab);
    const cabShell = bbox(1.9, 1.15, 1.5, 0.2, hull);
    cabShell.position.set(0, 0.55, 0);
    cab.add(cabShell);
    // hollow: a recessed black box + dark opening rim, plus torn lip
    const hollow = box(1.5, 0.92, 0.55, M.hollow);
    hollow.position.set(0, 0.52, 0.5);
    // carve visual depth by making his a hole in the front: put black plate flush and rim shards
    // recessed cavity: a torn rectangular rim, then black void set behind it
    const cavity = new THREE.Group();
    cab.add(cavity);
    const voidPlate = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.72), M.voidBlack);
    voidPlate.position.set(0, 0.5, 0.768);
    voidPlate.renderOrder = 1;
    cavity.add(voidPlate);
    // four bent rims around the opening
    const rimDefs = [[0, 0.5 + 0.4, 1.5, 0.1], [0, 0.5 - 0.4, 1.5, 0.1], [0.72, 0.5, 0.1, 0.9], [-0.72, 0.5, 0.1, 0.9]];
    rimDefs.forEach((r, i) => {
      const lip = bbox(r[2], r[3], 0.1, 0.02, hullDark);
      lip.position.set(r[0], r[1], 0.77);
      lip.rotation.x = (i < 2 ? -1 : 0) * 0.18 * (i === 0 ? 1 : 1) + 0;
      cavity.add(lip);
    });
    // interior ribs + a slumped seat silhouette
    for (let i = 0; i < 3; i++) {
      const rib = box(0.05, 0.56, 0.16, M.hollow);
      rib.position.set(-0.42 + i * 0.42, 0.5, 0.68);
      cavity.add(rib);
    }
    const seat = bbox(0.5, 0.46, 0.26, 0.06, M.hollow);
    seat.position.set(-0.18, 0.2, 0.64);
    seat.rotation.z = -0.08;
    cavity.add(seat);
    // torn rim lip: bent metal tongues around the opening
    for (let i = 0; i < 4; i++) {
      const lip = box(0.34, 0.03, 0.28, hullDark);
      const a = i * (Math.PI / 2);
      lip.position.set(Math.cos(a) * 0.62, 0.5 + Math.sin(a) * 0.34, 0.86);
      lip.rotation.set(0.6 * Math.sin(a), 0, 0.6 * Math.cos(a));
      cavity.add(lip);
    }
    // a few bent teeth on the torn rim
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + 0.3;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16 + U.hash2(i, 9, 3) * 0.1, 4), hullDark);
      shard.rotation.set(U.hash2(i, 1, 4) * 0.5, 0, Math.cos(a) * 1.1);
      shard.position.set(Math.cos(a) * 0.62, 0.5 + Math.sin(a) * 0.52, 0.8);
      shard.castShadow = true;
      cab.add(shard);
    }
    // door hanging open, hinged on left
    const door = bbox(1.15, 1.05, 0.08, 0.04, hullDark);
    door.geometry.translate(0.575, 0, 0);
    door.position.set(-0.95, 0.48, 0.72);
    door.rotation.set(0.15, 0.55, 0.1);
    cab.add(door);
    // a faint emergency glow dying inside
    const em = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), basic(0x7fe0ff));
    em.position.set(0.35, 0.24, 0.66);
    cab.add(em);
    const emGlow = U.glowSprite(0x7fe0ff, 0.75, 0.7, { fog: true });
    emGlow.position.copy(em.position);
    cab.add(emGlow);
    // the site's one real light: a cold emergency lamp bleeding out of the breached cab
    const emLight = new THREE.PointLight(0x7fcae8, 5, 7, 2);
    emLight.position.set(0.2, 0.7, 2.6);
    cab.add(emLight);
    // small blinking emergency strobe outside the cab (emissive only)
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), basic(0xff6b4a));
    strobe.position.set(-0.55, 1.06, 0.9);
    cab.add(strobe);
    const strobeGlow = U.glowSprite(0xff6b4a, 0.8, 0.9, { fog: true });
    strobeGlow.position.copy(strobe.position);
    cab.add(strobeGlow);
    // cab roof torn off — a frame of ribs remains
    for (let i = 0; i < 5; i++) {
      const rib = box(0.05, 0.06, 1.4, metal);
      rib.position.set(-0.8 + i * 0.4, 1.16, 0.02);
      rib.rotation.x = 0.05 * (i - 2);
      cab.add(rib);
    }

    // stenciled unit number on the spine, half worn
    const num = label('04', { height: 0.55, color: '#b8462a', letterSpacing: 0.02 });
    num.position.set(0, 1.06, -0.06);
    num.rotation.set(0, PI / 2, 0);
    num.position.x = 1.035;
    body.add(num);
    const num2 = label('LUNAR SURVEY', { height: 0.19, color: '#3a352d', letterSpacing: 0.18 });
    num2.position.set(0, 0.06, 1.08);
    num2.rotation.set(0, 0, 0); // decal under the wing, horizontalish
    deckB.add(num2);
    num2.position.set(0, 0.15, 0);
    num2.rotation.x = -PI / 2;

    /* ---- broken suspension + wheels ---- */
    const WR = 0.78, WW = 0.3;
    const wheelStations = [
      { x: -1.22, z: 1.48, dx: -1, dz: 1, state: 'bent' },
      { x: 1.22, z: 1.35, dx: 1, dz: 1, state: 'missing' },
      { x: -1.22, z: -1.45, dx: -1, dz: -1, state: 'collapsed' },
      { x: 1.22, z: -1.5, dx: 1, dz: -1, state: 'ok' }
    ];
    wheelStations.forEach((s, i) => {
      const armPivot = groupAt(body, s.x, 0.95, s.z);
      armPivot.rotation.z = s.dx * 0.24;
      // rocker arm
      const arm = box(0.12, 0.12, 0.9, metal);
      arm.position.set(s.dx * 0.28, -0.32, s.dz * 0.26);
      arm.rotation.set(-s.dz * 0.35, 0, s.dx * 0.18);
      armPivot.add(arm);
      // shock strut
      rod(armPivot, -s.dx * 0.12, 0.1, 0, s.dx * 0.5, -0.55, s.dz * 0.5, 0.045, rust, 6);
      if (s.state === 'missing') {
        // snapped axle stub
        const stub = cyl(0.09, 0.11, 0.46, metal, 10, 'x');
        stub.rotation.z = s.dx * 0.5;
        stub.position.set(s.dx * 0.86, -0.62, s.dz * 0.4);
        armPivot.add(stub);
        const torn = K.torus(0.11, 0.03, rust, null, 5, 10);
        torn.rotation.y = PI / 2;
        torn.position.set(s.dx * 1.06, -0.62, s.dz * 0.4);
        armPivot.add(torn);
        // dangling torn seal strips
        for (let k = 0; k < 3; k++) {
          const strip = box(0.03, 0.22 + k * 0.05, 0.06, M.strap);
          strip.position.set(s.dx * 1.03, -0.78 - k * 0.09, s.dz * 0.42 + (k - 1) * 0.1);
          strip.rotation.z = s.dx * (0.15 + k * 0.1);
          armPivot.add(strip);
        }
      } else {
        const wg = deadWheel(WR, WW, metal, M.darkMetal);
        wg.position.set(s.dx * 1.02, -0.64, s.dz * 0.42);
        wg.rotation.y = 0; // wheels roll around local X already
        if (s.state === 'bent') {
          wg.rotation.z = s.dx * 0.34;
          wg.rotation.x = 0.18;
          wg.position.y -= 0.12;
        } else if (s.state === 'collapsed') {
          wg.position.y -= 0.46;
          wg.rotation.z = s.dx * 0.62;
          armPivot.rotation.z = s.dx * 0.5;
          // half sink
          wg.position.x += s.dx * 0.14;
        }
        armPivot.add(wg);
      }
    });
    // front-left suspension has a sheared link resting in the dirt
    const link = box(0.1, 0.1, 1.1, rust);
    link.position.set(-2.35, MG.world.heightAt(wx - 2.35, wz - 0.9) - root.position.y + 0.12, -0.9);
    link.rotation.set(0.15, 0.9, 0.9);
    root.add(link);

    /* ---- detached wheel, lying half-buried ---- */
    const lostWheel = deadWheel(WR, WW, metal, M.darkMetal);
    lostWheel.position.set(-3.6, MG.world.heightAt(wx - 3.6, wz + 3.1) - root.position.y + 0.34, 3.1);
    lostWheel.rotation.set(-PI / 2 + 0.16, 0.35, 0.02);
    lostWheel.scale.setScalar(0.98);
    root.add(lostWheel);
    // its axle boss & a bent rim fragment next to it
    const boss = cyl(0.2, 0.2, 0.35, rust, 12, 'y');
    boss.position.set(-2.9, MG.world.heightAt(wx - 2.9, wz - 2.5) - root.position.y + 0.1, -2.5);
    boss.rotation.z = 1.2;
    root.add(boss);
    const rimFrag = K.torus(0.55, 0.05, metal, 2.1, 5, 18);
    rimFrag.position.set(-4.2, MG.world.heightAt(wx - 4.2, wz - 0.2) - root.position.y + 0.06, -0.2);
    rimFrag.rotation.set(PI / 2 - 0.2, 0.3, 0.4);
    root.add(rimFrag);

    /* ---- snapped mast ---- */
    const mastBase = groupAt(body, 0.6, 1.35, -0.55);
    cylAt(mastBase, 0.07, 0.1, 0.65, metal, 0, 0.32, 0, 10);
    const collar = cylAt(mastBase, 0.12, 0.12, 0.08, rust, 0, 0.66, 0, 10);
    // sheared top: jagged stub
    for (let i = 0; i < 4; i++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18 + i * 0.03, 4), metal);
      tooth.position.set(Math.cos(i * 1.3) * 0.05, 0.76, Math.sin(i * 1.3) * 0.05);
      tooth.rotation.z = 0.2 * Math.cos(i);
      mastBase.add(tooth);
    }
    // fallen mast section on the ground behind, with sensor head still attached
    const fallen = new THREE.Group();
    fallen.position.set(1.9, MG.world.heightAt(wx + 1.9, wz - 3.4) - root.position.y + 0.16, -3.4);
    fallen.rotation.set(0, 0.8, 0);
    const mastLen = 2.6;
    const mseg = cyl(0.055, 0.075, mastLen, metal, 8, 'z');
    fallen.add(mseg);
    const head = bbox(0.42, 0.34, 0.5, 0.06, hullDark);
    head.position.set(0, 0.02, mastLen * 0.5 + 0.2);
    fallen.add(head);
    const lense = cyl(0.11, 0.11, 0.08, M.glassDark, 12, 'z');
    lense.position.set(0, 0.02, mastLen * 0.5 + 0.47);
    fallen.add(lense);
    for (let i = 0; i < 3; i++) {
      const ant = cyl(0.012, 0.012, 0.6 + i * 0.2, metal, 4, 'y');
      ant.position.set((i - 1) * 0.14, 0.3 + i * 0.05, mastLen * 0.2 + i * 0.2);
      ant.rotation.z = (i - 1) * 0.25;
      fallen.add(ant);
    }
    root.add(fallen);

    /* ---- scattered panels, blanket, debris ---- */
    const debris = [
      { w: 1.5, h: 0.06, d: 0.9, x: 2.7, z: 1.4, ry: 0.4, rx: -0.12, rz: 0.18, mat: hull },
      { w: 1.1, h: 0.05, d: 0.7, x: -2.2, z: 2.6, ry: -0.8, rx: 0.06, rz: -0.1, mat: hullDark },
      { w: 0.8, h: 0.05, d: 0.6, x: 3.1, z: -2.8, ry: 1.2, rx: 0.1, rz: 0.06, mat: hull },
      { w: 0.55, h: 0.04, d: 0.9, x: -1.4, z: 3.6, ry: 0.2, rx: -0.18, rz: 0.3, mat: metal }
    ];
    debris.forEach((d) => {
      const p = bbox(d.w, d.h, d.d, 0.02, d.mat);
      p.position.set(d.x, MG.world.heightAt(wx + d.x, wz + d.z) - root.position.y + 0.02, d.z);
      p.rotation.set(d.rx, d.ry, d.rz);
      root.add(p);
      // little torn edge plates
      const t = bbox(d.w * 0.4, 0.03, d.d * 0.5, 0.01, M.darkMetal);
      t.position.set(d.x + 0.55, MG.world.heightAt(wx + d.x + 0.55, wz + d.z - 0.5) - root.position.y + 0.03, d.z - 0.5);
      t.rotation.set(0.06, d.ry + 0.7, 0.08);
      root.add(t);
    });
    // torn thermal blanket
    const blanket = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2, 6, 5), M.foilDark);
    {
      const p = blanket.geometry.attributes.position;
      const rr = U.rng(88);
      for (let i = 0; i < p.count; i++) {
        p.setZ(i, (rr() - 0.5) * 0.16);
      }
      blanket.geometry.computeVertexNormals();
    }
    blanket.position.set(-1.6, MG.world.heightAt(wx - 1.6, wz + 3.1) - root.position.y + 0.05, 3.1);
    blanket.rotation.set(-PI / 2 + 0.02, 0.5, 0);
    blanket.castShadow = true; blanket.receiveShadow = true;
    root.add(blanket);
    // loose strut & cable coils
    {
      const sA = MG.world.heightAt(wx - 0.6, wz + 4.2) - root.position.y + 0.1;
      const sB = MG.world.heightAt(wx + 0.6, wz + 5.2) - root.position.y + 0.1;
      rod(root, -0.6, sA, 4.2, 0.6, sB, 5.2, 0.04, rust, 5);
    }
    const coilPts = [[0.6, 3.2], [1.4, 3.7], [1.1, 4.3], [0.3, 4.0], [0.0, 4.6]].map((c, i) => (
      new THREE.Vector3(c[0], MG.world.heightAt(wx + c[0], wz + c[1]) - root.position.y + 0.06 + (i % 2) * 0.04, c[1])
    ));
    root.add(K.cable(coilPts, 0.035, M.cable, { segments: 30 }));
    // sample canisters dented in the dust
    for (let i = 0; i < 3; i++) {
      const can = tankLite(0.16, 0.4, hullDark);
      can.position.set(2.0 + i * 0.55, MG.world.heightAt(wx + 2 + i * 0.55, wz + 3.4) - root.position.y + 0.2, 3.4 + i * 0.2);
      can.rotation.set(PI / 2, 0, i * 0.7);
      root.add(can);
    }

    /* ---- footprints leading away ---- */
    const fp = [];
    const rnd = U.rng(22);
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      const x = -1.0 - t * 8.2 + Math.sin(t * 3.1) * 0.6;
      const z = 4.0 + t * 7.4;
      const a = Math.atan2(-8.2, 7.4) + (i % 2 ? 0.05 : -0.05);
      fp.push({ x: x + (i % 2 ? 0.26 : -0.26), z, a });
    }
    bootTrail(root, fp, 0.6, 0.85);
    // a couple of prints going the other way, scuffed
    bootTrail(root, [
      { x: -2.4, z: -0.2, a: 2.6 }, { x: -2.1, z: -1.1, a: 2.5 }, { x: -1.5, z: -2.0, a: 2.4 }
    ], 0.56, 0.4);

    /* ---- tall snapped mast above the hull: the silhouette's vertical ---- */
    const mastUp = groupAt(body, -0.5, 1.4, -0.7);
    const mUpLen = 1.85;
    const mUp = cyl(0.062, 0.1, mUpLen, metal, 8);
    mUp.position.y = mUpLen / 2;
    mastUp.add(mUp);
    // kinked upper stub, leaning off-axis
    const kink = groupAt(mastUp, 0, mUpLen, 0);
    kink.rotation.z = 0.42;
    const kinkSeg = cyl(0.05, 0.058, 0.7, metal, 8);
    kinkSeg.position.y = 0.35;
    kink.add(kinkSeg);
    // jagged break at the top
    for (let i = 0; i < 5; i++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.2 + U.hash2(i, 5, 3) * 0.16, 4), metal);
      tooth.position.set(Math.cos(i * 1.7) * 0.04, mUpLen + 0.08, Math.sin(i * 1.7) * 0.04);
      tooth.rotation.set(Math.cos(i) * 0.35, 0, Math.sin(i) * 0.35);
      mastUp.add(tooth);
    }
    mastUp.rotation.z = -0.1;
    mastUp.rotation.x = 0.06;
    // dish bracket, empty
    const bracket = K.torus(0.26, 0.03, rust, 2.2, 5, 14);
    bracket.position.set(0.02, mUpLen * 0.62, 0.13);
    bracket.rotation.set(PI / 2, 0, 0.4);
    mastUp.add(bracket);
    // cable drooping from the break down to the hull
    root.add(K.cable([
      new THREE.Vector3(-0.61, 2.9, -0.86),
      new THREE.Vector3(-0.35, 2.7, -1.2),
      new THREE.Vector3(-0.1, 1.3, -1.4),
      new THREE.Vector3(0.2, 0.55, -1.6)
    ], 0.016, M.cable, { segments: 22 }));
    // small smashed sensor head on the top stub
    const smash = bbox(0.22, 0.14, 0.2, 0.03, hullDark);
    smash.position.set(0.16, mUpLen - 0.1, 0.02);
    smash.rotation.z = 0.7;
    mastUp.add(smash);

    /* ---- dead solar wing, half-buried, tilted up ---- */
    const wing = new THREE.Group();
    wing.position.set(3.4, MG.world.heightAt(wx + 3.4, wz - 4.6) - root.position.y, -4.6);
    wing.rotation.set(-0.12, -0.75, 0.42);
    const wingPanel = bbox(2.2, 0.07, 1.05, 0.02, hullDark);
    wing.add(wingPanel);
    const cells = new THREE.Mesh(new THREE.PlaneGeometry(2.02, 0.92), K.mats.solar);
    cells.rotation.x = -PI / 2;
    cells.position.y = 0.045;
    wing.add(cells);
    // frame rails
    for (const zz of [-0.52, 0.52]) {
      add(wing, box(2.3, 0.05, 0.06, rust), 0, 0, zz);
    }
    // hinge stub + shattered corner
    const hinge = cyl(0.07, 0.07, 0.4, rust, 8, 'x');
    hinge.position.set(-1.1, 0.04, 0);
    wing.add(hinge);
    root.add(wing);
    // another flat wing lying farther out, glass cracked
    const wing2 = new THREE.Group();
    wing2.position.set(4.7, MG.world.heightAt(wx + 4.7, wz - 3.1) - root.position.y + 0.09, -3.1);
    wing2.rotation.set(-PI / 2 + 0.06, 0.5, 0);
    const wing2Panel = bbox(1.9, 0.06, 0.95, 0.02, hullDark);
    wing2Panel.position.y = 0;
    wing2.add(wing2Panel);
    const cells2 = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 0.84), M.hollow);
    cells2.rotation.x = -PI / 2;
    cells2.position.y = 0.04;
    wing2.add(cells2);
    root.add(wing2);

    /* ---- memorial marker ---- */
    const mem = new THREE.Group();
    const mx = -3.9, mz = 3.4;
    mem.position.set(mx, MG.world.heightAt(wx + mx, wz + mz) - root.position.y, mz);
    mem.rotation.y = 0.9;
    const post = cyl(0.045, 0.05, 0.9, metal, 8);
    post.position.y = 0.42;
    mem.add(post);
    const plate = bbox(0.56, 0.36, 0.03, 0.012, M.cream);
    plate.position.set(0, 0.98, 0.01);
    plate.rotation.x = -0.18;
    mem.add(plate);
    const plateTxt = label(['UNKNOWN', 'SURVEY 04'], { height: 0.062, color: '#2a2722', letterSpacing: 0.04 });
    plateTxt.position.set(0, 1.0, 0.035);
    plateTxt.rotation.x = -0.18;
    mem.add(plateTxt);
    // rocks piled at its foot
    for (let i = 0; i < 7; i++) {
      const r = heroRock(120 + i, 0.1 + rnd() * 0.1, 0.08 + rnd() * 0.07, 0.1 + rnd() * 0.1, MATS.rock, 0);
      r.position.set((rnd() - 0.5) * 0.7, 0.03, (rnd() - 0.5) * 0.7);
      r.rotation.y = rnd() * TAU;
      mem.add(r);
    }
    lamp(mem, 0.18, 1.06, 0.06, 0xffb26b, 0.022, 0.4);
    root.add(mem);

    /* ---- tail beacon: the only light still alive ---- */
    const tail = new THREE.Group();
    tail.position.set(0.72, 1.12, -2.42);
    body.add(tail);
    const tailLamp = K.beacon(0xff8a4a, 1.25, { coreSize: 0.06, speed: 1.1, phase: 2.1 });
    tailLamp.userData.flicker = 0.6;
    tail.add(tailLamp);
    anim.pulses.push(tailLamp);

    // torn side-skin flap hanging off the starboard flank
    const flap = new THREE.Group();
    flap.position.set(1.13, 1.0, 0.9);
    flap.rotation.set(0.25, 0.1, 0.95);
    const flapPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.7, 5, 4), hull);
    {
      const fp = flapPanel.geometry.attributes.position;
      const rr = U.rng(600);
      for (let i = 0; i < fp.count; i++) fp.setZ(i, (rr() - 0.5) * 0.09);
      flapPanel.geometry.computeVertexNormals();
    }
    flapPanel.castShadow = true;
    flap.add(flapPanel);
    body.add(flap);

    // hull greebles / vents along the flank
    for (let i = 0; i < 3; i++) {
      const v = K.greeble(0.7, 0.3, 900 + i, metal);
      v.position.set(-1.06, 1.0 + i * 0.16, -1.6 + i * 0.8);
      v.rotation.y = -PI / 2;
      body.add(v);
    }
    boxAt(body, 0.5, 0.35, 0.4, hullDark, -0.45, 1.55, -1.9);
    cylAt(body, 0.18, 0.18, 0.24, rust, -0.45, 1.72, -1.9, 10);

    /* ---- site scatter ---- */
    scatterRocks(root, 0, 0, 31, 34, 4.2, 8.4, 0.12, 0.42, { mat: MATS.rock });
    // a few boulders forming the site frame, outside the pad
    [[-6.5, -5.0, 1.2], [6.2, 4.4, 0.9], [5.6, -6.4, 0.75]].forEach((b, i) => {
      const r = heroRock(220 + i, b[2] * 1.3, b[2] * 0.8, b[2], M.rockWarm, 1);
      r.position.set(b[0], MG.world.heightAt(b[0] + wx, b[1] + wz) - MG.world.heightAt(wx, wz) - b[2] * 0.25, b[1]);
      root.add(r);
    });
    // regolith drag furrow behind the wreck
    const furrow = groundDecal(TX.scorchGround, 1.2, 5.5, 1.6, -5.4, 0.25, { opacity: 0.22, lift: 0.028 });
    root.add(furrow);

    return root;
  }

  // deterministic tiny angle helper for shards
  function rndRot(i, k) {
    const v = U.hash2(i, k, 77);
    return (v - 0.5) * 1.2;
  }

  /* ================================================================== */
  /*  SITE 2 — 低温钻探器 · 永夜区样本                                  */
  /* ================================================================== */
  function spotCone(parent, from, to, radius, color, opacity) {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const cone = K.lightCone(len, radius, color, opacity);
    cone.rotation.x = 0;  // we orient the holder ourselves
    // lightCone builds along -Y from origin; orient -Y to dir
    const g = new THREE.Group();
    g.add(cone);
    g.position.copy(from);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
    parent.add(g);
    return g;
  }

  function floodHead(parent, x, y, z, target, color, coneLen, coneR) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    g.lookAt(target.x, target.y, target.z);
    const housing = bbox(0.46, 0.34, 0.26, 0.04, M.darkMetal);
    g.add(housing);
    // lens faces +Z (lookAt aligns +Z to target)
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), basic(0xcfeaff));
    lens.position.z = 0.135;
    g.add(lens);
    const glow = U.glowSprite(0xbfe0f5, 0.8, 0.55, { fog: true });
    glow.position.z = 0.18;
    g.add(glow);
    // hood
    const hood = bbox(0.5, 0.38, 0.1, 0.03, M.darkMetal);
    hood.position.set(0, 0.2, 0.06);
    hood.rotation.x = -0.25;
    g.add(hood);
    // cone from lens toward target
    const from = new THREE.Vector3(x, y, z);
    const to = target.clone();
    const len = from.distanceTo(to) - 0.3;
    const cone = K.lightCone(len, coneR || 2.6, color || 0xbfe4ff, 0.045);
    cone.rotation.x = 0;
    const cg = new THREE.Group();
    cg.add(cone);
    cg.position.copy(g.position);
    cg.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3().subVectors(to, from).normalize());
    parent.add(cg);
    return g;
  }

  function iceCluster(seed, scale) {
    const g = new THREE.Group();
    const rnd = U.rng(seed);
    const n = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const lean = 0.28 + rnd() * 0.6;
      const h = (0.16 + rnd() * 0.34) * scale;
      const geo = new THREE.OctahedronGeometry(1, 0);
      geo.scale(0.06 * scale * (0.6 + rnd() * 0.7), h, 0.06 * scale * (0.6 + rnd() * 0.7));
      const m = new THREE.Mesh(geo, M.iceShard);
      m.position.set(Math.cos(a) * 0.16 * scale * rnd(), h * 0.8, Math.sin(a) * 0.16 * scale * rnd());
      m.rotation.set(Math.cos(a + 1) * lean, rnd() * TAU, Math.sin(a) * lean);
      m.castShadow = false; m.receiveShadow = false;
      m.renderOrder = 3;
      g.add(m);
    }
    return g;
  }

  function buildProbe(wx, wz) {
    SITE.x = wx; SITE.z = wz; SITE.y = MG.world.heightAt(wx, wz);
    const root = new THREE.Group();
    root.name = 'lm-probe';
    root.position.set(wx, MG.world.heightAt(wx, wz), wz);
    root.rotation.y = 0.55;

    const cold = M.coldMetal;
    const dark = M.darkMetal;

    /* ---- dark ground apron + frost patches ---- */
    const apron = groundDecal(TX.scorchGround, 9.5, 9.5, 0, 0, 0, { opacity: 0.2, lift: 0.022 });
    root.add(apron);
    [[0, 0, 8.5, 8.0, 0.2, 0.2], [3.2, -2.1, 4.0, 3.4, 1.1, 0.24], [-2.8, 2.8, 3.8, 3.0, -0.6, 0.22]].forEach((f) => {
      const d = groundDecal(TX.fade, f[2], f[3], f[0], f[1], f[4], { opacity: f[5], lift: 0.035 });
      // recolour the fade mask as frost-white with the crystal detail map from the material
      d.material.color.setHex(0xbfe2f0);
      d.material.alphaMap = TX.fade;
      d.material.map = TX.frost;
      d.material.needsUpdate = true;
      root.add(d);
    });

    /* ---- the site sits in permanent shadow: a soft cool pool under it ---- */
    const shade = groundDecal(TX.fade, 26, 26, 0, 0.5, 0, { opacity: 0.5, lift: 0.018 });
    shade.material.color.setHex(0x394a58);
    shade.material.blending = THREE.NormalBlending;
    shade.material.alphaMap = TX.fade;
    shade.material.map = null;
    shade.material.needsUpdate = true;
    shade.renderOrder = 0;
    root.add(shade);

    /* ---- gravel ring + base platform ---- */
    const platform = cyl(2.75, 3.05, 0.42, dark, 8);
    platform.position.y = -0.06;
    platform.rotation.y = 0.39;
    root.add(platform);
    const platformTop = cyl(2.68, 2.68, 0.08, std({
      color: 0x6f757b, map: K.tex.panels, roughness: 0.9, metalness: 0.12, envMapIntensity: 0.3
    }), 8);
    platformTop.position.y = 0.17;
    platformTop.rotation.y = 0.39;
    root.add(platformTop);
    // hazard strip ring on the platform rim
    const hz = new THREE.Mesh(new THREE.CylinderGeometry(2.72, 2.72, 0.1, 8, 1, true), K.mats.hazard);
    hz.position.y = 0.02; hz.rotation.y = 0.39;
    hz.material = K.mats.hazard.clone();
    hz.material.side = THREE.DoubleSide;
    hz.material.map = K.tex.hazard.clone();
    hz.material.map.repeat.set(10, 1);
    hz.material.map.wrapS = hz.material.map.wrapT = THREE.RepeatWrapping;
    hz.material.map.needsUpdate = true;
    root.add(hz);

    /* ---- drill derrick: four tapering legs + lattice ---- */
    const rigH = 7.4;
    const legBase = 1.62, legTop = 0.42;
    const legs = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + PI / 4;
      const bx = Math.cos(a) * legBase, bz = Math.sin(a) * legBase;
      const tx = Math.cos(a) * legTop, tz = Math.sin(a) * legTop;
      const leg = rod(root, bx, 0.25, bz, tx, rigH, tz, 0.075, cold, 6);
      legs.push({ bx, bz, tx, tz });
      // foot pad
      add(root, box(0.34, 0.1, 0.34, dark), bx, 0.28, bz);
    }
    // horizontal + diagonal bracing at 4 levels
    for (let k = 1; k <= 4; k++) {
      const t = k / 5;
      const y = 0.25 + (rigH - 0.25) * t;
      const r = legBase + (legTop - legBase) * t;
      for (let i = 0; i < 4; i++) {
        const a0 = (i / 4) * TAU + PI / 4, a1 = ((i + 1) / 4) * TAU + PI / 4;
        const x0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r;
        const x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
        rod(root, x0, y, z0, x1, y, z1, 0.028, cold, 4);
        if (k < 4) {
          rod(root, x0, y, z0, x1, y + 1.2, z1, 0.022, cold, 4);
          rod(root, x1, y, z0 * 0 + z1, x0, y + 1.2, z0, 0.018, M.darkMetal, 4);
        }
      }
    }
    // crown block + sheave
    const crown = groupAt(root, 0, rigH + 0.1, 0);
    boxAt(crown, 1.15, 0.32, 1.15, dark, 0, 0, 0);
    const sheave = cyl(0.42, 0.42, 0.16, cold, 14, 'x');
    sheave.position.set(0, 0.02, 0);
    crown.add(sheave);
    anim.spins.push({ obj: sheave, axis: 'x', speed: 0.9 });
    const sheaveGlow = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.3, 20), M.glowColdSoft);
    sheaveGlow.rotation.y = PI / 2;
    sheaveGlow.position.set(0.09, 0.02, 0);
    crown.add(sheaveGlow);
    // top beacon — the site's distant read
    beaconAt(crown, 0, 0.52, 0, 0x8fe6ff, 2.2, { coreSize: 0.1, speed: 0.85, phase: 1.2 });
    // guy wires to anchors
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      const ax = Math.cos(a) * 6.2, az = Math.sin(a) * 6.2;
      const ay = MG.world.heightAt(wx + ax, wz + az) - root.position.y + 0.05;
      const gc = K.cable([
        new THREE.Vector3(tx0(rigH), 0, 0),
        new THREE.Vector3(0, rigH - 0.35, 0),
        new THREE.Vector3(ax * 0.5, (rigH) * 0.5, az * 0.5),
        new THREE.Vector3(ax, ay, az)
      ], 0.014, M.cableCold, { segments: 22 });
      // start cable at crown corner
      gc.geometry.dispose();
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * legTop, rigH - 0.2, Math.sin(a) * legTop),
        new THREE.Vector3(ax * 0.45, rigH * 0.62, az * 0.45),
        new THREE.Vector3(ax, ay, az)
      ], false, 'catmullrom', 0.35);
      gc.geometry = new THREE.TubeGeometry(curve, 22, 0.016, 4, false);
      root.add(gc);
      add(root, box(0.16, 0.14, 0.16, M.darkMetal), ax, ay + 0.04, az);
    }

    /* ---- drill head carriage + rotating drill string ---- */
    const carriage = groupAt(root, 0, 3.1, 0);
    boxAt(carriage, 1.15, 0.5, 1.15, M.hullMetal, 0, 0, 0);
    boxAt(carriage, 0.9, 0.26, 0.9, dark, 0, 0.36, 0);
    for (const s of [-1, 1]) {
      const hc = cyl(0.11, 0.11, 0.9, cold, 10, 'y');
      hc.position.set(s * 0.62, -0.05, 0);
      carriage.add(hc);
    }
    // rotating assembly
    const spinG = new THREE.Group();
    spinG.position.y = -0.4;
    carriage.add(spinG);
    const chuck = cyl(0.3, 0.3, 0.26, M.orangePaint, 14);
    spinG.add(chuck);
    const drill = cyl(0.16, 0.2, 2.9, cold, 10);
    drill.position.y = -1.5;
    spinG.add(drill);
    // helical flutes: thin torus rings
    for (let i = 0; i < 12; i++) {
      const ring = K.torus(0.2 - i * 0.003, 0.024, M.darkMetal, null, 4, 12);
      ring.rotation.x = PI / 2;
      ring.position.y = -0.35 - i * 0.22;
      spinG.add(ring);
    }
    mergeStatic(spinG);
    anim.spins.push({ obj: spinG, axis: 'y', speed: 0.55 });
    noMerge(spinG);
    // emissive indicator on carriage
    led(carriage, 0.5, 0.5, 0.58, 0x7fe4ff, 0.045, 0.9, 0.4);

    /* ---- bore collar + glow + vapor ---- */
    const collarG = groupAt(root, 0, 0.22, 0);
    const collar = torusAt(collarG, 0.6, 0.14, M.orangePaint, 0, 0, 0, 'flat', 8, 28);
    collar.scale.set(1, 1, 0.8);
    const boreWell = cyl(0.46, 0.5, 0.25, M.hollow, 20);
    boreWell.position.y = -0.04;
    collarG.add(boreWell);
    const boreGlow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20), M.glowCold);
    boreGlow.rotation.x = -PI / 2;
    boreGlow.position.y = 0.1;
    collarG.add(boreGlow);
    const boreHalo = U.glowSprite(0x6fdcff, 1.3, 0.85, { fog: true });
    boreHalo.position.y = 0.5;
    collarG.add(boreHalo);
    // conduit pipes from bore up the side
    rod(root, 0.5, 0.28, 0.3, 1.0, 1.2, 0.6, 0.05, M.hullMetal, 6);
    rod(root, 1.0, 1.2, 0.6, 1.35, 2.6, 0.75, 0.045, M.hullMetal, 6);

    /* ---- winch + coiled cable ---- */
    const winch = groupAt(root, -3.3, 0, 2.3);
    const winchBody = boxAt(winch, 1.5, 0.55, 0.9, M.hullMetal, 0, 0.5, 0);
    boxAt(winch, 1.6, 0.12, 1.0, dark, 0, 0.16, 0);
    const drum = cyl(0.36, 0.36, 1.2, cold, 16, 'x');
    drum.position.set(0, 0.95, 0);
    winch.add(drum);
    mergeStatic(drum);
    anim.spins.push({ obj: drum, axis: 'x', speed: 0.35 });
    noMerge(drum);
    for (const s of [-1, 1]) {
      const flange = cyl(0.5, 0.5, 0.05, M.orangePaint, 16, 'x');
      flange.position.set(s * 0.62, 0.95, 0);
      winch.add(flange);
    }
    // cable from drum to crown
    const cp = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      cp.push(new THREE.Vector3(
        -3.3 + (0.0 - -3.3) * t + Math.sin(t * PI) * 0.4,
        1.25 + (rigH - 1.4) * (t * t * (0.6 + 0.4 * t)),
        2.3 + (0 - 2.3) * t
      ));
    }
    root.add(K.cable(cp, 0.026, M.cableCold, { segments: 36 }));
    // loose coils on the ground
    for (let c = 0; c < 2; c++) {
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * TAU * 1.15;
        const r = 0.9 - c * 0.25 + Math.sin(a * 2.3) * 0.08;
        const x = -2.1 + Math.cos(a) * r;
        const z = 4.1 + Math.sin(a) * r;
        pts.push(new THREE.Vector3(x, MG.world.heightAt(wx + x, wz + z) - root.position.y + 0.05 + c * 0.05, z));
      }
      root.add(K.cable(pts, 0.035, M.cableCold, { segments: 60 }));
    }

    /* ---- sample canisters ---- */
    const rack = groupAt(root, 3.05, 0, -1.65);
    rack.rotation.y = -0.4;
    // rack frame
    for (const s of [-1, 1]) {
      const leg = boxAt(rack, 0.08, 1.2, 0.08, dark, s * 0.75, 0.6, 0.0);
    }
    boxAt(rack, 1.65, 0.07, 0.5, dark, 0, 1.18, 0);
    boxAt(rack, 1.65, 0.07, 0.5, dark, 0, 0.22, 0);
    for (let i = 0; i < 4; i++) {
      const x = -0.6 + i * 0.4;
      const tank = tankLite(0.13, 0.66, M.coldMetal);
      tank.position.set(x, 0.72, 0);
      rack.add(tank);
      // frost band + cold status light
      const band = torusAt(rack, 0.135, 0.02, M.frost, x, 0.9, 0, 'flat', 4, 14);
      const band2 = torusAt(rack, 0.136, 0.024, M.ice, x, 0.62, 0, 'flat', 4, 14);
      led(rack, x, 0.36, 0.15, i === 2 ? 0xffb066 : 0x7fe4ff, 0.03, 0.6 + i * 0.2, i * 1.3);
      // cap
      cylAt(rack, 0.07, 0.09, 0.12, cold, x, 1.38, 0, 10);
    }
    // one canister lying open, glowing ice core
    const tipped = groupAt(root, 3.9, 0, 0.6);
    tipped.rotation.set(PI / 2 - 0.08, 0.6, 0.2);
    const tCan = tankLite(0.16, 0.7, M.coldMetal);
    tipped.add(tCan);
    const iceCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), M.ice);
    iceCore.position.y = 0.62;
    tipped.add(iceCore);
    const lick = U.glowSprite(0x9fe8ff, 0.8, 0.8, { fog: true });
    lick.position.y = 0.62;
    tipped.add(lick);
    // tiny frost mist seeping out of it
    particleField(root, 3.6, 0.2, 1.0, 26, {
      spread: 0.5, height: 1.2, speed: 0.18, size: 0.1, opacity: 0.22, seed: 91, color: 0xdff6ff
    });

    /* ---- insulated tank with venting plume ---- */
    const tankG = groupAt(root, -2.6, 0, -2.5);
    const bigTank = tankLite(0.85, 2.3, M.cream);
    bigTank.position.y = 1.35;
    tankG.add(bigTank);
    for (const y of [0.55, 1.9]) {
      const band = K.torus(0.87, 0.045, M.frost, null, 6, 28);
      band.rotation.x = PI / 2;
      band.position.y = y;
      tankG.add(band);
    }
    // frost rime creeping up the tank
    const rime = iceCluster(303, 0.55);
    rime.position.set(0.62, 0.12, 0.25);
    tankG.add(rime);
    // tank frost coating band (textured, not emissive)
    const coat = cyl(0.87, 0.87, 0.7, M.frost, 20);
    coat.position.y = 0.62;
    tankG.add(coat);
    // vent pipe + valve
    const vent = rod(tankG, 0.2, 2.5, 0, 0.2, 3.3, 0, 0.07, cold, 8);
    const valve = torusAt(tankG, 0.16, 0.035, M.orangePaint, 0.2, 3.1, 0, 'y', 5, 16);
    // plume from vent
    particleField(root, -2.4, 3.1, -2.5, 44, {
      spread: 0.35, height: 2.0, speed: 0.35, size: 0.22, opacity: 0.3, seed: 77, color: 0xdff4ff
    });

    /* ---- control console ---- */
    const cons = groupAt(root, 2.0, 0, 2.75);
    cons.rotation.y = -2.2;
    boxAt(cons, 1.3, 1.0, 0.62, M.cream, 0, 0.62, 0);
    boxAt(cons, 1.36, 0.08, 0.7, dark, 0, 1.14, 0);
    const consScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), M.screenCold);
    consScreen.position.set(0, 1.18, 0.1);
    consScreen.rotation.x = -0.9;
    cons.add(consScreen);
    for (let i = 0; i < 3; i++) led(cons, -0.4 + i * 0.17, 0.9, 0.33, i === 0 ? 0xff9a4a : 0x7fe4ff, 0.025, 0.7, i);
    // keyboard-ish greeble
    const kb = bbox(0.7, 0.04, 0.3, 0.01, dark);
    kb.position.set(0, 0.82, 0.45);
    kb.rotation.x = -0.3;
    cons.add(kb);

    /* ---- tripod floodlights aimed at the rig ---- */
    const fls = [
      { a: 0.5, r: 5.4 }, { a: 2.45, r: 5.0 }, { a: 4.35, r: 5.6 }
    ];
    fls.forEach((f, i) => {
      const x = Math.cos(f.a) * f.r, z = Math.sin(f.a) * f.r;
      const baseY = MG.world.heightAt(wx + x, wz + z) - root.position.y;
      const mast = groupAt(root, x, baseY, z);
      const top = 2.5;
      // three splayed legs
      for (let l = 0; l < 3; l++) {
        const la = (l / 3) * TAU + i * 0.7;
        rod(mast, 0, top, 0, Math.cos(la) * 0.52, 0, Math.sin(la) * 0.52, 0.03, M.darkMetal, 4);
      }
      const pole = cyl(0.04, 0.05, top, M.darkMetal, 8);
      pole.position.y = top / 2;
      mast.add(pole);
      const head = floodHead(root, x, baseY + top, z, new THREE.Vector3(0, 2.9, 0), 0xbfe4ff, 0, 2.4);
      head.rotation.z = i === 1 ? 0.1 : 0;
      // small cable from base toward console
      const cl = K.cable([
        new THREE.Vector3(x, baseY + 0.08, z),
        new THREE.Vector3(x * 0.55, baseY + 0.1, z * 0.55),
        new THREE.Vector3(x * 0.3 + 1.4, baseY + 0.1, z * 0.3 + 1.2)
      ], 0.02, M.cableCold, { segments: 20 });
      root.add(cl);
    });

    /* ---- ice field ---- */
    const iceN = MG.state.q === 'low' ? 8 : 14;
    for (let i = 0; i < iceN; i++) {
      const rnd = U.rng(610 + i * 3);
      const a = rnd() * TAU;
      const r = 0.7 + Math.pow(rnd(), 0.7) * 5.6;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const cl = iceCluster(700 + i, 0.5 + rnd() * 0.6);
      cl.position.set(x, MG.world.heightAt(wx + x, wz + z) - root.position.y + 0.02, z);
      cl.rotation.y = rnd() * TAU;
      root.add(cl);
    }
    // rime crust around the bore
    const crust = iceCluster(999, 1.15);
    crust.position.set(0.05, 0.22, 0.05);
    root.add(crust);

    /* ---- cold point light (the one) ---- */
    const light = new THREE.PointLight(0x7fd4f2, 14, 18, 2);
    light.position.set(0, 2.6, 0);
    root.add(light);
    const lightBack = new THREE.PointLight(0x5fa8d8, 3, 8, 2);
    lightBack.position.set(0, 0.9, 0);
    root.add(lightBack);

    /* ---- vapour from the bore ---- */
    particleField(root, 0, 0.3, 0, MG.state.q === 'low' ? 40 : 80, {
      spread: 0.9, height: 6.4, speed: 0.4, size: 0.13, opacity: 0.22, seed: 12, color: 0xcfeeff
    });
    // slow dust motes around the rig
    particleField(root, 0, 0.4, 0, MG.state.q === 'low' ? 24 : 48, {
      spread: 9, height: 4.2, speed: 0.06, size: 0.06, opacity: 0.22, seed: 33, color: 0x9fd8ff
    });

    /* ---- site scatter + survey stakes ---- */
    scatterRocks(root, 0, 0, 41, 28, 6.8, 9.2, 0.12, 0.4, { mat: MATS.rock });
    // sunward outcrop: casts the long shadow that keeps the site dark
    const outX = 6.4, outZ = 8.6;
    const outcrop = heroRock(501, 3.6, 2.8, 2.4, M.rockWarm, 1);
    outcrop.position.set(outX, MG.world.heightAt(wx + outX, wz + outZ) - root.position.y - 0.7, outZ);
    outcrop.rotation.set(0.1, 0.7, 0.05);
    root.add(outcrop);
    const outcrop2 = heroRock(502, 2.2, 1.6, 2.8, M.rock, 1);
    outcrop2.position.set(outX + 2.6, MG.world.heightAt(wx + outX + 2.6, wz + outZ - 3) - root.position.y - 0.5, outZ - 3);
    root.add(outcrop2);
    // orange survey stakes with tiny reflectors
    for (let i = 0; i < 5; i++) {
      const a = 0.9 + i * 0.42;
      const r = 4.6 + (i % 2) * 0.7;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = MG.world.heightAt(wx + x, wz + z) - root.position.y;
      const st = groupAt(root, x, y, z);
      const pole = cyl(0.018, 0.022, 0.85, M.orangePaint, 5);
      pole.position.y = 0.4;
      st.add(pole);
      const flag = bbox(0.16, 0.1, 0.01, 0.004, M.cream);
      flag.position.set(0.09, 0.78, 0);
      st.add(flag);
    }

    return root;
  }

  function tx0(v) { return 0; }

  /* ================================================================== */
  /*  SITE 3 — 太阳风观测站                                             */
  /* ================================================================== */
  function foilPanel(w, h, mat, wrinkle, seed) {
    const geo = new THREE.PlaneGeometry(w, h, 6, 5);
    const p = geo.attributes.position;
    const rnd = U.rng(seed || 5);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      p.setZ(i, Math.sin(x * 3.1 + seed) * 0.02 + Math.cos(y * 2.7) * 0.02 + (rnd() - 0.5) * (wrinkle || 0.05));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat || M.foil);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  function buildObservatory(wx, wz) {
    SITE.x = wx; SITE.z = wz; SITE.y = MG.world.heightAt(wx, wz);
    const root = new THREE.Group();
    root.name = 'lm-observatory';
    root.position.set(wx, MG.world.heightAt(wx, wz), wz);
    root.rotation.y = -0.32;

    const foil = M.foil, foilD = M.foilDark, warm = M.foilWarm;
    const cream = M.cream, dark = M.darkMetal;

    /* ---- base: poured pad + instrument plinth ---- */
    const padD = cyl(3.9, 4.1, 0.28, std({ color: 0x7c7466, map: K.tex.panels, roughness: 0.9, metalness: 0.05 }), 24);
    padD.position.y = 0.02;
    root.add(padD);
    const plinth = cyl(2.9, 3.05, 0.55, cream, 8);
    plinth.position.y = 0.32;
    plinth.rotation.y = 0.39;
    root.add(plinth);
    const plinthTop = cyl(2.82, 2.82, 0.09, dark, 8);
    plinthTop.position.y = 0.62;
    plinthTop.rotation.y = 0.39;
    root.add(plinthTop);
    // hazard corners on the plinth
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + PI / 4 + 0.39;
      const h = box(0.42, 0.12, 0.12, K.mats.hazard);
      h.position.set(Math.cos(a) * 2.68, 0.66, Math.sin(a) * 2.68);
      h.rotation.y = -a;
      root.add(h);
    }

    /* ---- small dome: hemisphere with a slit ---- */
    const domeY = 0.62;
    const domeR = 1.95;
    const domeMat = std({
      color: 0xd6d0c2, roughness: 0.58, metalness: 0.12, envMapIntensity: 0.6
    });
    const domeMatFoil = std({
      color: 0xd2c8b4, map: TX.foil, roughness: 0.42, metalness: 0.68, envMapIntensity: 1.0
    });
    // hemisphere with a wedge cut for the slit: build via SphereGeometry phi ranges in 2 slabs
    const domePivot = groupAt(root, 0, domeY, 0);
    const domeShell = new THREE.Group();
    domeShell.rotation.y = 0;
    domePivot.add(domeShell);
    // solid hemisphere, then a recessed dark slit painted/inset into the front face
    const shell = new THREE.Mesh(new THREE.SphereGeometry(domeR, 28, 16, 0, TAU, 0, PI / 2), domeMat);
    shell.castShadow = true; shell.receiveShadow = true;
    domeShell.add(shell);
    // slit opening: a deep rectangular well cut visually by a dark inset + two metal rails
    const slitW = 0.5, slitH = domeR * 0.9;
    const slitWellMat = new THREE.MeshBasicMaterial({ color: 0x06090b });
    slitWellMat.toneMapped = false;
    const slitWell = new THREE.Mesh(new THREE.PlaneGeometry(slitW, slitH), slitWellMat);
    // place at the front of the dome, at the sphere surface
    slitWell.position.set(0, domeR * 0.46, domeR * 1.006);
    domeShell.add(slitWell);
    // cover flaps, one each side, opened outward
    for (const sgn of [-1, 1]) {
      const flap = new THREE.Mesh(new THREE.PlaneGeometry(slitW * 0.52, slitH), M.foilDark);
      flap.position.set(sgn * slitW * 0.3, domeR * 0.46, domeR * 1.008);
      flap.rotation.set(0, sgn * 1.15, 0);
      flap.castShadow = true;
      domeShell.add(flap);
    }
    // rails along the slit edges
    for (const sgn of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, slitH * 1.02, 0.06), M.darkMetal);
      rail.position.set(sgn * (slitW * 0.54), domeR * 0.46, domeR * 1.002);
      domeShell.add(rail);
    }
    // slim top cap
    const cap = cyl(0.11, 0.16, 0.12, M.darkMetal, 10);
    cap.position.y = domeR - 0.02;
    domeShell.add(cap);
    // lower ring of foil panels (roughly a foil skirt)
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(domeR * 1.002, domeR * 1.03, 0.5, 32, 1, true, 0, PI * 2),
      domeMatFoil
    );
    skirt.position.y = 0.25;
    skirt.castShadow = true; skirt.receiveShadow = true;
    domeShell.add(skirt);
    // meridian seams: thin strips hugging the sphere
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      if (Math.abs(((a + PI * 1.5) % TAU) - PI * 1.5) < 0.12) continue; // leave slit clear
      const seam = new THREE.Mesh(new THREE.TorusGeometry(domeR * 1.004, 0.011, 3, 24, PI * 0.55), M.darkMetal);
      seam.rotation.set(-0.35, a, 0);
      seam.position.y = 0.12;
      domeShell.add(seam);
    }
    // lateral band seams around the dome at mid-height
    for (const yy of [0.5, 1.18]) {
      const lat = new THREE.Mesh(new THREE.TorusGeometry(Math.sqrt(Math.max(0.001, domeR * domeR - yy * yy)) * 1.004, 0.01, 3, 44), M.darkMetal);
      lat.rotation.x = PI / 2;
      lat.position.y = yy;
      domeShell.add(lat);
    }
    // slit cover panels (slightly lifted, open)
    for (const s of [-1, 1]) {
      const cover = box(0.72, 0.05, 1.65, foilD);
      cover.position.set(s * 0.46, 1.32, 0.15);
      cover.rotation.set(0, 0, s * -1.08);
      domeShell.add(cover);
    }

    // telescope tube poking out of the slit
    const tube = cyl(0.18, 0.24, 1.5, dark, 18);
    tube.rotation.x = PI / 2 - 0.18;
    tube.rotation.z = 0.0;
    tube.position.set(0, domeR * 0.52, domeR * 1.28);
    domeShell.add(tube);
    const tubeRing = torusAt(domeShell, 0.24, 0.028, warm, 0, domeR * 0.62, 1.98, 'x', 5, 18);
    tubeRing.rotation.set(PI / 2 - 0.18, 0, 0);
    const lensGlass = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), M.glassDark);
    lensGlass.position.set(0, domeR * 0.68, 2.08);
    lensGlass.rotation.set(PI / 2 - 0.18 + PI, 0, 0);
    domeShell.add(lensGlass);
    // dome seams (meridian ribs) + top cap
    for (let i = 0; i < 8; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(domeR * 1.005, 0.012, 4, 30, PI), dark);
      rib.rotation.y = (i / 8) * TAU;
      rib.position.y = 0;
      domeShell.add(rib);
    }
    // blinking science lights on dome
    led(domeShell, 0.6, 0.9, 1.28, 0xffb066, 0.04, 1.1, 0.2);
    led(domeShell, -0.4, 1.2, 1.05, 0x7fe4ff, 0.04, 1.6, 2.0);

    /* ---- sensor masts: slender, foil-wrapped, swaying ---- */
    const mastDefs = [
      { x: -2.05, z: -0.1, h: 5.5, tilt: 0.05, swayAmp: 0.006, phase: 0.0 },
      { x: 2.0, z: -0.8, h: 4.1, tilt: -0.03, swayAmp: 0.009, phase: 1.6 },
      { x: 0.3, z: -2.15, h: 2.9, tilt: 0.02, swayAmp: 0.012, phase: 3.1 }
    ];
    mastDefs.forEach((d, i) => {
      const base = groupAt(root, d.x, 0.62, d.z);
      const sways = groupAt(base, 0, 0, 0);
      sways.rotation.z = d.tilt;
      const mast = cyl(0.035, 0.06, d.h, M.coldMetal, 8);
      mast.position.y = d.h / 2;
      sways.add(mast);
      // foil wrap rings around the mast
      for (let k = 0; k < 4; k++) {
        const wrap = cyl(0.06, 0.06, 0.75, M.foil, 10);
        wrap.position.y = 0.9 + k * 1.35;
        sways.add(wrap);
      }
      // cross arms + sensor heads
      for (let k = 0; k < 3; k++) {
        const y = d.h * (0.4 + k * 0.2);
        const arm = box(0.72 - k * 0.12, 0.025, 0.025, M.coldMetal);
        arm.position.set(0.2, y, 0);
        arm.rotation.z = 0.12 * (k % 2 ? 1 : -1);
        sways.add(arm);
        const sensor = bbox(0.16, 0.1, 0.1, 0.02, cream);
        sensor.position.set(0.52 - k * 0.07, y + 0.04, 0);
        sways.add(sensor);
      }
      // tip instrument cluster
      const tip = groupAt(sways, 0, d.h, 0);
      boxAt(tip, 0.16, 0.16, 0.16, cream, 0, 0.08, 0);
      const needle = cyl(0.008, 0.01, 0.85, M.coldMetal, 4);
      needle.position.y = 0.62;
      tip.add(needle);
      beaconAt(tip, 0, 0.16, 0, i === 0 ? 0xffb066 : 0x7fe4ff, i === 0 ? 1.7 : 1.2, { coreSize: 0.06, speed: 1.2 + i * 0.4, phase: i * 2 });
      mergeStatic(sways);
      noMerge(sways);
      anim.sways.push({ obj: sways, ax: 0.004, az: d.swayAmp, amp: 1, speed: 0.55, phase: d.phase, baseTilt: d.tilt });
    });

    /* ---- big wire-mesh dish on an alt-az mount ---- */
    const mount = groupAt(root, -3.4, 0.62, 0.6);
    // tripod legs
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      rod(mount, 0, 2.4, 0, Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15, 0.055, M.coldMetal, 6);
      add(mount, box(0.26, 0.1, 0.26, dark), Math.cos(a) * 1.15, 0.03, Math.sin(a) * 1.15);
    }
    const yoke = cyl(0.16, 0.2, 0.5, dark, 10);
    yoke.position.y = 2.45;
    mount.add(yoke);
    // dish pivot — animated slow scan
    const dishPivot = groupAt(mount, 0, 2.75, 0);
    dishPivot.rotation.set(-0.55, 3.5, 0.05);
    const dishG = new THREE.Group();
    dishPivot.add(dishG);
    mergeStatic(dishPivot);
    anim.spins.push({ obj: dishPivot, axis: 'y', speed: 0.06, range: 1.0, base: -0.08, oscillate: true });
    noMerge(dishPivot);
    // shallow dish lathe
    const R = 1.7;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pts.push(new THREE.Vector2(t * R, t * t * R * 0.2));
    }
    const dishMat = new THREE.MeshStandardMaterial({
      color: 0xf2ede2, map: TX.foil, roughness: 0.34, metalness: 0.62,
      side: THREE.DoubleSide, envMapIntensity: 1.0
    });
    if (K.envMap) dishMat.envMap = K.envMap;
    const dishGeo = new THREE.LatheGeometry(pts, 36, 0, PI * 2);
    const dishSurf = new THREE.Mesh(dishGeo, dishMat);
    dishSurf.rotation.x = -PI / 2;
    dishSurf.position.y = -R * 0.2;
    dishSurf.castShadow = true; dishSurf.receiveShadow = true;
    dishG.add(dishSurf);
    // solid backing skin (so you can't see through from behind unless the sun is behind)

    // rim ring
    const rim = torusAt(dishG, R, 0.03, M.coldMetal, 0, 0, 0, 'flat', 5, 56);
    // radial ribs on the back: struts from hub to rim
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const to = new THREE.Vector3(Math.cos(a) * R * 0.99, -0.03, Math.sin(a) * R * 0.99);
      const from = new THREE.Vector3(0, -0.32, 0);
      dishG.add(K.strut(from, to, 0.014, M.coldMetal, 4));
    }
    // support ring at 60% radius on the back
    const backRing = new THREE.Mesh(new THREE.TorusGeometry(R * 0.6, 0.02, 4, 40), M.coldMetal);
    backRing.rotation.x = PI / 2;
    backRing.position.y = -0.17;
    dishG.add(backRing);
    // hub + feed tripod
    const hub = cyl(0.12, 0.16, 0.3, M.darkMetal, 10);
    hub.position.y = -0.3;
    dishG.add(hub);
    const feed = rod(dishG, 0, -0.05, 0, 0, 0.7, 0, 0.018, M.coldMetal, 4);
    const horn = cyl(0.06, 0.1, 0.16, M.darkMetal, 8);
    horn.position.y = 0.74;
    dishG.add(horn);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      rod(dishG, Math.cos(a) * R * 0.92, 0.02, Math.sin(a) * R * 0.92, 0, 0.56, 0, 0.01, M.coldMetal, 3);
    }
    // warm-lit actuator strip
    const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(R * 0.94, 0.008, 4, 40), M.glowAmber);
    rimGlow.rotation.x = PI / 2;
    rimGlow.position.y = 0.03;
    dishG.add(rimGlow);

    /* ---- thin foil antennae (Yagi-ish) around the dome ---- */
    const yagi = groupAt(root, 1.4, 0.62, 2.05);
    yagi.rotation.y = -0.5;
    const boom = box(0.04, 0.04, 2.4, M.coldMetal);
    boom.position.y = 1.6;
    yagi.add(boom);
    for (let i = 0; i < 7; i++) {
      const z = -1.05 + i * 0.35;
      const len = 0.5 + (1 - Math.abs(i - 3) / 4) * 0.55;
      const el = box(len, 0.018, 0.018, M.coldMetal);
      el.position.set(0, 1.6, z);
      yagi.add(el);
    }
    // feed line drooping to the plinth
    root.add(K.cable([
      new THREE.Vector3(1.65, 2.2, 1.7),
      new THREE.Vector3(1.9, 1.3, 1.9),
      new THREE.Vector3(1.6, 0.7, 1.5),
      new THREE.Vector3(1.2, 0.68, 1.2)
    ], 0.014, M.cable, { segments: 18 }));

    /* ---- data boxes scattered around the plinth ---- */
    const boxSpots = [
      { x: 3.0, z: 1.5, ry: -0.7, w: 0.95, h: 0.62, d: 0.62 },
      { x: 3.4, z: -0.4, ry: 0.2, w: 0.7, h: 0.42, d: 0.5 },
      { x: -3.1, z: -1.1, ry: 1.1, w: 0.8, h: 0.5, d: 0.55 },
      { x: 1.9, z: 3.1, ry: 2.2, w: 0.55, h: 0.34, d: 0.42 }
    ];
    boxSpots.forEach((b, i) => {
      const g = groupAt(root, b.x, MG.world.heightAt(wx + b.x * 0.999, wz + b.z) - root.position.y, b.z);
      g.rotation.y = b.ry;
      const bd = bbox(b.w, b.h, b.d, 0.05, i === 0 ? warm : cream);
      bd.position.y = b.h / 2 + 0.02;
      g.add(bd);
      boxAt(g, b.w * 0.86, 0.05, b.d * 0.86, dark, 0, b.h * 0.94, 0);
      // side vents + status lights
      for (let v = 0; v < 3; v++) {
        const vent = box(b.w * 0.6, 0.015, 0.02, dark);
        vent.position.set(0, b.h * 0.3 + v * 0.06, b.d / 2 + 0.012);
        g.add(vent);
      }
      led(g, b.w * 0.3, b.h * 0.7, b.d / 2 + 0.02, i % 2 ? 0x7fe4ff : 0xffb066, 0.025, 0.8 + i * 0.3, i);
      // little antenna on the big one
      if (i === 0) {
        const mast = cyl(0.012, 0.016, 0.9, M.coldMetal, 4);
        mast.position.set(-b.w * 0.3, b.h + 0.4, 0.1);
        g.add(mast);
        led(g, -b.w * 0.3, b.h + 0.86, 0.1, 0xff6b5e, 0.02, 1.7, 0.6);
      }
      // cable to plinth
      root.add(K.cable([
        new THREE.Vector3(b.x, g.position.y + 0.08, b.z),
        new THREE.Vector3(b.x * 0.7, g.position.y + 0.1, b.z * 0.7),
        new THREE.Vector3(b.x * 0.45, 0.72, b.z * 0.45)
      ], 0.016, M.cable, { segments: 14 }));
    });

    /* ---- data screen standing out (lore: still writing to cache) ---- */
    const stand = groupAt(root, 3.6, MG.world.heightAt(wx + 3.6, wz + 2.5) - root.position.y, 2.5);
    stand.rotation.y = -0.55;

    boxAt(stand, 1.05, 0.08, 0.08, M.coldMetal, 0, 0.4, 0);
    boxAt(stand, 0.08, 1.5, 0.08, M.coldMetal, 0, 0.75, 0);
    const sPanel = bbox(0.95, 0.7, 0.06, 0.015, cream);
    sPanel.position.set(0, 1.5, 0);
    stand.add(sPanel);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.52), M.screenCold);
    scr.position.set(0, 1.52, 0.04);
    stand.add(scr);
    led(stand, 0.34, 1.85, 0.05, 0xffb066, 0.022, 1.0, 0.3);

    /* ---- solar-wind collector sail: a vertical pitted foil sheet ---- */
    const sailMast = groupAt(root, 3.3, 0.62, -2.1);
    const sPole = cyl(0.05, 0.07, 4.2, M.coldMetal, 8);
    sPole.position.y = 2.1;
    sailMast.add(sPole);
    const sail = foilPanel(2.0, 1.4, M.foilDark, 0.07, 51);
    sail.position.set(-0.95, 3.0, 0.02);
    sail.rotation.y = 0.3;
    sailMast.add(sail);
    // punched grid pattern via a second plane of holes? use decal-ish dark dots
    for (let i = 0; i < 42; i++) {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.006 + U.hash2(i, 3, 8) * 0.007, 5), M.hollow);
      dot.position.set(-0.95 + (U.hash2(i, 1, 8) - 0.5) * 1.8, 3.0 + (U.hash2(i, 2, 8) - 0.5) * 1.25, 0.035);
      sailMast.add(dot);
    }
    // sail stays
    rod(sailMast, 0, 3.75, 0, -1.9, 3.6, 0, 0.014, M.coldMetal, 4);
    rod(sailMast, 0, 2.3, 0, -1.9, 2.3, 0, 0.014, M.coldMetal, 4);
    led(sailMast, 0.1, 4.25, 0, 0x7fe4ff, 0.035, 0.8, 1.4);
    beaconAt(sailMast, 0, 4.3, 0, 0xffb066, 1.6, { coreSize: 0.07, speed: 1.1, phase: 0.6 });

    /* ---- site sign ---- */
    const sign = groupAt(root, -3.2, MG.world.heightAt(wx - 3.2, wz - 3.2) - root.position.y, -3.2);
    sign.rotation.y = 0.9;
    for (const s of [-1, 1]) {
      const p = cyl(0.03, 0.03, 1.15, M.coldMetal, 6);
      p.position.set(s * 0.5, 0.57, 0);
      sign.add(p);
    }
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.5), new THREE.MeshStandardMaterial({
      map: TX.obsPlate, roughness: 0.6, metalness: 0.15, envMapIntensity: 0.4
    }));
    plate.position.set(0, 1.05, 0.02);
    sign.add(plate);
    plate.castShadow = true;

    /* ---- shadow-side warm lamp: the one point light, warm gold ---- */
    const parasol = groupAt(root, 3.05, 0.62, 1.6);
    const pPole = cyl(0.035, 0.045, 2.3, M.coldMetal, 8);
    pPole.position.y = 1.15;
    parasol.add(pPole);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.4, 16, 1, true), new THREE.MeshStandardMaterial({
      color: 0xc7b9a0, roughness: 0.6, metalness: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.6
    }));
    shade.position.y = 2.5;
    shade.rotation.x = PI;
    shade.castShadow = true;
    parasol.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.glowWarm);
    bulb.position.y = 2.3;
    parasol.add(bulb);
    const bulbHalo = U.glowSprite(0xffcf9a, 0.28, 0.6, { fog: true });
    bulbHalo.position.y = 2.3;
    parasol.add(bulbHalo);
    const lampLight = new THREE.PointLight(0xffb479, 3.5, 9, 2);
    lampLight.position.set(3.05, 2.95, 1.6);
    root.add(lampLight);
    // a second housing opposite, unlit
    const darkLamp = groupAt(root, -2.3, 0.62, 3.0);
    const dPole = cyl(0.035, 0.045, 2.2, M.coldMetal, 8);
    dPole.position.y = 1.1;
    darkLamp.add(dPole);
    const dShade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.36, 14, 1, true), M.foilDark);
    dShade.position.y = 2.35;
    dShade.rotation.x = PI;
    darkLamp.add(dShade);

    // warm sun-side accent: an amber status strip inset in the plinth rim catches the low sun
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.06), M.glowAmber);
    strip.position.set(0.9, 0.67, -2.6);
    strip.rotation.y = 0.35;
    root.add(strip);
    const strip2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.06), M.glowWarm);
    strip2.position.set(2.35, 0.67, 1.0);
    strip2.rotation.y = 1.25;
    root.add(strip2);

    /* ---- plinth details: junction boxes, ladder, conduit ---- */
    for (let i = 0; i < 5; i++) {
      const a = -0.6 + i * 0.5;
      add(root, box(0.26, 0.3, 0.16, i % 2 ? dark : cream), Math.cos(a) * 2.45, 0.8, Math.sin(a) * 2.45);
    }
    const ladder = K.ladder(0.9, 0.5);
    ladder.position.set(-1.0, 0.6, 2.15);
    ladder.rotation.y = 0.3;
    root.add(ladder);
    // dome access stair rail
    const rail = K.railing(2.2, 0.78);
    rail.position.set(0, 0.62, 2.75);
    rail.rotation.y = 0;
    rail.traverse((o) => { if (o.isMesh) o.material = M.darkMetal; });
    root.add(rail);

    /* ---- scattered regolith, rocks, mast guy anchors ---- */
    scatterRocks(root, 0, 0, 53, 26, 6.4, 9.0, 0.12, 0.34, { mat: MATS.rock });
    // anchor blocks + guy wires for the tall mast
    for (let i = 0; i < 3; i++) {
      const a = 1.1 + i * 2.1;
      const ax = Math.cos(a) * 4.3, az = Math.sin(a) * 4.3;
      const ay = MG.world.heightAt(wx + ax, wz + az) - root.position.y;
      add(root, box(0.3, 0.22, 0.3, dark), ax, ay + 0.08, az);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.8, 6.7, -0.2),
        new THREE.Vector3((ax - 1.8) * 0.6, 4.4, az * 0.6),
        new THREE.Vector3(ax, ay + 0.2, az)
      ]);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.012, 4, false), M.cable);
      root.add(cable);
    }
    // boulder backdrop so the silhouette reads against the ground
    [[-6.6, 3.8, 1.15], [5.6, 5.4, 0.9], [-4.8, -5.8, 0.7]].forEach((b, i) => {
      const r = heroRock(720 + i, b[2] * 1.2, b[2] * 0.9, b[2], M.rockWarm, 1);
      r.position.set(b[0], MG.world.heightAt(wx + b[0], wz + b[1]) - root.position.y - b[2] * 0.3, b[1]);
      root.add(r);
    });

    return root;
  }

  /* ================================================================== */
  /*  SITE 4 — 环形山瞭望点                                             */
  /* ================================================================== */
  function buildLookout(wx, wz) {
    SITE.x = wx; SITE.z = wz; SITE.y = MG.world.heightAt(wx, wz);
    const root = new THREE.Group();
    root.name = 'lm-lookout';
    root.position.set(wx, MG.world.heightAt(wx, wz), wz);
    // the painted ledge faces the obelisk crater (world ~(-0.99, 0.13)) and the
    // approach camera sees it in three-quarter. local -Z maps to (-sinθ, -cosθ).
    root.rotation.y = 3.86;

    const rock = M.rockWarm;
    const paint = M.painted;
    const rust = std({ color: 0x4d3a30, roughness: 0.95, metalness: 0.18, envMapIntensity: 0.2 });
    const dark = M.darkMetal;

    /* ---- the ledge: a raised rock shelf, deliberately cut, looking over the bowl ---- */
    const ledge = groupAt(root, -3.4, 0, 0);
    // stacked bedrock slabs get the shelf about two metres above the regolith
    const slabA = heroRock(801, 5.0, 1.15, 3.2, rock, 1);
    slabA.position.set(0, 0.35, 0);
    slabA.rotation.y = 0.1;
    ledge.add(slabA);
    const slabB = heroRock(802, 4.3, 0.95, 2.7, rock, 1);
    slabB.position.set(-0.25, 1.05, 0.12);
    slabB.rotation.set(0.02, 0.42, 0.02);
    ledge.add(slabB);
    // vertical mesa wall closing the front gap (keeps the shelf from floating)
    const cliff = bbox(5.9, 1.35, 0.4, 0.08, std({
      color: 0x9d9079, map: TX.cairn, roughness: 0.98, metalness: 0.02, envMapIntensity: 0.2
    }));
    cliff.position.set(-0.25, 0.94, -1.14);
    cliff.rotation.x = -0.03;
    ledge.add(cliff);
    // rough rock shells breaking the wall into ribs so it reads as bedrock, not concrete
    for (let i = 0; i < 9; i++) {
      const sh = heroRock(820 + i, 0.34 + U.hash2(i, 1, 6) * 0.22, 0.42 + U.hash2(i, 2, 6) * 0.24, 0.14, rock, 0);
      sh.position.set(-2.8 + i * 0.68, 0.44 + U.hash2(i, 3, 6) * 0.3, -1.3);
      sh.rotation.set(0.1 + U.hash2(i, 4, 6) * 0.4, U.hash2(i, 4, 6) * 0.8, 0.08);
      ledge.add(sh);
    }
    // a weathered cap stone overhanging the wall, so the shelf edge is not perfectly straight
    for (let i = 0; i < 6; i++) {
      const cap = heroRock(840 + i, 0.5, 0.18, 0.34, rock, 0);
      cap.position.set(-2.9 + i * 1.05, 1.74, -1.76 + U.hash2(i, 2, 7) * 0.06);
      cap.rotation.y = U.hash2(i, 3, 7) * 1.4;
      ledge.add(cap);
    }
    // talus at the foot of the wall, natural transition
    for (let i = 0; i < 8; i++) {
      const t = heroRock(830 + i, 0.26 + U.hash2(i, 1, 5) * 0.22, 0.1 + U.hash2(i, 2, 5) * 0.1, 0.2, rock, 0);
      t.position.set(-3.1 + i * 0.86, 0.08, -1.45 + U.hash2(i, 3, 5) * 0.08);
      t.rotation.y = U.hash2(i, 4, 5) * TAU;
      ledge.add(t);
    }
    // a few chipped blocks along the base of the wall
    for (let i = 0; i < 5; i++) {
      const chip = heroRock(790 + i, 0.3 + U.hash2(i, 6, 2) * 0.25, 0.22, 0.22, rock, 0);
      chip.position.set(-2.7 + i * 1.2, 0.18, -1.95 + U.hash2(i, 7, 2) * 0.15);
      ledge.add(chip);
    }
    // vertical striations on the outer face: thin rock fins
    for (let i = 0; i < 7; i++) {
      const fin = heroRock(806 + i, 0.2 + U.hash2(i, 1, 7) * 0.25, 0.7 + U.hash2(i, 2, 7) * 0.5, 0.12, rock, 0);
      const fx = -2.6 + i * 0.85;
      fin.position.set(fx, 0.9, 1.85 + U.hash2(i, 3, 7) * 0.2);
      fin.rotation.y = 0.2 + U.hash2(i, 4, 7) * 0.3;
      ledge.add(fin);
    }
    // flat standing surface on top (a cut shelf reads deliberate)
    const shelf = bbox(6.0, 0.24, 2.7, 0.06, std({
      color: 0xa79c88, map: TX.cairn, roughness: 0.95, metalness: 0.02, envMapIntensity: 0.24
    }));
    shelf.position.set(-0.25, 1.7, 0.1);
    shelf.rotation.y = 0.03;
    ledge.add(shelf);
    // second tier where the bench sits
    const shelf2 = bbox(2.6, 0.2, 2.3, 0.05, std({
      color: 0xa1957f, map: TX.cairn, roughness: 0.97, metalness: 0.02, envMapIntensity: 0.2
    }));
    shelf2.position.set(-2.5, 1.96, 0.1);
    shelf2.rotation.y = -0.12;
    ledge.add(shelf2);
    // low retaining rocks along the back so the shelf edge isn't a clean box
    for (let i = 0; i < 8; i++) {
      const blk = heroRock(880 + i, 0.44, 0.22, 0.3, rock, 0);
      blk.position.set(-3.1 + i * 0.86, 0.1 + U.hash2(i, 1, 8) * 0.08, 1.66 + U.hash2(i, 2, 8) * 0.2);
      blk.rotation.set(0, U.hash2(i, 3, 8) * TAU, 0);
      ledge.add(blk);
    }
    // stone steps up from the pad side
    for (let i = 0; i < 3; i++) {
      const st = heroRock(835 + i, 0.55, 0.18, 0.4, rock, 0);
      st.rotation.y = 0.2;
      st.position.set(2.3 - i * 0.36, 0.22 + i * 0.52, -0.9 + i * 0.1);
      ledge.add(st);
    }
    // corner outcrops tie the cut wall into the natural bedrock (kept clear of the painted face)
    [[-4.1, 0, -1.35, 1.0], [3.35, 0, -1.4, 0.85], [-4.2, 0, 1.4, 0.9]].forEach((b, i) => {
      const r = heroRock(845 + i, b[3] * 1.2, b[3] * 0.95, b[3], rock, 1);
      r.position.set(b[0], b[3] * 0.4, b[2]);
      r.rotation.set(0.1 * i, i * 0.9, 0.05);
      ledge.add(r);
    });

    // broken boulders spilling off the edge toward the crater
    [[-4.4, 0.5, 1.0], [-3.9, -2.4, 0.85], [-5.2, -1.0, 0.7], [-2.6, 2.6, 0.65]].forEach((b, i) => {
      const r = heroRock(810 + i, b[2] * 1.2, b[2] * 0.7, b[2], i % 2 ? M.rock : rock, 1);
      r.position.set(b[0], MG.world.heightAt(wx + b[0], wz + b[1]) - root.position.y + b[2] * 0.25, b[1]);
      r.rotation.y = i * 1.2;
      ledge.add(r);
    });

    /* ---- the painted lunar-horizon line on the outer rock face ---- */
    // A single orange horizontal band across the front cliff face, worn.
    const faceZ = -1.52;
    const bandMat = std({
      color: 0xff8a4a, map: TX.chippedOrange, roughness: 0.7, metalness: 0.05,
      emissive: 0x3a0e00, emissiveIntensity: 0.5, envMapIntensity: 0.3
    });
    const band = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.12), bandMat);
    band.position.set(-0.25, 1.26, -1.36);
    band.rotation.set(0, 0, 0);
    // conform plane to the face normal roughly (face is mostly -Z with a slight tilt)
    band.rotation.set(0.03, PI, 0);
    ledge.add(band);
    // a second shorter band returning around the corner (reads as painted by hand)
    const band2 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.1), bandMat);
    band2.position.set(-3.32, 1.22, -1.2);
    band2.rotation.y = PI / 2;
    ledge.add(band2);
    // paint run drips below the line
    for (let i = 0; i < 14; i++) {
      const x = -2.95 + (i / 14) * 4.55 + U.hash2(i, 2, 9) * 0.1;
      const len = 0.06 + U.hash2(i, 4, 9) * 0.2;
      const drip = new THREE.Mesh(new THREE.PlaneGeometry(0.018, len), bandMat);
      drip.position.set(x, 1.18 - len / 2, -1.358);
      drip.rotation.y = PI;

      ledge.add(drip);
    }
    // small stencil tick labels on the line
    const lbl = label('月平线  /  LUNAR HORIZON', { height: 0.12, color: '#f0e6d2', letterSpacing: 0.1, opacity: 0.8 });
    lbl.position.set(-0.6, 1.42, faceZ - 0.02);
    lbl.rotation.y = PI;

    ledge.add(lbl);
    const tickL = label('0°', { height: 0.16, color: '#ffcf9a', letterSpacing: 0.06 });
    tickL.position.set(-2.9, 1.26, -1.355);
    tickL.rotation.y = PI;

    ledge.add(tickL);

    /* ---- rusted railing along the rim edge ---- */
    // railing in two runs with a broken gap in the middle
    const railA = K.railing(2.0, 0.92);
    railA.position.set(-1.6, 1.84, -1.6);
    railA.traverse((o) => { if (o.isMesh) o.material = rust; });
    ledge.add(railA);
    const railB = K.railing(2.3, 0.92);
    railB.position.set(1.25, 1.84, -1.6);
    railB.rotation.z = 0.01;
    railB.traverse((o) => { if (o.isMesh) o.material = rust; });
    ledge.add(railB);
    // fallen rail segment leaning against the ledge — the gap reads as damage
    const fallenRail = K.railing(1.5, 0.9);
    fallenRail.position.set(2.1, 1.82, -1.25);
    fallenRail.rotation.set(0.9, 0.3, 0.5);
    fallenRail.traverse((o) => { if (o.isMesh) o.material = rust; });
    ledge.add(fallenRail);
    // short return rail on the left corner
    const railC = K.railing(1.8, 0.92);
    railC.position.set(-3.0, 1.84, -1.42);
    railC.rotation.y = PI / 2;
    railC.traverse((o) => { if (o.isMesh) o.material = rust; });
    ledge.add(railC);
    // posts sunk into the rock — beefier, with base plates
    for (let i = 0; i <= 4; i++) {
      const x = -2.95 + i * 1.27;
      add(ledge, box(0.18, 0.06, 0.18, rust), x, 1.86, -1.6);
      if (i % 2 === 0) add(ledge, box(0.22, 0.04, 0.22, dark), x, 1.83, -1.6);
    }

    /* ---- old antenna base converted into a viewpoint ---- */
    const tower = groupAt(root, 2.0, 0, 0.9);
    // concrete-ish footing
    const foot = cyl(1.0, 1.15, 0.4, std({
      color: 0x8b8273, map: K.tex.panels, roughness: 0.92, metalness: 0.04, envMapIntensity: 0.25
    }), 8);
    foot.position.y = 0.05;
    foot.rotation.y = 0.39;
    tower.add(foot);
    // tapered lattice mast, truncated
    const H = 2.7;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + PI / 6;
      const bx = Math.cos(a) * 0.8, bz = Math.sin(a) * 0.8;
      const tx = Math.cos(a) * 0.38, tz = Math.sin(a) * 0.38;
      rod(tower, bx, 0.25, bz, tx, H, tz, 0.055, rust, 6);
    }
    for (let k = 1; k <= 4; k++) {
      const t = k / 5;
      const y = 0.25 + (H - 0.25) * t;
      const r = 0.8 + (0.38 - 0.8) * t;
      for (let i = 0; i < 3; i++) {
        const a0 = (i / 3) * TAU + PI / 6, a1 = ((i + 1) / 3) * TAU + PI / 6;
        rod(tower, Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r, 0.018, rust, 4);
        if (k < 4) rod(tower, Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r * 0.9, y + 0.95, Math.sin(a1) * r * 0.9, 0.014, K.mats.metalDark, 4);
      }
    }
    // the converted deck on top: wood-ish planks, railing all round, ladder
    const deck = groupAt(tower, 0, H + 0.1, 0);
    const deckPlate = cyl(1.02, 1.02, 0.12, std({
      color: 0x6b5b45, map: TX.foil, roughness: 0.85, metalness: 0.1, envMapIntensity: 0.3
    }), 16);
    deck.add(deckPlate);
    const deckRim = torusAt(deck, 1.0, 0.04, rust, 0, 0.02, 0, 'flat', 5, 32);
    const dr = K.railing(7.0, 0.98);
    // bend the railing into an incomplete circle: approximate with 6 short segments
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const seg = K.railing(1.35, 0.92);
      seg.position.set(Math.cos(a) * 0.84, 0.06, Math.sin(a) * 0.84);
      seg.rotation.y = a + PI / 2;
      seg.traverse((o) => { if (o.isMesh) o.material = rust; });
      deck.add(seg);
    }
    // ladder from the ledge to the deck
    const lad = K.ladder(H - 0.2, 0.46);
    lad.position.set(0.5, 0.8, 0.95);
    lad.rotation.y = -0.5;
    tower.add(lad);
    lad.traverse((o) => { if (o.isMesh) o.material = rust; });
    // observing kit on the deck: a fixed viewer on a post + small lamp
    const viewPole = cyl(0.04, 0.05, 0.9, dark, 8);
    viewPole.position.set(-0.2, 0.45, -0.3);
    deck.add(viewPole);
    const viewer = box(0.42, 0.22, 0.5, M.hullMetal);
    viewer.position.set(-0.2, 0.96, -0.3);
    viewer.rotation.y = 0.2;
    deck.add(viewer);
    const eye = cyl(0.085, 0.085, 0.06, M.glassDark, 12, 'z');
    eye.position.set(-0.2, 0.98, -0.05);
    eye.rotation.y = 0.2;
    deck.add(eye);
    // pennant pole on top of the deck
    const pole = cyl(0.03, 0.045, 3.0, K.mats.metal, 8);
    pole.position.set(0.55, 1.5, 0.35);
    deck.add(pole);
    const poleCap = K.sphere(0.06, K.mats.metalDark, 8, 6);
    poleCap.position.set(0.55, 3.0, 0.35);
    deck.add(poleCap);
    // faded pennant
    const pennant = makePennant(0.95, 0.5);
    pennant.position.set(0.55, 2.45, 0.35);
    pennant.rotation.z = -0.14;
    deck.add(pennant);
    noMerge(pennant.userData.cloth);
    anim.pennants.push(pennant.userData.cloth);
    // deck lamp (emissive)
    lamp(deck, -0.75, 1.15, 0.6, 0xffb26b, 0.07, 1.1);

    /* ---- flag / marker pole by the ledge ---- */
    const flagPole = groupAt(ledge, 3.0, 1.8, 0.3);
    const fp = cyl(0.028, 0.04, 2.9, std({ color: 0x8a8478, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.5 }), 8);
    fp.position.y = 1.45;
    flagPole.add(fp);
    const finial = K.sphere(0.05, M.orangePaint, 8, 6);
    finial.position.y = 2.92;
    flagPole.add(finial);
    const pennant2 = makePennant(0.95, 0.5);
    pennant2.position.set(0, 2.54, 0);
    pennant2.rotation.z = -0.12;
    flagPole.add(pennant2);
    noMerge(pennant2.userData.cloth);
    anim.pennants.push(pennant2.userData.cloth);
    // anchor rocks around the pole base
    for (let i = 0; i < 5; i++) {
      const r = heroRock(860 + i, 0.14, 0.1, 0.14, M.rock, 0);
      const a = (i / 5) * TAU;
      r.position.set(Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3);
      flagPole.add(r);
    }
    // small painted survey stripe on the pole base
    torusAt(flagPole, 0.06, 0.012, M.orangePaint, 0, 0.55, 0, 'flat', 4, 12);

    /* ---- bench-like rock seat ---- */
    const bench = groupAt(ledge, -2.3, 2.06, 0.55);
    bench.rotation.y = -0.08;
    // two flat slabs (cut stone), plus rough boulders as legs
    const seat = bbox(1.7, 0.16, 0.5, 0.04, std({
      color: 0x9e9380, map: TX.cairn, roughness: 0.96, metalness: 0.02, envMapIntensity: 0.2
    }));
    seat.position.set(0, 0.34, 0);
    bench.add(seat);
    const seatBack = bbox(1.7, 0.26, 0.1, 0.03, std({
      color: 0x968b78, map: TX.cairn, roughness: 0.96, metalness: 0.02
    }));
    seatBack.position.set(0, 0.56, -0.27);
    seatBack.rotation.x = -0.4;
    bench.add(seatBack);
    for (const sx of [-1, 1]) {
      const leg = heroRock(870 + sx, 0.24, 0.3, 0.26, rock, 0);
      leg.position.set(sx * 0.6, 0.16, 0);
      bench.add(leg);
    }
    // worn fabric pad (faded orange) on the seat
    const pad = bbox(0.85, 0.05, 0.4, 0.02, std({
      color: 0x9c5b3a, map: TX.pennant, roughness: 0.95, metalness: 0.02, envMapIntensity: 0.2
    }));
    pad.position.set(0.15, 0.44, 0.02);
    pad.rotation.y = 0.08;
    bench.add(pad);
    // a left-behind mug / thermos on the seat
    const thermos = cyl(0.055, 0.06, 0.22, M.cream, 10);
    thermos.position.set(0.62, 0.55, 0.02);
    bench.add(thermos);
    const tcap = cyl(0.05, 0.05, 0.04, rust, 10);
    tcap.position.set(0.62, 0.675, 0.02);
    bench.add(tcap);
    // a small data slate
    const slate = box(0.3, 0.02, 0.2, M.glassDark);
    slate.position.set(-0.5, 0.44, 0.06);
    slate.rotation.y = 0.4;
    bench.add(slate);

    /* ---- view plaque: a small plate pointing at the obelisk crater ---- */
    const viewPlaque = groupAt(ledge, 0.15, 1.82, -0.55);
    viewPlaque.rotation.y = 0;
    const vpPlate = bbox(0.9, 0.05, 0.5, 0.012, std({
      color: 0xb9ae98, map: TX.foil, roughness: 0.6, metalness: 0.35, envMapIntensity: 0.4
    }));
    vpPlate.position.y = 0.03;
    viewPlaque.add(vpPlate);
    const vpText = label(['观测方向 · THE OBELISK', '340°  ·  1.4 km'], { height: 0.045, color: '#2b2a22', letterSpacing: 0.06 });
    vpText.rotation.x = -PI / 2;
    vpText.position.set(0, 0.055, 0);
    viewPlaque.add(vpText);
    // orange arrow on the plate
    const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.06), bandMat);
    arrow.rotation.x = -PI / 2;
    arrow.position.set(0, 0.058, -0.14);
    viewPlaque.add(arrow);

    /* ---- survey marker stone + orange survey tape ---- */
    const mark = groupAt(root, 4.1, MG.world.heightAt(wx + 4.1, wz - 1.2) - root.position.y, -1.2);
    const cairn = new THREE.Group();
    mark.add(cairn);
    for (let i = 0; i < 4; i++) {
      const r = heroRock(880 + i, 0.34 - i * 0.045, 0.22 - i * 0.03, 0.3 - i * 0.04, rock, 0);
      r.position.set((i % 2 - 0.5) * 0.06, 0.12 + i * 0.24, (i % 2) * 0.05);
      r.rotation.y = i * 0.9;
      cairn.add(r);
    }
    const paintCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.06, 10), M.orangePaint);
    paintCap.position.y = 0.98;
    cairn.add(paintCap);
    const markerTxt = label('LM-04', { height: 0.08, color: '#2a231c', letterSpacing: 0.1 });
    markerTxt.position.set(0, 1.02, 0.02);
    markerTxt.rotation.x = -PI / 2.6;
    cairn.add(markerTxt);
    // tape from cairn to the rail
    const tapeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(4.1, MG.world.heightAt(wx + 4.1, wz - 1.2) - root.position.y + 0.95, -1.2),
      new THREE.Vector3(3.4, 0.9, -1.1),
      new THREE.Vector3(2.4, 0.55, -0.4)
    ]);
    const tape = new THREE.Mesh(new THREE.TubeGeometry(tapeCurve, 20, 0.012, 3, false), M.orangePaint);
    root.add(tape);

    /* ---- distant-view cue: a small survey scope aimed at the obelisk crater ---- */
    const scope = groupAt(ledge, 1.7, 1.84, -1.0);
    scope.rotation.y = -0.35;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      rod(scope, 0, 0.85, 0, Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36, 0.022, dark, 4);
    }
    const scopeTube = cyl(0.1, 0.12, 0.9, dark, 12, 'z');
    scopeTube.rotation.x = -0.18;
    scopeTube.position.y = 0.95;
    scope.add(scopeTube);
    const scopeHood = cyl(0.13, 0.13, 0.12, rust, 12, 'z');
    scopeHood.position.set(0, 0.99, -0.48);
    scopeHood.rotation.x = -0.18;
    scope.add(scopeHood);
    // orange sight line drawn on the rock pointing toward the crater
    const sight = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.03), bandMat);
    sight.position.set(0, 1.81, -1.6);
    sight.rotation.y = PI;

    sight.rotation.y = 0.0;
    ledge.add(sight);

    /* ---- site scatter ---- */
    scatterRocks(root, 0, 0, 61, 36, 5.6, 9.4, 0.14, 0.48, { mat: MATS.rock });
    // far ridge boulders to frame the vista
    [[-7.6, -4.4, 1.5], [-8.6, 2.6, 1.1], [5.8, 4.8, 0.9]].forEach((b, i) => {
      const r = heroRock(900 + i, b[2] * 1.25, b[2] * 0.8, b[2], M.rock, 1);
      r.position.set(b[0], MG.world.heightAt(wx + b[0], wz + b[1]) - root.position.y - b[2] * 0.2, b[1]);
      r.rotation.y = i * 1.4;
      root.add(r);
    });
    // boot-worn path from the pad edge up to the steps
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      pts.push({ x: 6.2 - t * 3.4 + Math.sin(t * 2) * 0.3, z: 3.4 - t * 2.2, a: 0 });
    }
    bootTrail(root, pts.map((p, i) => ({ x: (i % 2 ? 0.22 : -0.22) + p.x, z: p.z, a: -0.6 })), 0.58, 0.5);

    return root;
  }

  function makePennant(w, h) {
    h = h * 0.72;
    const g = new THREE.Group();
    const geo = new THREE.PlaneGeometry(w, h, 10, 4);
    geo.translate(w / 2, 0, 0);
    const p = geo.attributes.position;
    const base = [];
    for (let i = 0; i < p.count; i++) base.push(p.getX(i), p.getY(i));
    const mat = new THREE.MeshStandardMaterial({
      map: TX.pennant, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.02,
      envMapIntensity: 0.3, alphaTest: 0.02
    });
    if (K.envMap) mat.envMap = K.envMap;
    const cloth = new THREE.Mesh(geo, mat);
    cloth.castShadow = true;
    cloth.userData.base = base;
    g.add(cloth);
    // small grommet rings at the pole
    for (let i = 0; i < 2; i++) {
      const r = K.torus(0.03, 0.008, rustMat(), null, 4, 8);
      r.rotation.y = PI / 2;
      r.position.set(0, (i ? 0.35 : -0.35) * h, 0);
      g.add(r);
    }
    g.userData.cloth = cloth;
    return g;
  }
  let _rustMat = null;
  function rustMat() { return _rustMat || (_rustMat = K.mats.rust); }

  /* ================================================================== */
  /*  Distant beacon — a faint vertical light column + halo per site    */
  /* ================================================================== */
  function siteBeacon(parent, y0, color, height, haloSize) {
    const g = new THREE.Group();
    g.position.y = y0;
    noMerge(g);
    parent.add(g);
    // soft vertical glow: a stretched sprite always faces camera, reads as haze not a laser
    const tex = U.radialTexture(128, [
      [0, 'rgba(255,255,255,0.95)'], [0.18, 'rgba(255,255,255,0.42)'],
      [0.55, 'rgba(255,255,255,0.10)'], [1, 'rgba(255,255,255,0)']
    ], { srgb: true });
    const beamMat = new THREE.SpriteMaterial({
      map: tex, color: color, transparent: true, opacity: 0.4,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true
    });
    beamMat.toneMapped = false;
    const beam = new THREE.Sprite(beamMat);
    beam.scale.set(haloSize * 0.5, height * 0.9, 1);
    beam.position.y = height * 0.4;
    g.add(beam);
    // hot core near the source
    const coreMat = new THREE.SpriteMaterial({
      map: tex, color: color, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true
    });
    coreMat.toneMapped = false;
    const core = new THREE.Sprite(coreMat);
    core.scale.setScalar(haloSize * 0.36);
    core.position.y = height * 0.04;
    g.add(core);
    g.userData.halo = core;
    g.userData.beam = beam;
    return g;
  }

  /* ================================================================== */
  /*  System create()                                                   */
  /* ================================================================== */
  landmarks.create = function create(ctx) {
    K = MG.kit || {};
    MATS = K.mats || MG.kit.materials || {};
    if (K.init) K.init(ctx.renderer, ctx.scene);
    buildTextures();
    buildMaterials();
    buildSiteTextures();

    const group = new THREE.Group();
    group.name = 'landmarks';
    (ctx.group || ctx.scene).add(group);

    // reset registries (create may be called once per boot; safe for stage reloads)
    anim.pulses.length = 0; anim.leds.length = 0; anim.spins.length = 0;
    anim.sways.length = 0; anim.iceMats.length = 0; anim.vapor.length = 0;
    anim.pennants.length = 0;

    const q = MG.state.q || 'high';
    const sites = L.landmarks;
    const groupWreck = buildWreck(sites.wreck.x, sites.wreck.z);
    const groupProbe = buildProbe(sites.probe.x, sites.probe.z);
    const groupObs = buildObservatory(sites.observatory.x, sites.observatory.z);
    const groupLook = buildLookout(sites.lookout.x, sites.lookout.z);
    // merge static geometry per site: 4-6 draw calls each instead of hundreds
    mergeStatic(groupWreck);
    mergeStatic(groupProbe);
    mergeStatic(groupObs);
    mergeStatic(groupLook);
    group.add(groupWreck, groupProbe, groupObs, groupLook);

    // Distant vertical beacons (one per site) — subtle, color-coded.
    const bW = siteBeacon(groupWreck, 4.2, 0xff9a5c, 5.4, 3.0);
    bW.position.x = 0; bW.position.z = 0;
    const bP = siteBeacon(groupProbe, 8.9, 0x8fe9ff, 6.0, 4.5);
    bP.position.x = 0; bP.position.z = 0;
    const bO = siteBeacon(groupObs, 7.6, 0xffc489, 6.0, 3.6);
    bO.position.x = -1.2; bO.position.z = 1.5;
    const bL = siteBeacon(groupLook, 9.6, 0xffb46b, 6.0, 3.4);
    bL.position.x = 1.5; bL.position.z = 1.2;

    // Slow beacon pulse registry for the columns.
    anim.siteBeams = [
      { g: bW, base: 0.3, speed: 0.55, phase: 0.0 },
      { g: bP, base: 0.28, speed: 0.4, phase: 1.7 },
      { g: bO, base: 0.3, speed: 0.5, phase: 3.1 },
      { g: bL, base: 0.26, speed: 0.45, phase: 4.7 }
    ];
    anim.siteBeams.forEach((b) => {
      b.g.traverse((o) => {
        if (o.isMesh && o.material && o.material.blending === THREE.AdditiveBlending) {
          if (!b.mats) b.mats = [];
          b.mats.push(o.material);
        }
      });
    });

    // Contact-shadow blobs under the big hull pieces? The sun does the work; skip.

    /* ---- scannables ---- */
    const scannables = ctx.scannables || (ctx.scannables = []);
    const defs = [
      { id: 'wreck', label: '废弃探测车 · 未归队', focus: 1.7, p: sites.wreck },
      { id: 'probe', label: '低温钻探器 · 永夜区样本', focus: 4.6, p: sites.probe },
      { id: 'observatory', label: '太阳风观测站', focus: 3.4, p: sites.observatory },
      { id: 'lookout', label: '环形山瞭望点', focus: 3.2, p: sites.lookout }
    ];
    const positions = {};
    defs.forEach((d) => {
      const h = MG.world.heightAt(d.p.x, d.p.z);
      const pos = new THREE.Vector3(d.p.x, h + d.focus, d.p.z);
      positions[d.id] = pos;
      scannables.push({
        id: d.id, label: d.label, category: 'landmark',
        position: pos.clone(), radius: 14, focusY: d.focus, kind: '遗迹'
      });
    });

    /* ---- explore marking so the map/radar picks big sites up ---- */
    if (MG.explore) {
      Object.keys(sites).forEach((k) => MG.explore.mark(sites[k].x, sites[k].z, 4));
    }

    /* ---- update clock ---- */
    let time = 0;
    let slow = 0;
    let vaporAcc = 0;
    const vaporStep = q === 'low' ? 0.1 : 0.055;
    const beamV = new THREE.Vector3();

    const api = {
      group,
      sites: positions,
      beaconPositions: {
        wreck: groupWreck.localToWorld(new THREE.Vector3(0, 9.5, 0)),
        probe: groupProbe.localToWorld(new THREE.Vector3(0, 15.6, 0)),
        observatory: groupObs.localToWorld(new THREE.Vector3(-1.2, 12.9, 1.5)),
        lookout: groupLook.localToWorld(new THREE.Vector3(1.5, 14.5, 1.2))
      },
      update(dt, t) {
        time = t;
        slow += dt;
        const reduced = MG.env.reducedMotion;

        // beacons & pulses
        for (let i = 0; i < anim.pulses.length; i++) {
          const p = anim.pulses[i];
          if (p.userData.update) p.userData.update(t, 1);
        }
        // LEDs: blink patterns
        for (let i = 0; i < anim.leds.length; i++) {
          const l = anim.leds[i];
          const s = Math.sin(t * l.speed * 3.1 + l.phase);
          const k = s > 0.55 ? 1 : (s > 0.2 ? 0.35 : 0.08);
          l.gm.opacity = 0.12 + k * 0.8;
          if (l.mat) l.mat.opacity = 0.4 + k * 0.6;
          l.mat.transparent = true;
        }
        // rotating / oscillating parts
        for (let i = 0; i < anim.spins.length; i++) {
          const sp = anim.spins[i];
          if (sp.oscillate) {
            sp.obj.rotation[sp.axis] = sp.base + Math.sin(t * sp.speed) * sp.range;
          } else {
            sp.obj.rotation[sp.axis] += sp.speed * dt;
          }
        }
        // antenna sway (subtle)
        for (let i = 0; i < anim.sways.length; i++) {
          const sw = anim.sways[i];
          if (reduced) continue;
          sw.obj.rotation.z = sw.baseTilt + Math.sin(t * sw.speed + sw.phase) * 0.008;
          sw.obj.rotation.x = Math.cos(t * sw.speed * 0.8 + sw.phase) * sw.ax * 6;
        }
        // ice shimmer
        const shimmer = 0.6 + 0.4 * Math.sin(t * 0.55) * Math.sin(t * 0.23 + 1.2);
        for (let i = 0; i < anim.iceMats.length; i++) {
          const m = anim.iceMats[i];
          m.emissiveIntensity = (m === M.ice ? 0.14 : 0.12) * (0.5 + shimmer * 0.8);
        }
        // vapour / dust motes (throttled)
        vaporAcc += dt;
        if (vaporAcc >= vaporStep) {
          const step = vaporAcc;
          vaporAcc = 0;
          for (let v = 0; v < anim.vapor.length; v++) {
            const sys = anim.vapor[v];
            const pos = sys.pos;
            for (let i = 0; i < sys.count; i++) {
              const k = i * 3;
              pos[k + 1] += sys.speeds[i] * step;
              pos[k] += Math.sin(t * 0.5 + i) * sys.drift * step;
              pos[k + 2] += Math.cos(t * 0.42 + i * 1.3) * sys.drift * step;
              if (pos[k + 1] > sys.baseY + sys.height) {
                pos[k + 1] = sys.baseY + Math.random() * 0.2;
                pos[k] = sys.x + (Math.random() - 0.5) * sys.spread;
                pos[k + 2] = sys.z + (Math.random() - 0.5) * sys.spread;
              }
            }
            sys.points.geometry.attributes.position.needsUpdate = true;
          }
        }
        // pennants: cheap cloth flutter on vertices
        for (let i = 0; i < anim.pennants.length; i++) {
          const cloth = anim.pennants[i];
          const geo = cloth.geometry;
          const p = geo.attributes.position;
          const base = cloth.userData.base;
          for (let vi = 0; vi < p.count; vi++) {
            const bx = base[vi * 2], by = base[vi * 2 + 1];
            const k = bx / 1.3; // 0 at pole, 1 at tip
            const wave = Math.sin(t * 3.2 - bx * 4.5 + by * 2.2 + i) * 0.04 * k;
            p.setZ(vi, wave);
            p.setY(vi, by + Math.sin(t * 2.1 - bx * 2.0 + i * 0.7) * 0.035 * k - k * k * 0.04);
          }
          p.needsUpdate = true;
          geo.computeVertexNormals();
        }
        // distant beams breathe
        if (anim.siteBeams) {
          for (let i = 0; i < anim.siteBeams.length; i++) {
            const b = anim.siteBeams[i];
            const k = b.base * (0.55 + 0.3 * Math.sin(t * b.speed * 2 + b.phase));
            if (b.g.userData.beam) b.g.userData.beam.material.opacity = k * 0.42;
            if (b.g.userData.halo) b.g.userData.halo.material.opacity = 0.5 + 0.3 * Math.sin(t * b.speed * 2 + b.phase);
          }
        }
        // probe console screen flicker
        if (M.screenCold) M.screenCold.emissiveIntensity = 1.45 + 0.25 * Math.sin(t * 9.3) * Math.sin(t * 1.7);
      }
    };

    MG.log('landmarks · 4 sites · ' + ctx.scannables.length + ' scannables');
    return api;
  };
})();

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
  // Gentle hollow around relay A's approach (kept shallow so it is driveable).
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
  addSitePad(L.archive.x, L.archive.z, 5, 14, 0);
  Object.keys(L.landmarks).forEach((k) => addSitePad(L.landmarks[k].x, L.landmarks[k].z, 9, 30, 0));
  L.relays.forEach((r) => addSitePad(r.x, r.z, 10, 38, 0));
  // The obelisk stands on the crater floor: flatten only a small disc there so the
  // bowl itself stays intact (do NOT flatten the whole crater into a mesa).
  addSitePad(L.obelisk.x, L.obelisk.z, 6, 18, 0);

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
    // Broad rolling regolith. Real mare floors are nearly flat (2-5 deg), so keep the
    // macro relief gentle and the micro relief tiny — this is a driveable plain, not dunes.
    let h = (U.fbm(x * 0.0038 + 11.3, z * 0.0038 - 7.1, 3, 2.05, 0.5, SEED) - 0.5) * 4.2;
    h += (U.fbm(x * 0.011 - 3.4, z * 0.011 + 9.8, 2, 2.1, 0.45, SEED + 4) - 0.5) * 0.6;
    // fine undulation, kept under a wheel radius so the chassis never "climbs" noise
    h += (U.fbm(x * 0.05, z * 0.05, 2, 2.0, 0.5, SEED + 8) - 0.5) * 0.09;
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
        const floor = -c.depth * (1 - qw * qw * qw) * (0.9 + 0.1 * U.smoothstep(0.85, 1.0, qw));
        h += floor;
        // central mound for big craters
        if (c.r > 18) h += c.depth * 0.16 * Math.exp(-Math.pow(qw / 0.22, 2));
      } else {
        const t = U.saturate((qw - 1) / 0.85);
        const rimK = (1 - t) * (1 - t) * (1 - t);
        h += c.rim * rimK * (0.8 + 0.2 * U.noise2(x * 0.09, z * 0.09, c.seed + 7));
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
        const k = 1 - U.smootherstep(s.r, s.blend, d);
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

  /* Solid obstacles: capsules approximated as circles; used by rover collision. */
  const obstacles = [
    { x: 0, z: 0, r: 10.5, h: 12 },
    { x: -19, z: 6, r: 8.4, h: 10 },
    { x: 17, z: 9, r: 7.8, h: 9 },
    { x: 26, z: -7, r: 7.2, h: 8 },
    { x: 0, z: 17, r: 5.6, h: 6 },
    { x: 24, z: -23, r: 3.2, h: 14 },
    { x: -33, z: -4, r: 12, h: 4 },
    { x: -13, z: -30, r: 8.5, h: 6 },
    { x: 30, z: 24, r: 7, h: 5 },
    { x: 7.5, z: 6.5, r: 2.2, h: 4 }
  ];
  world.obstacles = obstacles;
  world.pushOut = function pushOut(pos, radius) {
    radius = radius || 0;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const dx = pos.x - o.x, dz = pos.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.r + radius;
      if (d < min && d > 0.0001) {
        const k = (min - d) / d;
        pos.x += dx * k;
        pos.z += dz * k;
      }
    }
    return pos;
  };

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

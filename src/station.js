/*
 * SELENE-Δ — 月面前哨 · station
 * The outpost on the flat pad (y = 6): central hub, habitat, lab, greenhouse, airlock,
 * solar farm, deep-space dish, landing pad + lander, cargo yard, archive kiosk.
 * Pad dressing: painted markings, hazard ring, stencils, runway lights, barriers,
 * floodlight cones, ribbed tunnels on pylons, sagging cables. One broken flicker light.
 * Built only from MG.kit primitives + procedural canvas textures.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const P = MG.CONFIG.palette;
  const L = MG.CONFIG.layout;
  const K = MG.kit;
  const PI = Math.PI;
  const TAU = Math.PI * 2;
  const PAD_Y = L.pad.y != null ? L.pad.y : 6;
  const DECK = PAD_Y + 0.455;
  // Local ground level for each site: terrain height, raised to the pad deck where the site stands on it.
  const GY = (x, z) => {
    const h = (MG.world && MG.world.heightAt) ? MG.world.heightAt(x, z) : PAD_Y;
    return (x * x + z * z) < 45.0 ? Math.max(h, PAD_Y + 0.455) : h;
  };

  const station = (MG.systems.station = {});

  station.create = function create(ctx) {
    const q = (MG.state && MG.state.q) || 'high';
    const QUAL = q === 'low' ? 0 : q === 'medium' ? 1 : q === 'ultra' ? 3 : 2;
    const seg = [20, 32, 48, 60][QUAL];
    const segS = [16, 24, 32, 40][QUAL];
    const mats = K.mats;
    const envMap = K.envMap || null;

    const root = new THREE.Group();
    root.name = 'station';
    if (ctx.group && ctx.group.parent) ctx.group.add(root);
    else if (ctx.group) { ctx.group.add(root); (ctx.scene || ctx.group).add(ctx.group); }
    else if (ctx.scene) ctx.scene.add(root);

    const anim = {
      radar: null, dishHead: null, dishTilt: null,
      beacons: [], growMat: null, growLight: null,
      airlockLight: null, airlockBeacon: null, cargoLight: null,
      hubWarm: null, screens: [], flickerSprites: []
    };
    const scannables = ctx.scannables;

    /* ================================================================ */
    /* Helpers                                                          */
    /* ================================================================ */
    function add(m, parent) { (parent || root).add(m); return m; }

    function meshAt(geo, mat, x, y, z, parent) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      (parent || root).add(m);
      return m;
    }

    function bx(w, h, d, bevel, mat, x, y, z, parent) {
      const m = K.bevelBox(w, h, d, bevel, mat);
      m.position.set(x, y, z);
      (parent || root).add(m);
      return m;
    }

    function cyl(rt, rb, h, mat, x, y, z, parent, segN, opts) {
      const m = K.cylinder(rt, rb, h, mat, segN || seg, opts || {});
      m.position.set(x, y, z);
      (parent || root).add(m);
      return m;
    }

    function tor(R, tube, mat, x, y, z, parent) {
      const m = K.torus(R, tube, mat, null, QUAL === 0 ? 4 : 5, QUAL === 0 ? 14 : (R > 5 ? 24 : 18));
      m.position.set(x, y, z);
      (parent || root).add(m);
      return m;
    }

    function strut(a, b, r, mat, s, parent) {
      const m = K.strut(a, b, r, mat, s || 6);
      (parent || root).add(m);
      return m;
    }

    // Text decal. Used flat (rotX) or vertical on a wall (yaw).
    function stencil(text, opts) {
      opts = opts || {};
      const t = U.textTexture(text, {
        font: opts.font || 'Chakra Petch', weight: opts.weight || 700, size: opts.size || 150,
        color: opts.color || '#ded9cb', letterSpacing: opts.ls == null ? 0.1 : opts.ls,
        padding: opts.padding == null ? 30 : opts.padding
      });
      const h = opts.height || 1.4, w = h * t.userData.aspect;
      const mat = new THREE.MeshStandardMaterial({
        map: t, transparent: true, roughness: 0.9, metalness: 0.0, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, opacity: opts.opacity == null ? 0.95 : opts.opacity
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.receiveShadow = true;
      m.renderOrder = 2;
      if (opts.flat) {
        m.geometry.rotateX(-PI / 2);
        m.rotation.y = opts.rot || 0;
        m.position.set(opts.x || 0, opts.y || DECK + 0.012, opts.z || 0);
      } else {
        m.rotation.y = opts.yaw || 0;
        m.position.set(opts.x || 0, opts.y || 0, opts.z || 0);
      }
      return m;
    }

    function boltRow(parent, count, radius, y, angle0, geoSize) {
      const geo = new THREE.CylinderGeometry(geoSize, geoSize, 0.045, 6);
      for (let i = 0; i < count; i++) {
        const a = angle0 + (i / count) * TAU;
        const b = new THREE.Mesh(geo, mats.metal);
        b.rotation.z = PI / 2;
        b.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
        parent.add(b);
      }
    }

    function hazardRing(R, y, h) {
      const m = K.cylinder(R, R, h || 0.16, mats.hazard, seg, { open: true });
      m.position.y = y;
      m.material.side = THREE.DoubleSide;
      root.add(m);
      return m;
    }

    /* ================================================================ */
    /* Procedural textures                                              */
    /* ================================================================ */
    const texDeck = (function () {
      const s = 1024;
      return U.drawCanvas(s, s, (g) => {
        const img = g.createImageData(s, s);
        for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
          // multi-scale lunar regolith: broad tonal drift + fine grain + sparse pebbles
          const n = U.fbm(x * 0.008, y * 0.008, 4, 2.1, 0.55, 21);
          const grain = U.fbm(x * 0.24, y * 0.24, 3, 2.3, 0.55, 31);
          const fine = U.noise2(x * 1.9, y * 1.9, 5) * 0.06;
          let v = 0.68 + n * 0.17 + (grain - 0.5) * 0.16 + fine;
          v = U.clamp(v, 0, 1);
          const i = (y * s + x) * 4;
          // warm grey regolith (#8e887c family)
          img.data[i] = Math.round(v * 214);
          img.data[i + 1] = Math.round(v * 204);
          img.data[i + 2] = Math.round(v * 186);
          img.data[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
        const rnd = U.rng(55);
        // micro craters / pits
        for (let i = 0; i < 260; i++) {
          const x = rnd() * s, y = rnd() * s, r = 2 + rnd() * rnd() * 26;
          const grd = g.createRadialGradient(x - r * 0.22, y - r * 0.22, 0, x, y, r);
          grd.addColorStop(0, 'rgba(58,54,46,0.42)');
          grd.addColorStop(0.62, 'rgba(96,90,78,0.18)');
          grd.addColorStop(1, 'rgba(190,182,164,0.0)');
          g.fillStyle = grd;
          g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
          // lit rim on the sun side
          g.strokeStyle = 'rgba(232,226,206,0.14)';
          g.lineWidth = 1.2;
          g.beginPath(); g.arc(x, y, r * 0.94, PI * 0.8, PI * 1.85); g.stroke();
        }
        // scattered pebbles
        for (let i = 0; i < 900; i++) {
          const x = rnd() * s, y = rnd() * s, r = 0.7 + rnd() * 2.4;
          g.fillStyle = rnd() > 0.5 ? 'rgba(70,66,58,0.5)' : 'rgba(214,206,188,0.34)';
          g.beginPath(); g.ellipse(x, y, r, r * (0.55 + rnd() * 0.6), rnd() * PI, 0, TAU); g.fill();
        }
        // dust drifts / compaction mottling
        for (let i = 0; i < 55; i++) {
          const x = rnd() * s, y = rnd() * s, r = 40 + rnd() * 220;
          const grd = g.createRadialGradient(x, y, 0, x, y, r);
          grd.addColorStop(0, rnd() > 0.5 ? 'rgba(186,177,156,0.14)' : 'rgba(74,69,60,0.12)');
          grd.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = grd;
          g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        }
        // faint compacted roller tracks (worn, irregular, not a grid)
        g.strokeStyle = 'rgba(58,54,47,0.20)';
        for (let i = 0; i < 16; i++) {
          const a0 = rnd() * TAU, rr = rnd() * s * 0.9;
          const x0 = s / 2 + Math.cos(a0) * rr, y0 = s / 2 + Math.sin(a0) * rr;
          const dir = rnd() * TAU, len = 120 + rnd() * 340;
          g.lineWidth = 3 + rnd() * 12;
          g.beginPath();
          g.moveTo(x0, y0);
          g.quadraticCurveTo(
            x0 + Math.cos(dir) * len * 0.5 + (rnd() - 0.5) * 40,
            y0 + Math.sin(dir) * len * 0.5 + (rnd() - 0.5) * 40,
            x0 + Math.cos(dir) * len, y0 + Math.sin(dir) * len
          );
          g.stroke();
        }
        // a couple of shallow service trenches cut into the regolith
        g.strokeStyle = 'rgba(46,43,38,0.5)';
        g.lineWidth = 5;
        g.setLineDash([42, 26]);
        g.beginPath(); g.arc(s / 2, s / 2, s * 0.215, 0, TAU); g.stroke();
        g.setLineDash([]);
      }, { srgb: true, repeat: [2.2, 2.2], aniso: 8 });
    })();

    const texWindowWarm = (function () {
      return U.drawCanvas(1024, 256, (g, w, h) => {
        g.fillStyle = '#0a0a0b'; g.fillRect(0, 0, w, h);
        const n = 26, gap = w / n;
        const rnd = U.rng(771);
        for (let i = 0; i < n; i++) {
          const x = i * gap + gap * 0.16, ww = gap * 0.68, y = 26, hh = h - 52;
          const lit = rnd() > 0.16;
          const grd = g.createLinearGradient(x, y, x + ww, y + hh);
          if (lit) {
            const k = rnd();
            const c0 = k > 0.3 ? 'rgba(255,214,160,0.98)' : 'rgba(190,246,236,0.9)';
            const c1 = k > 0.3 ? 'rgba(255,176,104,0.85)' : 'rgba(120,220,220,0.75)';
            grd.addColorStop(0, c0); grd.addColorStop(0.55, c1); grd.addColorStop(1, 'rgba(255,196,130,0.7)');
          } else {
            grd.addColorStop(0, 'rgba(30,36,44,0.95)'); grd.addColorStop(1, 'rgba(14,18,24,0.95)');
          }
          g.fillStyle = grd;
          g.fillRect(x, y, ww, hh);
          // interior silhouettes on some lit panes
          if (lit && rnd() > 0.45) {
            g.fillStyle = 'rgba(40,24,12,0.55)';
            g.fillRect(x + ww * 0.12, y + hh * 0.55, ww * 0.18, hh * 0.45);
            if (rnd() > 0.5) g.fillRect(x + ww * 0.62, y + hh * 0.66, ww * 0.16, hh * 0.34);
          }
          // mullions
          g.fillStyle = '#111317';
          g.fillRect(x - gap * 0.1, y - 4, ww + gap * 0.2, 5);
          g.fillRect(x - gap * 0.1, y + hh - 1, ww + gap * 0.2, 6);
          g.fillStyle = 'rgba(16,18,22,0.85)';
          g.fillRect(x + ww * 0.5 - 1.5, y, 3, hh);
        }
        // deck shadow band top/bottom
        g.fillStyle = 'rgba(8,10,13,0.9)';
        g.fillRect(0, 0, w, 22); g.fillRect(0, h - 22, w, 22);
      }, { srgb: true });
    })();

    const texWindowCool = (function () {
      return U.drawCanvas(1024, 256, (g, w, h) => {
        g.fillStyle = '#080b0c'; g.fillRect(0, 0, w, h);
        const n = 34, gap = w / n;
        const rnd = U.rng(1201);
        for (let i = 0; i < n; i++) {
          const x = i * gap + gap * 0.18, ww = gap * 0.64, y = 30, hh = h - 60;
          const lit = rnd() > 0.34;
          g.fillStyle = lit ? (rnd() > 0.3 ? 'rgba(160,242,232,0.85)' : 'rgba(220,245,238,0.8)') : 'rgba(16,20,25,0.95)';
          g.fillRect(x, y, ww, hh);
          g.fillStyle = 'rgba(9,11,14,0.9)';
          g.fillRect(x - gap * 0.09, y - 3, ww + gap * 0.18, 4);
          g.fillRect(x - gap * 0.09, y + hh, ww + gap * 0.18, 4);
        }
        g.fillStyle = 'rgba(8,10,13,0.92)';
        g.fillRect(0, 0, w, 24); g.fillRect(0, h - 24, w, 24);
      }, { srgb: true });
    })();

    const texContainer = U.drawCanvas(512, 256, (g, w, h) => {
      g.fillStyle = '#b9b2a0'; g.fillRect(0, 0, w, h);
      // corrugation
      for (let x = 6; x < w; x += 22) {
        g.fillStyle = 'rgba(70,66,58,0.22)';
        g.fillRect(x, 0, 5, h);
        g.fillStyle = 'rgba(255,252,240,0.30)';
        g.fillRect(x + 7, 0, 3, h);
      }
      // grime bottom
      const grd = g.createLinearGradient(0, h * 0.55, 0, h);
      grd.addColorStop(0, 'rgba(70,62,50,0)'); grd.addColorStop(1, 'rgba(70,62,50,0.45)');
      g.fillStyle = grd; g.fillRect(0, h * 0.55, w, h * 0.45);
      // orange band + stencils
      g.fillStyle = '#ff6a2b'; g.fillRect(0, 44, w, 12);
      g.fillStyle = 'rgba(22,24,28,0.72)';
      g.font = '700 44px "Chakra Petch", "Noto Sans SC", sans-serif';
      g.fillText('SELENE-Δ', 30, 118);
      g.font = '600 30px "Noto Sans SC", sans-serif';
      g.fillText('云速科技 · CARGO 07', 30, 168);
      g.font = '600 22px "Chakra Petch", monospace';
      g.fillText('业务微信 chy455483500', 30, 212);
      // door seam
      g.fillStyle = 'rgba(30,30,32,0.8)'; g.fillRect(w * 0.76, 60, 3, h - 96);
      g.fillStyle = 'rgba(60,58,52,0.9)'; g.fillRect(w * 0.80, 100, 10, 36);
    }, { srgb: true });

    // Painted pad markings (transparent overlay), world-mapped 92 x 92 m.
    const PAD_SPAN = 92;
    const texMarks = (function () {
      const S = 2048;
      const k = S / PAD_SPAN;
      const wx = (x) => (x + PAD_SPAN / 2) * k;
      const wz = (z) => (z + PAD_SPAN / 2) * k;
      return U.drawCanvas(S, S, (g) => {
        g.clearRect(0, 0, S, S);
        g.lineCap = 'butt';
        // painted hazard ring near rim
        (function () {
          const r0 = 44.7 * k, r1 = 43.75 * k;
          g.save();
          g.beginPath();
          g.arc(S / 2, S / 2, r0, 0, TAU);
          g.arc(S / 2, S / 2, r1, 0, TAU, true);
          g.clip();
          g.fillStyle = '#171a1e'; g.fillRect(0, 0, S, S);
          g.strokeStyle = '#ff6a2b'; g.lineWidth = 9;
          for (let i = -S; i < S * 2; i += 46) {
            g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke();
          }
          g.restore();
          g.strokeStyle = 'rgba(20,22,25,0.6)'; g.lineWidth = 3;
          g.beginPath(); g.arc(S / 2, S / 2, r0, 0, TAU); g.stroke();
          g.beginPath(); g.arc(S / 2, S / 2, r1, 0, TAU); g.stroke();
        })();
        // inner painted rim line (worn)
        g.strokeStyle = 'rgba(226,222,210,0.30)';
        g.lineWidth = 2.5;
        g.beginPath(); g.arc(S / 2, S / 2, 42.2 * k, 0, TAU); g.stroke();
        // dashed guide circle (module service ring), worn
        g.strokeStyle = 'rgba(224,219,206,0.20)';
        g.lineWidth = 2;
        for (let i = 0; i < 60; i++) {
          if (i % 5 === 0) continue;
          const a0 = (i / 60) * TAU, a1 = a0 + TAU / 90;
          g.beginPath(); g.arc(S / 2, S / 2, 31.5 * k, a0, a1); g.stroke();
        }
        // cardinal cross arms to the pad edge
        g.strokeStyle = 'rgba(226,222,210,0.22)';
        g.lineWidth = 5;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + PI / 4;
          g.beginPath();
          g.moveTo(S / 2 + Math.cos(a) * 28 * k, S / 2 + Math.sin(a) * 28 * k);
          g.lineTo(S / 2 + Math.cos(a) * 42 * k, S / 2 + Math.sin(a) * 42 * k);
          g.stroke();
        }
        // landing zone: double ring + cross
        const lx = wx(L.landing.x), lz = wz(L.landing.z), lr = 11.6 * k;
        g.strokeStyle = 'rgba(255,178,107,0.62)';
        g.lineWidth = 8;
        g.beginPath(); g.arc(lx, lz, lr, 0, TAU); g.stroke();
        g.lineWidth = 2.5;
        g.beginPath(); g.arc(lx, lz, lr - 1.5 * k, 0, TAU); g.stroke();
        g.beginPath(); g.arc(lx, lz, lr + 1.4 * k, 0.4, 2.6); g.stroke();
        g.beginPath(); g.arc(lx, lz, lr + 1.4 * k, 3.6, 5.9); g.stroke();
        g.lineWidth = 8;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU;
          g.beginPath();
          g.moveTo(lx + Math.cos(a) * (lr - 2.9 * k), lz + Math.sin(a) * (lr - 2.9 * k));
          g.lineTo(lx + Math.cos(a) * (lr - 0.6 * k), lz + Math.sin(a) * (lr - 0.6 * k));
          g.stroke();
        }
        // cargo yard box
        const cx = wx(L.cargo.x), cz = wz(L.cargo.z);
        g.strokeStyle = 'rgba(226,222,210,0.26)';
        g.lineWidth = 3;
        g.setLineDash([26, 18]);
        g.strokeRect(cx - 10 * k, cz - 8.5 * k, 20 * k, 17 * k);
        g.setLineDash([]);
        // solar field box (thin, service walkway)
        const sx = wx(L.solar.x), sz = wz(L.solar.z);
        g.strokeStyle = 'rgba(226,222,210,0.16)';
        g.lineWidth = 2.5;
        g.setLineDash([18, 22]);
        g.strokeRect(sx - 10.5 * k, sz - 8.4 * k, 21 * k, 16.8 * k);
        g.setLineDash([]);
        // walkway from hub to archive / lab: pale path
        g.strokeStyle = 'rgba(230,226,215,0.22)';
        g.lineWidth = 3.4 * k;
        g.beginPath(); g.moveTo(wx(4), wz(3)); g.lineTo(wx(8.4), wz(7.4)); g.lineTo(wx(16.5), wz(9)); g.stroke();
        g.beginPath(); g.moveTo(wx(-6), wz(2)); g.lineTo(wx(-12), wz(4.8)); g.lineTo(wx(-18.6), wz(5.8)); g.stroke();
        // runway approach chevrons south of hub
        g.strokeStyle = 'rgba(255,178,107,0.55)';
        g.lineWidth = 9;
        for (let i = 0; i < 3; i++) {
          const zz = wz(22 + i * 4.2);
          g.beginPath(); g.moveTo(wx(-3.2), zz - 2.1 * k); g.lineTo(wx(0), zz); g.lineTo(wx(3.2), zz - 2.1 * k); g.stroke();
        }
        // scattered paint chips
        const rnd = U.rng(808);
        g.fillStyle = 'rgba(200,195,182,0.07)';
        for (let i = 0; i < 90; i++) {
          g.beginPath(); g.arc(rnd() * S, rnd() * S, 1 + rnd() * 7, 0, TAU); g.fill();
        }
      }, { srgb: true, aniso: 8 });
    })();

    // Central painted crest.
    const texLogo = U.drawCanvas(1024, 1024, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      // outer hexagon
      g.strokeStyle = '#ff6a2b'; g.lineWidth = 26;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + PI / 6;
        const x = cx + Math.cos(a) * 430, y = cy + Math.sin(a) * 430;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.stroke();
      // ring
      g.strokeStyle = 'rgba(232,228,216,0.85)'; g.lineWidth = 10;
      g.beginPath(); g.arc(cx, cy, 330, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(232,228,216,0.35)'; g.lineWidth = 4;
      g.beginPath(); g.arc(cx, cy, 285, 0, TAU); g.stroke();
      // big delta
      g.strokeStyle = '#ff6a2b'; g.lineWidth = 40; g.lineJoin = 'miter';
      g.beginPath(); g.moveTo(cx - 130, cy + 116); g.lineTo(cx, cy - 140); g.lineTo(cx + 130, cy + 116); g.closePath(); g.stroke();
      g.fillStyle = 'rgba(232,228,216,0.92)';
      g.font = '700 96px "Chakra Petch", sans-serif';
      g.textAlign = 'center';
      g.fillText('SELENE-Δ', cx, cy + 300);
      g.font = '600 58px "Noto Sans SC", sans-serif';
      g.fillText('静 海 前 哨', cx, cy - 268);
      g.font = '500 34px "Chakra Petch", monospace';
      g.fillStyle = 'rgba(255,178,107,0.9)';
      g.fillText('云速科技 · 业务微信 chy455483500', cx, cy + 366);
    }, { srgb: true, aniso: 8 });

    const paintMat = (map, opacity) => new THREE.MeshStandardMaterial({
      map, transparent: true, opacity: opacity == null ? 1 : opacity, roughness: 0.92, metalness: 0.0,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, color: 0xffffff
    });

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: texDeck, roughness: 0.98, metalness: 0.01,
      envMap, envMapIntensity: 0.35
    });

    const winWarmMat = new THREE.MeshStandardMaterial({
      color: 0x8f8a80, map: texWindowWarm, emissive: 0xffd2a0, emissiveMap: texWindowWarm,
      emissiveIntensity: 1.35, roughness: 0.35, metalness: 0.1,
      envMap, envMapIntensity: 0.6
    });
    const winCoolMat = new THREE.MeshStandardMaterial({
      color: 0x76797c, map: texWindowCool, emissive: 0x9ff1e6, emissiveMap: texWindowCool,
      emissiveIntensity: 1.15, roughness: 0.32, metalness: 0.1,
      envMap, envMapIntensity: 0.7
    });
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xffffff, emissiveMap: K.tex.gridScreen,
      emissiveIntensity: 1.25, roughness: 0.25, metalness: 0.2
    });
    const growMat = new THREE.MeshStandardMaterial({
      color: 0x1a050f, emissive: 0xff5ad6, emissiveIntensity: 2.1, roughness: 0.3, metalness: 0.1
    });
    anim.growMat = growMat;
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x5c7a3f, roughness: 0.86, metalness: 0.02 });
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x354a27, roughness: 0.9, metalness: 0.02 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x2a241e, roughness: 0.98, metalness: 0.0 });
    const containerMat = new THREE.MeshStandardMaterial({
      color: 0xd6cfbd, map: texContainer, roughness: 0.72, metalness: 0.12,
      envMap, envMapIntensity: 0.5
    });
    const padPaintMat = paintMat(texMarks, 0.96);
    const logoMat = paintMat(texLogo, 0.96);

    /* ================================================================ */
    /* Pad deck                                                         */
    /* ================================================================ */
    (function buildPad() {
      const deck = new THREE.Mesh(new THREE.CircleGeometry(46.2, seg * 2), deckMat);
      deck.rotation.x = -PI / 2;
      deck.position.y = PAD_Y + 0.455;
      deck.receiveShadow = true;
      root.add(deck);
      // ragged overrun edge: a low regolith fringe lofted out of the deck,
      // irregular in radius and not perfectly circular, feathering into the terrain.
      (function overrunEdge() {
        const R0 = 45.9, rFracs = [1.0, 1.06, 1.14];
        const segN = QUAL === 0 ? 64 : 128;
        const pos = [], uv = [], idx = [];
        const phaseA = U.rng(83);
        const bumps = [];
        for (let i = 0; i < 7; i++) bumps.push({ a: phaseA() * TAU, w: 0.1 + phaseA() * 0.4, amp: 0.035 + phaseA() * 0.05 });
        function radAt(a, f) {
          let r = 1;
          for (const b of bumps) r += Math.sin((a - b.a) * 3) * b.amp * Math.exp(-Math.pow((U.angleDelta(a, b.a)) / b.w, 2));
          r += U.noise2(Math.cos(a) * 2.3 + 3, Math.sin(a) * 2.3 - 1, 5) * 0.045;
          return R0 * f * r;
        }
        for (let fi = 0; fi < rFracs.length; fi++) {
          const f = rFracs[fi];
          for (let i = 0; i <= segN; i++) {
            const a = (i / segN) * TAU;
            const r = radAt(a, f);
            const y = PAD_Y + 0.45 * (1 - (f - 1) / 0.16) - 0.02;
            pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
            uv.push(i / segN * 12, (f - 1) / 0.16);
          }
        }
        for (let fi = 0; fi < rFracs.length - 1; fi++) {
          for (let i = 0; i < segN; i++) {
            const a0 = fi * (segN + 1) + i, b0 = a0 + 1;
            const c0 = (fi + 1) * (segN + 1) + i, d0 = c0 + 1;
            idx.push(a0, c0, b0, b0, c0, d0);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({
          color: 0xffffff, map: texDeck, roughness: 1.0, metalness: 0.0,
          side: THREE.DoubleSide, envMapIntensity: 0.2
        });
        const m = new THREE.Mesh(geo, mat);
        m.receiveShadow = true;
        root.add(m);
      })();

      // dust drift mounds against the edge barrier (low, regolith-toned, feathered)
      const driftMat = new THREE.MeshStandardMaterial({
        color: 0x9c9487, roughness: 1.0, metalness: 0.0, transparent: true, opacity: 0.62,
        depthWrite: false, side: THREE.DoubleSide
      });
      const driftGeo = new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, PI * 0.5);
      const rndD = U.rng(1517);
      for (let i = 0; i < 18; i++) {
        const a = rndD() * TAU;
        const rr = 42.5 + rndD() * 3.8;
        const d2 = new THREE.Mesh(driftGeo, driftMat);
        d2.position.set(Math.cos(a) * rr, PAD_Y + 0.3, Math.sin(a) * rr);
        d2.scale.set(1.4 + rndD() * 2.8, 0.1 + rndD() * 0.16, 1.4 + rndD() * 2.8);
        d2.rotation.y = rndD() * TAU;
        d2.castShadow = false; d2.receiveShadow = true;
        d2.renderOrder = 1;
        root.add(d2);
      }
      // a handful of small boulders overrunning the rim
      for (let i = 0; i < 26; i++) {
        const a = rndD() * TAU, rr = 44.5 + rndD() * 6.5;
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25 + rndD() * 0.75, 1), mats.rock);
        rock.position.set(Math.cos(a) * rr, PAD_Y + 0.35, Math.sin(a) * rr);
        rock.rotation.set(rndD() * TAU, rndD() * TAU, rndD() * TAU);
        rock.scale.y = 0.55;
        rock.castShadow = true; rock.receiveShadow = true;
        root.add(rock);
      }
      // painted overlay
      const marks = new THREE.Mesh(new THREE.PlaneGeometry(PAD_SPAN, PAD_SPAN), padPaintMat);
      marks.rotation.x = -PI / 2;
      marks.position.y = DECK + 0.004;
      marks.receiveShadow = true;
      marks.renderOrder = 1;
      root.add(marks);
      // central crest on the open plaza south-west of the hub
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 12.5), logoMat);
      logo.rotation.x = -PI / 2;
      logo.rotation.y = 0;
      logo.position.set(24.5, DECK + 0.008, -4.2);
      logo.receiveShadow = true;
      logo.renderOrder = 2;
      root.add(logo);
      // pad utility detail: trench drains, hatch covers, tyre arcs
      (function padDetail() {
        const rnd = U.rng(931);
        // radial trench drains along service arms
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + PI / 8;
          const r0 = 13.2, r1 = 40.2;
          const len = r1 - r0;
          const trench = K.bevelBox(0.7, 0.05, len, 0.02, mats.graphiteMatte);
          trench.position.set(Math.cos(a) * (r0 + len / 2), DECK + 0.005, Math.sin(a) * (r0 + len / 2));
          trench.rotation.y = -a + PI / 2;
          trench.rotation.y = -a;
          trench.receiveShadow = true;
          root.add(trench);
          // grate slats down the trench
          for (let k = 0; k < 10; k++) {
            const t = (k + 0.5) / 10;
            const sl = K.bevelBox(0.62, 0.03, 0.09, 0.01, mats.metalDark);
            sl.position.set(Math.cos(a) * (r0 + t * len), DECK + 0.03, Math.sin(a) * (r0 + t * len));
            sl.rotation.y = -a;
            root.add(sl);
          }
        }
        // service hatch covers scattered on the plaza
        for (let i = 0; i < 9; i++) {
          const a = rnd() * TAU, r = 14 + rnd() * 26;
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          if (Math.hypot(x, z) < 13) continue;
          const cover = K.bevelBox(1.4, 0.07, 1.4, 0.04, mats.metalDark);
          cover.position.set(x, DECK + 0.03, z);
          cover.rotation.y = a;
          root.add(cover);
          const frame2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.03, 1.6), mats.graphite);
          frame2.position.set(x, DECK + 0.015, z);
          frame2.rotation.y = a;
          root.add(frame2);
          const lbl = stencil('Δ', { flat: true, x, z, y: DECK + 0.075, height: 0.42, size: 130, color: '#a9a396', rot: a, opacity: 0.7 });
          root.add(lbl);
        }
        // faint tyre arcs looping the hub
        for (let i = 0; i < 5; i++) {
          const r = 15 + i * 4.6;
          const arc0 = rnd() * TAU;
          const arcLen = 0.5 + rnd() * 1.2;
          const s2 = K.torus(r, 0.045, mats.graphiteMatte, arcLen, 4, 30);
          s2.rotation.x = PI / 2;
          s2.rotation.z = arc0;
          s2.position.y = DECK + 0.008;
          s2.material = new THREE.MeshStandardMaterial({ color: 0x5a554c, roughness: 0.95, transparent: true, opacity: 0.22, depthWrite: false });
          root.add(s2);
        }
        // cable ducts along the walkway lines
        const duct = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 22), mats.metalDark);
        duct.position.set(11.8, DECK + 0.07, 0);
        duct.rotation.y = -0.6;
        root.add(duct);
        const duct2 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 16), mats.metalDark);
        duct2.position.set(-10.6, DECK + 0.07, 2.0);
        duct2.rotation.y = 0.4;
        root.add(duct2);
      })();

      // crisp painted stencils
      const st = [
        ['云速科技 · YUNSU TECH', { x: 0, z: 37.2, height: 3.0, size: 180, color: '#dcd7c9', ls: 0.2, rot: 0, opacity: 0.8 }],
        ['业务微信 chy455483500', { x: 1.6, z: 29.4, height: 1.25, size: 140, color: '#ffcf9a', rot: 0, font: 'Noto Sans SC', opacity: 0.88 }],
        ['BAY 07', { x: 24.6, z: -16.0, height: 2.4, size: 170, color: '#ffb26b', rot: -0.35, opacity: 0.85 }],
        ['静海站 · SELENE-Δ', { x: -25.5, z: 20.5, height: 1.8, size: 150, color: '#dcd7c9', rot: 0.55, font: 'Noto Sans SC', opacity: 0.7 }],
        ['月面 · 静海', { x: -6.2, z: -38.4, height: 2.0, size: 160, color: '#dcd7c9', rot: 0, font: 'Noto Sans SC', opacity: 0.66 }],
        ['LZ-01', { x: -21.2, z: -38.2, height: 2.2, size: 170, color: '#ffb26b', rot: 0.25, opacity: 0.85 }],
        ['货运区 · CARGO', { x: 41.2, z: 24.0, height: 1.5, size: 140, color: '#dcd7c9', rot: -PI / 2, font: 'Noto Sans SC', opacity: 0.72 }],
        ['太阳能阵列 · PV', { x: -41.6, z: -4.0, height: 1.5, size: 140, color: '#dcd7c9', rot: PI / 2, font: 'Noto Sans SC', opacity: 0.7 }],
        ['07', { x: 0, z: 20.6, height: 2.6, size: 220, color: '#ffb26b', rot: 0, opacity: 0.8 }],
        ['慢行 · CAUTION', { x: 13.4, z: 21.2, height: 1.15, size: 140, color: '#ff6a2b', rot: -0.4, font: 'Noto Sans SC', opacity: 0.75 }]
      ];
      st.forEach((s) => {
        root.add(stencil(s[0], {
          flat: true, x: s[1].x, z: s[1].z, y: DECK + 0.012, height: s[1].height,
          size: s[1].size, color: s[1].color, ls: s[1].ls == null ? 0.12 : s[1].ls,
          rot: s[1].rot, font: s[1].font || 'Chakra Petch', opacity: s[1].opacity
        }));
      });

      // runway / perimeter amber lights
      const lightGeo = new THREE.SphereGeometry(0.085, 8, 6);
      const lightMat = new THREE.MeshStandardMaterial({
        color: 0x110800, emissive: 0xffb26b, emissiveIntensity: 3.0, roughness: 0.4
      });
      const perim = QUAL === 0 ? 20 : 32;
      for (let i = 0; i < perim; i++) {
        const a = (i / perim) * TAU;
        const rr = 43.7;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        const g = new THREE.Group();
        g.position.set(x, DECK + 0.4, z);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.14, 6), mats.metalDark);
        p.position.y = 0.06; p.castShadow = true;
        g.add(p);
        const b = new THREE.Mesh(lightGeo, lightMat);
        b.position.y = 0.14; g.add(b);
        const glow = U.glowSprite(0xffb26b, 0.9, 0.8, { fog: false });
        glow.position.y = 0.15;
        g.add(glow);
        root.add(g);
      }
      // approach lane lights, two rows running north of the landing pad
      for (let i = 0; i < 9; i++) {
        for (const s of [-1, 1]) {
          const x = L.landing.x + s * 4.4 + i * 0.6;
          const z = L.landing.z + 13.6 + i * 2.6;
          if (x * x + z * z > 44 * 44) continue;
          const b = new THREE.Mesh(lightGeo, lightMat);
          b.position.set(x, DECK + 0.46, z);
          b.castShadow = false;
          root.add(b);
        }
      }
    })();

    /* ================================================================ */
    /* Shared dome building blocks                                      */
    /* ================================================================ */
    const unitSphere = (() => {
      const sN = QUAL === 0 ? 22 : QUAL === 1 ? 32 : 40;
      const g = new THREE.SphereGeometry(1, sN, Math.max(10, Math.round(sN * 0.6)), 0, TAU, 0, PI / 2);
      g.computeVertexNormals();
      return g;
    })();
    const lowSphere = (() => {
      const g = new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, PI / 2);
      g.computeVertexNormals();
      return g;
    })();

    const CYL_GEO = {};
    function cylGeo(r, h, n) {
      const key = r.toFixed(3) + '|' + h.toFixed(3) + '|' + n;
      if (!CYL_GEO[key]) CYL_GEO[key] = new THREE.CylinderGeometry(r, r, h, n, 1, true);
      return CYL_GEO[key];
    }

    function domeShell(R, H, opts, parent) {
      const g = new THREE.Group();
      g.position.set(opts.x, opts.y, opts.z);
      (parent || root).add(g);
      const shell = new THREE.Mesh(QUAL === 0 ? lowSphere : unitSphere, opts.shellMat || mats.ceramic);
      shell.scale.set(R, H, R);
      shell.castShadow = true; shell.receiveShadow = true;
      g.add(shell);
      // hull base skirt
      const skirt = new THREE.Mesh(cylGeo(R * 1.005, opts.skirt || 0.5, seg), opts.skirtMat || mats.graphiteMatte);
      skirt.position.y = (opts.skirt || 0.5) * 0.5;
      skirt.material.side = THREE.DoubleSide;
      skirt.castShadow = true; skirt.receiveShadow = true;
      g.add(skirt);
      // ribs following the dome profile
      const ribs = opts.ribs == null ? 14 : opts.ribs;
      for (let i = 0; i < ribs; i++) {
        const a = (i / ribs) * TAU;
        const pts = [];
        for (let s = 0; s <= 8; s++) {
          const ph = (s / 8) * (PI / 2 - 0.1);
          pts.push(new THREE.Vector3(
            Math.cos(a) * R * Math.cos(ph), H * Math.sin(ph) + 0.01, Math.sin(a) * R * Math.cos(ph)
          ));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const rib = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.028 + R * 0.0022, 4, false), mats.graphiteMatte);
        rib.castShadow = true; rib.receiveShadow = true;
        g.add(rib);
      }
      // upper light band seam
      const band = K.torus(R * Math.cos(0.36) + 0.02, 0.035, mats.cyanSoft, null, 4, Math.round(seg * 1.2));
      band.rotation.x = PI / 2;
      band.position.y = H * Math.sin(0.36);
      g.add(band);
      // equator seam
      const seam = K.torus(R * 0.997, 0.028, mats.graphite, null, 4, Math.round(seg * 1.2));
      seam.rotation.x = PI / 2;
      seam.position.y = 0.32;
      g.add(seam);
      // apex dome cap + beacon mast
      const cap = new THREE.Mesh(new THREE.SphereGeometry(R * 0.085, 10, 6, 0, TAU, 0, PI / 2), mats.graphite);
      cap.position.y = H;
      g.add(cap);
      if (opts.apex !== false) {
        const mast = K.cylinder(0.03, 0.05, opts.mastH || 1.5, mats.metalDark, 6);
        mast.position.y = H + (opts.mastH || 1.5) / 2;
        g.add(mast);
        const b = K.beacon(opts.beaconColor || 0xff4a3d, 0.42, { coreSize: 0.04, speed: 2.0, phase: (opts.seed || 0) % 7 });
        b.position.y = H + (opts.mastH || 1.5);
        g.add(b);
        anim.beacons.push(b);
      }
      return g;
    }

    // A window band wrapped onto a dome at a given polar angle: returns texture + mesh.
    function windowBand(R, H, opts, parent) {
      const elev = opts.elev == null ? 0.32 : opts.elev;
      const cy = Math.sin(elev) * H;
      const rr = Math.cos(elev) * R;
      const bandH = opts.bandH == null ? Math.max(0.6, H * 0.19) : opts.bandH;
      const arcFrac = opts.arc == null ? 1 : opts.arc;   // fraction of the circle
      // sit the band just proud of the dome shell so it never z-fights
      const geo = new THREE.CylinderGeometry(rr + 0.06, rr + 0.06, bandH, Math.max(14, Math.round(seg * 0.75 * arcFrac)), 1, true, opts.start || 0, TAU * arcFrac);
      const m = new THREE.Mesh(geo, opts.mat || winWarmMat);
      m.position.set(0, cy, 0);
      m.material.side = THREE.DoubleSide;
      m.castShadow = false; m.receiveShadow = true;
      (parent || root).add(m);
      // frame rings above/below band
      if (opts.frames !== false) {
        for (const s of [-1, 1]) {
          const rail = K.torus(rr + 0.075, 0.03, mats.graphite, TAU * arcFrac, 4, Math.round(seg * 1.2));
          if (arcFrac < 1) rail.rotation.y = (opts.start || 0);
          rail.rotation.x = PI / 2;
          rail.position.y = cy + s * (bandH / 2 + 0.01);
          (parent || root).add(rail);
        }
      }
      return m;
    }

    // Cylindrical fairing between dome and pad with greebles + cables.
    function domeBaseRamp(R, opts, parent) {
      const g = new THREE.Group();
      g.position.set(opts.x, 0, opts.z);
      (parent || root).add(g);
      const n = opts.count == null ? 6 : opts.count;
      for (let i = 0; i < n; i++) {
        const a = opts.start + (i / n) * (opts.span == null ? TAU : opts.span);
        const x = Math.cos(a) * R * 0.93, z = Math.sin(a) * R * 0.93;
        const box = K.bevelBox(0.9, 0.34, 1.2, 0.08, i % 3 === 0 ? mats.graphite : mats.ceramicPlain);
        box.position.set(x, 0.17, z);
        box.rotation.y = -a;
        g.add(box);
      }
      return g;
    }

    /* ================================================================ */
    /* Central hub                                                      */
    /* ================================================================ */
    const hubPos = new THREE.Vector3(L.hub.x, PAD_Y, L.hub.z);
    (function buildHub() {
      const R = 9.25;          // dome radius (18.5 m wide)
      const DRUM = 2.75;       // storey-1 drum height
      const H = 7.7;           // upper dome height
      const PLINTH = 10.45;    // plinth radius (~21 m wide)
      const DECKH = 1.05;
      const topY = DECKH + DRUM; // spring line of upper dome

      function place(h) { hub.add(h); return h; }

      /* ---- Plinth + deck ---- */
      cyl(PLINTH, PLINTH + 0.35, DECKH, mats.graphiteMatte, 0, PAD_Y + DECKH / 2, 0, root, seg, { open: false });
      cyl(PLINTH + 0.14, PLINTH + 0.14, 0.1, mats.metalDark, 0, PAD_Y + DECKH - 0.05, 0, root, seg, { open: false });
      const pd = cyl(PLINTH - 0.3, PLINTH - 0.3, 0.06, deckMat, 0, PAD_Y + DECKH + 0.03, 0, root, seg, { open: false });
      pd.receiveShadow = true;
      const hz = K.cylinder(PLINTH + 0.02, PLINTH + 0.02, 0.34, mats.hazard, seg, { open: true });
      hz.position.y = PAD_Y + 0.56;
      hz.material = new THREE.MeshStandardMaterial({
        color: 0xbfb9ad, map: K.tex.hazard, roughness: 0.85, metalness: 0.05, side: THREE.DoubleSide
      });
      root.add(hz);
      const stripe = K.cylinder(PLINTH + 0.07, PLINTH + 0.07, 0.13, mats.orange, seg, { open: true });
      stripe.position.y = PAD_Y + 0.88;
      stripe.material.side = THREE.DoubleSide;
      root.add(stripe);
      // cyan edge lighting arcs on the plinth rim
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * TAU + 0.1;
        const s = K.torus(PLINTH - 0.55, 0.032, mats.cyan, 0.72, 4, 30);
        s.rotation.x = PI / 2;
        s.rotation.z = a0;
        s.position.y = PAD_Y + DECKH + 0.02;
        root.add(s);
      }
      // steps on the south-east face
      for (let s = 0; s < 3; s++) {
        const st = K.bevelBox(4.4, 0.3, 0.9, 0.05, mats.metalDark);
        st.position.set(7.6, PAD_Y + 0.15 + s * 0.3, 7.6);
        st.rotation.y = -PI / 4;
        root.add(st);
      }
      // plinth railing arcs
      for (const [a0, len] of [[0.96, 8.2], [2.3, 7.2], [4.25, 7.0]]) {
        const rail = K.railing(len, 1.0);
        rail.position.set(Math.cos(a0) * 9.7, PAD_Y + DECKH, Math.sin(a0) * 9.7);
        rail.rotation.y = -a0 + PI / 2;
        root.add(rail);
      }

      /* ---- Storey 1 drum ---- */
      const drum = new THREE.Group();
      drum.position.y = DECKH;
      root.add(drum);
      const drumBody = new THREE.Mesh(cylGeo(R, DRUM + 0.4, seg), mats.ceramic);
      drumBody.position.y = (DRUM + 0.4) / 2;
      drumBody.material.side = THREE.DoubleSide;
      drumBody.castShadow = true; drumBody.receiveShadow = true;
      drum.add(drumBody);
      // drum window band, full circle
      const bandY = 1.42;
      const dw = K.cylinder(R + 0.02, R + 0.02, 1.12, winWarmMat, seg, { open: true });
      dw.position.y = bandY;
      dw.material.side = THREE.DoubleSide;
      drum.add(dw);
      for (const s of [-1, 1]) {
        const railB = K.torus(R + 0.05, 0.055, mats.graphite, null, 4, Math.round(seg * 1.3));
        railB.rotation.x = PI / 2;
        railB.position.y = bandY + s * (0.56 + 0.02);
        drum.add(railB);
      }
      // vertical mullions across the band
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.14, 0.06), mats.graphite);
        m.position.set(Math.cos(a) * (R + 0.01), bandY, Math.sin(a) * (R + 0.01));
        m.rotation.y = -a + PI / 2;
        drum.add(m);
      }
      // lower orange safety band + cyan seam
      const lowStripe = K.cylinder(R + 0.03, R + 0.03, 0.26, mats.orange, seg, { open: true });
      lowStripe.position.y = 0.15;
      lowStripe.material = new THREE.MeshStandardMaterial({
        color: 0xff6a2b, roughness: 0.55, metalness: 0.1, emissive: 0xff3a00, emissiveIntensity: 0.35, side: THREE.DoubleSide
      });
      drum.add(lowStripe);
      const seam = K.torus(R + 0.03, 0.028, mats.cyanSoft, null, 4, seg * 2);
      seam.rotation.x = PI / 2;
      seam.position.y = DRUM - 0.06;
      drum.add(seam);
      // structural ribs up the drum
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, DRUM - 0.5, 0.34), mats.graphiteMatte);
        b.position.set(Math.cos(a) * (R + 0.08), DRUM * 0.5 + 0.2, Math.sin(a) * (R + 0.08));
        b.rotation.y = -a;
        drum.add(b);
      }

      /* ---- Storey 2 upper dome ---- */
      const hub = domeShell(R, H, {
        x: 0, y: topY, z: 0, skirt: 0.0, ribs: 20, mastH: 0, apex: false
      }, root);
      // remove the automatic skirt cylinder from domeShell (skirt 0 makes it a flat sliver)
      hub.children.forEach((c) => {
        if (c.geometry && c.geometry.type === 'CylinderGeometry' && c.material === mats.graphiteMatte) c.visible = false;
      });
      windowBand(R, H, { elev: 0.26, bandH: 1.3 }, hub);
      windowBand(R, H, { elev: 0.66, bandH: 0.66, arc: 0.4, start: -0.6, mat: winCoolMat }, hub);
      windowBand(R, H, { elev: 0.66, bandH: 0.66, arc: 0.34, start: 2.0, mat: winCoolMat }, hub);
      // orange trim ring where dome meets drum
      const trim = K.torus(R + 0.05, 0.08, mats.orange, null, 4, Math.round(seg * 1.2));
      trim.rotation.x = PI / 2;
      trim.position.y = 0.06;
      hub.add(trim);

      /* ---- Cupola (storey 3) ---- */
      const capY = H * 0.985;
      const cupola = new THREE.Group();
      cupola.position.y = capY;
      hub.add(cupola);
      const cupBase = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.9, 1.05, 16), mats.ceramicPlain);
      cupBase.position.y = 0.52;
      cupBase.castShadow = true; cupBase.receiveShadow = true;
      cupola.add(cupBase);
      const cupGlass = K.cylinder(2.56, 2.56, 0.62, winCoolMat, 18, { open: true });
      cupGlass.position.y = 0.72;
      cupGlass.material.side = THREE.DoubleSide;
      cupola.add(cupGlass);
      const cupRoof = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 8, 0, TAU, 0, PI / 2), mats.graphite);
      cupRoof.scale.y = 0.62;
      cupRoof.position.y = 1.05;
      cupRoof.castShadow = true;
      cupola.add(cupRoof);
      const cupRim = K.torus(2.62, 0.07, mats.graphite, null, 5, 30);
      cupRim.rotation.x = PI / 2;
      cupRim.position.y = 1.04;
      cupola.add(cupRim);
      const capBeacon = K.beacon(0xff4a3d, 1.3, { coreSize: 0.07, speed: 1.4 });
      capBeacon.position.y = 1.75;
      cupola.add(capBeacon);
      anim.beacons.push(capBeacon);

      /* ---- Main hatch + canopy (drum, facing +Z) ---- */
      const hatchGroup = new THREE.Group();
      hatchGroup.position.set(0, 1.15, R + 0.045);
      hatchGroup.rotation.x = -0.06;
      const hh = K.hatch(1.5, mats.graphite);
      hatchGroup.add(hh);
      drum.add(hatchGroup);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.15, 8, 36, PI * 1.25), mats.orange);
      frame.position.set(0, 1.15, R + 0.03);
      frame.rotation.z = -0.2;
      drum.add(frame);
      const canopy = K.bevelBox(4.2, 0.2, 1.8, 0.08, mats.ceramicPlain);
      canopy.position.set(0, 2.85, R + 0.55);
      canopy.rotation.x = 0.2;
      drum.add(canopy);
      for (const s of [-1, 1]) {
        const post = K.cylinder(0.06, 0.06, 1.25, mats.metalDark, 6);
        post.position.set(s * 1.85, 2.2, R + 0.9);
        drum.add(post);
        const lamp = K.beacon(0x7cf7e6, 0.75, { coreSize: 0.04, speed: 1.6 });
        lamp.position.set(s * 1.85, 2.78, R + 0.92);
        drum.add(lamp);
        anim.beacons.push(lamp);
      }
      const no = stencil('Δ-01 · 云速科技', { height: 0.38, size: 160, color: '#202328', x: 0, y: 2.05, z: R + 0.055 });
      drum.add(no);

      /* ---- Equipment pods ring at drum base ---- */
      const podDefs = [
        [0.55, 3.1, 1.7, 1.85, 0.95, mats.ceramicDirty],
        [1.6, 2.3, 1.5, 1.35, 0.72, mats.ceramicPlain],
        [2.6, 3.6, 1.9, 2.15, 1.05, mats.ceramicDirty],
        [3.75, 2.6, 1.6, 1.45, 0.8, mats.graphiteMatte],
        [4.75, 3.0, 1.8, 1.7, 0.9, mats.ceramicPlain],
        [5.7, 2.1, 1.4, 1.25, 0.7, mats.ceramicDirty]
      ];
      podDefs.forEach((d, i) => {
        const [ang, w, dd, hh, yy] = d;
        const pod = K.bevelBox(w, hh, dd, 0.16, d[5]);
        pod.position.set(Math.cos(ang) * (R * 0.94), DECKH + yy + hh * 0.3, Math.sin(ang) * (R * 0.94));
        pod.rotation.y = -ang + PI / 2;
        drum.add(pod);
        const gr = K.greeble(w * 0.82, hh * 0.7, 40 + i, mats.graphite);
        gr.position.set(Math.cos(ang) * (R * 0.94 + dd * 0.52), DECKH + yy + hh * 0.3, Math.sin(ang) * (R * 0.94 + dd * 0.52));
        gr.rotation.y = -ang + PI / 2;
        drum.add(gr);
      });
      // cable bundle down the west flank
      const cables = [];
      for (let i = 0; i < 4; i++) {
        const a = 2.55 + i * 0.12;
        cables.push(new THREE.Vector3(Math.cos(a) * (R + 0.12), DECKH + 2.6 - i * 0.06, Math.sin(a) * (R + 0.12)));
        cables.push(new THREE.Vector3(Math.cos(a) * (R + 0.22), DECKH + 1.3, Math.sin(a) * (R + 0.22)));
        cables.push(new THREE.Vector3(Math.cos(a) * (R + 0.14), DECKH + 0.15, Math.sin(a) * (R + 0.14)));
        cables.push(new THREE.Vector3(Math.cos(a) * 10.45, PAD_Y + 0.62, Math.sin(a) * 10.45));
      }
      drum.add(K.cable(cables, 0.04, mats.rubber, { segments: 44, tension: 0.35 }));

      /* ---- Ladder ---- */
      const lad = K.ladder(DRUM + 1.2, 0.55);
      lad.position.set(R * 0.7, 0.0, R * 0.72);
      lad.rotation.y = -PI / 4;
      drum.add(lad);
      const ladTop = K.bevelBox(1.7, 0.1, 1.05, 0.04, mats.metalDark);
      ladTop.position.set(R * 0.7, DRUM + 0.9, R * 0.72);
      ladTop.rotation.y = -PI / 4;
      drum.add(ladTop);

      /* ---- East service ring / upper catwalk ---- */
      const catY = topY - 0.1;
      const cat = K.torus(R + 0.95, 0.1, mats.metalDark, null, 4, Math.round(seg * 1.2));
      cat.rotation.x = PI / 2;
      cat.position.y = catY;
      hub.add(cat);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.0), mats.metalDark);
        br.position.set(Math.cos(a) * (R + 0.48), catY - 0.1, Math.sin(a) * (R + 0.48));
        br.rotation.y = -a;
        br.rotation.x = 0.28;
        hub.add(br);
      }
      const railCat = K.railing(7.5, 0.85);
      railCat.position.set(0, catY + 0.06, R + 0.95);
      hub.add(railCat);

      /* ---- Upper hull equipment, greebles ---- */
      for (let i = 0; i < 8; i++) {
        const a = -0.4 + i * 0.55;
        const gr = K.greeble(1.4, 0.7, 90 + i);
        gr.position.set(Math.cos(a) * (R * 0.86), topY + 0.75, Math.sin(a) * (R * 0.86));
        gr.rotation.y = -a + PI / 2;
        gr.rotation.x = 0.25;
        hub.add(gr);
      }
      // small airlock hatches around the upper hull
      for (const a of [1.1, 2.9, 4.4]) {
        const hh2 = K.hatch(0.62, mats.graphite);
        hh2.position.set(Math.cos(a) * (R * 0.88), topY + 1.0, Math.sin(a) * (R * 0.88));
        hh2.rotation.y = -a + PI / 2;
        hh2.rotation.x = 0.28;
        hub.add(hh2);
      }
      // external radiator fin pods
      for (const s of [-1, 1]) {
        const fin = K.bevelBox(0.12, 1.7, 2.8, 0.04, mats.graphite);
        fin.position.set(s * (R * 0.82), topY + 2.1, -1.4);
        fin.rotation.z = s * 0.3;
        fin.rotation.y = -0.2;
        hub.add(fin);
      }

      /* ---- Rotating radar on the cupola ---- */
      const radarYaw = new THREE.Group();
      radarYaw.position.y = 1.9;
      cupola.add(radarYaw);
      const rmast = K.cylinder(0.1, 0.14, 1.0, mats.metalDark, 8);
      rmast.position.y = -0.35;
      radarYaw.add(rmast);
      const rdBase = K.bevelBox(0.85, 0.34, 0.85, 0.08, mats.graphite);
      rdBase.position.y = 0.1;
      radarYaw.add(rdBase);
      const bar = new THREE.Group();
      bar.position.y = 0.52;
      radarYaw.add(bar);
      const rdBox = K.bevelBox(1.9, 0.5, 0.42, 0.09, mats.ceramicPlain);
      rdBox.position.x = 0.95;
      bar.add(rdBox);
      const rdBubble = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10, 0, TAU, 0, PI / 2), mats.ceramic);
      rdBubble.position.set(0.95, 0.25, 0);
      bar.add(rdBubble);
      const rdArm = K.cylinder(0.04, 0.04, 1.9, mats.metal, 6, { axis: 'x' });
      rdArm.position.set(-0.15, 0, 0);
      bar.add(rdArm);
      const rdTip = K.beacon(0x7cf7e6, 0.65, { coreSize: 0.045, speed: 3.2 });
      rdTip.position.set(2.0, 0.0, 0);
      bar.add(rdTip);
      anim.beacons.push(rdTip);
      anim.radar = radarYaw;

      /* ---- Antenna masts ---- */
      for (const [mx, mz, mh, mt] of [[-6.4, -2.6, 4.8, 0], [5.9, -3.0, 3.9, 1], [-4.4, 5.3, 3.3, 2]]) {
        const ant = K.antenna(mh);
        ant.position.set(mx, topY + 0.4, mz);
        hub.add(ant);
        anim.beacons.push(ant.userData.tip);
        const base = cyl(0.24, 0.32, 0.3, mats.graphite, mx, topY + 0.35, mz, hub, 8, {});
        if (mt === 0) {
          const d = K.dish(0.85);
          d.position.set(mx, topY + 0.4 + mh - 0.3, mz);
          d.rotation.set(-0.5, 0.4, 0);
          hub.add(d);
        }
      }
      const gwy = K.cable([
        new THREE.Vector3(-6.4, topY + 4.9, -2.6), new THREE.Vector3(-3.6, topY + 0.4, -1.2)
      ], 0.012, mats.metalDark, { segments: 8 });
      hub.add(gwy);
      const gwy2 = K.cable([
        new THREE.Vector3(5.9, topY + 4.0, -3.0), new THREE.Vector3(3.8, topY + 0.4, -1.0)
      ], 0.012, mats.metalDark, { segments: 8 });
      hub.add(gwy2);
    })();

    /* ================================================================ */
    /* Habitat dome                                                     */
    /* ================================================================ */
    (function buildHab() {
      const R = 7.0, H = 5.5;
      const X = L.hab.x, Z = L.hab.z;
      const Y = GY(X, Z);
      const base = cyl(7.7, 8.0, 0.5, mats.graphiteMatte, X, Y + 0.25, Z, root, seg, { open: false });
      base.receiveShadow = true;
      const hab = domeShell(R, H, { x: X, z: Z, y: 0.5, skirt: 0.5, ribs: 14, mastH: 1.4, beaconColor: 0x7cf7e6 }, root);
      hab.position.y = Y + 0.5;
      windowBand(R, H, { elev: 0.34, bandH: 1.0, arc: 0.52, start: -2.4, mat: winWarmMat }, hab);
      windowBand(R, H, { elev: 0.34, bandH: 1.0, arc: 0.34, start: 0.55, mat: winWarmMat }, hab);
      windowBand(R, H, { elev: 0.74, bandH: 0.4, arc: 0.5, start: -1.6, mat: winCoolMat }, hab);
      // rooftop sunshade: mast + stacked slats seated on the crown
      const shadeY = H * 0.93;
      const shadeMast = K.cylinder(0.09, 0.13, 1.9, mats.metalDark, 8);
      shadeMast.position.set(0, shadeY + 0.55, 0);
      shadeMast.material.side = THREE.DoubleSide;
      hab.add(shadeMast);
      const shadeRing = K.torus(0.9, 0.035, mats.orange, null, 5, 24);
      shadeRing.rotation.x = PI / 2;
      shadeRing.position.y = shadeY + 1.15;
      hab.add(shadeRing);
      const shadeTop = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.65, 0.1, 14), mats.graphite);
      shadeTop.position.y = shadeY + 1.5;
      hab.add(shadeTop);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        const p = K.bevelBox(0.18, 0.1, R * 0.62, 0.02, mats.orange);
        p.position.set(Math.cos(a) * R * 0.32, shadeY + 0.02, Math.sin(a) * R * 0.32);
        p.rotation.y = -a + PI / 2;
        p.rotation.x = -0.16;
        hab.add(p);
      }
      // outer pods / airlocks on the flanks
      const podA = K.bevelBox(2.2, 1.4, 1.5, 0.16, mats.ceramicPlain);
      podA.position.set(-R * 0.79, 1.0, Z + 1.8); // will be parented via world
      root.add(podA); podA.position.set(X - 5.4, Y + 1.1, Z + 3.5); podA.rotation.y = -0.6;
      const podB = K.bevelBox(1.6, 1.1, 1.4, 0.13, mats.ceramicDirty);
      podB.position.set(X + 5.1, Y + 0.95, Z - 3.4); podB.rotation.y = 0.9;
      root.add(podB);
      // cable run + ground greebles around the base ring
      for (let i = 0; i < 5; i++) {
        const a = -1.2 + i * 0.55;
        const gr = K.greeble(1.1, 0.5, 130 + i);
        gr.position.set(X + Math.cos(a) * 7.45, Y + 0.55, Z + Math.sin(a) * 7.45);
        gr.rotation.y = -a + PI / 2;
        root.add(gr);
      }
      // walkway pad toward hub with painted path
      const path = K.bevelBox(3.2, 0.05, 7.5, 0.02, mats.graphiteMatte);
      path.position.set(X + 3.6, Y + 0.075, Z - 2.4);
      path.rotation.y = 0.35;
      root.add(path);
      const st = stencil('HAB-02', { height: 0.55, size: 160, color: '#22252a', x: X + 6.1, y: Y + 1.25, z: Z + 4.0 });
      st.rotation.y = 0.62; root.add(st);
    })();

    /* ================================================================ */
    /* Lab dome                                                         */
    /* ================================================================ */
    (function buildLab() {
      const R = 6.5, H = 5.0;
      const X = L.lab.x, Z = L.lab.z;
      const Y = GY(X, Z);
      cyl(7.2, 7.4, 0.55, mats.metalDark, X, Y + 0.27, Z, root, seg, {});
      const lab = domeShell(R, H, {
        x: X, z: Z, y: 0.55, skirt: 0.55, ribs: 12, mastH: 1.9, beaconColor: 0x7cf7e6, shellMat: mats.ceramicPlain
      }, root);
      lab.position.y = Y + 0.55;
      // theta 0 faces +Z (the plaza); spread lit panes around the rim
      windowBand(R, H, { elev: 0.52, bandH: 1.0, arc: 0.30, start: -0.30, mat: winCoolMat }, lab);
      windowBand(R, H, { elev: 0.52, bandH: 1.0, arc: 0.30, start: 0.62, mat: winCoolMat }, lab);
      windowBand(R, H, { elev: 0.52, bandH: 1.0, arc: 0.26, start: 2.02, mat: winWarmMat }, lab);
      windowBand(R, H, { elev: 0.52, bandH: 1.0, arc: 0.24, start: -1.82, mat: winWarmMat }, lab);
      windowBand(R, H, { elev: 0.78, bandH: 0.44, arc: 0.32, start: 0.28, mat: winCoolMat }, lab);
      // vertical mullions on the main glazing band
      for (let i = 0; i < 10; i++) {
        const a2 = -0.16 + (i / 10) * 0.30 + (i > 5 ? 0.78 - 0.16 - 0.30 : 0.94 * 0);
        const aa = (i / 10) < 0.5 ? -0.16 + (i / 5) * 0.30 * 0.5 : 0.78 + (i - 5) / 5 * 0.30 * 0.5;
        const mR = Math.cos(0.52) * R + 0.065;
        const mL = K.bevelBox(0.07, 1.0, 0.05, 0.01, mats.graphiteMatte);
        mL.position.set(Math.cos(aa) * mR, Math.sin(0.52) * H, Math.sin(aa) * mR);
        mL.rotation.y = -aa + PI / 2;
        lab.add(mL);
      }
      // optics turret seated on the crown, looking up at the sky
      const turretY = H * 0.97;
      const turret = cyl(0.62, 0.78, 0.55, mats.graphite, 0, turretY + 0.15, 0, lab, 12, {});
      const turretRing = K.torus(0.66, 0.05, mats.cyanSoft, null, 4, 20);
      turretRing.rotation.x = PI / 2;
      turretRing.position.y = turretY + 0.4;
      lab.add(turretRing);
      const opt = cyl(0.44, 0.54, 1.35, mats.metalDark, 0, turretY + 1.0, 0, lab, 12, {});
      opt.rotation.x = -0.30;
      lab.add(opt);
      const optLens = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshStandardMaterial({
        color: 0x0a1a1c, roughness: 0.15, metalness: 0.7, emissive: 0x1fc9c0, emissiveIntensity: 0.55
      }));
      optLens.position.set(0, turretY + 1.13, 0.86);
      optLens.rotation.x = -0.30;
      lab.add(optLens);
      const optHood = cyl(0.5, 0.5, 0.12, mats.graphite, 0, turretY + 1.26, 1.0, lab, 12, {});
      optHood.rotation.x = -0.30;
      // external equipment vestibule on the hub-facing side
      const podL = K.bevelBox(2.1, 1.5, 1.6, 0.16, mats.ceramic);
      podL.position.set(-R * 0.86, 0.9, R * 0.42);
      podL.rotation.y = -0.6;
      lab.add(podL);
      const hatchL = K.hatch(0.62, mats.graphite);
      hatchL.position.set(-R * 0.94 - 0.02, 0.95, R * 0.36);
      hatchL.rotation.y = -0.6 + PI / 2;
      lab.add(hatchL);
      // sample boxes and a tank on the flank
      for (let i = 0; i < 3; i++) {
        const b = K.bevelBox(0.8, 0.55, 0.6, 0.05, i === 1 ? mats.orange : mats.ceramicPlain);
        b.position.set(R * 0.82 - i * 0.9, 0.45, R * 0.52);
        b.rotation.y = 0.3 + i * 0.2;
        lab.add(b);
      }
      const labTank = K.tank(0.55, 1.6, mats.ceramicDirty);
      labTank.position.set(R * 0.9, 1.15, -R * 0.3);
      lab.add(labTank);
      // cable run from crown to ground
      lab.add(K.cable([
        new THREE.Vector3(-R * 0.42, H * 0.62, R * 0.62),
        new THREE.Vector3(-R * 0.72, H * 0.34, R * 0.7),
        new THREE.Vector3(-R * 0.92, 0.5, R * 0.45)
      ], 0.028, mats.rubber, { segments: 14 }));
      // lab annex: small rectangular airlock on the north face
      const annex = K.bevelBox(2.4, 1.7, 1.9, 0.18, mats.ceramic);
      annex.position.set(X - 4.6, Y + 0.85, Z - 3.2);
      annex.rotation.y = 0.7;
      root.add(annex);
      const annexDoor = K.hatch(0.6, mats.graphite);
      annexDoor.position.set(X - 3.8, Y + 0.85, Z - 2.1);
      annexDoor.rotation.y = 0.7 + PI / 2;
      annexDoor.rotation.x = 0;
      root.add(annexDoor);
      // external radiator fins
      for (let i = 0; i < 3; i++) {
        const fin = K.bevelBox(0.1, 1.4, 2.2, 0.03, mats.graphite);
        fin.position.set(X + 4.1 - i * 0.16, Y + 1.4, Z + 4.2 + i * 0.32);
        fin.rotation.y = -0.3;
        fin.rotation.z = -0.18;
        root.add(fin);
      }
      const pipe = K.cable([
        new THREE.Vector3(X + 3.6, Y + 2.6, Z + 4.6),
        new THREE.Vector3(X + 2.2, Y + 0.7, Z + 6.0),
        new THREE.Vector3(X + 0.4, Y + 0.15, Z + 6.3)
      ], 0.06, mats.metal, { segments: 12 });
      root.add(pipe);
      // sample crates outside
      const c1 = K.crate(1.1, 0.8, 1.1, mats.ceramicDirty);
      c1.position.set(X + 6.4, Y + 0.4, Z - 2.0); c1.rotation.y = 0.4;
      root.add(c1);
      const c2 = K.crate(0.8, 1.0, 0.8, mats.ceramicDirty);
      c2.position.set(X + 6.1, Y + 0.5, Z - 3.1); c2.rotation.y = -0.2;
      root.add(c2);
      const st = stencil('LAB-03', { height: 0.5, size: 160, color: '#22252a', x: X + 3.8, y: Y + 1.3, z: Z + 5.2 });
      st.rotation.y = 0.55; root.add(st);
    })();

    /* ================================================================ */
    /* Greenhouse                                                       */
    /* ================================================================ */
    (function buildGreenhouse() {
      const R = 5.5, H = 4.2;
      const X = L.greenhouse.x, Z = L.greenhouse.z;
      const Y = GY(X, Z);
      cyl(6.2, 6.4, 0.5, mats.graphiteMatte, X, Y + 0.25, Z, root, segS, {});
      // hoop cage
      const cage = new THREE.Group();
      cage.position.set(X, Y + 0.5, Z);
      root.add(cage);
      const ribs = QUAL === 0 ? 8 : 12;
      for (let i = 0; i < ribs; i++) {
        const a = (i / ribs) * TAU;
        const pts = [];
        for (let s = 0; s <= 8; s++) {
          const ph = (s / 8) * (PI / 2 - 0.06);
          pts.push(new THREE.Vector3(Math.cos(a) * R * Math.cos(ph), H * Math.sin(ph), Math.sin(a) * R * Math.cos(ph)));
        }
        const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.045, 4, false), mats.metalDark);
        rib.castShadow = true;
        cage.add(rib);
      }
      // horizontal lathe bands
      for (const elev of [0.28, 0.62, 1.02]) {
        const b = K.torus(R * Math.cos(elev) + 0.02, 0.04, mats.metalDark, null, 5, segS * 2);
        b.rotation.x = PI / 2;
        b.position.y = H * Math.sin(elev);
        cage.add(b);
      }
      // glass skin
      const glass = new THREE.Mesh(lowSphere, mats.glass);
      glass.scale.set(R - 0.03, H - 0.02, R - 0.03);
      glass.position.y = 0;
      glass.castShadow = false; glass.receiveShadow = false;
      cage.add(glass);
      // base ring of soil planters
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.2;
        const pot = cyl(0.62, 0.5, 0.42, soilMat, Math.cos(a) * R * 0.82, 0.68, Math.sin(a) * R * 0.82, cage, 10, {});
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), (i % 2) ? leafMat : leafDark);
        bush.position.set(Math.cos(a) * R * 0.82, 1.06, Math.sin(a) * R * 0.82);
        bush.scale.y = 0.75;
        bush.castShadow = true;
        cage.add(bush);
      }
      // taller central planter bed + wheat rows
      const bed = K.bevelBox(3.4, 0.4, 3.4, 0.06, soilMat);
      bed.position.set(0, 0.68, 0);
      cage.add(bed);
      const wheatGeo = new THREE.ConeGeometry(0.05, 0.55, 5);
      for (let i = 0; i < (QUAL === 0 ? 24 : 90); i++) {
        const rnd = U.rng(440 + i);
        const wx = (rnd() - 0.5) * 3.0, wz = (rnd() - 0.5) * 3.0;
        const w = new THREE.Mesh(wheatGeo, i % 4 === 0 ? leafMat : leafDark);
        w.position.set(wx, 0.88 + 0.25, wz);
        w.rotation.set((rnd() - 0.5) * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.2);
        cage.add(w);
      }
      // magenta grow light bar
      const barMat = growMat;
      for (let i = 0; i < 3; i++) {
        const y = 1.7 + i * 0.7;
        const rr = R * Math.sqrt(Math.max(0, 1 - Math.pow(y / H, 2))) * 0.62;
        const ring = K.torus(rr, 0.035, barMat, null, 4, 24);
        ring.rotation.x = PI / 2;
        ring.position.y = y;
        cage.add(ring);
      }
      const growCore = K.beacon(0xff5ad6, 3.4, { coreSize: 0.1, speed: 0.7 });
      growCore.position.y = 2.6;
      cage.add(growCore);
      anim.growLight = growCore;
      // exterior grow-light spill on the ground
      const spill = U.glowSprite(0xff5ad6, 8.5, 0.7, { fog: true });
      spill.position.set(0, 0.55, 0);
      spill.material.opacity = 0.28;
      cage.add(spill);
      anim.growSpill = spill;
      // airlock vestibule
      const vest = K.bevelBox(1.9, 1.4, 1.5, 0.14, mats.ceramic);
      vest.position.set(X - 4.4, Y + 0.7, Z + 1.2);
      vest.rotation.y = -0.9;
      root.add(vest);
      // vent stacks
      for (const s of [-1, 1]) {
        const vent = cyl(0.16, 0.22, 1.4, mats.metal, X + s * 3.6, Y + 1.2, Z - 3.6, root, 8, {});
        const cap2 = cyl(0.26, 0.26, 0.12, mats.graphite, X + s * 3.6, Y + 1.95, Z - 3.6, root, 8, {});
      }
      const st = stencil('GREENHOUSE · 001', { height: 0.42, size: 140, color: '#22252a', x: X + 4.6, y: Y + 1.0, z: Z - 2.6 });
      st.rotation.y = -0.75; root.add(st);
    })();

    /* ================================================================ */
    /* Airlock 17                                                       */
    /* ================================================================ */
    (function buildAirlock() {
      const X = L.airlock.x, Z = L.airlock.z;
      const g = new THREE.Group();
      g.position.set(X, GY(X, Z), Z);
      root.add(g);
      g.rotation.y = PI;    // door faces the hub (-Z)

      // service apron
      const apron = K.bevelBox(11.0, 0.26, 9.0, 0.08, mats.graphiteMatte);
      apron.position.set(0, 0.13, 0.4);
      apron.receiveShadow = true;
      g.add(apron);
      const apronEdge = K.bevelBox(11.4, 0.06, 9.4, 0.02, mats.metalDark);
      apronEdge.position.set(0, 0.27, 0.4);
      g.add(apronEdge);

      // two flanking wing walls (guide rails for rovers), lower than the gate
      for (const s of [-1, 1]) {
        const wing = K.bevelBox(2.5, 2.25, 6.4, 0.22, mats.ceramicDirty);
        wing.position.set(s * 4.5, 1.4, 0.8);
        g.add(wing);
        // rib strips
        for (let i = 0; i < 3; i++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.0, 0.16), mats.graphite);
          rib.position.set(s * (4.5 + 1.27), 1.4, -1.8 + i * 2.0);
          g.add(rib);
        }
        // orange guide stripe
        const st = K.bevelBox(0.09, 0.2, 5.8, 0.02, mats.orange);
        st.position.set(s * (3.22), 0.85, 0.9);
        g.add(st);
        // flood housing on top of each wing
        const fl2 = K.floodlight(0xfff1d6, 7.5, 2.6);
        fl2.position.set(s * 4.5, 2.65, -1.4);
        fl2.rotation.x = -0.85;
        fl2.rotation.y = s > 0 ? -0.55 : 0.55;
        g.add(fl2);
      }

      // main gatehouse: lower than the hub, stepped
      const b1 = K.bevelBox(6.0, 3.4, 5.0, 0.34, mats.ceramic);
      b1.position.set(0, 1.95, 0.2);
      g.add(b1);
      const b2 = K.bevelBox(4.8, 0.9, 4.0, 0.24, mats.ceramicPlain);
      b2.position.set(0, 3.95, 0.15);
      g.add(b2);
      const roof = K.bevelBox(4.0, 0.28, 3.3, 0.1, mats.graphite);
      roof.position.set(0, 4.46, 0.1);
      g.add(roof);
      // vertical panel seams on the gatehouse
      for (let i = 0; i < 5; i++) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.1, 0.04), mats.graphite);
        seam.position.set(-2.0 + i, 1.95, 2.72);
        g.add(seam);
      }
      // top equipment: antenna + vent stack
      const ant = K.antenna(2.4);
      ant.position.set(1.6, 4.5, -1.0);
      g.add(ant);
      anim.beacons.push(ant.userData.tip);
      const vent = cyl(0.28, 0.32, 0.9, mats.metalDark, -1.6, 4.9, -0.8, g, 8, {});
      const ventCap = cyl(0.36, 0.36, 0.1, mats.graphite, -1.6, 5.38, -0.8, g, 8, {});

      // the big hatch on the -Z face (faces the hub)
      const hz = -2.32;
      const hatchGroup = new THREE.Group();
      hatchGroup.position.set(0, 2.05, hz);
      const hh = K.hatch(1.62, mats.graphite);
      hatchGroup.add(hh);
      g.add(hatchGroup);
      const frame = K.torus(1.98, 0.16, mats.orange, null, 8, 36);
      frame.position.set(0, 2.05, hz - 0.03);
      g.add(frame);
      // recess wall around the hatch
      const recess = K.bevelBox(4.4, 3.0, 0.18, 0.1, mats.graphiteMatte);
      recess.position.set(0, 2.05, hz + 0.1);
      g.add(recess);
      // overhead LED bar + signage
      const led = K.bevelBox(3.2, 0.09, 0.07, 0.02, mats.cyan);
      led.position.set(0, 3.7, hz - 0.04);
      g.add(led);
      const signLines = ['17', '气闸 · AIRLOCK'];
      // one single-sided face per side: the old DoubleSide plane read mirrored from the plaza
      [Math.PI, 0].forEach((yaw, si) => {
        const sign = K.labelSign(signLines, { height: 0.55, color: '#eaf6f2' });
        sign.material.side = THREE.FrontSide;
        sign.rotation.y = yaw;
        sign.position.set(0, 3.35, hz - 0.06 - si * 0.03);
        g.add(sign);
      });
      // sponsor plate on the west guide wall, facing the plaza
      const spon = stencil('云速科技 · YUNSU TECH', { height: 0.30, size: 130, color: '#24272c', yaw: PI, x: -4.5, y: 1.95, z: -2.46 });
      g.add(spon);
      const spon2 = stencil('业务微信 chy455483500', { height: 0.22, size: 120, color: '#7a4a22', yaw: PI, x: -4.5, y: 1.45, z: -2.46 });
      g.add(spon2);
      // ramp to the pad
      const ramp = K.bevelBox(4.4, 0.24, 3.0, 0.05, mats.metalDark);
      ramp.position.set(0, 0.32, hz - 1.5);
      ramp.rotation.x = 0.06;
      g.add(ramp);
      // hazard chevrons on the apron in front of the gate
      for (let i = 0; i < 3; i++) {
        const ch = new THREE.Mesh(new THREE.BoxGeometry(3.6 - i * 0.3, 0.02, 0.5), mats.hazard);
        ch.receiveShadow = true;
        ch.position.set(0, 0.275, hz - 3.0 - i * 0.9);
        g.add(ch);
      }

      // warning beacon (broken, flickers in update)
      const warn = K.beacon(0xff6a2b, 2.0, { coreSize: 0.12, speed: 1.2, flicker: 1 });
      warn.position.set(-2.7, 4.55, hz + 0.4);
      g.add(warn);
      anim.airlockBeacon = warn;
      anim.beacons.push(warn);
      // broken floodlight mast over the door
      const mast = K.cylinder(0.08, 0.11, 2.1, mats.metalDark, 8);
      mast.position.set(2.8, 5.3, hz + 0.4);
      g.add(mast);
      const arm = K.cylinder(0.045, 0.045, 0.95, mats.metalDark, 6, { axis: 'z' });
      arm.position.set(2.8, 6.3, hz + 0.75);
      g.add(arm);
      const fl = K.floodlight(0xfff1d6, 8, 2.9);
      fl.position.set(2.8, 6.15, hz + 1.05);
      fl.rotation.x = -0.55;
      fl.rotation.y = 0.12;
      g.add(fl);
      anim.airlockLight = fl;
      anim.airlockCone = fl.userData.cone;

      // pressure tanks + pipework on the east flank
      const tk = K.tank(0.55, 1.8, mats.ceramicDirty);
      tk.position.set(3.6, 1.3, -1.4);
      g.add(tk);
      const tk2 = K.tank(0.44, 1.25, mats.ceramicPlain);
      tk2.position.set(4.9, 1.15, -0.4);
      g.add(tk2);
      for (const s of [3.6, 4.9]) {
        const cradle = K.bevelBox(1.0, 0.4, 0.9, 0.05, mats.metalDark);
        cradle.position.set(s, 0.45, -1.0);
        g.add(cradle);
      }
      const pipe = K.cable([
        new THREE.Vector3(3.6, 2.3, -1.4),
        new THREE.Vector3(3.2, 3.2, -0.8),
        new THREE.Vector3(2.2, 3.35, 0.2)
      ], 0.075, mats.metal, { segments: 10 });
      g.add(pipe);

      // amber guide lights along the ramp
      const policeMat = new THREE.MeshStandardMaterial({ color: 0x110800, emissive: 0xffb26b, emissiveIntensity: 2.6 });
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), policeMat);
        b.position.set(-1.6 + i * 1.05, 0.3, hz - 4.0 + (i % 2) * 1.0);
        g.add(b);
      }
      // stencil on the wing wall
      const st = stencil('A-17', { height: 0.5, size: 160, color: '#22252a', x: 4.5, y: 1.7, z: 4.05 });
      g.add(st);
    })();

    /* ================================================================ */
    /* Pressurized tunnels (ribbed cylinders on pylons)                 */
    /* ================================================================ */
    function buildTunnel(a, b, opts) {
      opts = opts || {};
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const radius = opts.radius || 0.95;
      const y = opts.y || PAD_Y + radius + 0.55;
      const g = new THREE.Group();
      g.position.set(mid.x, y, mid.z);
      g.rotation.y = Math.atan2(dir.x, dir.z);
      g.rotation.x = 0;
      root.add(g);
      // main tube
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 18, 1, true), mats.ceramic);
      tube.rotation.z = PI / 2;
      tube.castShadow = true; tube.receiveShadow = true;
      g.add(tube);
      // ribs
      const nRibs = Math.max(3, Math.round(len / 1.5));
      for (let i = 0; i <= nRibs; i++) {
        const x = -len / 2 + (i / nRibs) * len;
        const rib = K.torus(radius + 0.02, 0.055, mats.graphite, null, 5, 20);
        rib.rotation.y = PI / 2;
        rib.position.x = x;
        g.add(rib);
      }
      // cyan guide strip along one side
      const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.04), mats.cyan);
      strip.position.set(0, radius * 0.55, radius * 0.86);
      strip.castShadow = false;
      g.add(strip);
      // floor walkway inside/below
      const floor = K.bevelBox(len, 0.1, radius * 1.1, 0.02, mats.metalDark);
      floor.position.set(0, -radius * 0.86, 0);
      g.add(floor);
      // pylons every ~4m
      const nP = Math.max(2, Math.round(len / 3.6));
      for (let i = 0; i <= nP; i++) {
        const x = -len / 2 + (i / nP) * len;
        const py = y - radius - PAD_Y;   // pylon height
        const pyl = K.cylinder(0.09, 0.16, Math.max(0.3, py), mats.metalDark, 8);
        pyl.position.set(0, -radius - py / 2, 0);
        g.add(pyl);
        const saddle = K.bevelBox(0.35, 0.16, radius * 1.2, 0.03, mats.graphite);
        saddle.position.set(0, -radius, 0);
        g.add(saddle);
        // cross brace
        if (i % 2 === 0) {
          const br = K.bevelBox(0.06, 0.06, py * 0.8, 0.01, mats.metalDark);
          br.position.set(0.35, -radius - py * 0.5, 0);
          g.add(br);
        }
      }
      return g;
    }

    // Tunnel endpoints at dome cheeks
    function onDome(x, z, R, ang, yb) {
      return new THREE.Vector3(x + Math.cos(ang) * R, (yb == null ? PAD_Y + 1.5 : yb), z + Math.sin(ang) * R);
    }
    buildTunnel(onDome(L.hub.x, L.hub.z, 9.25, Math.atan2(L.hab.z, L.hab.x), PAD_Y + 1.9),
      onDome(L.hab.x, L.hab.z, 7.0, Math.atan2(-L.hab.z, -L.hab.x), PAD_Y + 1.9), { radius: 0.92 });
    buildTunnel(onDome(L.hub.x, L.hub.z, 9.25, Math.atan2(L.lab.z, L.lab.x), PAD_Y + 1.9),
      onDome(L.lab.x, L.lab.z, 6.2, Math.atan2(-L.lab.z, -L.lab.x), PAD_Y + 1.9), { radius: 0.92 });
    buildTunnel(onDome(L.hub.x, L.hub.z, 9.25, Math.atan2(L.greenhouse.z, L.greenhouse.x), PAD_Y + 1.7),
      onDome(L.greenhouse.x, L.greenhouse.z, 5.2, Math.atan2(-L.greenhouse.z, -L.greenhouse.x), PAD_Y + 1.7), { radius: 0.8 });
    // airlock tunnel straight south to the hub hatch line
    buildTunnel(new THREE.Vector3(L.airlock.x, PAD_Y + 1.9, L.airlock.z - 2.2),
      new THREE.Vector3(L.hub.x, PAD_Y + 1.9, L.hub.z + 9.0), { radius: 1.12 });

    /* ================================================================ */
    /* Solar farm                                                       */
    /* ================================================================ */
    (function buildSolar() {
      const X = L.solar.x, Z = L.solar.z;
      const Y = GY(X, Z);
      const rows = 4, cols = 5;
      const px = 3.4, pz = 3.2;
      const tilt = 0.34 + MG.CONFIG.sunDir.y * 0.25;
      const farm = new THREE.Group();
      farm.position.set(X, Y, Z);
      farm.rotation.y = -0.16;
      root.add(farm);
      // service platform
      const plate = K.bevelBox(cols * px + 2.4, 0.28, rows * pz + 2.2, 0.1, mats.graphiteMatte);
      plate.position.set(0, 0.14, 0);
      farm.add(plate);
      // panel mounts
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (QUAL === 0 && (r + c) % 2 === 1) continue;
          const x = (c - (cols - 1) / 2) * px;
          const z = (r - (rows - 1) / 2) * pz;
          // damaged panels on the west edge
          const damaged = (r === 1 && c === 0) || (r === 2 && c === 0);
          const panel = K.solarPanel(2.5, 1.7);
          panel.position.set(x, 1.18, z);
          panel.rotation.x = -tilt;
          if (damaged) {
            panel.rotation.z = 0.24;
            panel.rotation.x = -tilt + 0.2;
          }
          farm.add(panel);
          // leg frame
          const legH = 1.05;
          for (const s of [-1, 1]) {
            const leg = K.cylinder(0.05, 0.05, legH, mats.metalDark, 6);
            leg.position.set(x + s * 1.0, legH / 2 + 0.28, z + 0.5);
            farm.add(leg);
            const leg2 = leg.clone(); leg2.position.z = z - 0.5; farm.add(leg2);
            const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.1), mats.metalDark);
            brace.position.set(x + s * 1.0, legH * 0.8 + 0.28, z);
            farm.add(brace);
          }
          // panel underside cyan conduit
          if (c % 2 === 0) {
            const gl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.2), mats.cyanSoft);
            gl.position.set(x - 1.1, 0.8, z);
            gl.castShadow = false;
            farm.add(gl);
          }
        }
      }
      // damaged panel glass bits on the deck
      const glassShard = new THREE.Mesh(new THREE.CircleGeometry(0.7, 8), mats.glass);
      glassShard.rotation.x = -PI / 2;
      glassShard.rotation.z = 0.4;
      glassShard.position.set(-(cols - 1) / 2 * px - 0.6, 0.3, -0.4);
      farm.add(glassShard);
      // junction boxes + cable trays
      const jb = K.bevelBox(1.6, 1.1, 1.2, 0.12, mats.ceramicPlain);
      jb.position.set((cols / 2) * px + 1.1, 0.85, (rows / 2) * pz - 0.6);
      farm.add(jb);
      const jbG = K.greeble(1.3, 0.9, 210);
      jbG.position.set((cols / 2) * px + 1.9, 0.9, (rows / 2) * pz - 0.6);
      jbG.rotation.y = PI / 2;
      farm.add(jbG);
      // perimeter fence posts (short, with wire)
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const zz = -rows * pz / 2 - 0.8 + t * (rows * pz + 1.6);
        const post = K.cylinder(0.04, 0.05, 1.1, mats.metalDark, 5);
        post.position.set(-cols * px / 2 - 1.0, 0.75, zz);
        farm.add(post);
      }
      const wire = K.cable([
        new THREE.Vector3(-cols * px / 2 - 1.0, 1.25, -rows * pz / 2 - 0.8),
        new THREE.Vector3(-cols * px / 2 - 1.0, 0.98, 0),
        new THREE.Vector3(-cols * px / 2 - 1.0, 1.25, rows * pz / 2 + 0.8)
      ], 0.014, mats.metalDark, { segments: 14 });
      farm.add(wire);
      // main conduit running back toward the hub
      const run = K.cable([
        new THREE.Vector3(X + 9.4, Y + 0.55, Z + 6.0),
        new THREE.Vector3(X + 15.0, Y + 0.35, Z + 7.4),
        new THREE.Vector3(-12.0, PAD_Y + 0.7, 3.4),
        new THREE.Vector3(-6.2, PAD_Y + 0.66, 2.0)
      ], 0.09, mats.metalDark, { segments: 30 });
      root.add(run);
      const st = stencil('PV-128', { height: 0.7, size: 160, color: '#22252a', x: X + 9.6, y: Y + 0.7, z: Z + 7.9 });
      st.rotation.y = 0.5; root.add(st);
    })();

    /* ================================================================ */
    /* Deep-space dish tower                                            */
    /* ================================================================ */
    (function buildDish() {
      const X = L.dish.x, Z = L.dish.z;
      const Y = GY(X, Z);
      const g = new THREE.Group();
      g.position.set(X, Y, Z);
      g.rotation.y = -0.9;
      root.add(g);
      // circular base slab
      const base = cyl(5.0, 5.6, 0.5, mats.graphiteMatte, 0, 0.25, 0, g, seg, {});
      base.receiveShadow = true;
      const hazard = K.cylinder(4.55, 4.55, 0.2, mats.hazard, seg, { open: true });
      hazard.position.y = 0.42;
      hazard.material = new THREE.MeshStandardMaterial({
        color: 0xffffff, map: K.tex.hazard, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide
      });
      g.add(hazard);
      // lattice tower
      const legs = 3, legR = 2.5, topR = 0.95, towerH = 9.2;
      for (let i = 0; i < legs; i++) {
        const a = (i / legs) * TAU + PI / 6;
        const a2 = (i / legs) * TAU + PI / 6 + 0.32;
        const from = new THREE.Vector3(Math.cos(a) * legR, 0.5, Math.sin(a) * legR);
        const to = new THREE.Vector3(Math.cos(a2) * topR, towerH + 0.5, Math.sin(a2) * topR);
        g.add(K.strut(from, to, 0.1, mats.metalDark, 8));
        // base foot
        const foot = cyl(0.26, 0.32, 0.3, mats.metal, Math.cos(a) * legR, 0.62, Math.sin(a) * legR, g, 8, {});
      }
      // cross bracing rings + diagonals
      for (let k = 0; k < 4; k++) {
        const t = (k + 1) / 4.4;
        const rr = U.lerp(legR, topR, t) + 0.1;
        const y = 0.5 + t * towerH;
        const r = K.torus(rr, 0.035, mats.metalDark, null, 5, 28);
        r.rotation.x = PI / 2;
        r.position.y = y;
        g.add(r);
        for (let i = 0; i < 6; i++) {
          const a0 = (i / 6) * TAU + (k % 2) * 0.26;
          const a1 = a0 + TAU / 6;
          const p0 = new THREE.Vector3(Math.cos(a0) * rr, y, Math.sin(a0) * rr);
          const p1 = new THREE.Vector3(Math.cos(a1) * rr, y + towerH * 0.14, Math.sin(a1) * rr);
          g.add(K.strut(p0, p1, 0.022, mats.metalDark, 4));
        }
        // service ladder up the north leg
        if (k === 0) {
          const lad = K.ladder(2.4, 0.4);
          lad.position.set(0, 1.4, -(rr + 0.16));
          lad.rotation.y = 0;
          g.add(lad);
        }
      }
      // mid platform + railing
      const plat = cyl(2.1, 2.1, 0.16, mats.metalDark, 0, 5.2, 0, g, 20, {});
      const rail = K.railing(4.6, 0.75);
      for (let i = 0; i < 4; i++) {
        const rr2 = K.railing(3.4, 0.75);
        rr2.position.set(0, 5.28, 0);
        rr2.rotation.y = (i / 4) * TAU;
        rr2.position.x = Math.cos((i / 4) * TAU) * 0;
        // approximate square railing
        const seg2 = K.railing(3.2, 0.8);
        const a = (i / 4) * TAU + PI / 4;
        seg2.position.set(Math.cos(a) * 2.0, 5.28, Math.sin(a) * 2.0);
        seg2.rotation.y = -a + PI / 2;
        g.add(seg2);
      }
      // equipment cabinet on the platform
      const cab = K.bevelBox(1.1, 1.0, 0.8, 0.08, mats.ceramicPlain);
      cab.position.set(-0.9, 5.8, 0.8);
      g.add(cab);
      // dish head on yoke
      const yoke = new THREE.Group();
      yoke.position.set(0, towerH + 0.6, 0);
      g.add(yoke);
      const hubJoint = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mats.graphite);
      yoke.add(hubJoint);
      for (const s of [-1, 1]) {
        const arm = K.cylinder(0.09, 0.09, 1.7, mats.metalDark, 8, { axis: 'x' });
        arm.position.set(s * 1.0, 0.35, 0);
        yoke.add(arm);
        const brace = K.strut(new THREE.Vector3(s * 1.6, 0.4, 0), new THREE.Vector3(0, -0.4, 0), 0.06, mats.metalDark, 5);
        yoke.add(brace);
      }
      const head = new THREE.Group();
      head.position.set(0, 0.75, 0);
      yoke.add(head);
      const d = K.dish(4.35);
      // kit.dish offsets its bowl below the rim ring; realign the rim to the bowl edge
      d.traverse((o) => {
        if (o.isMesh && o.geometry && o.geometry.type === 'TorusGeometry') o.position.y -= 4.35 * 0.24;
      });
      head.add(d);
      d.rotation.x = -0.62; // tilt up toward sky
      // rear counterweight / drive box
      const cw = K.bevelBox(1.0, 0.9, 1.2, 0.1, mats.graphite);
      cw.position.set(0, -0.35, -1.5);
      head.add(cw);
      // rim beacon + technician lamp on the dish edge
      const rimLamp = K.beacon(0x7cf7e6, 0.8, { coreSize: 0.05, speed: 2.4 });
      rimLamp.position.set(4.1, 0.55, 0.0);
      d.add(rimLamp);
      anim.beacons.push(rimLamp);
      // beacon on the dish rim
      const tip = K.beacon(0xff4a3d, 1.0, { coreSize: 0.06, speed: 1.1 });
      tip.position.set(0, 4.9, 0);
      tip.rotation.x = 0.9;
      head.add(tip);
      anim.beacons.push(tip);
      const cyan = K.beacon(0x7cf7e6, 0.6, { coreSize: 0.035, speed: 2.2 });
      cyan.position.set(0, -0.3, 0);
      head.add(cyan);
      anim.beacons.push(cyan);
      anim.dishHead = head;
      anim.dishTilt = head;
      // cable runs down the leg
      const cbl = K.cable([
        new THREE.Vector3(0.7, towerH * 0.85, 0),
        new THREE.Vector3(1.5, towerH * 0.4, -0.7),
        new THREE.Vector3(0.7, 0.7, -1.9),
        new THREE.Vector3(-1.9, 0.4, -1.9)
      ], 0.045, mats.rubber, { segments: 24 });
      g.add(cbl);
      // small equipment shack at the foot
      const shack = K.bevelBox(2.2, 1.5, 1.6, 0.14, mats.ceramicDirty);
      shack.position.set(3.4, 0.9, 2.6);
      g.add(shack);
      const shackRoof = K.bevelBox(2.5, 0.16, 1.9, 0.05, mats.graphite);
      shackRoof.position.set(3.4, 1.7, 2.6);
      g.add(shackRoof);
      const st = stencil('DSN-12 · YUNSU', { height: 0.55, size: 150, color: '#22252a', x: 3.4, y: Y + 1.0, z: 3.42 });
      g.add(st);
    })();

    /* ================================================================ */
    /* Landing pad + lander                                             */
    /* ================================================================ */
    (function buildLanding() {
      const X = L.landing.x, Z = L.landing.z;
      const Y = GY(X, Z);
      const g = new THREE.Group();
      g.position.set(X, Y, Z);
      root.add(g);
      // pad plate slightly lighter than the deck
      const plateMat = new THREE.MeshStandardMaterial({
        color: 0x8f8b82, map: texDeck, roughness: 0.95, metalness: 0.04, envMap, envMapIntensity: 0.3
      });
      const plate = cyl(12.0, 12.2, 0.12, plateMat, 0, 0.06, 0, g, seg * 2, {});
      plate.receiveShadow = true;
      // orange painted ring on the plate
      const ring = new THREE.Mesh(new THREE.RingGeometry(10.6, 11.3, seg * 2, 1), new THREE.MeshStandardMaterial({
        color: 0xffb26b, roughness: 0.8, metalness: 0.0, transparent: true, opacity: 0.55
      }));
      ring.rotation.x = -PI / 2;
      ring.position.y = 0.13;
      ring.receiveShadow = true;
      g.add(ring);
      // scorched regolith ring from the landing burn (dark radial streaks)
      const scorch = U.drawCanvas(256, 256, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        const rnd = U.rng(77);
        for (let i = 0; i < 140; i++) {
          const a = rnd() * TAU, r0 = 30 + rnd() * 100, r1 = r0 + 20 + rnd() * 50;
          c.strokeStyle = `rgba(34,32,29,${0.08 + rnd() * 0.2})`;
          c.lineWidth = 1 + rnd() * 4;
          c.beginPath();
          c.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0);
          c.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1);
          c.stroke();
        }
      }, { srgb: true });
      const scorchMesh = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), new THREE.MeshStandardMaterial({
        map: scorch, transparent: true, roughness: 1, metalness: 0, depthWrite: false
      }));
      scorchMesh.rotation.x = -PI / 2;
      scorchMesh.position.y = 0.135;
      scorchMesh.receiveShadow = true;
      g.add(scorchMesh);
      // lander: descent stage + ascent stage + legs
      const land = new THREE.Group();
      land.position.set(0.6, 0, 0.4);
      land.rotation.y = 0.42;
      land.scale.setScalar(1.34);
      g.add(land);
      // descent octagonal deck
      const desc = cyl(1.9, 2.25, 0.75, mats.gold, 0, 1.15, 0, land, 8, {});
      const descLower = cyl(2.32, 2.4, 0.3, mats.graphiteMatte, 0, 0.75, 0, land, 8, {});
      // gold foil crinkle bands
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        const f = K.bevelBox(0.9, 0.5, 0.04, 0.02, mats.gold);
        f.position.set(Math.cos(a) * 2.18, 1.15 + (i % 2) * 0.14, Math.sin(a) * 2.18);
        f.rotation.y = -a + PI / 2;
        land.add(f);
      }
      // ascent stage: tapered cylinder + windows
      const asc = cyl(1.25, 1.65, 1.7, mats.ceramic, 0, 2.45, 0, land, segS, {});
      const ascTop = cyl(0.85, 1.25, 0.6, mats.ceramicPlain, 0, 3.6, 0, land, segS, {});
      const ascCap = new THREE.Mesh(new THREE.SphereGeometry(0.86, 16, 10, 0, TAU, 0, PI / 2), mats.graphite);
      ascCap.position.y = 3.9;
      land.add(ascCap);
      const ascWin = cyl(1.3, 1.3, 0.5, winCoolMat, 0, 2.75, 0, land, segS, { open: true });
      ascWin.material.side = THREE.DoubleSide;
      // ascent engine bell
      const bell = cyl(0.42, 0.22, 0.55, mats.metalDark, 0, 1.62, 0, land, 12, {});
      const bell2 = cyl(0.22, 0.3, 0.18, mats.graphite, 0, 1.36, 0, land, 10, {});
      // antenna + beacon on ascent
      const mast = K.cylinder(0.02, 0.03, 1.0, mats.metalDark, 5);
      mast.position.set(0.5, 4.35, 0);
      land.add(mast);
      const lb = K.beacon(0xff4a3d, 0.7, { coreSize: 0.05, speed: 1.4 });
      lb.position.set(0.5, 4.85, 0);
      land.add(lb);
      anim.beacons.push(lb);
      // four legs with footpads (half-buried in regolith craters)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + PI / 4;
        const foot = new THREE.Vector3(Math.cos(a) * 4.35, 0.08, Math.sin(a) * 4.35);
        const hip = new THREE.Vector3(Math.cos(a) * 1.72, 1.02, Math.sin(a) * 1.72);
        land.add(K.strut(hip, foot, 0.12, mats.metalDark, 8));
        const padFoot = cyl(0.6, 0.65, 0.24, mats.metal, foot.x, 0.12, foot.z, land, 12, {});
        const crater = new THREE.Mesh(new THREE.CircleGeometry(1.1, 14), new THREE.MeshStandardMaterial({
          color: 0x4f4b45, roughness: 1, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false
        }));
        crater.rotation.x = -PI / 2;
        crater.position.set(foot.x, 0.028, foot.z);
        crater.receiveShadow = true;
        land.add(crater);
        // secondary strut brace
        const mid = new THREE.Vector3(Math.cos(a) * 2.8, 0.5, Math.sin(a) * 2.8);
        land.add(K.strut(new THREE.Vector3(Math.cos(a) * 1.9, 1.35, Math.sin(a) * 1.9), mid, 0.05, mats.metalDark, 5));
      }
      // ladder on the lander flank
      const lad = K.ladder(1.9, 0.42);
      lad.position.set(0, 0.9, 2.06);
      land.add(lad);
      // painted stencils around the pad
      root.add(stencil('LZ-01', { flat: true, x: X + 7.4, z: Z - 8.2, y: DECK + 0.02, height: 1.6, size: 170, color: '#ffb26b', rot: 0.4, opacity: 0.75 }));
      root.add(stencil('月兔七号 · 起点', { flat: true, x: X - 8.6, z: Z + 6.2, y: DECK + 0.02, height: 1.25, size: 150, color: '#dcd7c9', rot: -0.6, font: 'Noto Sans SC', opacity: 0.7 }));
      // cargo / servicing gantry beside the pad
      const cart = K.bevelBox(1.6, 0.7, 2.4, 0.08, mats.graphiteMatte);
      cart.position.set(-5.4, 0.4, -6.4);
      cart.rotation.y = 0.2;
      g.add(cart);
      for (const s of [-1, 1]) {
        const whee = MG.kit.wheel(0.28, 0.14, mats.rubber);
        whee.position.set(-5.4 + s * 0.7, 0.3, -6.4 + s * 1.0);
        whee.rotation.y = PI / 2;
        g.add(whee);
      }
    })();

    /* ================================================================ */
    /* Cargo yard                                                       */
    /* ================================================================ */
    (function buildCargo() {
      const X = L.cargo.x, Z = L.cargo.z;
      const Y = GY(X, Z);
      const g = new THREE.Group();
      g.position.set(X, Y, Z);
      g.rotation.y = -0.55;
      root.add(g);
      // work slab
      const slab = K.bevelBox(19.0, 0.24, 15.6, 0.06, mats.graphiteMatte);
      slab.position.y = 0.12;
      slab.receiveShadow = true;
      g.add(slab);
      // three big containers, stacked & scattered
      const conts = [
        [-5.0, 0.0, -3.4, 0.1, 1],
        [-4.7, 2.32, -3.25, 0.1, 2],
        [4.9, 0.0, -4.1, -0.16, 0],
        [2.0, 0.0, 3.3, 0.9, 0],
        [6.4, 0.0, 2.0, 0.22, 0]
      ];
      conts.forEach((c) => {
        const box = K.bevelBox(4.6, 2.16, 2.12, 0.1, containerMat);
        box.position.set(c[0], 1.26 + c[1], c[2]);
        box.rotation.y = c[3];
        if (c[4] === 2) {
          // top of stack: shorter container
          box.scale.set(0.78, 0.62, 0.92);
        }
        g.add(box);
        // rib frame on the container
        for (const s of [-1, 1]) {
          const edge = new THREE.Mesh(new THREE.BoxGeometry(4.66, 0.07, 0.07), mats.graphite);
          edge.castShadow = true;
          edge.position.set(c[0], 1.26 + c[1] + s * 1.07 * (c[4] === 2 ? 0.62 : 1), c[2] + (c[4] === 2 ? 0.98 : 1.08) * Math.cos(c[3]));
          edge.rotation.y = c[3];
          g.add(edge);
        }
        // cooling / temp indicator light
        const ind = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.04), (c[4] === 1) ? mats.cyan : mats.orangeEmis);
        ind.position.set(c[0] + 1.5, 1.95 + c[1], c[2] + 1.07 * Math.cos(c[3]));
        ind.rotation.y = c[3];
        ind.castShadow = false;
        g.add(ind);
      });
      // scattered small crates and pallets
      const rnd = U.rng(620);
      for (let i = 0; i < 10; i++) {
        const w = 0.7 + rnd() * 0.9, h = 0.5 + rnd() * 0.7, d = 0.7 + rnd() * 0.8;
        const cr = K.crate(w, h, d, i % 3 === 0 ? mats.ceramicPlain : mats.ceramicDirty);
        cr.position.set((rnd() - 0.5) * 15, 0.25 + h / 2, (rnd() - 0.5) * 12);
        cr.rotation.y = rnd() * TAU;
        if (i % 4 === 0) cr.scale.y = 0.7;
        g.add(cr);
      }
      // propellant tanks on cradles
      for (let i = 0; i < 2; i++) {
        const tk = K.tank(0.85, 2.6, mats.ceramicPlain);
        tk.position.set(-8.6 + i * 1.9, 1.18, 5.4);
        tk.rotation.z = PI / 2;
        tk.rotation.y = 0.1;
        g.add(tk);
        for (const s of [-1, 1]) {
          const cradle = K.bevelBox(0.35, 0.65, 1.1, 0.06, mats.metalDark);
          cradle.position.set(-8.6 + i * 1.9 + s * 0.9, 0.42, 5.4);
          g.add(cradle);
        }
        const band = K.torus(0.87, 0.04, mats.orange, null, 4, 24);
        band.rotation.y = PI / 2;
        band.position.set(-8.6 + i * 1.9 + 0.7, 1.18, 5.4);
        g.add(band);
      }
      // small crane arm
      const craneBase = cyl(0.55, 0.7, 0.7, mats.graphite, -2.6, 0.36, -7.8, g, 12, {});
      const craneMast = cyl(0.16, 0.2, 3.4, mats.metalDark, -2.6, 2.0, -7.8, g, 8, {});
      const craneHead = new THREE.Group();
      craneHead.position.set(-2.6, 3.45, -7.8);
      g.add(craneHead);
      craneHead.rotation.y = 0.9;
      const boom = K.bevelBox(4.2, 0.28, 0.32, 0.05, mats.orange);
      boom.position.set(-1.8, 0, 0);
      craneHead.add(boom);
      const boom2 = K.bevelBox(0.28, 0.22, 1.6, 0.04, mats.orange);
      boom2.position.set(-3.6, 0, 0.6);
      craneHead.add(boom2);
      const hookCable = K.cable([
        new THREE.Vector3(-3.9, -0.1, 0),
        new THREE.Vector3(-3.9, -1.4, 0)
      ], 0.018, mats.metalDark, { segments: 4 });
      craneHead.add(hookCable);
      const hook = K.torus(0.16, 0.035, mats.metalDark, Math.PI * 1.4, 4, 12);
      hook.position.set(-3.9, -1.45, 0);
      hook.rotation.x = PI / 2;
      craneHead.add(hook);
      const counter = K.bevelBox(0.9, 0.5, 0.5, 0.05, mats.graphite);
      counter.position.set(1.4, -0.05, 0);
      craneHead.add(counter);
      anim.craneHead = craneHead;
      // floodlight mast at the yard corner
      const foot = cyl(0.2, 0.28, 0.5, mats.graphite, 7.4, 0.3, 6.2, g, 8, {});
      const mast = cyl(0.06, 0.09, 4.6, mats.metalDark, 7.4, 2.85, 6.2, g, 8, {});
      const fl = K.floodlight(0xd6e4ff, 12, 4.4);
      fl.position.set(7.4, 5.1, 6.2);
      fl.rotation.y = PI;
      fl.rotation.x = -0.35;
      g.add(fl);
      // temp-control beacon, blinking amber
      const tempBeacon = K.beacon(0xffb26b, 1.3, { coreSize: 0.08, speed: 1.4 });
      tempBeacon.position.set(3.5, 3.4, -1.8);
      g.add(tempBeacon);
      anim.beacons.push(tempBeacon);
      anim.cargoLight = tempBeacon;
      // cable from crane to container / ground greebles
      const cb = K.cable([
        new THREE.Vector3(-2.6, 3.3, -7.8),
        new THREE.Vector3(-2.0, 0.3, -5.4),
        new THREE.Vector3(2.0, 0.28, -4.4)
      ], 0.035, mats.rubber, { segments: 14 });
      g.add(cb);
      root.add(stencil('云速科技 · 货运场', { flat: true, x: X + 4.0, z: Z - 10.4, y: DECK + 0.02, height: 1.15, size: 160, color: '#dcd7c9', rot: -2.2, font: 'Noto Sans SC', opacity: 0.68 }));
    })();

    /* ================================================================ */
    /* Archive terminal                                                 */
    /* ================================================================ */
    (function buildArchive() {
      const X = L.archive.x, Z = L.archive.z;
      // On the raised plinth at the south-east rim of the hub deck.
      const g = new THREE.Group();
      g.position.set(X, PAD_Y + 0.95, Z);
      g.rotation.y = Math.atan2(L.archive.x, L.archive.z) + 0.34;   // screen faces outward, readable from the plaza
      g.scale.setScalar(1.22);
      root.add(g);
      // base + foot plate
      const foot = cyl(0.75, 0.85, 0.16, mats.graphiteMatte, 0, 0.08, 0, g, 16, {});
      foot.receiveShadow = true;
      const column = cyl(0.32, 0.46, 1.15, mats.ceramicPlain, 0, 0.68, 0, g, 12, {});
      const head = bx(1.78, 1.18, 0.36, 0.15, mats.ceramic, 0, 1.5, 0, g);
      head.rotation.x = 0.32;
      g.add(head);
      // angled screen, facing outward and slightly down
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9), screenMat);
      scr.position.set(0, 1.53, 0.19);
      scr.rotation.x = 0.32 - 0.12;
      g.add(scr);
      anim.screens.push(scr);
      const scrGlow = U.glowSprite(0x7cf7e6, 2.4, 0.9, { fog: false });
      scrGlow.position.set(0, 1.55, 0.48);
      scrGlow.material.opacity = 0.32;
      g.add(scrGlow);
      anim.scrGlow = scrGlow;
      // screen bezel
      const bez = K.bevelBox(1.62, 1.0, 0.03, 0.02, mats.graphite);
      bez.position.set(0, 1.5, 0.165);
      bez.rotation.x = 0.32;
      g.add(bez);
      // canopy over the kiosk
      const canopy = K.bevelBox(2.1, 0.1, 1.3, 0.04, mats.graphite);
      canopy.position.set(0, 2.32, 0.08);
      canopy.rotation.x = 0.06;
      g.add(canopy);
      for (const s of [-1, 1]) {
        const post = K.cylinder(0.035, 0.035, 0.95, mats.metalDark, 5);
        post.position.set(s * 0.9, 1.88, 0.42);
        g.add(post);
      }
      // cyan underlighting on the canopy
      const under = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.03, 0.06), mats.cyan);
      under.position.set(0, 2.26, 0.55);
      under.castShadow = false;
      g.add(under);
      const glow = K.beacon(0x7cf7e6, 1.2, { coreSize: 0.04, speed: 1.4 });
      glow.position.set(0, 2.15, 0.3);
      g.add(glow);
      anim.beacons.push(glow);
      // keyboard / handrail
      const key = K.bevelBox(1.2, 0.05, 0.34, 0.02, mats.graphiteMatte);
      key.position.set(0, 1.02, 0.24);
      key.rotation.x = -0.3;
      g.add(key);
      const kbGlow = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.008, 0.05), mats.cyanSoft);
      kbGlow.position.set(0, 1.05, 0.34);
      kbGlow.castShadow = false;
      g.add(kbGlow);
      // little archive glyph decal on the column
      const decal = K.textPlane('档案', { height: 0.16, color: '#7cf7e6', font: 'Noto Sans SC', letterSpacing: 0.1 });
      decal.position.set(0, 0.85, 0.36);
      decal.rotation.x = -0.1;
      g.add(decal);
      // side hologram plates
      const sidePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), K.materials.marker);
      sidePlane.position.set(0.83, 1.4, 0);
      sidePlane.rotation.y = PI / 2;
      g.add(sidePlane);
      anim.screens.push(sidePlane);
      // floor access plate + cable from the hub
      const plate = K.bevelBox(1.6, 0.04, 1.6, 0.02, mats.metalDark);
      plate.position.set(0, 0.02, 0);
      g.add(plate);
      const cb = K.cable([
        new THREE.Vector3(-0.7, 0.05, 0.5),
        new THREE.Vector3(-1.3, 0.03, 0.1),
        new THREE.Vector3(-1.9, 0.02, -0.3)
      ], 0.04, mats.rubber, { segments: 8 });
      g.add(cb);
      // rack of server fins behind
      for (let i = 0; i < 3; i++) {
        const fins = K.bevelBox(0.8, 0.55, 0.06, 0.02, mats.graphite);
        fins.position.set(0, 0.7 + i * 0.2, -0.55);
        g.add(fins);
      }
      // floating holo plate above the kiosk: ARCHIVE 档案
      const holo = new THREE.Group();
      holo.position.set(0, 2.95, 0.25);
      g.add(holo);
      const holoPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.5), new THREE.MeshBasicMaterial({
        map: U.textTexture('云速科技 · ARCHIVE', { font: 'Noto Sans SC', weight: 600, size: 64, color: '#7cf7e6', letterSpacing: 0.08 }),
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.85
      }));
      holo.add(holoPanel);
      const holoGlow = U.glowSprite(0x7cf7e6, 2.2, 0.6, { fog: false });
      holoGlow.material.opacity = 0.22;
      holo.add(holoGlow);
      anim.holo = holo;
      anim.archiveGroup = g;
    })();

    /* ================================================================ */
    /* Perimeter: barriers, floodlight poles with cones                 */
    /* ================================================================ */
    (function buildPerimeter() {
      // low berms of fused regolith along the pad edge, with gaps at the runway lanes
      const N = QUAL === 0 ? 20 : 30;
      const bermGeo = new THREE.BoxGeometry(3.4, 0.42, 0.7);
      const bermMat = new THREE.MeshStandardMaterial({ color: 0x9c9587, map: texDeck, roughness: 1.0, metalness: 0.0 });
      const hazardBermMat = new THREE.MeshStandardMaterial({ color: 0xff6a2b, roughness: 0.8, metalness: 0.05, emissive: 0x401000, emissiveIntensity: 0.25 });
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        // gap in the north (runway) direction
        if (Math.abs(U.angleDelta(a, 0)) < 0.2) continue;
        const rr = 44.2;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        const seg2 = new THREE.Mesh(bermGeo, (i % 9 === 0) ? hazardBermMat : bermMat);
        seg2.castShadow = true; seg2.receiveShadow = true;
        seg2.position.set(x, PAD_Y + 0.28, z);
        seg2.rotation.y = -a + PI / 2;
        root.add(seg2);
        // reflective post
        const post = K.cylinder(0.05, 0.06, 0.7, mats.metalDark, 5);
        post.position.set(x, PAD_Y + 0.66, z);
        root.add(post);
      }
      // floodlight poles at four spots (2 real point lights max; cones for all)
      const poles = [
        [6.0, 38.0], [-37.0, 18.0], [38.0, -12.0], [-16.0, -39.0]
      ];
      const lightSpots = [];
      poles.forEach((p, i) => {
        const g = new THREE.Group();
        g.position.set(p[0], PAD_Y, p[1]);
        root.add(g);
        // concrete footing
        cyl(0.6, 0.75, 0.4, mats.graphiteMatte, 0, 0.2, 0, g, 10, {});
        const mast = cyl(0.075, 0.13, 9.4, mats.metalDark, 0, 5.1, 0, g, 8, {});
        // mast rings
        for (let k = 0; k < 4; k++) {
          const ring = K.torus(0.14 - k * 0.012, 0.02, mats.metalDark, null, 4, 12);
          ring.rotation.x = PI / 2;
          ring.position.y = 2.0 + k * 1.9;
          g.add(ring);
        }
        // head crossbar with 2 flood housings
        const bar = K.bevelBox(1.9, 0.12, 0.14, 0.03, mats.metalDark);
        bar.position.y = 9.9;
        g.add(bar);
        for (const s of [-1, 1]) {
          const fl = K.floodlight(0xd6e4ff, 15, 6.2);
          fl.position.set(s * 0.9, 9.75, 0.0);
          fl.rotation.x = -1.0;
          fl.rotation.y = PI;
          fl.rotation.z = 0;
          // point the cone into the pad
          const inward = Math.atan2(-p[1], -p[0]);
          fl.rotation.y = inward + PI;
          g.add(fl);
          const lensGlow = U.glowSprite(0xd6e4ff, 1.6, 1.0, { fog: false });
          lensGlow.position.set(s * 0.9, 9.72, 0.08);
          g.add(lensGlow);
        }
        const b = K.beacon(0x7cf7e6, 0.75, { coreSize: 0.045, speed: 1.2 });
        b.position.y = 10.2;
        g.add(b);
        anim.beacons.push(b);
        lightSpots.push([p[0], p[1], g]);
      });
      // two real point lights (cyan floods over hub pad + cargo corner), sparing
      const pl1 = new THREE.PointLight(0xbfe0ff, 7.0, 34, 2);
      pl1.position.set(-6.0, PAD_Y + 9.3, 34.0);
      root.add(pl1);
      anim.pointLights = [pl1];
      const pl2 = new THREE.PointLight(0xffd0a0, 5.0, 22, 2);
      pl2.position.set(6.5, PAD_Y + 3.5, 9.6);
      root.add(pl2);
      anim.pointLights.push(pl2);
      anim.hubWarm = pl2;
    })();

    /* ================================================================ */
    /* Plaza props: equipment lockers, cable reels, a parked tool cart  */
    /* ================================================================ */
    (function buildPlazaProps() {
      const spots = [
        [13.6, 2.4, 0.6],
        [-12.8, -6.2, 2.1],
        [19.0, -1.4, 1.2],
        [8.6, 13.2, -0.9]
      ];
      spots.forEach((sp, i) => {
        const [x, z, rot] = sp;
        const g = new THREE.Group();
        g.position.set(x, DECK, z);
        g.rotation.y = rot;
        root.add(g);
        // lockup cabinet
        const cab = K.bevelBox(1.0, 1.25, 0.65, 0.08, i % 2 ? mats.ceramicDirty : mats.graphiteMatte);
        cab.position.y = 0.63;
        g.add(cab);
        const lid = K.bevelBox(1.06, 0.08, 0.7, 0.02, mats.metalDark);
        lid.position.y = 1.28;
        g.add(lid);
        // vents / label
        for (let k = 0; k < 3; k++) {
          const v = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.035, 0.03), mats.metalDark);
          v.position.set(0, 0.95 - k * 0.1, 0.34);
          g.add(v);
        }
        const lab = stencil(i % 2 ? 'TOOL 04' : 'SPARES', { height: 0.14, size: 130, color: '#22252a', x: 0, y: 0.6, z: 0.34 });
        g.add(lab);
        // cable reel
        const reel = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.14, 6, 18), mats.rubber);
        reel.rotation.y = PI / 2;
        reel.position.set(1.0, 0.4, 0.1);
        reel.castShadow = true;
        g.add(reel);
        const hubR = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.32, 10), mats.metalDark);
        hubR.rotation.z = PI / 2;
        hubR.position.set(1.0, 0.4, 0.1);
        g.add(hubR);
        const reelCable = K.cable([
          new THREE.Vector3(1.0, 0.1, 0.1),
          new THREE.Vector3(0.2, 0.05, -0.9),
          new THREE.Vector3(-1.4, 0.03, -1.8)
        ], 0.03, mats.rubber, { segments: 12 });
        g.add(reelCable);
        // small beacon / strobe (only for one)
        if (i === 0) {
          const be = K.beacon(0xffb26b, 0.75, { coreSize: 0.05, speed: 1.1 });
          be.position.set(0, 1.42, 0);
          g.add(be);
          anim.beacons.push(be);
        }
      });
    })();

    /* ================================================================ */
    /* Sagging cables between modules                                   */
    /* ================================================================ */
    (function buildCables() {
      function sag(a, b, sagK, n, radius, mat) {
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const x = U.lerp(a.x, b.x, t);
          const z = U.lerp(a.z, b.z, t);
          const y = U.lerp(a.y, b.y, t) - Math.sin(t * PI) * sagK;
          pts.push(new THREE.Vector3(x, y, z));
        }
        return K.cable(pts, radius || 0.025, mat || mats.rubber, { segments: n * 3 });
      }
      // hub <-> hab
      root.add(sag(new THREE.Vector3(-8.0, 4.2, 1.5), new THREE.Vector3(-14.5, 3.6, 5.2), 1.3, 10, 0.035, mats.rubber));
      root.add(sag(new THREE.Vector3(-7.7, 3.4, 2.6), new THREE.Vector3(-14.0, 3.0, 6.6), 1.1, 10, 0.028, mats.metalDark));
      // hub <-> lab
      root.add(sag(new THREE.Vector3(7.8, 3.8, 3.2), new THREE.Vector3(13.6, 3.2, 7.0), 0.9, 10, 0.032, mats.rubber));
      // hub <-> airlock
      root.add(sag(new THREE.Vector3(1.4, 5.2, 8.4), new THREE.Vector3(1.9, 5.3, 13.8), 0.55, 8, 0.03, mats.metalDark));
      // hub <-> greenhouse
      root.add(sag(new THREE.Vector3(8.2, 2.9, -3.6), new THREE.Vector3(21.7, 3.8, -4.2), 1.6, 12, 0.03, mats.rubber));
      // hub <-> dish (long, low)
      root.add(sag(new THREE.Vector3(7.6, 2.4, -5.6), new THREE.Vector3(21.0, 2.0, -20.6), 2.1, 14, 0.03, mats.rubber));
      // hab <-> airlock
      root.add(sag(new THREE.Vector3(-14.6, 3.4, 10.6), new THREE.Vector3(-4.4, 4.2, 14.4), 1.4, 12, 0.026, mats.metalDark));
      // solar <-> hub
      root.add(sag(new THREE.Vector3(-25.4, 2.4, -1.2), new THREE.Vector3(-11.0, 2.2, 0.5), 1.6, 12, 0.032, mats.rubber));
      // landing <-> hub (the long feed line on low posts)
      const linePts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const x = U.lerp(-13.0, -6.0, t);
        const z = U.lerp(-23.0, -10.6, t);
        linePts.push(new THREE.Vector3(x, 0.42 + GY(x, z), z));
      }
      root.add(K.cable(linePts, 0.055, mats.metalDark, { segments: 32 }));
      // support posts along that feed line
      for (let i = 0; i < 5; i++) {
        const t = (i + 1) / 6;
        const x = U.lerp(-13.0, -6.0, t);
        const z = U.lerp(-23.0, -10.6, t);
        const post = K.cylinder(0.05, 0.06, 0.42, mats.metalDark, 5);
        post.position.set(x, 0.21 + GY(x, z), z);
        root.add(post);
      }
      // dish <-> greenhouse
      root.add(sag(new THREE.Vector3(21.4, 1.6, -18.6), new THREE.Vector3(23.0, 2.0, -12.0), 0.8, 8, 0.028, mats.rubber));
    })();

    /* ================================================================ */
    /* Scannables + archive terminal                                   */
    /* ================================================================ */
    const lore = MG.lore || {};
    function reg(id, label, x, z, y, radius, kind, focusY) {
      scannables.push({
        id, label, category: 'station',
        position: new THREE.Vector3(x, y == null ? PAD_Y : y, z),
        radius: radius || 14,
        focusY: focusY == null ? PAD_Y + 3 : focusY,
        kind: kind || ''
      });
    }
    reg('hub', (lore.hub && lore.hub.title) || '中央枢纽 · 静海站', 0, 0, PAD_Y, 16, (lore.hub && lore.hub.kind) || '结构', PAD_Y + 4.5);
    reg('hab', (lore.hab && lore.hab.title) || '居住舱', -19, 6, PAD_Y, 14, (lore.hab && lore.hab.kind) || '居住', PAD_Y + 3.2);
    reg('lab', (lore.lab && lore.lab.title) || '实验室', 17, 9, PAD_Y, 13, (lore.lab && lore.lab.kind) || '科研', PAD_Y + 3.0);
    reg('greenhouse', (lore.greenhouse && lore.greenhouse.title) || '温室', 26, -7, PAD_Y, 12, (lore.greenhouse && lore.greenhouse.kind) || '生态', PAD_Y + 2.4);
    reg('airlock', (lore.airlock && lore.airlock.title) || '气闸', 0, 17, PAD_Y, 13, (lore.airlock && lore.airlock.kind) || '通道', PAD_Y + 2.6);
    reg('solar', (lore.solar && lore.solar.title) || '太阳能阵列', -33, -4, PAD_Y, 16, (lore.solar && lore.solar.kind) || '能源', PAD_Y + 1.4);
    reg('dish', (lore.dish && lore.dish.title) || '深空天线', 24, -23, PAD_Y, 15, (lore.dish && lore.dish.kind) || '通信', PAD_Y + 7.0);
    reg('landing', (lore.landing && lore.landing.title) || '降落场', -13, -30, PAD_Y, 16, (lore.landing && lore.landing.kind) || '起降', PAD_Y + 2.4);
    reg('cargo', (lore.cargo && lore.cargo.title) || '货运场', 30, 24, PAD_Y, 15, (lore.cargo && lore.cargo.kind) || '物流', PAD_Y + 1.8);
    reg('archive', (lore.archive && lore.archive.title) || '档案终端', L.archive.x, L.archive.z, PAD_Y + 1.5, 10, (lore.archive && lore.archive.kind) || '档案', PAD_Y + 1.9);

    if (ctx.terminals) {
      ctx.terminals.push({
        id: 'archive',
        position: new THREE.Vector3(L.archive.x, PAD_Y + 1.6, L.archive.z),
        label: '档案终端'
      });
    }

    /* ================================================================ */
    /* Flags + update                                                   */
    /* ================================================================ */
    const flags = {
      station: true, modules: 9, archive: { x: L.archive.x, y: PAD_Y + 1.6, z: L.archive.z }
    };
    const _v = new THREE.Vector3();
    let flickerAccum = 0;
    let flickerHeld = 0;

    function update(dt, t) {
      // radar spin
      if (anim.radar) anim.radar.rotation.y = t * 0.55;
      // dish tracks slowly, hesitation every cycle, like the log says
      if (anim.dishHead) {
        anim.dishHead.rotation.y = Math.sin(t * 0.09) * 1.25 + t * 0.012;
        anim.dishHead.rotation.z = Math.sin(t * 0.13) * 0.05;
      }
      // beacons
      const list = anim.beacons;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b && b.userData && b.userData.update) b.userData.update(t, 1);
      }
      // broken floodlight by the airlock: irregular flicker
      if (anim.airlockLight) {
        flickerAccum += dt;
        if (flickerAccum > 0.06) {
          flickerAccum = 0;
          const n = U.noise2(t * 5.2, 3.1, 9);
          const on = n > 0.52 ? 1 : (n > 0.46 ? 0.3 : 0.05);
          flickerHeld = on;
        }
        const cone = anim.airlockCone;
        if (cone && cone.material) cone.material.opacity = 0.05 + flickerHeld * 0.11;
        if (anim.airlockBeacon) {
          anim.airlockBeacon.userData.glow.material.opacity = 0.25 + flickerHeld * 0.7;
        }
      }
      // grow lights breathe
      if (anim.growMat) {
        anim.growMat.emissiveIntensity = 1.8 + Math.sin(t * 0.9) * 0.4 + Math.sin(t * 2.3 + 1.0) * 0.08;
      }
      if (anim.growLight) {
        anim.growLight.userData.glow.material.opacity = 0.55 + Math.sin(t * 0.9) * 0.16;
      }
      if (anim.growSpill) anim.growSpill.material.opacity = 0.22 + Math.sin(t * 0.9) * 0.06;
      // archive screens pulse subtly
      for (let i = 0; i < anim.screens.length; i++) {
        const m = anim.screens[i].material;
        if (m && m.emissiveIntensity != null) m.emissiveIntensity = 1.15 + Math.sin(t * 2.6 + i) * 0.12;
      }
      if (anim.scrGlow) anim.scrGlow.material.opacity = 0.26 + Math.sin(t * 2.6) * 0.05;
      if (anim.holo) { anim.holo.rotation.y = Math.sin(t * 0.7) * 0.07; anim.holo.position.y = 2.95 + Math.sin(t * 1.3) * 0.03; }
      // crane idles in tiny increments
      if (anim.craneHead) anim.craneHead.rotation.y = 0.9 + Math.sin(t * 0.3) * 0.22;
      // hub warm pool breathes with the night cycle
      if (anim.hubWarm) anim.hubWarm.intensity = 5.0 + Math.sin(t * 0.6) * 0.7;
    }

    return { group: root, update, flags };
  };
})();

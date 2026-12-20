/*
 * SELENE-Δ — tech.js
 * Floating sci-fi technology and the story's payoff:
 *   数据棱镜 data prisms · 中继信标 relay beacons · 无名方碑 the monolith ·
 *   ambient holograms over the outpost · scanning shockwave pulses.
 * Classic script. Registers MG.systems.tech. Uses global THREE r160 + MG.kit.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const P = MG.CONFIG.palette;
  const L = MG.CONFIG.layout;
  const TAU = U.TAU;

  const tech = (MG.systems.tech = {});

  /* ================================================================== */
  /*  Procedural textures                                               */
  /* ================================================================== */
  let _tex = null;
  function getTex() {
    if (_tex) return _tex;
    const t = (_tex = {});

    // Soft vertical light column: bright at the base, feathered edges, fades upward.
    t.beam = U.drawCanvas(64, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gy = g.createLinearGradient(0, h, 0, 0);
      gy.addColorStop(0, 'rgba(255,255,255,1)');
      gy.addColorStop(0.05, 'rgba(255,255,255,0.82)');
      gy.addColorStop(0.3, 'rgba(255,255,255,0.3)');
      gy.addColorStop(0.72, 'rgba(255,255,255,0.08)');
      gy.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gy;
      g.fillRect(0, 0, w, h);
      const gx = g.createLinearGradient(0, 0, w, 0);
      gx.addColorStop(0, 'rgba(0,0,0,0)');
      gx.addColorStop(0.3, 'rgba(0,0,0,1)');
      gx.addColorStop(0.7, 'rgba(0,0,0,1)');
      gx.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = gx;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }, { srgb: true });

    // Traveling energy band (repeat-wrapped).
    t.band = U.drawCanvas(32, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(255,255,255,0)');
      grd.addColorStop(0.32, 'rgba(255,255,255,0.08)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0.9)');
      grd.addColorStop(0.68, 'rgba(255,255,255,0.08)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }, { srgb: true, repeat: [1, 1] });

    t.rune = makeRuneTexture(0xA17E);
    t.runeBack = makeRuneTexture(0x51C3, true);
    t.carve = makeCarveTexture(0x2C9F);
    t.ground = makeGroundTexture();
    t.lens = makeLensTexture();
    t.beamSoft = U.drawCanvas(64, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gy = g.createLinearGradient(0, h, 0, 0);
      gy.addColorStop(0, 'rgba(255,255,255,0)');
      gy.addColorStop(0.18, 'rgba(255,255,255,0.42)');
      gy.addColorStop(0.5, 'rgba(255,255,255,0.2)');
      gy.addColorStop(0.82, 'rgba(255,255,255,0.06)');
      gy.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gy;
      g.fillRect(0, 0, w, h);
      const gx = g.createLinearGradient(0, 0, w, 0);
      gx.addColorStop(0, 'rgba(0,0,0,0)');
      gx.addColorStop(0.33, 'rgba(0,0,0,1)');
      gx.addColorStop(0.67, 'rgba(0,0,0,1)');
      gx.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = gx;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }, { srgb: true });

    t.mote = U.radialTexture(64, [
      [0, 'rgba(255,255,255,0.95)'], [0.3, 'rgba(190,255,244,0.5)'],
      [0.7, 'rgba(124,247,230,0.12)'], [1, 'rgba(124,247,230,0)']
    ], { srgb: true });
    return t;
  }

  function runeGlyph(g, x, y, s, rnd, alpha) {
    g.save();
    g.translate(x, y);
    g.strokeStyle = 'rgba(255,255,255,' + alpha + ')';
    g.lineWidth = 1.6 + rnd() * 2.2;
    g.lineCap = 'round';
    const k = Math.floor(rnd() * 7);
    g.beginPath();
    if (k === 0) { g.moveTo(-s, s); g.lineTo(0, -s); g.lineTo(s, s); }
    else if (k === 1) { g.arc(0, 0, s * 0.8, 0.4, 4.9); g.moveTo(-s, 0); g.lineTo(s, 0); }
    else if (k === 2) { g.moveTo(-s, -s); g.lineTo(s, -s); g.lineTo(0, s * 0.85); }
    else if (k === 3) {
      g.moveTo(0, -s); g.lineTo(0, s);
      g.moveTo(-s, -s * 0.32); g.lineTo(s, -s * 0.32);
      g.moveTo(-s * 0.62, s * 0.52); g.lineTo(s * 0.62, s * 0.52);
    } else if (k === 4) {
      g.arc(0, 0, s * 0.72, 0, TAU);
      g.moveTo(0, -s * 0.72); g.lineTo(0, s * 0.72);
    } else if (k === 5) {
      g.moveTo(-s * 0.8, -s); g.lineTo(s * 0.8, -s * 0.2);
      g.lineTo(-s * 0.8, s * 0.35); g.lineTo(s * 0.8, s);
    } else {
      g.moveTo(-s, -s * 0.5); g.lineTo(0, s * 0.6);
      g.moveTo(s, -s * 0.5); g.lineTo(0, s * 0.6);
      g.arc(0, -s * 0.25, s * 0.24, 0, TAU);
    }
    g.stroke();
    g.restore();
  }

  function makeRuneTexture(seed, flip) {
    const W = 256, H = 1024;
    return U.drawCanvas(W, H, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const rnd = U.rng(seed);
      // Long vertical spine strokes
      g.lineCap = 'round';
      const cols = [0.295, 0.705];
      for (const cx of cols) {
        let y = 22 + rnd() * 40;
        while (y < h - 40) {
          const len = 20 + rnd() * 74;
          g.globalAlpha = 0.22 + rnd() * 0.5;
          g.strokeStyle = 'rgba(255,255,255,1)';
          g.lineWidth = 1.4 + rnd() * 2.2;
          const jx = (rnd() - 0.5) * 10;
          g.beginPath();
          g.moveTo(cx * w + jx, y);
          g.lineTo(cx * w + jx + (rnd() - 0.5) * 6, Math.min(h - 10, y + len));
          g.stroke();
          y += len + 12 + rnd() * 34;
        }
      }
      g.globalAlpha = 1;
      // Glyph stacks in the two columns between carved channels
      for (let ci = 0; ci < cols.length; ci++) {
        let y = 34;
        while (y < h - 34) {
          const s = 13 + rnd() * 9;
          runeGlyph(g, cols[ci] * w + (rnd() - 0.5) * 16, y, s, rnd, 0.35 + rnd() * 0.55);
          y += s * 2.4 + 10 + rnd() * 20;
        }
      }
      // horizontal tick bands
      for (let i = 0; i < 16; i++) {
        const y = 24 + rnd() * (h - 48);
        const x0 = 0.09 * w, x1 = 0.91 * w;
        g.globalAlpha = 0.08 + rnd() * 0.22;
        g.strokeStyle = 'rgba(255,255,255,1)';
        g.lineWidth = 1.2;
        g.beginPath();
        const m = x0 + (x1 - x0) * rnd();
        g.moveTo(x0, y); g.lineTo(m, y);
        g.moveTo(m + 12, y); g.lineTo(x1, y);
        g.stroke();
      }
      // bright frame edges
      g.globalAlpha = 0.55;
      g.strokeStyle = 'rgba(255,255,255,1)';
      g.lineWidth = 2;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.globalAlpha = 1;
      if (flip) {
        // second pass erased elsewhere: mirror the texture so faces differ
        g.save();
        g.globalCompositeOperation = 'destination-over';
        g.restore();
      }
    }, { srgb: true });
  }

  function makeCarveTexture(seed) {
    const W = 256, H = 1024;
    return U.drawCanvas(W, H, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const rnd = U.rng(seed);
      // Three recessed vertical channels cut into the basalt
      const grooves = [[0.085, 20], [0.493, 26], [0.9, 20]];
      for (const [fx, gw] of grooves) {
        const x = fx * w - gw / 2;
        g.fillStyle = 'rgba(0,0,0,0.94)';
        g.fillRect(x, 0, gw, h);
        // inner lip highlight and shadow
        g.fillStyle = 'rgba(170,195,245,0.2)';
        g.fillRect(x + gw, 0, 2, h);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fillRect(x - 2, 0, 2, h);
        // tiny rivets / notches inside the channel
        g.fillStyle = 'rgba(110,140,190,0.13)';
        for (let y = 24; y < h; y += 46) {
          g.fillRect(x + gw * 0.35, y + rnd() * 12, gw * 0.3, 2);
        }
      }
      // horizontal seams / cracks
      for (let i = 0; i < 14; i++) {
        const y = 20 + rnd() * (h - 40);
        g.fillStyle = 'rgba(0,0,0,' + (0.25 + rnd() * 0.45) + ')';
        let x = 0;
        while (x < w) {
          const seg = 12 + rnd() * 46;
          if (rnd() > 0.28) g.fillRect(x, y + (rnd() - 0.5) * 3, seg, 1 + rnd() * 2);
          x += seg + 4 + rnd() * 20;
        }
      }
      // edge grime
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0.55)');
      grd.addColorStop(0.17, 'rgba(0,0,0,0)');
      grd.addColorStop(0.83, 'rgba(0,0,0,0)');
      grd.addColorStop(1, 'rgba(0,0,0,0.55)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }, { srgb: true });
  }

  function makeGroundTexture() {
    const S = 1024;
    return U.drawCanvas(S, S, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const c = w / 2;
      const R = w / 2;
      g.lineCap = 'round';
      const ring = (r, lw, a) => {
        g.beginPath();
        g.arc(c, c, r, 0, TAU);
        g.strokeStyle = 'rgba(255,255,255,' + a + ')';
        g.lineWidth = lw;
        g.stroke();
      };
      const dashed = (r, lw, a, n, duty) => {
        g.strokeStyle = 'rgba(255,255,255,' + a + ')';
        g.lineWidth = lw;
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * TAU, a1 = a0 + (TAU / n) * duty;
          g.beginPath();
          g.arc(c, c, r, a0, a1);
          g.stroke();
        }
      };
      // outer broken ring
      dashed(R * 0.955, 3, 0.35, 6, 0.72);
      ring(R * 0.86, 2, 0.22);
      // tick band
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * TAU;
        const long = i % 8 === 0 ? 26 : 12;
        const r0 = R * 0.80, r1 = R * 0.80 + long;
        g.strokeStyle = 'rgba(255,255,255,' + (long > 12 ? 0.62 : 0.3) + ')';
        g.lineWidth = long > 12 ? 3.4 : 2;
        g.beginPath();
        g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
        g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
        g.stroke();
      }
      dashed(R * 0.76, 2, 0.42, 48, 0.55);
      ring(R * 0.735, 1.6, 0.28);
      // glyph ring
      const rnd = U.rng(0x7A11);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU + 0.1;
        const rr = R * 0.655;
        runeGlyph(g, c + Math.cos(a) * rr, c + Math.sin(a) * rr, 13 + rnd() * 5, rnd, 0.3 + rnd() * 0.35);
      }
      // 8 spokes
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + TAU / 16;
        const r0 = R * 0.2, r1 = R * 0.52;
        g.strokeStyle = 'rgba(255,255,255,0.20)';
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
        g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
        g.stroke();
        // spoke head diamond
        g.fillStyle = 'rgba(255,255,255,0.36)';
        g.save();
        g.translate(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
        g.rotate(a);
        g.fillRect(-5, -5, 10, 10);
        g.restore();
      }
      ring(R * 0.52, 2.6, 0.5);
      ring(R * 0.485, 1.2, 0.2);
      // inner polygon
      const pr = R * 0.28, n = 12;
      g.strokeStyle = 'rgba(255,255,255,0.36)';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const x = c + Math.cos(a) * pr, y = c + Math.sin(a) * pr;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      ring(R * 0.16, 1.6, 0.22);
      // center constellation dots
      g.fillStyle = 'rgba(255,255,255,0.5)';
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + 0.4;
        g.beginPath();
        g.arc(c + Math.cos(a) * R * 0.09, c + Math.sin(a) * R * 0.09, 2.6, 0, TAU);
        g.fill();
      }
    }, { srgb: true });
  }

  function makeLensTexture() {
    const S = 256;
    return U.drawCanvas(S, S, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const c = w / 2;
      const grd = g.createRadialGradient(c, c, w * 0.24, c, c, w * 0.5);
      grd.addColorStop(0, 'rgba(255,255,255,0)');
      grd.addColorStop(0.68, 'rgba(255,255,255,0)');
      grd.addColorStop(0.80, 'rgba(220,250,255,0.34)');
      grd.addColorStop(0.9, 'rgba(180,235,255,0.12)');
      grd.addColorStop(1, 'rgba(180,235,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(235,250,255,0.50)';
      g.lineWidth = 1.4;
      for (const r of [0.365, 0.395, 0.425]) {
        g.beginPath();
        g.arc(c, c, w * r, 0, TAU);
        g.stroke();
      }
      g.strokeStyle = 'rgba(235,250,255,0.22)';
      g.lineWidth = 1;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        g.beginPath();
        g.moveTo(c + Math.cos(a) * w * 0.35, c + Math.sin(a) * w * 0.35);
        g.lineTo(c + Math.cos(a) * w * 0.48, c + Math.sin(a) * w * 0.48);
        g.stroke();
      }
    }, { srgb: true });
  }

  /* ================================================================== */
  /*  Small geometry helpers                                            */
  /* ================================================================== */
  function additiveMat(opts) {
    return new THREE.MeshBasicMaterial(Object.assign({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false, fog: false
    }, opts || {}));
  }

  /** Non-indexed triangle list → flat-shaded geometry. */
  function triGeo(tris, uvs) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris), 3));
    if (uvs) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Tapered chamfered monolith body. profile = [{y, hw, hd, c, x?, z?}]
   * Faces are auto-oriented outward via the centroid test.
   */
  function loftGeometry(profile, topCap) {
    const rings = profile.map((p) => {
      const hw = p.hw, hd = p.hd;
      const cc = Math.min(p.c == null ? 0.2 : p.c, Math.min(hw, hd) * 0.85);
      return {
        y: p.y, x: p.x || 0, z: p.z || 0,
        pts: [
          [hw - cc, hd], [hw, hd - cc], [hw, -hd + cc], [hw - cc, -hd],
          [-hw + cc, -hd], [-hw, -hd + cc], [-hw, hd - cc], [-hw + cc, hd]
        ]
      };
    });
    const pos = [], uv = [];
    const y0 = rings[0].y, y1 = rings[rings.length - 1].y;
    const W = (r, i) => [r.x + r.pts[i][0], r.y, r.z + r.pts[i][1]];
    // u coordinate around the perimeter (each of the 8 faces takes 1/8 of the ring)
    const UU = (r, i) => (i / 8);
    const push = (a, b, c, cap, ua, ub, uc) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const mx = (a[0] + b[0] + c[0]) / 3, mz = (a[2] + b[2] + c[2]) / 3;
      const outward = cap ? ny : nx * mx + nz * mz;
      if (outward >= 0) { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]); }
      else { pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]); uv.push(ua[0], ua[1], uc[0], uc[1], ub[0], ub[1]); }
    };
    for (let k = 0; k < rings.length - 1; k++) {
      const A = rings[k], B = rings[k + 1];
      const vA = (A.y - y0) / (y1 - y0), vB = (B.y - y0) / (y1 - y0);
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        const a0 = W(A, i), a1 = W(A, j), b0 = W(B, i), b1 = W(B, j);
        push(a0, b0, a1, false, [UU(A, i), vA], [UU(B, i), vB], [UU(A, j), vA]);
        push(b0, b1, a1, false, [UU(B, i), vB], [UU(B, j), vB], [UU(A, j), vA]);
      }
    }
    if (topCap !== false) {
      const top = rings[rings.length - 1];
      const c = [top.x, top.y, top.z];
      for (let i = 0; i < 8; i++) push(c, W(top, i), W(top, (i + 1) % 8), true, [0.5, 1], [i / 8, 1], [(i + 1) / 8, 1]);
    }
    return triGeo(pos, uv);
  }

  /**
   * A UV-mapped ribbon that hugs a monolith face across the profile heights.
   * side: 'front' (+Z) | 'back' (−Z) | 'left' (−X) | 'right' (+X)
   * inset: fraction of the flat face width covered; offset: outward mm.
   */
  function faceRibbon(profile, side, inset, offset, v0, v1) {
    const pos = [], uvs = [], idx = [];
    const n = profile.length;
    const off = offset == null ? 0.025 : offset;
    const a = v0 == null ? 0.02 : v0, b = v1 == null ? 0.98 : v1;
    for (let k = 0; k < n; k++) {
      const p = profile[k];
      const span = (side === 'front' || side === 'back')
        ? (p.hw - (p.c == null ? 0.2 : p.c)) * inset
        : (p.hd - (p.c == null ? 0.2 : p.c)) * inset;
      const v = a + (b - a) * (k / (n - 1));
      if (side === 'front' || side === 'back') {
        const zz = (p.z || 0) + (p.hd + off) * (side === 'front' ? 1 : -1);
        const x = p.x || 0;
        pos.push(x - span, p.y, zz, x + span, p.y, zz);
      } else {
        const xx = (p.x || 0) + (p.hw + off) * (side === 'right' ? 1 : -1);
        const z = p.z || 0;
        pos.push(xx, p.y, z - span, xx, p.y, z + span);
      }
      uvs.push(0, v, 1, v);
    }
    for (let k = 0; k < n - 1; k++) {
      const i0 = k * 2, i1 = i0 + 1, i2 = i0 + 2, i3 = i0 + 3;
      idx.push(i0, i2, i1, i1, i2, i3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /** Terrain-conforming disc used as a ground decal. */
  function groundDecal(cx, cz, radius, radialSegs, angularSegs, lift) {
    const pos = [], uvs = [], idx = [];
    const R = radialSegs || 10, A = angularSegs || 96;
    for (let ri = 0; ri <= R; ri++) {
      const rr = (ri / R) * radius;
      for (let si = 0; si <= A; si++) {
        const a = (si / A) * TAU;
        const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        pos.push(x, MG.world.heightAt(x, z) + (lift == null ? 0.13 : lift), z);
        uvs.push((x - cx) / (2 * radius) + 0.5, (z - cz) / (2 * radius) + 0.5);
      }
    }
    for (let ri = 0; ri < R; ri++) {
      for (let si = 0; si < A; si++) {
        const a0 = ri * (A + 1) + si, a1 = a0 + 1;
        const b0 = (ri + 1) * (A + 1) + si, b1 = b0 + 1;
        idx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(idx);
    return geo;
  }

  function makeColumn(radius, height, color, opacity, tex) {
    const geo = new THREE.CylinderGeometry(radius * 0.72, radius, height, 18, 1, true);
    geo.translate(0, height / 2, 0);
    const mat = additiveMat({ color: color, map: tex || getTex().beam, opacity: opacity });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 7;
    m.castShadow = false; m.receiveShadow = false;
    return m;
  }

  /* ================================================================== */
  /*  Shared scratch                                                    */
  /* ================================================================== */
  const _v = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _m = new THREE.Matrix4();
  const _col = new THREE.Color();
  const _e = new THREE.Euler();
  const CYAN = new THREE.Color(P.cyan);
  const CYAN_DEEP = new THREE.Color(P.cyanDeep);
  const VIOLET = new THREE.Color(P.violet);
  const ORANGE = new THREE.Color(P.orange);
  const RING_GEO = new THREE.TorusGeometry(1, 0.018, 5, 52);
  const RING_GEO_THICK = new THREE.TorusGeometry(1, 0.05, 6, 52);
  const updaters = [];

  function addUpdater(fn) { updaters.push(fn); }

  /* ================================================================== */
  /*  Data prisms (数据棱镜)                                            */
  /* ================================================================== */
  const shardMats = {};
  function buildShardMats() {
    if (shardMats.ready) return;
    const kitMats = MG.kit.mats;
    shardMats.core = new THREE.MeshStandardMaterial({
      color: 0x0b2c38, emissive: 0x2fd8cc, emissiveIntensity: 0.75,
      roughness: 0.12, metalness: 0.55, flatShading: true,
      envMap: MG.kit.envMap || null, envMapIntensity: 1.4
    });
    shardMats.coreInner = new THREE.MeshBasicMaterial({ color: 0xd9fff8, toneMapped: false });
    shardMats.shell = new THREE.MeshPhysicalMaterial({
      color: 0xbff6ff, transparent: true, opacity: 0.1, roughness: 0.04, metalness: 0.0,
      envMap: MG.kit.envMap || null, envMapIntensity: 2.4,
      clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false, side: THREE.DoubleSide
    });
    shardMats.wire = new THREE.LineBasicMaterial({
      color: 0xa8fff2, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    });
    shardMats.ring = new THREE.MeshBasicMaterial({
      color: 0x8ef8e8, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, side: THREE.DoubleSide
    });
    shardMats.ring2 = shardMats.ring.clone();
    shardMats.ring2.color.setHex(0xffffff); shardMats.ring2.opacity = 0.25;
    shardMats.mote = additiveMat({ color: 0xb8fff6, map: getTex().mote, opacity: 0.9 });
    shardMats.burst = additiveMat({ color: 0xd8fff8, map: getTex().mote, opacity: 1 });
    shardMats.column = additiveMat({ color: 0x7cf7e6, map: getTex().beam, opacity: 0.22 });
    shardMats.ready = true;
    shardMats.kit = kitMats;
  }

  function buildShard(cfg, index) {
    const T = getTex();
    const x = cfg.x, z = cfg.z;
    const groundY = MG.world.heightAt(x, z);
    const baseY = groundY + 1.62 + (index % 3) * 0.14;
    const group = new THREE.Group();
    group.position.set(x, baseY, z);
    const spin = new THREE.Group();
    group.add(spin);

    // faceted crystal core
    const crystalGeo = new THREE.IcosahedronGeometry(0.5, 0);
    crystalGeo.scale(1, 1.6, 1);
    const crystal = new THREE.Mesh(crystalGeo, shardMats.core);
    crystal.castShadow = true;
    spin.add(crystal);
    // bright cutting edges: a slightly larger wireframe crystal over the core
    const facetGeo = new THREE.IcosahedronGeometry(0.505, 0);
    facetGeo.scale(1, 1.6, 1);
    const facetEdges = new THREE.LineSegments(
      new THREE.WireframeGeometry(facetGeo),
      new THREE.LineBasicMaterial({ color: 0xe8fff8, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })
    );
    spin.add(facetEdges);
    // tiny white-hot seed inside
    const seed = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), shardMats.coreInner);
    spin.add(seed);
    // outer glass shell (slightly larger, flat shaded)
    const shellGeo = new THREE.OctahedronGeometry(0.62, 1);
    shellGeo.scale(1, 1.5, 1);
    const shell = new THREE.Mesh(shellGeo, shardMats.shell);
    shell.renderOrder = 4;
    spin.add(shell);
    // wire frame cage
    const cageGeo = new THREE.IcosahedronGeometry(0.86, 0);
    cageGeo.scale(1, 1.18, 1);
    const cageMat = new THREE.LineBasicMaterial({
      color: 0x8ef8e8, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false
    });
    const cage = new THREE.LineSegments(new THREE.WireframeGeometry(cageGeo), cageMat);
    spin.add(cage);

    // rotating rings
    const ringA = new THREE.Mesh(RING_GEO_THICK, shardMats.ring);
    ringA.scale.setScalar(0.82);
    ringA.rotation.x = Math.PI / 2 + 0.34;
    ringA.renderOrder = 5;
    group.add(ringA);
    const ringB = new THREE.Mesh(RING_GEO, shardMats.ring2);
    ringB.scale.setScalar(0.62);
    ringB.rotation.set(0.5, 0.2, 1.1);
    ringB.renderOrder = 5;
    group.add(ringB);
    // small satellite chip marker orbiting
    const chip = new THREE.Mesh(new THREE.TetrahedronGeometry(0.085, 0), shardMats.core);
    group.add(chip);

    // glow
    const glow = U.glowSprite(0x7cf7e6, 2.4, 1.0, { fog: false });
    glow.material.opacity = 0.38;
    group.add(glow);
    const hot = U.glowSprite(0xffffff, 0.95, 0.8, { fog: false });
    hot.material.opacity = 0.22;
    spin.add(hot);

    // faint light column, visible from distance
    const columnMat = new THREE.MeshBasicMaterial({
      map: T.beam, color: 0x7cf7e6, transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
    });
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.36, 6.4, 14, 1, true),
      columnMat
    );
    column.geometry.translate(0, 3.2, 0);
    column.position.y = -1.48;
    column.renderOrder = 6;
    group.add(column);
    // broad soft ground pool at the foot of the column
    const pool = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.mote, color: 0x7cf7e6, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.12, toneMapped: false
    }));
    pool.scale.set(2.2, 2.2, 1);
    pool.position.set(0, groundY + 0.07 - baseY, 0);
    group.add(pool);
    const groundGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.mote, color: 0x7cf7e6, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.16, toneMapped: false
    }));
    groundGlow.scale.set(2.6, 2.6, 1);
    groundGlow.position.set(0, groundY + 0.09 - baseY, 0);
    group.add(groundGlow);

    // orbiting motes
    const motes = [];
    const rnd = U.rng(0x5A0 + index * 97);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({
        map: T.mote, color: 0xcffff8, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false
      }));
      m.scale.setScalar(0.13 + rnd() * 0.13);
      m.material.opacity = 0.55 + rnd() * 0.35;
      group.add(m);
      motes.push({
        obj: m, r: 1.05 + rnd() * 0.65, speed: (0.18 + rnd() * 0.3) * (rnd() > 0.5 ? 1 : -1),
        phase: rnd() * TAU, yAmp: 0.35 + rnd() * 0.5, tilt: (rnd() - 0.5) * 0.7
      });
    }

    // animation / burst scratch
    const state = {
      id: cfg.id, group, collected: false,
      phase: index * 0.83 + (x + z) * 0.013,
      show: 0, burst: 0, burstRing: 0, flash: 0,
      flashSprite: U.glowSprite(0xffffff, 0.1, 1.0, { fog: false })
    };
    state.flashSprite.material.opacity = 0;
    group.add(state.flashSprite);
    const ringFx = new THREE.Mesh(
      new THREE.RingGeometry(0.965, 1.0, 72, 1),
      new THREE.MeshBasicMaterial({
        color: 0xcffff8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false, side: THREE.DoubleSide
      })
    );
    ringFx.scale.setScalar(0.01);
    ringFx.rotation.x = -Math.PI / 2;
    ringFx.material.opacity = 0;
    ringFx.renderOrder = 6;
    group.add(ringFx);
    state.ringFx = ringFx;

    return {
      state, group, spin, ringA, ringB, chip, motes, glow, hot, column, groundGlow, seed, baseY, shell, cage,
      ringFx, flashSprite: state.flashSprite
    };
  }

  function updateShard(sh, dt, t) {
    const S = sh.state;
    if (S.collected && S.burst <= 0 && S.show <= 0) { sh.group.visible = false; return; }
    sh.group.visible = true;
    const bob = Math.sin(t * 0.95 + S.phase) * 0.16;
    const tilt = Math.sin(t * 0.55 + S.phase * 1.3) * 0.09;
    sh.group.position.y = sh.baseY + bob;
    sh.group.rotation.y = t * 0.22 + S.phase;
    sh.group.rotation.z = tilt;

    sh.spin.rotation.y = t * 0.9 + S.phase;
    sh.spin.rotation.x = Math.sin(t * 0.4 + S.phase) * 0.2;
    sh.ringA.rotation.z = t * 1.4 + S.phase;
    sh.ringA.rotation.y = Math.sin(t * 0.6 + S.phase) * 0.3;
    sh.ringB.rotation.z = -t * 1.9 + S.phase;
    sh.ringB.rotation.x = 0.5 + Math.sin(t * 0.7) * 0.35;
    sh.chip.position.set(
      Math.cos(t * 1.7 + S.phase) * 1.0,
      Math.sin(t * 1.1 + S.phase) * 0.5,
      Math.sin(t * 1.7 + S.phase) * 1.0
    );
    sh.chip.rotation.set(t * 2.1, t * 1.4, 0);

    for (let i = 0; i < sh.motes.length; i++) {
      const m = sh.motes[i];
      const a = t * m.speed + m.phase;
      m.obj.position.set(
        Math.cos(a) * m.r,
        Math.sin(a * 1.3 + m.phase) * m.yAmp,
        Math.sin(a) * m.r * (1 - m.tilt * 0.4)
      );
    }

    const flick = 0.86 + 0.14 * Math.sin(t * 2.7 + S.phase * 3.1) + (Math.sin(t * 17 + S.phase) > 0.96 ? -0.22 : 0);
    sh.glow.material.opacity = 0.36 * flick * (S.show > 0 ? 1 : 0.4);
    sh.hot.material.opacity = 0.2 * flick;
    sh.column.material.opacity = (0.07 + 0.02 * flick) * (0.78 + 0.22 * Math.sin(t * 0.7 + S.phase));

    // collect burst: implode the crystal, expand ring, flash
    if (S.burst > 0) {
      S.burst = Math.max(0, S.burst - dt * 2.2);
      const k = 1 - S.burst;            // 0 → 1
      const s = Math.max(0.001, Math.pow(1 - U.saturate(k * 1.9), 2));
      sh.spin.scale.setScalar(s);
      sh.spin.rotation.y = t * 1 + k * 9;
      sh.ringA.scale.setScalar(0.82 * (1 + k * 0.8));
      sh.ringB.scale.setScalar(0.62 * (1 + k * 1.2));
      sh.state.ringFx.scale.setScalar(0.5 + U.easeOutCubic(U.saturate(k * 1.25)) * 3.6);
      sh.state.ringFx.material.opacity = (1 - k) * 0.7;
      sh.state.ringFx.rotation.z += dt * 2.4;
      sh.state.flashSprite.material.opacity = Math.max(0, 1 - k * 2.2) * 0.6;
      sh.state.flashSprite.scale.setScalar(0.6 + k * 3.6);
      sh.glow.material.opacity = (1 - k) * 0.8 + 0.05;
      sh.glow.scale.setScalar(2.4 + k * 3.2);
      sh.hot.material.opacity = 0;
      sh.column.material.opacity = 0.1 * (1 - k);
      sh.groundGlow.material.opacity = 0.14 + (1 - k) * 0.32;
      if (S.burst <= 0) {
        S.burstRing = 0;
        sh.group.visible = false;
      }
      return;
    }
    sh.spin.scale.setScalar(1);
    sh.glow.scale.setScalar(3.9);
  }

  function collectShardVisual(sh, instant) {
    const S = sh.state;
    if (S.collected && (S.burst > 0 || instant)) return;
    S.collected = true;
    MG.state.shards.add(S.id);
    if (!instant) {
      S.burst = 1;
      S.show = 1;
      S.ringFx.material.opacity = 0.7;
      S.ringFx.scale.setScalar(0.5);
      S.flashSprite.material.opacity = 0.95;
      S.flashSprite.scale.setScalar(1);
    }
    MG.save();
  }

  /* ================================================================== */
  /*  Relay beacons (中继信标)                                          */
  /* ================================================================== */
  function buildRelayMats() {
    const K = MG.kit.mats;
    const T = getTex();
    return {
      base: new THREE.MeshStandardMaterial({
        color: 0x24272c, roughness: 0.86, metalness: 0.5,
        map: K.rock.map, envMap: MG.kit.envMap || null, envMapIntensity: 0.3
      }),
      mast: new THREE.MeshStandardMaterial({
        color: 0x33373d, roughness: 0.6, metalness: 0.72, envMap: MG.kit.envMap || null, envMapIntensity: 0.55
      }),
      dark: new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.72, metalness: 0.5 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.72, metalness: 0.42 }),
      ring: new THREE.MeshStandardMaterial({
        color: 0x444a52, roughness: 0.45, metalness: 0.85, envMap: MG.kit.envMap || null, envMapIntensity: 0.55
      }),
      ringGlow: function () {
        return new THREE.MeshStandardMaterial({
          color: 0x000000, emissive: 0x2bd6cf, emissiveIntensity: 0, roughness: 0.35, metalness: 0.4
        });
      },
      mastStrip: function () {
        const tex = T.band.clone();
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 3.4);
        tex.needsUpdate = true;
        return new THREE.MeshStandardMaterial({
          color: 0x0d1c1e, emissive: 0x7cf7e6, emissiveMap: tex, emissiveIntensity: 0.22,
          roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide
        });
      }
    };
  }

  function buildRelay(cfg, index) {
    const M = relayMats;
    const K = MG.kit;
    const KM = MG.kit.mats;
    const T = getTex();
    const x = cfg.x, z = cfg.z;
    const gy = MG.world.heightAt(x, z);
    const root = new THREE.Group();
    root.position.set(x, gy, z);
    root.rotation.y = index * 2.1 + 0.6;

    const H = 9.6;

    /* ---- Foundation: stepped tapered plinth ---- */
    const plinth = new THREE.Group();
    const step0 = K.cylinder(2.2, 2.75, 0.4, M.base, 8);
    step0.position.y = 0.15;
    const step1 = K.cylinder(1.75, 2.15, 0.45, M.base, 8);
    step1.position.y = 0.55;
    const step2 = K.cylinder(1.32, 1.62, 0.34, M.dark, 8);
    step2.position.y = 0.93;
    plinth.add(step0, step1, step2);
    // radial foot pads
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + TAU / 8;
      const foot = K.bevelBox(0.75, 0.14, 1.0, 0.04, M.dark);
      foot.position.set(Math.cos(a) * 2.05, 0.07, Math.sin(a) * 2.05);
      foot.rotation.y = -a;
      plinth.add(foot);
      const bolt = K.cylinder(0.08, 0.08, 0.16, KM.metal, 6);
      bolt.position.set(Math.cos(a) * 2.2, 0.16, Math.sin(a) * 2.2);
      plinth.add(bolt);
    }
    // service box + conduit at foot
    const box = K.bevelBox(0.75, 0.55, 0.5, 0.05, M.dark);
    box.position.set(1.25, 0.55, 0.55);
    box.rotation.y = 0.55;
    plinth.add(box);
    const boxPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.24), M.trim);
    boxPlate.position.set(1.47, 0.6, 0.72);
    boxPlate.rotation.y = 0.55 + Math.PI / 2;
    plinth.add(boxPlate);
    const conduit = K.cable([
      new THREE.Vector3(1.1, 0.35, 0.5),
      new THREE.Vector3(0.7, 0.55, 0.3),
      new THREE.Vector3(0.3, 0.75, 0.1)
    ], 0.055, M.dark);
    plinth.add(conduit);
    // hazard ring strip decal around step0
    const hazardRing = new THREE.Mesh(
      new THREE.CylinderGeometry(2.34, 2.44, 0.13, 48, 1, true),
      new THREE.MeshStandardMaterial({
        map: MG.kit.tex.hazard, color: 0xc8bdaa, roughness: 0.8, metalness: 0.05,
        transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false
      })
    );
    hazardRing.position.y = 0.27;
    plinth.add(hazardRing);
    // equipment clusters (breaker boxes, tanks, cable spool)
    const auxMat = M.dark;
    const auxA = K.bevelBox(0.55, 0.7, 0.4, 0.04, auxMat);
    auxA.position.set(-1.15, 0.5, 0.95);
    auxA.rotation.y = 0.4;
    plinth.add(auxA);
    const auxPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), M.trim);
    auxPlate.position.set(-1.15, 0.54, 1.16);
    auxPlate.rotation.y = 0.4;
    plinth.add(auxPlate);
    const tankA = K.tank(0.18, 0.7, M.mast);
    tankA.position.set(-1.9, 0.5, -0.65);
    tankA.rotation.z = Math.PI / 2;
    plinth.add(tankA);
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 10), M.dark);
    vent.position.set(1.1, 0.45, -1.15);
    plinth.add(vent);
    for (let i = 0; i < 5; i++) {
      const a = -1.2 + i * 0.16;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.02), M.trim);
      slat.position.set(1.1 + Math.sin(a) * 0.01, 0.34 + i * 0.075, -1.15 - 0.205);
      slat.rotation.x = 0.1;
      plinth.add(slat);
    }
    // antenna feeder cable from box up the mast foot
    const feeder = K.cable([
      new THREE.Vector3(1.35, 0.7, 0.7),
      new THREE.Vector3(0.9, 1.2, 0.55),
      new THREE.Vector3(0.5, 1.9, 0.42),
      new THREE.Vector3(0.42, 2.9, 0.32)
    ], 0.03, M.dark);
    plinth.add(feeder);

    root.add(plinth);

    /* ---- Mast: tapered octagonal column + panel seams ---- */
    const mast = new THREE.Group();
    const mastGeo = new THREE.CylinderGeometry(0.5, 0.86, 7.0, 8, 4);
    const mastMesh = new THREE.Mesh(mastGeo, M.mast);
    mastMesh.position.y = 1.0 + 3.5;
    mastMesh.castShadow = true; mastMesh.receiveShadow = true;
    // base skirt panel between plinth and mast
    const skirt = K.cylinder(1.05, 1.32, 0.42, M.dark, 8);
    skirt.position.y = 1.18;
    root.add(skirt);
    mast.add(mastMesh);
    // corner ribs
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + TAU / 16;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.075, 7.0, 0.075), M.trim);
      rib.position.set(Math.cos(a) * 0.68, 1.0 + 3.5, Math.sin(a) * 0.68);
      rib.rotation.y = -a;
      mast.add(rib);
    }
    // glowing energy strip on the front face
    const stripTex = M.mastStripMat = M.mastStrip();
    const stripGeo = new THREE.CylinderGeometry(0.60, 0.95, 6.6, 12, 3, true, -0.16, 0.32);
    const strip = new THREE.Mesh(stripGeo, stripTex);
    strip.position.y = 1.0 + 3.45;
    strip.renderOrder = 3;
    mast.add(strip);
    // dark titanium collar bands
    for (const yy of [1.25, 4.2, 7.35]) {
      const collar = K.cylinder(0.66, 0.7, 0.16, M.dark, 10);
      collar.position.y = yy;
      mast.add(collar);
    }
    root.add(mast);

    /* ---- Stacked ring antennae ---- */
    const ringsGroup = new THREE.Group();
    const ringSet = [];
    const ringHeights = [3.3, 5.4, 7.5];
    const ringRadii = [1.85, 1.45, 1.1];
    for (let i = 0; i < 3; i++) {
      const rg = new THREE.Group();
      rg.position.y = ringHeights[i];
      const frameMat = M.ring;
      const glowMat = M.ringGlow();
      const r = ringRadii[i];
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.065, 6, 32), frameMat);
      hoop.rotation.x = Math.PI / 2;
      rg.add(hoop);
      const innerHoop = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.035, 5, 24), frameMat);
      innerHoop.rotation.x = Math.PI / 2;
      rg.add(innerHoop);
      // glowing inner ring (lit on activation)
      const gRing = new THREE.Mesh(new THREE.TorusGeometry(r * 0.82, 0.045, 5, 32), glowMat);
      gRing.rotation.x = Math.PI / 2;
      gRing.renderOrder = 4;
      rg.add(gRing);
      // spokes with emitter nodes
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * TAU + i * 0.6;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(r * 0.78, 0.05, 0.07), frameMat);
        spoke.position.set(Math.cos(a) * r * 0.55, 0, Math.sin(a) * r * 0.55);
        spoke.rotation.y = -a;
        rg.add(spoke);
        const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), glowMat);
        node.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        rg.add(node);
      }
      // hub collar
      const hub = K.cylinder(0.42, 0.46, 0.16, M.dark, 8);
      rg.add(hub);
      ringsGroup.add(rg);
      ringSet.push({ group: rg, mat: glowMat, radius: r, speed: (i % 2 ? -1 : 1) * (0.4 + i * 0.16), phase: i * 1.3 });
    }
    root.add(ringsGroup);

    /* ---- Angled arm with horn ---- */
    const armPivot = new THREE.Group();
    armPivot.position.y = 6.9;
    const armLen = 2.65;
    const arm = K.strut(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(armLen * 0.86, 0.95, 0),
      0.1, M.mast, 8
    );
    armPivot.add(arm);
    const armBrace = K.strut(
      new THREE.Vector3(0, -0.55, 0),
      new THREE.Vector3(armLen * 0.6, 0.66, 0),
      0.05, M.trim, 6
    );
    armPivot.add(armBrace);
    const hornGroup = new THREE.Group();
    hornGroup.position.set(armLen * 0.9, 1.0, 0);
    const hornBody = K.cylinder(0.2, 0.12, 0.5, M.dark, 10);
    hornBody.rotation.z = Math.PI / 2;
    hornGroup.add(hornBody);
    const hornCap = new THREE.Mesh(new THREE.CircleGeometry(0.19, 12), M.ring);
    hornCap.rotation.y = Math.PI / 2;
    hornCap.position.x = 0.26;
    hornGroup.add(hornCap);
    // small angled secondary antenna
    const fin = K.bevelBox(0.7, 0.06, 0.16, 0.02, M.trim);
    fin.position.set(armLen * 0.45, 0.45, 0);
    fin.rotation.z = 0.5;
    armPivot.add(fin);
    armPivot.rotation.y = 0.35;
    root.add(armPivot);

    /* ---- Top cap + emitter ---- */
    const cap = K.cylinder(0.15, 0.36, 0.45, M.dark, 8);
    cap.position.y = H - 0.6;
    root.add(cap);
    const emitter = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), M.ring);
    emitter.position.y = H - 0.08;
    root.add(emitter);
    const emitterGlowMat = new THREE.MeshBasicMaterial({ color: 0x2bd6cf, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const emitterGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), emitterGlowMat);
    emitterGlow.position.y = H - 0.08;
    root.add(emitterGlow);

    /* ---- Status light (dormant: one dim red) ---- */
    const status = MG.kit.beacon(0xff4a3d, 0.9, { coreSize: 0.075, speed: 0.7, phase: 1.3 });
    status.position.set(0.42, 4.0, 0.5);
    status.userData.glow.material.opacity = 0.28;
    root.add(status);
    const statusRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.02, 4, 20), M.dark);
    statusRing.position.copy(status.position);
    statusRing.rotation.y = 0.5;
    root.add(statusRing);

    /* ---- Activation FX ---- */
    const beam = makeColumn(0.5, 80, 0x7cf7e6, 0.0, T.beamSoft);
    beam.position.y = 1.2;
    beam.renderOrder = 8;
    root.add(beam);
    const flare = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 7.5, 16, 1, true),
      additiveMat({ color: 0x8ef8ea, map: T.beamSoft, opacity: 0 })
    );
    flare.position.y = H + 3.8;
    flare.renderOrder = 8;
    root.add(flare);
    const beamSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.mote, color: 0xb8fff6, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false
    }));
    beamSprite.scale.set(1.7, 1.7, 1);
    beamSprite.position.y = H;
    root.add(beamSprite);
    // ground shock ring
    const shock = new THREE.Mesh(
      new THREE.RingGeometry(0.972, 1.0, 96, 1),
      additiveMat({ color: 0x5fe8dc, opacity: 0, side: THREE.DoubleSide })
    );
    shock.rotation.x = -Math.PI / 2;
    shock.position.y = 0.2;
    shock.renderOrder = 4;
    root.add(shock);
    // energy ring travelling up the mast
    const traveller = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.05, 5, 24),
      additiveMat({ color: 0xd8fff8, opacity: 0 })
    );
    traveller.rotation.x = Math.PI / 2;
    root.add(traveller);
    // ground pool glow
    const pool = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.mote, color: 0x7cf7e6, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false
    }));
    pool.scale.set(11, 11, 1);
    pool.position.y = 0.4;
    root.add(pool);

    // registration
    const state = {
      id: cfg.id, active: false, energy: 0, burst: 0, on: 0, phase: index * 1.9,
      position: new THREE.Vector3(x, gy, z), label: '中继信标 ' + 'ABC'[index]
    };
    return {
      state, root, ringSet, ringsGroup, stripMat: stripTex, status, emitterGlow, emitterGlowMat,
      beam, flare, beamSprite, shock, traveller, pool, armPivot, H
    };
  }

  function activateRelayVisual(rl, instant) {
    const S = rl.state;
    if (S.active) return;
    S.active = true;
    MG.state.relays.add(S.id);
    S.burst = instant ? 0 : 1;
    if (!instant) {
      rl.shock.material.opacity = 0.95;
      rl.shock.scale.setScalar(1.1);
      rl.beamSprite.material.opacity = 1;
      rl.flare.material.opacity = 0.9;
    }
    S.on = instant ? 1 : 0;
    MG.save();
  }

  function updateRelay(rl, dt, t) {
    const S = rl.state;
    const k = S.active ? 1 : 0;
    S.on = U.damp(S.on, k, 3.2, dt);
    S.energy = U.damp(S.energy, S.active ? 1 : 0, 2.1, dt);
    if (S.burst > 0) S.burst = Math.max(0, S.burst - dt * 0.7);

    // rings rotate faster once active
    for (let i = 0; i < rl.ringSet.length; i++) {
      const r = rl.ringSet[i];
      r.group.rotation.y = t * r.speed * (0.12 + S.on * 2.4) + r.phase;
      r.group.rotation.x = Math.sin(t * 0.3 + i) * (1 - S.on) * 0.03;
      r.mat.emissiveIntensity = S.on * (1.05 + 0.35 * Math.sin(t * 3.1 + i * 1.7));
      if (S.burst > 0) r.mat.emissiveIntensity += S.burst * 2.4 * (1 - Math.sin(t * 20) * 0.3);
    }
    // energy travels up the mast: scroll UV + emissive
    const mat = rl.stripMat;
    if (mat.map) {
      mat.map.offset.y = (mat.map.offset.y - dt * (0.08 + S.on * 0.55)) % 1;
    }
    mat.emissiveIntensity = 0.22 + S.energy * (1.15 + 0.3 * Math.sin(t * 2.2));

    // status: dim red → cyan, pulses once active
    const st = rl.status.userData;
    const pulseK = S.active ? 0.55 + 0.45 * Math.sin(t * 2.6 + S.phase) : 1;
    st.update(t, (S.active ? 0.7 + 0.6 * pulseK : 0.16));
    rl.emitterGlowMat.opacity = S.on * (0.55 + 0.35 * Math.sin(t * 2.9 + S.phase));

    // beam + upward flare
    const beamBase = S.active ? 0.13 + 0.04 * Math.sin(t * 1.3 + S.phase) : 0;
    rl.beam.material.opacity = S.on * (beamBase + S.burst * 0.45);
    rl.beam.scale.set(1, 1, 1);
    rl.flare.material.opacity = S.on * (0.14 + 0.05 * Math.sin(t * 2.1)) + S.burst * 0.5;
    rl.flare.scale.set(0.6, 1 + Math.sin(t * 1.6) * 0.12, 0.6);

    // burst: expanding ground ring + flash + travelling ring
    if (S.burst > 0) {
      const kk = 1 - S.burst;
      rl.shock.scale.setScalar(1 + U.easeOutCubic(kk) * 26);
      rl.shock.material.opacity = (1 - kk) * 0.9;
      rl.beamSprite.material.opacity = (1 - kk) * 0.8;
      rl.beamSprite.scale.set(4.2 + U.easeOutCubic(kk) * 6.5, 4.2 + U.easeOutCubic(kk) * 6.5, 1);
    } else {
      rl.shock.material.opacity = 0;
      rl.beamSprite.material.opacity = S.on * 0.08 * (0.7 + 0.3 * Math.sin(t * 2.4));
      rl.beamSprite.scale.set(1.5, 1.5, 1);
    }
    // travelling energy ring up the mast (looping once active)
    if (S.active) {
      const kk = (t * 0.28 + S.phase) % 1;
      rl.traveller.position.y = 1.2 + kk * (rl.H - 1.0);
      rl.traveller.material.opacity = Math.sin(kk * Math.PI) * 0.8;
      rl.traveller.scale.setScalar(1.0 + kk * 0.4);
    } else {
      rl.traveller.material.opacity = 0;
    }
    rl.pool.material.opacity = S.on * (0.09 + 0.035 * Math.sin(t * 2.4 + S.phase));
    rl.armPivot.rotation.y = 0.35 + S.on * Math.sin(t * 0.35 + S.phase) * 0.35;
    rl.status.userData.core.material.color.setHex(S.active ? 0x9ffcf2 : 0xff4a3d);
    if (rl.status.userData.glow) {
      rl.status.userData.glow.material.color.setHex(S.active ? 0x7cf7e6 : 0xff4a3d);
    }
  }

  /* ================================================================== */
  /*  The monolith (无名方碑)                                           */
  /* ================================================================== */
  const OBELISK_PROFILE = [
    { y: 0.0, hw: 2.36, hd: 1.8, c: 0.3 },
    { y: 0.5, hw: 2.5, hd: 1.9, c: 0.36 },
    { y: 0.9, hw: 2.1, hd: 1.5, c: 0.27 },
    { y: 2.4, hw: 1.96, hd: 1.37, c: 0.225 },
    { y: 9.0, hw: 1.79, hd: 1.23, c: 0.19 },
    { y: 16.2, hw: 1.6, hd: 1.09, c: 0.155 },
    { y: 17.4, hw: 1.3, hd: 0.9, c: 0.12 },
    { y: 18.0, hw: 0.78, hd: 0.56, c: 0.08 }
  ];

  function buildObelisk() {
    const T = getTex();
    const cfg = L.obelisk;
    const gy = MG.world.heightAt(cfg.x, cfg.z);
    const root = new THREE.Group();
    root.position.set(cfg.x, gy, cfg.z);
    root.rotation.y = 0.18;

    const basalt = new THREE.MeshStandardMaterial({
      color: 0x3d3e47, roughness: 0.74, metalness: 0.16,
      map: MG.kit.tex.rock, envMap: MG.kit.envMap || null, envMapIntensity: 0.5
    });
    const basaltDark = new THREE.MeshStandardMaterial({
      color: 0x0e1014, roughness: 0.84, metalness: 0.2, envMap: MG.kit.envMap || null, envMapIntensity: 0.3
    });
    const channel = new THREE.MeshStandardMaterial({
      color: 0x0b0d12, roughness: 0.98, metalness: 0.03, map: T.carve,
      alphaTest: 0.08, depthWrite: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const channelDark = channel;

    // main body
    const bodyGeo = loftGeometry(OBELISK_PROFILE, true);
    const body = new THREE.Mesh(bodyGeo, basalt);
    body.castShadow = true; body.receiveShadow = true;
    body.name = 'obelisk-body';
    root.add(body);
    // contact occlusion pool under the base
    const contact = new THREE.Mesh(
      new THREE.CircleGeometry(4.4, 40),
      new THREE.MeshBasicMaterial({
        map: U.radialTexture(128, [[0, 'rgba(0,0,0,0.8)'], [0.5, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0)']], { srgb: true }),
        transparent: true, depthWrite: false, color: 0x000000, opacity: 0.7
      })
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.12;
    contact.renderOrder = 1;
    root.add(contact);

    // lower plinth skirt following the same footprint
    const skirt = new THREE.Mesh(loftGeometry([
      { y: 0.0, hw: 2.78, hd: 2.18, c: 0.45 },
      { y: 0.32, hw: 2.74, hd: 2.14, c: 0.44 },
      { y: 0.44, hw: 2.46, hd: 1.86, c: 0.36 }
    ], false), basaltDark);
    skirt.castShadow = true; skirt.receiveShadow = true;
    root.add(skirt);

    // shallow carved channels on every vertical face
    const faces = [
      { side: 'front', inset: 0.94, off: 0.012, mat: channel },
      { side: 'back', inset: 0.94, off: 0.012, mat: channelDark },
      { side: 'left', inset: 0.9, off: 0.012, mat: channelDark },
      { side: 'right', inset: 0.9, off: 0.012, mat: channel }
    ];
    for (const f of faces) {
      const geo = faceRibbon(OBELISK_PROFILE, f.side, f.inset, f.off, 0.012, 0.995);
      const m = new THREE.Mesh(geo, f.mat);
      m.castShadow = false; m.receiveShadow = true;
      m.renderOrder = 2;
      root.add(m);
    }

    // rune grooves: one additive layer per face (violet), plus a cyan under-layer
    const runeTexFront = T.rune.clone();
    runeTexFront.wrapS = runeTexFront.wrapT = THREE.RepeatWrapping;
    runeTexFront.needsUpdate = true;
    const runeTexSide = T.rune.clone();
    runeTexSide.wrapS = runeTexSide.wrapT = THREE.RepeatWrapping;
    runeTexSide.needsUpdate = true;
    const runeMatFront = new THREE.MeshBasicMaterial({
      map: runeTexFront, color: 0xb79bff, transparent: true, opacity: 0.06,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false
    });
    const runeMatCyan = new THREE.MeshBasicMaterial({
      map: runeTexFront, color: 0x7cf7e6, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false
    });
    const runeMatSide = new THREE.MeshBasicMaterial({
      map: runeTexSide, color: 0xa990ff, transparent: true, opacity: 0.04,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false
    });
    const runeFaces = [];
    for (const side of ['front', 'back']) {
      const geo = faceRibbon(OBELISK_PROFILE, side, 0.86, 0.028, 0.02, 0.985);
      const a = new THREE.Mesh(geo, runeMatFront);
      a.renderOrder = 5;
      root.add(a);
      const b = new THREE.Mesh(geo, runeMatCyan);
      b.renderOrder = 5;
      b.scale.set(1.004, 1, 1.004);
      root.add(b);
      runeFaces.push(a, b);
    }
    for (const side of ['left', 'right']) {
      const geo = faceRibbon(OBELISK_PROFILE, side, 0.8, 0.03, 0.08, 0.96);
      const m = new THREE.Mesh(geo, runeMatSide);
      m.renderOrder = 5;
      root.add(m);
      runeFaces.push(m);
    }

    // shallow machined border along each face edge (dark inset) for a crafted read
    const insetMat = new THREE.MeshStandardMaterial({
      color: 0x25272e, roughness: 0.7, metalness: 0.28,
      envMap: MG.kit.envMap || null, envMapIntensity: 0.3
    });
    for (const side of ['front', 'back', 'left', 'right']) {
      const bandGeo = faceRibbon(OBELISK_PROFILE, side, 0.99, 0.006, 0.0, 0.012);
      const band = new THREE.Mesh(bandGeo, insetMat);
      band.receiveShadow = true;
      root.add(band);
    }

    // proud carved ribs: thin raised strips that catch grazing light
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x4c515c, roughness: 0.6, metalness: 0.42,
      envMap: MG.kit.envMap || null, envMapIntensity: 0.4
    });
    const ribProfiles = [
      { side: 'front', at: -0.5, from: 0.6, to: 16.1 },
      { side: 'front', at: 0.5, from: 0.6, to: 16.1 },
      { side: 'back', at: -0.5, from: 0.6, to: 16.1 },
      { side: 'back', at: 0.5, from: 0.6, to: 16.1 },
      { side: 'left', at: -0.42, from: 0.6, to: 16.1 },
      { side: 'left', at: 0.42, from: 0.6, to: 16.1 },
      { side: 'right', at: -0.42, from: 0.6, to: 16.1 },
      { side: 'right', at: 0.42, from: 0.6, to: 16.1 }
    ];
    const geomAt = (y, f) => {
      // interpolate the profile at height y
      for (let i = 0; i < OBELISK_PROFILE.length - 1; i++) {
        const a = OBELISK_PROFILE[i], b = OBELISK_PROFILE[i + 1];
        if (y >= a.y && y <= b.y) {
          const k = (y - a.y) / (b.y - a.y || 1);
          return {
            hw: U.lerp(a.hw, b.hw, k), hd: U.lerp(a.hd, b.hd, k),
            c: U.lerp(a.c, b.c, k), x: U.lerp(a.x || 0, b.x || 0, k), z: U.lerp(a.z || 0, b.z || 0, k)
          };
        }
      }
      return OBELISK_PROFILE[OBELISK_PROFILE.length - 1];
    };
    for (const rp of ribProfiles) {
      const segs = 6;
      const h = rp.to - rp.from;
      let prev = null;
      for (let k = 0; k <= segs; k++) {
        const y = rp.from + (h * k) / segs;
        const pr = geomAt(y);
        const cc = Math.min(pr.c, Math.min(pr.hw, pr.hd) * 0.85);
        let x, z, rotY;
        if (rp.side === 'front' || rp.side === 'back') {
          const span = pr.hw - cc;
          x = pr.x + span * rp.at;
          z = pr.z + (pr.hd + 0.018) * (rp.side === 'front' ? 1 : -1);
          rotY = rp.side === 'front' ? 0 : Math.PI;
        } else {
          const span = pr.hd - cc;
          z = pr.z + span * rp.at;
          x = pr.x + (pr.hw + 0.018) * (rp.side === 'right' ? 1 : -1);
          rotY = rp.side === 'right' ? Math.PI / 2 : -Math.PI / 2;
        }
        const cur = { x, y, z, rotY };
        if (prev) {
          const dy = cur.y - prev.y;
          const len = Math.hypot(dy, 0.0001);
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, len + 0.02, 0.035), ribMat);
          strip.position.set((cur.x + prev.x) / 2, (cur.y + prev.y) / 2, (cur.z + prev.z) / 2);
          strip.rotation.y = cur.rotY;
          strip.rotation.x = Math.atan2(cur.z - prev.z, cur.y - prev.y) * 0.8;
          strip.castShadow = false; strip.receiveShadow = true;
          root.add(strip);
        }
        prev = cur;
      }
    }

    // thin edge accents (violet) tracing the vertical chamfers
    const edgeMat = additiveMat({ color: 0x8f7cff, opacity: 0.0 });
    const edges = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const pts = [];
      for (const p of OBELISK_PROFILE) {
        const cc = Math.min(p.c == null ? 0.2 : p.c, Math.min(p.hw, p.hd) * 0.85);
        const corners = [
          [p.hw - cc, p.hd], [p.hw, p.hd - cc], [p.hw, -p.hd + cc], [p.hw - cc, -p.hd],
          [-p.hw + cc, -p.hd], [-p.hw, -p.hd + cc], [-p.hw, p.hd - cc], [-p.hw + cc, p.hd]
        ];
        pts.push(new THREE.Vector3(corners[i][0], p.y, corners[i][1]));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      edges.add(new THREE.Line(geo, edgeMat));
    }
    root.add(edges);

    // capital: a subtle inlaid band just below the tip
    const capital = new THREE.Mesh(loftGeometry([
      { y: 15.9, hw: 1.66, hd: 1.15, c: 0.16 },
      { y: 16.06, hw: 1.72, hd: 1.19, c: 0.17 },
      { y: 16.22, hw: 1.62, hd: 1.11, c: 0.156 }
    ], false), insetMat);
    capital.receiveShadow = true;
    root.add(capital);

    // fresnel rim: crafted edge read against the dust
    const rimUni = { uRim: { value: 0.16 }, uColor: { value: new THREE.Color(0x8f7cff) } };
    const rimMat = new THREE.ShaderMaterial({
      uniforms: rimUni,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.FrontSide, toneMapped: false, fog: false,
      vertexShader: `
        varying vec3 vN; varying vec3 vV;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uRim; uniform vec3 uColor;
        varying vec3 vN; varying vec3 vV;
        void main() {
          float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          float rim = pow(clamp(f, 0.0, 1.0), 3.0);
          gl_FragColor = vec4(uColor * rim * uRim, 1.0);
        }
      `
    });
    const rimShell = new THREE.Mesh(bodyGeo, rimMat);
    rimShell.scale.set(1.014, 1.0, 1.014);
    rimShell.renderOrder = 4;
    root.add(rimShell);
    // bevel catch light: a thin emissive highlight along the sun-facing chamfer
    const bevelMat = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0x9a93c8, emissiveIntensity: 0.55,
      roughness: 0.5, metalness: 0.2, transparent: true, opacity: 0.85,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    });
    for (const side of ['front', 'right']) {
      const strip = new THREE.Mesh(faceRibbon(OBELISK_PROFILE, side, 0.06, 0.032, 0.03, 0.985), bevelMat);
      root.add(strip);
    }

    // ---------- Orbiting fragments / slabs ----------
    const frags = [];
    const rnd = U.rng(0x0B11);
    const fragMat = new THREE.MeshStandardMaterial({
      color: 0x22242c, roughness: 0.86, metalness: 0.22,
      map: MG.kit.tex.rock, envMap: MG.kit.envMap || null, envMapIntensity: 0.28
    });
    const fragEdgeMat = additiveMat({ color: 0x9d7bff, opacity: 0.18 });
    const FRAG_COUNT = MG.state.q === 'low' ? 5 : 7;
    for (let i = 0; i < FRAG_COUNT; i++) {
      const g = new THREE.Group();
      const w = 0.55 + rnd() * 0.95;
      const h = 0.16 + rnd() * 0.22;
      const d = 0.45 + rnd() * 0.7;
      const slab = new THREE.Mesh(MG.kit.bevelBox(w, h, d, 0.05, fragMat).geometry, fragMat);
      slab.castShadow = true; slab.receiveShadow = true;
      g.add(slab);
      // faint rune line across one face
      const lineGeo = new THREE.PlaneGeometry(w * 0.8, h * 1.4);
      const line = new THREE.Mesh(lineGeo, fragEdgeMat);
      line.rotation.x = -Math.PI / 2;
      line.position.y = h / 2 + 0.012;
      g.add(line);
      const orbit = {
        obj: g, radius0: 3.2 + rnd() * 2.5, height: 2.6 + rnd() * 11.5,
        phase: rnd() * TAU, speed: (0.05 + rnd() * 0.07) * (rnd() > 0.5 ? 1 : -1),
        tilt: (rnd() - 0.5) * 0.35, spin: 0.15 + rnd() * 0.4,
        alignAngle: 0
      };
      // target slot after awakening: a ring of slabs at two heights
      orbit.alignAngle = (i / FRAG_COUNT) * TAU;
      orbit.alignHeight = i % 2 === 0 ? 9.4 : 12.4;
      orbit.alignRadius = i % 2 === 0 ? 4.6 : 5.5;
      g.position.set(Math.cos(orbit.phase) * orbit.radius0, orbit.height, Math.sin(orbit.phase) * orbit.radius0);
      root.add(g);
      frags.push(orbit);
    }

    // ---------- Gravity lens ----------
    const lensMat = new THREE.SpriteMaterial({
      map: T.lens, color: 0x9fbeff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.08, toneMapped: false, rotation: 0
    });
    const lens = new THREE.Sprite(lensMat);
    lens.scale.set(15, 15, 1);
    lens.position.y = 8.2;
    root.add(lens);
    const lensRingMat = additiveMat({ color: 0xa9b9ff, opacity: 0.05 });
    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.045, 6, 64), lensRingMat);
    lensRing.rotation.x = Math.PI / 2 - 0.08;
    lensRing.position.y = 8.4;
    root.add(lensRing);
    const lensRing2 = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.025, 5, 64), lensRingMat);
    lensRing2.rotation.x = Math.PI / 2 + 0.12;
    lensRing2.position.y = 5.9;
    root.add(lensRing2);

    // ---------- Ground rune circle (terrain-conforming shader decal) ----------
    const groundUni = {
      uMap: { value: T.ground },
      uLevel: { value: 0 },
      uWave: { value: 2 },
      uTime: { value: 0 },
      uViolet: { value: new THREE.Color(0x9d7bff) },
      uCyan: { value: new THREE.Color(0x7cf7e6) }
    };
    const groundMat = new THREE.ShaderMaterial({
      uniforms: groundUni,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, toneMapped: false, fog: false,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uLevel, uWave, uTime;
        uniform vec3 uViolet, uCyan;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float r = length(vUv - 0.5) * 2.0;
          float edgeFade = 1.0 - smoothstep(0.82, 1.0, r);
          float flicker = 0.9 + 0.1 * sin(uTime * 2.1 + r * 18.0);
          vec3 awake = mix(uViolet, uCyan, smoothstep(0.15, 0.85, r));
          vec3 col = mix(uViolet, awake, smoothstep(0.0, 0.55, uLevel)) * tex.a;
          col *= (0.035 + uLevel * 0.6) * flicker * edgeFade;
          // expanding shock ring, conforming to the crater floor
          float wr = uWave;
          float ring = smoothstep(0.018, 0.0, abs(r - wr)) * (1.0 - smoothstep(0.0, 0.9, wr));
          float wide = smoothstep(0.10, 0.0, abs(r - wr)) * 0.22 * (1.0 - smoothstep(0.0, 0.95, wr));
          col += (uCyan * 1.25 + uViolet * 0.55) * (ring * 1.5 + wide);
          // faint center pool
          col += uViolet * (1.0 - smoothstep(0.0, 0.42, r)) * (0.04 + uLevel * 0.22);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const groundDecalMesh = new THREE.Mesh(
      groundDecal(cfg.x, cfg.z, 23.4, 12, 108, 0.16),
      groundMat
    );
    groundDecalMesh.renderOrder = 3;
    groundDecalMesh.frustumCulled = false;

    // ---------- Light column (very tall) ----------
    const colMat = additiveMat({ color: 0x8f8fff, map: T.beam, opacity: 0 });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.7, 240, 24, 1, true), colMat);
    column.geometry.translate(0, 115, 0);
    column.position.y = 1.0;
    column.renderOrder = 8;
    root.add(column);
    const coreMat = additiveMat({ color: 0xcffcf6, map: T.beam, opacity: 0 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.62, 240, 16, 1, true), coreMat);
    core.geometry.translate(0, 115, 0);
    core.position.y = 1.0;
    core.renderOrder = 8;
    root.add(core);
    const topFlare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.mote, color: 0xb8f6ff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false, fog: false
    }));
    topFlare.scale.set(15, 15, 1);
    topFlare.position.y = 24;
    root.add(topFlare);
    // low mist at base when awake
    const baseMist = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.mote, color: 0x9d7bff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false
    }));
    baseMist.scale.set(26, 12, 1);
    baseMist.position.y = 1.6;
    root.add(baseMist);

    // local light
    const light = new THREE.PointLight(0x9d7bff, 0, 70, 2);
    light.position.set(0, 9, 0);
    root.add(light);

    // ground-level violet rim sprite for silhouette separation when awake
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: T.mote, color: 0x7c9cff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.06, toneMapped: false
    }));
    halo.scale.set(24, 24, 1);
    halo.position.y = 7;
    root.add(halo);

    const state = {
      id: 'obelisk', awake: false, level: 0, target: 0, burst: 0,
      position: new THREE.Vector3(cfg.x, gy, cfg.z), label: '无名方碑'
    };

    return {
      state, root, body, runeMatFront, runeMatCyan, runeMatSide,
      runeTexFront, runeTexSide, edgeMat, frags, lens, lensMat, lensRing, lensRing2,
      groundUni, column, colMat, core, coreMat, topFlare, baseMist, light, halo, gy, groundDecalMesh,
      rimUni
    };
  }

  function updateObelisk(ob, dt, t) {
    const S = ob.state;
    S.level = U.damp(S.level, Math.max(S.target, S.burst > 0 ? 1 : 0), S.burst > 0 ? 1.4 : 1.0, dt);
    if (Math.abs(S.level - S.target) < 0.0008 && S.burst <= 0) S.level = S.target;
    const lv = U.saturate(S.level);
    const shimmer = 0.5 + 0.5 * Math.sin(t * 0.85) * Math.sin(t * 1.73 + 1.2);

    // rune glow + crawl
    ob.runeMatFront.opacity = 0.26 + 0.14 * shimmer * (1 - lv) + lv * (0.66 + 0.04 * Math.sin(t * 2.3));
    ob.runeMatCyan.opacity = 0.07 + lv * (0.3 + 0.05 * Math.sin(t * 3.1 + 0.7));
    ob.runeMatSide.opacity = 0.15 + 0.09 * shimmer * (1 - lv) + lv * 0.78;
    const crawl = t * (0.008 + lv * 0.115);
    ob.runeTexFront.offset.y = crawl % 1;
    ob.runeTexSide.offset.y = (-crawl * 0.7) % 1;
    ob.edgeMat.opacity = 0.02 + lv * 0.32;
    ob.rimUni.uRim.value = 0.3 + lv * 0.95;

    // lens distortion
    ob.lensMat.opacity = 0.05 + lv * 0.24 + 0.02 * Math.sin(t * 1.7);
    ob.lensMat.rotation = t * 0.05;
    ob.lens.scale.setScalar(15 + Math.sin(t * 0.5) * 0.6 + lv * 2.4);
    ob.lensRing.material.opacity = 0.04 + lv * 0.3;
    ob.lensRing.rotation.z = t * (0.06 + lv * 0.5);
    ob.lensRing2.rotation.z = -t * (0.09 + lv * 0.7);
    ob.lensRing2.position.y = 5.9 + Math.sin(t * 0.4) * 0.4 + lv * 1.4;
    ob.halo.material.opacity = 0.05 + lv * 0.07;

    // ground rune circle + shock wave
    ob.groundUni.uLevel.value = lv;
    ob.groundUni.uTime.value = t;
    let wave = 2.0;
    if (S.burst > 0) {
      S.burst = Math.max(0, S.burst - dt / 2.6);
      wave = 1.15 * (1 - S.burst);
    }
    ob.groundUni.uWave.value = wave;

    // vertical beam
    const beamK = U.smoothstep(0, 0.35, lv);
    ob.colMat.opacity = beamK * (0.17 + 0.03 * Math.sin(t * 0.9));
    ob.coreMat.opacity = beamK * (0.26 + 0.05 * Math.sin(t * 1.7 + 0.4));
    ob.column.scale.set(1 + Math.sin(t * 0.33) * 0.04, 1, 1 + Math.sin(t * 0.33) * 0.04);
    ob.topFlare.material.opacity = beamK * (0.14 + 0.05 * Math.sin(t * 1.1));
    ob.baseMist.material.opacity = beamK * (0.5 + 0.1 * Math.sin(t * 0.7));
    ob.light.intensity = lv * (9 + 2 * Math.sin(t * 1.9));
    ob.light.distance = 52 + lv * 16;

    // orbiting fragments: realign to a ring arrangement when awake
    for (let i = 0; i < ob.frags.length; i++) {
      const f = ob.frags[i];
      let ang = f.phase + t * f.speed * (1 + lv * 2.4);
      let rad = f.radius0;
      let hgt = f.height + Math.sin(t * 0.5 + f.phase) * 0.35;
      if (lv > 0.001) {
        ang = U.dampAngle(ang, f.alignAngle + t * 0.12, 0.9 * lv, dt);
        rad = U.damp(rad, f.alignRadius, 0.8 * lv, dt);
        hgt = U.damp(hgt, f.alignHeight, 0.7 * lv, dt);
      }
      f.obj.position.set(Math.cos(ang) * rad, hgt, Math.sin(ang) * rad);
      f.obj.rotation.set(0.12 + f.tilt, -ang + Math.PI / 2, 0.2 * Math.sin(t * 0.4 + i));
      f.obj.children[0].rotation.y = t * f.spin * (1 + lv);
    }
  }

  function awakenObeliskVisual(ob, instant) {
    const S = ob.state;
    if (S.awake) return false;
    S.awake = true;
    S.target = 1;
    S.burst = instant ? 0 : 1;
    S.level = instant ? 1 : Math.max(S.level, 0.02);
    MG.state.flags.obeliskAwake = true;
    MG.save();
    return true;
  }

  /* ================================================================== */
  /*  Ambient holograms above the outpost (空中的悬浮科技元素)          */
  /* ================================================================== */
  function buildHolos(ctx) {
    const T = getTex();
    const group = new THREE.Group();
    group.name = 'station-holos';
    const items = [];
    const rnd = U.rng(0x7E44);
    const glowTex = T.mote;

    const holoMat = (color, opacity) => additiveMat({ color: color, opacity: opacity, map: null });
    const panelTexA = U.textTexture([
      '云速科技 · YUNSU TECH',
      'O₂ 98.2%    P 101.3kPa',
      'Δ 0.77  SIGNAL 41.6dB',
      '中继链路 · 待机'
    ], {
      font: 'JetBrains Mono', weight: 500, size: 30, color: '#7cf7e6',
      background: 'rgba(4,18,22,0.55)', letterSpacing: 0.02, padding: 26
    });
    const panelTexB = U.textTexture([
      '业务微信 chy455483500',
      'THERMAL +21.0°C',
      '███▒▒▒ 64%',
      'ARCHIVE LINK'
    ], {
      font: 'JetBrains Mono', weight: 500, size: 28, color: '#9ffcf2',
      background: 'rgba(4,16,20,0.5)', letterSpacing: 0.02, padding: 24
    });
    const panelTexC = U.textTexture('月昼 114  ·  21:04  ·  LAT −12.7°', {
      font: 'Chakra Petch', weight: 500, size: 30, color: '#ffcf9a',
      background: 'rgba(8,12,18,0.45)', letterSpacing: 0.06, padding: 22
    });
    const panelMats = [
      new THREE.MeshBasicMaterial({
        map: panelTexA, color: 0xffffff, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.8, side: THREE.DoubleSide, toneMapped: false
      }),
      new THREE.MeshBasicMaterial({
        map: panelTexB, color: 0xffffff, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.7, side: THREE.DoubleSide, toneMapped: false
      }),
      new THREE.MeshBasicMaterial({
        map: panelTexC, color: 0xffffff, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.6, side: THREE.DoubleSide, toneMapped: false
      })
    ];

    const ringMesh = (r, tube, mat) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 5, 48), mat);
      m.renderOrder = 6;
      return m;
    };
    const wireSphere = (r, color, opacity) => {
      // lat/long holo globe: a handful of rings, not a full wire mesh (reads as tech, not a disco ball)
      const g = new THREE.Group();
      const mat = additiveMat({ color: color, opacity: opacity * 0.5 });
      const lats = [-0.62, -0.2, 0.2, 0.62];
      for (const ly of lats) {
        const rr = r * Math.sqrt(Math.max(0.001, 1 - ly * ly));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, r * 0.0055, 4, 40), mat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = r * ly;
        g.add(ring);
      }
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.006, 4, 40), mat);
        ring.rotation.y = (i / 4) * Math.PI;
        g.add(ring);
      }
      // no solid glass: only rings + axis keep it from reading as a white ball

      // axis
      const axis = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.004, r * 0.004, r * 2.2, 4), mat);
      g.add(axis);
      // equator tick node
      const node = new THREE.Mesh(new THREE.TetrahedronGeometry(r * 0.06, 0), mat);
      node.position.set(r * 1.02, 0, 0);
      g.add(node);
      return g;
    };

    const spots = [
      { x: -9, z: 4, y: 10.5, kind: 'rings', r: 2.5 },
      { x: 11, z: -6, y: 13.5, kind: 'panelA', w: 4.6 },
      { x: 4, z: 15, y: 9.5, kind: 'globe', r: 1.5 },
      { x: -23, z: -6, y: 12.5, kind: 'panelB', w: 3.6 },
      { x: 22, z: 6, y: 11.8, kind: 'drone', r: 1.3 },
      { x: -4, z: -16, y: 14.2, kind: 'cube', r: 1.1 },
      { x: 16, z: 17, y: 16.5, kind: 'panelC', w: 5.2 },
      { x: 29, z: -13, y: 9.2, kind: 'rings', r: 1.8 },
      { x: -15, z: 22, y: 12.0, kind: 'globe', r: 1.2 }
    ];

    let count = spots.length;
    if (MG.state.q === 'low') count = 6;
    else if (MG.state.q === 'medium') count = 8;

    for (let i = 0; i < count; i++) {
      const s = spots[i];
      const baseY = s.y + MG.world.heightAt(s.x, s.z) * 0;
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = rnd() * TAU;
      const item = {
        obj: g, base: new THREE.Vector3(s.x, s.y, s.z), kind: s.kind,
        phase: rnd() * TAU, bob: 0.18 + rnd() * 0.3, speed: 0.25 + rnd() * 0.4,
        drift: 0.3 + rnd() * 0.6, flicker: 0, flickerT: 2 + rnd() * 12,
        mats: [], parts: [], rot: new THREE.Vector3(rnd() * 0.5, rnd() * 0.5, rnd() * 0.5)
      };

      if (s.kind === 'rings') {
        const mat = holoMat(0x7cf7e6, 0.62);
        const mat2 = holoMat(0x7cf7e6, 0.28);
        const ringA = ringMesh(s.r, 0.012, mat);
        const ringB = ringMesh(s.r * 0.62, 0.01, mat2);
        const ringC = ringMesh(s.r * 1.28, 0.008, mat2);
        ringA.rotation.x = Math.PI / 2;
        ringB.rotation.set(1.2, 0.3, 0);
        ringC.rotation.set(0.4, 0, 0.9);
        g.add(ringA, ringB, ringC);
        item.parts = [ringA, ringB, ringC];
        const glow = U.glowSprite(0x7cf7e6, 2.2, 0.14, { fog: false, power: 3.8 });
        glow.material.opacity = 0.04;
        g.add(glow);
        // anchor tick marks
        for (let k = 0; k < 4; k++) {
          const tick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.24), mat);
          const a = (k / 4) * TAU;
          tick.position.set(Math.cos(a) * s.r, 0, Math.sin(a) * s.r);
          tick.rotation.y = -a;
          g.add(tick);
        }
      } else if (s.kind === 'panelA' || s.kind === 'panelB' || s.kind === 'panelC') {
        const idx = s.kind === 'panelA' ? 0 : s.kind === 'panelB' ? 1 : 2;
        const tex = panelMats[idx].map;
        const aspect = tex.userData.aspect || 1.6;
        const h = s.w / aspect;
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(s.w, h * 1.0), panelMats[idx].clone());
        panel.material.opacity = 0.58 + rnd() * 0.2;
        panel.renderOrder = 6;
        g.add(panel);
        // thin frame + corner brackets
        const frameMat = holoMat(0x7cf7e6, 0.5);
        const frameGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(s.w * 1.04, h * 1.04));
        g.add(new THREE.LineSegments(frameGeo, frameMat));
        // projected projector cone from below
        const cone = MG.kit.lightCone(h * 0.55, s.w * 0.32, 0x7cf7e6, 0.05);
        cone.position.set(0, -h * 1.4, 0);
        cone.rotation.x = Math.PI;
        cone.rotation.z = 0;
        g.add(cone);
        item.parts = [panel, cone];
        item.panel = panel;
        item.cone = cone;
      } else if (s.kind === 'globe') {
        const wg = wireSphere(s.r, 0x8ef6e8, 0.5);
        g.add(wg);
        const eq = ringMesh(s.r * 1.08, 0.008, holoMat(0x8ef6e8, 0.4));
        eq.rotation.x = Math.PI / 2;
        g.add(eq);
        item.parts = [wg.children[0], eq];
        item.globe = wg;
        item.eq = eq;
        // bottom projection stem
        const stem = holoMat(0x7cf7e6, 0.045);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.035, s.r * 0.42, s.y * 0.5, 10, 1, true), stem);
        beam.geometry.translate(0, -s.y * 0.25, 0);
        g.add(beam);
      } else if (s.kind === 'drone') {
        const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), holoMat(0x9ffcf2, 0.55));
        const cage = new THREE.LineSegments(
          new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(0.6, 0)),
          holoMat(0x7cf7e6, 0.45)
        );
        const rotorMat = holoMat(0x7cf7e6, 0.35);
        g.add(body, cage);
        const rotors = [];
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * TAU;
          const rr = ringMesh(0.26, 0.008, rotorMat);
          rr.position.set(Math.cos(a) * 0.62, 0.04, Math.sin(a) * 0.62);
          rr.rotation.x = Math.PI / 2;
          g.add(rr);
          rotors.push(rr);
        }
        // tether down to the pad (dashed line)
        const pts = [];
        for (let k = 0; k <= 14; k++) {
          const tt = k / 14;
          const xx = 0 + (s.x - 0) * 0; // tether drops straight down but sways
          pts.push(new THREE.Vector3(Math.sin(tt * 4 + i) * 0.06 * (1 - tt), -tt * (s.y - 6.2), Math.cos(tt * 3 + i) * 0.05 * (1 - tt)));
        }
        const tetherGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const tether = new THREE.Line(tetherGeo, holoMat(0x7cf7e6, 0.16));
        g.add(tether);
        item.parts = [body, cage, ...rotors];
        item.rotors = rotors;
        item.body = body;
        item.cage = cage;
      } else if (s.kind === 'cube') {
        const cubeGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
        const cube = new THREE.Mesh(cubeGeo, holoMat(0x7cf7e6, 0.12));
        cube.renderOrder = 5;
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cubeGeo), holoMat(0x9ffcf2, 0.7));
        g.add(cube, edges);
        // mini satellites
        const sats = [];
        for (let k = 0; k < 3; k++) {
          const sat = new THREE.Mesh(new THREE.TetrahedronGeometry(0.09, 0), holoMat(0x9ffcf2, 0.7));
          g.add(sat);
          sats.push({ obj: sat, a: (k / 3) * TAU, r: 1.0, y: 0 });
        }
        item.parts = [cube, edges];
        item.sats = sats;
        item.cubeGroup = g;
      }
      item.baseY = s.y;
      g.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
      group.add(g);
      items.push(item);
    }
    return { group, items };
  }

  function updateHolos(h, dt, t) {
    for (let i = 0; i < h.items.length; i++) {
      const it = h.items[i];
      const o = it.obj;
      o.position.set(
        it.base.x + Math.sin(t * it.drift * 0.3 + it.phase) * 0.7,
        it.baseY + Math.sin(t * it.speed * 2 + it.phase) * it.bob,
        it.base.z + Math.cos(t * it.drift * 0.22 + it.phase * 1.3) * 0.7
      );
      o.rotation.y += dt * it.speed * 0.35;
      // occasional flicker: a quick opacity dip / scramble
      it.flickerT -= dt;
      if (it.flickerT <= 0) {
        it.flicker = 0.45 + Math.sin(t * 9) * 0.0 + 0.4;
        it.flickerT = 5 + (i * 3.7) % 11 + Math.sin(i) * 2;
      }
      if (it.flicker > 0) it.flicker = Math.max(0, it.flicker - dt * 1.7);
      const fl = 1 - it.flicker * 0.55 * (0.5 + 0.5 * Math.sin(t * 38 + i));
      const vis = it.flicker > 0.02 ? fl : 1;
      const breathe = 0.9 + 0.1 * Math.sin(t * 1.4 + it.phase);
      if (it.kind === 'rings') {
        it.parts[0].rotation.z = t * 0.6 + it.phase;
        it.parts[1].rotation.y = t * 0.9;
        it.parts[2].rotation.z = -t * 0.42;
        for (let k = 0; k < 3; k++) it.parts[k].material.opacity = (k === 0 ? 0.34 : 0.15) * vis * breathe;
      } else if (it.panel) {
        it.panel.rotation.y = Math.sin(t * 0.23 + it.phase) * 0.22 + 0.06;
        it.panel.material.opacity = (0.72 + 0.16 * breathe) * vis;
        it.cone.material.opacity = 0.055 * vis * (0.7 + 0.3 * Math.sin(t * 7 + i));
        it.panel.position.y = Math.sin(t * 0.5 + it.phase) * 0.08;
      } else if (it.globe) {
        it.globe.rotation.y = t * 0.16 + it.phase;
        it.globe.rotation.x = 0.14;
        for (let k = 0; k < it.globe.children.length; k++) {
          const m = it.globe.children[k].material;
          if (m && m.opacity != null) m.opacity = (k === it.globe.children.length - 1 ? 0.22 : 0.16) * vis * breathe;
        }
        it.eq.material.opacity = 0.20 * vis * breathe;
      } else if (it.rotors) {
        for (let k = 0; k < it.rotors.length; k++) it.rotors[k].rotation.z = t * (3 + k) + k;
        it.cage.rotation.set(t * 0.3, t * 0.2, 0);
        it.body.rotation.y = t * 0.5;
        it.body.material.opacity = 0.6 * vis;
        it.cage.material.opacity = 0.55 * vis;
      } else if (it.sats) {
        it.obj.rotation.x = 0.15 * Math.sin(t * 0.4);
        for (let k = 0; k < it.sats.length; k++) {
          const s = it.sats[k];
          const a = t * 0.8 + s.a + it.phase;
          s.obj.position.set(Math.cos(a) * s.r, Math.sin(t * 1.3 + k) * 0.3, Math.sin(a) * s.r);
        }
        it.cubeGroup.rotation.y = t * 0.4;
      } else if (it.parts.length && !it.panel && !it.globe) {
        // cube group fallback handled above
      }
      if (it.kind === 'cube') {
        it.parts[0].material.opacity = 0.1 * vis;
        it.parts[1].material.opacity = 0.6 * vis;
      }
    }
  }

  /* ================================================================== */
  /*  Scan pulses                                                       */
  /* ================================================================== */
  function buildPulses() {
    const group = new THREE.Group();
    const pool = [];
    const N = 4;
    for (let i = 0; i < N; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const ringMat = additiveMat({ color: 0x7cf7e6, opacity: 0, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.975, 1.0, 72, 1), ringMat);
      ring.rotation.x = -Math.PI / 2;
      g.add(ring);
      const ring2Mat = additiveMat({ color: 0xb8fff6, opacity: 0, side: THREE.DoubleSide });
      const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.965, 0.975, 72, 1), ring2Mat);
      ring2.rotation.x = -Math.PI / 2;
      g.add(ring2);
      const domeMat = additiveMat({ color: 0x7cf7e6, opacity: 0 });
      const dome = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 4, 72), domeMat);
      dome.rotation.x = Math.PI / 2;
      dome.position.y = 0.35;
      g.add(dome);
      const flashMat = new THREE.SpriteMaterial({
        map: getTex().mote, color: 0xd8fff8, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false
      });
      const flash = new THREE.Sprite(flashMat);
      flash.scale.set(7, 7, 1);
      g.add(flash);
      group.add(g);
      pool.push({ g, ring, ringMat, ring2, ring2Mat, dome, domeMat, flash, flashMat, life: 0 });
    }
    return { group, pool, cursor: 0 };
  }

  function spawnPulse(pulses, position, kind) {
    const p = pulses.pool[pulses.cursor];
    pulses.cursor = (pulses.cursor + 1) % pulses.pool.length;
    const y = position ? (position.y || 0) : 0;
    p.g.position.set(position.x, y + 0.15, position.z);
    p.g.visible = true;
    p.life = 1;
    p.kind = kind || 'scan';
    const cyan = kind === 'relay' ? 0xffb26b : kind === 'obelisk' ? 0xb79bff : kind === 'shard' ? 0xd8fff8 : 0x7cf7e6;
    p.ringMat.color.setHex(cyan);
    p.ring2Mat.color.setHex(cyan);
    p.domeMat.color.setHex(cyan);
    p.flashMat.color.setHex(cyan);
    p.ring.scale.setScalar(0.3);
    p.ring2.scale.setScalar(0.3);
    p.dome.scale.setScalar(0.3);
    p.dome.position.y = 0.3;
    if (p.g.parent === null) pulses.group.add(p.g);
    return p;
  }

  function updatePulses(pulses, dt) {
    const pool = pulses.pool;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.life <= 0) { if (p.g.visible) p.g.visible = false; continue; }
      p.life = Math.max(0, p.life - dt * 1.35);
      const k = 1 - p.life;
      const grow = U.easeOutCubic(k);
      const rad = 0.3 + grow * (p.kind === 'obelisk' ? 22 : p.kind === 'relay' ? 13 : 7);
      p.ring.scale.setScalar(rad);
      p.ringMat.opacity = (1 - k) * (1 - k) * 0.5;
      p.ring2.scale.setScalar(rad * (0.55 + 0.5 * k));
      p.ring2Mat.opacity = (1 - k) * 0.22;
      p.dome.scale.setScalar(rad * (0.55 + k * 0.5));
      p.domeMat.opacity = (1 - k) * 0.45;
      p.dome.position.y = 0.3 + grow * 1.6;
      p.flashMat.opacity = Math.max(0, 1 - k * 4.2) * 0.55;
      p.flash.scale.setScalar(3 + k * 4);
      if (p.life <= 0) p.g.visible = false;
    }
  }

  /* ================================================================== */
  /*  System                                                            */
  /* ================================================================== */
  let relayMats = null;

  tech.create = function create(ctx) {
    getTex();
    relayMats = buildRelayMats();
    buildShardMats();

    const group = new THREE.Group();
    group.name = 'tech';
    (ctx.group || ctx.scene).add(group);
    const scannables = ctx.scannables || [];

    /* ---- shards ---- */
    const shards = [];
    const shardById = new Map();
    const shardLayout = L.shards || [];
    for (let i = 0; i < shardLayout.length; i++) {
      const cfg = shardLayout[i];
      const built = buildShard(cfg, i);
      const sh = built.state;
      sh.group.traverse((o) => { if (o.isMesh && o !== built.glow && o !== built.column) { o.castShadow = o.castShadow !== false; } });
      group.add(sh.group);
      const entry = {
        id: sh.id, group: sh.group, collected: false,
        position: new THREE.Vector3(cfg.x, built.baseY, cfg.z),
        _build: built, _state: sh
      };
      // keep entry.collected in sync with the animation state
      Object.defineProperty(entry, 'collected', {
        get() { return sh.collected; },
        set(v) { sh.collected = !!v; },
        enumerable: true, configurable: true
      });
      shards.push(entry);
      shardById.set(sh.id, entry);
      scannables.push({
        id: sh.id, label: '数据棱镜', category: 'shard',
        position: entry.position.clone(), radius: 6, focusY: 1.6, kind: '数据'
      });
    }

    /* ---- relays ---- */
    const relays = [];
    const relayById = new Map();
    const relayCfgs = L.relays || [];
    for (let i = 0; i < relayCfgs.length; i++) {
      const cfg = relayCfgs[i];
      const built = buildRelay(cfg, i);
      group.add(built.root);
      const entry = {
        id: built.state.id, group: built.root, active: false,
        position: built.state.position.clone(), label: built.state.label,
        _build: built, _state: built.state
      };
      relays.push(entry);
      relayById.set(entry.id, entry);
      scannables.push({
        id: entry.id, label: '中继信标 ' + 'ABC'[i], category: 'relay',
        position: entry.position.clone(), radius: 10, focusY: 5
      });
    }

    /* ---- obelisk ---- */
    const obBuilt = buildObelisk();
    group.add(obBuilt.root);
    group.add(obBuilt.groundDecalMesh);
    const obelisk = {
      id: 'obelisk', group: obBuilt.root, awake: false, level: 0,
      position: obBuilt.state.position.clone(), label: '无名方碑'
    };
    scannables.push({
      id: 'obelisk', label: '无名方碑', category: 'obelisk',
      position: obelisk.position.clone(), radius: 26, focusY: 9
    });

    /* ---- station holos ---- */
    const holos = buildHolos(ctx);
    group.add(holos.group);

    /* ---- pulses ---- */
    const pulses = buildPulses();
    group.add(pulses.group);

    /* ---- cheap fake shadow blob under the obelisk for ground contact ---- */
    // (the body is lit by the sun; a soft contact pool helps it read against the crater floor)

    /* ---- restore saved state ---- */
    const sShards = MG.state.shards || new Set();
    shards.forEach((entry) => {
      if (sShards.has(entry.id)) {
        entry.collected = true;
        entry._state.collected = true;
        entry._state.burst = 0;
        entry._state.show = 0;
        entry.group.visible = false;
      }
    });
    const sRelays = MG.state.relays || new Set();
    relays.forEach((entry) => {
      if (sRelays.has(entry.id)) {
        entry.active = true;
        entry._state.active = true;
        entry._state.on = 1;
        entry._state.energy = 1;
        entry._state.burst = 0;
      }
    });
    if (MG.state.flags && MG.state.flags.obeliskAwake) {
      obelisk.awake = true;
      obelisk.level = 1;
      obBuilt.state.awake = true;
      obBuilt.state.target = 1;
      obBuilt.state.level = 1;
      obBuilt.state.burst = 0;
    }

    /* ---------------------------------------------------------------- */
    /*  Public API                                                       */
    /* ---------------------------------------------------------------- */
    const collectShard = (id) => {
      const entry = shardById.get(id);
      if (!entry) return false;
      if (entry._state && entry._state.collected) return false;
      // mark + play burst in one place (collectShardVisual owns state + save)
      collectShardVisual(entry._build, false);
      if (ctx.audio) {
        if (ctx.audio.pickup) ctx.audio.pickup();
        else if (ctx.audio.ui) ctx.audio.ui();
      }
      MG.events.emit('shard', {
        id, name: (MG.data && MG.data.shardNames && MG.data.shardNames[shards.indexOf(entry)]) || '数据棱镜',
        n: MG.state.shards.size, total: shards.length
      });
      return true;
    };

    const activateRelay = (id) => {
      const entry = relayById.get(id);
      if (!entry) return false;
      if (entry.active) return false;
      entry.active = true;
      activateRelayVisual(entry._build, false);
      if (ctx.audio && ctx.audio.relay) {
        try { ctx.audio.relay(MG.state.relays.size); } catch (e) { /* ignore audio */ }
      }
      MG.events.emit('relay', { id, n: MG.state.relays.size, total: relays.length });
      if (api.allRelaysActive()) MG.events.emit('relays:all');
      return true;
    };

    const allRelaysActive = () => relays.length > 0 && relays.every((r) => r.active);

    const awakenObelisk = () => {
      const first = awakenObeliskVisual(obBuilt, false);
      if (first) {
        obelisk.awake = true;
        // staged burst after the beam has had a moment
        setTimeout(() => {
          spawnPulse(pulses, obelisk.position, 'obelisk');
          if (ctx.audio && ctx.audio.finalThump) { try { ctx.audio.finalThump(); } catch (e) { /* ignore */ } }
        }, 260);
        MG.events.emit('obelisk:awaken', { position: obelisk.position });
      }
      return first;
    };

    const setObeliskLevel = (k) => {
      const v = U.saturate(Number(k) || 0);
      obelisk.level = v;
      obBuilt.state.target = v;
      obBuilt.state.level = v;
      obBuilt.state.awake = v > 0.5;
      if (v > 0) {
        MG.state.flags.obeliskAwake = true;
        obelisk.awake = true;
      }
    };

    const scanPulse = (position, kind) => {
      if (!position) return null;
      spawnPulse(pulses, position, kind);
      return true;
    };

    const getShardPosition = (id) => {
      const e = shardById.get(id);
      if (!e) return null;
      return e.group.position.clone();
    };
    const getRelayPosition = (id) => {
      const e = relayById.get(id);
      if (!e) return null;
      return e.position.clone();
    };

    const api = {
      group, update, shards, relays, obelisk,
      collectShard, activateRelay, allRelaysActive, awakenObelisk, setObeliskLevel,
      scanPulse, getShardPosition, getRelayPosition,
      obeliskPosition: obelisk.position.clone(),
      // extras used by other systems/tests
      getShard: (id) => shardById.get(id) || null,
      getRelay: (id) => relayById.get(id) || null,
      position: group.position
    };

    /* ---- custom scene positions (obelisk ground decal is world-space) ---- */
    function update(dt, t) {
      if (!(dt > 0)) dt = 0.016;
      for (let i = 0; i < shards.length; i++) updateShard(shards[i]._build, dt, t);
      for (let i = 0; i < relays.length; i++) updateRelay(relays[i]._build, dt, t);
      updateObelisk(obBuilt, dt, t);
      updateHolos(holos, dt, t);
      updatePulses(pulses, dt);
      for (let i = 0; i < updaters.length; i++) updaters[i](dt, t);
      // sync mirrors
      obelisk.level = obBuilt.state.level;
      obelisk.awake = obBuilt.state.awake;
    }

    // Sync auto-collect with proximity/completion events emitted elsewhere (guarded: we emit too).
    let syncing = false;
    MG.events.on('shard', (p) => {
      if (syncing || !p || !p.id || !shardById.has(p.id)) return;
      syncing = true;
      try { collectShard(p.id); } finally { syncing = false; }
    });
    MG.events.on('relay', (p) => {
      if (syncing || !p || !p.id || !relayById.has(p.id)) return;
      syncing = true;
      try { activateRelay(p.id); } finally { syncing = false; }
    });

    return api;
  };

  // convenience: shard kinds for pulse coloring (not strictly needed)
  tech.pulseKindFor = (category) => category || 'scan';
})();

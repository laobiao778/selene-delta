/*
 * SELENE-Δ — lunar regolith terrain
 * Graded-heightfield regolith mesh from MG.world.heightAt with micro-relief, macro vertex
 * albedo (mare patches + crater ejecta rays + cool shadow tint), tileable procedural
 * albedo/normal/roughness maps, instanced boulders / slabs / pebbles, a distant ridge
 * continuation and rover tread decals. Classic script, no imports.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;
  const L = MG.CONFIG.layout;
  const TAU = Math.PI * 2;

  const terrain = (MG.systems.terrain = MG.systems.terrain || {});
  const SEED = 2087;
  const EXTENT = 450;          // half-size of the regolith mesh (m) → 900 × 900
  const WARP = 0.15;           // <1 concentrates grid columns near the outpost
  const FAR = 1500;            // outer radius of the distant ridge skirt
  const PAD_R = L.pad.r;

  const QUALITY = {
    ultra:  { N: 352, rocks: 860, pebbles: 1700, skirtRings: 28, skirtStride: 2, tex: 768, ntex: 384, macro: 768 },
    high:   { N: 288, rocks: 640, pebbles: 1250, skirtRings: 22, skirtStride: 2, tex: 512, ntex: 256, macro: 512 },
    medium: { N: 196, rocks: 340, pebbles: 620,  skirtRings: 16, skirtStride: 3, tex: 384, ntex: 192, macro: 384 },
    low:    { N: 128, rocks: 130, pebbles: 260,  skirtRings: 10, skirtStride: 4, tex: 256, ntex: 128, macro: 256 }
  };

  /* ------------------------------------------------------------------ */
  /* Surface field: analytic height + micro-relief                      */
  /* ------------------------------------------------------------------ */
  function padFade(d) {
    return U.smoothstep(PAD_R + 3, L.pad.blend + 4, d);
  }

  function reliefAt(x, z) {
    const d = Math.sqrt(x * x + z * z);
    if (d > EXTENT + 260) return 0;
    // high-frequency relief has to fade out before the graded grid gets too coarse,
    // otherwise it aliases into a visible quilt pattern in the distance
    // half-strength presence right outside the pad rim so the bank still has surface relief
    const hf = 1 - 0.45 * U.smoothstep(70, 210, d);
    // fine gravel ripples (~4 m), warped so the value-noise lattice never lines up
    const wx = x + U.noise2(x * 0.011, z * 0.011, SEED + 331) * 30;
    const wz = z + U.noise2(x * 0.011 + 7, z * 0.011 - 3, SEED + 337) * 30;
    let r = (U.fbm(wx * 0.235 + 13.7, wz * 0.198 - 6.2, 3, 2.1, 0.5, SEED + 311) - 0.5) * 0.22 * hf;
    // small drifts / mounds (~16 m)
    r += (U.fbm(x * 0.063 - 3.3, z * 0.063 + 8.9, 3, 2.0, 0.5, SEED + 317) - 0.5) * 0.62;
    // long regolith ripples (~38 m) — the dominant soft undulation
    r += (U.ridged(x * 0.027 + 1.7, z * 0.027 - 2.3, 2, SEED + 323) - 0.52) * 0.85 * (0.45 + 0.55 * hf);
    // sparse small uneven mounds (~9 m), faded with the rest of the high-frequency band
    r += (U.ridged(wx * 0.092 - 5.1, wz * 0.084 + 2.7, 3, SEED + 327) - 0.5) * 0.34 * hf;
    const amp = 0.34 + 0.66 * U.smoothstep(120, 340, d);
    return r * padFade(d) * amp * 0.45;
  }

  function surfaceAt(x, z) {
    return MG.world.heightAt(x, z) + reliefAt(x, z);
  }

  /* ------------------------------------------------------------------ */
  /* Tileable procedural texture generation                             */
  /* ------------------------------------------------------------------ */
  const wrapHash = (x, y, P, seed) => {
    const xi = ((x % P) + P) % P, yi = ((y % P) + P) % P;
    return U.hash2(xi, yi, seed);
  };
  function tnoise(u, v, P, seed) {
    const x = u * P, y = v * P;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const a = wrapHash(xi, yi, P, seed), b = wrapHash(xi + 1, yi, P, seed);
    const c = wrapHash(xi, yi + 1, P, seed), d = wrapHash(xi + 1, yi + 1, P, seed);
    const top = a + (b - a) * sx;
    const bot = c + (d - c) * sx;
    return top + (bot - top) * sy;
  }
  function tfbm(u, v, P, oct, seed) {
    let amp = 0.5, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * tnoise(u, v, P, seed + i * 97);
      norm += amp;
      amp *= 0.5; P *= 2;
    }
    return sum / norm;
  }

  function makeRegolithTextures(size, nsize) {
    const rnd = U.rng(SEED + 1201);
    // few, large, very soft pits (hard dark bowls repeat too obviously when tiled)
    const pits = [];
    for (let i = 0; i < 3; i++) {
      pits.push({ x: rnd() * size, y: rnd() * size, r: size * (0.06 + rnd() * 0.1), d: 0.5 + rnd() * 0.5 });
    }
    const pebbles = [];
    const pebCount = Math.round(size * 1.7);
    for (let i = 0; i < pebCount; i++) {
      pebbles.push({
        x: rnd() * size, y: rnd() * size,
        rx: 0.7 + rnd() * rnd() * 3.0, ry: 0.6 + rnd() * 1.8,
        h: 0.35 + rnd() * 0.7, light: rnd() > 0.5
      });
    }

    const albedo = new Float32Array(size * size);
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size;
        // keep the base tile high-frequency only: any low-frequency content here would
        // repeat visibly every 15 m and read as quilted fabric from the air
        const n1 = tfbm(u, v, 32, 3, 11);
        const n2 = tnoise(u, v, 96, 29);
        const n3 = wrapHash(x, y, size, 3);
        const i = y * size + x;
        albedo[i] = 0.50 + (n1 - 0.5) * 0.13 + (n2 - 0.5) * 0.15 + (n3 - 0.5) * 0.17;
        height[i] = 0.50 + (n1 - 0.5) * 0.50 + (n2 - 0.5) * 0.38;
        // scattered welded micro-craters, much denser than the tile-scale pits
        const cr = wrapHash(x >> 2, y >> 2, size >> 2, 81);
        if (cr > 0.988) {
          const jx = x & 3, jy = y & 3;
          const d2 = (jx - 1.5) * (jx - 1.5) + (jy - 1.5) * (jy - 1.5);
          height[i] -= (1 - d2 / 6) * 0.30;
        }
      }
    }

    // wrapped stamp: run a draw callback at every periodic copy that can reach the canvas
    const stamp = (px, py, reach, fn) => {
      for (let oy = -size; oy <= size; oy += size) {
        for (let ox = -size; ox <= size; ox += size) {
          const cx = px + ox, cy = py + oy;
          if (cx < -reach || cy < -reach || cx > size + reach || cy > size + reach) continue;
          fn(cx, cy);
        }
      }
    };

    // small impact pits: dark bowl, bright rim
    pits.forEach((p) => {
      const reach = p.r * 1.3 + 2;
      stamp(p.x, p.y, reach, (cx, cy) => {
        const x0 = Math.max(0, Math.floor(cx - reach));
        const x1 = Math.min(size - 1, Math.ceil(cx + reach));
        const y0 = Math.max(0, Math.floor(cy - reach));
        const y1 = Math.min(size - 1, Math.ceil(cy + reach));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = (x + 0.5 - cx) / p.r, dy = (y + 0.5 - cy) / p.r;
            const q = Math.sqrt(dx * dx + dy * dy);
            if (q > 1.26) continue;
            const i = y * size + x;
            if (q < 0.86) {
              const k = 1 - q / 0.86;
              height[i] -= p.d * 0.16 * k;
              albedo[i] *= 1 - 0.07 * k;
            } else {
              const k = 1 - Math.abs(q - 1.03) / 0.23;
              if (k > 0) {
                height[i] += p.d * 0.07 * k;
                albedo[i] *= 1 + 0.08 * k;
              }
            }
          }
        }
      });
    });

    // pebble speckle: lit dome with a contact shadow toward the sun side (-x,-y)
    pebbles.forEach((p) => {
      const reach = Math.max(p.rx, p.ry) + 2;
      stamp(p.x, p.y, reach, (cx, cy) => {
        const x0 = Math.max(0, Math.floor(cx - reach));
        const x1 = Math.min(size - 1, Math.ceil(cx + reach));
        const y0 = Math.max(0, Math.floor(cy - reach));
        const y1 = Math.min(size - 1, Math.ceil(cy + reach));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = (x + 0.5 - cx) / (p.rx + 0.4), dy = (y + 0.5 - cy) / (p.ry + 0.4);
            const q = dx * dx + dy * dy;
            const i = y * size + x;
            if (q < 1) {
              const k = 1 - q;
              height[i] += p.h * 0.22 * k;
              albedo[i] += (p.light ? 0.07 : -0.04) * k;
            } else if (q < 2.0) {
              const k = (2.0 - q) * Math.max(0, -(dx + dy) * 0.5);
              albedo[i] -= 0.03 * k;
            }
          }
        }
      });
    });

    /* albedo */
    const cA = U.makeCanvas(size);
    const gA = U.ctx2d(cA);
    const img = gA.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const v = Math.round(U.clamp(albedo[i], 0.12, 1.0) * 255);
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = Math.round(Math.min(255, v * 0.992));
      img.data[i * 4 + 2] = Math.round(Math.min(255, v * 0.975));
      img.data[i * 4 + 3] = 255;
    }
    gA.putImageData(img, 0, 0);

    /* height → roughness */
    const cR = U.makeCanvas(size);
    const gR = U.ctx2d(cR);
    const imgR = gR.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const v = Math.round(U.clamp(206 + height[i] * 40, 0, 255));
      imgR.data[i * 4] = v; imgR.data[i * 4 + 1] = v; imgR.data[i * 4 + 2] = v;
      imgR.data[i * 4 + 3] = 255;
    }
    gR.putImageData(imgR, 0, 0);

    /* height → normal map */
    const cN = U.makeCanvas(nsize);
    const gN = U.ctx2d(cN);
    const imgN = gN.createImageData(nsize, nsize);
    const step = size / nsize;
    const strength = 1.4;
    const hAt = (x, y) => {
      const xx = ((x % size) + size) % size;
      const yy = ((y % size) + size) % size;
      return height[yy * size + xx];
    };
    for (let y = 0; y < nsize; y++) {
      for (let x = 0; x < nsize; x++) {
        const sx = Math.floor(x * step), sy = Math.floor(y * step);
        const nx0 = (hAt(sx - 1, sy) - hAt(sx + 1, sy)) * strength;
        const ny0 = (hAt(sx, sy + 1) - hAt(sx, sy - 1)) * strength;
        const inv = 1 / Math.sqrt(nx0 * nx0 + ny0 * ny0 + 1);
        const i = (y * nsize + x) * 4;
        imgN.data[i] = Math.round((nx0 * inv * 0.5 + 0.5) * 255);
        imgN.data[i + 1] = Math.round((ny0 * inv * 0.5 + 0.5) * 255);
        imgN.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        imgN.data[i + 3] = 255;
      }
    }
    gN.putImageData(imgN, 0, 0);

    const aniso = Math.max(4, MG.env.maxAniso || 8);
    const albedoTex = U.toTexture(cA, { srgb: true, aniso });
    albedoTex.wrapS = albedoTex.wrapT = THREE.RepeatWrapping;
    albedoTex.name = 'regolith-albedo';
    const normalTex = U.toTexture(cN, { srgb: false, aniso });
    normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;
    normalTex.name = 'regolith-normal';
    const roughTex = U.toTexture(cR, { srgb: false, aniso: 4 });
    roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
    roughTex.name = 'regolith-rough';
    // mean linear albedo of the tile, used to dissolve the tile into a flat tone at distance
    let sum = 0;
    for (let i = 0; i < size * size; i++) sum += Math.pow(U.clamp(albedo[i], 0.12, 1.0), 2.2);
    const mean = sum / (size * size);
    return { albedo: albedoTex, normal: normalTex, rough: roughTex, mean };
  }

  /* ------------------------------------------------------------------ */
  /* Macro albedo: one unique, non-tiling map for the whole 900 m field  */
  /* (tileable detail above handles close-ups; this handles everything   */
  /*  from ~4 m to the horizon without any visible repeat)               */
  /* ------------------------------------------------------------------ */
  function makeMacroTexture(size) {
    const c = U.makeCanvas(size);
    const g = U.ctx2d(c);
    const img = g.createImageData(size, size);
    const rnd = U.rng(SEED + 4401);
    // scattered shallow micro-crater fields, softly stamped into the map
    const pits = [];
    for (let i = 0; i < 90; i++) {
      pits.push({
        x: rnd() * size, y: rnd() * size,
        r: size * (0.0016 + Math.pow(rnd(), 2.4) * 0.016),
        d: 0.4 + rnd() * 0.6
      });
    }
    const val = new Float32Array(size * size);
    const S = 900 / size; // metres per texel
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const mx = (x / size) * 900 - 450, mz = (y / size) * 900 - 450;
        // blotchy deposition at 3 m / 9 m / 28 m / 90 m, plus a soft streaky component
        let v =
          (U.fbm(mx * 0.011 - 3.0, mz * 0.011 + 6.0, 3, 2.1, 0.55, 601) - 0.5) * 0.36 +
          (U.fbm(mx * 0.036 + 8.0, mz * 0.036 - 2.0, 3, 2.0, 0.5, 607) - 0.5) * 0.30 +
          (U.fbm(mx * 0.11 - 5.0, mz * 0.11 + 1.0, 2, 2.0, 0.5, 613) - 0.5) * 0.22 +
          (U.fbm(mx * 0.0035 + 1.0, mz * 0.0035 - 7.0, 3, 2.05, 0.5, 619) - 0.5) * 0.46;
        // fine grain
        v += (U.hash2(x, y, 23) - 0.5) * 0.05;
        // rilles / rake marks: thin darker streaks
        const rl = U.ridged(mx * 0.016 + 2.4, mz * 0.016 - 1.6, 3, 631);
        v -= Math.max(0, rl - 0.72) * 0.55;
        val[y * size + x] = U.saturate(0.5 + v);
      }
    }
    // micro-craters: dark bowl + bright rim (drawn in place, no wrapping needed)
    pits.forEach((p) => {
      const reach = p.r * 1.3 + 2;
      const x0 = Math.max(0, Math.floor(p.x - reach)), x1 = Math.min(size - 1, Math.ceil(p.x + reach));
      const y0 = Math.max(0, Math.floor(p.y - reach)), y1 = Math.min(size - 1, Math.ceil(p.y + reach));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = (x + 0.5 - p.x) / p.r, dy = (y + 0.5 - p.y) / p.r;
          const q = Math.sqrt(dx * dx + dy * dy);
          if (q > 1.22) continue;
          const i = y * size + x;
          if (q < 0.85) val[i] -= p.d * 0.10 * (1 - q / 0.85);
          else {
            const k = 1 - Math.abs(q - 1.0) / 0.22;
            if (k > 0) val[i] += p.d * 0.09 * k;
          }
        }
      }
    });
    for (let i = 0; i < size * size; i++) {
      const v = U.clamp(val[i], 0, 1);
      // contrast-widen around the mean, then clamp (sRGB bytes)
      const vv = U.clamp(0.5 + (v - 0.5) * 1.55, 0, 1);
      img.data[i * 4] = Math.round(vv * 255);
      img.data[i * 4 + 1] = Math.round(Math.min(255, vv * 255 * 0.990));
      img.data[i * 4 + 2] = Math.round(Math.min(255, vv * 255 * 0.972));
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const tex = U.toTexture(c, { srgb: true, aniso: Math.max(4, MG.env.maxAniso || 8) });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.name = 'regolith-macro';
    return tex;
  }

  /* ------------------------------------------------------------------ */
  /* Ground mesh (graded grid: dense near the outpost)                  */
  /* ------------------------------------------------------------------ */
  const warpAxis = (u) => EXTENT * (WARP * u + (1 - WARP) * u * u * u);

  function buildGround(N) {
    const side = N + 1;
    const vertCount = side * side;
    const pos = new Float32Array(vertCount * 3);
    const uv = new Float32Array(vertCount * 2);
    for (let j = 0; j < side; j++) {
      const z = warpAxis((j / N) * 2 - 1);
      for (let i = 0; i < side; i++) {
        const x = warpAxis((i / N) * 2 - 1);
        const k = j * side + i;
        pos[k * 3] = x;
        pos[k * 3 + 1] = surfaceAt(x, z);
        pos[k * 3 + 2] = z;
        uv[k * 2] = (x + EXTENT) / (EXTENT * 2);
        uv[k * 2 + 1] = (z + EXTENT) / (EXTENT * 2);
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let w = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * side + i, b = a + 1, c = a + side, d = c + 1;
        idx[w++] = a; idx[w++] = c; idx[w++] = b;
        idx[w++] = b; idx[w++] = c; idx[w++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  /* ---- macro vertex albedo: mare patches, ejecta rays, cool tint ---- */
  const RAY_CRATERS = MG.world.craters.filter((c) => c.r >= 18);
  const raySeedFor = (i) => 500 + i * 37;
  const macroOut = { r: 1, g: 1, b: 1 };

  /**
   * Large-scale regolith albedo at (x,z) for a surface with normal (nx,ny,nz).
   * Shared by the near ground mesh and the distant ridge so the seam is invisible.
   */
  function macroColor(x, z, nx, ny, nz, out) {
    const sun = MG.CONFIG.sunDir;
    const rayCount = RAY_CRATERS.length;
    const n1 = U.fbm(x * 0.0042 + 3.1, z * 0.0042 - 1.7, 4, 2.05, 0.5, 221);
    const fine = U.fbm(x * 0.019 - 4.2, z * 0.019 + 6.1, 3, 2.0, 0.5, 241);
    const mid = U.fbm(x * 0.0105 + 7.7, z * 0.0105 - 5.5, 3, 2.1, 0.55, 251);
    const mareN = U.fbm(x * 0.0034 - 8.0, z * 0.0034 + 4.0, 3, 2.1, 0.55, 233);
    const mareN2 = U.fbm(x * 0.0068 + 2.2, z * 0.0068 - 9.4, 3, 2.0, 0.5, 259);
    const mare = U.smoothstep(0.40, 0.60, mareN) * 0.75 + U.smoothstep(0.55, 0.75, mareN2) * 0.45;
    let b = 0.70 + (n1 - 0.5) * 0.62 + (fine - 0.5) * 0.22 + (mid - 0.5) * 0.40;
    b *= 1 - U.saturate(mare) * 0.42;

    // ejecta rays from the large craters
    let ray = 0;
    for (let r = 0; r < rayCount; r++) {
      const c = RAY_CRATERS[r];
      const dx = x - c.x, dz = z - c.z;
      const dd = Math.sqrt(dx * dx + dz * dz);
      if (dd < c.r * 0.84 || dd > c.r * 5.2) continue;
      const ang = Math.atan2(dz, dx);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const n = U.fbm(ca * 2.3 + 5.3, sa * 2.3 - 2.1, 3, 2.2, 0.55, raySeedFor(r));
      const streak = U.smoothstep(0.48, 0.70, n);
      const filigree = 0.60 + 0.40 * U.noise2(ang * 11.0, dd * 0.055, raySeedFor(r) + 3);
      const fall = Math.exp(-Math.max(0, dd - c.r * 0.9) / (c.r * 2.6));
      ray += streak * filigree * fall;
      if (dd < c.r * 1.05) b *= 1 - 0.10 * (1 - dd / (c.r * 1.05));
    }
    b *= 1 + Math.min(0.55, ray) * 0.34;

    // cool blue-grey where the surface turns away from the sun
    const facing = nx * sun.x + ny * sun.y + nz * sun.z;
    const cool = U.saturate(0.22 - facing) * 0.55;
    const lift = U.saturate(ny) * 0.035;
    out.r = b * (1 - cool * 0.15) * (1 - mare * 0.03) + lift * 0.4;
    out.g = b * (1 - cool * 0.09) * (1 - mare * 0.02) + lift * 0.62;
    out.b = b * (1 + cool * 0.05) + lift * 0.85;
    return out;
  }

  function buildGroundColors(geo) {
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const c = macroColor(pos.getX(i), pos.getZ(i), nrm.getX(i), nrm.getY(i), nrm.getZ(i), macroOut);
      const dith = 1 + (U.hash2(i, 31, 881) - 0.5) * 0.03;
      colors[i * 3] = U.clamp(c.r * dith, 0.35, 1.3);
      colors[i * 3 + 1] = U.clamp(c.g * dith, 0.35, 1.3);
      colors[i * 3 + 2] = U.clamp(c.b * dith, 0.35, 1.3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  /* ------------------------------------------------------------------ */
  /* Distant ridge skirt (seamless continuation of the ground edges)    */
  /* ------------------------------------------------------------------ */
  function farPeaks(x, z) {
    // use the square's own edge coordinate so the fade is identical on every side and corner
    // (a radial fade would jump at the ground border near the corners and open a cliff)
    const q = Math.max(Math.abs(x), Math.abs(z)) / EXTENT;
    const k = U.smoothstep(1.02, 1.45, q);
    if (k <= 0) return 0;
    const ang = Math.atan2(z, x);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    // three ridge frequencies: broad massifs, secondary ranges, and a sharp crest layer
    const broad = U.ridged(x * 0.0034 + 5.1, z * 0.0034 - 9.3, 4, SEED + 401);
    const mid = U.ridged(x * 0.0092 - 2.4, z * 0.0092 + 7.7, 3, SEED + 409);
    const crest = U.ridged(x * 0.019 + 1.3, z * 0.019 - 4.4, 3, SEED + 417);
    const band = 0.42 + 0.58 * U.fbm(ca * 3.2 + 8, sa * 3.2 + 2, 3, 2.1, 0.55, SEED + 71);
    const shoulder = 0.30 + 0.70 * U.fbm(x * 0.0011 + 2, z * 0.0011 - 5, 2, 2, 0.5, SEED + 415);
    const h = (broad - 0.10) * 230 * band * shoulder
      + (mid - 0.44) * 74 * band
      + Math.max(0, crest - 0.70) * 52 * band;
    return k * k * Math.max(0, h);
  }

  function buildSkirt(N, stride, rings) {
    const full = [], coarse = [];
    for (let i = 0; i <= N; i++) full.push(i);
    for (let i = 0; i <= N; i += stride) coarse.push(i);
    if (coarse[coarse.length - 1] !== N) coarse.push(N);

    const verts = [];
    const cols = [];
    const idx = [];
    const stripBase = [];
    const ringStart = [];
    const posOf = (s, i, k) => {
      const u = warpAxis((i / N) * 2 - 1);
      const sc = Math.pow(FAR / EXTENT, k / rings);
      if (s === 0) return [u * sc, -EXTENT * sc];
      if (s === 1) return [EXTENT * sc, u * sc];
      if (s === 2) return [u * sc, EXTENT * sc];
      return [-EXTENT * sc, u * sc];
    };

    for (let s = 0; s < 4; s++) {
      stripBase[s] = idx.length;
      ringStart.length = 0;
      for (let k = 0; k <= rings; k++) {
        ringStart.push(verts.length / 3);
        const list = k === 0 ? full : coarse;
        for (let ci = 0; ci < list.length; ci++) {
          const i = list[ci];
          const p = posOf(s, i, k);
          let y = surfaceAt(p[0], p[1]);
          if (k > 0) y += farPeaks(p[0], p[1]);
          verts.push(p[0], y, p[1]);
          // flat-ish normal: the ridge is far away, so use a broad up + radial slope
          const d = Math.sqrt(p[0] * p[0] + p[1] * p[1]);
          const hx = farPeaks(p[0] + 40, p[1]) - farPeaks(p[0] - 40, p[1]);
          const hz = farPeaks(p[0], p[1] + 40) - farPeaks(p[0], p[1] - 40);
          const nx0 = -hx / 80, nz0 = -hz / 80;
          const inv = 1 / Math.sqrt(nx0 * nx0 + 1 + nz0 * nz0);
          const c = macroColor(p[0], p[1], nx0 * inv, inv, nz0 * inv, macroOut);
          // aerial perspective: far ridges desaturate and settle toward the sky ink
          const haze = U.smoothstep(500, 1400, d);
          const k2 = 1 - haze * 0.28;
          cols.push(c.r * k2, c.g * k2, c.b * k2);
        }
      }
      // ring 0 (full) → ring 1 (coarse) fan; then coarse → coarse quads
      for (let k = 0; k < rings; k++) {
        const listA = k === 0 ? full : coarse;
        const listB = coarse;
        const startA = ringStart[k], startB = ringStart[k + 1];
        if (k === 0) {
          // each coarse segment spans several fine segments
          for (let j = 0; j < listB.length - 1; j++) {
            const i0 = listB[j], i1 = listB[j + 1];
            for (let f = i0; f < i1; f++) {
              const fa = startA + f, fb = startA + f + 1;
              const ca = startB + j, cb = startB + j + 1;
              idx.push(fa, ca, fb, fb, ca, cb);
            }
          }
        } else {
          for (let j = 0; j < listA.length - 1; j++) {
            const a = startA + j, b = a + 1;
            const c = startB + j, d = c + 1;
            idx.push(a, c, b, b, c, d);
          }
        }
      }
    }

    // orient every strip the same way (upward), flipping if needed
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    // world-space UVs so the regolith tile continues across the skirt
    const uvs = new Float32Array(verts.length / 3 * 2);
    for (let i = 0, n = verts.length / 3; i < n; i++) {
      uvs[i * 2] = (verts[i * 3] + EXTENT) / (EXTENT * 2);
      uvs[i * 2 + 1] = (verts[i * 3 + 2] + EXTENT) / (EXTENT * 2);
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nr = geo.attributes.normal;
    let upSum = 0;
    for (let i = 0; i < nr.count; i += 37) upSum += nr.getY(i);
    if (upSum < 0) {
      for (let i = 0; i < idx.length; i += 3) {
        const tmp = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = tmp;
      }
      geo.setIndex(idx);
      geo.computeVertexNormals();
    }
    geo.computeBoundingSphere();
    return geo;
  }

  /* ------------------------------------------------------------------ */
  /* Rock geometry                                                       */
  /* ------------------------------------------------------------------ */
  function distortGeo(geo, seed, amount) {
    const p = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k1 = Math.round(v.x * 971);
      const k2 = Math.round(v.y * 977) + Math.round(v.z * 983);
      const h1 = U.hash2(k1, k2, seed);
      const h2 = U.hash2(k2 + 13, k1 - 7, seed + 5);
      const radial = 1 + (h1 - 0.5) * amount * 1.7;
      v.multiplyScalar(radial);
      v.x *= 1 + (h2 - 0.5) * amount * 0.8;
      v.y *= 1 + (h1 - 0.5) * amount * 0.35;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildRockGeos() {
    const boulder = distortGeo(new THREE.DodecahedronGeometry(1, 0), 37, 0.34);
    const angular = distortGeo(new THREE.IcosahedronGeometry(1, 0), 51, 0.50);
    const slab = distortGeo(new THREE.DodecahedronGeometry(1, 0), 63, 0.20);
    slab.scale(1.0, 0.30, 0.80);
    const pebble = distortGeo(new THREE.TetrahedronGeometry(1, 0), 77, 0.30);
    pebble.scale(1.0, 0.62, 1.0);
    return { boulder, angular, slab, pebble };
  }

  /* ------------------------------------------------------------------ */
  /* Rover tread decal texture                                          */
  /* ------------------------------------------------------------------ */
  function makeTrackTexture() {
    const w = 96, h = 192;
    const c = U.makeCanvas(w, h);
    const g = U.ctx2d(c);
    g.clearRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, 'rgba(24,21,18,0)');
    grd.addColorStop(0.14, 'rgba(24,21,18,0.92)');
    grd.addColorStop(0.5, 'rgba(24,21,18,0.97)');
    grd.addColorStop(0.86, 'rgba(24,21,18,0.92)');
    grd.addColorStop(1, 'rgba(24,21,18,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // tread bars knocked out of the band
    g.globalCompositeOperation = 'destination-out';
    for (let y = 4; y < h; y += 24) {
      g.fillStyle = 'rgba(0,0,0,0.72)';
      g.beginPath();
      g.moveTo(w * 0.18, y);
      g.lineTo(w * 0.5, y + 9);
      g.lineTo(w * 0.82, y);
      g.lineTo(w * 0.82, y + 4);
      g.lineTo(w * 0.5, y + 13);
      g.lineTo(w * 0.18, y + 4);
      g.closePath();
      g.fill();
    }
    // ragged outer edges
    g.fillStyle = 'rgba(0,0,0,0.8)';
    const rnd = U.rng(SEED + 777);
    for (let i = 0; i < 44; i++) {
      const y = rnd() * h;
      g.beginPath();
      g.arc(rnd() > 0.5 ? 3 : w - 3, y, 3 + rnd() * 6, 0, TAU);
      g.fill();
    }
    const tex = U.toTexture(c, { srgb: true, aniso: 2 });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.name = 'tread';
    return tex;
  }

  /* ------------------------------------------------------------------ */
  /* create()                                                          */
  /* ------------------------------------------------------------------ */
  terrain.create = function create(ctx) {
    const group = new THREE.Group();
    group.name = 'terrain';
    (ctx.group || ctx.scene).add(group);

    const q = MG.state.q || 'high';
    const CFG = QUALITY[q] || QUALITY.high;

    // Dev-stage convenience: tools/stage.html adds a stand-in ground plane and pad disc;
    // hide the ground so only this module's regolith is judged. Never active in the game.
    const rootScene = ctx.scene || (ctx.group && ctx.group.parent) || group.parent;
    if (rootScene && /stage\.html/.test(location.pathname + location.search) && MG.kit && MG.kit.tex) {
      rootScene.traverse((o) => {
        if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' &&
          o.geometry.parameters && o.geometry.parameters.width >= 600 &&
          o.material && o.material.map === MG.kit.tex.rock) {
          o.visible = false;
        }
      });
    }

    /* ---- textures + material ---- */
    const tex = makeRegolithTextures(CFG.tex, CFG.ntex);
    const macroTex = makeMacroTexture(CFG.macro);
    // widen the macro map's contrast: the raw field is quite soft
    macroTex.userData = { mean: 0.5 };
    const mapTile = 15.5, normTile = 5.2, roughTile = 21.0;
    tex.albedo.repeat.set((EXTENT * 2) / mapTile, (EXTENT * 2) / mapTile);
    tex.normal.repeat.set((EXTENT * 2) / normTile, (EXTENT * 2) / normTile);
    tex.rough.repeat.set((EXTENT * 2) / roughTile, (EXTENT * 2) / roughTile);

    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tex.albedo, normalMap: tex.normal, roughnessMap: tex.rough,
      normalScale: new THREE.Vector2(q === 'low' ? 0.5 : 0.68, q === 'low' ? 0.5 : 0.68),
      roughness: 1.0, metalness: 0.0, vertexColors: true, dithering: true,
      envMap: MG.kit && MG.kit.envMap ? MG.kit.envMap : null, envMapIntensity: 0.2
    });
    // Multi-scale albedo break-up. The lowest frequency layer never fades, so aerial views
    // still get large tonal drift without any 15 m tile repeat; fine layers fade with distance.
    groundMat.onBeforeCompile = (shader) => {
      // raw 0..1 UV over the 900 m field (vMapUv is pre-multiplied by map.repeat)
      shader.vertexShader = 'varying vec2 vTerrainUv;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vTerrainUv = uv;'
      );
      shader.fragmentShader = [
        'uniform sampler2D uDetailTex;',
        'uniform sampler2D uMacroTex;',
        'uniform float uTileMean;',
        'varying vec2 vTerrainUv;',
        shader.fragmentShader
      ].join('\n');
      shader.uniforms.uDetailTex = { value: tex.albedo };
      shader.uniforms.uMacroTex = { value: macroTex };
      shader.uniforms.uTileMean = { value: tex.mean };
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        [
          '#include <map_fragment>',
          '#ifdef USE_MAP',
          '  float _cam = length( vViewPosition );',
          '  float _fB = 1.0 - smoothstep( 30.0, 120.0, _cam );',
          '  float _fC = 1.0 - smoothstep( 18.0, 70.0, _cam );',
          '  float _baseFade = 1.0 - smoothstep( 55.0, 220.0, _cam );',
          // Base tile: dissolve to its mean once the 15 m repeat would be legible.
          '  diffuseColor.rgb = mix( vec3( uTileMean * 0.96 ), diffuseColor.rgb, _baseFade );',
          // Rotated, non-integer-scaled copy of the base tile: breaks the lattice near the player.
          '  vec2 _ruv = mat2( 0.78, -0.63, 0.63, 0.78 ) * ( vTerrainUv * 21.7 ) + 0.31;',
          '  float _mR = dot( texture2D( uDetailTex, _ruv ).rgb, vec3( 0.33333 ) ) - 0.515;',
          '  diffuseColor.rgb *= clamp( 1.0 + _mR * ( 0.10 + 0.40 * _baseFade ), 0.64, 1.32 );',
          // Tiling mid bands: 180 m and 60 m periods, gone before they could repeat visibly.
          '  float _mB = dot( texture2D( uDetailTex, vTerrainUv * 5.0 + vec2( 0.71, 0.19 ) ).rgb, vec3( 0.33333 ) ) - 0.515;',
          '  float _mC = dot( texture2D( uDetailTex, vTerrainUv * 15.0 + vec2( 0.37, 0.83 ) ).rgb, vec3( 0.33333 ) ) - 0.515;',
          '  diffuseColor.rgb *= clamp( 1.0 + _mB * ( 0.26 + 0.30 * _fB ) + _mC * ( 0.12 + 0.34 * _fC ), 0.66, 1.34 );',
          // Unique 900 m macro map: carries all detail past ~2 m and never repeats.
          '  vec3 _mac = texture2D( uMacroTex, vTerrainUv ).rgb;',
          '  float _mM = dot( _mac, vec3( 0.33333 ) ) - 0.5;',
          '  diffuseColor.rgb *= clamp( 1.0 + _mM * mix( 0.95, 0.52, _baseFade ), 0.52, 1.52 );',
          '#endif'
        ].join('\n')
      );
      // fade the normal-map perturbation out with distance (no far moiré / glitter)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        [
          '#include <normal_fragment_maps>',
          '#ifdef USE_NORMALMAP',
          '  {',
          '    float _cn = length( vViewPosition );',
          '    float _nf = mix( 0.30, 1.0, 1.0 - smoothstep( 40.0, 220.0, _cn ) );',
          '    normal = normalize( mix( vec3( 0.0, 0.0, 1.0 ), normal, _nf ) );',
          '  }',
          '#endif'
        ].join('\n')
      );
    };
    groundMat.customProgramCacheKey = () => 'terrain-ground-v1';

    /* ---- ground ---- */
    const groundGeo = buildGround(CFG.N);
    buildGroundColors(groundGeo);
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.castShadow = false;
    groundMesh.receiveShadow = true;
    groundMesh.name = 'regolith';
    group.add(groundMesh);

    /* ---- distant ridge continuation ---- */
    const skirtGeo = buildSkirt(CFG.N, CFG.skirtStride, CFG.skirtRings);
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.99, metalness: 0.0, vertexColors: true, dithering: true,
      map: tex.albedo, normalMap: tex.normal, normalScale: new THREE.Vector2(0.28, 0.28)
    });
    // same macro albedo layers, but the fine detail is always faded: the ridge must never show
    // the near tile, only broad tonal structure plus its own vertex-lit slopes
    skirtMat.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying vec2 vTerrainUv;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vTerrainUv = uv;'
      );
      shader.fragmentShader = 'varying vec2 vTerrainUv;\nuniform float uTileMean;\nuniform sampler2D uMacroTex;\n' + shader.fragmentShader;
      shader.uniforms.uTileMean = { value: tex.mean };
      shader.uniforms.uMacroTex = { value: macroTex };
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        [
          '#include <map_fragment>',
          '#ifdef USE_MAP',
          '  diffuseColor.rgb = mix( vec3( uTileMean ), diffuseColor.rgb, 0.30 );',
          '  diffuseColor.rgb *= 0.86;',
          // the macro map's UV only spans the 900 m field; clamp keeps the outer ridge tonal
          '  vec3 _mac = texture2D( uMacroTex, clamp( vTerrainUv, 0.0, 1.0 ) ).rgb;',
          '  float _m = dot( _mac, vec3( 0.33333 ) ) - 0.5;',
          '  diffuseColor.rgb *= clamp( 1.0 + _m * 0.55, 0.62, 1.42 );',
          '#endif'
        ].join('\n')
      );
    };
    skirtMat.customProgramCacheKey = () => 'terrain-skirt-v1';
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.receiveShadow = false;
    skirt.castShadow = false;
    skirt.name = 'distant-ridge';
    group.add(skirt);

    /* ---- rocks ---- */
    const rockGeos = buildRockGeos();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x5f5b55, map: MG.kit && MG.kit.tex ? MG.kit.tex.rock : null,
      roughness: 0.95, metalness: 0.02, flatShading: true,
      envMap: MG.kit && MG.kit.envMap ? MG.kit.envMap : null, envMapIntensity: 0.38,
      emissive: 0x08080a, emissiveIntensity: 0.25
    });

    const dummy = new THREE.Object3D();
    const rockColor = new THREE.Color();
    const rockBuckets = { boulder: [], angular: [], slab: [] };
    const heroes = [
      { x: 63, z: 47, s: 2.4 }, { x: -74, z: -53, s: 2.1 }, { x: 108, z: -84, s: 2.7 },
      { x: -110, z: 91, s: 2.2 }, { x: -84, z: 30, s: 1.9 }, { x: 41, z: -104, s: 2.5 },
      { x: 141, z: 58, s: 2.0 }
    ];

    (function scatterRocks() {
      const rnd = U.rng(SEED + 911);
      const limit = CFG.rocks;
      let placed = 0, tries = 0;
      while (placed < limit && tries < limit * 22) {
        tries++;
        let x, z;
        if (rnd() < 0.30) {
          // bias toward crater rims / ejecta fields
          const c = MG.world.craters[Math.floor(rnd() * MG.world.craters.length)];
          const a = rnd() * TAU;
          const rr = c.r * (0.82 + rnd() * 0.95);
          x = c.x + Math.cos(a) * rr;
          z = c.z + Math.sin(a) * rr;
        } else {
          const a = rnd() * TAU;
          const rr = 52 + 238 * Math.pow(rnd(), 1.55);
          x = Math.cos(a) * rr;
          z = Math.sin(a) * rr;
        }
        const d = Math.sqrt(x * x + z * z);
        if (d < 50 || d > 292) continue;
        if (!MG.world.isClear(x, z, 2.4)) continue;
        if (MG.world.slopeAt(x, z) > 0.30) continue;
        const pick = rnd();
        const variant = pick < 0.44 ? 'boulder' : pick < 0.76 ? 'angular' : 'slab';
        let size = 0.16 + Math.pow(rnd(), 2.3) * 1.4;
        if (rnd() < 0.045) size = 1.35 + rnd() * 0.45;
        rockBuckets[variant].push({
          x, z, size, yaw: rnd() * TAU,
          tiltX: (rnd() - 0.5) * 0.55, tiltZ: (rnd() - 0.5) * 0.55,
          sx: 0.8 + rnd() * 0.5, sz: 0.8 + rnd() * 0.5, sy: 0.78 + rnd() * 0.5,
          shade: 0.82 + rnd() * 0.34, warm: rnd(), sink: 0.2 + rnd() * 0.2
        });
        placed++;
      }
      heroes.forEach((h) => {
        if (!MG.world.isClear(h.x, h.z, 2.4)) return;
        const rnd2 = U.rng(Math.round(h.x * 13 + h.z * 7 + 9000));
        rockBuckets.boulder.push({
          x: h.x, z: h.z, size: h.s, yaw: rnd2() * TAU,
          tiltX: (rnd2() - 0.5) * 0.22, tiltZ: (rnd2() - 0.5) * 0.22,
          sx: 1.0 + rnd2() * 0.35, sz: 0.9 + rnd2() * 0.3, sy: 0.82 + rnd2() * 0.3,
          shade: 0.80 + rnd2() * 0.22, warm: rnd2(), sink: 0.22 + rnd2() * 0.12
        });
        placed++;
      });
    })();

    const rockMeshes = [];
    const variantYScale = { boulder: 1.0, angular: 1.0, slab: 0.62 };
    Object.keys(rockBuckets).forEach((variant) => {
      const list = rockBuckets[variant];
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(rockGeos[variant], rockMat, list.length);
      mesh.name = 'rocks-' + variant;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        const sy = r.size * r.sy * variantYScale[variant];
        const sx = r.size * r.sx, sz = r.size * r.sz;
        dummy.position.set(r.x, surfaceAt(r.x, r.z) + sy * (1 - 2 * r.sink), r.z);
        dummy.rotation.set(r.tiltX, r.yaw, r.tiltZ);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        const sh = U.clamp(r.shade, 0.6, 1.15);
        rockColor.setRGB(sh, sh * (0.972 + r.warm * 0.014), sh * (0.938 + r.warm * 0.020));
        mesh.setColorAt(i, rockColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      rockMeshes.push(mesh);
    });

    /* ---- pebble field near the rover spawn / pad rim ---- */
    const pebbleCount = CFG.pebbles;
    const pebbleMesh = new THREE.InstancedMesh(rockGeos.pebble, rockMat, pebbleCount);
    pebbleMesh.name = 'pebbles';
    pebbleMesh.castShadow = false;
    pebbleMesh.receiveShadow = true;
    (function scatterPebbles() {
      const rnd = U.rng(SEED + 1307);
      const spawnAng = Math.atan2(L.spawn.z, L.spawn.x);
      let i = 0, tries = 0;
      while (i < pebbleCount && tries < pebbleCount * 14) {
        tries++;
        let x, z, size;
        if (rnd() < 0.74) {
          // dense apron around the pad rim, biased toward the rover spawn side
          const a = spawnAng + (rnd() - 0.5) * 2.9;
          const rr = PAD_R + 1.0 + Math.pow(rnd(), 1.5) * 44;
          x = Math.cos(a) * rr; z = Math.sin(a) * rr;
          size = 0.05 + Math.pow(rnd(), 1.5) * 0.22;
        } else {
          const a = rnd() * TAU;
          const rr = PAD_R + 2 + Math.pow(rnd(), 0.9) * 150;
          x = Math.cos(a) * rr; z = Math.sin(a) * rr;
          size = 0.05 + Math.pow(rnd(), 1.8) * 0.18;
        }
        if (MG.world.slopeAt(x, z) > 0.45) continue;
        const sy = size * (0.45 + rnd() * 0.3);
        dummy.position.set(x, surfaceAt(x, z) + sy * 0.25, z);
        dummy.rotation.set((rnd() - 0.5) * 0.6, rnd() * TAU, (rnd() - 0.5) * 0.6);
        dummy.scale.set(size * (0.8 + rnd() * 0.5), sy, size * (0.8 + rnd() * 0.5));
        dummy.updateMatrix();
        pebbleMesh.setMatrixAt(i, dummy.matrix);
        const sh = 0.66 + rnd() * 0.34;
        rockColor.setRGB(sh, sh * 0.972, sh * 0.94);
        pebbleMesh.setColorAt(i, rockColor);
        i++;
      }
      pebbleMesh.count = i;
      pebbleMesh.instanceMatrix.needsUpdate = true;
      if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
      pebbleMesh.computeBoundingSphere();
    })();
    group.add(pebbleMesh);

    /* ---- rover tread decals (high quality only) ---- */
    let tracks = null;
    const TRACK_CAP = 220;
    if (q === 'high') {
      const trackGeo = new THREE.PlaneGeometry(1, 1);
      trackGeo.rotateX(-Math.PI / 2);
      const fade = new Float32Array(TRACK_CAP);
      trackGeo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
      const trackMat = new THREE.MeshBasicMaterial({
        map: makeTrackTexture(), color: 0x574f45, transparent: true, opacity: 0.55,
        depthWrite: false, side: THREE.DoubleSide, polygonOffset: true,
        polygonOffsetFactor: -4, polygonOffsetUnits: -6, fog: true
      });
      trackMat.onBeforeCompile = (shader) => {
        shader.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + shader.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = aFade;');
        shader.fragmentShader = 'varying float vFade;\n' + shader.fragmentShader
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= clamp( vFade, 0.0, 1.0 );');
      };
      trackMat.customProgramCacheKey = () => 'terrain-tracks-v1';
      const trackMesh = new THREE.InstancedMesh(trackGeo, trackMat, TRACK_CAP);
      trackMesh.name = 'rover-tracks';
      trackMesh.frustumCulled = false;
      trackMesh.castShadow = false;
      trackMesh.receiveShadow = false;
      trackMesh.renderOrder = 2;
      dummy.position.set(0, -999, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      for (let i = 0; i < TRACK_CAP; i++) trackMesh.setMatrixAt(i, dummy.matrix);
      trackMesh.instanceMatrix.needsUpdate = true;
      trackGeo.attributes.aFade.needsUpdate = true;
      group.add(trackMesh);

      tracks = {
        mesh: trackMesh, fade, cap: TRACK_CAP, idx: 0, used: 0,
        births: new Float32Array(TRACK_CAP),
        lastX: null, lastZ: null, fadeClock: 0,
        normal: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0),
        q: new THREE.Quaternion(), qy: new THREE.Quaternion(), yAxis: new THREE.Vector3(0, 1, 0)
      };
    }

    function dropTracks(rp, t) {
      const tr = tracks;
      const px = rp.x, pz = rp.z;
      let travelYaw = rp.heading || 0;
      let step = 1.0;
      if (tr.lastX !== null) {
        const dx = px - tr.lastX, dz = pz - tr.lastZ;
        const dd = Math.hypot(dx, dz);
        if (dd > 12) { tr.lastX = px; tr.lastZ = pz; return; } // teleport: no smear
        if (dd < 0.72) return;
        travelYaw = Math.atan2(dx, dz); // orient along the actual path, not the body
        step = dd;
      }
      const rx = Math.cos(travelYaw), rz = -Math.sin(travelYaw);
      const marks = [-1.5, 1.5];
      const segLen = Math.min(2.4, step * 1.9 + 0.5);
      for (let m = 0; m < 2; m++) {
        const cx = px + rx * marks[m];
        const cz = pz + rz * marks[m];
        if (MG.world.slopeAt(cx, cz) > 0.55) continue;
        MG.world.normalAt(cx, cz, tr.normal);
        tr.q.setFromUnitVectors(tr.up, tr.normal);
        tr.qy.setFromAxisAngle(tr.yAxis, travelYaw);
        tr.q.multiply(tr.qy);
        dummy.position.set(cx, surfaceAt(cx, cz) + 0.045, cz);
        dummy.quaternion.copy(tr.q);
        dummy.scale.set(0.52, 1, segLen);
        dummy.updateMatrix();
        const idx = tr.idx;
        tr.mesh.setMatrixAt(idx, dummy.matrix);
        tr.births[idx] = t;
        tr.fade[idx] = 1;
        tr.idx = (idx + 1) % tr.cap;
        tr.used = Math.min(tr.cap, tr.used + 1);
      }
      tr.mesh.instanceMatrix.needsUpdate = true;
      tr.mesh.geometry.attributes.aFade.needsUpdate = true;
      tr.lastX = px; tr.lastZ = pz;
    }

    /* ---- derived stats / helpers for the lead ---- */
    const derived = {
      quality: q, surfaceAt, reliefAt,
      groundTriangles: CFG.N * CFG.N * 2,
      rocks: rockMeshes.reduce((a, m) => a + m.count, 0),
      pebbles: pebbleMesh.count,
      hasTracks: !!tracks
    };

    MG.log('terrain ready · ' + q + ' · ' + (derived.groundTriangles / 1000).toFixed(0) + 'k ground tris · ' +
      derived.rocks + ' rocks · ' + derived.pebbles + ' pebbles');

    return {
      group,
      rocks: rockMeshes,
      derived,
      update(dt, t) {
        if (!tracks) return;
        const rp = MG.state.roverPos;
        if (rp) {
          const d2 = rp.x * rp.x + rp.z * rp.z;
          if (d2 < (PAD_R + 1.5) * (PAD_R + 1.5)) {
            tracks.lastX = null; tracks.lastZ = null;
          } else {
            dropTracks(rp, t);
          }
        }
        tracks.fadeClock -= dt;
        if (tracks.fadeClock <= 0) {
          tracks.fadeClock = 0.25;
          const tr = tracks;
          for (let i = 0; i < tr.cap; i++) {
            if (tr.fade[i] <= 0) continue;
            const age = t - tr.births[i];
            tr.fade[i] = U.clamp(1 - age / 95, 0, 1);
          }
          tr.mesh.geometry.attributes.aFade.needsUpdate = true;
        }
      }
    };
  };
})();

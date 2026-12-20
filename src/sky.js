/*
 * SELENE-Δ — sky
 * The view from the lunar surface: a true-black dome with the faintest vertical gradient,
 * ~3500 scintillating stars, a subtle Milky Way band, a hero Earth (procedural continents,
 * sun-lit terminator, drifting clouds, night-side city lights, blue atmospheric rim), a
 * physically small sun with bloom, glare streak and lens ghosts, rare meteors, sparse
 * solar-wind motes, and the finale aurora curtains.
 *
 * Also: pulseSignal() (expanding ring wave across the sky) and flashSky() (brief sky flash).
 * Classic script — registers MG.systems.sky. No imports/exports. Global THREE r160.
 */
(function () {
  'use strict';
  const MG = window.MG;
  if (!MG) return;
  const THREE = MG.THREE;
  const U = MG.U;
  const CONFIG = MG.CONFIG;
  const TAU = Math.PI * 2;
  const PI = Math.PI;

  const SUN_DIR = CONFIG.sunDir.clone().normalize();
  const EARTH_DIR = CONFIG.earthDir.clone().normalize();
  // Milky Way plane: a tilted great circle that arcs ~30 deg above the horizon toward
  // Earth and passes well below the sun so the band never fights the brightest object.
  const BAND_N = new THREE.Vector3(0.446, 0.857, 0.258).normalize();
  const BAND_T = new THREE.Vector3().crossVectors(BAND_N, new THREE.Vector3(0, 1, 0)).normalize();
  const BAND_B = new THREE.Vector3().crossVectors(BAND_N, BAND_T).normalize();
  const BULGE_DIR = BAND_T.clone().multiplyScalar(0.90).addScaledVector(BAND_B, 0.42).normalize();
  const OBLISK_AZ = (function () {
    const L = CONFIG.layout.obelisk;
    return Math.atan2(L.z, L.x);
  })();

  /* distances (all inside a 4000 m far plane) */
  const DOME_R = 2400;
  const STAR_R = 2180;
  const PULSE_R = 2250;
  const AURORA_R = 1520;
  const EARTH_DIST = 1800;
  const EARTH_R = 124;
  const SUN_DIST = 1900;
  const SUN_R = 8.4; // ~0.51° angular diameter

  const countFor = (ultra, high, medium, low) => {
    const q = MG.state && MG.state.q;
    return q === 'low' ? low : q === 'medium' ? medium : q === 'ultra' ? ultra : high;
  };

  /* ================================================================== */
  /* Small procedural helpers                                           */
  /* ================================================================== */
  const lerp = U.lerp;
  const sat = U.saturate;
  const sm = U.smoothstep;

  function mix3(a, b, t) {
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }

  // lon/lat (degrees) -> canvas pixel, 1024-wide equirectangular
  const projX = (lon, w) => ((lon + 180) / 360) * w;
  const projY = (lat, h) => ((90 - lat) / 180) * h;

  // Chaikin corner-cutting: keeps the silhouette irregular instead of rounding it into blobs.
  function fillSmooth(g, pts, w, h) {
    let P = pts.map((p) => [projX(p[0], w), projY(p[1], h)]);
    if (P.length < 3) return;
    for (let pass = 0; pass < 2; pass++) {
      const Q = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        Q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      P = Q;
    }
    g.beginPath();
    g.moveTo(P[0][0], P[0][1]);
    for (let i = 1; i < P.length; i++) g.lineTo(P[i][0], P[i][1]);
    g.closePath();
    g.fill();
  }

  /* ---- land silhouettes (lon, lat), fairly detailed ---- */
  const LAND = [];
  // Africa
  LAND.push([
    [-16.0, 20.5], [-17.2, 24.6], [-14.8, 27.8], [-12.6, 29.6], [-9.8, 32.4], [-6.6, 35.7],
    [-5.4, 35.9], [-2.2, 35.1], [1.2, 36.6], [5.4, 36.9], [9.0, 37.4], [11.2, 37.0],
    [11.0, 33.9], [15.6, 32.4], [20.2, 32.8], [22.6, 32.4], [25.2, 31.6], [29.2, 30.8],
    [32.6, 30.4], [34.2, 28.0], [35.6, 23.9], [37.2, 21.0], [38.6, 17.9], [39.8, 15.2],
    [41.6, 13.0], [43.4, 12.4], [45.8, 11.6], [48.8, 11.2], [51.4, 11.9], [51.0, 10.4],
    [49.4, 6.4], [48.6, 3.0], [46.0, 0.2], [44.2, -2.6], [41.8, -6.4], [40.4, -10.0],
    [40.2, -14.8], [37.4, -17.8], [35.4, -20.6], [34.0, -24.0], [32.4, -26.0], [31.0, -29.6],
    [27.8, -33.4], [24.6, -34.2], [20.0, -34.9], [18.4, -34.0], [17.0, -31.2], [15.2, -26.6],
    [13.4, -22.6], [12.2, -18.4], [12.8, -15.0], [13.6, -12.0], [12.0, -8.4], [13.0, -5.6],
    [11.4, -2.6], [9.2, 0.8], [9.6, 3.8], [8.6, 4.6], [6.0, 4.4], [3.8, 6.2], [0.4, 5.6],
    [-2.6, 4.8], [-7.4, 4.4], [-10.8, 6.4], [-13.2, 8.4], [-15.0, 11.0], [-16.6, 13.6],
    [-17.4, 16.4], [-16.2, 19.0]
  ]);
  // Madagascar
  LAND.push([
    [49.4, -12.4], [50.4, -14.0], [49.6, -16.4], [48.2, -20.4], [47.0, -24.4], [45.4, -25.6],
    [43.8, -24.8], [43.2, -21.8], [43.8, -18.4], [45.4, -16.0], [47.6, -13.6]
  ]);
  // Eurasia (one mass)
  LAND.push([
    [-9.6, 36.6], [-9.0, 40.6], [-8.8, 43.6], [-4.6, 46.4], [-4.4, 48.4], [-1.6, 49.6],
    [2.2, 51.0], [4.4, 52.6], [4.8, 55.2], [7.0, 57.2], [10.4, 57.6], [12.4, 54.6],
    [16.8, 54.4], [19.6, 57.6], [22.6, 59.6], [25.6, 60.4], [28.6, 62.2], [30.4, 65.8],
    [33.4, 66.4], [37.4, 65.4], [41.4, 66.0], [45.4, 68.2], [51.4, 68.6], [56.4, 69.0],
    [62.4, 69.4], [66.4, 70.4], [70.4, 71.8], [74.4, 72.8], [80.4, 73.2], [86.4, 73.6],
    [92.4, 74.2], [98.4, 74.6], [104.4, 73.0], [110.4, 73.4], [116.4, 73.6], [122.4, 73.0],
    [128.4, 72.4], [134.4, 71.6], [140.4, 71.0], [146.4, 70.0], [152.4, 68.6], [158.4, 68.4],
    [164.4, 69.2], [170.4, 68.0], [176.4, 66.4], [180.0, 64.8], [178.4, 62.4], [173.4, 61.2],
    [168.4, 60.2], [164.4, 58.6], [160.4, 57.4], [156.4, 56.4], [152.4, 54.4], [148.4, 52.4],
    [144.4, 49.6], [140.4, 47.6], [136.4, 45.4], [132.4, 44.2], [128.4, 41.6], [126.4, 39.0],
    [124.4, 36.4], [122.0, 34.2], [121.4, 31.4], [120.4, 28.4], [118.4, 25.4], [116.4, 22.6],
    [112.4, 21.6], [110.0, 20.4], [106.4, 19.6], [105.4, 15.4], [105.8, 11.4], [104.6, 9.0],
    [102.2, 7.4], [100.6, 9.4], [100.4, 12.4], [98.4, 14.6], [97.6, 17.4], [96.4, 19.0],
    [94.4, 20.4], [92.4, 21.4], [90.4, 21.6], [88.4, 21.4], [86.4, 21.0], [84.4, 19.4],
    [82.4, 17.4], [80.4, 16.2], [79.4, 13.4], [78.2, 10.0], [77.2, 8.2], [75.4, 11.4],
    [73.4, 15.6], [72.4, 19.2], [70.4, 21.4], [68.4, 23.6], [66.4, 24.6], [63.4, 25.2],
    [60.4, 25.0], [58.2, 23.4], [56.4, 24.4], [54.4, 26.6], [51.4, 28.6], [49.4, 30.0],
    [47.4, 30.4], [45.4, 32.4], [43.4, 35.2], [41.4, 36.6], [38.4, 37.0], [35.4, 36.6],
    [32.4, 36.2], [29.4, 36.4], [26.4, 36.6], [24.4, 37.2], [22.4, 38.2], [20.4, 39.0],
    [19.4, 40.6], [16.4, 41.2], [14.4, 40.4], [12.4, 38.2], [15.4, 37.4], [17.4, 39.0],
    [16.4, 41.2], [13.4, 43.2], [12.4, 44.6], [13.4, 45.6], [10.4, 44.6], [7.4, 43.6],
    [4.4, 43.4], [2.4, 42.6], [0.0, 41.0], [-1.4, 38.6], [-2.4, 36.6], [-5.4, 36.0],
    [-7.4, 36.2]
  ]);
  // Scandinavia (overlaps Eurasia, adds fjord silhouette)
  LAND.push([
    [5.0, 58.2], [6.0, 61.0], [8.4, 63.2], [11.4, 65.0], [14.4, 66.4], [17.4, 68.2],
    [20.4, 69.4], [23.4, 70.2], [26.4, 70.8], [29.4, 69.8], [31.0, 67.4], [29.4, 65.0],
    [26.4, 63.8], [24.4, 61.4], [23.4, 59.6], [20.4, 59.0], [18.4, 57.0], [16.4, 56.0],
    [14.4, 55.4], [12.4, 55.8], [10.4, 56.8], [8.0, 57.4]
  ]);
  // Britain + Ireland
  LAND.push([
    [-5.2, 49.8], [-4.4, 52.6], [-3.4, 54.6], [-2.4, 55.6], [-1.4, 56.4], [0.2, 55.0],
    [0.8, 53.4], [1.6, 52.6], [1.4, 51.4], [-1.4, 50.6], [-3.6, 50.4]
  ]);
  LAND.push([[-10.0, 51.6], [-9.8, 53.6], [-8.4, 55.2], [-6.2, 55.4], [-6.0, 53.4], [-8.4, 51.4]]);
  // India
  LAND.push([
    [68.4, 23.8], [70.4, 22.6], [72.4, 21.4], [74.4, 18.4], [75.4, 15.4], [76.4, 12.4],
    [77.4, 9.4], [78.4, 8.0], [79.6, 9.8], [80.4, 12.4], [81.6, 15.4], [83.4, 17.4],
    [85.4, 19.4], [87.4, 21.4], [88.4, 22.0], [89.4, 21.4], [90.4, 22.4], [91.4, 23.4],
    [92.4, 26.4], [93.4, 25.4], [94.4, 23.4], [95.4, 25.4], [96.4, 27.4], [95.4, 28.4],
    [92.4, 27.6], [90.4, 27.0], [88.4, 27.6], [87.4, 26.4], [85.4, 26.4], [83.4, 27.4],
    [80.4, 28.4], [78.4, 29.4], [76.4, 30.4], [74.4, 30.4], [72.4, 28.6], [70.4, 27.4],
    [68.4, 25.4]
  ]);
  // Arabia
  LAND.push([
    [34.4, 28.4], [36.4, 27.4], [38.4, 25.4], [40.4, 23.4], [42.4, 20.4], [44.4, 17.4],
    [46.4, 15.4], [49.4, 14.4], [52.4, 14.4], [54.4, 16.4], [56.4, 18.4], [57.4, 21.4],
    [56.4, 23.4], [55.4, 25.4], [53.4, 25.4], [51.4, 26.4], [49.4, 27.4], [47.4, 28.4],
    [45.4, 29.4], [43.4, 30.0], [41.4, 29.4], [39.4, 29.4], [37.4, 30.0], [35.4, 29.4]
  ]);
  // Iran / Central Asia salient
  LAND.push([
    [48.4, 30.4], [51.4, 30.4], [54.4, 30.4], [57.4, 31.4], [60.4, 30.4], [63.4, 30.4],
    [65.4, 31.4], [66.4, 33.4], [64.4, 35.4], [62.4, 37.4], [60.4, 38.4], [58.4, 36.4],
    [56.4, 34.4], [54.4, 33.4], [52.4, 32.4], [50.4, 31.4]
  ]);
  // Indonesia / Malay archipelago
  LAND.push([[95.4, 5.4], [98.4, 3.4], [101.4, 2.4], [104.4, 1.4], [107.4, -1.6], [110.4, -3.2],
    [113.4, -4.2], [116.4, -4.6], [118.4, -6.2], [120.4, -7.6], [117.4, -8.4], [114.4, -8.2],
    [111.4, -7.2], [108.4, -6.2], [105.4, -4.2], [102.4, -2.2], [99.4, 0.4], [96.4, 2.4]]);
  LAND.push([[120.4, -8.4], [124.4, -9.2], [128.4, -9.6], [126.4, -7.4], [122.4, -6.2]]);
  LAND.push([[131.4, -1.4], [136.4, -2.4], [140.4, -3.4], [142.4, -4.4], [139.4, -5.4], [135.4, -4.4], [132.4, -3.4]]);
  // Japan
  LAND.push([
    [130.4, 32.4], [132.4, 33.4], [134.4, 34.4], [136.4, 35.4], [137.4, 36.4], [139.4, 38.4],
    [141.4, 41.4], [142.4, 43.4], [145.4, 44.4], [144.4, 42.4], [142.4, 40.4], [140.4, 38.4],
    [138.4, 37.4], [137.4, 35.4], [135.4, 34.4], [133.4, 32.4], [131.4, 31.4]
  ]);
  // Philippines
  LAND.push([[121.4, 18.4], [123.4, 15.4], [125.4, 13.4], [126.4, 10.4], [126.4, 7.4], [125.4, 5.4], [122.4, 6.4], [120.4, 9.4], [120.4, 13.4], [119.4, 16.4]]);
  // New Guinea
  LAND.push([[130.4, -1.4], [134.4, -2.4], [138.4, -3.4], [142.4, -4.4], [146.4, -5.4], [148.4, -7.4], [146.4, -8.4], [142.4, -9.4], [138.4, -9.4], [134.4, -8.4], [132.4, -4.4]]);
  // Greenland
  LAND.push([
    [-44.4, 59.4], [-42.4, 62.4], [-38.4, 65.4], [-32.4, 67.4], [-26.4, 69.4], [-22.4, 72.4],
    [-20.4, 75.4], [-22.4, 78.4], [-28.4, 81.4], [-36.4, 83.4], [-44.4, 82.4], [-52.4, 81.4],
    [-58.4, 78.4], [-61.4, 74.4], [-60.4, 70.4], [-56.4, 66.4], [-52.4, 63.4], [-48.4, 60.4]
  ]);
  // North America
  LAND.push([
    [-168.4, 65.4], [-164.4, 67.4], [-158.4, 69.4], [-152.4, 70.4], [-144.4, 69.4], [-136.4, 69.4],
    [-128.4, 70.4], [-120.4, 71.4], [-112.4, 72.4], [-104.4, 73.4], [-96.4, 73.4], [-88.4, 73.4],
    [-80.4, 71.4], [-76.4, 68.4], [-70.4, 64.4], [-64.4, 61.4], [-60.4, 57.4], [-56.4, 52.4],
    [-58.4, 48.4], [-64.4, 46.4], [-68.4, 44.4], [-70.4, 42.4], [-74.4, 40.4], [-76.4, 37.4],
    [-78.4, 34.4], [-81.4, 31.4], [-81.4, 28.4], [-84.4, 29.4], [-88.4, 30.4], [-94.4, 30.4],
    [-97.4, 28.4], [-97.4, 25.4], [-100.4, 22.4], [-105.4, 21.4], [-105.4, 18.4], [-101.4, 17.4],
    [-96.4, 16.4], [-94.4, 14.4], [-90.4, 14.4], [-87.4, 13.4], [-84.4, 10.4], [-81.4, 8.4],
    [-77.4, 8.4], [-80.4, 10.4], [-84.4, 11.4], [-88.4, 16.4], [-90.4, 18.4]]
  );
  // Canada arctic islands
  LAND.push([[-120.4, 74.4], [-110.4, 75.4], [-100.4, 76.4], [-92.4, 75.4], [-96.4, 73.4], [-108.4, 73.4], [-118.4, 73.4]]);
  LAND.push([[-80.4, 74.4], [-72.4, 76.4], [-66.4, 74.4], [-70.4, 72.4]]);
  // South America
  LAND.push([
    [-77.4, 8.4], [-74.4, 10.4], [-70.4, 11.4], [-66.4, 10.4], [-62.4, 9.4], [-58.4, 8.4],
    [-54.4, 5.4], [-50.4, 3.4], [-48.4, 0.4], [-44.4, -2.4], [-38.4, -4.4], [-35.4, -7.4],
    [-36.4, -10.4], [-38.4, -13.4], [-40.4, -17.4], [-42.4, -21.4], [-46.4, -24.4], [-48.4, -28.4],
    [-52.4, -31.4], [-56.4, -34.4], [-58.4, -38.4], [-62.4, -41.4], [-66.4, -44.4], [-68.4, -48.4],
    [-70.4, -52.4], [-74.4, -54.4], [-76.4, -50.4], [-75.4, -45.4], [-74.4, -40.4], [-72.4, -35.4],
    [-70.4, -30.4], [-70.4, -24.4], [-72.4, -20.4], [-76.4, -16.4], [-80.4, -14.4], [-82.4, -9.4],
    [-84.4, -4.4], [-82.4, 0.4], [-80.4, 3.4], [-78.4, 6.4]
  ]);
  // Australia
  LAND.push([
    [114.4, -21.4], [116.4, -19.4], [120.4, -18.4], [124.4, -16.4], [128.4, -14.4], [130.4, -12.4],
    [132.4, -11.4], [136.4, -12.4], [140.4, -12.4], [142.4, -11.4], [144.4, -14.4], [146.4, -18.4],
    [148.4, -20.4], [150.4, -22.4], [152.4, -25.4], [153.4, -28.4], [152.4, -32.4], [150.4, -35.4],
    [148.4, -37.4], [146.4, -38.4], [142.4, -38.4], [138.4, -36.4], [134.4, -33.4], [130.4, -32.4],
    [126.4, -33.4], [122.4, -34.4], [118.4, -34.4], [115.4, -34.4], [114.4, -30.4], [114.4, -26.4],
    [114.4, -23.4]
  ]);
  // Tasmania / New Zealand
  LAND.push([[146.4, -41.4], [148.4, -43.4], [146.4, -43.4], [145.4, -42.4]]);
  LAND.push([[173.4, -35.4], [175.4, -37.4], [177.4, -38.4], [178.4, -40.4], [176.4, -42.4], [174.4, -41.4], [172.4, -40.4], [172.4, -37.4]]);

  function drawLand(g, w, h) {
    g.fillStyle = '#ffffff';
    for (let i = 0; i < LAND.length; i++) fillSmooth(g, LAND[i], w, h);
  }

  /* ---- mask construction + separable box blur (soft coasts) ---- */
  function buildMask(w, h) {
    const c = U.makeCanvas(w, h);
    const g = U.ctx2d(c);
    g.fillStyle = '#000000';
    g.fillRect(0, 0, w, h);
    drawLand(g, w, h);
    const data = g.getImageData(0, 0, w, h).data;
    const src = new Uint8Array(w * h);
    for (let i = 0; i < src.length; i++) src[i] = data[i * 4];
    return blurMask(src, w, h, 2);
  }

  function blurMask(src, w, h, r) {
    const tmp = new Uint8Array(src.length);
    const out = new Uint8Array(src.length);
    const inv = 1 / (r * 2 + 1);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += src[row + U.clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum * inv;
        sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[U.clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = sum * inv;
        sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }

  /* ---- low-res periodic noise fields (sampled bilinear per texel) ---- */
  function buildField(w, h, scale, oct, seed) {
    const a = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const lat = (0.5 - (y + 0.5) / h) * PI;
      const cy = Math.sin(lat), cr = Math.cos(lat);
      for (let x = 0; x < w; x++) {
        const lon = ((x + 0.5) / w) * TAU - PI;
        const cx = cr * Math.cos(lon), cz = cr * Math.sin(lon);
        a[y * w + x] =
          U.fbm(cx * scale + 5.3, cz * scale - 2.7, oct, 2.03, 0.5, seed) * 0.72 +
          U.fbm(cy * scale * 1.35 + 1.2, (cx - cz) * scale * 0.6 + 4.4, Math.max(2, oct - 1), 2.1, 0.5, seed + 11) * 0.28;
      }
    }
    return a;
  }

  function samp(a, w, h, u, v) {
    let fx = u * w - 0.5, fy = v * h - 0.5;
    let x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const xa = ((x0 % w) + w) % w, xb = (xa + 1) % w;
    const ya = Math.min(h - 1, Math.max(0, y0)), yb = Math.min(h - 1, Math.max(0, y0 + 1));
    const a00 = a[ya * w + xa], a10 = a[ya * w + xb];
    const a01 = a[yb * w + xa], a11 = a[yb * w + xb];
    const top = a00 + (a10 - a00) * tx;
    const bot = a01 + (a11 - a01) * tx;
    return top + (bot - top) * ty;
  }

  /* ================================================================== */
  /* Earth textures                                                     */
  /* ================================================================== */
  function buildEarthDay(w, h, mask) {
    const fA = buildField(256, 128, 2.2, 4, 301);
    const fB = buildField(512, 256, 7.0, 3, 377);
    const fC = buildField(256, 128, 4.6, 3, 451);
    const fD = buildField(512, 256, 18.0, 2, 523);
    const fE = buildField(512, 256, 30.0, 2, 587);
    const fF = buildField(256, 128, 1.4, 3, 651);
    const c = U.makeCanvas(w, h);
    const g = U.ctx2d(c);
    const img = g.createImageData(w, h);
    const d = img.data;
    const ice = [204, 219, 230];
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      const lat = 90 - v * 180;
      const alat = Math.abs(lat);
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const u = (x + 0.5) / w;
        const n1 = samp(fA, 256, 128, u, v);
        const n2 = samp(fB, 512, 256, u, v);
        const n3 = samp(fC, 256, 128, u, v);
        const n4 = samp(fD, 512, 256, u, v);
        const n5 = samp(fE, 512, 256, u, v);
        const n6 = samp(fF, 256, 128, u, v);
        const lon = u * 360 - 180;

        /* --- fractal coastline: warp only the shoreline band, not the interior --- */
        const m0 = mask[i] / 255;
        const edge = sat(1 - Math.abs(m0 - 0.5) / 0.5);
        const warp = (n4 - 0.5) * 0.20 + (n5 - 0.5) * 0.12 + (n2 - 0.5) * 0.06;
        let m = sat(m0 + warp * edge);
        // small archipelago speckle just off the coasts
        if (m0 < 0.12 && n5 > 0.86) m = sat(m + (n5 - 0.86) * 1.4);
        const land = sm(0.46, 0.54, m);

        /* --- ocean: deep blue, slightly teal — no neon --- */
        let oc = mix3([6, 18, 42], [14, 41, 80], sat(n1 * 0.85 + n4 * 0.2));
        const cur = 0.5 + 0.5 * Math.sin((lon * PI / 180) * 3.2 + n2 * 8.0 + lat * 0.05);
        oc = [oc[0] * (0.9 + cur * 0.2), oc[1] * (0.9 + cur * 0.22), oc[2] * (0.92 + cur * 0.16)];
        // turquoise shelf hugging the coast
        const shelf = sat((1 - land) * sat((m0 - 0.18) / 0.26)) * sat(sm(0.18, 0.45, m0));
        oc = mix3(oc, [24, 80, 106], shelf * 0.80);

        /* --- land: vegetated green, deserts, tundra, mountains --- */
        const dryBand = 0.72 * Math.exp(-Math.pow((alat - 24) / 8.5, 2)) +
          0.42 * Math.exp(-Math.pow((alat - 44) / 8, 2));
        const dry = sat(dryBand * (0.55 + 0.8 * n1) + (n2 - 0.5) * 0.42 + (n5 - 0.5) * 0.22);
        let lc = mix3([20, 52, 34], [96, 108, 62], sat((n1 - 0.28) * 2.6));
        lc = mix3(lc, [166, 142, 98], sat(dry * 1.10));
        lc = mix3(lc, [74, 76, 70], sm(48, 65, alat + (n2 - 0.5) * 16));
        lc = mix3(lc, ice, sm(63, 75, alat + (n1 - 0.5) * 14 + (n5 - 0.5) * 6));
        // relief: ridged ridges lit, valleys shadowed — breaks up flat green
        const ridge = Math.pow(1 - Math.abs(n3 * 2 - 1), 2);
        const relief = 0.70 + 0.30 * n4 + 0.20 * ridge + 0.06 * n2;
        lc = [lc[0] * relief, lc[1] * relief, lc[2] * relief];
        // a faint olive dust over big deserts (Sahara/Arabia tint)
        if (dry > 0.6) {
          const k = (dry - 0.6) / 0.4;
          lc[0] += 16 * k; lc[1] += 6 * k; lc[2] -= 8 * k;
        }

        /* --- polar ice (ocean + land) --- */
        if (lat < -62 + (n1 - 0.5) * 10) {
          const t = sm(-64, -73, lat + (n2 - 0.5) * 9);
          oc = mix3(oc, ice, t);
          lc = mix3(lc, ice, 0.92);
        }
        if (lat > 78 + (n1 - 0.5) * 6) {
          oc = mix3(oc, ice, 0.85);
          lc = mix3(lc, ice, 0.92);
        }

        let r = oc[0] + (lc[0] - oc[0]) * land;
        let gg = oc[1] + (lc[1] - oc[1]) * land;
        let b = oc[2] + (lc[2] - oc[2]) * land;
        // coastal foam / reef line just off the shore
        const shore = (1 - land) * sat(1 - Math.abs(m0 - 0.50) / 0.14);
        const foam = shore * (0.5 + 0.5 * n5) * 16;
        r += foam * 1.0; gg += foam * 1.1; b += foam * 1.05;
        const o = i * 4;
        d[o] = U.clamp(r, 0, 255);
        d[o + 1] = U.clamp(gg, 0, 255);
        d[o + 2] = U.clamp(b, 0, 255);
        d[o + 3] = Math.round(sat(m0) * 255);
      }
    }
    g.putImageData(img, 0, 0);
    // faint polar cap grain
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.05;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h * 0.03);
    g.fillRect(0, h * 0.97, w, h * 0.03);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    const tex = U.toTexture(c, { srgb: true, aniso: MG.env.maxAniso });
    tex.name = 'earth-day';
    return tex;
  }

  const CITIES = [
    [121.5, 31.2, 140, 1.8, 1.4], [116.4, 39.9, 120, 1.6, 1.4], [139.7, 35.7, 110, 1.2, 1.1],
    [127.0, 37.5, 70, 0.9, 0.9], [77.2, 28.6, 90, 1.8, 1.6], [72.9, 19.1, 80, 1.1, 1.1],
    [88.4, 22.6, 70, 1.0, 1.0], [106.8, -6.2, 80, 1.2, 1.3], [101.0, 13.7, 60, 1.0, 1.0],
    [120.9, 14.6, 50, 0.9, 0.9], [100.5, 13.8, 60, 1.1, 1.2], [103.8, 1.35, 60, 0.5, 0.5],
    [-0.1, 51.5, 110, 1.3, 1.2], [2.3, 48.9, 100, 1.3, 1.2], [7.0, 51.0, 120, 1.6, 1.2],
    [37.6, 55.8, 90, 1.5, 1.3], [-3.7, 40.4, 60, 1.0, 0.9], [12.5, 41.9, 55, 1.0, 0.9],
    [28.9, 41.0, 60, 1.2, 1.0], [31.2, 30.0, 65, 1.2, 1.2], [3.4, 6.5, 70, 1.3, 1.3],
    [28.0, -26.2, 45, 1.0, 1.0], [-74.0, 40.7, 130, 1.5, 1.4], [-87.6, 41.9, 80, 1.4, 1.2],
    [-118.2, 34.0, 120, 1.8, 1.6], [-122.4, 37.8, 70, 1.2, 1.1], [-99.1, 19.4, 80, 1.3, 1.2],
    [-46.6, -23.6, 90, 1.3, 1.2], [-43.2, -22.9, 70, 1.0, 1.0], [-58.4, -34.6, 70, 1.2, 1.1],
    [151.2, -33.9, 55, 1.0, 1.0], [145.0, -37.8, 55, 1.0, 1.0], [174.8, -36.9, 30, 0.8, 0.8],
    [-77.0, -12.0, 35, 1.0, 1.0], [55.3, 25.3, 45, 1.0, 1.0], [51.4, 35.7, 50, 1.1, 1.0]
  ];

  function buildEarthNight(w, h, mask) {
    const c = U.makeCanvas(w, h);
    const g = U.ctx2d(c);
    g.fillStyle = '#000000';
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    const rnd = U.rng(8821);
    const maskAt = (lon, lat) => {
      const x = U.clamp(Math.floor(((lon + 180) / 360) * w), 0, w - 1);
      const y = U.clamp(Math.floor(((90 - lat) / 180) * h), 0, h - 1);
      return mask[y * w + x];
    };
    for (let ci = 0; ci < CITIES.length; ci++) {
      const [lon, lat, n, sw, sh] = CITIES[ci];
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU;
        const rad = Math.pow(rnd(), 1.7) * sw;
        const plon = lon + Math.cos(a) * rad * 1.6;
        const plat = lat + Math.sin(a) * rad;
        if (maskAt(plon, plat) < 120) continue;
        const x = ((plon + 180) / 360) * w;
        const y = ((90 - plat) / 180) * h;
        const b = 0.35 + Math.pow(rnd(), 2.4) * 0.65;
        g.fillStyle = 'rgba(255,' + Math.round(190 + rnd() * 45) + ',' + Math.round(120 + rnd() * 60) + ',' + b.toFixed(3) + ')';
        const s = rnd() > 0.86 ? 1.6 : 0.85;
        g.beginPath();
        g.arc(x, y, s, 0, TAU);
        g.fill();
      }
    }
    // sparse coastline lamps
    for (let i = 0; i < 900; i++) {
      const x = Math.floor(rnd() * w), y = Math.floor(rnd() * h);
      const m = mask[y * w + x];
      if (m < 110 || m > 165) continue;
      g.fillStyle = 'rgba(255,200,140,' + (0.08 + rnd() * 0.2).toFixed(3) + ')';
      g.fillRect(x + rnd() * 0.6, y + rnd() * 0.6, 0.8, 0.8);
    }
    g.globalCompositeOperation = 'source-over';
    const tex = U.toTexture(c, { srgb: true, aniso: 2 });
    tex.name = 'earth-night';
    return tex;
  }

  function buildClouds(w, h) {
    const fWarp = buildField(192, 96, 3.0, 3, 517);
    const fBase = buildField(512, 256, 4.2, 5, 619);
    const fMid = buildField(512, 256, 15.0, 4, 701);
    const fFine = buildField(512, 256, 26.0, 3, 733);
    const c = U.makeCanvas(w, h);
    const g = U.ctx2d(c);
    const img = g.createImageData(w, h);
    const d = img.data;
    const BAND = (lat) => {
      // ITCZ + two storm belts; soft, overlapping
      const itcz = Math.exp(-Math.pow((lat - 4) / 13, 2));
      const nbelt = Math.exp(-Math.pow((lat + 54) / 15, 2));
      const sbelt = Math.exp(-Math.pow((lat - 54) / 15, 2));
      const midBelt = 0.45 * Math.exp(-Math.pow((Math.abs(lat) - 30) / 13, 2));
      return 0.22 + 0.78 * Math.max(itcz, nbelt, sbelt, midBelt);
    };
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      const lat = 90 - v * 180;
      const alat = Math.abs(lat);
      const band = BAND(lat);
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        // domain warp: cyclones and streamers
        const wx = samp(fWarp, 192, 96, u + 0.13, v) - 0.5;
        const wy = samp(fWarp, 192, 96, u + 0.61, v + 0.37) - 0.5;
        const wu = u + wx * 0.09 + Math.sin((v - 0.5) * 7.0 + wx * 6.0) * 0.012;
        const wv = v + wy * 0.075 + Math.sin(u * 41.0 + v * 23.0) * 0.004;
        const base = samp(fBase, 512, 256, wu, wv);
        const mid = samp(fMid, 512, 256, wu * 1.03 + 0.2, wv);
        const fine = samp(fFine, 512, 256, wu + 0.42, wv + 0.1);
        // billowy cumulus: remap to a cloud coverage field
        let f = base * 0.50 + mid * 0.36 + fine * 0.14;
        f = (f - 0.48) * band * 2.0;
        // erosion by fine detail gives lumps rather than slabs
        f += (fine - 0.5) * 0.28 * smoothstep01(f * 2 + 0.5);
        // break the subtropical clear belts
        f -= 0.20 * Math.exp(-Math.pow((alat - 27) / 9, 2));
        let cover = sm(0.0, 0.55, f);
        cover = cover * cover * (3 - 2 * cover);
        const a = sat(cover) * 225;
        const o = (y * w + x) * 4;
        const tint = Math.round(243 + (fine - 0.5) * 10);
        d[o] = U.clamp(tint - 6, 0, 255);
        d[o + 1] = U.clamp(tint - 3, 0, 255);
        d[o + 2] = U.clamp(tint, 0, 255);
        d[o + 3] = a;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = U.toTexture(c, { srgb: true, aniso: MG.env.maxAniso });
    tex.name = 'earth-clouds';
    return tex;
  }
  function smoothstep01(x) {
    const t = U.saturate(x);
    return t * t * (3 - 2 * t);
  }

  /* ================================================================== */
  /* Sprite source textures                                             */
  /* ================================================================== */
  function buildStreakTexture() {
    const w = 256, h = 32;
    const c = U.makeCanvas(w, h);
    const g = U.ctx2d(c);
    const img = g.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const fy = (y - (h - 1) / 2) / (h * 0.22);
      const vy = Math.exp(-fy * fy * 1.8);
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        const head = Math.pow(u, 14.0) * 1.35;
        const tail = Math.pow(u, 2.6) * 0.5;
        const a = sat(head + tail) * vy;
        const o = (y * w + x) * 4;
        d[o] = 255;
        d[o + 1] = 250;
        d[o + 2] = 240;
        d[o + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = U.toTexture(c, { srgb: true });
    tex.name = 'streak';
    return tex;
  }

  function buildGlareTexture() {
    const w = 256, h = 32;
    const c = U.makeCanvas(w, h);
    const g = U.ctx2d(c);
    const img = g.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const fy = (y - (h - 1) / 2) / (h * 0.11);
      const vy = Math.exp(-fy * fy);
      for (let x = 0; x < w; x++) {
        const fx = (x - (w - 1) / 2) / (w * 0.28);
        const a = Math.exp(-fx * fx) * vy;
        const o = (y * w + x) * 4;
        d[o] = 255;
        d[o + 1] = 244;
        d[o + 2] = 226;
        d[o + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = U.toTexture(c, { srgb: true });
    tex.name = 'glare';
    return tex;
  }

  function buildSunDiscTexture() {
    const s = 256;
    const c = U.makeCanvas(s);
    const g = U.ctx2d(c);
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0.0, 'rgba(255,252,244,1)');
    grd.addColorStop(0.70, 'rgba(255,250,240,1)');
    grd.addColorStop(0.90, 'rgba(255,244,224,0.98)');
    grd.addColorStop(0.965, 'rgba(255,226,190,0.55)');
    grd.addColorStop(1.0, 'rgba(255,210,170,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2, 0, TAU);
    g.fill();
    const tex = U.toTexture(c, { srgb: true });
    tex.name = 'sun-disc';
    return tex;
  }

  /* ================================================================== */
  /* Shader sources                                                     */
  /* ================================================================== */
  const DOME_VS = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

  const DOME_FS = `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uFlashCol;
uniform vec3 uBandN;
uniform vec3 uBandT;
uniform vec3 uBandB;
uniform vec3 uBulge;
uniform vec3 uBandCool;
uniform vec3 uBandWarm;
uniform float uMilky;
uniform float uFlash;
uniform float uAurora;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < 5; i++) { sum += amp * vnoise(p); p = p * 2.07 + 7.3; amp *= 0.5; }
  return sum;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, -1.0, 1.0);
  float t = smoothstep(-0.02, 0.95, h);
  vec3 col = mix(uHorizon, uTop, t);
  // a breath of ground bounce just above the horizon — dead neutral, never navy
  col += vec3(0.0026, 0.0020, 0.0016) * (1.0 - smoothstep(0.0, 0.30, h));

  // ---- Milky Way: a soft irregular band purely from direction (seamless) ----
  float d = dot(dir, uBandN);
  vec2 q = vec2(dot(dir, uBandT), dot(dir, uBandB));
  float n1 = fbm2(q * 3.2);
  float n2 = fbm2(q * 7.9 + vec2(4.7, 1.3));
  float sig = 0.050 + 0.036 * n1;
  float band = exp(-(d * d) / (2.0 * sig * sig));
  band *= 0.10 + 1.55 * n1 * n1;
  // ragged dust lanes through the core
  float lane = exp(-(d * d) / (2.0 * 0.009 * 0.009));
  band -= lane * 0.30 * smoothstep(0.38, 0.86, n2);
  // galactic bulge toward one end of the band
  float bd = dot(dir, uBulge);
  band += exp(-pow(1.0 - bd, 2.0) / 0.020) * 0.34 * (0.40 + 0.60 * n2);
  band = max(band, 0.0);
  // unresolved star dust glints
  float inBand = exp(-(d * d) / (2.0 * 0.16 * 0.16));
  band += pow(max(n2 - 0.58, 0.0), 1.4) * inBand * 0.9;
  vec3 bandCol = mix(uBandCool, uBandWarm, clamp(n1 * 0.8 + n2 * 0.2, 0.0, 1.0));
  col += bandCol * band * uMilky;

  col += uFlashCol * uFlash * (0.16 + 0.12 * (1.0 - h));
  col += vec3(0.0030, 0.0095, 0.0115) * uAurora * (1.0 - smoothstep(0.02, 0.55, h));
  gl_FragColor = vec4(col, 1.0);
}`;

  const STAR_VS = `
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
uniform float uScale;
uniform float uHorizonCull;
varying vec3 vColor;
varying float vPhase;
varying float vVisible;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  vPhase = aPhase;
  // stars never appear below the horizon (dome space is y-up world)
  vVisible = smoothstep(-0.030, 0.010, position.y / 2180.0);
  gl_PointSize = max(1.0, aSize * uScale);
}`;

  const STAR_FS = `
uniform float uTime;
uniform float uTwinkle;
uniform float uFlash;
varying vec3 vColor;
varying float vPhase;
varying float vVisible;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  if (vVisible < 0.002) discard;
  float core = exp(-d * 7.0);
  float halo = 0.10 * exp(-d * 1.6);
  float tw = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (0.8 + vPhase * 2.1) + vPhase * 6.2831));
  vec3 col = vColor * (core + halo) * tw * (1.0 + uFlash * 1.4) * vVisible;
  gl_FragColor = vec4(col, 1.0);
}`;

  const EARTH_VS = `
varying vec3 vN;
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

  const EARTH_FS = `
uniform sampler2D uDay;
uniform sampler2D uNight;
uniform sampler2D uCloudShadow;
uniform float uCloudShadowRot;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uAtmo;
uniform float uTime;
varying vec3 vN;
varying vec3 vWorld;
varying vec2 vUv;

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  vec4 dayTex = texture2D(uDay, vUv);
  vec3 albedo = dayTex.rgb;
  float land = clamp(dayTex.a, 0.0, 1.0);

  float ndl = dot(N, uSun);
  float day = smoothstep(-0.06, 0.24, ndl);
  // hard, bright terminator: full sunlight on the day side, cold shadow on the night side
  float lit = 0.028 + 1.32 * max(ndl, 0.0) + 0.05 * smoothstep(-0.02, 0.4, ndl);

  // soft cloud shadows: coverage sampled at the sub-solar point's longitude
  float cloudCover = texture2D(uCloudShadow, vec2(fract(vUv.x + uCloudShadowRot), vUv.y)).a;
  float shade = 1.0 - cloudCover * 0.32 * day;

  vec3 col = albedo * uSunColor * lit * shade;

  // ocean sun glint — tightly concentrated, broken into a glitter path by wave facets
  vec3 R = reflect(-uSun, N);
  float spec = pow(max(dot(R, V), 0.0), 220.0);
  float glit = 0.55 + 0.45 * sin(vUv.x * 2600.0 + uTime * 0.5) * sin(vUv.y * 2100.0 - uTime * 0.37);
  col += uSunColor * spec * (1.0 - land) * day * 2.1 * (0.6 + 0.4 * glit);

  // night side: city lights, faint earthshine
  float nightMask = 1.0 - smoothstep(-0.24, 0.02, ndl);
  vec3 night = texture2D(uNight, vUv).rgb;
  col += night * nightMask * vec3(1.0, 0.80, 0.55) * 1.35;
  col += albedo * 0.020 * (uAtmo * 0.55 + vec3(0.05));

  // thin atmospheric rim (pure blue, brightens on the sun side) + warm twilight band
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.6);
  float sunSide = smoothstep(-0.62, 0.75, ndl);
  col += uAtmo * fres * (0.10 + 0.80 * sunSide) * 0.95;
  float twi = smoothstep(-0.28, 0.02, ndl) * (1.0 - smoothstep(0.0, 0.18, ndl));
  col += vec3(0.95, 0.44, 0.18) * twi * fres * 0.30;

  gl_FragColor = vec4(col, 1.0);
}`;

  const CLOUD_VS = `
varying vec3 vN;
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

  const CLOUD_FS = `
uniform sampler2D uClouds;
uniform vec3 uSun;
uniform vec3 uSunColor;
varying vec3 vN;
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uClouds, vUv);
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  float ndl = dot(N, uSun);
  float lit = smoothstep(-0.22, 0.16, ndl);
  float shade = 0.07 + 1.10 * max(ndl, 0.0);
  vec3 col = c.rgb * uSunColor * shade;
  float rim = pow(1.0 - abs(dot(N, V)), 3.0);
  col += uSunColor * rim * 0.30 * lit;
  float a = c.a * (0.06 + 0.94 * lit);
  gl_FragColor = vec4(col, a);
}`;

  const ATMO_VS = `
varying vec3 vN;
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

  const ATMO_FS = `
uniform vec3 uSun;
uniform vec3 uAtmo;
uniform vec3 uSunColor;
varying vec3 vN;
varying vec3 vWorld;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - ndv, 2.2);
  float sunSide = smoothstep(-0.55, 0.55, dot(N, uSun));
  vec3 col = mix(uAtmo * 0.35, uAtmo * 1.5, sunSide) * fres;
  gl_FragColor = vec4(col * 0.55, 1.0);
}`;

  const AURORA_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

  const AURORA_FS = `
uniform float uTime;
uniform float uIntensity;
uniform float uSeed;
uniform vec3 uColA;
uniform vec3 uColB;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  float u = vUv.x;
  float v = vUv.y;
  // vertical filaments drifting sideways
  float n1 = vnoise(vec2(u * 26.0 + uSeed * 17.0 + uTime * 0.05, uSeed * 5.0));
  float n2 = vnoise(vec2(u * 74.0 + uSeed * 31.0, uSeed * 9.0 + uTime * 0.035));
  float n3 = vnoise(vec2(u * 10.0 + uSeed * 3.0, v * 3.0 + uTime * 0.02));
  float streak = 0.28 + 0.72 * (0.52 * n1 + 0.30 * n2 + 0.18 * n3);
  streak = pow(streak, 1.35);
  // long slow fold wave
  float wave = 0.5 + 0.5 * sin(u * 6.5 + uTime * 0.26 + uSeed * 4.0 + v * 2.4);
  // vertical profile: glow from the horizon, dissolve upward
  float prof = smoothstep(0.0, 0.15, v) * (1.0 - smoothstep(0.34, 1.0, v));
  prof *= 0.55 + 0.45 * v;
  float ends = smoothstep(0.0, 0.13, u) * (1.0 - smoothstep(0.84, 1.0, u));
  float a = prof * ends * streak * (0.5 + 0.5 * wave);
  // curtain color: cold cyan low, violet high, faint warm core
  vec3 col = mix(uColA, uColB, smoothstep(0.12, 0.85, v + 0.16 * (n3 - 0.5)));
  col += vec3(0.20, 0.52, 0.48) * pow(streak, 3.0) * 0.35;
  col *= 0.85 + 0.55 * wave;
  gl_FragColor = vec4(col * a * uIntensity * 1.35, 1.0);
}`;

  const RING_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

  const RING_FS = `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  // soft band: broad halo + a thin core, so it reads as a wave not a neon hoop
  float c = sin(vUv.y * 3.14159265);
  float a = pow(c, 2.6) * 0.22 + pow(c, 12.0) * 0.20;
  // break the ring into a shimmering wave (travelling ripples)
  float shimmer = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(vUv.x * 6.2831 * 5.0 - uOpacity * 9.0), 2.0);
  a *= shimmer;
  // taper the ends so the arc dissolves rather than stopping dead
  a *= smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  gl_FragColor = vec4(uColor * a * uOpacity * 0.42, 1.0);
}`;

  const MOTE_VS = `
attribute float aSize;
attribute float aPhase;
uniform float uScale;
uniform float uTime;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale * (460.0 / max(0.6, -mv.z)), 1.0, 7.0);
  vAlpha = 0.55 + 0.45 * sin(uTime * (0.35 + aPhase * 0.8) + aPhase * 6.2831);
}`;

  const MOTE_FS = `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float a = exp(-d * 3.0) * vAlpha;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

  /* ================================================================== */
  /* Module                                                             */
  /* ================================================================== */
  const sky = (MG.systems.sky = {});

  sky.create = function create(ctx) {
    ctx = ctx || {};
    const scene = ctx.scene || null;
    const camera = ctx.camera || null;
    const renderer = ctx.renderer || null;
    const q = MG.state.q;

    const group = new THREE.Group();
    group.name = 'sky';
    const parent = scene || ctx.group;
    if (parent) parent.add(group);

    const texW = q === 'low' ? 512 : q === 'ultra' ? 2048 : 1024;
    const texH = texW / 2;
    const mask = buildMask(texW, texH);
    const dayTex = buildEarthDay(texW, texH, mask);
    const nightTex = buildEarthNight(texW, texH, mask);
    const cloudTex = buildClouds(texW, texH);

    /* ---------------------------------------------------------------- */
    /* Dome + Milky Way + stars                                         */
    /* ---------------------------------------------------------------- */
    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Vector3(0.0016, 0.0022, 0.0036) },
        uHorizon: { value: new THREE.Vector3(0.0040, 0.0048, 0.0064) },
        uBandN: { value: BAND_N.clone() },
        uBandT: { value: BAND_T.clone() },
        uBandB: { value: BAND_B.clone() },
        uBulge: { value: BULGE_DIR.clone() },
        uBandCool: { value: new THREE.Vector3(0.0034, 0.0056, 0.0078) },
        uBandWarm: { value: new THREE.Vector3(0.0062, 0.0050, 0.0038) },
        uMilky: { value: 0.85 },
        uFlashCol: { value: new THREE.Vector3(0.085, 0.118, 0.128) },
        uFlash: { value: 0 },
        uAurora: { value: 0 }
      },
      vertexShader: DOME_VS,
      fragmentShader: DOME_FS,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      transparent: false,
      fog: false
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 48, 32), domeMat);
    dome.renderOrder = -50;
    dome.name = 'sky-dome';
    group.add(dome);


    const starCountMax = 5200;
    const starGeo = new THREE.BufferGeometry();
    const sPos = new Float32Array(starCountMax * 3);
    const sCol = new Float32Array(starCountMax * 3);
    const sSize = new Float32Array(starCountMax);
    const sPhase = new Float32Array(starCountMax);
    const rnd = U.rng(20870812);
    const starPalette = [
      [255, 207, 160], [255, 226, 190], [246, 244, 240], [232, 240, 255], [210, 226, 255],
      [180, 206, 255], [255, 244, 220]
    ];
    const tmpCol = new THREE.Color();
    for (let i = 0; i < starCountMax; i++) {
      const uy = rnd() * 2 - 1;
      const ang = rnd() * TAU;
      const rr = Math.sqrt(Math.max(0, 1 - uy * uy));
      const rad = STAR_R * (0.972 + rnd() * 0.05);
      sPos[i * 3] = Math.cos(ang) * rr * rad;
      sPos[i * 3 + 1] = uy * rad;
      sPos[i * 3 + 2] = Math.sin(ang) * rr * rad;

      const pick = rnd();
      const ci = pick < 0.10 ? 0 : pick < 0.24 ? 1 : pick < 0.65 ? 2 : pick < 0.82 ? 3 : pick < 0.94 ? 4 : pick < 0.98 ? 5 : 6;
      const pal = starPalette[ci];
      tmpCol.setRGB(pal[0] / 255, pal[1] / 255, pal[2] / 255, THREE.SRGBColorSpace);
      const mag = Math.pow(rnd(), 3.4);
      const bright = 0.24 + mag * 1.75;
      sCol[i * 3] = tmpCol.r * bright;
      sCol[i * 3 + 1] = tmpCol.g * bright;
      sCol[i * 3 + 2] = tmpCol.b * bright;
      sSize[i] = 0.85 + Math.pow(rnd(), 3.0) * 2.15 + mag * 0.7;
      sPhase[i] = rnd();
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
    starGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), STAR_R * 1.1);
    const starMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 1 },
        uTwinkle: { value: 0.13 },
        uFlash: { value: 0 },
        uHorizonCull: { value: 0 }
      },
      vertexShader: STAR_VS,
      fragmentShader: STAR_FS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      fog: false
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.renderOrder = -48;
    stars.name = 'stars';
    stars.frustumCulled = false;
    group.add(stars);
    const STAR_ULTRA = 5200, STAR_HIGH = 3500, STAR_MED = 1200, STAR_LOW = 500;
    starGeo.setDrawRange(0, countFor(STAR_ULTRA, STAR_HIGH, STAR_MED, STAR_LOW));

    /* ---------------------------------------------------------------- */
    /* Earth                                                            */
    /* ---------------------------------------------------------------- */
    const earthGroup = new THREE.Group();
    earthGroup.name = 'earth';
    earthGroup.position.copy(EARTH_DIR).multiplyScalar(EARTH_DIST);
    // face the old world toward the station
    earthGroup.rotation.set(0.20, -0.82, 0.41);
    group.add(earthGroup);

    const spin = new THREE.Group();
    earthGroup.add(spin);

    const sunCol = new THREE.Vector3(1.0, 0.95, 0.87);
    const earthSunDir = SUN_DIR.clone();
    const earthMat = new THREE.ShaderMaterial({
      uniforms: {
        uDay: { value: dayTex },
        uNight: { value: nightTex },
        uCloudShadow: { value: cloudTex },
        uCloudShadowRot: { value: 0.35 },
        uSun: { value: earthSunDir },
        uSunColor: { value: sunCol },
        uAtmo: { value: new THREE.Vector3(0.16, 0.40, 0.74) },
        uTime: { value: 0 }
      },
      vertexShader: EARTH_VS,
      fragmentShader: EARTH_FS,
      depthWrite: true,
      depthTest: true,
      fog: false
    });
    const earthSeg = q === 'low' ? 48 : q === 'medium' ? 72 : 112;
    const earthSphere = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, earthSeg, Math.round(earthSeg * 0.62)), earthMat);
    earthSphere.name = 'earth-body';
    earthSphere.renderOrder = 0;
    earthSphere.userData.radius = EARTH_R;
    spin.add(earthSphere);

    const cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uClouds: { value: cloudTex },
        uSun: { value: earthSunDir },
        uSunColor: { value: sunCol }
      },
      vertexShader: CLOUD_VS,
      fragmentShader: CLOUD_FS,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false
    });
    const cloudSphere = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R * 1.012, Math.round(earthSeg * 0.75), Math.round(earthSeg * 0.5)),
      cloudMat
    );
    const cloudSpin = new THREE.Group();
    cloudSpin.rotation.y = 0.35;
    cloudSpin.add(cloudSphere);
    cloudSphere.renderOrder = 2;
    spin.add(cloudSpin);

    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uSun: { value: earthSunDir },
        uAtmo: { value: new THREE.Vector3(0.20, 0.45, 0.82) },
        uSunColor: { value: sunCol }
      },
      vertexShader: ATMO_VS,
      fragmentShader: ATMO_FS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      fog: false
    });
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R * 1.028, Math.round(earthSeg * 0.6), Math.round(earthSeg * 0.4)),
      atmoMat
    );
    atmo.renderOrder = 3;
    atmo.name = 'earth-atmosphere';
    spin.add(atmo);

    const halo = U.glowSprite(0x5f9fe0, 1, 0.4, { fog: false, power: 2.0 });
    halo.material.opacity = 0.16;
    halo.scale.setScalar(EARTH_R * 3.0);
    halo.position.set(0, 0, 0);
    halo.renderOrder = 1;
    earthGroup.add(halo);

    /* ---------------------------------------------------------------- */
    /* Sun + lens ghosts                                                */
    /* ---------------------------------------------------------------- */
    const sunGroup = new THREE.Group();
    sunGroup.name = 'sun';
    sunGroup.position.copy(SUN_DIR).multiplyScalar(SUN_DIST);
    group.add(sunGroup);

    const sunDiscMat = new THREE.SpriteMaterial({
      map: buildSunDiscTexture(), color: new THREE.Color(4.6, 4.15, 3.7),
      transparent: true, depthWrite: false, depthTest: true, fog: false,
      blending: THREE.AdditiveBlending, toneMapped: false
    });
    const sunDisc = new THREE.Sprite(sunDiscMat);
    sunDisc.scale.set(SUN_R * 2.0, SUN_R * 2.0, 1);
    sunDisc.name = 'sun-disc';
    sunDisc.userData.radius = SUN_R;
    sunDisc.userData.dir = SUN_DIR.clone();
    sunGroup.add(sunDisc);

    const sunGlowTex = U.glowSprite(0xfff0d6, 1, 0.6, { fog: false, power: 2.3 });
    sunGlowTex.material.opacity = 0.50;
    sunGlowTex.scale.setScalar(SUN_R * 7.5);
    sunGlowTex.material.depthTest = true;
    sunGroup.add(sunGlowTex);
    const sunGlowTight = U.glowSprite(0xffe6c2, 1, 0.8, { fog: false, power: 3.2 });
    sunGlowTight.material.opacity = 0.85;
    sunGlowTight.scale.setScalar(SUN_R * 2.6);
    sunGroup.add(sunGlowTight);

    const glareMat = new THREE.SpriteMaterial({
      map: buildGlareTexture(), color: new THREE.Color(1.4, 1.15, 0.9),
      transparent: true, opacity: 0.28, depthWrite: false, depthTest: true,
      fog: false, blending: THREE.AdditiveBlending, toneMapped: false
    });
    const glare = new THREE.Sprite(glareMat);
    glare.scale.set(SUN_R * 22, SUN_R * 1.5, 1);
    sunGroup.add(glare);

    // subtle lens ghosts along the sun→screen-centre axis
    const ghosts = [];
    const ghostDefs = [
      { f: 0.42, size: 0.46, col: 0x7cf7e6, op: 0.10 },
      { f: 0.62, size: 0.22, col: 0xffb26b, op: 0.09 },
      { f: 0.78, size: 0.62, col: 0x9d7bff, op: 0.055 },
      { f: 0.14, size: 0.16, col: 0xcfe8ff, op: 0.12 },
      { f: 1.18, size: 0.30, col: 0xa8ffd8, op: 0.05 },
      { f: 0.92, size: 0.10, col: 0xffffff, op: 0.10 },
      { f: -0.22, size: 0.24, col: 0x8ec5f0, op: 0.045 }
    ];
    const ghostTexCyan = U.glowSprite(0x7cf7e6, 1, 0.5, { fog: false });
    const ghostTexWarm = U.glowSprite(0xffb26b, 1, 0.5, { fog: false });
    const ghostTexWhite = U.glowSprite(0xffffff, 1, 0.5, { fog: false });
    const ghostTexViolet = U.glowSprite(0x9d7bff, 1, 0.5, { fog: false });
    const ghostTexBlue = U.glowSprite(0x8ec5f0, 1, 0.5, { fog: false });
    const ghostTexMint = U.glowSprite(0xa8ffd8, 1, 0.5, { fog: false });
    const ghostTexFor = (hex) => {
      if (hex === 0x7cf7e6) return ghostTexCyan;
      if (hex === 0xffb26b) return ghostTexWarm;
      if (hex === 0x9d7bff) return ghostTexViolet;
      if (hex === 0x8ec5f0) return ghostTexBlue;
      if (hex === 0xa8ffd8) return ghostTexMint;
      return ghostTexWhite;
    };
    for (let i = 0; i < ghostDefs.length; i++) {
      const def = ghostDefs[i];
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: ghostTexFor(def.col).material.map, color: 0xffffff, transparent: true,
        opacity: def.op, depthWrite: false, depthTest: false, fog: false,
        blending: THREE.AdditiveBlending, toneMapped: false
      }));
      spr.scale.setScalar(def.size);
      spr.renderOrder = 20 + i;
      spr.userData.factor = def.f;
      spr.userData.baseOpacity = def.op;
      spr.userData.baseScale = def.size;
      spr.visible = false;
      group.add(spr);
      ghosts.push(spr);
    }

    /* ---------------------------------------------------------------- */
    /* Meteors                                                          */
    /* ---------------------------------------------------------------- */
    const meteorTex = buildStreakTexture();
    const meteors = [];
    const METEOR_MAX = 3;
    for (let i = 0; i < METEOR_MAX; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: meteorTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide,
        color: new THREE.Color(0.8, 0.9, 1.0)
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.visible = false;
      mesh.renderOrder = 12;
      mesh.frustumCulled = false;
      group.add(mesh);
      meteors.push({
        mesh, active: false, age: 0, life: 1, start: new THREE.Vector3(), tangent: new THREE.Vector3(),
        arc: 0.3, tail: 0.09, width: 1.2, bright: 1
      });
    }
    let meteorTimer = 6 + U.rng(51)() * 6;
    const meteorRnd = U.rng(7731);
    const _v1 = new THREE.Vector3();
    const _v2 = new THREE.Vector3();
    const _q1 = new THREE.Quaternion();

    function spawnMeteor() {
      for (let i = 0; i < meteors.length; i++) {
        const m = meteors[i];
        if (m.active) continue;
        const d = new THREE.Vector3();
        for (let tries = 0; tries < 12; tries++) {
          const uy = meteorRnd() * 1.1 - 0.1;
          const ang = meteorRnd() * TAU;
          const rr = Math.sqrt(Math.max(0, 1 - uy * uy));
          d.set(Math.cos(ang) * rr, Math.abs(uy) * 0.92 + 0.06, Math.sin(ang) * rr).normalize();
          if (d.dot(SUN_DIR) > 0.80) continue;
          if (d.dot(EARTH_DIR) > 0.965) continue;
          break;
        }
        m.start.copy(d);
        // tangent motion
        _v1.set(0, 1, 0);
        if (Math.abs(d.y) > 0.94) _v1.set(1, 0, 0);
        m.tangent.copy(_v1).cross(d).normalize();
        if (meteorRnd() > 0.5) m.tangent.negate();
        // small extra tilt so it doesn't travel perfectly flat
        m.tangent.y += (meteorRnd() - 0.5) * 0.5;
        m.tangent.normalize();
        m.arc = 0.14 + meteorRnd() * 0.22;
        m.tail = 0.035 + meteorRnd() * 0.05;
        m.life = 0.85 + meteorRnd() * 0.65;
        m.age = 0;
        m.width = STAR_R * (0.0017 + meteorRnd() * 0.0016);
        m.bright = 0.75 + meteorRnd() * 0.55;
        m.mesh.material.color.setRGB(0.85 + meteorRnd() * 0.15, 0.9 + meteorRnd() * 0.1, 1.0);
        m.active = true;
        m.mesh.visible = true;
        return true;
      }
      return false;
    }

    /* ---------------------------------------------------------------- */
    /* Solar wind motes                                                 */
    /* ---------------------------------------------------------------- */
    const moteCountMax = 420;
    const moteGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(moteCountMax * 3);
    const mSize = new Float32Array(moteCountMax);
    const mPhase = new Float32Array(moteCountMax);
    const mVel = new Float32Array(moteCountMax * 3);
    const mrnd = U.rng(4451);
    for (let i = 0; i < moteCountMax; i++) {
      mPos[i * 3] = (mrnd() - 0.5) * 70;
      mPos[i * 3 + 1] = (mrnd() - 0.5) * 34;
      mPos[i * 3 + 2] = (mrnd() - 0.5) * 70;
      mSize[i] = 0.028 + Math.pow(mrnd(), 2.0) * 0.10;
      mPhase[i] = mrnd();
      const sp = 0.25 + mrnd() * 0.9;
      mVel[i * 3] = SUN_DIR.x * sp + (mrnd() - 0.5) * 0.12;
      mVel[i * 3 + 1] = SUN_DIR.y * sp * 0.5 + (mrnd() - 0.5) * 0.12;
      mVel[i * 3 + 2] = SUN_DIR.z * sp + (mrnd() - 0.5) * 0.12;
    }
    moteGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    moteGeo.setAttribute('aSize', new THREE.BufferAttribute(mSize, 1));
    moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(mPhase, 1));
    moteGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    const moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: 1 },
        uTime: { value: 0 },
        uColor: { value: new THREE.Vector3(0.66, 0.80, 0.95) }
      },
      vertexShader: MOTE_VS,
      fragmentShader: MOTE_FS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.name = 'solar-wind';
    motes.frustumCulled = false;
    motes.renderOrder = 10;
    group.add(motes);
    moteGeo.setDrawRange(0, countFor(420, 260, 120, 40));

    /* ---------------------------------------------------------------- */
    /* Aurora curtains                                                  */
    /* ---------------------------------------------------------------- */
    const auroraGroup = new THREE.Group();
    auroraGroup.name = 'aurora';
    auroraGroup.visible = false;
    group.add(auroraGroup);

    // seven ribbons fanned around the obelisk azimuth: low-edge hangs above the horizon,
    // tall ones reach high into the sky. el = centre elevation (rad), hgt = height (rad).
    const AURORA_DEFS = [
      { daz: -1.30, el: 0.34, len: 1.45, hgt: 0.52, seed: 0.13, tint: 0.0, w: 1.00 },
      { daz: -0.86, el: 0.22, len: 1.20, hgt: 0.38, seed: 0.47, tint: 0.16, w: 0.80 },
      { daz: -0.40, el: 0.46, len: 1.30, hgt: 0.60, seed: 0.81, tint: 0.04, w: 1.10 },
      { daz: 0.02, el: 0.30, len: 1.55, hgt: 0.48, seed: 0.29, tint: 0.10, w: 1.18 },
      { daz: 0.48, el: 0.40, len: 1.22, hgt: 0.56, seed: 0.66, tint: 0.0, w: 0.92 },
      { daz: 0.94, el: 0.20, len: 1.06, hgt: 0.34, seed: 0.92, tint: 0.20, w: 0.78 },
      { daz: 1.42, el: 0.35, len: 1.36, hgt: 0.46, seed: 0.38, tint: 0.07, w: 0.95 }
    ];
    const AURORA_CYAN = new THREE.Vector3(0.16, 0.86, 0.78);
    const AURORA_VIOLET = new THREE.Vector3(0.46, 0.30, 0.94);
    const curtains = [];

    function buildCurtain(def, idx) {
      const segU = q === 'low' ? 36 : q === 'medium' ? 64 : 104;
      const segV = q === 'low' ? 5 : 7;
      const verts = (segU + 1) * (segV + 1);
      const pos = new Float32Array(verts * 3);
      const uv = new Float32Array(verts * 2);
      const idxArr = [];
      const az0 = OBLISK_AZ + Math.PI * 0.0 + def.daz;
      const S = def.seed * 37.0;
      for (let j = 0; j <= segV; j++) {
        const v = j / segV;
        for (let i = 0; i <= segU; i++) {
          const u = i / segU;
          const el = def.el + (v - 0.5) * def.hgt +
            0.010 * Math.sin(u * 9.0 + S * 2.0) * v +
            0.006 * Math.sin(u * 23.0 + S);
          const az = az0 + (u - 0.5) * def.len +
            0.040 * Math.sin(u * 6.0 + S * 2.0 + v * 1.7) * (0.3 + 0.7 * v) +
            0.012 * Math.sin(u * 19.0 + S);
          const ce = Math.cos(el);
          const dx = ce * Math.cos(az), dy = Math.sin(el), dz = ce * Math.sin(az);
          const rr = AURORA_R + 26 * Math.sin(u * 12.0 + S * 3.0);
          const o = (j * (segU + 1) + i);
          pos[o * 3] = dx * rr;
          pos[o * 3 + 1] = dy * rr;
          pos[o * 3 + 2] = dz * rr;
          uv[o * 2] = u;
          uv[o * 2 + 1] = v;
        }
      }
      for (let j = 0; j < segV; j++) {
        for (let i = 0; i < segU; i++) {
          const a = j * (segU + 1) + i;
          const b = a + 1;
          const c = a + segU + 1;
          const dd = c + 1;
          idxArr.push(a, c, b, b, c, dd);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idxArr);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), AURORA_R * 1.2);
      const colA = AURORA_CYAN.clone().lerp(AURORA_VIOLET, def.tint * 0.6);
      const colB = AURORA_VIOLET.clone().lerp(AURORA_CYAN, def.tint * 0.3);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uSeed: { value: def.seed },
          uColA: { value: colA },
          uColB: { value: colB }
        },
        vertexShader: AURORA_VS,
        fragmentShader: AURORA_FS,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        fog: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 6 + idx;
      mesh.frustumCulled = false;
      auroraGroup.add(mesh);
      curtains.push({ mesh, mat, seed: def.seed, phase: idx * 0.7, w: def.w || 1 });
    }
    for (let i = 0; i < AURORA_DEFS.length; i++) buildCurtain(AURORA_DEFS[i], i);

    let auroraTarget = 0;
    let auroraK = 0;

    /* ---------------------------------------------------------------- */
    /* Pulse rings                                                      */
    /* ---------------------------------------------------------------- */
    const pulseGroup = new THREE.Group();
    pulseGroup.name = 'pulse';
    group.add(pulseGroup);
    const pulses = [];
    const PULSE_MAX = 3;
    const pulseSegs = q === 'low' ? 48 : q === 'medium' ? 80 : 128;
    function makePulse() {
      const verts = (pulseSegs + 1) * 2;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(verts * 3);
      const uv = new Float32Array(verts * 2);
      const idx = [];
      for (let i = 0; i <= pulseSegs; i++) {
        const u = i / pulseSegs;
        uv[(i * 2) * 2] = u; uv[(i * 2) * 2 + 1] = 0;
        uv[(i * 2 + 1) * 2] = u; uv[(i * 2 + 1) * 2 + 1] = 1;
      }
      for (let i = 0; i < pulseSegs; i++) {
        const b0 = i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
        idx.push(b0, t0, b1, t0, t1, b1);
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), PULSE_R * 1.1);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Vector3(0.55, 0.95, 0.90) },
          uOpacity: { value: 0 }
        },
        vertexShader: RING_VS,
        fragmentShader: RING_FS,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        fog: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 8;
      pulseGroup.add(mesh);
      const p = {
        mesh, mat, geo, start: -999, active: false,
        update(theta, opacity) {
          const attr = geo.getAttribute('position');
          const arr = attr.array;
          const w = 0.013;
          for (let i = 0; i <= pulseSegs; i++) {
            const a = (i / pulseSegs) * TAU;
            const ca = Math.cos(a), sa = Math.sin(a);
            for (let k = 0; k < 2; k++) {
              const th = theta + (k === 0 ? -w : w);
              const ct = Math.cos(th), st = Math.sin(th);
              const o = (i * 2 + k) * 3;
              arr[o] = ca * st * PULSE_R;
              arr[o + 1] = ct * PULSE_R;
              arr[o + 2] = sa * st * PULSE_R;
            }
          }
          attr.needsUpdate = true;
          mat.uniforms.uOpacity.value = opacity;
        }
      };
      pulses.push(p);
      return p;
    }
    for (let i = 0; i < PULSE_MAX; i++) makePulse();

    /* ---------------------------------------------------------------- */
    /* Runtime state                                                    */
    /* ---------------------------------------------------------------- */
    let flash = 0;
    let nowT = 0;
    let lastQ = q;
    const camQ = new THREE.Quaternion();
    const sunNdc = new THREE.Vector3();
    const camPos = new THREE.Vector3();
    const camFwd = new THREE.Vector3();
    const sunWorld = new THREE.Vector3();
    const ghostTarget = new THREE.Vector3();

    function updateLensGhosts() {
      if (!camera) return;
      camera.updateMatrixWorld();
      camera.getWorldPosition(camPos);
      camera.getWorldQuaternion(camQ);
      camFwd.set(0, 0, -1).applyQuaternion(camQ);
      sunWorld.copy(SUN_DIR).multiplyScalar(SUN_DIST);
      _v1.copy(sunWorld).sub(camPos).normalize();
      const inFront = _v1.dot(camFwd) > 0.12;
      sunNdc.copy(sunWorld).project(camera);
      const off = Math.sqrt(sunNdc.x * sunNdc.x + sunNdc.y * sunNdc.y);
      const onScreen = inFront && off < 1.65 ? (1 - U.smoothstep(1.0, 1.65, off)) : 0;
      for (let i = 0; i < ghosts.length; i++) {
        const g = ghosts[i];
        if (onScreen <= 0.001) { g.visible = false; continue; }
        const f = g.userData.factor;
        ghostTarget.set(sunNdc.x * f, sunNdc.y * f, 0.5).unproject(camera).sub(camPos).normalize();
        g.position.copy(camPos).addScaledVector(ghostTarget, 7);
        const jitter = 0.85 + 0.15 * Math.sin(nowT * 0.9 + i * 2.1);
        g.scale.setScalar(g.userData.baseScale * jitter);
        g.material.opacity = g.userData.baseOpacity * onScreen * (0.8 + 0.2 * Math.sin(nowT * 1.3 + i));
        g.visible = g.material.opacity > 0.002;
      }
      // glare + glow fade as the sun leaves the frame
      const glowVis = inFront ? U.saturate(1.30 - off) : 0;
      sunGlowTex.material.opacity = 0.5 * glowVis;
      sunGlowTight.material.opacity = 0.85 * glowVis;
      glareMat.opacity = 0.28 * glowVis;
      glare.material.rotation = 0.05 + Math.sin(nowT * 0.15) * 0.02;
    }

    function updateMeteors(dt) {
      if (MG.state.q === 'low') {
        for (let i = 0; i < meteors.length; i++) {
          meteors[i].active = false;
          meteors[i].mesh.visible = false;
        }
        return;
      }
      const high = MG.state.q === 'ultra' || MG.state.q === 'high';
      meteorTimer -= dt;
      if (meteorTimer <= 0) {
        spawnMeteor();
        meteorTimer = high ? 8 + meteorRnd() * 17 : 16 + meteorRnd() * 24;
      }
      for (let i = 0; i < meteors.length; i++) {
        const m = meteors[i];
        if (!m.active) continue;
        m.age += dt;
        const f = m.age / m.life;
        if (f >= 1) {
          m.active = false;
          m.mesh.visible = false;
          continue;
        }
        const span = m.arc * (0.7 + 0.3 * f);
        const th = f * span;
        // head direction: start rotated toward tangent
        const sa = Math.sin(th), ca = Math.cos(th);
        _v1.copy(m.start).multiplyScalar(ca).addScaledVector(m.tangent, sa).normalize();
        const tailTh = Math.max(-0.02, th - m.tail * (0.55 + 0.45 * (1 - f)));
        const sta = Math.sin(tailTh), cta = Math.cos(tailTh);
        _v2.copy(m.start).multiplyScalar(cta).addScaledVector(m.tangent, sta).normalize();
        const headX = _v1.x * STAR_R, headY = _v1.y * STAR_R, headZ = _v1.z * STAR_R;
        const tailX = _v2.x * STAR_R, tailY = _v2.y * STAR_R, tailZ = _v2.z * STAR_R;
        m.mesh.position.set((headX + tailX) * 0.5, (headY + tailY) * 0.5, (headZ + tailZ) * 0.5);
        const len = Math.hypot(headX - tailX, headY - tailY, headZ - tailZ);
        // screen-space angle from camera
        _v1.set(headX - camPos.x, headY - camPos.y, headZ - camPos.z).applyQuaternion(camQ);
        _v2.set(tailX - camPos.x, tailY - camPos.y, tailZ - camPos.z).applyQuaternion(camQ);
        const angle = Math.atan2(_v1.y - _v2.y, _v1.x - _v2.x);
        m.mesh.quaternion.copy(camQ).multiply(_q1.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle));
        m.mesh.scale.set(Math.max(len, 1), m.width, 1);
        const env = U.smoothstep(0, 0.16, f) * (1 - U.smoothstep(0.55, 1.0, f));
        const aboveHorizon = U.smoothstep(-0.01, 0.045, _v1.y);
        m.mesh.material.opacity = env * m.bright * 1.05 * aboveHorizon;
        m.mesh.visible = m.mesh.material.opacity > 0.004;
      }
    }

    function updateMotes(dt) {
      if (!camera) return;
      const qn = MG.state.q;
      const count = qn === 'low' ? 40 : qn === 'medium' ? 120 : qn === 'ultra' ? 420 : 260;
      if (moteGeo.drawRange.count !== count) moteGeo.setDrawRange(0, count);
      moteMat.uniforms.uTime.value = nowT;
      moteMat.uniforms.uScale.value = renderer ? renderer.getPixelRatio() : 1;
      camera.getWorldPosition(camPos);
      const attr = moteGeo.getAttribute('position');
      const arr = attr.array;
      const hx = 36, hy = 20, hz = 36;
      for (let i = 0; i < moteCountMax; i++) {
        const o = i * 3;
        arr[o] += mVel[o] * dt;
        arr[o + 1] += mVel[o + 1] * dt;
        arr[o + 2] += mVel[o + 2] * dt;
        if (i < count) {
          if (arr[o] - camPos.x > hx) arr[o] -= hx * 2;
          else if (arr[o] - camPos.x < -hx) arr[o] += hx * 2;
          if (arr[o + 1] - camPos.y > hy) arr[o + 1] -= hy * 2;
          else if (arr[o + 1] - camPos.y < -hy) arr[o + 1] += hy * 2;
          if (arr[o + 2] - camPos.z > hz) arr[o + 2] -= hz * 2;
          else if (arr[o + 2] - camPos.z < -hz) arr[o + 2] += hz * 2;
        }
      }
      attr.needsUpdate = true;
    }

    function updatePulses() {
      for (let i = 0; i < pulses.length; i++) {
        const p = pulses[i];
        if (!p.active) continue;
        const f = (nowT - p.start) / 4.0;
        if (f >= 1) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        const e = U.easeOutCubic(U.saturate(f));
        // start just above the horizon and expand up and over the observer
        const theta = 0.06 + e * 1.32;
        const opacity = U.smoothstep(0.0, 0.08, f) * (1 - U.smoothstep(0.40, 1.0, f));
        p.update(theta, opacity);
        p.mesh.visible = true;
      }
    }

    /* ---------------------------------------------------------------- */
    /* Public API                                                       */
    /* ---------------------------------------------------------------- */
    const api = {
      group,
      sunObject: sunDisc,
      earthObject: earthSphere,
      sunDir: SUN_DIR.clone(),
      earthDir: EARTH_DIR.clone(),

      setAurora(k) {
        auroraTarget = sat(k == null ? 0 : k);
        if (auroraTarget > 0.001) auroraGroup.visible = true;
      },
      getAurora() { return auroraTarget; },
      /** Debug/dev: force a meteor. Optional dir vector to place it in front of the camera. */
      spawnMeteor(dir) {
        const ok = spawnMeteor();
        if (ok && dir && camera) {
          const m = meteors.find((x) => x.active);
          if (m) {
            m.start.copy(dir).normalize();
            _v1.set(0, 1, 0);
            if (Math.abs(m.start.y) > 0.94) _v1.set(1, 0, 0);
            m.tangent.copy(_v1).cross(m.start).normalize();
          }
        }
        return ok;
      },
      pulseSignal() {
        let slot = null;
        for (let i = 0; i < pulses.length; i++) {
          if (!pulses[i].active) { slot = pulses[i]; break; }
        }
        if (!slot) {
          // recycle the oldest
          slot = pulses[0];
          for (let i = 1; i < pulses.length; i++) if (pulses[i].start < slot.start) slot = pulses[i];
        }
        slot.active = true;
        slot.start = nowT;
        slot.mesh.visible = true;
        slot.update(0.04, 0);
      },
      flashSky() { flash = 1; },

      update(dt, t) {
        dt = dt == null ? 0.016 : Math.min(0.05, dt);
        nowT = t == null ? nowT + dt : t;

        const qn = MG.state.q;
        if (qn !== lastQ) {
          lastQ = qn;
          const want = qn === 'low' ? STAR_LOW : qn === 'medium' ? STAR_MED : qn === 'ultra' ? STAR_ULTRA : STAR_HIGH;
          starGeo.setDrawRange(0, want);
        }

        // stars
        starMat.uniforms.uTime.value = nowT;
        starMat.uniforms.uScale.value = renderer ? renderer.getPixelRatio() : 1;
        starMat.uniforms.uFlash.value = flash * flash * 0.9;
        starMat.uniforms.uTwinkle.value = MG.env && MG.env.reducedMotion ? 0 : 0.13;

        // earth & clouds drift
        spin.rotation.y += dt * 0.0045;
        cloudSpin.rotation.y += dt * 0.0072;
        earthMat.uniforms.uTime.value = nowT;

        // sun ghosts
        updateLensGhosts();

        // meteors, motes, pulses
        updateMeteors(dt);
        updateMotes(dt);
        updatePulses();

        // aurora
        auroraK = U.damp(auroraK, auroraTarget, auroraTarget > auroraK ? 0.85 : 1.6, dt);
        if (auroraK > 0.002) {
          auroraGroup.visible = true;
          for (let i = 0; i < curtains.length; i++) {
            const c = curtains[i];
            c.mat.uniforms.uTime.value = nowT;
            const breathe = 0.72 + 0.28 * Math.sin(nowT * 0.22 + c.phase * 2.4);
            const grant = (0.95 + (i % 3) * 0.22) * breathe * (curtains[i].w || 1);
            c.mat.uniforms.uIntensity.value = auroraK * grant;
          }
        } else if (auroraGroup.visible) {
          auroraGroup.visible = false;
        }
        domeMat.uniforms.uAurora.value = auroraK;

        // sky flash decay
        if (flash > 0) {
          flash = Math.max(0, flash - dt * 2.4);
          if (flash < 0.001) flash = 0;
        }
        domeMat.uniforms.uFlash.value = flash * flash;
      }
    };

    return api;
  };
})();

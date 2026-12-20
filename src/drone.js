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
    const env = MG.kit.envMap || null;
    // Drone-local materials: matte ceramic, dark graphite, a black glass visor, cyan emissive.
    const dCeramic = new THREE.MeshStandardMaterial({
      color: 0xf1ece0, roughness: 0.66, metalness: 0.02, envMap: env, envMapIntensity: 0.14
    });
    const dCeramicWhite = new THREE.MeshStandardMaterial({
      color: 0xfaf6ec, roughness: 0.54, metalness: 0.02, envMap: env, envMapIntensity: 0.12
    });
    const dCeramicShade = new THREE.MeshStandardMaterial({
      color: 0xc9c3b2, roughness: 0.8, metalness: 0.02, envMap: env, envMapIntensity: 0.1
    });
    const dGraphite = new THREE.MeshStandardMaterial({
      color: 0x171b20, roughness: 0.9, metalness: 0.12, envMap: env, envMapIntensity: 0.05
    });
    const dGraphiteSoft = new THREE.MeshStandardMaterial({
      color: 0x31373f, roughness: 0.72, metalness: 0.35, envMap: env, envMapIntensity: 0.3
    });
    const dVisorGlass = new THREE.MeshStandardMaterial({
      color: 0x04070b, roughness: 0.55, metalness: 0.1, envMap: env, envMapIntensity: 0.03,
      emissive: 0x062326, emissiveIntensity: 1.0
    });
    const dMetal = new THREE.MeshStandardMaterial({
      color: 0x9299a1, roughness: 0.3, metalness: 0.92, envMap: env, envMapIntensity: 0.6
    });
    const dAccent = new THREE.MeshStandardMaterial({
      color: 0xff6a2b, roughness: 0.55, metalness: 0.1,
      emissive: 0xff3410, emissiveIntensity: 0.6, envMap: env, envMapIntensity: 0.2
    });
    const dVent = new THREE.MeshStandardMaterial({
      color: 0x0d1417, roughness: 0.9, metalness: 0.1,
      emissive: 0x0a3034, emissiveIntensity: 1.2
    });

    const root = new THREE.Group();
    root.name = 'drone-root';
    const body = new THREE.Group(); // bob / bank parent
    root.add(body);

    /* Units meters. Local +Z is forward. Overall ~0.52 m long, 0.4 m wide. */

    // ---- Main hull: a softly faceted ceramic ovoid ----
    const hull = new THREE.Mesh(facetedOvoid(0.195, 0.15, 0.245, 22), dCeramic);
    hull.castShadow = true; hull.receiveShadow = true;
    body.add(hull);
    // Upper ceramic crown, slightly narrower and offset up
    const cap = new THREE.Mesh(facetedOvoid(0.172, 0.102, 0.212, 20), dCeramicWhite);
    cap.position.y = 0.06;
    cap.castShadow = true; cap.receiveShadow = true;
    body.add(cap);
    // Graphite belly skid
    const belly = new THREE.Mesh(facetedOvoid(0.178, 0.062, 0.222, 20), dGraphite);
    belly.position.y = -0.058;
    belly.castShadow = true;
    body.add(belly);
    // Seam rings where crown meets hull
    const seam = new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.0048, 4, 34), dGraphiteSoft);
    seam.rotation.x = Math.PI / 2;
    seam.scale.set(1, 1.35, 1);
    seam.position.y = 0.055;
    body.add(seam);
    const seam2 = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.0035, 4, 34), dMetal);
    seam2.rotation.x = Math.PI / 2;
    seam2.scale.set(1, 1.35, 1);
    seam2.position.y = -0.05;
    body.add(seam2);
    // Dorsal spine panel
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.22), dGraphiteSoft);
    spine.position.set(0, 0.15, -0.02);
    spine.castShadow = true;
    body.add(spine);
    for (let i = 0; i < 3; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.007, 0.028), dVent);
      slat.position.set(0, 0.166, -0.09 + i * 0.055);
      body.add(slat);
    }

    // ---- Face: a full-wrap graphite visor band with a single cyan eye ----
    // A spherical band hugging the hull equator (slightly proud of the ceramic).
    const hullSX = 0.195, hullSY = 0.15, hullSZ = 0.245;
    const bandGeoS = new THREE.SphereGeometry(1, 40, 10, 0, TAU, 0.99, 0.64);
    bandGeoS.scale(hullSX * 1.035, hullSY * 1.045, hullSZ * 1.035);
    const bandShell = new THREE.Mesh(bandGeoS, dGraphite);
    bandShell.castShadow = true; bandShell.receiveShadow = true;
    body.add(bandShell);
    // Dark glass strip inside the band, very slightly larger radius
    const visorGeoS = new THREE.SphereGeometry(1, 40, 8, 0, TAU, 1.05, 0.42);
    visorGeoS.scale(hullSX * 1.041, hullSY * 1.051, hullSZ * 1.041);
    const visorPlate = new THREE.Mesh(visorGeoS, dVisorGlass);
    body.add(visorPlate);
    // Thin metal rim lines above/below the glass
    for (const th of [[0.999, 0.011], [1.481, 0.011]]) {
      const rimGeo = new THREE.SphereGeometry(1, 40, 2, 0, TAU, th[0], th[1]);
      rimGeo.scale(hullSX * 1.046, hullSY * 1.056, hullSZ * 1.046);
      const rim = new THREE.Mesh(rimGeo, dMetal);
      body.add(rim);
    }
    // Faint cyan light seam under the glass, only blooming faintly
    const seamLightGeo = new THREE.SphereGeometry(1, 40, 2, 0, TAU, 1.472, 0.006);
    seamLightGeo.scale(hullSX * 1.048, hullSY * 1.058, hullSZ * 1.05);
    const seamLight = new THREE.Mesh(seamLightGeo, new THREE.MeshBasicMaterial({
      color: 0x2d9c95, transparent: true, opacity: 0.6, toneMapped: false,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }));
    body.add(seamLight);

    // Eye — a lens assembly set into the front of the visor band
    const eye = new THREE.Group();
    eye.position.set(0, 0.005, hullSZ * 1.035);
    body.add(eye);
    const eyeHood = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.028, 22, 1, true), dGraphite);
    eyeHood.rotation.x = Math.PI / 2;
    eyeHood.position.z = -0.008;
    eye.add(eyeHood);
    const eyeSocket = new THREE.Mesh(new THREE.CircleGeometry(0.049, 22), dGraphiteSoft);
    eyeSocket.position.z = -0.014;
    eye.add(eyeSocket);
    const eyeRim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0055, 6, 26), dMetal);
    eyeRim.position.z = 0.006;
    eye.add(eyeRim);
    // Visor hood: a short curved lip above the eye, projecting forward
    const hoodGeo = new THREE.CylinderGeometry(0.07, 0.066, 0.045, 20, 1, true, -1.35, 2.7);
    const hood = new THREE.Mesh(hoodGeo, dGraphite);
    hood.rotation.set(Math.PI / 2, 0, 0);
    hood.rotation.z = 0;
    hood.position.set(0, 0.034, 0.006);
    hood.rotation.x = Math.PI / 2;
    hood.castShadow = true;
    body.add(hood);
    // Two micro sensor pods flanking the eye — tiny cyan pinholes
    for (const sx of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.014, 12), dGraphiteSoft);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sx * 0.083, -0.008, hullSZ * 1.03);
      pod.castShadow = true;
      body.add(pod);
      const pinhole = new THREE.Mesh(new THREE.CircleGeometry(0.0075, 10), new THREE.MeshBasicMaterial({
        color: 0x6ff0e2, toneMapped: false
      }));
      pinhole.position.set(sx * 0.083, -0.008, hullSZ * 1.03 + 0.0085);
      body.add(pinhole);
    }
    // lens, iris, pupil, glint, glow, point light
    const eyeLens = new THREE.Mesh(new THREE.CircleGeometry(0.028, 26), new THREE.MeshBasicMaterial({
      color: 0x49cdc1, toneMapped: false
    }));
    eyeLens.position.z = -0.006;
    eye.add(eyeLens);
    const iris = new THREE.Mesh(new THREE.RingGeometry(0.0175, 0.0235, 24), new THREE.MeshBasicMaterial({
      color: 0xcffffa, transparent: true, opacity: 0.45, toneMapped: false,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    iris.position.z = -0.0055;
    eye.add(iris);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.011, 16), new THREE.MeshBasicMaterial({
      color: 0x041012, toneMapped: false
    }));
    pupil.position.z = -0.0048;
    eye.add(pupil);
    const glint = new THREE.Mesh(new THREE.CircleGeometry(0.0048, 12), new THREE.MeshBasicMaterial({
      color: 0xffffff, toneMapped: false
    }));
    glint.position.set(-0.0075, 0.008, -0.004);
    eye.add(glint);
    const eyeGlow = U.glowSprite(0x63efe2, 0.085, 0.55, { fog: false });
    eyeGlow.position.z = 0.012;
    eye.add(eyeGlow);
    const eyeLight = new THREE.PointLight(0x7cf7e6, 0.16, 2.6, 2);
    eyeLight.position.set(0, 0.01, 0.62);
    eye.add(eyeLight);
    // ---- Small cheek pods and orange accents ----
    for (const s of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8), dCeramicShade);
      cheek.scale.set(0.75, 0.85, 1.6);
      cheek.position.set(s * 0.178, -0.012, 0.06);
      cheek.castShadow = true;
      body.add(cheek);
      const cheekRing = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0045, 4, 16), dGraphiteSoft);
      cheekRing.rotation.y = Math.PI / 2;
      cheekRing.position.set(s * 0.187, -0.012, 0.06);
      body.add(cheekRing);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8), dMetal);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(s * 0.195, 0.02, -0.03);
      body.add(bolt);
    }
    const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.011, 0.075), dAccent);
    accentStripe.position.set(0.176, 0.03, -0.05);
    body.add(accentStripe);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), dAccent);
    chin.position.set(0, -0.118, 0.11);
    chin.scale.set(1, 0.6, 1.2);
    body.add(chin);

    // ---- Whip antenna on the crown ----
    const antPts = [];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8;
      antPts.push(new THREE.Vector3(-0.035 + k * 0.05, 0.145 + k * 0.235 - k * k * 0.045, -0.1 + k * 0.025));
    }
    const ant = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(antPts), 12, 0.0045, 5, false), dGraphiteSoft);
    ant.castShadow = true;
    body.add(ant);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb27a, toneMapped: false }));
    bead.position.copy(antPts[8]);
    body.add(bead);
    const beadGlow = U.glowSprite(0xff9a52, 0.1, 0.75, { fog: false });
    beadGlow.position.copy(bead.position);
    body.add(beadGlow);

    // ---- Three curved arms with ring thrusters, pointing down ----
    const arms = [];
    const thrusterDiscs = [];
    const armCount = 3;
    for (let i = 0; i < armCount; i++) {
      // Two forward-side arms, one rear arm: leaves the face clear.
      const a = (i / armCount) * TAU + Math.PI * 0.33;
      const armPivot = new THREE.Group();
      armPivot.position.set(Math.cos(a) * 0.148, -0.045, Math.sin(a) * 0.162);
      armPivot.rotation.y = -a + Math.PI / 2;
      body.add(armPivot);

      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.068, 0.042, 0),
        new THREE.Vector3(0.142, 0.012, 0),
        new THREE.Vector3(0.198, -0.052, 0)
      ];
      const arm = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0095, 5, false), dGraphite);
      arm.castShadow = true; arm.receiveShadow = true;
      armPivot.add(arm);
      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), dMetal);
      joint.castShadow = true;
      armPivot.add(joint);

      const ring = new THREE.Group();
      ring.position.set(0.198, -0.058, 0);
      armPivot.add(ring);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.03, 16), dGraphite);
      housing.castShadow = true;
      ring.add(housing);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 5, 18), dMetal);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.014;
      ring.add(rim);
      const discMat = new THREE.MeshBasicMaterial({
        color: 0x9ffff2, transparent: true, opacity: 0.8, toneMapped: false,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.037, 16), discMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.y = -0.002;
      ring.add(disc);
      const discGlow = U.glowSprite(0x7cf7e6, 0.1, 0.7, { fog: false });
      discGlow.position.y = -0.043;
      ring.add(discGlow);
      thrusterDiscs.push({ ring, disc, glow: discGlow, mat: discMat });
      arms.push({ pivot: armPivot, phase: a, ring });
    }

    // ---- Flank detail: vents, winglets, side marking, rear nozzle ----
    const marking = MG.kit.textPlane('萤-3', {
      height: 0.026, color: '#2a3038', letterSpacing: 0.06
    });
    marking.position.set(-0.174, 0.055, 0.045);
    marking.rotation.y = -Math.PI / 2;
    marking.rotation.z = 0.25;
    body.add(marking);
    for (const sgn of [-1, 1]) {
      // three vent slats low on the flank
      for (let i = 0; i < 3; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.008, 0.05), dVent);
        slat.position.set(sgn * 0.176, -0.058, -0.06 + i * 0.032);
        slat.rotation.z = sgn * 0.12;
        body.add(slat);
      }
      // rear winglet: a small swept ceramic fin
      const finGeo = new THREE.BoxGeometry(0.012, 0.085, 0.15);
      const fin = new THREE.Mesh(finGeo, dCeramicShade);
      fin.position.set(sgn * 0.205, 0.015, -0.155);
      fin.rotation.set(0.18, sgn * 0.32, sgn * 0.16);
      fin.castShadow = true; fin.receiveShadow = true;
      body.add(fin);
      const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.04), dAccent);
      finTip.position.set(sgn * 0.231, 0.056, -0.19);
      finTip.rotation.set(0.18, sgn * 0.32, sgn * 0.16);
      body.add(finTip);
      // tiny conduit along the hull side
      const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.13, 5), dMetal);
      conduit.rotation.x = Math.PI / 2;
      conduit.position.set(sgn * 0.16, 0.088, -0.02);
      body.add(conduit);
    }
    // Rear nozzle: graphite ring + warm inner
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.075, 0.05, 20, 1, true), dGraphite);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, -0.015, -0.212);
    nozzle.castShadow = true;
    body.add(nozzle);
    const nozzleRing = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.006, 5, 22), dMetal);
    nozzleRing.position.set(0, -0.015, -0.236);
    body.add(nozzleRing);
    const nozzleInner = new THREE.Mesh(new THREE.CircleGeometry(0.055, 18), new THREE.MeshBasicMaterial({
      color: 0x3a2a1e, toneMapped: false
    }));
    nozzleInner.position.set(0, -0.015, -0.234);
    nozzleInner.rotation.y = Math.PI;
    body.add(nozzleInner);
    const nozzleGlow = U.glowSprite(0xff9a52, 0.1, 0.5, { fog: false });
    nozzleGlow.position.set(0, -0.015, -0.245);
    body.add(nozzleGlow);
    // a small dorsal status lens
    const statusLens = new THREE.Mesh(new THREE.CircleGeometry(0.011, 12), new THREE.MeshBasicMaterial({
      color: 0x7cf7e6, toneMapped: false
    }));
    statusLens.rotation.x = -Math.PI / 2;
    statusLens.position.set(0.055, 0.147, 0.05);
    body.add(statusLens);

    // ---- Soft under-glow cone ----
    const under = new THREE.Group();
    under.position.set(0, -0.1, 0);
    const cone = MG.kit.lightCone(1.15, 0.34, 0x8ef4e6, 0.022);
    cone.rotation.set(0, 0, 0);
    under.add(cone);
    const underGlow = U.glowSprite(0x7cf7e6, 0.17, 0.4, { fog: false });
    underGlow.position.y = 0.02;
    under.add(underGlow);
    body.add(under);

    // ---- Thruster trail points ----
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
      size: 0.055, map: trailTex, transparent: true, opacity: 0.4, depthWrite: false,
      blending: THREE.AdditiveBlending, color: 0xb8fff4, sizeAttenuation: true
    });
    const trail = new THREE.Points(trailGeo, trailMat);
    trail.frustumCulled = false;
    root.add(trail);

    // ---- Hologram text plate ----
    const holoGroup = new THREE.Group();
    holoGroup.visible = false;
    body.add(holoGroup);
    // Panel backing: dark glass with a cyan border + faint scanlines, drawn once into a canvas.
    const holoPanelTex = U.drawCanvas(256, 96, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(6,22,26,0.55)';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(124,247,230,0.9)';
      g.lineWidth = 2;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.strokeStyle = 'rgba(124,247,230,0.35)';
      g.lineWidth = 1;
      g.strokeRect(9, 9, w - 18, h - 18);
      g.fillStyle = 'rgba(124,247,230,0.07)';
      for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
      // corner brackets
      g.strokeStyle = 'rgba(170,255,244,0.95)';
      g.lineWidth = 2.5;
      const b = 14;
      for (const [cx, cy, sx, sy] of [[3, 3, 1, 1], [w - 3, 3, -1, 1], [3, h - 3, 1, -1], [w - 3, h - 3, -1, -1]]) {
        g.beginPath();
        g.moveTo(cx, cy + sy * b); g.lineTo(cx, cy); g.lineTo(cx + sx * b, cy);
        g.stroke();
      }
    }, { srgb: true });
    const holoFrameMat = new THREE.MeshBasicMaterial({
      map: holoPanelTex, transparent: true, opacity: 0.9, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false
    });
    const holoFrame = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.26), holoFrameMat);
    holoGroup.add(holoFrame);
    const holoTextMat = new THREE.MeshBasicMaterial({
      map: null, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      toneMapped: false, opacity: 1
    });
    const holoText = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.17), holoTextMat);
    holoText.position.set(0, 0.006, 0.002);
    holoGroup.add(holoText);
    holoGroup.position.set(0, 0.34, 0.01);
    // soft projection cone below the plate
    const holoCone = MG.kit.lightCone(0.9, 0.28, 0x7cf7e6, 0.022);
    holoCone.rotation.set(0, 0, 0);
    holoCone.position.y = 0.24;
    holoGroup.add(holoCone);

    // Shadows: all PBR meshes cast; additive/basic bits do not.
    root.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      const basic = m && (m.isMeshBasicMaterial || m.transparent);
      o.castShadow = !basic;
      o.receiveShadow = !basic;
    });

    return {
      root, body, eye, eyeLens, iris, eyeGlow, eyeLight, arms, thrusterDiscs,
      under, underGlow, trail, trailGeo, tPos, tVel, tLife,
      holoGroup, holoText, holoTextMat, holoFrame, holoFrameMat, holoCone,
      beadGlow, nozzleGlow, accent: chin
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
    // 2/sqrt(kH) exactly cancels the spring's velocity lag.
    const FEED_FORWARD = 0.72;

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
      time: 0,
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
      let bestD = 25, nearShard = null;
      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        if (MG.state.shards.has(s.id)) continue;
        const d = Math.hypot(s.x - rx, s.z - rz);
        if (d < bestD) { bestD = d; nearShard = s; }
      }
      if (nearShard && MG.data.hints && MG.data.hints.shard) {
        // keyed per shard so each one can be teased once, never twice
        const sid = 'near:' + nearShard.id;
        if (S.spoke.indexOf(sid) < 0) {
          return { id: sid, text: MG.data.hints.shard, kind: 'shard' };
        }
      }

      // 2) Nearest undiscovered scannable within 140 m
      if (!S.hintCtx || S.hintCtx.length === 0) S.hintCtx = buildHintCtx();
      let best = null, bestScore = 140;
      for (let i = 0; i < S.hintCtx.length; i++) {
        const s = S.hintCtx[i];
        if (MG.state.discovered && MG.state.discovered.has(s.id)) continue;
        if (s.category === 'relay' && MG.state.relays && MG.state.relays.has(s.id)) continue;
        // At most one hint per site (per spec), and never back-to-back the same one.
        if (S.spoke.indexOf(s.id) >= 0) continue;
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
        if (text.length > 200) text = text.slice(0, 200);
        const now = S.time;
        // Cooldown: never repeat the same line within 1.6 s, and never stack two
        // different lines within 0.12 s (e.g. two calls in a single frame).
        if (text === S.lastSayText && now - S.lastSayAt < 1.6) return;
        if (now - S.lastSayAt < 0.12) return;
        const dur = U.clamp(Number(duration) || 4.2, 1.2, 12);
        S.lastSayAt = now;
        S.lastSayText = text;
        S.sayStart = now;
        S.sayUntil = now + dur;
        S.sayDuration = dur;
        if (S.active) setHoloText(text);
        S.holoFade = 0;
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
      if (t != null && isFinite(t)) S.time = t;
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
      // Velocity feed-forward cancels the spring's steady-state lag so the drone
      // holds its offset while cruising and only trails further when the rover is fast
      // (that extra distance comes from the explicit `back` term above).
      _v2.addScaledVector(S.roverVel, FEED_FORWARD);
      // Hard cap on trailing distance so a fast rover never strands the drone.
      const tx = _v2.x - rp.x, tz = _v2.z - rp.z;
      const tdist = Math.sqrt(tx * tx + tz * tz);
      const TMAX = 8.5;
      if (tdist > TMAX) {
        const k = TMAX / tdist;
        _v2.x = rp.x + tx * k;
        _v2.z = rp.z + tz * k;
      }
      // Terrain safety at target
      const groundTarget = MG.world.heightAt(_v2.x, _v2.z);
      if (_v2.y < groundTarget + 1.2) _v2.y = groundTarget + 1.2;
      S.target.copy(_v2);

      // Critically damped spring (independent axes; mild extra drag)
      const kH = 15.0, kV = 8.5;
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
      S.vel.multiplyScalar(Math.exp(-0.55 * dt));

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
      // Yaw the whole rig to the followed heading; body adds a small anticipation offset.
      rig.root.rotation.y = S.heading;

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
      const ep = Math.min(1.0, eyePulse * 0.82);
      rig.eyeLens.material.color.setRGB(0.29 * ep, ep, ep * 0.95);
      rig.eyeLens.scale.setScalar(blink);
      rig.iris.material.opacity = U.clamp(0.7 + 0.22 * Math.sin(t * 3.1), 0, 1);
      rig.eyeGlow.material.opacity = U.clamp(0.55 + 0.12 * Math.sin(t * 1.7) + (speaking ? 0.2 : 0), 0, 0.95);
      rig.eyeLight.intensity = 0.14 + 0.05 * Math.sin(t * 1.9) + (speaking ? 0.1 : 0);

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
        arm.ring.position.y = -0.058 + Math.sin(t * 3.0 + arm.phase) * 0.0035;
      }
      rig.underGlow.material.opacity = 0.22 + 0.08 * Math.sin(t * 2.3) + speedK * 0.12;
      rig.beadGlow.material.opacity = 0.5 + 0.32 * Math.sin(t * 4.1);
      if (rig.nozzleGlow) rig.nozzleGlow.material.opacity = 0.28 + 0.14 * Math.sin(t * 2.6);
      rig.accent.material.emissiveIntensity = 2.1 + 0.5 * Math.sin(t * 2.2);

      // Thruster trail
      S.trailClock -= dt;
      if (S.trailClock <= 0) {
        S.trailClock = 0.07;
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
            // Account for the rig yaw so the plate's +Z faces the camera.
            rig.holoGroup.rotation.y = Math.atan2(_camDir.x, _camDir.z) - S.heading;
          }
        }
        rig.holoGroup.rotation.x = -0.13;
        rig.holoTextMat.opacity = S.holoFade * 0.96;
        rig.holoFrameMat.opacity = S.holoFade * 0.9;
        rig.holoCone.material.opacity = S.holoFade * 0.02;
        // gentle flicker
        rig.holoTextMat.opacity *= 0.96 + 0.04 * Math.sin(t * 41);
      } else if (rig.holoGroup.visible) {
        S.holoFade = Math.max(0, S.holoFade - dt * 2.6);
        rig.holoTextMat.opacity = S.holoFade * 0.96;
        rig.holoFrameMat.opacity = S.holoFade * 0.9;
        rig.holoCone.material.opacity = S.holoFade * 0.02;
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
            S.lastAtmosAt = t; // an actual hint resets the quiet cadence too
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

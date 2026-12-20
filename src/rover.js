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
    // panel seams + sensor cluster on the nose
    const seamMat = new THREE.MeshStandardMaterial({ color: 0x6a6459, roughness: 0.9, metalness: 0.05 });
    for (let i = 0; i < 3; i++) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.012, 0.012), seamMat);
      seam.position.set(0, 1.34 + i * 0.26, 2.41 - i * 0.02);
      seam.rotation.x = -0.22;
      body.add(seam);
    }
    const seamV = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.66, 0.012), seamMat);
    seamV.position.set(0, 1.68, 2.44);
    seamV.rotation.x = -0.22;
    body.add(seamV);
    // nose sensor cluster
    for (let i = 0; i < 3; i++) {
      const sensor = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), i === 1 ? mats.cyan : mats.graphiteMatte);
      sensor.rotation.x = Math.PI / 2 - 0.22;
      sensor.position.set(-0.22 + i * 0.22, 1.52, 2.47);
      body.add(sensor);
    }
    // two small work lamps under the nose
    for (const sx of [-1, 1]) {
      const work = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), mats.warm);
      work.position.set(sx * 0.52, 1.26, 2.44);
      work.rotation.x = -0.35;
      body.add(work);
    }
    // dust coating: thin film hugging the lower chassis, inset so it never pokes out
    const grime = new THREE.Mesh(
      new THREE.BoxGeometry(2.84, 0.22, 4.16),
      new THREE.MeshStandardMaterial({
        color: 0x8a8378, transparent: true, opacity: 0.30, roughness: 1, metalness: 0,
        depthWrite: false
      })
    );
    grime.position.y = 0.92;
    body.add(grime);
    // hazard chevrons on the rear module
    const chevron = MG.kit.textPlane('▲▲▲', { height: 0.22, color: '#e8722c', letterSpacing: 0.3 });
    chevron.position.set(0, 1.09, -2.22);
    chevron.rotation.y = Math.PI;
    body.add(chevron);
    // stencils on the flat pod sides (never on the curved nose)
    for (const sd of [-1, 1]) {
      const stencil = MG.kit.textPlane('月兔 07', {
        height: 0.19, color: '#33363b', font: 'Noto Sans SC', weight: 700, letterSpacing: 0.04
      });
      stencil.position.set(sd * 1.056, 2.08, 0.85);
      stencil.rotation.y = sd * Math.PI / 2;
      body.add(stencil);
      const stencilEn = MG.kit.textPlane('LUNA HARE 07', {
        height: 0.062, color: '#4a4e54', letterSpacing: 0.22
      });
      stencilEn.position.set(sd * 1.057, 1.93, 0.85);
      stencilEn.rotation.y = sd * Math.PI / 2;
      body.add(stencilEn);
      const idMark = MG.kit.textPlane('Δ-07', { height: 0.1, color: '#ff6a2b', letterSpacing: 0.14 });
      idMark.position.set(sd * 1.057, 2.3, -1.15);
      idMark.rotation.y = sd * Math.PI / 2;
      body.add(idMark);
    }
    // side stripe + panel seam decals
    for (const sd of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 1.9), mats.orange);
      stripe.position.set(sd * 1.06, 2.22, 0.55);
      body.add(stripe);
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.28, 0.62), mats.graphiteMatte);
      vent.position.set(sd * 1.057, 1.78, 0.35);
      body.add(vent);
      for (let i = 0; i < 4; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.03, 0.56), mats.metalDark);
        slat.position.set(sd * 1.062, 1.68 + i * 0.062, 0.35);
        body.add(slat);
      }
      // caution triangle
      const tri = MG.kit.textPlane('△', { height: 0.17, color: '#ff6a2b', letterSpacing: 0 });
      tri.position.set(sd * 1.058, 1.49, 1.46);
      tri.rotation.y = sd * Math.PI / 2;
      body.add(tri);
    }
    // roof rack + spare canisters
    const rack = new THREE.Group();
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.1), mats.metalDark);
      rail.position.set(sx * 0.86, 1.47, -0.25);
      rack.add(rail);
    }
    for (let i = 0; i < 3; i++) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.035, 0.05), mats.metalDark);
      cross.position.set(0, 1.46, -1.0 + i * 0.75);
      rack.add(cross);
    }
    const spare = MG.kit.cylinder(0.14, 0.14, 0.62, mats.ceramicDirty, 10, { axis: 'z' });
    spare.position.set(0.5, 1.62, -0.45);
    rack.add(spare);
    const toolBox = MG.kit.bevelBox(0.62, 0.22, 0.44, 0.03, mats.orange);
    toolBox.position.set(-0.4, 1.58, 0.4);
    rack.add(toolBox);
    body.add(rack);
    // antenna dish on the mast
    const miniDish = MG.kit.dish(0.3);
    miniDish.position.set(-0.2, 2.9, -0.9);
    miniDish.rotation.set(-0.9, 0.6, 0);
    body.add(miniDish);
    // mud flaps
    for (const sx of [-1, 1]) for (const z of [1.5, -1.5]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.03), mats.rubber);
      flap.position.set(sx * 1.55, 0.42, z + (z > 0 ? 0.34 : -0.34));
      body.add(flap);
    }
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
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), new THREE.MeshBasicMaterial({ color: 0xfff6e2, toneMapped: false }));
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
    const wheelR = 0.58;
    const wheels = [];
    const wheelGroups = [];
    const susNodes = [];
    const zs = [1.5, 0, -1.5];
    for (const s of [-1, 1]) {
      for (const z of zs) {
        const pivot = new THREE.Group();
        pivot.position.set(s * 1.56, wheelR + 0.10, z);
        root.add(pivot);
        const w = MG.kit.wheel(wheelR, 0.42, mats.rubber);
        pivot.add(w);
        // hub cap
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.45, 12), mats.orange);
        cap.rotation.z = Math.PI / 2;
        pivot.add(cap);
        wheels.push({ obj: w, pivot, side: s, z, radius: wheelR, spin: 0 });
        wheelGroups.push(pivot);
      }
      // rocker arm connecting the three wheels on each side
      const arm = new THREE.Group();
      const beam = MG.kit.bevelBox(0.14, 0.14, 3.05, 0.03, mats.metalDark);
      beam.position.set(0, wheelR + 0.10, 0);
      arm.add(beam);
      arm.position.set(s * 1.55, 0, 0);
      root.add(arm);
      susNodes.push(arm);
      // pivot joints
      for (const z of zs) {
        const joint = MG.kit.cylinder(0.09, 0.09, 0.2, mats.metal, 10, { axis: 'x' });
        joint.position.set(s * 1.56, wheelR + 0.10, z);
        root.add(joint);
      }
      // suspension struts from arm up to body
      for (const z of zs) {
        const strut = MG.kit.strut(
          new THREE.Vector3(s * 1.56, wheelR + 0.10, z),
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
        /* Yaw sign: forward is (sin h, cos h), so d(forward)/dh = (cos h, -sin h) —
           which points to the camera's LEFT when the chase camera is behind. A positive
           steer (+1 = D / arrow-right / joystick right) must therefore DECREASE heading.
           The front-wheel visuals and mast head already assume +steer = right. */
        S.yawRate = -S.steer * steerRate * dir * U.saturate(Math.abs(S.speed) / 2.2 + 0.12);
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
        // solid station hulls: push out and scrub speed
        const beforeX = S.pos.x, beforeZ = S.pos.z;
        MG.world.pushOut(S.pos, 1.7);
        if (S.pos.x !== beforeX || S.pos.z !== beforeZ) S.speed *= 0.72;
        S.pos.y = U.damp(S.pos.y, MG.world.heightAt(S.pos.x, S.pos.z), 18, dt);

        // Attitude from four wheel contact points (stable, physical) + suspension sway.
        const hxw = Math.sin(S.heading), hzw = Math.cos(S.heading);
        const rxw = hzw, rzw = -hxw; // right vector
        const axle = 1.5, track = 1.56;
        const hFL = MG.world.heightAt(S.pos.x + hxw * axle - rxw * track, S.pos.z + hzw * axle - rzw * track);
        const hFR = MG.world.heightAt(S.pos.x + hxw * axle + rxw * track, S.pos.z + hzw * axle + rzw * track);
        const hRL = MG.world.heightAt(S.pos.x - hxw * axle - rxw * track, S.pos.z - hzw * axle - rzw * track);
        const hRR = MG.world.heightAt(S.pos.x - hxw * axle + rxw * track, S.pos.z - hzw * axle + rzw * track);
        const front = (hFL + hFR) * 0.5, rear = (hRL + hRR) * 0.5;
        const left = (hFL + hRL) * 0.5, right = (hFR + hRR) * 0.5;
        // +X rotation noses down: front higher than rear -> negative pitch
        const targetPitch = -Math.atan2(front - rear, axle * 2);
        // +Z rotation lifts the right side: right lower -> positive roll? invert to match visuals
        const targetRoll = Math.atan2(right - left, track * 2);
        S.pitch = U.damp(S.pitch, targetPitch, 7, dt);
        S.roll = U.damp(S.roll, targetRoll, 7, dt);
        // ride height follows the average wheel contact, not just the centre sample
        const avgH = (hFL + hFR + hRL + hRR) * 0.25;
        S.pos.y = U.damp(S.pos.y, Math.max(MG.world.heightAt(S.pos.x, S.pos.z), avgH), 14, dt);
        const accelSway = U.clamp((S.speed - (S.prevSpeed || 0)) / Math.max(dt, 0.001) / 20, -1, 1);
        S.prevSpeed = S.speed;
        S.bodyPitch = U.damp(S.bodyPitch, targetPitch + accelSway * 0.045 + (boosting ? -0.018 : 0), 7, dt);
        S.bodyRoll = U.damp(S.bodyRoll, targetRoll - S.yawRate * 0.055, 7, dt);

        rig.root.position.copy(S.pos);
        // Whole chassis conforms to the slope; only suspension sway lives on the body.
        const e = U.tmp.e1;
        e.set(S.pitch, S.heading, S.roll, 'YXZ');
        rig.root.quaternion.setFromEuler(e);
        rig.body.rotation.x = -(S.bodyPitch - S.pitch);
        rig.body.rotation.z = -(S.bodyRoll - S.roll);
        rig.body.position.y = Math.sin(t * 9.5) * 0.008 * U.saturate(Math.abs(S.speed) / 10);

        // wheel spin
        const dist = S.speed * dt;
        S.wheelSpin += dist / 0.58;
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

        // Per-wheel rocker travel: solve each wheel's world height under the tilted chassis
        // and move the pivot so the tyre meets its own contact patch (clamped like real travel).
        const wheelH = { '1.5': { '1': hFR, '-1': hFL }, '0': null, '-1.5': { '1': hRR, '-1': hRL } };
        const rotY = Math.sin(S.roll) * 1.56; // approximate vertical swing from roll
        rig.wheels.forEach((w, i) => {
          const bob = Math.sin(t * 12 + i * 1.7) * 0.008 * U.saturate(Math.abs(S.speed) / 8);
          let travel = 0;
          const row = wheelH[String(w.z)];
          if (row) {
            const wh = row[String(w.side)];
            const pivotWorld = S.pos.y + 0.68 + w.side * rotY;
            const want = wh + 0.10 + Math.abs(S.pitch) * Math.abs(w.z) * 0.25;
            travel = U.clamp(want - pivotWorld, -0.34, 0.34);
          }
          w.pivot.position.y = U.damp(w.pivot.position.y, 0.68 + travel + bob, 12, dt);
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

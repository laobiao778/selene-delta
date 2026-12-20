# SELENE-Δ 月面前哨 — Module Contract v1

A single-file, browser-based, third-person lunar exploration game. No levels, no fail states.
Player drives a 6-wheel rover around a lunar outpost, scans objects, collects data shards,
activates three relay beacons, and finally awakens an ancient obelisk.

Everything must run from ONE html file eventually. During development we use separate
`src/*.js` files loaded in order; the build step concatenates them into one `<script>`.
Therefore: **NO `import` / `export`. NO top-level `await`. Every file is one IIFE that
registers itself on the global `MG` namespace.** Classic scripts, loaded in order.

Three.js is loaded globally first as UMD r160 (`window.THREE`). No addons, no OrbitControls,
no EffectComposer, no module imports. Write your own helpers if needed.

## Hard rules
- `THREE` r160 UMD. Renderer: WebGL2, ACES handled by custom post. `renderer.outputColorSpace = LinearSRGBColorSpace`.
- No network requests, no external images/fonts inside JS. All textures are procedural canvases
  (`document.createElement('canvas')`) or shader-generated.
- No `alert/confirm/prompt`. No `window.print`. No downloads.
- Deterministic: use `MG.U.rng(seed)` / `MG.U.hash2` for all scatter. Never bare `Math.random()`
  in world construction (runtime particles may use it).
- 1 unit = 1 meter. Y up. The station pad is at y = 6.0 (flat). Terrain height via `MG.world.heightAt(x, z)`.
- Everything sits on the terrain or the pad. Nothing floats unintentionally (except designed tech).
- Cast/receive shadows on substantial meshes. Keep each module under ~60k triangles extra.
- Use `MeshStandardMaterial` for surfaces (roughness high). Emissive accents + additive sprites for glow.
- Read `MG.state.q` (`ultra` | `high` | `medium` | `low`) for quality-dependent mesh counts / shadow sizes.
  `ultra` is the 4K tier (desktop default): ~3840×2160 backing store via `main.js`'s resolution
  policy, 4096² shadows; treat it as "at least `high`" if a branch only knows `high`.
- Do not modify files you do not own. Do not touch `index.html`, `CONTRACT.md`, `src/core.js`,
  `src/world.js`, `src/base.css`, `src/main.js`, `src/rover.js`, or other modules.
- Run `node --check src/<yourfile>.js` before finishing. No syntax errors. No `console.log` spam
  (max one boot log line, prefixed `[selene]`).

## Module skeleton
```js
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;

  MG.systems = MG.systems || {};
  MG.systems.name = {
    create(ctx) {
      // build into ctx.scene, push scannables into ctx.scannables
      return { group, update(dt, t) { /* ... */ } };
    }
  };
})();
```
`create()` is called once after the renderer/scene/camera/lights exist. `update(dt, t)` is called
every frame; `dt` seconds (clamped <= 0.05), `t` seconds since boot. Return an API object.

## Global API (defined by core.js / world.js — read them)
- `MG.CONFIG` — palette, sun/earth directions, world + layout positions (see below).
- `MG.state` — `{ q, settings, player, discovered:Set, shards:Set, relays:Set, flags, odometer }`.
- `MG.U` — math/noise/texture helpers (`clamp, lerp, damp, smoothstep, rng, hash2, noise2, fbm,
  ridged, angleDelta, makeCanvas, toTexture, radialTexture, glowSprite, textTexture, ease*, ...`).
- `MG.events` — `.on(name, fn)`, `.off`, `.emit(name, payload)`. Events used by main:
  `scan:found {id}`, `shard {id, name}`, `relay {id, n, total}`, `relays:all`, `obelisk:awaken`,
  `finale:start`, `finale:end`, `waypoint`, `quality`.
- `MG.explore` — `.mark(x,z,r)`, `.sample(x,z)`, `.pct()`, map of explored ground.
- `MG.world` — `heightAt(x,z)`, `normalAt(x,z)`, `isClear(x,z,radius)`, `minimap` (256² canvas),
  `minimapInfo {size, minH, maxH}`.
- `MG.input` — keyboard/pointer/touch state; you normally do not need it.
- `MG.save()` — persist progress. Call after changing discovered/shards/relays/flags.
- `MG.env` — `{ mobile, reducedMotion, dpr, maxAniso }`.
- `ctx` passed to `create`: `{ THREE, scene, camera, renderer, world, sunLight, sunDir, earthDir,
  scannables, group, audio, hud, overlays, rover, ... }` — later systems appear on `ctx` as they are
  created; guard optional calls (`ctx.audio?.scanStart()`), they will exist at runtime by frame 1.
- Scannable registration (station, landmarks, tech):
  `ctx.scannables.push({ id, label, category, position: THREE.Vector3, radius, focusY, kind })`
  `id` must match `MG.lore` in `src/data.js`. Main finds the nearest scannable within radius.
  Stations also push `ctx.terminals` for the archive console.

## Palette / mood
Year 2087, outpost SELENE-Δ on the rim of Mare Tranquillitatis ("静海"). Hard sunlight, black sky,
blue-white Earth. White ceramic modules, graphite frames, safety-orange accents, cyan holographic
light, warm habitat windows. Ancient alien obelisk = dark basalt with cold violet-cyan runes.
UI: HUD cyan `#7cf7e6`, amber `#ffb26b`, alert `#ff6b5e`, ink `#05070c`, white `#eaf6f2`.
Fonts: Chakra Petch (display/latin), Noto Sans SC (Chinese body), JetBrains Mono (numbers).
Chinese is the primary UI language; small Latin/technical micro-labels are encouraged.

## World layout (from MG.CONFIG.layout — use these exact coordinates)
Station pad: circle centered (0,0), flat at y=6, radius 46, smooth blend to 68.
- hub (0,0) — central dome, r≈9
- hab (-19,6) — habitat dome, r≈7
- lab (17,9) — lab dome, r≈6.5
- greenhouse (26,-7) — glass dome, r≈5.5
- airlock (0,17) — entry structure
- solar (-33,-4) — solar farm, ~18×14 m
- dish (24,-23) — comms dish tower, h≈12
- landing (-13,-30) — landing pad r≈12 + lander
- cargo (30,24) — cargo yard
- archive terminal (7.5, 6.5) — interactive console (main opens the archive UI)
Relays: a (-152,-118), b (188,-72), c (56,208)
Obelisk: (-214,56), inside a 24 m crater, ~18 m tall.
Landmarks: wreck (-72,-168), probe (-46,236), observatory (164,-198), lookout (-122,44).
Shards: 12 positions in `MG.CONFIG.layout.shards`.
Boundary: play area radius 300; impassable ridge beyond 320.

Sun direction (towards sun): `MG.CONFIG.sunDir`, Earth direction: `MG.CONFIG.earthDir`.
Shadow light is created by main and follows the rover.

### Module APIs (exact)
**terrain.js** → `{ group, update, rocks, minimap? }`
Procedural regolith mesh from `MG.world.heightAt` (do not invent your own height function),
vertex-color variation, procedural albedo + normal detail, ~600+ instanced rocks/boulders,
distant mountain silhouettes beyond 320, subtle foreground pebbles. Avoid scatter on the pad
(r<50) and near landmarks (`MG.world.isClear`).

**sky.js** → `{ group, update, sunDir, setAurora(k), pulseSignal(), flashSky(), sunObject }`
Black space gradient dome, ~3500 stars + faint Milky Way band, large detailed Earth (procedural
texture, phase lit by sun, atmospheric rim), sun disc + glow + subtle lens ghosts, occasional
meteor streaks, faint solar-wind particles. `setAurora(0..1)` drives the finale aurora curtains.
`pulseSignal()` sends an expanding ring across the sky (used when relays complete).

**station.js** → `{ group, update, flags }`
The whole outpost from primitives: domes with panel seams, tunnels, airlock, greenhouse with
plants + grow lights, solar array, rotating dish, landing pad + lander, cargo, floodlights with
volumetric cones, hazard markings, cables, antenna beacons, one flickering light. Register all
9 scannables + the archive terminal (`ctx.terminals.push`). Warm interior window glow, cyan strips.

**landmarks.js** → `{ group, update }`
Four remote sites with full visual props: crashed rover wreck, cryo drill probe (frost + glow),
solar-wind observatory, crater-rim lookout marker. Register their scannables. Add small local
lights and audio hooks where relevant.

**tech.js** → `{ group, update, shards, relays, obelisk, collectShard(id), activateRelay(id),
allRelaysActive(), awakenObelisk(), setObeliskLevel(k), scanPulse(position, kind) }`
Floating "数据棱镜" shards (12, hover + spin + glow, use positions from layout, y = height+1.4..2),
three relay beacons (tall antenna monoliths with rings, state lit/dark, activation burst),
the ancient obelisk (18 m dark monolith, glowing runes, orbiting rings, light column when awake),
plus floating holographic rings/panels near the station for the "technology in the air" feel.
Shards must be discoverable by id `shard-1..12`; relay ids `relay-a/b/c`; obelisk id `obelisk`.
`collectShard(id)` hides it with an effect. `activateRelay(id)` lights it with a burst.
`awakenObelisk()` starts the final visual state; `setObeliskLevel(0..1)` controls beam.

**rover.js** (written by lead) — do not touch.

**drone.js** → `{ group, update, say(text), hint(text), position }`
Companion drone "萤-3": small, hovering, cyan eye, ring arms, thruster glow. Follows the rover
with spring lag (offset behind-right, 4-6 m, 2.5 m up), bobs, tilts into motion. Occasionally
projects a small cone of light. `say()` shows a HUD subtitle with speaker 萤-3. Generates quiet
context hints from unexplored POIs via MG.state/MG.lore (cooldown >= 30 s, max 1 hint per site).

**audio.js** → `{ init(), update(dt), setMuted(b), ui(), scanStart(), scanStop(), scanDone(),
pickup(), relay(n), finalThump(), engine(speed, boost), ambient() }`
Fully procedural WebAudio. Ambient low drone + very quiet suit/air noise, engine hum that tracks
speed (gain/filter), servo whine on steering, UI blips, scanning sweep, pickup chime, relay chord,
finale pad. Master gain, mute persisted in settings. Must tolerate suspended context / errors.

**hud.js + hud.css** → the persistent HUD. See the dedicated HUD brief section.
**overlays.js + overlays.css** → full-screen overlays (intro/boot, map, archive, settings, photo,
gallery, finale). See the dedicated overlay brief section.
**post.js** → `{ render(dt, t), resize(), setQuality(q), flash(v), setExposure(e) }`
Custom render pipeline: HDR scene target (half-float, MSAA if available) → bright pass → 3-level
gaussian bloom → composite with ACES tonemapping, sRGB encode, color grade (teal shadows, warm
highlights), vignette, film grain, subtle chromatic aberration + lens distortion, letterbox when
requested (`setLetterbox(k)`). No external postprocessing addons. Must handle resize and context loss.

**data.js** → narrative only, `MG.lore`, `MG.data` per its own brief.
**main.js** (lead) — boot, input, camera, interaction state machine, story beats.

## Visual quality bar (this is the point of the project)
This must read as a AAA sci-fi game screenshot at 1440×900. That means:
- deliberate silhouette design and detail density on hero assets (rover, hub, obelisk, dish);
- physically coherent lighting: one hard warm sun, long crisp shadows, cool Earth fill, tiny ambient;
- controlled emissive accents (cyan/warm) that bloom but never wash out the frame;
- atmospheric depth via fog/haze and distant silhouettes;
- micro-motion everywhere: blinking beacons, rotating dish, dust, holo flicker, servo twitches.
- nothing looks like untextured boxes: use bevels/cylinder caps, panel line decals, hazard stripes,
  stenciled text via canvas textures, small greebles (bolts, vents, antennas, cables).
Avoid: purple-blue gradient skies, neon overload, toy-like bright plastic colors, flat ambient light.

## HUD brief (hud.js + hud.css)
Root: creates `div#hud` with `pointer-events:none` appended to `#app`, above canvas, below overlays.
Use CSS classes prefixed `hud-`. Load order: base.css, hud.css, overlays.css.
API:
```js
create(ctx) => {
  update(dt, t),
  setTelemetry({speed, heading, battery, odometer, throttle, boost, pitch, roll, wheels:[4 loads]}),
  setCompass(heading),
  setRadar({rover:{x,z,heading}, waypoint, entities, range}),
  setPrompt(text|null, key),                 // interaction hint near target
  setScan({active, progress, label, target}),
  setTargets(items),                          // world-space scannable markers [{position,label,id,discovered}]
  toast(title, body, kind),
  subtitle(speaker, text, duration),
  setDiscovery({pct, scans, scansTotal, shards, shardsTotal}),
  setRelayProgress(n, total),
  banner(eyebrow, title, sub, duration),     // e.g. arriving at a location
  scanFlash(), damage?no,
  setPaused(bool), showTouch(bool), setSignal(v),
  flash(v)
}
```
Must include:
- Top-left RADAR: circular 210px, heading-up, terrain minimap rotated, range rings, sweep line,
  blips for station/relays/obelisk/POIs/shards/waypoint/drone, rover chevron at center, N tick,
  range readout, coordinates readout. Canvas 2D, ~2× DPR.
- Top-center compass strip with cardinal letters and degrees.
- Top-right status: mission clock "2087 / 月昼 114", sun elevation, signal bars, buttons
  (map, archive, photo, sound) that dispatch clicks via `ctx.overlays` API or `MG.events`.
  Buttons must be `pointer-events:auto`, min 36px, keyboard accessible.
- Bottom-left TELEMETRY: big speed (km/h), gear D/R/P, battery bar, odometer, heading, pitch/roll
  attitude indicator + 4 wheel-load bars, boost bar, "SELENE-Δ ROVER 07 · 月兔七号".
- Bottom-right DISCOVERY: ring progress + counts (scans, shards, relays), archive shortcut.
- Center: subtle reticle dot; scan brackets on targeted object projected each frame (`setTargets`),
  with label chip + distance; scanning progress ring + data-stream text.
- Subtitle bar (speaker + line), toast stack top center below compass, location banner.
- Screen-space vignette/scanline layer (very subtle), "REC" style ticker? keep restrained.
- Mobile layout (<=760px): compact radar 132px, telemetry simplified, joystick bottom-left,
  look area right, action buttons (E, boost, brake, photo) — write into `MG.input.touch` via
  `MG.input.setTouchMove(x,y)`, `MG.input.setTouchLook(dx,dy)`, and call main via `MG.events.emit('ui:interact')`.
- Performance: update DOM text only when values change; use `transform` for moving bits.

## Overlays brief (overlays.js + overlays.css)
Root `div#overlays` appended to `#app` (above HUD). `pointer-events:none` when closed, auto when open.
API:
```js
create(ctx) => {
  showBoot(progress, label), setBootProgress(p,label), finishBoot(),
  showIntro(), isIntroOpen(), onStartRequested(fn),   // start button + "按任意键"
  startCinematic(), endCinematic(), isCinematic(),
  openMap(), closeMap(), toggleMap(), isMapOpen(),
  openArchive(), closeArchive(), isArchiveOpen(),
  openSettings(), closeSettings(), isSettingsOpen(),
  openGallery(), addPhoto(dataUrl, meta), isGalleryOpen(),
  setPhotoMode(bool), isPhotoMode(), setPhotoMeta({aperture, focal, filter}), onCapture(fn),
  showFinale(lines, {onEnd}), isFinaleOpen(),
  setLetterbox(k), anyOpen(), closeTop(),
  hintControls(bool)
}
```
Contents:
- BOOT: black + tiny boot log lines, SELENE-Δ logo (letter-spaced), progress bar; ~1.4 s.
- INTRO: full-screen title card with story paragraph (from MG.data.intro), "开始任务" button,
  control legend, credits line. Must look like a game menu, not a landing page: dark glass,
  large Chinese display type, thin rules, a live render behind it (canvas visible), subtle grain.
- MAP: full-screen holo map: terrain raster from `MG.world.minimap` + explored fog, grid,
  contour lines, POI icons with labels, relays state, obelisk, shards collected, rover position
  + heading, click to set waypoint (emit `waypoint`), zoom +/- (1.5×..3×), legend. ESC/M closes.
- ARCHIVE: list of discovered lore entries (ids from `MG.state.discovered`), icons by category,
  reading pane with typewriter or reveal, progress "已归档 n / N", logs section (`MG.data.logs`),
  untouched entries show as "未收录" with redacted glyphs. Archive terminal interaction opens it.
- SETTINGS: quality (自动/4K/高/中/低, with live resolution readout), sensitivity slider, invert Y, mute, reset progress (in-page
  confirm), controls table. Persist via MG.save().
- PHOTO: Parked camera mode chrome: rule-of-thirds grid, corner marks, FOV slider, filter chips
  (原始/月昼/冷调/胶片), shutter button, "P 退出". On capture, main supplies dataURL via onCapture.
- GALLERY: grid of captured photos (in-session), click to view, delete, meta stamp.
- FINALE: letterbox, centered lines fade in/out, then end card; click/Esc continues.
- All overlay changes must pause the simulation (main reads `anyOpen()` / photo mode).

## Writing tone (narrative)
Chinese, restrained, scientifically literate, a little poetic. No exclamation marks, no memes.
Use real lunar terms (静海, 月壤, 地照, 哥白尼坑, 永夜区, 太阳风, 中继, 月昼). Keep each lore entry
90–160 Chinese characters, first person log or technical annotation. Story: 2087, SELENE-Δ picks up
a structured signal under the crater rim; crew evacuated for a solar event; the driver stays.
The obelisk predates humanity. The ending is quiet awe, not combat.

## Acceptance checklist for every module
1. `node --check` passes.
2. No imports/exports, no addons, no network asset loads.
3. Uses layout coordinates and terrain height correctly; nothing floats or sinks.
4. All interactive items registered as scannables with valid `MG.lore` ids.
5. `update(dt,t)` is cheap and allocation-light (reuse vectors).
6. Works with ultra/high/medium/low quality; hides gracefully if `ctx.*` not yet created.
7. Shadows enabled, materials PBR-ish, emissive accents present.
8. No global name leaks except `MG.systems.<name>` / `MG.<documented>`.

# SELENE-Δ 月面前哨

A single-file, browser-based lunar exploration game. 2087, an evacuated outpost on the
rim of Mare Tranquillitatis. You wake, take the six-wheel rover 月兔七号 out, scan the
outpost and its landmarks, collect twelve floating data prisms, light three relay beacons,
and wake the nameless monolith in the crater.

No levels, no fail states, no timers. Free roam.

## Ship

`selene-delta.html` — self-contained apart from two external resources:
- three.js r160 UMD (`cdn.jsdelivr.net`, pinned)
- Google Fonts (Chakra Petch, JetBrains Mono, Noto Sans SC)

Open it in a desktop browser with WebGL2 for the intended look — desktop boots at the 4K
tier by default; switch to 高/中/低 in `K → 画质` if your GPU needs it. Mobile is playable
with on-screen joystick / look pad / action buttons (defaults to 中).

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrows | drive, steer (D / right = turn right, from the chase camera) |
| Shift | boost (consumes boost bar) |
| Space | brake |
| mouse drag / Q E | orbit camera |
| wheel | camera distance |
| E | scan / interact (hold ~2 s) |
| M | holographic map (click map to set waypoint) |
| Tab | archive |
| P | photo mode (filters, FOV, shutter) |
| F | headlights |
| R | recall rover to the pad |
| K | settings |
| H | toggle hints |
| Esc | close overlay |

## Build (dev)

The game is authored as separate IIFEs on a global `MG` namespace, then concatenated.

```
node build.mjs --strict     # writes selene-delta.html
node tools/probe.mjs --page "selene-delta.html?skipintro=1&test=1" --shot shots/x.png
node tools/flow.mjs         # scripted progression: shard → scan → relays → finale
```

- `TEST`/`?test=1` lowers shadows + pixel ratio for software-rendered CI.
- `?q=ultra|high|medium|low` forces quality; `?skipintro=1` jumps straight into the game.
  `ultra` is the **4K tier** — the desktop default: it renders a ~3840×2160 backing store
  whatever the window size (supersampling on smaller windows, 1:1 on a 4K panel), with
  4096² sun shadows, denser terrain (352² grid, 860 rocks), 5200 stars, 2048² Earth
  textures and a 5-level bloom chain. Adaptive quality can still step it down if the
  frame rate collapses, but never below ~1440p of backing store.
- `tools/stage.html?m=<module>.js&cam=x,y,z,tx,ty,tz` renders one module in isolation.
- `tools/hcheck.mjs` prints the heightfield profile without a browser (uses npm `three`).

## Architecture

| File | Role |
| --- | --- |
| `src/core.js` | config, palette, layout, noise/PRNG, canvas textures, events, state/save, input |
| `src/kit.js` | art kit: materials, env map, bevel boxes, hatches, dishes, solars, beacons, decals |
| `src/world.js` | analytic heightfield (pad, craters, ridge), minimap raster, exploration grid |
| `src/data.js` | narrative: lore, shard texts, logs, intro, finale |
| `src/post.js` | HDR → bright pass → 3-level bloom → ACES + grade + grain + CA + letterbox |
| `src/terrain.js` | ground mesh, regolith textures, ~650 instanced rocks, rover tracks |
| `src/sky.js` | black dome, stars, Milky Way, Earth, sun + ghosts, meteors, aurora |
| `src/station.js` | the outpost: domes, greenhouse, solar, dish, lander, cargo, pad |
| `src/landmarks.js` | wreck, cryo probe, observatory, lookout |
| `src/tech.js` | data prisms, relay beacons, monolith, station holograms, scan pulses |
| `src/rover.js` | hero rover model + arcade vehicle dynamics + wheel-contact attitude |
| `src/drone.js` | companion drone 萤-3, follow spring, contextual hints |
| `src/audio.js` | fully procedural WebAudio: ambient bed, engine, scan/pickup/relay/finale |
| `src/hud.js` + `.css` | radar, compass, telemetry, discovery, target brackets, scan UI, touch |
| `src/overlays.js` + `.css` | boot, intro, map, archive, settings, gallery, photo, finale |
| `src/main.js` | renderer, camera, input, interaction state machine, story beats, capture |

## Progression (saved in `localStorage`)

15 scannables (10 outpost + 4 landmarks + obelisk), 12 shards, 3 relays.
Scanning a relay awakens it; all three close a triangle that wakes the monolith.
Progress, settings and waypoint persist. `K → 重置进度` clears the save.

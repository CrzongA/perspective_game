# perspective

A maze game in a pitch-black world. Roll the white ball along a floating platform into the white hole without falling off. The top-down orthographic view looks flat: the platform and the ground far below share the same dot grid. Head movement, tracked through the webcam or front camera, tilts the view to reveal the platform through parallax, and the same tilt slopes the world so the ball rolls.

## Running

```sh
npm install
npm run dev          # http://localhost:5173
npm run dev:mobile   # LAN, self-signed HTTPS (camera access on phones requires HTTPS)
npm run build
```

### Deploying with Caddy

`Caddyfile` serves `dist/` over HTTPS for the domain in `DOMAIN`, with a certificate obtained automatically by Caddy. The domain's DNS must point at the server, and ports 80 and 443 must be reachable.

```sh
npm run build
DOMAIN=game.example.com caddy run --config Caddyfile
```

| Variable | Default | Meaning |
|---|---|---|
| `DOMAIN` | — | Public hostname. |
| `SITE_ROOT` | `./dist` | Directory served. |

Files under `/assets/` are served with a one-year immutable cache.

Head tracking loads the MediaPipe BlazeFace model from `storage.googleapis.com` at startup and needs camera permission.

## Levels

On page load, an intro screen shows "Use front camera and headphones for best experience." in black, centered on white. It fades in from white over `game.levelFadeTime`, stays 2 s, then changes to level 1 with the level fade. It is not shown again on Replay or Speedrun!, or when the page is loaded with `?level=N` for N ≥ 2.

Levels play in order; scoring advances to the next level `game.respawnDelay` seconds after the ball touches the hole floor; scoring the last level advances to the ending screen. `?level=N` (1-based) starts at level N. Each level change (including the debug panel's level selector) fades the screen to white over `game.levelFadeTime`, switches level, then fades back in over the same time.

The ending screen is black text over a white scene (`backdrop: 'white'`): a `viewport` platform with no hole. It is selectable as `ending` in the debug panel's level selector. Once the white fade has cleared, its items fade in one after another over `subtitles.fadeTime` and stay; after each item has faded in, the next waits the given pause:

| Item | Position | Pause after |
|---|---|---|
| "Thank you for playing" | Small, above the title | 1 s |
| "Perspective" | Title, centered | 2 s |
| "A game by Leon Ng" | Small, below the title | 1 s |
| "🎵 _Wading_ by Vincent Rubinetti, _The music of 3Blue1Brown_" (links to `https://vincerubinetti.bandcamp.com/album/the-music-of-3blue1brown`) above "Submission for Hack Pompey Online 2026" (links to `https://online.hackpompey.co.uk`) | Small, bottom of the screen | 0 s |
| Buttons "Replay", "Leaderboard" | Between "A game by Leon Ng" and the bottom line | — |

Buttons are borderless text with a text shadow on hover. Replay fades to white and restarts at level 1; Leaderboard is disabled. Once the buttons have faded in, a ball fades in at ¼ width, ¾ height; WASD / arrow keys push it (`keys: 'force'`) and head tracking tilts the view (`parallax`) without moving it. At the same moment every letter of the text lines (spaces excluded) and each button becomes a flat rigid prop on the platform, with the size of its layout box: the ball pushes and spins props, props push each other and bounce off the screen edges, and they slide to rest under friction (`props` parameters). Moved buttons stay clickable. Props shift with the view tilt like the platform.

A hidden hole lies at a random spot chosen at mount: the 2 × 2 unit box over it, plus a 24 px gap, overlaps no text line letter, button or screen edge, stays out of the bottom 72 px, and keeps clear of the ball start. The hole is covered by a white box (1.5 units tall) whose +x face is shaded `#c4c4c4` and whose other faces are unlit white; it casts no shadow, so it shows only when the view tilts right. The box is a rigid prop the ball can push. The hole's white cover fades out over `game.revealTime` once the box starts moving. Scoring in it fades to the results page:

- "Total Time Used: mm:ss:mmm", the sum of the level times.
- One smaller row per level, `<name>: <time>`; levels not played in the current run show `—`.
- Button "Return" in the top-left corner, fading back to the ending screen.
- Buttons "Speedrun!" and "Replay" at the bottom. Both clear the times and restart at level 1; Speedrun! also shows a running total timer (`mm:ss:mmm`, in the page serif) in the top-right corner, which Replay hides.

A level's time runs from its switch-in (the start of the fade back from white) until its ball touches the hole floor; the fade to white after scoring is not counted. A run's times reset on Replay and Speedrun!.

| # | Platform | Controls | Subtitles |
|---|---|---|---|
| 1 | Rectangle filling the viewport; ball at ¾ height, hole at ¼, both centered horizontally. Ball and hole start hidden; each fades in over `game.revealTime` from the moment its subtitle starts fading in. | Fixed view, keys push the ball. | "Once, there is a ball." (3 s), "Then, there is a hole." (5 s) |
| 2 | Ring, two ball diameters wide; ball on the left, hole on the right. | Fixed view, keys push the ball. After the first fall, 1 s after "Maybe, it's all about perspective." has faded in: head tracking starts (first detected face is the origin) and tilts the view; keys still push the ball and the tilt does not. | "Sometimes it seems straightforward." (5 s); after the first fall: "Maybe, it's all about perspective." (5 s) |
| 3 | Figure-eight track one ball diameter wide; ball at the left end, hole on the right end inside a widened pad. At the crossing one strand rises over the other with a ball diameter plus `clearance` between the slabs; the ramps are part of the track. | Head tilts the view; keys push the ball; the tilt does not move the ball. | — |
| 4 | Grid maze. | Head and keys tilt the view and the slope. | — |

Subtitles appear centered, inverted against what lies beneath them (`mix-blend-mode: difference`). Each line fades in over `subtitles.fadeTime`, holds for its duration, fades out, then waits `subtitles.gap` before the next.

## Music

`wading.mp3` loops as the background music from the moment level 1's first subtitle starts fading in. It keeps playing across screen changes, and later visits to level 1 do not restart it. If the browser blocks autoplay, it starts on the first key press, click or tap.

## Controls

A level's `controls` sets the control scheme; subtitle cues can change it mid-level.

| Key | Values | Effect |
|---|---|---|
| `parallax` | boolean | The view tilts with the tilt vector. Head tracking (and the camera permission request) starts the first time it is enabled. |
| `slope` | boolean | The tilt vector slopes the world, rolling the ball. |
| `keys` | `'tilt'` | WASD / arrow keys add an eased tilt (`control.keyboardTilt`) to the tilt vector. |
| | `'force'` | WASD / arrow keys accelerate the ball directly at `control.keyForce` in the key's screen direction. |
| | `'none'` | Keys have no effect. |

On touch devices (`(hover: none) and (pointer: coarse)`), a hidden joystick feeds the same input as the keys: touching anywhere on the game sets its origin and the drag offset, scaled by `control.joystickRadius` and clamped to length 1, is the input vector. The joystick ignores touches while `keys` is `'none'` (level 4). The idle hint reads "Drag anywhere to move the ball".

The tilt vector (unit disc) is the head offset (while `parallax` is on) plus the keyboard tilt (with `keys: 'tilt'`). Omitted keys default to `{ parallax: true, slope: true, keys: 'tilt' }`.

The camera looks straight down through an oblique (sheared) orthographic projection: the anchor plane stays fixed on screen and other depths shift by up to `tan(camera.maxTiltDeg)` per unit of height above it, per axis. With `slope`, the ball, while on the platform, accelerates at `gravity · sin(tilt angle − deadZone) · tiltForce` away from the camera's horizontal offset (toward it with `control.invertForce`), as if the world were tilted so the camera looks straight down.

The goal hole is a cylindrical cutout in the platform (`holeRadius`, `holeDepth`) with a white floor. The ball tips over its rim, collides with its wall, and scores on touching the floor; a fast ball can roll over it. Once the ball is entirely below the platform (outside the hole), its horizontal velocity decays at `game.fallHorizontalDrag`, its fall speed is capped at `game.fallTerminalSpeed`, and it shrinks to nothing over `game.fallShrinkTime`. The ground plane is a backdrop drawn without depth writes, so it never hides the falling ball.

When the controlled ball falls below `terrain.groundDepth` (or finishes shrinking first), a new ball is dropped onto the start point from `game.dropAboveCamera` above the camera and takes control immediately; it lands with `physics.restitution` bounces. The fallen ball keeps falling and shrinking until its shrink completes, then is removed.

## Shadows

The sun casts shadows from the ball and the hole wall and floor onto the platform and the hole. The ground plane receives no shadows. The `plain` texture receives them through its Lambert shading; the unlit `dots` texture receives them through a shadow-only overlay of opacity `lighting.shadowOpacity`.

## Debug panel

Open with `?debug` in the URL (e.g. `http://localhost:5173/?debug`) or toggle with the backquote key. Every value in `src/game/config.json` is editable live.

| Action | Effect |
|---|---|
| level | Restarts the game at the selected level. The panel stays open across the switch. |
| save | Dev server: writes current values to `src/game/config.json`. Production build: downloads `config.json`. |
| revert to saved | Restores the last saved values. |
| respawn ball | Resets the ball to the start. |
| head → calibrate center | Sets `neutralX` / `neutralY` to the current face position. |

Dev-server endpoint: `POST /__perspective/config` with a JSON object body → `204` and the file is rewritten; invalid JSON → `400`; other methods → `405`. Changes to the file do not trigger a page reload.

### Parameters (`src/game/config.json`)

| Group | Key | Meaning |
|---|---|---|
| physics | `gravity` | Gravity (units/s²); scales slope force, rolling friction and fall speed. |
| | `rollingFriction` | Rolling friction coefficient (× gravity). |
| | `linearDrag` | Speed-proportional drag on the platform (1/s). |
| | `restitution` | Bounce off platform edges and sides, 0–1. |
| | `ballRadius` | Ball radius. |
| | `holeRadius` | Hole radius. |
| | `holeDepth` | Depth of the hole floor below the platform top. |
| control | `tiltForce` | Multiplier on the slope acceleration. |
| | `deadZoneDeg` | Tilt angle below which no slope force applies. |
| | `invertForce` | Ball rolls toward the camera offset instead of away from it. |
| | `keyboardTilt` | Tilt added by a held key, as a fraction of full tilt. |
| | `keyboardEase` | Easing rate of the keyboard tilt (1/s). |
| | `keyForce` | Ball acceleration from a held key with `keys: 'force'` (units/s²). |
| | `joystickRadius` | Touch joystick drag distance (CSS px) for full input. |
| terrain | `groundDepth` | Distance from the platform top down to the ground plane. |
| | `slabThickness` | Platform thickness. |
| | `texture` | `dots`: unlit world-space dot grid. `plain`: solid `plainColor` with Lambert shading from the ambient and sun lights. |
| | `plainColor` | Surface color for the `plain` texture (hex). |
| | `dotSpacing` | Distance between dots. |
| | `dotRadius` | Dot radius. |
| camera | `maxTiltDeg` | Tilt at full offset, per axis. |
| | `viewMargin` | View size relative to the level bounds. |
| | `pivotDepth` | Depth of the screen-fixed anchor plane below the platform top, as a fraction of `groundDepth`. |
| head | `gain` | Head offset per unit of normalized face displacement. |
| | `neutralX`, `neutralY` | Face position (normalized image coordinates) mapped to zero tilt. Overwritten by the first detected face position. |
| | `smoothing` | Easing rate toward the tracked offset (1/s). |
| | `invertX`, `invertY` | Flip head tilt direction per axis. |
| lighting | `ambient`, `sun` | Light intensities; light the ball, and the terrain when `texture` is `plain`. |
| | `sunAzimuthDeg`, `sunElevationDeg` | Sun direction: azimuth in the ground plane from +x toward +z, elevation above the horizon. |
| | `shadows` | Enables sun shadows. |
| | `shadowOpacity` | Shadow darkness on the `dots` texture, 0–1. |
| | `shadowRadius` | Shadow edge blur (PCF radius). |
| game | `respawnDelay` | Seconds after scoring before respawn. |
| | `fallShrinkTime` | Seconds for a fallen ball to shrink to nothing. |
| | `fallTerminalSpeed` | Maximum fall speed of a fallen ball. |
| | `fallHorizontalDrag` | Exponential damping of a fallen ball's horizontal velocity (1/s). |
| | `dropAboveCamera` | Height above the camera from which a replacement ball is dropped. |
| | `revealTime` | Fade-in time of a revealed ball or hole (s). |
| | `levelFadeTime` | Duration of each half of the white fade between levels (s). |
| subtitles | `fadeTime` | Fade-in and fade-out time of each line (s). |
| | `gap` | Pause after a line fades out before the next starts (s). |
| props | `density` | Prop mass per unit area. |
| | `ballMass` | Ball mass in prop collisions. |
| | `friction` | Prop sliding friction coefficient (× gravity). |
| | `angularDrag` | Exponential damping of prop spin (1/s). |
| | `restitution` | Bounce in prop collisions and off the screen edges, 0–1. |

## Structure

| File | Contents |
|---|---|
| `src/App.jsx` | Intro, level sequence, ending, results; white fade between screens; level times and speedrun mode; `?level=N` start. |
| `src/Intro.jsx` | Intro screen; props `delay` (s before the 2 s hold starts), `onComplete()` (fires after the hold). |
| `src/Ending.jsx` | Ending screen; props `delay` (s before the first item fades in), `onReplay()`, `onComplete()` (ball scored in the hidden hole), `levelIndex`, `onSelectLevel(index)`. Exports `TextButton`, `serif`, `small`. |
| `src/Results.jsx` | Results page; props `times` (ms per level index), `onSpeedrun()`, `onReplay()`, `onReturn()`. |
| `src/SpeedrunTimer.jsx` | Top-right timer; prop `getElapsed()` → ms. |
| `src/time.js` | `formatTime(ms)` → `mm:ss:mmm`. |
| `src/game/Game.jsx` | React component; mounts the engine for `level` and `onComplete` props. |
| `src/game/props.js` | `createProps()` → `{ bodies, add({ x, z, hx, hz, ...data }), setBounds(width, depth), step(dt, ballState) }`. Rigid boxes in the ground plane: friction, box–box (separating axis) and ball–box impulses, edge confinement. |
| `src/game/engine.js` | `startGame(container, level, { onComplete?, onStep?, onFrame? })` → disposer. `onStep(dt, ballState)` runs after each fixed step; `onFrame({ platform, toScreen(x, y, z), reveal(name), placeBlock(x, z, a) })` runs each frame after the camera is placed, `toScreen` giving container pixels, `reveal` fading in `'ball'` or `'hole'` and `placeBlock` setting the block's center and angle. Scene, control scheme, tilt vector, orthographic camera rig, slope and key forces, fixed-step loop (120 Hz), respawn, subtitle events. `onComplete()` fires once after scoring; without it the ball respawns. |
| `src/game/subtitles.js` | `createSubtitles(container, { onCue })` → `{ play(lines), update(dt), dispose() }`. |
| `src/game/music.js` | `playMusic(src)` loops `src` as the background music; calls after the first have no effect. |
| `src/game/config.json` | Saved tuning parameters. |
| `src/game/config.js` | Live `config` object, `saveConfig()`, `persistedConfig`. |
| `src/game/debugGui.js` | lil-gui debug panel. |
| `src/game/levels.js` | `levels` and `buildPlatform(def, env)`. |
| `src/game/terrain.js` | Floating platform and ground plane geometry; world-space dot shader. |
| `src/game/physics.js` | `createBall(getPlatform)` → `{ state, reset(y?), step(dt, accel) }`; `reset(y)` places the ball at rest above the start point at height `y`. Control acceleration, friction, sphere-vs-platform collisions, free fall, hole rim/wall/floor collisions. `state.sunk` is `'goal'`, `'fell'` or `null`. |
| `src/game/input.js` | `createInput(sources)` and the keyboard source. |
| `src/game/headTracker.js` | `createHeadTracker()` → `{ offset: {x, y}, face, update(dt), dispose() }`, offsets in [-1, 1]. |

### Level definitions

```js
{
  name: 'Level 1',
  platform: { type: 'grid', cellSize: 2, layout: ['#####', '#S.H#', '#####'] },
  controls: { parallax: false, slope: false, keys: 'force' },
  hidden: ['ball', 'hole'],
  subtitles: {
    start: [{ text: 'Shown at level start.', duration: 3 }],
    firstFall: [{ text: 'Shown when the first replacement ball drops.', duration: 5, cue: { delay: 1, controls: { parallax: true } } }],
  },
}
```

`backdrop: 'white'` (optional) renders a white background and an unlit white platform that receives shadows through the shadow-only overlay, with no ground plane.

`block` (optional) `{ half, height, shade }` adds an unlit white box, `2 · half` wide and deep and `height` tall, standing on the platform with its +x face colored `shade`. It casts no shadow and has no physics of its own; it sits on the hole until `view.placeBlock` moves it.

`cues` (optional) lists cues `{ at, controls?, reveal?, music? }` fired `at` seconds after the level starts.

`name` labels the level on the results page.

`hidden` lists objects (`'ball'`, `'hole'`) that start at opacity 0. `subtitles` lines are `{ text, duration, cue? }`. A `cue` fires `delay` seconds (default 0) after its line has fully faded in, or after its fade-in starts with `from: 'start'`. It applies its `controls` starts fading in its `reveal` object (`'ball'` or `'hole'`) and passes its `music` (audio URL) to `playMusic`. Event lines queue behind any line still playing.

The ball's shadow fades with it through a dithered (`alphaHash`) shadow-depth material. A hidden hole is covered by a platform-textured disc whose opacity falls as the hole is revealed.

Platform types (centered on the origin; flat types have their top at y = 0):

| `type` | Fields | Shape |
|---|---|---|
| `figure8` | `size`, `clearance`, `flat`, `thickness?` | Lemniscate track of half-width `size`, `2 · ballRadius` wide, `thickness` thick (default `terrain.slabThickness`). Start on the left end, hole on the right end in a pad of radius `holeRadius + 0.35`. Height is `±(thickness + 2 · ballRadius + clearance) / 2 · smoothstep((|sin t| − flat) / (1 − flat))`: 0 near both ends, highest and lowest at the crossing. |
| `grid` | `cellSize`, `layout` | Square cells: `#` empty, `.` platform, `S` start, `H` hole. Cells outside the layout are empty. |
| `viewport` | `height`, `start: [u, v]`, `hole?: [u, v]` | Rectangle `height` tall that exactly fills the view, rebuilt on resize. `u`, `v` are fractions of width (left → right) and height (top → bottom). Without `hole` there is no goal. |
| `ring` | `radius`, `start`, `hole` | Ring with centerline `radius` and width `4 · ballRadius`. `start` and `hole` are degrees on the centerline from screen-right toward screen-down. |

`buildPlatform(def, { aspect, ballRadius, holeRadius, slabThickness })` returns a platform with:

| Member | Meaning |
|---|---|
| `width`, `depth` | Horizontal bounds. |
| `start`, `hole` | `{ x, z }`; the hole's top is at y = 0. `hole` is `null` on a platform without a goal. |
| `thickness`, `bottom` | Slab thickness; lowest slab y (a ball fully below it is falling off). |
| `surfaceAt(x, z, maxTop)` | Highest surface top at or below `maxTop` at (x, z), as `{ h, gx, gz }` (height and its gradient), or `null`. |
| `forEachClosest(pos, visit(x, y, z))` | Closest slab points to `pos`, for sphere collisions. |
| `kind` | Geometry builder: `grid`, `outline` or `path`. |
| `fill` | `true`: the view is framed to the platform exactly. |

While supported, the ball sits on `surfaceAt` with a step-up tolerance of half its radius, so on overlapping strands it stays on the one it is rolling on. It accelerates by the control force plus `−gravity · ∇h / (1 + |∇h|²)` along slopes.

### Input sources

`createInput(sources)` sums each source's `read(out)` contribution into `out = { x, z }` (x screen-right, z screen-down) and clamps the result to length 1. A source implements `read(out)` and `dispose()`. The engine converts this vector into keyboard tilt.

# perspective

A maze game in a pitch-black world. Roll the white ball along a floating platform into the white hole without falling off. The top-down orthographic view looks flat: the platform and the ground far below share the same dot grid. Head movement, tracked through the webcam or front camera, tilts the view to reveal the platform through parallax, and the same tilt slopes the world so the ball rolls.

## Running

```sh
npm install
npm run dev          # http://localhost:5173
npm run dev:mobile   # LAN, self-signed HTTPS (camera access on phones requires HTTPS)
npm run build
```

Head tracking loads the MediaPipe BlazeFace model from `storage.googleapis.com` at startup and needs camera permission.

## Controls

A single tilt vector (unit disc) drives both the camera and the ball:

- Head movement sets the tilt directly.
- WASD / arrow keys add an eased tilt (`control.keyboardTilt`) that rolls the ball in the key's direction.

The camera looks straight down through an oblique (sheared) orthographic projection: the anchor plane stays fixed on screen and other depths shift by up to `tan(camera.maxTiltDeg)` per unit of height above it, per axis. The ball, while on the platform, accelerates at `gravity · sin(tilt angle − deadZone) · tiltForce` away from the camera's horizontal offset (toward it with `control.invertForce`), as if the world were tilted so the camera looks straight down.

The goal hole is a cylindrical cutout in the platform (`holeRadius`, `holeDepth`) with a white floor. The ball tips over its rim, collides with its wall, and scores on touching the floor; a fast ball can roll over it. Once the ball is entirely below the platform (outside the hole), its horizontal velocity decays at `game.fallHorizontalDrag`, its fall speed is capped at `game.fallTerminalSpeed`, and it shrinks to nothing over `game.fallShrinkTime`. The ground plane is a backdrop drawn without depth writes, so it never hides the falling ball.

When the controlled ball falls below `terrain.groundDepth` (or finishes shrinking first), a new ball is dropped onto the start cell from `game.dropAboveCamera` above the camera and takes control immediately; it lands with `physics.restitution` bounces. The fallen ball keeps falling and shrinking until its shrink completes, then is removed. After scoring, the ball respawns resting on the start cell `respawnDelay` seconds after touching the hole floor.

## Shadows

The sun casts shadows from the ball and the hole wall and floor onto the platform and the hole. The ground plane receives no shadows. The `plain` texture receives them through its Lambert shading; the unlit `dots` texture receives them through a shadow-only overlay of opacity `lighting.shadowOpacity`.

## Debug panel

Open with `?debug` in the URL (e.g. `http://localhost:5173/?debug`) or toggle with the backquote key. Every value in `src/game/config.json` is editable live.

| Action | Effect |
|---|---|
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

## Structure

| File | Contents |
|---|---|
| `src/game/Game.jsx` | React component; mounts the engine for a `level` prop. |
| `src/game/engine.js` | `startGame(container, level)` → disposer. Scene, tilt vector, orthographic camera rig, slope force, fixed-step loop (120 Hz), respawn. |
| `src/game/config.json` | Saved tuning parameters. |
| `src/game/config.js` | Live `config` object, `saveConfig()`, `persistedConfig`. |
| `src/game/debugGui.js` | lil-gui debug panel. |
| `src/game/levels.js` | Level definitions and `parseLevel(level)`. |
| `src/game/terrain.js` | Floating platform and ground plane geometry; world-space dot shader. |
| `src/game/physics.js` | `createBall(grid)` → `{ state, reset(y?), step(dt, accel) }`; `reset(y)` places the ball at rest above the start cell at height `y`. Slope acceleration, friction, sphere-vs-platform collisions, free fall, hole rim/wall/floor collisions. `state.sunk` is `'goal'`, `'fell'` or `null`. |
| `src/game/input.js` | `createInput(sources)` and the keyboard source. |
| `src/game/headTracker.js` | `createHeadTracker()` → `{ offset: {x, y}, face, update(dt), dispose() }`, offsets in [-1, 1]. |

### Levels

```js
{
  cellSize: 2,      // world units per grid cell
  layout: [         // '#' empty, '.' platform, 'S' start, 'H' hole
    '#####',
    '#S.H#',
    '#####',
  ],
}
```

The platform top is at y = 0. Cells outside the layout are empty.

### Input sources

`createInput(sources)` sums each source's `read(out)` contribution into `out = { x, z }` (x screen-right, z screen-down) and clamps the result to length 1. A source implements `read(out)` and `dispose()`. The engine converts this vector into keyboard tilt.

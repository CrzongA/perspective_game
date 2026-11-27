# perspective

A maze game in a pitch-black world. Roll the white ball into the white hole. The top-down orthographic view looks flat; head movement, tracked through the webcam or front camera, tilts the camera to reveal the maze through parallax.

## Running

```sh
npm install
npm run dev          # http://localhost:5173
npm run dev:mobile   # LAN, self-signed HTTPS (camera access on phones requires HTTPS)
npm run build
```

Head tracking loads the MediaPipe BlazeFace model from `storage.googleapis.com` at startup and needs camera permission.

## Controls

- WASD / arrow keys: push the ball.
- Head movement: tilt the camera (up to `camera.maxTiltDeg` per axis).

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
| physics | `gravity` | Gravity (units/s²); scales rolling friction and fall speed. |
| | `pushAccel` | Acceleration from full input. |
| | `rollingFriction` | Rolling friction coefficient (× gravity). |
| | `linearDrag` | Speed-proportional drag (1/s). |
| | `restitution` | Wall bounce, 0–1. |
| | `ballRadius` | Ball radius. |
| | `holeRadius` | Hole radius. |
| | `holeCapture` | Fraction of `holeRadius` within which the ball falls in. |
| terrain | `wallHeight` | Trench depth. |
| | `dotSpacing` | Distance between dots. |
| | `dotRadius` | Dot radius. |
| camera | `maxTiltDeg` | Tilt at full head offset, per axis. |
| | `viewMargin` | View size relative to the level bounds. |
| | `pivotHeight` | Tilt pivot height as a fraction of `wallHeight`. |
| head | `gain` | Head offset per unit of normalized face displacement. |
| | `neutralX`, `neutralY` | Face position (normalized image coordinates) mapped to zero tilt. |
| | `smoothing` | Easing rate toward the tracked offset (1/s). |
| | `invertX`, `invertY` | Flip tilt direction per axis. |
| lighting | `ambient`, `sun` | Ball light intensities. |
| game | `respawnDelay` | Seconds after sinking before respawn. |

## Structure

| File | Contents |
|---|---|
| `src/game/Game.jsx` | React component; mounts the engine for a `level` prop. |
| `src/game/engine.js` | `startGame(container, level)` → disposer. Scene, orthographic camera rig, fixed-step loop (120 Hz), respawn. |
| `src/game/config.json` | Saved tuning parameters. |
| `src/game/config.js` | Live `config` object, `saveConfig()`, `persistedConfig`. |
| `src/game/debugGui.js` | lil-gui debug panel. |
| `src/game/levels.js` | Level definitions and `parseLevel(level, wallHeight)`. |
| `src/game/terrain.js` | Trench terrain geometry and the world-space dot shader. |
| `src/game/physics.js` | Ball simulation: push force, rolling friction, drag, wall collisions, gravity in the hole. |
| `src/game/input.js` | `createInput(sources)` and the keyboard source. |
| `src/game/headTracker.js` | `createHeadTracker()` → `{ offset: {x, y}, update(dt), dispose() }`, offsets in [-1, 1]. |

### Levels

```js
{
  cellSize: 2,      // world units per grid cell
  layout: [         // '#' solid, '.' floor, 'S' start, 'H' hole
    '#####',
    '#S.H#',
    '#####',
  ],
}
```

Cells outside the layout are solid; the terrain continues as a flat plateau at wall height.

### Input sources

`createInput(sources)` sums each source's `read(out)` contribution into `out = { x, z }` (x screen-right, z screen-down) and clamps the result to length 1. A source implements `read(out)` and `dispose()`.

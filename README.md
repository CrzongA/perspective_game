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
- Head movement: tilt the camera (up to 34° per axis).

## Structure

| File | Contents |
|---|---|
| `src/game/Game.jsx` | React component; mounts the engine for a `level` prop. |
| `src/game/engine.js` | `startGame(container, level)` → disposer. Scene, orthographic camera rig, fixed-step loop (120 Hz), respawn. |
| `src/game/levels.js` | Level definitions and `parseLevel(level)`. |
| `src/game/terrain.js` | Trench terrain geometry and the world-space dot shader. |
| `src/game/physics.js` | Ball simulation: push force, rolling friction, drag, wall collisions, gravity in the hole. |
| `src/game/input.js` | `createInput(sources)` and the keyboard source. |
| `src/game/headTracker.js` | `createHeadTracker()` → `{ offset: {x, y}, update(dt), dispose() }`, offsets in [-1, 1]. |

### Levels

```js
{
  cellSize: 2,      // world units per grid cell
  wallHeight: 2,    // depth of the carved trench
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

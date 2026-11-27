import { config } from './config.js';

const P = config.physics;
const T = config.terrain;

/**
 * Ball simulation on a floating platform (top at y = 0): slope force while supported,
 * free fall with sphere-vs-slab collisions off the edges, and a cylindrical goal hole
 * (rim, wall and floor at y = -holeDepth).
 * `state.sunk` is 'goal' once the ball touches the hole floor, 'fell' once its fall-off shrink completes, else null.
 * `state.fallTime` counts seconds since the ball dropped fully below the platform outside the hole (null before);
 * `state.scale` (1 → 0 over `game.fallShrinkTime`) is the render scale for that fall.
 */
export function createBall(grid) {
  const state = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    sunk: null,
    fallTime: null,
    scale: 1,
  };
  const holeCell = grid.cellAt(grid.hole.x, grid.hole.z);

  /** Places the ball at rest above the start cell, with its center at height `y` (default: resting on the platform). */
  const reset = (y = P.ballRadius) => {
    state.pos.x = grid.start.x;
    state.pos.y = y;
    state.pos.z = grid.start.z;
    state.vel.x = state.vel.y = state.vel.z = 0;
    state.sunk = null;
    state.fallTime = null;
    state.scale = 1;
  };

  /** Horizontal distance from the ball center to the hole axis. */
  const holeOffset = () => Math.hypot(state.pos.x - grid.hole.x, state.pos.z - grid.hole.z);

  const overSolidTop = () => {
    const { r, c } = grid.cellAt(state.pos.x, state.pos.z);
    return grid.isWalkable(r, c) && holeOffset() >= P.holeRadius;
  };

  const isSupported = () =>
    overSolidTop() &&
    state.vel.y <= 0 &&
    state.pos.y > P.ballRadius * 0.5 &&
    state.pos.y <= P.ballRadius + 1e-4;

  /** Bounce speed below which a landing comes to rest. */
  const LANDING_REST_SPEED = 2;

  /** Moves the ball by `depth` along unit normal n and reflects the inward velocity. */
  const resolve = (nx, ny, nz, depth) => {
    const { pos, vel } = state;
    pos.x += nx * depth;
    pos.y += ny * depth;
    pos.z += nz * depth;
    const vn = vel.x * nx + vel.y * ny + vel.z * nz;
    if (vn < 0) {
      const j = (1 + P.restitution) * vn;
      vel.x -= j * nx;
      vel.y -= j * ny;
      vel.z -= j * nz;
    }
  };

  /** Sphere vs platform cell boxes; the hole cell is skipped while the ball is inside the hole cylinder. */
  const collideSlab = () => {
    const { pos } = state;
    const radius = P.ballRadius;
    const s = grid.cellSize;
    const insideHole = holeOffset() < P.holeRadius;
    const { r: cr, c: cc } = grid.cellAt(pos.x, pos.z);

    for (let r = cr - 1; r <= cr + 1; r++) {
      for (let c = cc - 1; c <= cc + 1; c++) {
        if (!grid.isWalkable(r, c)) continue;
        if (insideHole && r === holeCell.r && c === holeCell.c) continue;
        const x0 = grid.originX + c * s;
        const z0 = grid.originZ + r * s;
        const nx = Math.min(Math.max(pos.x, x0), x0 + s);
        const ny = Math.min(Math.max(pos.y, -T.slabThickness), 0);
        const nz = Math.min(Math.max(pos.z, z0), z0 + s);
        const dx = pos.x - nx;
        const dy = pos.y - ny;
        const dz = pos.z - nz;
        const d = Math.hypot(dx, dy, dz);
        if (d >= radius || d < 1e-6) continue;
        resolve(dx / d, dy / d, dz / d, radius - d);
      }
    }
  };

  /** Sphere vs the hole rim edge, inner wall and floor. */
  const collideHole = (dt) => {
    const { pos, vel } = state;
    const radius = P.ballRadius;
    const R = P.holeRadius;
    const hx = pos.x - grid.hole.x;
    const hz = pos.z - grid.hole.z;
    const off = Math.hypot(hx, hz);
    if (off >= R) return;
    const ux = off > 1e-6 ? hx / off : 1;
    const uz = off > 1e-6 ? hz / off : 0;

    if (pos.y >= 0) {
      const rx = pos.x - (grid.hole.x + ux * R);
      const ry = pos.y;
      const rz = pos.z - (grid.hole.z + uz * R);
      const d = Math.hypot(rx, ry, rz);
      if (d < radius && d > 1e-6) resolve(rx / d, ry / d, rz / d, radius - d);
    } else if (off > R - radius) {
      resolve(-ux, 0, -uz, off - (R - radius));
    }

    const floorY = -P.holeDepth + radius;
    if (pos.y < floorY) {
      pos.y = floorY;
      vel.y = vel.y < -1 ? -vel.y * P.restitution : 0;
      const damp = Math.exp(-4 * dt);
      vel.x *= damp;
      vel.z *= damp;
      state.sunk = 'goal';
    }
  };

  const applyFriction = (dt) => {
    const { vel } = state;
    const speed = Math.hypot(vel.x, vel.z);
    if (speed === 0) return;
    const decel = P.rollingFriction * P.gravity * dt + P.linearDrag * speed * dt;
    const k = Math.max(0, speed - decel) / speed;
    vel.x *= k;
    vel.z *= k;
  };

  const stepSupported = (dt, accel) => {
    const { pos, vel } = state;
    vel.x += accel.x * dt;
    vel.z += accel.z * dt;
    vel.y = 0;
    applyFriction(dt);
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    pos.y = P.ballRadius;
  };

  const stepFree = (dt) => {
    const { pos, vel } = state;
    const prevY = pos.y;
    vel.y -= P.gravity * dt;
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    pos.z += vel.z * dt;

    if (prevY >= P.ballRadius && pos.y < P.ballRadius && overSolidTop()) {
      pos.y = P.ballRadius;
      vel.y = vel.y < -LANDING_REST_SPEED ? -vel.y * P.restitution : 0;
    }

    collideSlab();
    collideHole(dt);

    if (overSolidTop() && pos.y > P.ballRadius * 0.5 && pos.y < P.ballRadius) {
      pos.y = P.ballRadius;
      vel.y = 0;
    }

    if (state.fallTime === null && pos.y + P.ballRadius < -T.slabThickness && holeOffset() >= P.holeRadius) {
      state.fallTime = 0;
    }
    if (state.fallTime !== null) stepFallingOff(dt);
  };

  /** Damps horizontal velocity, caps the fall speed and shrinks the ball toward zero over `fallShrinkTime`. */
  const stepFallingOff = (dt) => {
    const G = config.game;
    const damp = Math.exp(-G.fallHorizontalDrag * dt);
    state.vel.x *= damp;
    state.vel.z *= damp;
    state.vel.y = Math.max(state.vel.y, -G.fallTerminalSpeed);
    state.fallTime += dt;
    const t = G.fallShrinkTime > 0 ? Math.min(1, state.fallTime / G.fallShrinkTime) : 1;
    state.scale = (1 - t) * (1 - t);
    if (t >= 1) state.sunk = 'fell';
  };

  reset();

  return {
    state,
    reset,
    /** Advances by `dt`; `accel` ({ x, z }) is the slope acceleration applied while on the platform. */
    step(dt, accel) {
      if (state.sunk === 'fell') return;
      if (isSupported()) stepSupported(dt, accel);
      else stepFree(dt);
    },
  };
}

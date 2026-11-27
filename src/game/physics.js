import { config } from './config.js';

const P = config.physics;
const T = config.terrain;

/**
 * Ball simulation on a floating platform (top at y = 0): slope force while supported,
 * free fall with sphere-vs-slab collisions off the edges, capture by the goal hole.
 * `state.sunk` is 'goal' after dropping into the hole, 'fell' after falling past the ground, else null.
 */
export function createBall(grid) {
  const state = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    inHole: false,
    sunk: null,
  };

  const reset = () => {
    state.pos.x = grid.start.x;
    state.pos.y = P.ballRadius;
    state.pos.z = grid.start.z;
    state.vel.x = state.vel.y = state.vel.z = 0;
    state.inHole = false;
    state.sunk = null;
  };

  const overHoleCapture = () => {
    const hx = state.pos.x - grid.hole.x;
    const hz = state.pos.z - grid.hole.z;
    const capture = P.holeRadius * P.holeCapture;
    return hx * hx + hz * hz < capture * capture;
  };

  const isSupported = () => {
    const { pos } = state;
    const { r, c } = grid.cellAt(pos.x, pos.z);
    return grid.isWalkable(r, c) && pos.y > P.ballRadius * 0.5 && pos.y <= P.ballRadius + 1e-4;
  };

  /** Pushes the sphere out of nearby platform cell boxes and reflects its velocity. */
  const collideSlab = () => {
    const { pos, vel } = state;
    const radius = P.ballRadius;
    const s = grid.cellSize;
    const yTop = 0;
    const yBottom = -T.slabThickness;
    const { r: cr, c: cc } = grid.cellAt(pos.x, pos.z);

    for (let r = cr - 1; r <= cr + 1; r++) {
      for (let c = cc - 1; c <= cc + 1; c++) {
        if (!grid.isWalkable(r, c)) continue;
        const x0 = grid.originX + c * s;
        const z0 = grid.originZ + r * s;
        const nx = Math.min(Math.max(pos.x, x0), x0 + s);
        const ny = Math.min(Math.max(pos.y, yBottom), yTop);
        const nz = Math.min(Math.max(pos.z, z0), z0 + s);
        let dx = pos.x - nx;
        let dy = pos.y - ny;
        let dz = pos.z - nz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= radius * radius) continue;

        const d = Math.sqrt(d2);
        if (d < 1e-6) continue;
        dx /= d;
        dy /= d;
        dz /= d;
        const push = radius - d;
        pos.x += dx * push;
        pos.y += dy * push;
        pos.z += dz * push;

        const vn = vel.x * dx + vel.y * dy + vel.z * dz;
        if (vn < 0) {
          const j = (1 + P.restitution) * vn;
          vel.x -= j * dx;
          vel.y -= j * dy;
          vel.z -= j * dz;
        }
      }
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

  const stepFree = (dt, accel) => {
    const { pos, vel } = state;

    if (isSupported()) {
      vel.x += accel.x * dt;
      vel.z += accel.z * dt;
      vel.y = 0;
      applyFriction(dt);
      pos.x += vel.x * dt;
      pos.z += vel.z * dt;
      pos.y = P.ballRadius;
      if (overHoleCapture()) state.inHole = true;
      return;
    }

    vel.y -= P.gravity * dt;
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    pos.z += vel.z * dt;
    collideSlab();

    const { r, c } = grid.cellAt(pos.x, pos.z);
    if (grid.isWalkable(r, c) && pos.y > P.ballRadius * 0.5 && pos.y < P.ballRadius) {
      pos.y = P.ballRadius;
      vel.y = 0;
    }

    if (pos.y < -T.groundDepth - P.ballRadius * 2) state.sunk = 'fell';
  };

  const stepHole = (dt) => {
    const { pos, vel } = state;
    vel.y -= P.gravity * dt;
    pos.y += vel.y * dt;

    const damp = Math.exp(-6 * dt);
    vel.x *= damp;
    vel.z *= damp;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;

    const maxOffset = Math.max(0, P.holeRadius - P.ballRadius);
    const hx = pos.x - grid.hole.x;
    const hz = pos.z - grid.hole.z;
    const off = Math.hypot(hx, hz);
    if (off > maxOffset && off > 0) {
      pos.x = grid.hole.x + (hx / off) * maxOffset;
      pos.z = grid.hole.z + (hz / off) * maxOffset;
    }

    if (pos.y < -P.ballRadius * 1.05) state.sunk = 'goal';
  };

  reset();

  return {
    state,
    reset,
    /** Advances by `dt`; `accel` ({ x, z }) is the slope acceleration applied while on the platform. */
    step(dt, accel) {
      if (state.sunk) return;
      if (state.inHole) stepHole(dt);
      else stepFree(dt, accel);
    },
  };
}

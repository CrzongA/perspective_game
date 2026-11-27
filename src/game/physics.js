import { config } from './config.js';

const P = config.physics;

/** Ball simulation on a parsed level grid: push force, friction, wall collisions, gravity in the hole. */
export function createBall(grid) {
  const state = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    phase: 'rolling',
    sunk: false,
  };

  const reset = () => {
    state.pos.x = grid.start.x;
    state.pos.y = P.ballRadius;
    state.pos.z = grid.start.z;
    state.vel.x = state.vel.y = state.vel.z = 0;
    state.phase = 'rolling';
    state.sunk = false;
  };

  const collideWalls = () => {
    const { pos, vel } = state;
    const radius = P.ballRadius;
    const s = grid.cellSize;
    const { r: cr, c: cc } = grid.cellAt(pos.x, pos.z);

    for (let r = cr - 1; r <= cr + 1; r++) {
      for (let c = cc - 1; c <= cc + 1; c++) {
        if (!grid.isSolid(r, c)) continue;
        const x0 = grid.originX + c * s;
        const z0 = grid.originZ + r * s;
        const nx = Math.min(Math.max(pos.x, x0), x0 + s);
        const nz = Math.min(Math.max(pos.z, z0), z0 + s);
        let dx = pos.x - nx;
        let dz = pos.z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;

        const d = Math.sqrt(d2);
        if (d < 1e-6) continue;
        dx /= d;
        dz /= d;
        pos.x += dx * (radius - d);
        pos.z += dz * (radius - d);

        const vn = vel.x * dx + vel.z * dz;
        if (vn < 0) {
          vel.x -= (1 + P.restitution) * vn * dx;
          vel.z -= (1 + P.restitution) * vn * dz;
        }
      }
    }
  };

  const stepRolling = (dt, input) => {
    const { pos, vel } = state;
    vel.x += input.x * P.pushAccel * dt;
    vel.z += input.z * P.pushAccel * dt;

    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 0) {
      const decel = P.rollingFriction * P.gravity * dt + P.linearDrag * speed * dt;
      const k = Math.max(0, speed - decel) / speed;
      vel.x *= k;
      vel.z *= k;
    }

    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    pos.y = P.ballRadius;
    collideWalls();

    const hx = pos.x - grid.hole.x;
    const hz = pos.z - grid.hole.z;
    const capture = P.holeRadius * P.holeCapture;
    if (hx * hx + hz * hz < capture * capture) {
      state.phase = 'falling';
      vel.y = 0;
    }
  };

  const stepFalling = (dt) => {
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

    if (pos.y < -grid.wallHeight * 4 - P.ballRadius * 2) state.sunk = true;
  };

  reset();

  return {
    state,
    reset,
    step(dt, input) {
      if (state.phase === 'rolling') stepRolling(dt, input);
      else stepFalling(dt);
    },
  };
}

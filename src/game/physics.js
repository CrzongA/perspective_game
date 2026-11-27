export const BALL_RADIUS = 0.5;
export const HOLE_RADIUS = 0.78;

const GRAVITY = 30;
const PUSH_ACCEL = 16;
const ROLLING_FRICTION = 0.06;
const LINEAR_DRAG = 0.45;
const RESTITUTION = 0.35;
const HOLE_CAPTURE_RADIUS = HOLE_RADIUS * 0.75;

/** Ball simulation on a parsed level grid: push force, friction, wall collisions, gravity in the hole. */
export function createBall(grid) {
  const state = {
    pos: { x: 0, y: BALL_RADIUS, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    phase: 'rolling',
    sunk: false,
  };

  const reset = () => {
    state.pos.x = grid.start.x;
    state.pos.y = BALL_RADIUS;
    state.pos.z = grid.start.z;
    state.vel.x = state.vel.y = state.vel.z = 0;
    state.phase = 'rolling';
    state.sunk = false;
  };

  const collideWalls = () => {
    const { pos, vel } = state;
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
        if (d2 >= BALL_RADIUS * BALL_RADIUS) continue;

        const d = Math.sqrt(d2);
        if (d < 1e-6) continue;
        dx /= d;
        dz /= d;
        pos.x += dx * (BALL_RADIUS - d);
        pos.z += dz * (BALL_RADIUS - d);

        const vn = vel.x * dx + vel.z * dz;
        if (vn < 0) {
          vel.x -= (1 + RESTITUTION) * vn * dx;
          vel.z -= (1 + RESTITUTION) * vn * dz;
        }
      }
    }
  };

  const stepRolling = (dt, input) => {
    const { pos, vel } = state;
    vel.x += input.x * PUSH_ACCEL * dt;
    vel.z += input.z * PUSH_ACCEL * dt;

    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 0) {
      const decel = ROLLING_FRICTION * GRAVITY * dt + LINEAR_DRAG * speed * dt;
      const k = Math.max(0, speed - decel) / speed;
      vel.x *= k;
      vel.z *= k;
    }

    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    collideWalls();

    const hx = pos.x - grid.hole.x;
    const hz = pos.z - grid.hole.z;
    if (hx * hx + hz * hz < HOLE_CAPTURE_RADIUS * HOLE_CAPTURE_RADIUS) {
      state.phase = 'falling';
      vel.y = 0;
    }
  };

  const stepFalling = (dt) => {
    const { pos, vel } = state;
    vel.y -= GRAVITY * dt;
    pos.y += vel.y * dt;

    const damp = Math.exp(-6 * dt);
    vel.x *= damp;
    vel.z *= damp;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;

    const maxOffset = HOLE_RADIUS - BALL_RADIUS;
    const hx = pos.x - grid.hole.x;
    const hz = pos.z - grid.hole.z;
    const off = Math.hypot(hx, hz);
    if (off > maxOffset) {
      pos.x = grid.hole.x + (hx / off) * maxOffset;
      pos.z = grid.hole.z + (hz / off) * maxOffset;
    }

    if (pos.y < -grid.wallHeight * 4) state.sunk = true;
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

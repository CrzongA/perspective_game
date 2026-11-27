import { config } from './config.js';

/** Overlap left unresolved between touching bodies, to keep contacts stable. */
const SLOP = 0.005;
/** Fraction of the remaining overlap resolved per step. */
const CORRECTION = 0.8;

const cross = (ax, az, bx, bz) => ax * bz - az * bx;

/** Unit local axes of a body: `ux` along its width, `uz` along its depth. */
const axes = (b) => {
  const c = Math.cos(b.a);
  const s = Math.sin(b.a);
  return { ux: [c, s], uz: [-s, c] };
};

/** Half extent of body `b` (with axes `ax`) projected on unit direction (nx, nz). */
const extent = (b, ax, nx, nz) =>
  b.hx * Math.abs(ax.ux[0] * nx + ax.ux[1] * nz) + b.hz * Math.abs(ax.uz[0] * nx + ax.uz[1] * nz);

/** Corner of body `b` furthest along (dx, dz). */
const support = (b, ax, dx, dz) => {
  const sx = Math.sign(ax.ux[0] * dx + ax.ux[1] * dz) || 1;
  const sz = Math.sign(ax.uz[0] * dx + ax.uz[1] * dz) || 1;
  return [
    b.x + ax.ux[0] * b.hx * sx + ax.uz[0] * b.hz * sz,
    b.z + ax.ux[1] * b.hx * sx + ax.uz[1] * b.hz * sz,
  ];
};

/**
 * Flat rectangular props lying on the platform, simulated in the ground plane (x, z) as rigid boxes.
 * They slide with friction, collide with each other and with the ball, and are kept inside `setBounds`.
 * Parameters are read from `config.props` at use time.
 */
export function createProps() {
  /** Bodies: center (x, z), angle `a` (radians, +x toward +z), half extents `hx`, `hz`, velocities `vx`, `vz`, `w`. */
  const bodies = [];
  let bounds = null;

  /** Impulse along unit normal n (from A to B) at contact (px, pz); `A` may be the ball (no rotation). */
  const collide = (A, B, nx, nz, px, pz, depth) => {
    const e = config.props.restitution;
    const rax = px - A.x;
    const raz = pz - A.z;
    const rbx = px - B.x;
    const rbz = pz - B.z;
    const vax = A.vx - (A.w ?? 0) * raz;
    const vaz = A.vz + (A.w ?? 0) * rax;
    const vbx = B.vx - B.w * rbz;
    const vbz = B.vz + B.w * rbx;
    const vn = (vbx - vax) * nx + (vbz - vaz) * nz;

    const ra = cross(rax, raz, nx, nz);
    const rb = cross(rbx, rbz, nx, nz);
    const ia = 1 / A.m;
    const ib = 1 / B.m;
    const ja = A.I ? (ra * ra) / A.I : 0;
    const jb = (rb * rb) / B.I;

    if (vn < 0) {
      const j = (-(1 + e) * vn) / (ia + ib + ja + jb);
      A.vx -= j * nx * ia;
      A.vz -= j * nz * ia;
      if (A.I) A.w -= (ra * j) / A.I;
      B.vx += j * nx * ib;
      B.vz += j * nz * ib;
      B.w += (rb * j) / B.I;
    }

    const fix = (Math.max(depth - SLOP, 0) * CORRECTION) / (ia + ib);
    A.x -= nx * fix * ia;
    A.z -= nz * fix * ia;
    B.x += nx * fix * ib;
    B.z += nz * fix * ib;
  };

  /** Separating-axis test between two bodies; resolves the contact on the axis of least overlap. */
  const collidePair = (A, B) => {
    const axA = axes(A);
    const axB = axes(B);
    const dx = B.x - A.x;
    const dz = B.z - A.z;
    const reach = Math.hypot(A.hx, A.hz) + Math.hypot(B.hx, B.hz);
    if (dx * dx + dz * dz >= reach * reach) return;
    let best = null;
    for (const [owner, [nx, nz]] of [
      [A, axA.ux], [A, axA.uz], [B, axB.ux], [B, axB.uz],
    ]) {
      const overlap = extent(A, axA, nx, nz) + extent(B, axB, nx, nz) - Math.abs(dx * nx + dz * nz);
      if (overlap <= 0) return;
      if (!best || overlap < best.overlap) {
        const s = dx * nx + dz * nz < 0 ? -1 : 1;
        best = { owner, nx: nx * s, nz: nz * s, overlap };
      }
    }
    const { owner, nx, nz, overlap } = best;
    const [px, pz] = owner === A ? support(B, axB, -nx, -nz) : support(A, axA, nx, nz);
    collide(A, B, nx, nz, px, pz, overlap);
  };

  /** Circle (the ball) against a body; the ball is pushed out and exchanges momentum with it. */
  const collideBall = (ball, r, B) => {
    const ax = axes(B);
    const dx = ball.x - B.x;
    const dz = ball.z - B.z;
    const lx = dx * ax.ux[0] + dz * ax.ux[1];
    const lz = dx * ax.uz[0] + dz * ax.uz[1];
    const cx = Math.max(-B.hx, Math.min(B.hx, lx));
    const cz = Math.max(-B.hz, Math.min(B.hz, lz));
    let nlx = lx - cx;
    let nlz = lz - cz;
    let dist = Math.hypot(nlx, nlz);
    let depth;
    if (dist > 1e-6) {
      if (dist >= r) return;
      depth = r - dist;
      nlx /= dist;
      nlz /= dist;
    } else {
      const px = B.hx - Math.abs(lx);
      const pz = B.hz - Math.abs(lz);
      if (px < pz) {
        nlx = Math.sign(lx) || 1;
        nlz = 0;
        depth = px + r;
      } else {
        nlx = 0;
        nlz = Math.sign(lz) || 1;
        depth = pz + r;
      }
      dist = 0;
    }
    // Normal from the ball toward the body, in world space.
    const nx = -(nlx * ax.ux[0] + nlz * ax.uz[0]);
    const nz = -(nlx * ax.ux[1] + nlz * ax.uz[1]);
    const px = B.x + cx * ax.ux[0] + cz * ax.uz[0];
    const pz = B.z + cx * ax.ux[1] + cz * ax.uz[1];
    collide(ball, B, nx, nz, px, pz, depth);
  };

  /** Keeps a body's bounding box inside `bounds`, reflecting its velocity off the edges. */
  const confine = (b) => {
    if (!bounds) return;
    const c = Math.abs(Math.cos(b.a));
    const s = Math.abs(Math.sin(b.a));
    const ex = b.hx * c + b.hz * s;
    const ez = b.hx * s + b.hz * c;
    const e = config.props.restitution;
    const limX = Math.max(0, bounds.hw - ex);
    const limZ = Math.max(0, bounds.hd - ez);
    if (Math.abs(b.x) > limX) {
      b.x = Math.sign(b.x) * limX;
      if (b.vx * b.x > 0) b.vx = -b.vx * e;
    }
    if (Math.abs(b.z) > limZ) {
      b.z = Math.sign(b.z) * limZ;
      if (b.vz * b.z > 0) b.vz = -b.vz * e;
    }
  };

  /** Sliding friction (`friction` × gravity deceleration) and exponential spin drag. */
  const integrate = (b, dt) => {
    const P = config.props;
    const speed = Math.hypot(b.vx, b.vz);
    if (speed > 0) {
      const k = Math.max(0, speed - P.friction * config.physics.gravity * dt) / speed;
      b.vx *= k;
      b.vz *= k;
    }
    b.w *= Math.exp(-P.angularDrag * dt);
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.a += b.w * dt;
  };

  /** Ball proxy for collisions: 2D position and velocity mirrored from the ball state. */
  const ballBody = { x: 0, z: 0, vx: 0, vz: 0, m: 1 };

  return {
    bodies,
    /** Adds a body with center (x, z) and half extents (hx, hz); `data` is kept on the body. Returns it. */
    add({ x, z, hx, hz, ...data }) {
      const m = Math.max(1e-3, config.props.density * 4 * hx * hz);
      const b = { ...data, x, z, hx, hz, a: 0, vx: 0, vz: 0, w: 0, m, I: (m * (hx * hx + hz * hz)) / 3 };
      bodies.push(b);
      return b;
    },
    /** Confines bodies to |x| <= width / 2, |z| <= depth / 2. */
    setBounds(width, depth) {
      bounds = { hw: width / 2, hd: depth / 2 };
    },
    /**
     * Advances bodies by `dt` and collides them with `ball` (the ball state: `pos`, `vel`), writing the
     * ball's pushed position and velocity back. The ball only collides while at platform height.
     */
    step(dt, ball) {
      for (const b of bodies) integrate(b, dt);
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) collidePair(bodies[i], bodies[j]);
      }

      const r = config.physics.ballRadius;
      if (ball && ball.pos.y > -r && ball.pos.y < 2 * r) {
        ballBody.x = ball.pos.x;
        ballBody.z = ball.pos.z;
        ballBody.vx = ball.vel.x;
        ballBody.vz = ball.vel.z;
        ballBody.m = config.props.ballMass;
        for (const b of bodies) collideBall(ballBody, r, b);
        ball.pos.x = ballBody.x;
        ball.pos.z = ballBody.z;
        ball.vel.x = ballBody.vx;
        ball.vel.z = ballBody.vz;
      }

      for (const b of bodies) confine(b);
    },
  };
}

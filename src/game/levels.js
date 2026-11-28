import wadingUrl from '../../wading.mp3';

/** Control scheme where WASD / arrow keys push the ball directly and the view stays fixed. */
const DIRECT = { parallax: false, slope: false, keys: 'force' };

/** Levels in play order. */
export const levels = [
  {
    name: 'Level 1',
    platform: { type: 'viewport', height: 14, start: [0.5, 0.75], hole: [0.5, 0.25] },
    controls: DIRECT,
    hidden: ['ball', 'hole'],
    subtitles: {
      start: [
        { text: 'Once, there was a ball.', duration: 3, cue: { from: 'start', reveal: 'ball', music: wadingUrl } },
        { text: 'Then, there was a hole.', duration: 5, cue: { from: 'start', reveal: 'hole' } },
      ],
    },
  },
  {
    name: 'Level 2',
    platform: { type: 'ring', radius: 6, start: 180, hole: 0 },
    controls: DIRECT,
    subtitles: {
      start: [{ text: 'Sometimes it seemed straightforward.', duration: 5 }],
      firstFall: [
        {
          text: "But maybe, you just had to see things differently.",
          duration: 5,
          cue: { delay: 1, controls: { parallax: true } },
        },
      ],
    },
  },
  {
    name: 'Level 3',
    platform: { type: 'figure8', size: 8, clearance: 0.4, flat: 0.35, thickness: 0.6 },
    controls: { parallax: true, slope: false, keys: 'force' },
    subtitles: {
      start: [{ text: 'It goes fast, it goes slow.', duration: 3 }],
      firstFall: [{ text: 'You just have to keep it under control.', duration: 3 }],
    },
  },
  {
    name: 'Level 4',
    /**
     * Grid layout legend:
     *   #  empty space
     *   .  platform
     *   S  ball start (platform)
     *   H  goal hole (platform)
     */
    platform: {
      type: 'grid',
      cellSize: 2,
      layout: [
        '###########',
        '#........S#',
        '#.#########',
        '#.........#',
        '#########.#',
        '#H........#',
        '###########',
      ],
    },
    controls: { parallax: true, slope: true, keys: 'none' },
    subtitles: {
      start: [
        { text: 'What if you are no longer in control?', duration: 3, wait: 2 },
        { text: 'You are always in control.', duration: 3 },
        { text: 'Steady as it goes.', duration: 2 },
      ],
    },
  },
];

const RING_SEGMENTS = 128;
const PATH_SEGMENTS = 512;
/** Platform margin around the hole on a path platform. */
const HOLE_RIM = 0.35;
/** Path length over which a path platform narrows from the hole pad back to its track width. */
const HOLE_TAPER = 1.5;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));

/**
 * Builds a platform (centered on the origin, hole top at y = 0) from a level's `platform` definition.
 * `env` is { aspect, ballRadius, holeRadius, slabThickness }.
 *
 * Every platform has `width`, `depth` (horizontal bounds), `start`, `hole` ({ x, z }), `thickness`, `bottom`
 * (lowest slab y), `surfaceAt(x, z, maxTop)` → { h, gx, gz } | null (highest top at or below `maxTop`, with its
 * height gradient) and `forEachClosest(pos, visit(x, y, z))` (closest slab points, for collisions).
 * `kind` selects the geometry builder: 'grid', 'outline' or 'path'.
 */
export function buildPlatform(def, env) {
  switch (def.type) {
    case 'grid':
      return flatSlab(gridPlatform(def), env.slabThickness);
    case 'viewport':
      return flatSlab(viewportPlatform(def, env.aspect), env.slabThickness);
    case 'ring':
      return flatSlab(ringPlatform(def, env.ballRadius), env.slabThickness);
    case 'figure8':
      return figureEightPlatform(def, env);
    default:
      throw new Error(`unknown platform type: ${def.type}`);
  }
}

const FLAT = Object.freeze({ h: 0, gx: 0, gz: 0 });

/** Slab interface for a flat shape (top at y = 0) from its `contains(x, z)` and `closest(pos, visit(x, z))`. */
function flatSlab({ contains, closest, ...shape }, thickness) {
  return {
    ...shape,
    thickness,
    bottom: -thickness,
    surfaceAt: (x, z, maxTop) => (maxTop >= 0 && contains(x, z) ? FLAT : null),
    forEachClosest(pos, visit) {
      closest(pos, (x, z) => visit(x, clamp(pos.y, -thickness, 0), z));
    },
  };
}

/** Platform made of square cells from a text layout. */
function gridPlatform({ cellSize, layout }) {
  const rows = layout.length;
  const cols = layout[0].length;
  const walkable = [];
  let start = null;
  let hole = null;

  for (let r = 0; r < rows; r++) {
    walkable.push([]);
    for (let c = 0; c < cols; c++) {
      const ch = layout[r][c];
      walkable[r].push(ch !== '#');
      if (ch === 'S') start = { r, c };
      if (ch === 'H') hole = { r, c };
    }
  }

  const width = cols * cellSize;
  const depth = rows * cellSize;
  const originX = -width / 2;
  const originZ = -depth / 2;

  const cellCenter = (r, c) => ({
    x: originX + (c + 0.5) * cellSize,
    z: originZ + (r + 0.5) * cellSize,
  });

  /** Out-of-bounds cells are empty. */
  const isWalkable = (r, c) => r >= 0 && c >= 0 && r < rows && c < cols && walkable[r][c];

  const cellAt = (x, z) => ({
    r: Math.floor((z - originZ) / cellSize),
    c: Math.floor((x - originX) / cellSize),
  });

  return {
    kind: 'grid',
    rows,
    cols,
    cellSize,
    width,
    depth,
    originX,
    originZ,
    start: cellCenter(start.r, start.c),
    hole: cellCenter(hole.r, hole.c),
    isWalkable,
    cellAt,
    contains(x, z) {
      const { r, c } = cellAt(x, z);
      return isWalkable(r, c);
    },
    closest(pos, visit) {
      const { r: cr, c: cc } = cellAt(pos.x, pos.z);
      for (let r = cr - 1; r <= cr + 1; r++) {
        for (let c = cc - 1; c <= cc + 1; c++) {
          if (!isWalkable(r, c)) continue;
          const x0 = originX + c * cellSize;
          const z0 = originZ + r * cellSize;
          visit(clamp(pos.x, x0, x0 + cellSize), clamp(pos.z, z0, z0 + cellSize));
        }
      }
    },
  };
}

/**
 * Rectangle exactly filling the view: `height` world units tall, `height * aspect` wide.
 * `start` and `hole` are [u, v] fractions of width (left → right) and height (top → bottom); `hole` is optional.
 */
function viewportPlatform({ height, start, hole }, aspect) {
  const depth = height;
  const width = height * aspect;
  const x0 = -width / 2;
  const z0 = -depth / 2;
  const at = ([u, v]) => ({ x: x0 + u * width, z: z0 + v * depth });

  return {
    kind: 'outline',
    fill: true,
    width,
    depth,
    start: at(start),
    hole: hole ? at(hole) : null,
    outline: {
      outer: [[x0, z0], [-x0, z0], [-x0, -z0], [x0, -z0]],
      holes: [],
    },
    contains: (x, z) => Math.abs(x) <= -x0 && Math.abs(z) <= -z0,
    closest(pos, visit) {
      visit(clamp(pos.x, x0, -x0), clamp(pos.z, z0, -z0));
    },
  };
}

/**
 * Ring centered on the origin with centerline `radius` and width of two ball diameters.
 * `start` and `hole` are angles in degrees on the centerline, from screen-right (+x) toward screen-down (+z).
 */
function ringPlatform({ radius, start, hole }, ballRadius) {
  const halfWidth = 2 * ballRadius;
  const inner = radius - halfWidth;
  const outer = radius + halfWidth;
  const at = (deg) => {
    const a = (deg * Math.PI) / 180;
    return { x: Math.cos(a) * radius, z: Math.sin(a) * radius };
  };
  const circle = (r) =>
    Array.from({ length: RING_SEGMENTS }, (_, i) => {
      const a = (i / RING_SEGMENTS) * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });

  return {
    kind: 'outline',
    width: outer * 2,
    depth: outer * 2,
    start: at(start),
    hole: at(hole),
    outline: { outer: circle(outer), holes: [circle(inner)] },
    contains(x, z) {
      const r = Math.hypot(x, z);
      return r >= inner && r <= outer;
    },
    closest(pos, visit) {
      const r = Math.hypot(pos.x, pos.z);
      if (r < 1e-6) return visit(inner, 0);
      const k = clamp(r, inner, outer) / r;
      visit(pos.x * k, pos.z * k);
    },
  };
}

/** Point at parameter `t` on a lemniscate of Bernoulli with half-width `a`. */
const lemniscate = (a, t) => {
  const s = Math.sin(t);
  const c = Math.cos(t);
  const d = 1 + s * s;
  return { x: (a * c) / d, z: (a * s * c) / d };
};

/**
 * Figure-eight track (lemniscate of half-width `size`) one ball diameter wide, starting at its left end
 * with the hole on its right end. One strand rises over the crossing and the other dips under it, so their
 * slabs (`thickness`, default `env.slabThickness`) leave a ball diameter plus `clearance` between them.
 * Heights stay at 0 where |sin t| < `flat` (around both ends); the track widens into a pad around the hole.
 */
function figureEightPlatform({ size, clearance, flat, thickness: ownThickness }, env) {
  const { ballRadius, holeRadius } = env;
  const thickness = ownThickness ?? env.slabThickness;
  const rise = (thickness + 2 * ballRadius + clearance) / 2;
  const start = { x: -size, z: 0 };
  const hole = { x: size, z: 0 };
  const padHalf = holeRadius + HOLE_RIM;

  /** Centerline samples: position, top height `h`, half width `hw` and unit left normal (nx, nz). */
  const samples = [];
  for (let i = 0; i < PATH_SEGMENTS; i++) {
    const t = (i / PATH_SEGMENTS) * Math.PI * 2;
    const { x, z } = lemniscate(size, t);
    const u = Math.sin(t);
    const h = Math.sign(u) * rise * smoothstep01((Math.abs(u) - flat) / (1 - flat));
    const pad = 1 - smoothstep01((Math.hypot(x - hole.x, z - hole.z) - padHalf) / HOLE_TAPER);
    samples.push({ x, z, h, hw: ballRadius + (padHalf - ballRadius) * pad, nx: 0, nz: 0 });
  }
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const prev = samples[(i - 1 + n) % n];
    const next = samples[(i + 1) % n];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz);
    samples[i].nx = -tz / len;
    samples[i].nz = tx / len;
  }

  const surface = { h: 0, gx: 0, gz: 0 };

  /** Calls `visit(a, b, s, qx, qz, dist, hw, top)` for each segment, with (qx, qz) the closest centerline point. */
  const eachSegment = (x, z, visit) => {
    for (let i = 0; i < n; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const s = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const qx = a.x + dx * s;
      const qz = a.z + dz * s;
      visit(a, b, s, qx, qz, Math.hypot(x - qx, z - qz), a.hw + (b.hw - a.hw) * s, a.h + (b.h - a.h) * s);
    }
  };

  let maxZ = 0;
  for (const p of samples) maxZ = Math.max(maxZ, Math.abs(p.z));

  return {
    kind: 'path',
    width: 2 * (size + padHalf),
    depth: 2 * (maxZ + ballRadius),
    start,
    hole,
    samples,
    thickness,
    bottom: -rise - thickness,
    surfaceAt(x, z, maxTop) {
      let found = false;
      eachSegment(x, z, (a, b, s, qx, qz, dist, hw, top) => {
        if (dist > hw || top > maxTop || (found && top <= surface.h)) return;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len2 = dx * dx + dz * dz;
        const slope = (b.h - a.h) / len2;
        found = true;
        surface.h = top;
        surface.gx = slope * dx;
        surface.gz = slope * dz;
      });
      return found ? surface : null;
    },
    forEachClosest(pos, visit) {
      eachSegment(pos.x, pos.z, (a, b, s, qx, qz, dist, hw, top) => {
        if (dist - hw >= ballRadius) return;
        const k = dist > hw ? hw / dist : 1;
        visit(qx + (pos.x - qx) * k, clamp(pos.y, top - thickness, top), qz + (pos.z - qz) * k);
      });
    },
  };
}

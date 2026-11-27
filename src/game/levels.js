/** Control scheme where WASD / arrow keys push the ball directly and the view stays fixed. */
const DIRECT = { parallax: false, slope: false, keys: 'force' };

/** Levels in play order. */
export const levels = [
  {
    platform: { type: 'viewport', height: 14, start: [0.5, 0.75], hole: [0.5, 0.25] },
    controls: DIRECT,
    hidden: ['ball', 'hole'],
    subtitles: {
      start: [
        { text: 'Once, there is a ball.', duration: 3, cue: { from: 'start', reveal: 'ball' } },
        { text: 'Then, there is a hole.', duration: 5, cue: { from: 'start', reveal: 'hole' } },
      ],
    },
  },
  {
    platform: { type: 'ring', radius: 6, start: 180, hole: 0 },
    controls: DIRECT,
    subtitles: {
      start: [{ text: 'Sometimes it seems straightforward.', duration: 5 }],
      firstFall: [
        {
          text: "Maybe, it's all about perspective.",
          duration: 5,
          cue: { delay: 1, controls: { parallax: true } },
        },
      ],
    },
  },
  {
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
    controls: { parallax: true, slope: true, keys: 'tilt' },
  },
];

const RING_SEGMENTS = 128;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Builds a platform (top surface at y = 0, centered on the origin) from a level's `platform` definition.
 * `env` is { aspect, ballRadius }: the viewport aspect ratio and the current ball radius.
 */
export function buildPlatform(def, env) {
  switch (def.type) {
    case 'grid':
      return gridPlatform(def);
    case 'viewport':
      return viewportPlatform(def, env.aspect);
    case 'ring':
      return ringPlatform(def, env.ballRadius);
    default:
      throw new Error(`unknown platform type: ${def.type}`);
  }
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
    forEachClosest(pos, visit) {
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
 * `start` and `hole` are [u, v] fractions of width (left → right) and height (top → bottom).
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
    hole: at(hole),
    outline: {
      outer: [[x0, z0], [-x0, z0], [-x0, -z0], [x0, -z0]],
      holes: [],
    },
    contains: (x, z) => Math.abs(x) <= -x0 && Math.abs(z) <= -z0,
    forEachClosest(pos, visit) {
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
    forEachClosest(pos, visit) {
      const r = Math.hypot(pos.x, pos.z);
      if (r < 1e-6) return visit(inner, 0);
      const k = clamp(r, inner, outer) / r;
      visit(pos.x * k, pos.z * k);
    },
  };
}

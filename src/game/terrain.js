import * as THREE from 'three';

/**
 * Unlit material drawing a world-space repeating dot grid, projected per dominant face axis.
 * `uOpacity` takes effect only with `transparent`.
 */
export function createDotMaterial({ spacing, radius, color = 0xffffff, transparent = false }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSpacing: { value: spacing },
      uRadius: { value: radius },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 1 },
    },
    transparent,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSpacing;
      uniform float uRadius;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec3 n = abs(vWorldNormal);
        vec2 uv = n.y > 0.5 ? vWorldPos.xz : (n.x > 0.5 ? vWorldPos.zy : vWorldPos.xy);
        vec2 g = (fract(uv / uSpacing) - 0.5) * uSpacing;
        float d = length(g);
        float aa = max(length(fwidth(uv)) * 0.75, 1e-4);
        float a = 1.0 - smoothstep(uRadius - aa, uRadius + aa, d);
        gl_FragColor = vec4(uColor * a, uOpacity);
      }
    `,
  });
}

const HOLE_SEGMENTS = 64;

const createGeometry = (positions, normals) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
};

/** Builds the backdrop ground plane at y = -groundDepth. */
export function buildGroundGeometry({ groundDepth, groundExtent = 400 }) {
  return new THREE.PlaneGeometry(groundExtent * 2, groundExtent * 2)
    .rotateX(-Math.PI / 2)
    .translate(0, -groundDepth, 0);
}

/**
 * Builds the floating platform (top at y = 0, `slabThickness` thick) for a platform from `buildPlatform`.
 * The top and bottom faces have a circular cutout of `holeRadius` around the hole center.
 */
export function buildPlatformGeometry(platform, options) {
  if (platform.kind === 'grid') return buildGridGeometry(platform, options);
  if (platform.kind === 'path') return buildPathGeometry(platform, options);
  return buildOutlineGeometry(platform, options);
}

/** Distance along the path, beyond the hole radius, covered by the flat cutout region around the hole. */
const PATH_HOLE_REGION = 1;

/**
 * Track swept along `platform.samples` ({ x, z, h, hw, nx, nz }, a closed loop), `slabThickness` thick.
 * Samples within `holeRadius + PATH_HOLE_REGION` of the hole must be flat at y = 0; their top and bottom
 * faces are one polygon with the circular cutout.
 */
function buildPathGeometry(platform, { slabThickness, holeRadius }) {
  const positions = [];
  const normals = [];
  const { samples, hole } = platform;
  const n = samples.length;
  const at = (i) => samples[((i % n) + n) % n];
  const edge = (p, side) => [p.x + side * p.nx * p.hw, p.z + side * p.nz * p.hw];
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();

  /** Triangle wound counter-clockwise around its face normal, which points toward `up` (1: +y, -1: -y). */
  const tri = (a, b, c, up) => {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    w.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    v.cross(w).normalize();
    if (Math.sign(v.y) !== up) {
      v.negate();
      [b, c] = [c, b];
    }
    positions.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) normals.push(v.x, v.y, v.z);
  };

  /** Side quad wound counter-clockwise around its outward normal (nx, 0, nz). */
  const wall = (a0, a1, b0, b1, nx, nz) => {
    v.set(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]);
    w.set(b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]);
    v.cross(w);
    const verts = v.x * nx + v.z * nz >= 0 ? [a0, a1, b1, b0] : [a0, b0, b1, a1];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      positions.push(...verts[k]);
      normals.push(nx, 0, nz);
    }
  };

  const inHoleRegion = (i) => {
    const p = at(i);
    return Math.hypot(p.x - hole.x, p.z - hole.z) < holeRadius + PATH_HOLE_REGION;
  };
  let first = 0;
  while (inHoleRegion(first - 1) && first > -n) first--;
  let last = first;
  while (inHoleRegion(last + 1) && last < first + n - 1) last++;
  const regionSegment = (i) => {
    const k = ((i - first) % n + n) % n;
    return k < last - first;
  };

  for (let i = 0; i < n; i++) {
    const a = at(i);
    const b = at(i + 1);
    const [alx, alz] = edge(a, 1);
    const [arx, arz] = edge(a, -1);
    const [blx, blz] = edge(b, 1);
    const [brx, brz] = edge(b, -1);
    const aBottom = a.h - slabThickness;
    const bBottom = b.h - slabThickness;

    if (!regionSegment(i)) {
      for (const [y0, y1, up] of [[a.h, b.h, 1], [aBottom, bBottom, -1]]) {
        tri([alx, y0, alz], [blx, y1, blz], [brx, y1, brz], up);
        tri([alx, y0, alz], [brx, y1, brz], [arx, y0, arz], up);
      }
    }

    const nx = (a.nx + b.nx) / 2;
    const nz = (a.nz + b.nz) / 2;
    wall([alx, a.h, alz], [blx, b.h, blz], [alx, aBottom, alz], [blx, bBottom, blz], nx, nz);
    wall([arx, a.h, arz], [brx, b.h, brz], [arx, aBottom, arz], [brx, bBottom, brz], -nx, -nz);
  }

  const contour = [];
  for (let i = first; i <= last; i++) contour.push(new THREE.Vector2(...edge(at(i), 1)));
  for (let i = last; i >= first; i--) contour.push(new THREE.Vector2(...edge(at(i), -1)));
  const circle = [];
  for (let i = 0; i < HOLE_SEGMENTS; i++) {
    const a = (i / HOLE_SEGMENTS) * Math.PI * 2;
    circle.push(new THREE.Vector2(hole.x + Math.cos(a) * holeRadius, hole.z + Math.sin(a) * holeRadius));
  }
  const points = contour.concat(circle);
  for (const face of THREE.ShapeUtils.triangulateShape(contour, [circle])) {
    const [p, q, r] = face.map((i) => points[i]);
    for (const [y, up] of [[0, 1], [-slabThickness, -1]]) {
      tri([p.x, y, p.y], [q.x, y, q.y], [r.x, y, r.y], up);
    }
  }

  return createGeometry(positions, normals);
}

/** Counter-clockwise loop of Vector2(x, z) from [x, z] pairs. */
const toLoop = (pairs) => {
  const loop = pairs.map(([x, z]) => new THREE.Vector2(x, z));
  return THREE.ShapeUtils.isClockWise(loop) ? loop.reverse() : loop;
};

/** Slab from `platform.outline` ({ outer, holes } as [x, z] loops), with flat-shaded side walls. */
function buildOutlineGeometry(platform, { slabThickness, holeRadius }) {
  const positions = [];
  const normals = [];
  const b = -slabThickness;
  const { hole } = platform;

  const outer = toLoop(platform.outline.outer);
  const inner = platform.outline.holes.map(toLoop);
  const goal = [];
  for (let i = 0; hole && i < HOLE_SEGMENTS; i++) {
    const a = (i / HOLE_SEGMENTS) * Math.PI * 2;
    goal.push(new THREE.Vector2(hole.x + Math.cos(a) * holeRadius, hole.z + Math.sin(a) * holeRadius));
  }
  const cutouts = hole ? [...inner, goal] : inner;
  const points = outer.concat(...cutouts);
  const triangles = THREE.ShapeUtils.triangulateShape(outer, cutouts);

  for (const [y, ny] of [[0, 1], [b, -1]]) {
    for (const tri of triangles) {
      const [p, q, r] = tri.map((i) => points[i]);
      const facingY = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y);
      const ordered = Math.sign(facingY) === Math.sign(ny) ? tri : [...tri].reverse();
      for (const i of ordered) {
        positions.push(points[i].x, y, points[i].y);
        normals.push(0, ny, 0);
      }
    }
  }

  /** Side walls of a loop; `outward` is 1 when the solid lies inside the loop, -1 when outside. */
  const walls = (loop, outward) => {
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i];
      const q = loop[(i + 1) % loop.length];
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const nx = (outward * (q.y - p.y)) / len;
      const nz = (-outward * (q.x - p.x)) / len;
      const verts = [[p.x, b, p.y], [q.x, b, q.y], [q.x, 0, q.y], [p.x, 0, p.y]];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        positions.push(...verts[k]);
        normals.push(nx, 0, nz);
      }
    }
  };
  walls(outer, 1);
  for (const loop of inner) walls(loop, -1);

  return createGeometry(positions, normals);
}

/** Slab from grid cells; the hole cell's top and bottom faces have the circular cutout. */
function buildGridGeometry(grid, { slabThickness, holeRadius }) {
  const positions = [];
  const normals = [];
  const { rows, cols, cellSize: s, originX: ox, originZ: oz } = grid;
  const b = -slabThickness;
  const holeCell = grid.cellAt(grid.hole.x, grid.hole.z);

  const quad = (p0, p1, p2, p3, n) => {
    positions.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    for (let i = 0; i < 6; i++) normals.push(...n);
  };

  const horizontal = (x0, z0, x1, z1, y, ny = 1) =>
    quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, ny, 0]);

  const horizontalWithHole = (x0, z0, x1, z1, y, ny = 1) => {
    const contour = [
      new THREE.Vector2(x0, z0),
      new THREE.Vector2(x1, z0),
      new THREE.Vector2(x1, z1),
      new THREE.Vector2(x0, z1),
    ];
    const circle = [];
    for (let i = 0; i < HOLE_SEGMENTS; i++) {
      const a = (-i / HOLE_SEGMENTS) * Math.PI * 2;
      circle.push(
        new THREE.Vector2(grid.hole.x + Math.cos(a) * holeRadius, grid.hole.z + Math.sin(a) * holeRadius),
      );
    }
    const points = contour.concat(circle);
    for (const tri of THREE.ShapeUtils.triangulateShape(contour, [circle])) {
      const [a, b, c] = tri.map((i) => points[i]);
      const facingY = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
      if (Math.sign(facingY) !== Math.sign(ny)) tri.reverse();
      for (const i of tri) {
        positions.push(points[i].x, y, points[i].y);
        normals.push(0, ny, 0);
      }
    }
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!grid.isWalkable(r, c)) continue;
      const x0 = ox + c * s;
      const z0 = oz + r * s;
      const x1 = x0 + s;
      const z1 = z0 + s;

      if (r === holeCell.r && c === holeCell.c) {
        horizontalWithHole(x0, z0, x1, z1, 0);
        horizontalWithHole(x0, z0, x1, z1, b, -1);
      } else {
        horizontal(x0, z0, x1, z1, 0);
        horizontal(x0, z0, x1, z1, b, -1);
      }

      if (!grid.isWalkable(r - 1, c)) quad([x0, b, z0], [x1, b, z0], [x1, 0, z0], [x0, 0, z0], [0, 0, -1]);
      if (!grid.isWalkable(r + 1, c)) quad([x0, b, z1], [x0, 0, z1], [x1, 0, z1], [x1, b, z1], [0, 0, 1]);
      if (!grid.isWalkable(r, c - 1)) quad([x0, b, z0], [x0, 0, z0], [x0, 0, z1], [x0, b, z1], [-1, 0, 0]);
      if (!grid.isWalkable(r, c + 1)) quad([x1, b, z0], [x1, b, z1], [x1, 0, z1], [x1, 0, z0], [1, 0, 0]);
    }
  }

  return createGeometry(positions, normals);
}

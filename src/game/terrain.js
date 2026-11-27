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
  return platform.kind === 'grid' ? buildGridGeometry(platform, options) : buildOutlineGeometry(platform, options);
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
  for (let i = 0; i < HOLE_SEGMENTS; i++) {
    const a = (i / HOLE_SEGMENTS) * Math.PI * 2;
    goal.push(new THREE.Vector2(hole.x + Math.cos(a) * holeRadius, hole.z + Math.sin(a) * holeRadius));
  }
  const cutouts = [...inner, goal];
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

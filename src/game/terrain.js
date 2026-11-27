import * as THREE from 'three';

/** Unlit material drawing a world-space repeating dot grid, projected per dominant face axis. */
export function createDotMaterial({ spacing, radius, color = 0xffffff }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSpacing: { value: spacing },
      uRadius: { value: radius },
      uColor: { value: new THREE.Color(color) },
    },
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
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec3 n = abs(vWorldNormal);
        vec2 uv = n.y > 0.5 ? vWorldPos.xz : (n.x > 0.5 ? vWorldPos.zy : vWorldPos.xy);
        vec2 g = (fract(uv / uSpacing) - 0.5) * uSpacing;
        float d = length(g);
        float aa = max(length(fwidth(uv)) * 0.75, 1e-4);
        float a = 1.0 - smoothstep(uRadius - aa, uRadius + aa, d);
        gl_FragColor = vec4(uColor * a, 1.0);
      }
    `,
  });
}

/**
 * Builds the floating platform (top at y = 0, `slabThickness` thick) for a parsed level,
 * above a ground plane at y = -groundDepth.
 */
export function buildTerrainGeometry(grid, { slabThickness, groundDepth, groundExtent = 400 }) {
  const positions = [];
  const normals = [];
  const { rows, cols, cellSize: s, originX: ox, originZ: oz } = grid;
  const b = -slabThickness;

  const quad = (p0, p1, p2, p3, n) => {
    positions.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    for (let i = 0; i < 6; i++) normals.push(...n);
  };

  const horizontal = (x0, z0, x1, z1, y, ny = 1) =>
    quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, ny, 0]);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!grid.isWalkable(r, c)) continue;
      const x0 = ox + c * s;
      const z0 = oz + r * s;
      const x1 = x0 + s;
      const z1 = z0 + s;

      horizontal(x0, z0, x1, z1, 0);
      horizontal(x0, z0, x1, z1, b, -1);

      if (!grid.isWalkable(r - 1, c)) quad([x0, b, z0], [x1, b, z0], [x1, 0, z0], [x0, 0, z0], [0, 0, -1]);
      if (!grid.isWalkable(r + 1, c)) quad([x0, b, z1], [x0, 0, z1], [x1, 0, z1], [x1, b, z1], [0, 0, 1]);
      if (!grid.isWalkable(r, c - 1)) quad([x0, b, z0], [x0, 0, z0], [x0, 0, z1], [x0, b, z1], [-1, 0, 0]);
      if (!grid.isWalkable(r, c + 1)) quad([x1, b, z0], [x1, b, z1], [x1, 0, z1], [x1, 0, z0], [1, 0, 0]);
    }
  }

  const e = groundExtent;
  horizontal(-e, -e, e, e, -groundDepth);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

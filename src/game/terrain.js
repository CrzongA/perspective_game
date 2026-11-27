import * as THREE from 'three';

/** Unlit material drawing a world-space repeating dot grid, projected per dominant face axis. */
export function createDotMaterial({ spacing = 0.5, radius = 0.06, color = 0xffffff } = {}) {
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

/** Builds the carved-trench terrain mesh for a parsed level, surrounded by a wide plateau. */
export function buildTerrainGeometry(grid, plateauExtent = 400) {
  const positions = [];
  const normals = [];
  const { rows, cols, cellSize: s, wallHeight: h, originX: ox, originZ: oz } = grid;

  const quad = (a, b, c, d, n) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) normals.push(...n);
  };

  const horizontal = (x0, z0, x1, z1, y) =>
    quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, 1, 0]);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = ox + c * s;
      const z0 = oz + r * s;
      const x1 = x0 + s;
      const z1 = z0 + s;

      if (grid.isSolid(r, c)) {
        horizontal(x0, z0, x1, z1, h);
        continue;
      }

      horizontal(x0, z0, x1, z1, 0);

      if (grid.isSolid(r - 1, c)) quad([x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0], [0, 0, 1]);
      if (grid.isSolid(r + 1, c)) quad([x0, 0, z1], [x0, h, z1], [x1, h, z1], [x1, 0, z1], [0, 0, -1]);
      if (grid.isSolid(r, c - 1)) quad([x0, 0, z0], [x0, h, z0], [x0, h, z1], [x0, 0, z1], [1, 0, 0]);
      if (grid.isSolid(r, c + 1)) quad([x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0], [-1, 0, 0]);
    }
  }

  const gx0 = ox;
  const gz0 = oz;
  const gx1 = ox + grid.width;
  const gz1 = oz + grid.depth;
  const e = plateauExtent;
  horizontal(-e, -e, e, gz0, h);
  horizontal(-e, gz1, e, e, h);
  horizontal(-e, gz0, gx0, gz1, h);
  horizontal(gx1, gz0, e, gz1, h);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

import * as THREE from 'three';
import { config } from './config.js';
import { parseLevel } from './levels.js';
import { buildPlatformGeometry, buildGroundGeometry, createDotMaterial } from './terrain.js';
import { createBall } from './physics.js';
import { createInput, createKeyboardSource } from './input.js';
import { createHeadTracker } from './headTracker.js';
import { createDebugGui } from './debugGui.js';

const FIXED_DT = 1 / 120;
const CAMERA_DISTANCE = 60;
const SUN_DISTANCE = 40;
const SHADOW_MAP_SIZE = 2048;
const NO_ACCEL = Object.freeze({ x: 0, z: 0 });

/** Creates and runs the game inside `container`. Returns a disposer. */
export function startGame(container, level) {
  const grid = parseLevel(level);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const disposables = [];
  const track = (...items) => {
    disposables.push(...items);
    return items[0];
  };

  // Terrain: `dots` is unlit and draws shadows through a ShadowMaterial overlay; `plain` is Lambert-shaded.
  const terrainMaterials = {
    dots: track(createDotMaterial({ spacing: config.terrain.dotSpacing, radius: config.terrain.dotRadius })),
    plain: track(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })),
  };
  const shadowOverlayMaterial = track(new THREE.ShadowMaterial({ side: THREE.DoubleSide }));
  const shadowOverlays = [];

  /** Adds a shadow-only overlay sharing `mesh`'s geometry, shown while the dots texture is active. */
  const addShadowOverlay = (mesh) => {
    const overlay = new THREE.Mesh(mesh.geometry, shadowOverlayMaterial);
    overlay.receiveShadow = true;
    overlay.renderOrder = 1;
    mesh.add(overlay);
    shadowOverlays.push(overlay);
    return overlay;
  };

  const terrainOptions = () => ({ ...config.terrain, holeRadius: config.physics.holeRadius });
  const platform = new THREE.Mesh(buildPlatformGeometry(grid, terrainOptions()), terrainMaterials.dots);
  platform.receiveShadow = true;
  scene.add(platform);
  const platformOverlay = addShadowOverlay(platform);

  // Backdrop: drawn first without depth writes, so it never occludes; no shadows.
  const groundMaterials = {
    dots: track(createDotMaterial({ spacing: config.terrain.dotSpacing, radius: config.terrain.dotRadius })),
    plain: track(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })),
  };
  for (const m of Object.values(groundMaterials)) m.depthWrite = false;
  const ground = new THREE.Mesh(buildGroundGeometry(config.terrain), groundMaterials.dots);
  ground.renderOrder = -1;
  scene.add(ground);

  const rebuildTerrain = () => {
    platform.geometry.dispose();
    platform.geometry = buildPlatformGeometry(grid, terrainOptions());
    platformOverlay.geometry = platform.geometry;
    ground.geometry.dispose();
    ground.geometry = buildGroundGeometry(config.terrain);
  };

  // Hole: open cylinder wall (unit radius and height, scaled per frame) and a white floor disc.
  const holeWallGeometry = track(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true));
  const holeWall = new THREE.Mesh(holeWallGeometry, terrainMaterials.dots);
  holeWall.position.set(grid.hole.x, 0, grid.hole.z);
  holeWall.castShadow = true;
  holeWall.receiveShadow = true;
  scene.add(holeWall);
  addShadowOverlay(holeWall);

  const holeFloorGeometry = track(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2));
  const holeFloorMaterial = track(
    new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }),
  );
  const holeFloor = new THREE.Mesh(holeFloorGeometry, holeFloorMaterial);
  holeFloor.position.set(grid.hole.x, 0, grid.hole.z);
  holeFloor.castShadow = true;
  holeFloor.receiveShadow = true;
  scene.add(holeFloor);

  const ballGeometry = track(new THREE.SphereGeometry(1, 48, 32));
  const ballMaterial = track(new THREE.MeshLambertMaterial({ color: 0xffffff }));

  const ambient = new THREE.AmbientLight(0xffffff);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff);
  sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, CAMERA_DISTANCE * 3);
  camera.up.set(0, 0, -1);
  const target = new THREE.Vector3();

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    const aspect = w / h;
    const half = Math.max(grid.depth / 2, grid.width / 2 / aspect) * config.camera.viewMargin;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  resize();
  window.addEventListener('resize', resize);

  /** Fits the sun's shadow camera around the level, the space below it and the ground. */
  const fitShadowCamera = () => {
    const half = Math.hypot(grid.width, grid.depth) / 2 + config.terrain.groundDepth + 2;
    const cam = sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 1;
    cam.far = SUN_DISTANCE * 2 + config.terrain.groundDepth;
    cam.updateProjectionMatrix();
  };
  fitShadowCamera();

  /** Unit view direction from target to camera for a tilt vector in the unit disc. */
  const viewDirection = (tilt, out) => {
    const maxTilt = THREE.MathUtils.degToRad(config.camera.maxTiltDeg);
    const tx = tilt.x * maxTilt;
    const ty = tilt.y * maxTilt;
    return out.set(Math.sin(tx) * Math.cos(ty), Math.cos(tx) * Math.cos(ty), -Math.sin(ty));
  };

  const shear = new THREE.Matrix4();

  /**
   * Top-down camera with an oblique shear: points on the anchor plane
   * (y = -groundDepth * pivotDepth) stay fixed on screen, others shift by their height above it.
   */
  const placeCamera = (tilt) => {
    const maxTilt = THREE.MathUtils.degToRad(config.camera.maxTiltDeg);
    const kx = Math.tan(tilt.x * maxTilt);
    const ky = Math.tan(tilt.y * maxTilt);
    const anchor = CAMERA_DISTANCE + config.terrain.groundDepth * config.camera.pivotDepth;

    camera.position.set(0, CAMERA_DISTANCE, 0);
    camera.lookAt(target);
    camera.updateProjectionMatrix();

    // View-space depth from the anchor plane is (zv + anchor).
    shear.set(
      1, 0, -kx, -kx * anchor,
      0, 1, -ky, -ky * anchor,
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    camera.projectionMatrix.multiply(shear);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  };

  /**
   * Slope acceleration on the ball for the current view direction, as if the world were tilted
   * so the camera looks straight down: the ball rolls away from the camera's horizontal offset.
   */
  const slopeAccel = (dir, out) => {
    const horizontal = Math.hypot(dir.x, dir.z);
    const angle = Math.asin(Math.min(1, horizontal));
    const deadZone = THREE.MathUtils.degToRad(config.control.deadZoneDeg);
    out.x = 0;
    out.z = 0;
    if (angle <= deadZone || horizontal === 0) return out;
    const sign = config.control.invertForce ? 1 : -1;
    const mag = config.physics.gravity * Math.sin(angle - deadZone) * config.control.tiltForce;
    out.x = (sign * mag * dir.x) / horizontal;
    out.z = (sign * mag * dir.z) / horizontal;
    return out;
  };

  /** Applies render-side config values. */
  const syncVisuals = () => {
    const T = config.terrain;
    const L = config.lighting;
    const P = config.physics;

    for (const set of [terrainMaterials, groundMaterials]) {
      set.dots.uniforms.uSpacing.value = T.dotSpacing;
      set.dots.uniforms.uRadius.value = T.dotRadius;
      set.plain.color.set(T.plainColor);
    }
    ground.material = groundMaterials[T.texture] ?? groundMaterials.dots;
    const material = terrainMaterials[T.texture] ?? terrainMaterials.dots;
    platform.material = material;
    holeWall.material = material;

    const dots = material === terrainMaterials.dots;
    for (const overlay of shadowOverlays) overlay.visible = dots && L.shadows;
    shadowOverlayMaterial.opacity = L.shadowOpacity;

    holeWall.scale.set(P.holeRadius, P.holeDepth, P.holeRadius);
    holeWall.position.y = -P.holeDepth / 2;
    holeFloor.scale.set(P.holeRadius, 1, P.holeRadius);
    holeFloor.position.y = -P.holeDepth;
    for (const b of balls) {
      const { pos, scale } = b.sim.state;
      b.mesh.position.set(pos.x, pos.y, pos.z);
      b.mesh.scale.setScalar(P.ballRadius * scale);
      b.mesh.visible = scale > 0;
    }

    const az = THREE.MathUtils.degToRad(L.sunAzimuthDeg);
    const el = THREE.MathUtils.degToRad(L.sunElevationDeg);
    sun.position.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    sun.position.multiplyScalar(SUN_DISTANCE);
    sun.castShadow = L.shadows;
    sun.shadow.radius = L.shadowRadius;
    ambient.intensity = L.ambient;
    sun.intensity = L.sun;
  };

  const input = createInput([createKeyboardSource()]);
  const head = createHeadTracker();

  /**
   * All simulated balls. `controlled` receives the slope force; the others are fallen balls
   * that keep falling and shrinking until removed.
   */
  const balls = [];

  const spawnBall = (y) => {
    const sim = createBall(grid);
    sim.reset(y);
    const mesh = new THREE.Mesh(ballGeometry, ballMaterial);
    mesh.castShadow = true;
    scene.add(mesh);
    const b = { sim, mesh };
    balls.push(b);
    return b;
  };

  const removeBall = (b) => {
    scene.remove(b.mesh);
    balls.splice(balls.indexOf(b), 1);
  };

  let controlled = spawnBall();

  /** Drops a new controlled ball onto the start cell from above the camera. */
  const dropNewBall = () => {
    controlled = spawnBall(camera.position.y + config.game.dropAboveCamera);
  };

  const gui = createDebugGui({
    getFace: () => head.face,
    onRespawn: () => controlled.sim.reset(),
    onChange: (group, key) => {
      const terrainKeys = ['groundDepth', 'slabThickness'];
      if ((group === 'terrain' && terrainKeys.includes(key)) || (group === 'physics' && key === 'holeRadius')) {
        rebuildTerrain();
      }
      if (group === 'terrain' && key === 'groundDepth') fitShadowCamera();
      if (group === 'camera' && key === 'viewMargin') resize();
    },
  });

  const keyTilt = { x: 0, y: 0 };
  const tilt = { x: 0, y: 0 };
  const dir = new THREE.Vector3();
  const accel = { x: 0, z: 0 };

  /** Combines head offset and eased keyboard tilt into `tilt`, clamped to the unit disc. */
  const updateTilt = (dt) => {
    const keys = input.sample();
    const C = config.control;
    const s = (C.invertForce ? -1 : 1) * C.keyboardTilt;
    const k = 1 - Math.exp(-dt * C.keyboardEase);
    keyTilt.x += (-keys.x * s - keyTilt.x) * k;
    keyTilt.y += (keys.z * s - keyTilt.y) * k;

    tilt.x = head.offset.x + keyTilt.x;
    tilt.y = head.offset.y + keyTilt.y;
    const len = Math.hypot(tilt.x, tilt.y);
    if (len > 1) {
      tilt.x /= len;
      tilt.y /= len;
    }
  };

  let accumulator = 0;
  let respawnTimer = 0;
  let last = performance.now();
  let frame = 0;

  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    head.update(dt);
    updateTilt(dt);
    viewDirection(tilt, dir);
    slopeAccel(dir, accel);

    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      for (const b of balls) b.sim.step(FIXED_DT, b === controlled ? accel : NO_ACCEL);
      accumulator -= FIXED_DT;
    }

    const state = controlled.sim.state;
    if (state.sunk === 'goal') {
      respawnTimer += dt;
      if (respawnTimer >= config.game.respawnDelay) {
        respawnTimer = 0;
        controlled.sim.reset();
      }
    } else if (state.sunk === 'fell' || state.pos.y < -config.terrain.groundDepth) {
      dropNewBall();
    }

    for (const b of [...balls]) {
      if (b !== controlled && b.sim.state.sunk === 'fell') removeBall(b);
    }

    placeCamera(tilt);
    syncVisuals();
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    gui.dispose();
    input.dispose();
    head.dispose();
    platform.geometry.dispose();
    ground.geometry.dispose();
    disposables.forEach((d) => d.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  };
}

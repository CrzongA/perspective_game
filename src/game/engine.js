import * as THREE from 'three';
import { config } from './config.js';
import { parseLevel } from './levels.js';
import { buildTerrainGeometry, createDotMaterial } from './terrain.js';
import { createBall } from './physics.js';
import { createInput, createKeyboardSource } from './input.js';
import { createHeadTracker } from './headTracker.js';
import { createDebugGui } from './debugGui.js';

const FIXED_DT = 1 / 120;
const CAMERA_DISTANCE = 60;

/** Creates and runs the game inside `container`. Returns a disposer. */
export function startGame(container, level) {
  const grid = parseLevel(level);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 1);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const terrainMaterials = {
    dots: createDotMaterial({
      spacing: config.terrain.dotSpacing,
      radius: config.terrain.dotRadius,
    }),
    plain: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
  };
  const terrain = new THREE.Mesh(buildTerrainGeometry(grid, config.terrain), terrainMaterials.dots);
  scene.add(terrain);

  const rebuildTerrain = () => {
    terrain.geometry.dispose();
    terrain.geometry = buildTerrainGeometry(grid, config.terrain);
  };

  const holeGeometry = new THREE.CircleGeometry(1, 64);
  const holeMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const hole = new THREE.Mesh(holeGeometry, holeMaterial);
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(grid.hole.x, 0.001, grid.hole.z);
  scene.add(hole);

  const ballGeometry = new THREE.SphereGeometry(1, 48, 32);
  const ballMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const ballMesh = new THREE.Mesh(ballGeometry, ballMaterial);
  scene.add(ballMesh);

  const ambient = new THREE.AmbientLight(0xffffff);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff);
  scene.add(sun);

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

  /** Unit view direction from target to camera for a tilt vector in the unit disc. */
  const viewDirection = (tilt, out) => {
    const maxTilt = THREE.MathUtils.degToRad(config.camera.maxTiltDeg);
    const tx = tilt.x * maxTilt;
    const ty = tilt.y * maxTilt;
    return out.set(Math.sin(tx) * Math.cos(ty), Math.cos(tx) * Math.cos(ty), -Math.sin(ty));
  };

  const placeCamera = (dir) => {
    target.set(0, -config.terrain.groundDepth * config.camera.pivotDepth, 0);
    camera.position.copy(dir).multiplyScalar(CAMERA_DISTANCE).add(target);
    camera.lookAt(target);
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
    terrainMaterials.dots.uniforms.uSpacing.value = T.dotSpacing;
    terrainMaterials.dots.uniforms.uRadius.value = T.dotRadius;
    terrainMaterials.plain.color.set(T.plainColor);
    terrain.material = terrainMaterials[T.texture] ?? terrainMaterials.dots;

    const az = THREE.MathUtils.degToRad(L.sunAzimuthDeg);
    const el = THREE.MathUtils.degToRad(L.sunElevationDeg);
    sun.position.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    hole.scale.setScalar(config.physics.holeRadius);
    ballMesh.scale.setScalar(config.physics.ballRadius);
    ambient.intensity = config.lighting.ambient;
    sun.intensity = config.lighting.sun;
  };

  const input = createInput([createKeyboardSource()]);
  const head = createHeadTracker();
  const ball = createBall(grid);

  const gui = createDebugGui({
    getFace: () => head.face,
    onRespawn: () => ball.reset(),
    onChange: (group, key) => {
      if (group === 'terrain' && (key === 'groundDepth' || key === 'slabThickness')) rebuildTerrain();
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
      ball.step(FIXED_DT, accel);
      accumulator -= FIXED_DT;
    }

    if (ball.state.sunk) {
      respawnTimer += dt;
      if (respawnTimer >= config.game.respawnDelay) {
        respawnTimer = 0;
        ball.reset();
      }
    }

    const { pos } = ball.state;
    ballMesh.position.set(pos.x, pos.y, pos.z);
    ballMesh.visible = !ball.state.sunk;

    syncVisuals();
    placeCamera(dir);
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    gui.dispose();
    input.dispose();
    head.dispose();
    terrain.geometry.dispose();
    Object.values(terrainMaterials).forEach((m) => m.dispose());
    holeGeometry.dispose();
    holeMaterial.dispose();
    ballGeometry.dispose();
    ballMaterial.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}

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
  const grid = parseLevel(level, config.terrain.wallHeight);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 1);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const terrainMaterial = createDotMaterial({
    spacing: config.terrain.dotSpacing,
    radius: config.terrain.dotRadius,
  });
  const terrain = new THREE.Mesh(buildTerrainGeometry(grid), terrainMaterial);
  scene.add(terrain);

  const rebuildTerrain = () => {
    grid.wallHeight = config.terrain.wallHeight;
    terrain.geometry.dispose();
    terrain.geometry = buildTerrainGeometry(grid);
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
  sun.position.set(-0.4, 1, -0.6);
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

  const placeCamera = (head) => {
    const maxTilt = THREE.MathUtils.degToRad(config.camera.maxTiltDeg);
    const tx = head.x * maxTilt;
    const ty = head.y * maxTilt;
    target.set(0, grid.wallHeight * config.camera.pivotHeight, 0);
    camera.position.set(
      target.x + CAMERA_DISTANCE * Math.sin(tx) * Math.cos(ty),
      target.y + CAMERA_DISTANCE * Math.cos(tx) * Math.cos(ty),
      target.z - CAMERA_DISTANCE * Math.sin(ty),
    );
    camera.lookAt(target);
  };

  /** Applies render-side config values. */
  const syncVisuals = () => {
    terrainMaterial.uniforms.uSpacing.value = config.terrain.dotSpacing;
    terrainMaterial.uniforms.uRadius.value = config.terrain.dotRadius;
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
      if (group === 'terrain' && key === 'wallHeight') rebuildTerrain();
      if (group === 'camera' && key === 'viewMargin') resize();
    },
  });

  let accumulator = 0;
  let respawnTimer = 0;
  let last = performance.now();
  let frame = 0;

  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    head.update(dt);
    const control = input.sample();

    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      ball.step(FIXED_DT, control);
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
    placeCamera(head.offset);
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
    terrainMaterial.dispose();
    holeGeometry.dispose();
    holeMaterial.dispose();
    ballGeometry.dispose();
    ballMaterial.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}

import * as THREE from 'three';
import { parseLevel } from './levels.js';
import { buildTerrainGeometry, createDotMaterial } from './terrain.js';
import { createBall, BALL_RADIUS, HOLE_RADIUS } from './physics.js';
import { createInput, createKeyboardSource } from './input.js';
import { createHeadTracker } from './headTracker.js';

const FIXED_DT = 1 / 120;
const MAX_TILT = THREE.MathUtils.degToRad(34);
const CAMERA_DISTANCE = 60;
const VIEW_MARGIN = 1.12;
const RESPAWN_DELAY = 0.6;

/** Creates and runs the game inside `container`. Returns a disposer. */
export function startGame(container, level) {
  const grid = parseLevel(level);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 1);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const terrainGeometry = buildTerrainGeometry(grid);
  const terrainMaterial = createDotMaterial();
  scene.add(new THREE.Mesh(terrainGeometry, terrainMaterial));

  const holeGeometry = new THREE.CircleGeometry(HOLE_RADIUS, 64);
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

  const ballGeometry = new THREE.SphereGeometry(BALL_RADIUS, 48, 32);
  const ballMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const ballMesh = new THREE.Mesh(ballGeometry, ballMaterial);
  scene.add(ballMesh);

  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-0.4, 1, -0.6);
  scene.add(sun);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, CAMERA_DISTANCE * 3);
  camera.up.set(0, 0, -1);
  const target = new THREE.Vector3(0, grid.wallHeight / 2, 0);

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    const aspect = w / h;
    const half = Math.max(grid.depth / 2, grid.width / 2 / aspect) * VIEW_MARGIN;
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
    const tx = head.x * MAX_TILT;
    const ty = head.y * MAX_TILT;
    camera.position.set(
      target.x + CAMERA_DISTANCE * Math.sin(tx) * Math.cos(ty),
      target.y + CAMERA_DISTANCE * Math.cos(tx) * Math.cos(ty),
      target.z - CAMERA_DISTANCE * Math.sin(ty),
    );
    camera.lookAt(target);
  };

  const input = createInput([createKeyboardSource()]);
  const head = createHeadTracker();
  const ball = createBall(grid);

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
      if (respawnTimer >= RESPAWN_DELAY) {
        respawnTimer = 0;
        ball.reset();
      }
    }

    const { pos } = ball.state;
    ballMesh.position.set(pos.x, pos.y, pos.z);
    ballMesh.visible = !ball.state.sunk;

    placeCamera(head.offset);
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    input.dispose();
    head.dispose();
    terrainGeometry.dispose();
    terrainMaterial.dispose();
    holeGeometry.dispose();
    holeMaterial.dispose();
    ballGeometry.dispose();
    ballMaterial.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}

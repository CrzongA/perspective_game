import * as THREE from 'three';
import { config } from './config.js';
import { buildPlatform } from './levels.js';
import { buildPlatformGeometry, buildGroundGeometry, createDotMaterial } from './terrain.js';
import { createBall } from './physics.js';
import { createInput, createKeyboardSource, createTouchJoystickSource, isTouchDevice } from './input.js';
import { createIdleHint } from './idleHint.js';
import { createHeadTracker } from './headTracker.js';
import { createDebugGui } from './debugGui.js';
import { createSubtitles } from './subtitles.js';
import { playMusic } from './music.js';

const FIXED_DT = 1 / 120;
const CAMERA_DISTANCE = 60;
const SUN_DISTANCE = 40;
const SHADOW_MAP_SIZE = 2048;
const NO_ACCEL = Object.freeze({ x: 0, z: 0 });
const NO_TILT = Object.freeze({ x: 0, y: 0 });

/** Control scheme used for any key a level's `controls` leaves out. */
const DEFAULT_CONTROLS = { parallax: true, slope: true, keys: 'tilt' };

/**
 * Creates and runs `level` inside `container`. Returns a disposer.
 * `onComplete()` is called once, `game.respawnDelay` after scoring; without it the ball respawns instead.
 * `levelIndex` and `onSelectLevel(index)` drive the debug panel's level selector.
 * `onStep(dt, ballState)` runs after each fixed physics step with the controlled ball's state (`pos`, `vel`).
 * `onFrame(view)` runs each frame after the camera is placed; `view` is { platform, toScreen(x, y, z) → { x, y },
 * reveal(name), placeBlock(x, z, a) }, with `toScreen` in container pixels, `reveal` starting to fade in 'ball' or
 * 'hole', and `placeBlock` setting the level block's center and angle (radians, +x toward +z).
 */
export function startGame(container, level, { onComplete, levelIndex, onSelectLevel, onStep, onFrame } = {}) {
  let aspect = container.clientWidth / container.clientHeight || 1;
  const platformEnv = () => ({
    aspect,
    ballRadius: config.physics.ballRadius,
    holeRadius: config.physics.holeRadius,
    slabThickness: config.terrain.slabThickness,
  });
  let platform = buildPlatform(level.platform, platformEnv());

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  /** `backdrop: 'white'`: white background, unlit white platform receiving shadows, no ground plane. */
  const white = level.backdrop === 'white';
  renderer.setClearColor(white ? 0xffffff : 0x000000, 1);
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
    white: track(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })),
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

  const terrainOptions = () => ({ slabThickness: platform.thickness, holeRadius: config.physics.holeRadius });
  const platformMesh = new THREE.Mesh(buildPlatformGeometry(platform, terrainOptions()), terrainMaterials.dots);
  platformMesh.receiveShadow = true;
  scene.add(platformMesh);
  const platformOverlay = addShadowOverlay(platformMesh);

  // Backdrop: drawn first without depth writes, so it never occludes; no shadows.
  const groundMaterials = {
    dots: track(createDotMaterial({ spacing: config.terrain.dotSpacing, radius: config.terrain.dotRadius })),
    plain: track(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })),
  };
  for (const m of Object.values(groundMaterials)) m.depthWrite = false;
  const ground = new THREE.Mesh(buildGroundGeometry(config.terrain), groundMaterials.dots);
  ground.renderOrder = -1;
  scene.add(ground);

  // Hole: open cylinder wall (unit radius and height, scaled per frame) and a white floor disc.
  const holeWallGeometry = track(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true));
  const holeWall = new THREE.Mesh(holeWallGeometry, terrainMaterials.dots);
  holeWall.castShadow = true;
  holeWall.receiveShadow = true;
  scene.add(holeWall);
  addShadowOverlay(holeWall);

  const holeFloorGeometry = track(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2));
  const holeFloorMaterial = track(
    new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }),
  );
  const holeFloor = new THREE.Mesh(holeFloorGeometry, holeFloorMaterial);
  holeFloor.castShadow = true;
  holeFloor.receiveShadow = true;
  scene.add(holeFloor);

  // Hole cover: platform-textured disc over the cutout, faded out while the hole is revealed.
  const holeCoverMaterials = {
    dots: track(
      createDotMaterial({ spacing: config.terrain.dotSpacing, radius: config.terrain.dotRadius, transparent: true }),
    ),
    plain: track(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, transparent: true })),
    white: track(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true })),
  };
  const holeCover = new THREE.Mesh(holeFloorGeometry, holeCoverMaterials.dots);
  holeCover.receiveShadow = true;
  scene.add(holeCover);
  addShadowOverlay(holeCover);

  // Block: unlit white box with a shaded +x face, centered on the hole until `view.placeBlock` is called.
  let block = null;
  let blockPose = null;
  if (level.block) {
    const { half, height, shade } = level.block;
    const face = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const shaded = track(new THREE.MeshBasicMaterial({ color: shade }));
    block = new THREE.Mesh(track(new THREE.BoxGeometry(2 * half, height, 2 * half)), [
      shaded, face, face, face, face, face,
    ]);
    scene.add(block);
  }

  const ballGeometry = track(new THREE.SphereGeometry(1, 48, 32));
  const ballMaterial = track(new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true }));
  /** Ball shadow caster; dithers by `opacity` so the shadow fades with the ball. */
  const ballDepthMaterial = track(new THREE.MeshDepthMaterial({ alphaHash: true }));

  /** Opacity per revealable object, 0–1; a revealing object rises to 1 over `game.revealTime`. */
  const hidden = level.hidden ?? [];
  const reveal = {
    ball: { value: hidden.includes('ball') ? 0 : 1, active: false },
    hole: { value: hidden.includes('hole') ? 0 : 1, active: false },
  };
  const updateReveal = (dt) => {
    const time = config.game.revealTime;
    for (const r of Object.values(reveal)) {
      if (r.active) r.value = time > 0 ? Math.min(1, r.value + dt / time) : 1;
    }
  };
  const revealOpacity = (name) => THREE.MathUtils.smoothstep(reveal[name].value, 0, 1);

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

  /** Fits the sun's shadow camera around the platform, the space below it and the ground. */
  const fitShadowCamera = () => {
    const half = Math.hypot(platform.width, platform.depth) / 2 + config.terrain.groundDepth + 2;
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

  /** Rebuilds the platform and the terrain geometry from the current config and aspect. */
  const rebuildTerrain = () => {
    platform = buildPlatform(level.platform, platformEnv());
    platformMesh.geometry.dispose();
    platformMesh.geometry = buildPlatformGeometry(platform, terrainOptions());
    platformOverlay.geometry = platformMesh.geometry;
    ground.geometry.dispose();
    ground.geometry = buildGroundGeometry(config.terrain);
    fitShadowCamera();
  };

  /** Frames the platform; a `fill` platform is resized to exactly cover the view. */
  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    aspect = w / h || 1;
    if (platform.fill) rebuildTerrain();
    const half = platform.fill
      ? platform.depth / 2
      : Math.max(platform.depth / 2, platform.width / 2 / aspect) * config.camera.viewMargin;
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

    for (const set of [terrainMaterials, groundMaterials, holeCoverMaterials]) {
      set.dots.uniforms.uSpacing.value = T.dotSpacing;
      set.dots.uniforms.uRadius.value = T.dotRadius;
      set.plain.color.set(T.plainColor);
    }
    ground.material = groundMaterials[T.texture] ?? groundMaterials.dots;
    ground.visible = !white;
    const material = white ? terrainMaterials.white : (terrainMaterials[T.texture] ?? terrainMaterials.dots);
    platformMesh.material = material;
    holeWall.material = material;

    const overlaid = material !== terrainMaterials.plain;
    for (const overlay of shadowOverlays) overlay.visible = overlaid && L.shadows;
    shadowOverlayMaterial.opacity = L.shadowOpacity;

    const hole = platform.hole ?? { x: 0, z: 0 };
    holeWall.visible = holeFloor.visible = Boolean(platform.hole);
    holeWall.scale.set(P.holeRadius, P.holeDepth, P.holeRadius);
    holeWall.position.set(hole.x, -P.holeDepth / 2, hole.z);
    holeFloor.scale.set(P.holeRadius, 1, P.holeRadius);
    holeFloor.position.set(hole.x, -P.holeDepth, hole.z);

    const coverOpacity = 1 - revealOpacity('hole');
    holeCover.visible = Boolean(platform.hole) && coverOpacity > 0;
    holeCover.material = white ? holeCoverMaterials.white : (holeCoverMaterials[T.texture] ?? holeCoverMaterials.dots);
    holeCoverMaterials.dots.uniforms.uOpacity.value = coverOpacity;
    holeCoverMaterials.plain.opacity = coverOpacity;
    holeCoverMaterials.white.opacity = coverOpacity;
    holeCover.scale.set(P.holeRadius, 1, P.holeRadius);
    holeCover.position.set(hole.x, 0, hole.z);

    if (block) {
      const pose = blockPose ?? { x: hole.x, z: hole.z, a: 0 };
      block.position.set(pose.x, level.block.height / 2, pose.z);
      block.rotation.y = -pose.a;
    }

    const ballOpacity = revealOpacity('ball');
    ballMaterial.opacity = ballOpacity;
    ballDepthMaterial.opacity = ballOpacity;
    for (const b of balls) {
      const { pos, scale } = b.sim.state;
      b.mesh.position.set(pos.x, pos.y, pos.z);
      b.mesh.scale.setScalar(P.ballRadius * scale);
      b.mesh.visible = scale > 0 && ballOpacity > 0;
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

  const touch = isTouchDevice();
  const input = createInput([
    createKeyboardSource(),
    ...(touch
      ? [
          createTouchJoystickSource(
            container,
            () => config.control.joystickRadius,
            () => controls.keys !== 'none',
          ),
        ]
      : []),
  ]);

  /** Head tracker; created once `controls.parallax` is first enabled. */
  let head = null;

  /** Active control scheme: `parallax` tilts the view, `slope` lets the tilt roll the ball, `keys` is 'force', 'tilt' or 'none'. */
  const controls = { ...DEFAULT_CONTROLS };
  const setControls = (changes) => {
    Object.assign(controls, changes);
    if (controls.parallax && !head) head = createHeadTracker();
  };
  setControls(level.controls);

  const onCue = (cue) => {
    if (cue.controls) setControls(cue.controls);
    if (cue.reveal) reveal[cue.reveal].active = true;
    if (cue.music) playMusic(cue.music);
  };
  const subtitles = createSubtitles(container, { onCue });
  subtitles.play(level.subtitles?.start);

  const idleHint = createIdleHint(container, touch ? 'Drag anywhere to move the ball' : undefined);

  /** Level `cues` not yet fired, each fired `at` seconds after the level starts. */
  const timedCues = [...(level.cues ?? [])].sort((a, b) => a.at - b.at);
  let elapsed = 0;
  const updateTimedCues = (dt) => {
    elapsed += dt;
    while (timedCues.length > 0 && timedCues[0].at <= elapsed) onCue(timedCues.shift());
  };

  /**
   * All simulated balls. `controlled` receives the control force; the others are fallen balls
   * that keep falling and shrinking until removed.
   */
  const balls = [];
  const getPlatform = () => platform;

  const spawnBall = (y) => {
    const sim = createBall(getPlatform);
    sim.reset(y);
    const mesh = new THREE.Mesh(ballGeometry, ballMaterial);
    mesh.castShadow = true;
    mesh.customDepthMaterial = ballDepthMaterial;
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
  let falls = 0;

  /** Drops a new controlled ball onto the start point from above the camera. */
  const dropNewBall = () => {
    controlled = spawnBall(camera.position.y + config.game.dropAboveCamera);
    falls += 1;
    if (falls === 1) subtitles.play(level.subtitles?.firstFall);
  };

  const gui = createDebugGui({
    getFace: () => head?.face ?? null,
    onRespawn: () => controlled.sim.reset(),
    levelIndex,
    onSelectLevel,
    onChange: (group, key) => {
      const terrainKeys = ['groundDepth', 'slabThickness'];
      const physicsKeys = ['holeRadius', 'ballRadius'];
      if ((group === 'terrain' && terrainKeys.includes(key)) || (group === 'physics' && physicsKeys.includes(key))) {
        rebuildTerrain();
      }
      if (group === 'camera' && key === 'viewMargin') resize();
    },
  });

  const keyTilt = { x: 0, y: 0 };
  const tilt = { x: 0, y: 0 };
  const dir = new THREE.Vector3();
  const accel = { x: 0, z: 0 };

  /** Combines head offset and eased keyboard tilt (`keys: 'tilt'` only) into `tilt`, clamped to the unit disc. */
  const updateTilt = (dt, keys) => {
    const C = config.control;
    const s = controls.keys === 'tilt' ? (C.invertForce ? -1 : 1) * C.keyboardTilt : 0;
    const k = 1 - Math.exp(-dt * C.keyboardEase);
    keyTilt.x += (-keys.x * s - keyTilt.x) * k;
    keyTilt.y += (keys.z * s - keyTilt.y) * k;

    const headOffset = controls.parallax && head ? head.offset : NO_TILT;
    tilt.x = headOffset.x + keyTilt.x;
    tilt.y = headOffset.y + keyTilt.y;
    const len = Math.hypot(tilt.x, tilt.y);
    if (len > 1) {
      tilt.x /= len;
      tilt.y /= len;
    }
  };

  /** Control acceleration on the ball: slope force (`slope`) plus direct key force (`keys: 'force'`). */
  const updateAccel = (keys) => {
    if (controls.slope) {
      slopeAccel(viewDirection(tilt, dir), accel);
    } else {
      accel.x = 0;
      accel.z = 0;
    }
    if (controls.keys === 'force') {
      accel.x += keys.x * config.control.keyForce;
      accel.z += keys.z * config.control.keyForce;
    }
  };

  const projected = new THREE.Vector3();
  const screenPoint = { x: 0, y: 0 };
  /** Frame view for `onFrame`; `toScreen` returns a shared point object. */
  const view = {
    get platform() {
      return platform;
    },
    toScreen(x, y, z) {
      projected.set(x, y, z).project(camera);
      screenPoint.x = ((projected.x + 1) / 2) * container.clientWidth;
      screenPoint.y = ((1 - projected.y) / 2) * container.clientHeight;
      return screenPoint;
    },
    reveal(name) {
      reveal[name].active = true;
    },
    placeBlock(x, z, a) {
      blockPose = { x, z, a };
    },
  };

  let accumulator = 0;
  let respawnTimer = 0;
  let completed = false;
  let last = performance.now();
  let frame = 0;

  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    head?.update(dt);
    subtitles.update(dt);
    updateTimedCues(dt);
    updateReveal(dt);
    const keys = input.sample();
    idleHint.update(dt, controls.keys !== 'none' && !completed && keys.x === 0 && keys.z === 0);
    updateTilt(dt, keys);
    updateAccel(keys);

    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      for (const b of balls) b.sim.step(FIXED_DT, b === controlled ? accel : NO_ACCEL);
      onStep?.(FIXED_DT, controlled.sim.state);
      accumulator -= FIXED_DT;
    }

    const state = controlled.sim.state;
    if (state.sunk === 'goal') {
      respawnTimer += dt;
      if (respawnTimer >= config.game.respawnDelay) {
        respawnTimer = 0;
        if (!onComplete) {
          controlled.sim.reset();
        } else if (!completed) {
          completed = true;
          onComplete();
        }
      }
    } else if (state.sunk === 'fell' || state.pos.y < -config.terrain.groundDepth) {
      dropNewBall();
    }

    for (const b of [...balls]) {
      if (b !== controlled && b.sim.state.sunk === 'fell') removeBall(b);
    }

    placeCamera(controls.parallax ? tilt : NO_TILT);
    if (onFrame) {
      camera.updateMatrixWorld();
      onFrame(view);
    }
    syncVisuals();
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    gui.dispose();
    input.dispose();
    head?.dispose();
    subtitles.dispose();
    idleHint.dispose();
    platformMesh.geometry.dispose();
    ground.geometry.dispose();
    disposables.forEach((d) => d.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  };
}

import GUI from 'lil-gui';
import { config, persistedConfig, saveConfig, assignConfig } from './config.js';
import { levels } from './levels.js';

/** Controller ranges per config group: [min, max, step]. Booleans need no entry. */
const RANGES = {
  physics: {
    gravity: [1, 100, 0.5],
    rollingFriction: [0, 0.5, 0.005],
    linearDrag: [0, 5, 0.05],
    restitution: [0, 1, 0.01],
    ballRadius: [0.2, 0.95, 0.01],
    holeRadius: [0.3, 0.99, 0.01],
    holeDepth: [0.1, 4, 0.05],
  },
  control: {
    tiltForce: [0, 3, 0.05],
    deadZoneDeg: [0, 15, 0.5],
    keyboardTilt: [0, 1, 0.01],
    keyboardEase: [0.5, 30, 0.5],
    keyForce: [0, 40, 0.5],
    joystickRadius: [10, 200, 1],
  },
  terrain: {
    groundDepth: [0.5, 20, 0.25],
    slabThickness: [0.05, 3, 0.05],
    dotSpacing: [0.1, 2, 0.01],
    dotRadius: [0.01, 0.5, 0.005],
  },
  camera: {
    maxTiltDeg: [0, 80, 1],
    viewMargin: [0.5, 3, 0.01],
    pivotDepth: [0, 1, 0.01],
  },
  head: {
    gain: [0.5, 10, 0.1],
    neutralX: [0, 1, 0.005],
    neutralY: [0, 1, 0.005],
    smoothing: [1, 40, 0.5],
  },
  lighting: {
    ambient: [0, 4, 0.05],
    sun: [0, 4, 0.05],
    sunAzimuthDeg: [0, 360, 1],
    sunElevationDeg: [0, 90, 1],
    shadowOpacity: [0, 1, 0.01],
    shadowRadius: [0, 10, 0.1],
  },
  game: {
    respawnDelay: [0, 5, 0.05],
    fallShrinkTime: [0, 10, 0.1],
    fallTerminalSpeed: [1, 60, 0.5],
    fallHorizontalDrag: [0, 10, 0.1],
    dropAboveCamera: [0, 50, 0.5],
    revealTime: [0, 10, 0.1],
    levelFadeTime: [0, 5, 0.1],
  },
  subtitles: {
    fadeTime: [0, 3, 0.05],
    gap: [0, 3, 0.05],
  },
  props: {
    density: [0.01, 2, 0.01],
    ballMass: [0.1, 10, 0.1],
    friction: [0, 1, 0.01],
    angularDrag: [0, 10, 0.1],
    restitution: [0, 1, 0.01],
  },
};

/** Dropdown choices per config group. String values starting with '#' get a color picker. */
const OPTIONS = {
  terrain: {
    texture: ['dots', 'plain'],
  },
};

const addController = (folder, group, values, key) => {
  const range = RANGES[group]?.[key];
  const options = OPTIONS[group]?.[key];
  if (range) return folder.add(values, key, ...range);
  if (options) return folder.add(values, key, options);
  if (typeof values[key] === 'string' && values[key].startsWith('#')) return folder.addColor(values, key);
  return folder.add(values, key);
};

const TOGGLE_KEY = 'Backquote';
const FLASH_MS = 1500;

/** Panel visibility, shared by successive panels; starts from `?debug` in the URL. */
let visible = new URLSearchParams(window.location.search).has('debug');

/** Level dropdown choices: label → level index; the ending is index `levels.length`. */
const levelOptions = () => ({
  ...Object.fromEntries(levels.map((l, i) => [`${i + 1} · ${l.platform.type}`, i])),
  ending: levels.length,
});

/**
 * Debug panel for every value in `config`. Hidden unless the URL has `?debug`; ` (backquote) toggles it.
 * `onChange(group, key)` fires after any edit; `getFace()` returns the head tracker's current face position.
 * `onSelectLevel(index)` fires when another level is picked; `levelIndex` is the current one.
 */
export function createDebugGui({ onChange, getFace, onRespawn, levelIndex, onSelectLevel }) {
  const gui = new GUI({ title: 'perspective · debug' });
  gui.domElement.style.zIndex = '10';

  if (onSelectLevel) {
    gui
      .add({ level: levelIndex }, 'level', levelOptions())
      .onChange((index) => index !== levelIndex && onSelectLevel(index));
  }

  for (const [group, values] of Object.entries(config)) {
    const folder = gui.addFolder(group);
    for (const key of Object.keys(values)) {
      addController(folder, group, values, key).onChange(() => onChange(group, key));
    }
    if (group === 'head') {
      folder.add({ 'calibrate center': () => calibrate() }, 'calibrate center');
    }
  }

  const calibrate = () => {
    const face = getFace();
    if (!face) return;
    config.head.neutralX = face.x;
    config.head.neutralY = face.y;
    refresh();
    onChange('head', 'neutralX');
  };

  const refresh = () => gui.controllersRecursive().forEach((c) => c.updateDisplay());

  const flash = (ctrl, label, text) => {
    ctrl.name(text);
    setTimeout(() => ctrl.name(label), FLASH_MS);
  };

  const actions = {
    save: async () => {
      try {
        await saveConfig();
        flash(saveCtrl, 'save', 'saved ✓');
      } catch (err) {
        console.error('[perspective]', err);
        flash(saveCtrl, 'save', 'save failed ✗');
      }
    },
    revert: () => {
      assignConfig(structuredClone(persistedConfig));
      refresh();
      for (const [group, values] of Object.entries(config)) {
        for (const key of Object.keys(values)) onChange(group, key);
      }
    },
    respawn: () => onRespawn(),
  };
  const saveCtrl = gui.add(actions, 'save');
  gui.add(actions, 'revert').name('revert to saved');
  gui.add(actions, 'respawn').name('respawn ball');

  gui.show(visible);

  const onKey = (e) => {
    if (e.code !== TOGGLE_KEY) return;
    visible = !visible;
    gui.show(visible);
  };
  window.addEventListener('keydown', onKey);

  return {
    dispose() {
      window.removeEventListener('keydown', onKey);
      gui.destroy();
    },
  };
}

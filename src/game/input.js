const KEY_VECTORS = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

const isTextEntry = (el) =>
  el instanceof HTMLElement && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');

/** Keyboard input source: WASD / arrow keys. Ignores keys typed into text fields. */
export function createKeyboardSource(target = window) {
  const held = new Set();

  const onDown = (e) => {
    if (!(e.code in KEY_VECTORS) || isTextEntry(e.target)) return;
    e.preventDefault();
    held.add(e.code);
  };
  const onUp = (e) => held.delete(e.code);
  const onBlur = () => held.clear();

  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  window.addEventListener('blur', onBlur);

  return {
    /** Adds this source's contribution to `out` ({ x, z }). */
    read(out) {
      for (const code of held) {
        const [x, z] = KEY_VECTORS[code];
        out.x += x;
        out.z += z;
      }
    },
    dispose() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}

/**
 * Combines input sources into one horizontal control vector with length <= 1.
 * Each source implements `read(out)` and `dispose()`; x is screen-right, z is screen-down.
 */
export function createInput(sources) {
  const vec = { x: 0, z: 0 };
  return {
    sample() {
      vec.x = 0;
      vec.z = 0;
      for (const s of sources) s.read(vec);
      const len = Math.hypot(vec.x, vec.z);
      if (len > 1) {
        vec.x /= len;
        vec.z /= len;
      }
      return vec;
    },
    dispose() {
      for (const s of sources) s.dispose();
    },
  };
}

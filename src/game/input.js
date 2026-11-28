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

/** True on touch-first devices (no hover, coarse pointer). */
export const isTouchDevice = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;

/**
 * Hidden touch joystick: a touch anywhere on `target` sets the origin; the drag offset divided by
 * `radius()` (CSS px, clamped to length 1) is the control vector. Touches are ignored while `enabled()` is false.
 */
export function createTouchJoystickSource(target, radius, enabled = () => true) {
  let id = null;
  let ox = 0;
  let oy = 0;
  let dx = 0;
  let dy = 0;

  const onDown = (e) => {
    if (id !== null || e.pointerType === 'mouse' || !enabled()) return;
    id = e.pointerId;
    ox = e.clientX;
    oy = e.clientY;
    dx = 0;
    dy = 0;
    target.setPointerCapture?.(id);
    e.preventDefault();
  };
  const onMove = (e) => {
    if (e.pointerId !== id) return;
    dx = e.clientX - ox;
    dy = e.clientY - oy;
    e.preventDefault();
  };
  const onUp = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    dx = 0;
    dy = 0;
  };
  const onBlur = () => {
    id = null;
    dx = 0;
    dy = 0;
  };

  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', onBlur);

  return {
    read(out) {
      if (id === null) return;
      if (!enabled()) {
        id = null;
        return;
      }
      const r = Math.max(radius(), 1);
      let x = dx / r;
      let z = dy / r;
      const len = Math.hypot(x, z);
      if (len > 1) {
        x /= len;
        z /= len;
      }
      out.x += x;
      out.z += z;
    },
    dispose() {
      target.removeEventListener('pointerdown', onDown);
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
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

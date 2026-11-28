const IDLE_SECONDS = 10;
const FADE_SECONDS = 0.6;

/** Gray hint at the bottom of `container`, shown after `IDLE_SECONDS` without control input. */
export function createIdleHint(container, text = 'Use WASD / Arrow Keys to move the ball') {
  const el = document.createElement('div');
  el.textContent = text;
  Object.assign(el.style, {
    position: 'absolute',
    left: '0',
    right: '0',
    bottom: '32px',
    padding: '0 16px',
    textAlign: 'center',
    color: '#888',
    font: '400 clamp(14px, 1.6vw, 18px)/1.4 system-ui, sans-serif',
    letterSpacing: '0.03em',
    opacity: '0',
    transition: `opacity ${FADE_SECONDS}s ease`,
    pointerEvents: 'none',
    userSelect: 'none',
    zIndex: '5',
  });
  container.appendChild(el);

  let idle = 0;
  let shown = false;

  return {
    /** Advances the idle timer by `dt` seconds; `active` is false when there was input or input is disabled. */
    update(dt, active) {
      idle = active ? idle + dt : 0;
      const show = idle >= IDLE_SECONDS;
      if (show !== shown) {
        shown = show;
        el.style.opacity = show ? '1' : '0';
      }
    },
    dispose() {
      el.remove();
    },
  };
}

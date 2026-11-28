import { config } from './config.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * Centered text overlay inside `container` that plays queued lines in order.
 * Each line `{ text, duration, wait?, cue? }` fades in over `subtitles.fadeTime`, holds for `duration` seconds,
 * fades out, then waits `subtitles.gap` plus `wait` seconds (default 0) before the next line.
 * `cue` ({ delay?, from?, ... }) is passed to `onCue(cue)` `delay` seconds (default 0) after the line has
 * fully faded in, or after its fade-in starts with `from: 'start'`.
 */
export function createSubtitles(container, { onCue } = {}) {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'absolute',
    left: '0',
    right: '0',
    top: '50%',
    transform: 'translateY(-50%)',
    padding: '0 16px',
    textAlign: 'center',
    color: '#fff',
    mixBlendMode: 'difference',
    font: 'italic 400 clamp(18px, 3.2vw, 34px)/1.4 Georgia, "Times New Roman", serif',
    letterSpacing: '0.03em',
    opacity: '0',
    pointerEvents: 'none',
    userSelect: 'none',
    zIndex: '5',
  });
  container.appendChild(el);

  const queue = [];
  let current = null;
  let t = 0;
  let cued = false;

  const fireCue = () => {
    if (cued || !current.cue) return;
    cued = true;
    onCue?.(current.cue);
  };

  return {
    /** Appends `lines` to the queue. */
    play(lines = []) {
      queue.push(...lines);
    },
    /** Advances playback by `dt` seconds. */
    update(dt) {
      if (!current) {
        if (queue.length === 0) return;
        current = queue.shift();
        t = 0;
        cued = false;
        el.textContent = current.text;
      }

      const { fadeTime, gap } = config.subtitles;
      t += dt;
      const end = fadeTime * 2 + current.duration;
      const { cue } = current;
      if (cue && t >= (cue.from === 'start' ? 0 : fadeTime) + (cue.delay ?? 0)) fireCue();

      const visible = fadeTime > 0 ? clamp01(Math.min(t, end - t) / fadeTime) : Number(t < end);
      el.style.opacity = String(visible);

      if (t >= end + gap + (current.wait ?? 0)) {
        fireCue();
        current = null;
      }
    },
    dispose() {
      el.remove();
    },
  };
}

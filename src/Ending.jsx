import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Game from './game/Game.jsx';
import { config } from './game/config.js';
import { createProps } from './game/props.js';

/** Ending items in display order; `wait` is the pause (s) after an item has faded in before the next starts. */
const items = [
  { key: 'thanks', wait: 1 },
  { key: 'title', wait: 2 },
  { key: 'author', wait: 1 },
  { key: 'credit', wait: 0 },
  { key: 'buttons', wait: 0 },
];

export const serif = 'Georgia, "Times New Roman", serif';
export const small = {
  font: `italic 400 clamp(14px, 2.2vw, 22px)/1.4 ${serif}`,
  letterSpacing: '0.03em',
};

/** Platform height (world units) of the ending's viewport platform. */
const PLATFORM_HEIGHT = 14;
/** Box over the hidden hole: half width, height (world units) and the color of its +x face. */
const BLOCK = { half: 1, height: 1.5, shade: '#c4c4c4' };
/** Ball start as [u, v] fractions of the screen. */
const BALL_START = [0.25, 0.75];
/** Gap (px) kept between the box and any text, button or screen edge. */
const CLEAR_PX = 24;
/** Bottom band (px) kept clear for the idle hint. */
const HINT_PX = 72;

/**
 * Random [u, v] screen fraction for the box center, `size` px wide, whose box (plus `CLEAR_PX`) misses every rect
 * in `avoid` and the ball start. Falls back to the lower-right corner.
 */
const pickHoleSpot = (width, height, size, avoid) => {
  const pad = size / 2 + CLEAR_PX;
  const ballX = BALL_START[0] * width;
  const ballY = BALL_START[1] * height;
  for (let i = 0; i < 500; i++) {
    const x = pad + Math.random() * Math.max(0, width - 2 * pad);
    const y = pad + Math.random() * Math.max(0, height - HINT_PX - 2 * pad);
    if (Math.hypot(x - ballX, y - ballY) < 2 * pad) continue;
    const hit = avoid.some((r) => x + pad > r.left && x - pad < r.right && y + pad > r.top && y - pad < r.bottom);
    if (!hit) return [x / width, y / height];
  }
  return [(width - pad) / width, (height - HINT_PX - pad) / height];
};

/** Underlined upright letters for titles inside the italic credit line. */
const musicLink = { textDecoration: 'underline', fontStyle: 'normal' };

/** Start time (ms) of each item for a first item at `delayMs`, plus the time all items have faded in. */
const schedule = (delayMs, fadeMs) => {
  const starts = [];
  let at = delayMs;
  for (const item of items) {
    starts.push(at);
    at += fadeMs + item.wait * 1000;
  }
  return { starts, done: starts[starts.length - 1] + fadeMs };
};

/** `text` as one inline-block span per non-space character, bound as `${name}-${index}`. */
function Letters({ text, name, bind, style }) {
  return [...text].map((ch, i) =>
    ch === ' ' ? (
      ' '
    ) : (
      <span key={i} ref={bind(`${name}-${i}`)} style={{ display: 'inline-block', ...style }}>
        {ch}
      </span>
    ),
  );
}

/** Borderless text button; text shadow on hover while enabled. */
export function TextButton({ children, disabled, onClick, ref }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      style={{
        ...small,
        fontStyle: 'normal',
        background: 'none',
        border: 'none',
        padding: '0.3em 0.8em',
        color: 'inherit',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.35 : 1,
        outline: 'none',
        textShadow: hover && !disabled ? '0 2px 8px rgba(0, 0, 0, 0.45)' : 'none',
        transition: 'text-shadow 150ms ease-out',
      }}
    >
      {children}
    </button>
  );
}

/**
 * End screen over a white playground scene. Items fade in one by one over `subtitles.fadeTime`,
 * starting `delay` seconds after mount, and stay; once all are in, a ball appears in the lower-left quadrant
 * with key force control and parallax, and every letter of the text lines and each button becomes a rigid prop
 * (`createProps`) the ball can push.
 * A hidden hole lies at a random spot clear of text and buttons under a white box (`BLOCK`) whose only visible face
 * is its shaded right side; the ball can push the box, and the hole is revealed once the box moves;
 * `onComplete()` fires after the ball scores in it.
 * `onReplay()` fires from the Replay button.
 */
export default function Ending({ delay = 0, onReplay, onComplete, levelIndex, onSelectLevel }) {
  const [shown, setShown] = useState(0);
  const fadeMs = Math.max(0, config.subtitles.fadeTime) * 1000;
  const delayMs = Math.max(0, delay) * 1000;

  const rootRef = useRef(null);
  /** Prop elements, keyed by name. */
  const els = useRef({});
  const bind = (name) => (el) => {
    els.current[name] = el;
  };
  /** Hole center as [u, v] fractions of the screen; the game mounts once it is placed. */
  const [holeAt, setHoleAt] = useState(null);

  useLayoutEffect(() => {
    const box = rootRef.current.getBoundingClientRect();
    const avoid = Object.values(els.current)
      .filter(Boolean)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top };
      });
    const size = ((2 * BLOCK.half) / PLATFORM_HEIGHT) * box.height;
    setHoleAt(pickHoleSpot(box.width, box.height, size, avoid));
  }, []);

  const level = useMemo(
    () => ({
      platform: { type: 'viewport', height: PLATFORM_HEIGHT, start: BALL_START, hole: holeAt },
      backdrop: 'white',
      block: BLOCK,
      controls: { parallax: false, slope: false, keys: 'none' },
      hidden: ['ball', 'hole'],
      cues: [
        {
          at: schedule(delayMs, fadeMs).done / 1000,
          reveal: 'ball',
          controls: { parallax: true, keys: 'force' },
        },
      ],
    }),
    [delayMs, fadeMs, holeAt],
  );

  const props = useRef(null);
  props.current ??= createProps();
  const viewRef = useRef(null);

  /** Turns each prop element into a body at its current layout box, mapped onto the platform. */
  const activate = useCallback(() => {
    const view = viewRef.current;
    const root = rootRef.current;
    if (!view || !root || props.current.bodies.length > 0) return;
    const box = root.getBoundingClientRect();
    const { width, depth } = view.platform;
    const kx = width / box.width;
    const kz = depth / box.height;
    for (const [name, el] of Object.entries(els.current)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const sx = r.left + r.width / 2 - box.left;
      const sy = r.top + r.height / 2 - box.top;
      props.current.add({
        x: (sx - box.width / 2) * kx,
        z: (sy - box.height / 2) * kz,
        hx: (r.width / 2) * kx,
        hz: (r.height / 2) * kz,
        el,
        name,
        sx,
        sy,
      });
    }
    const { hole } = view.platform;
    props.current.add({ x: hole.x, z: hole.z, hx: BLOCK.half, hz: BLOCK.half, name: 'block' });
  }, []);

  useEffect(() => {
    const { starts, done } = schedule(delayMs, fadeMs);
    const timers = starts.map((at, i) => setTimeout(() => setShown(i + 1), at));
    timers.push(setTimeout(activate, done));
    return () => timers.forEach(clearTimeout);
  }, [delayMs, fadeMs, activate]);

  const onStep = useCallback((dt, ball) => {
    if (props.current.bodies.length > 0) props.current.step(dt, ball);
  }, []);

  const holeRevealed = useRef(false);

  /** Places each prop element at its body's projected position and angle and the box at its body; reveals the hole once the box moves. */
  const onFrame = useCallback((view) => {
    viewRef.current = view;
    props.current.setBounds(view.platform.width, view.platform.depth);
    for (const b of props.current.bodies) {
      if (b.name === 'block') {
        view.placeBlock(b.x, b.z, b.a);
        if (!holeRevealed.current && (b.vx || b.vz || b.w)) {
          holeRevealed.current = true;
          view.reveal('hole');
        }
        continue;
      }
      const p = view.toScreen(b.x, 0, b.z);
      b.el.style.transform = `translate(${p.x - b.sx}px, ${p.y - b.sy}px) rotate(${b.a}rad)`;
    }
  }, []);

  const isShown = (key) => shown > items.findIndex((item) => item.key === key);
  const fade = (key) => ({
    opacity: isShown(key) ? 1 : 0,
    transition: `opacity ${fadeMs}ms ease-in-out`,
  });

  return (
    <div ref={rootRef} style={{ position: 'fixed', inset: 0, background: '#fff' }}>
      <div style={{ position: 'absolute', inset: 0 }}>
        {holeAt && (
          <Game
            level={level}
            onComplete={onComplete}
            levelIndex={levelIndex}
            onSelectLevel={onSelectLevel}
            onStep={onStep}
            onFrame={onFrame}
          />
        )}
      </div>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          color: '#000',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 16px',
          textAlign: 'center',
          userSelect: 'none',
          pointerEvents: 'none',
          zIndex: 6,
        }}
      >
        <div style={{ ...small, ...fade('thanks') }}>
          <Letters text="Thank you for playing" name="thanks" bind={bind} />
        </div>
        <div
          style={{
            font: `400 clamp(40px, 9vw, 96px)/1.2 ${serif}`,
            letterSpacing: '0.08em',
            margin: '0.2em 0',
            ...fade('title'),
          }}
        >
          <Letters text="Perspective" name="title" bind={bind} />
        </div>
        <div style={{ ...small, ...fade('author') }}>
          <Letters text="A game by Leon Ng" name="author" bind={bind} />
        </div>
        <div
          style={{
            display: 'flex',
            gap: '1.5em',
            marginTop: '2.5em',
            pointerEvents: isShown('buttons') ? 'auto' : 'none',
            ...fade('buttons'),
          }}
        >
          <TextButton ref={bind('replay')} onClick={onReplay}>
            Replay
          </TextButton>
          <TextButton ref={bind('leaderboard')} disabled>
            Leaderboard
          </TextButton>
        </div>
        <div
          style={{
            ...small,
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 'max(24px, env(safe-area-inset-bottom))',
            fontSize: 'clamp(12px, 1.6vw, 16px)',
            pointerEvents: isShown('credit') ? 'auto' : 'none',
            ...fade('credit'),
          }}
        >
          <div style={{ marginBottom: '0.4em' }}>
            <Letters text="🎵" name="musicIcon" bind={bind} />{' '}
            <a
              href="https://vincerubinetti.bandcamp.com/album/the-music-of-3blue1brown"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'inherit' }}
            >
              <Letters text="Wading" name="track" bind={bind} style={musicLink} />{' '}
              <Letters text="by Vincent Rubinetti," name="artist" bind={bind} style={{ textDecoration: 'underline' }} />{' '}
              <Letters text="The music of 3Blue1Brown" name="album" bind={bind} style={musicLink} />
            </a>
          </div>
          <Letters text="Submission for" name="credit" bind={bind} />{' '}
          <a
            href="https://online.hackpompey.co.uk"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'inherit' }}
          >
            <Letters text="Hack Pompey Online 2026" name="link" bind={bind} style={{ textDecoration: 'underline' }} />
          </a>
        </div>
      </div>
    </div>
  );
}

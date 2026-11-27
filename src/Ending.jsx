import { useEffect, useMemo, useState } from 'react';
import Game from './game/Game.jsx';
import { config } from './game/config.js';

/** Ending items in display order; `wait` is the pause (s) after an item has faded in before the next starts. */
const items = [
  { key: 'thanks', wait: 1 },
  { key: 'title', wait: 2 },
  { key: 'author', wait: 1 },
  { key: 'credit', wait: 0 },
  { key: 'buttons', wait: 0 },
];

const serif = 'Georgia, "Times New Roman", serif';
const small = {
  font: `italic 400 clamp(14px, 2.2vw, 22px)/1.4 ${serif}`,
  letterSpacing: '0.03em',
};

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

/** Borderless text button; text shadow on hover while enabled. */
function TextButton({ children, disabled, onClick }) {
  const [hover, setHover] = useState(false);
  return (
    <button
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
 * with key force control and parallax. `onReplay()` fires from the Replay button.
 */
export default function Ending({ delay = 0, onReplay, levelIndex, onSelectLevel }) {
  const [shown, setShown] = useState(0);
  const fadeMs = Math.max(0, config.subtitles.fadeTime) * 1000;
  const delayMs = Math.max(0, delay) * 1000;

  const level = useMemo(
    () => ({
      platform: { type: 'viewport', height: 14, start: [0.25, 0.75] },
      backdrop: 'white',
      controls: { parallax: false, slope: false, keys: 'none' },
      hidden: ['ball'],
      cues: [
        {
          at: schedule(delayMs, fadeMs).done / 1000,
          reveal: 'ball',
          controls: { parallax: true, keys: 'force' },
        },
      ],
    }),
    [delayMs, fadeMs],
  );

  useEffect(() => {
    const timers = schedule(delayMs, fadeMs).starts.map((at, i) => setTimeout(() => setShown(i + 1), at));
    return () => timers.forEach(clearTimeout);
  }, [delayMs, fadeMs]);

  const isShown = (key) => shown > items.findIndex((item) => item.key === key);
  const fade = (key) => ({
    opacity: isShown(key) ? 1 : 0,
    transition: `opacity ${fadeMs}ms ease-in-out`,
  });

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#fff' }}>
      <div style={{ position: 'absolute', inset: 0 }}>
        <Game level={level} levelIndex={levelIndex} onSelectLevel={onSelectLevel} />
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
        <div style={{ ...small, ...fade('thanks') }}>Thank you for playing</div>
        <div
          style={{
            font: `400 clamp(40px, 9vw, 96px)/1.2 ${serif}`,
            letterSpacing: '0.08em',
            margin: '0.2em 0',
            ...fade('title'),
          }}
        >
          Perspective
        </div>
        <div style={{ ...small, ...fade('author') }}>A game by Leon Ng</div>
        <div
          style={{
            display: 'flex',
            gap: '1.5em',
            marginTop: '2.5em',
            pointerEvents: isShown('buttons') ? 'auto' : 'none',
            ...fade('buttons'),
          }}
        >
          <TextButton onClick={onReplay}>Replay</TextButton>
          <TextButton disabled>Leaderboard</TextButton>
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
          Submission for{' '}
          <a
            href="https://online.hackpompey.co.uk"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'inherit' }}
          >
            Hack Pompey Online 2026
          </a>
        </div>
      </div>
    </div>
  );
}

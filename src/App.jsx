import { useCallback, useEffect, useRef, useState } from 'react';
import Game from './game/Game.jsx';
import { levels } from './game/levels.js';
import { config } from './game/config.js';

/** Index of the level given by `?level=N` (1-based), else 0. */
const initialLevel = () => {
  const n = Number.parseInt(new URLSearchParams(window.location.search).get('level'), 10);
  return n >= 1 && n <= levels.length ? n - 1 : 0;
};

/** Level sequence; level changes fade to white and back over `game.levelFadeTime` each way. */
export default function App() {
  const [index, setIndex] = useState(initialLevel);
  const [whiteout, setWhiteout] = useState(false);
  const [fadeMs, setFadeMs] = useState(0);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const goTo = useCallback((next) => {
    if (timer.current !== null) return;
    const ms = Math.max(0, config.game.levelFadeTime) * 1000;
    setFadeMs(ms);
    setWhiteout(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setIndex(next);
      setWhiteout(false);
    }, ms);
  }, []);

  const hasNext = index + 1 < levels.length;
  const next = useCallback(() => goTo(index + 1), [goTo, index]);

  return (
    <>
      <Game
        key={index}
        level={levels[index]}
        levelIndex={index}
        onComplete={hasNext ? next : undefined}
        onSelectLevel={goTo}
      />
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: '#fff',
          opacity: whiteout ? 1 : 0,
          transition: `opacity ${fadeMs}ms ease-in-out`,
          pointerEvents: 'none',
          zIndex: 8,
        }}
      />
    </>
  );
}

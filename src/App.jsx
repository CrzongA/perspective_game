import { useCallback, useState } from 'react';
import Game from './game/Game.jsx';
import { levels } from './game/levels.js';

/** Index of the level given by `?level=N` (1-based), else 0. */
const initialLevel = () => {
  const n = Number.parseInt(new URLSearchParams(window.location.search).get('level'), 10);
  return n >= 1 && n <= levels.length ? n - 1 : 0;
};

export default function App() {
  const [index, setIndex] = useState(initialLevel);
  const hasNext = index + 1 < levels.length;
  const next = useCallback(() => setIndex((i) => i + 1), []);

  return (
    <Game
      key={index}
      level={levels[index]}
      levelIndex={index}
      onComplete={hasNext ? next : undefined}
      onSelectLevel={setIndex}
    />
  );
}

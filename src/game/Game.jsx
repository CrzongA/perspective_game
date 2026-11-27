import { useEffect, useRef } from 'react';
import { startGame } from './engine.js';

/**
 * Full-viewport game canvas for a single level; `onComplete` fires after the level is scored.
 * `levelIndex` and `onSelectLevel(index)` feed the debug panel's level selector.
 */
export default function Game({ level, onComplete, levelIndex, onSelectLevel }) {
  const containerRef = useRef(null);

  useEffect(
    () => startGame(containerRef.current, level, { onComplete, levelIndex, onSelectLevel }),
    [level, onComplete, levelIndex, onSelectLevel],
  );

  return <div ref={containerRef} style={{ position: 'relative', width: '100%', height: '100%' }} />;
}

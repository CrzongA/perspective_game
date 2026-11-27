import { useEffect, useRef } from 'react';
import { startGame } from './engine.js';

/** Full-viewport game canvas for a single level. */
export default function Game({ level }) {
  const containerRef = useRef(null);

  useEffect(() => startGame(containerRef.current, level), [level]);

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
}

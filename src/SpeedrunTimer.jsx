import { useEffect, useState } from 'react';
import { serif } from './Ending.jsx';
import { formatTime } from './time.js';

/** Small top-right timer showing `getElapsed()` (ms), refreshed every animation frame. */
export default function SpeedrunTimer({ getElapsed }) {
  const [ms, setMs] = useState(getElapsed);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      setMs(getElapsed());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [getElapsed]);

  return (
    <div
      style={{
        position: 'fixed',
        top: 'max(12px, env(safe-area-inset-top))',
        right: 16,
        font: `400 clamp(20px, 2.8vw, 30px)/1 ${serif}`,
        letterSpacing: '0.03em',
        fontVariantNumeric: 'tabular-nums lining-nums',
        color: '#fff',
        mixBlendMode: 'difference',
        pointerEvents: 'none',
        userSelect: 'none',
        zIndex: 9,
      }}
    >
      {formatTime(ms)}
    </div>
  );
}

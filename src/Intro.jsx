import { useEffect } from 'react';
import { serif } from './Ending.jsx';

/** Time in seconds the title stays after fading in. */
const HOLD = 2;

/** Opening screen with a centered title; `onComplete()` fires `delay + HOLD` seconds after mount. */
export default function Intro({ delay = 0, onComplete }) {
  useEffect(() => {
    const timer = setTimeout(onComplete, (Math.max(0, delay) + HOLD) * 1000);
    return () => clearTimeout(timer);
  }, [delay, onComplete]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#fff',
        color: '#000',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 16px',
        textAlign: 'center',
        userSelect: 'none',
        font: `400 clamp(20px, 3.6vw, 38px)/1.3 ${serif}`,
        letterSpacing: '0.03em',
      }}
    >
      Use front camera and headphones for best experience.
    </div>
  );
}

import { levels } from './game/levels.js';
import { TextButton, serif, small } from './Ending.jsx';
import { formatTime } from './time.js';

/**
 * Results page: total time and per-level times (`times[i]` in ms, missing for unplayed levels),
 * with Speedrun! and Replay buttons at the bottom and a Return button (`onReturn`) at the top left.
 */
export default function Results({ times, onSpeedrun, onReplay, onReturn }) {
  const total = times.reduce((sum, t) => sum + (t ?? 0), 0);
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#fff',
        color: '#000',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 16px',
        textAlign: 'center',
        userSelect: 'none',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 'max(12px, env(safe-area-inset-top))',
          left: 16,
        }}
      >
        <TextButton onClick={onReturn}>Return</TextButton>
      </div>
      <div style={{ font: `400 clamp(24px, 4.5vw, 48px)/1.3 ${serif}`, letterSpacing: '0.03em' }}>
        Total Time Used: <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatTime(total)}</span>
      </div>
      <div style={{ ...small, fontStyle: 'normal', marginTop: '1.2em' }}>
        {levels.map((level, i) => (
          <div key={i}>
            {level.name}:{' '}
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              {times[i] === undefined ? '—' : formatTime(times[i])}
            </span>
          </div>
        ))}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: 'max(32px, env(safe-area-inset-bottom))',
          display: 'flex',
          justifyContent: 'center',
          gap: '1.5em',
        }}
      >
        <TextButton onClick={onSpeedrun}>Speedrun!</TextButton>
        <TextButton onClick={onReplay}>Replay</TextButton>
      </div>
    </div>
  );
}

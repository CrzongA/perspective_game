import { useCallback, useEffect, useRef, useState } from 'react';
import Game from './game/Game.jsx';
import Intro from './Intro.jsx';
import Ending from './Ending.jsx';
import Results from './Results.jsx';
import SpeedrunTimer from './SpeedrunTimer.jsx';
import { levels } from './game/levels.js';
import { config } from './game/config.js';

/** Screen indices before and after the levels. */
const INTRO = -1;
const ENDING = levels.length;
const RESULTS = levels.length + 1;

const isLevel = (index) => index >= 0 && index < levels.length;

/** Screen on page load: the level given by `?level=N` (1-based, from 2), else the intro. */
const initialScreen = () => {
  const n = Number.parseInt(new URLSearchParams(window.location.search).get('level'), 10);
  return n >= 2 && n <= levels.length ? n - 1 : INTRO;
};

/** Duration in ms of each half of the white fade. */
const fadeDuration = () => Math.max(0, config.game.levelFadeTime) * 1000;

/**
 * Intro (index -1), level sequence, ending screen (index `levels.length`), then results page (`levels.length + 1`).
 * Screen changes fade to white and back over `game.levelFadeTime` each way; the intro fades in from white.
 * A level's time runs from its mount to its scoring (`onComplete` time minus `game.respawnDelay`).
 */
export default function App() {
  const [index, setIndex] = useState(initialScreen);
  const [whiteout, setWhiteout] = useState(() => index === INTRO);
  const [fadeMs, setFadeMs] = useState(0);
  /** Time per level in ms for the current run; unplayed levels are missing. */
  const [times, setTimes] = useState([]);
  const [speedrun, setSpeedrun] = useState(false);
  const timer = useRef(null);
  /** `performance.now()` at the current level's mount, or null outside a running level. */
  const levelStart = useRef(isLevel(index) ? performance.now() : null);
  const timesRef = useRef(times);
  timesRef.current = times;

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Fades the intro in once the initial white overlay has painted. */
  useEffect(() => {
    if (index !== INTRO) return undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setFadeMs(fadeDuration());
        setWhiteout(false);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const goTo = useCallback((next, beforeSwitch) => {
    if (timer.current !== null) return;
    const ms = fadeDuration();
    levelStart.current = null;
    setFadeMs(ms);
    setWhiteout(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      beforeSwitch?.();
      levelStart.current = isLevel(next) ? performance.now() : null;
      setIndex(next);
      setWhiteout(false);
    }, ms);
  }, []);

  const next = useCallback(() => {
    if (levelStart.current !== null) {
      const ms = Math.max(0, performance.now() - levelStart.current - config.game.respawnDelay * 1000);
      const updated = [...timesRef.current];
      updated[index] = ms;
      timesRef.current = updated;
      setTimes(updated);
    }
    goTo(index + 1);
  }, [goTo, index]);

  const showResults = useCallback(() => goTo(RESULTS), [goTo]);
  const showEnding = useCallback(() => goTo(ENDING), [goTo]);
  const startFirstLevel = useCallback(() => goTo(0), [goTo]);

  /** Restarts at level 1 with cleared times; `speed` shows the speedrun timer. */
  const restart = useCallback(
    (speed) =>
      goTo(0, () => {
        setTimes([]);
        setSpeedrun(speed);
      }),
    [goTo],
  );

  /** Completed level times plus the running level's elapsed time, in ms. */
  const getElapsed = useCallback(() => {
    const done = timesRef.current.reduce((sum, t) => sum + (t ?? 0), 0);
    return done + (levelStart.current === null ? 0 : performance.now() - levelStart.current);
  }, []);

  let screen;
  if (index === INTRO) {
    screen = <Intro delay={config.game.levelFadeTime} onComplete={startFirstLevel} />;
  } else if (isLevel(index)) {
    screen = (
      <Game key={index} level={levels[index]} levelIndex={index} onComplete={next} onSelectLevel={goTo} />
    );
  } else if (index === ENDING) {
    screen = (
      <Ending
        delay={config.game.levelFadeTime}
        onReplay={() => restart(false)}
        onComplete={showResults}
        levelIndex={index}
        onSelectLevel={goTo}
      />
    );
  } else {
    screen = (
      <Results
        times={times}
        onSpeedrun={() => restart(true)}
        onReplay={() => restart(false)}
        onReturn={showEnding}
      />
    );
  }

  return (
    <>
      {screen}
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
      {speedrun && <SpeedrunTimer getElapsed={getElapsed} />}
    </>
  );
}

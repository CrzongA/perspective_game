/** Events that grant the user activation browsers require for audio playback. */
const UNLOCK_EVENTS = ['keydown', 'pointerup', 'touchend'];

/** The looping background track, shared by all levels and runs. */
let track = null;

/** Starts `track`; while the browser blocks playback, retries on each user input. */
const start = () => {
  track.play().then(
    () => UNLOCK_EVENTS.forEach((type) => window.removeEventListener(type, start)),
    () => UNLOCK_EVENTS.forEach((type) => window.addEventListener(type, start)),
  );
};

/** Loops `src` as the background music. Calls after the first have no effect. */
export function playMusic(src) {
  if (track) return;
  track = new Audio(src);
  track.loop = true;
  start();
}

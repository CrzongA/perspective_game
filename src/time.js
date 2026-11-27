const pad = (n, width) => String(n).padStart(width, '0');

/** Formats milliseconds as `mm:ss:mmm`. */
export function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms));
  return `${pad(Math.floor(total / 60000), 2)}:${pad(Math.floor(total / 1000) % 60, 2)}:${pad(total % 1000, 3)}`;
}

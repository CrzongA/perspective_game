import savedConfig from './config.json';

/** Live, mutable tuning parameters, initialised from `config.json`. Modules read it at use time. */
export const config = structuredClone(savedConfig);

/** Last persisted parameters; updated after each successful save. */
export let persistedConfig = structuredClone(savedConfig);

/** Dev-server endpoint that writes `src/game/config.json` (see vite.config.js). */
export const CONFIG_ENDPOINT = '/__perspective/config';

/**
 * Persists `config`. In dev, writes `src/game/config.json` through the dev server;
 * in production builds, downloads the file instead.
 */
export async function saveConfig() {
  const body = JSON.stringify(config, null, 2) + '\n';

  if (import.meta.env.DEV) {
    const res = await fetch(CONFIG_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    if (!res.ok) throw new Error(`save failed: ${res.status} ${await res.text()}`);
  } else {
    const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  persistedConfig = structuredClone(config);
}

/** Copies `source` into `config` in place, keeping object identities. */
export function assignConfig(source) {
  for (const group of Object.keys(source)) {
    Object.assign(config[group], source[group]);
  }
}

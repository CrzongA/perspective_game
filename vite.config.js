import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

const CONFIG_PATH = fileURLToPath(new URL('./src/game/config.json', import.meta.url));
const CONFIG_ENDPOINT = '/__perspective/config';
const MAX_BODY_BYTES = 64 * 1024;

/** Dev-only `POST /__perspective/config`: writes the JSON body to `src/game/config.json`. */
function configWriter() {
  return {
    name: 'perspective-config-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(CONFIG_ENDPOINT, (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          return res.end('method not allowed');
        }
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > MAX_BODY_BYTES) req.destroy();
        });
        req.on('end', async () => {
          try {
            const parsed = JSON.parse(body);
            if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
              throw new Error('config must be a JSON object');
            }
            await writeFile(CONFIG_PATH, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
            res.statusCode = 204;
            res.end();
          } catch (err) {
            res.statusCode = 400;
            res.end(String(err.message ?? err));
          }
        });
      });
    },
    /** Suppresses the page reload when the saved config file changes. */
    handleHotUpdate({ file }) {
      if (file.replaceAll('\\', '/').toLowerCase() === CONFIG_PATH.replaceAll('\\', '/').toLowerCase()) {
        return [];
      }
    },
  };
}

/** `--mode https` serves over self-signed HTTPS, required for camera access on LAN devices. */
export default defineConfig(({ mode }) => ({
  plugins: [react(), configWriter(), ...(mode === 'https' ? [basicSsl()] : [])],
}));

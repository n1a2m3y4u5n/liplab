import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

/**
 * DEV ONLY: serves the old app's synthetic voice clips (Supertonic, licence under review — see
 * docs/01-strategy/07-ml-avatar.md) at /dev-sound/<id>.ogg so the prototype can play real audio.
 * Never bundled, never committed. Set LIPLAB_DEV_SOUND_DIR to override the folder.
 */
function devSound(): Plugin {
  const dir = process.env.LIPLAB_DEV_SOUND_DIR || 'D:/work/liplab-old/backend/data/sound/clips';
  return {
    name: 'liplab-dev-sound',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/dev-sound', (req, res, next) => {
        const name = path.basename((req.url || '').split('?')[0]);
        if (!/^[0-9a-f]{16}\.(ogg|m4a)$/.test(name)) return next();
        const file = path.join(dir, name);
        if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', name.endsWith('.ogg') ? 'audio/ogg' : 'audio/mp4');
        res.setHeader('Cache-Control', 'max-age=3600');
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devSound()],
  server: { host: '127.0.0.1', port: 5173 },
});

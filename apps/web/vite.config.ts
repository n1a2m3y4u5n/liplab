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
  // Maskers for the sound check (digits-in-noise): /dev-sound/noise/ssn.ogg (speech-shaped noise), babble.
  const noiseDir = path.join(dir, '..', 'noise');
  return {
    name: 'liplab-dev-sound',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/dev-sound', (req, res, next) => {
        const url = (req.url || '').split('?')[0];
        const noise = /^\/noise\/(ssn|babble)\.(ogg|m4a)$/.exec(url);
        if (noise) {
          const file = path.join(noiseDir, `${noise[1]}.${noise[2]}`);
          if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
          res.setHeader('Content-Type', noise[2] === 'ogg' ? 'audio/ogg' : 'audio/mp4');
          res.setHeader('Cache-Control', 'max-age=3600');
          return fs.createReadStream(file).pipe(res);
        }
        const name = path.basename(url);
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

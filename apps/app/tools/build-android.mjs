// 앱용 화면 빌드 → 압축본(.gz/.br) 지우기 → cap sync.  npm run build:android [-- --mode staging|production]
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--mode');
const mode = i > -1 ? process.argv[i + 1] : 'production';
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: true, env: { ...process.env, LIPLAB_APP_BUILD: '1' } }); if (r.status) process.exit(r.status); };
console.log(`앱 빌드 종류: ${mode}`);
run('npx', ['vite', 'build', '--mode', mode]);
for (const f of readdirSync(join(root, 'dist'), { recursive: true })) if (/\.(gz|br)$/.test(f)) rmSync(join(root, 'dist', f));
run('node', ['tools/patch-updater.mjs']); // OTA 플러그인: 깨진 묶음 되돌림 대기를 12초로(30초 빈 화면 방지)
run('npx', ['cap', 'sync', 'android']);

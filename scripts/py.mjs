// Runs Python from the API venv on any OS: node scripts/py.mjs -m pytest -q
// Windows: apps/api/.venv/Scripts/python.exe · POSIX: apps/api/.venv/bin/python · fallback: python3/python on PATH.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const api = path.resolve(import.meta.dirname, '..', 'apps', 'api');
const candidates = [path.join(api, '.venv', 'Scripts', 'python.exe'), path.join(api, '.venv', 'bin', 'python')];
const py = candidates.find(existsSync) ?? (process.platform === 'win32' ? 'python' : 'python3');
const r = spawnSync(py, process.argv.slice(2), { cwd: api, stdio: 'inherit' });
process.exit(r.status ?? 1);

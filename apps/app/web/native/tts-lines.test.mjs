// 소리 내는 모든 문장이 사전 음원 목록에 있어야 한다(새 문장을 더하면 음원도 같이 만들어야 통과).
// 만드는 법: node tools/tts/collect-all-lines.mjs --json missing.json → 집 서버에서 gen_batch.py → node tools/tts/merge-known.mjs
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const r = spawnSync(process.execPath, [join(root, 'tools/tts/collect-all-lines.mjs'), '--check'], { encoding: 'utf8' });
process.stdout.write(r.stdout);
if (r.status !== 0) { process.stderr.write(r.stderr); console.error('FAIL 음원 없는 문장이 있어요'); process.exit(1); }
console.log('PASS 음원 없는 문장 0');

// 앱이 "처음 쓸 때 받는" 3D 얼굴·합성 음성의 목록(manifest)만 만든다. 원본 파일은 복사·커밋하지 않는다.
//   node tools/make-asset-manifest.mjs --models D:/work/liplab-dev-assets/mh-glb --tts D:/work/liplab-dev-assets/tts-ming \
//        --out <서버가 /app-assets/manifest.json 으로 내줄 위치> [--version 3] [--stages stages.json]
// 목록 항목: { path(서버 경로 그대로, 웹이 쓰는 /dev-model/… /dev-tts/… 와 같음), size, sha256, kind, tier(low|mid|high|all), group }
// 서버는 원본 파일을 각 path 로 계속 내주고(웹이 씀), 이 manifest 만 /app-assets/manifest.json 으로 추가로 내주면 된다.
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
if (!args.out || (!args.models && !args.tts)) {
  console.error('사용: node tools/make-asset-manifest.mjs --models <GLB 폴더> --tts <음성 폴더> --out <manifest.json> [--version N] [--stages stages.json]');
  process.exit(2);
}

// 화면(practice-3d.js)이 부르는 GLB 와 기기 단계. 나머지 GLB(시험용·원본)는 넣지 않는다.
const MODEL_TIERS = {
  'mh_head_lite.glb': { tier: 'low', group: 'face-low' },
  'mh_outfit_web.glb': { tier: 'low', group: 'face-low' },
  'mh_head_web.glb': { tier: 'mid', group: 'face-mid' },
  'mh_head_hq.glb': { tier: 'high', group: 'face-high' },
  'mh_outfit_hq.glb': { tier: 'high', group: 'face-high' },
};
const stages = args.stages ? JSON.parse((await import('node:fs')).readFileSync(args.stages, 'utf8')) : {}; // { "<키16자>": "stage-1" }

const sha256 = (file) => new Promise((res, rej) => {
  const h = createHash('sha256');
  createReadStream(file).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
});

const files = [];
if (args.models) {
  for (const [name, meta] of Object.entries(MODEL_TIERS)) {
    const f = join(args.models, name);
    try { files.push({ path: `/dev-model/${name}`, size: statSync(f).size, sha256: await sha256(f), kind: 'model', ...meta }); }
    catch { console.warn('없음(건너뜀):', f); }
  }
}
if (args.tts) {
  for (const name of readdirSync(args.tts).filter((n) => /^[0-9a-f]{16}\.m4a$/.test(n))) { // 앱 웹뷰는 m4a 를 먼저 씀(ogg 는 대체용이라 목록 제외)
    const f = join(args.tts, name);
    files.push({ path: `/dev-tts/${name}`, size: statSync(f).size, sha256: await sha256(f), kind: 'tts', tier: 'all', group: stages[name.slice(0, 16)] || 'core' });
  }
}

const out = { version: Number(args.version || Date.now()), generatedAt: new Date().toISOString(), files };
mkdirSync(dirname(args.out), { recursive: true });
writeFileSync(args.out, JSON.stringify(out, null, 1));
const mb = (n) => (n / 1048576).toFixed(1);
for (const t of ['low', 'mid', 'high']) {
  const sel = files.filter((x) => x.kind === 'model' && x.tier === t);
  console.log(`3D ${t}: ${sel.length}개 ${mb(sel.reduce((a, x) => a + x.size, 0))}MB`);
}
const tts = files.filter((x) => x.kind === 'tts');
console.log(`음성: ${tts.length}개 ${mb(tts.reduce((a, x) => a + x.size, 0))}MB → ${args.out}`);

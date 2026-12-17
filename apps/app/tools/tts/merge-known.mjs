// 새로 만든 음원(gen_batch.py 결과)을 앱 목록에 넣는다.
//   node tools/tts/merge-known.mjs <gen-manifest.jsonl> [--dev-assets D:/work/liplab-dev-assets/tts-ming --audio <gen 출력 폴더>]
// 1) apps/app/web/tts-play.js 의 KNOWN_KEYS 에 key:길이(초) 추가
// 2) --dev-assets 와 --audio 를 주면 m4a/ogg 를 그 폴더(서버가 /dev-tts 로 내는 곳)로 복사하고 manifest.json 항목도 더한다(음원은 git 밖)
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const file = join(root, 'web/tts-play.js');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const rows = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
let src = readFileSync(file, 'utf8');
const m = /(\/\/ __KNOWN_KEYS_START__\r?\nconst KNOWN_KEYS = )(\{.*?\})(;\r?\n\/\/ __KNOWN_KEYS_END__)/s.exec(src);
const known = JSON.parse(m[2]);
let added = 0;
for (const r of rows) if (!(r.key in known)) { known[r.key] = r.dur_s; added += 1; }
src = src.replace(m[0], `${m[1]}${JSON.stringify(known)}${m[3]}`);
writeFileSync(file, src, 'utf8');
console.log(`KNOWN_KEYS +${added} (총 ${Object.keys(known).length})`);

const dev = arg('--dev-assets'); const audio = arg('--audio');
if (dev && audio) {
  const manPath = join(dev, 'manifest.json');
  const man = JSON.parse(readFileSync(manPath, 'utf8')); const have = new Set(man.items.map((i) => i.key)); let n = 0;
  for (const r of rows) {
    for (const ext of ['m4a', 'ogg']) if (existsSync(join(audio, `${r.key}.${ext}`))) copyFileSync(join(audio, `${r.key}.${ext}`), join(dev, `${r.key}.${ext}`));
    if (!have.has(r.key)) { man.items.push({ key: r.key, text: r.text, speaker: 'F', categories: ['ttsfix-games'], dur_s: r.dur_s, whisper_ok: r.whisper_ok === true }); n += 1; }
  }
  man.total = man.items.length;
  writeFileSync(manPath, JSON.stringify(man, null, 1), 'utf8');
  console.log(`dev-assets 복사, manifest +${n}`);
}

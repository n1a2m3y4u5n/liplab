// AI 코치 서버가 계획 칸을 검사할 목록(apps/api/.../modules/coach/catalog.json)을 curriculum.js catalog() 에서 만든다.
// 칸 정의를 바꾸면 이 스크립트를 다시 돌린다: node web/_qa/coach-catalog.mjs  (coach-plan.test.mjs 가 서로 같은지 본다)
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalogForServer } from '../coach-plan.js';

const out = fileURLToPath(new URL('../../../api/src/liplab_api/modules/coach/catalog.json', import.meta.url));
writeFileSync(out, `${JSON.stringify(catalogForServer(), null, 1)}\n`);
console.log('wrote', out);

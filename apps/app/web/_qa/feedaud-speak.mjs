// FEEDAUD(12-17) 말하기 결과 확인: 가짜 마이크(WAV)로 첫 문장을 말하고, 결과 칸(참고 점수·밑줄 글자·'앱에는 … 들렸어요'·크기·빠르기)을 찍는다.
// 사용: node web/_qa/feedaud-speak.mjs <주소> <wav> <사진 앞이름> <상태 폴더(state.json)|-> [폭x높이] [--mock=<채점 응답 json 파일>] [--all]
//   --mock: /speaking/check 답을 이 파일 내용으로 바꾼다(아직 운영 채점기에 없는 alt 를 볼 때). 없으면 실제 서버(운영 API)로 간다.
//   --all : 나머지 문장도 (조용한 녹음으로) 넘겨 결과 화면(#/practice/complete?from=speak)까지 찍는다.
// 비밀번호·토큰은 출력하지 않는다. 채점 응답은 band·recheck·abstain 만 찍는다.
import { chromium } from 'playwright';
import fs from 'node:fs';

const pos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const opt = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const [base, wav, out, stateDir, size = '390x844'] = pos;
const [W, H] = size.split('x').map(Number);
const mock = opt('mock') ? fs.readFileSync(opt('mock'), 'utf8') : null;
const all = process.argv.includes('--all');

const b = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`,
    '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await b.newContext({
  viewport: { width: W, height: H }, locale: 'ko-KR', permissions: ['microphone'], deviceScaleFactor: 1,
  ...(stateDir && stateDir !== '-' ? { storageState: `${stateDir}/state.json` } : {}),
});
await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
if (mock) await ctx.route('**/speaking/check**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: mock }));
// --up=https://liplab.app: 녹음 올리기만 개발 서버 프록시를 거치지 않고 바로 보낸다(프록시가 WAV 본문을 늦게 넘겨 408이 났다)
else if (opt('up')) {
  await ctx.route('**/speaking/check**', async (r) => {
    const q = r.request(); const h = await q.allHeaders(); const up = opt('up');
    delete h.host; delete h['content-length']; h.origin = up; h.referer = `${up}/`;
    const res = await r.fetch({ url: q.url().replace(/^https?:\/\/[^/]+/, up), headers: h, postData: q.postDataBuffer(), timeout: 60000 });
    await r.fulfill({ response: res });
  });
}
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
p.on('response', async (r) => {
  if (!/\/speaking\/check/.test(r.url())) return;
  let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ }
  const sc = j?.scorer;
  console.log('채점', r.status(), JSON.stringify(sc ? { status: sc.status, band: sc.band, abstain: sc.abstain, recheck: sc.recheck, noisy: sc.quality?.noisy } : j?.code ?? null));
});

await p.goto(`${base}/#/practice/speak`, { waitUntil: 'load' });
await p.waitForSelector('#nspk-start', { timeout: 30000 });
await p.waitForTimeout(2500);
await p.click('#nspk-start');
// 자동 멈춤(말 끝 뒤 조용함) → 결과
await p.waitForSelector('#nspk-score', { timeout: 30000 });
await p.waitForFunction(() => !document.querySelector('#nspk-score .nspk-wait'), null, { timeout: 90000 }).catch(() => console.log('점수 기다리다 시간 초과'));
await p.waitForTimeout(800);
await p.screenshot({ path: `${out}-after-${W}.png` });
await p.screenshot({ path: `${out}-after-${W}-full.png`, fullPage: true });
const info = await p.evaluate(() => ({
  score: document.querySelector('#nspk-score')?.innerText.replace(/\s+/g, ' '),
  marked: document.querySelector('.nspk-re')?.textContent || null,
  fb: document.querySelector('#nspk-fb:not([hidden])')?.innerText.replace(/\s+/g, ' ') || null,
  over: document.documentElement.scrollWidth - innerWidth,
  btnBottom: Math.round(document.querySelector('#nspk-next')?.getBoundingClientRect().bottom ?? -1), vh: innerHeight,
}));
console.log('화면', JSON.stringify(info));
if (await p.locator('#nspk-fb-mine').count()) {
  await p.click('#nspk-fb-mine'); await p.waitForTimeout(250);
  console.log('글자 부분 재생 중', await p.evaluate(() => document.querySelector('#nspk-fb-mine')?.classList.contains('is-playing')));
}
if (all) {
  for (let i = 0; i < 6; i += 1) {
    if (!(await p.locator('#nspk-next').count())) break;
    await p.click('#nspk-next'); await p.waitForTimeout(1600);
    if (/complete/.test(p.url())) break;
    await p.click('#nspk-start'); await p.waitForTimeout(1500);
    if (await p.locator('#nspk-stop').count()) await p.click('#nspk-stop');
    await p.waitForTimeout(1500);
    if (!(await p.locator('#nspk-next').count())) { // 너무 짧아 다시 준비로 돌아간 경우: 말하기 없이 넘길 단추가 없어 끝낸다
      console.log('조용한 녹음이 너무 짧아 다음으로 못 넘김'); break;
    }
  }
  await p.waitForTimeout(2000);
  if (/complete/.test(p.url())) {
    await p.screenshot({ path: `${out}-complete-${W}.png`, fullPage: true });
    console.log('결과', (await p.evaluate(() => document.querySelector('main, .app')?.innerText || '')).replace(/\s+/g, ' ').slice(0, 400));
  }
}
console.log('오류', errs.length ? errs : 0);
await b.close();

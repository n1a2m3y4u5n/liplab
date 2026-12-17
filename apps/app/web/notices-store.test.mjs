// 공지 저장소 시험: node web/notices-store.test.mjs
import assert from 'node:assert/strict';
import { fetchNotices, cachedNotices, markRead, readIds, unreadCount } from './notices-store.js';

const m = new Map();
const disk = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
const n = (id, o = {}) => ({ id, title: `공지 ${id}`, body: '본문', important: false, publishedAt: '2026-12-14T00:00:00Z', ...o });

assert.deepEqual(cachedNotices(disk), []);
const good = async () => ({ ok: true, json: async () => ({ items: [n('a', { important: true }), n('b'), { id: 3 }, null] }) });
let r = await fetchNotices({ fetchFn: good, disk });
assert.equal(r.fresh, true);
assert.deepEqual(r.items.map((x) => x.id), ['a', 'b']); // 모양이 틀린 것은 걸러 냄
assert.equal(r.items[0].important, true);
// 서버가 안 되면 마지막으로 받은 것을 그대로
r = await fetchNotices({ fetchFn: async () => { throw new Error('offline'); }, disk });
assert.deepEqual([r.fresh, r.items.length], [false, 2]);
r = await fetchNotices({ fetchFn: async () => ({ ok: false, status: 503 }), disk });
assert.deepEqual([r.fresh, r.items.length], [false, 2]);
// 공지를 내리면 다음에 받을 때 사라진다
r = await fetchNotices({ fetchFn: async () => ({ ok: true, json: async () => ({ items: [] }) }), disk });
assert.deepEqual([r.fresh, r.items.length, cachedNotices(disk).length], [true, 0, 0]);
// 읽음: 기기에 저장, 중복 없음
const items = [n('a'), n('b'), n('c')];
assert.equal(unreadCount(items, disk), 3);
markRead('b', disk); markRead('b', disk);
assert.deepEqual([...readIds(disk)], ['b']);
assert.equal(unreadCount(items, disk), 2);
console.log('모두 통과');

// ───────── 번호·사진·창 도구 (작업 NOTICE) ─────────
const { noticeImageUrl, noticeDate, noticeBodyHtml } = await import('./notices-store.js');
const hex = 'a'.repeat(32);
r = await fetchNotices({ disk, fetchFn: async () => ({ ok: true, json: async () => ({ items: [n('p', { number: 3, images: [
  { src: `/notice-img/${hex}.webp`, alt: ' 새 화면 ', w: 1200, h: 800 },
  { src: 'https://evil.example/x.png', alt: '밖 주소' }, // 다른 주소는 버림
  { src: `/notice-img/${hex}.gif`, alt: '형식' }, // 허용 안 된 형식
  { src: `/notice-img/${hex}.png`, alt: '' }, // 대체 글 없음
  { src: `/notice-img/${hex}.png`, alt: '크기 모름', w: -1, h: 'x' },
] }), n('q', { number: 0 })] }) }) });
assert.equal(r.items[0].number, 3);
assert.deepEqual(r.items[0].images, [{ src: `/notice-img/${hex}.webp`, alt: '새 화면', w: 1200, h: 800 }, { src: `/notice-img/${hex}.png`, alt: '크기 모름', w: null, h: null }]);
assert.equal(r.items[1].number, null); // 번호가 이상하면 없음
assert.deepEqual(cachedNotices(disk)[0].images.length, 2); // 기기 저장본도 같은 모양
assert.deepEqual(n('old').images, undefined); // 예전 저장본(사진 칸 없음)도 읽힌다
assert.deepEqual((await fetchNotices({ disk, fetchFn: async () => ({ ok: true, json: async () => ({ items: [n('old')] }) }) })).items[0].images, []);
// 사진 주소: 웹은 같은 출처 그대로, 앱은 서버 주소를 앞에
assert.equal(noticeImageUrl(`/notice-img/${hex}.jpg`, {}), `/notice-img/${hex}.jpg`);
assert.equal(noticeImageUrl(`/notice-img/${hex}.jpg`, { LiplabNative: { isNativeApp: () => true }, LIPLAB_API_ORIGIN: 'https://liplab.app/' }), `https://liplab.app/notice-img/${hex}.jpg`);
assert.equal(noticeImageUrl('javascript:alert(1)', {}), '');
// 게시일: 서울 날짜
assert.equal(noticeDate('2026-12-14T15:30:00Z'), '2026년 12월 15일');
assert.equal(noticeDate('엉망'), '');
// 본문: 글자는 escape, 빈 줄은 문단, 줄바꿈은 <br>, http(s) 주소만 링크
const html = noticeBodyHtml('첫 줄 <b>굵게</b>\n둘째 줄\n\n주소 https://liplab.app/help. 끝 javascript:alert(1)');
assert.equal(html, '<p>첫 줄 &lt;b&gt;굵게&lt;/b&gt;<br>둘째 줄</p><p>주소 <a class="nt-read__link" href="https://liplab.app/help" target="_blank" rel="noopener noreferrer">https://liplab.app/help</a>. 끝 javascript:alert(1)</p>');
assert.ok(!noticeBodyHtml('https://a.b/"><img src=x onerror=1>').includes('<img'));
console.log('번호·사진 시험 통과');

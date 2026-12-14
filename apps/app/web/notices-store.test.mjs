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

// 뒤로 가기: 온 곳으로 돌아가기 (사장님 12-10 "탭 안에 들어가서 뒤로 가기 눌렀을 때 이상한 곳으로 가지는 경우")
// 화면마다 고정된 뒤로 주소(route.back) 대신, 실제로 들어온 화면을 기억해 그리로 돌아간다.
// 기억이 없으면(주소로 바로 들어온 경우) route.back으로 간다.
// - 결과·로딩·오류 같은 '지나가는 화면'(full, onboard 배치)은 돌아갈 곳으로 기억하지 않는다.
// - 서로 오가며 생기는 고리(A→B→A→뒤로→B…)를 막는다.
import { ROUTE_MAP } from './routes.js';

const KEY = 'liplab.navParent';
const TAB_ROOTS = new Set(['/today', '/practice', '/play', '/cards', '/records', '/settings']);

const pathOf = (hash) => (hash || '').replace(/^#/, '').split('?')[0] || '/today';
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = (m) => { try { sessionStorage.setItem(KEY, JSON.stringify(m)); } catch { /* 저장소 없음 */ } };

let parents = load();
let prevHash = location.hash || '#/today';
let goingBack = false;

function findRoute(path) {
  const direct = ROUTE_MAP.get(path);
  if (direct) return direct;
  if (path.startsWith('/help/inquiries/') && !path.slice('/help/inquiries/'.length).includes('/')) {
    return ROUTE_MAP.get('/help/inquiries/:id');
  }
  return undefined;
}

function isTransient(path) {
  const r = findRoute(path);
  if (!r) return true;
  return r.layout === 'full' || r.layout === 'onboard' || path === '/error';
}

function remember(fromHash, toHash) {
  const from = pathOf(fromHash);
  const to = pathOf(toHash);
  if (from === to || TAB_ROOTS.has(to) || isTransient(from)) return;
  const r = findRoute(to);
  if (!r || r.layout === 'full') return;           // 결과 화면은 정해진 곳으로
  if (from.startsWith(`${to}/`)) return;            // 자식에서 부모로 온 것은 기억하지 않음
  if (pathOf(parents[from]) === to) return;         // 고리 막기
  parents[to] = fromHash;
  save(parents);
}

export function backTarget(hash = location.hash) {
  const path = pathOf(hash);
  const saved = parents[path];
  if (saved && !isTransient(pathOf(saved))) return saved;
  const r = findRoute(path);
  return (r && r.back) || '#/today';
}

window.addEventListener('hashchange', (e) => {
  const oldHash = e.oldURL.includes('#') ? `#${e.oldURL.split('#')[1]}` : prevHash;
  if (!goingBack) remember(oldHash, location.hash);
  goingBack = false;
  prevHash = location.hash;
  syncBackLinks();
});

function backLinks() {
  return document.querySelectorAll('#focus-exit, .app-header a[aria-label="뒤로"], [data-nav-back]');
}

// 화면이 그려진 뒤 뒤로 단추 주소를 실제 돌아갈 곳으로 맞춘다(마우스를 올렸을 때 보이는 주소도 맞게).
function syncBackLinks() {
  const target = backTarget();
  requestAnimationFrame(() => backLinks().forEach((a) => a.setAttribute('href', target)));
  setTimeout(() => backLinks().forEach((a) => a.setAttribute('href', target)), 400);
}

document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('#focus-exit, .app-header a[aria-label="뒤로"], [data-nav-back]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  goingBack = true;
  const target = backTarget();
  if (target === location.hash) { goingBack = false; return; }
  location.hash = target;
}, true);

window.liplabBack = () => { goingBack = true; location.hash = backTarget(); };
syncBackLinks();

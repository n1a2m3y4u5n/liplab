// 말하기 3단계 '길이와 박자'의 계산(화면 없이 node 로도 시험한다: speak-rhythm.test.mjs)
// - 박자 패턴: 짧게(S)·길게(L) 소리의 줄. 판마다 쉬운 것부터 어려운 것까지 5개
// - 마이크 크기(RMS)로 소리 켜짐·꺼짐을 나눠 길이를 잰다(잡음 바닥에 맞춰 문턱을 움직이고, 켜짐·꺼짐 문턱을 따로 둬 떨림을 막는다)
// - 길이 판정은 '참고'일 뿐이다. 맞음 / 조금 길었어요 / 짧았어요

/** 목표 길이(ms). 짧게 0.4초, 길게 1.2초(1:3). 쉼은 0.4초쯤 */
export const UNIT = { S: 400, L: 1200 };
/**
 * 맞음으로 볼 길이(ms). 짧게 200~650, 길게 850~2000.
 * 두 목표의 기하 평균(약 690ms)을 사이에 두고 양쪽으로 넉넉히 잡았다.
 * 소리 길이 차이를 알아채는 문턱(사람 귀 약 10~20%, Abel 1972)보다 훨씬 너그럽다: 처음 하는 사람이 소리를 '내는' 연습이라서.
 */
export const OK = { S: [200, 650], L: [850, 2000] };
export const WORD = { ok: '맞음', long: '조금 길었어요', short: '짧았어요', count: '소리 수가 달랐어요' };
export const NAME = { S: '짧게', L: '길게' };

/** 패턴 묶음(쉬움 → 어려움) */
export const POOL = [
  ['SS', 'LL'],
  ['SL', 'LS'],
  ['SSL', 'LSS', 'SLS'],
  ['SLSL', 'LSSL', 'SSLS', 'LSLS'],
];
/** 한 판의 패턴 5개: 1·2단은 하나씩, 3단 둘, 4단 하나. n 번째 판이면 묶음 안에서 돌려 가며 고른다 */
export function roundPatterns(n = 0) {
  const at = (lv, i) => POOL[lv][(n + i) % POOL[lv].length];
  return [at(0, 0), at(1, 0), at(2, 0), at(2, 1), at(3, 0)];
}
export const patternName = (p) => [...p].map((c) => NAME[c]).join('·');
/** 패턴의 기록용 글자(말하기 기록의 낱소리를 어지럽히지 않게 '아'만 쓴다) */
export const patternSay = (p) => [...p].map((c) => (c === 'L' ? '아—' : '아')).join(' ');

/** 소리 하나의 판정 */
export function judgeNote(kind, ms) {
  const [lo, hi] = OK[kind];
  return ms < lo ? 'short' : ms > hi ? 'long' : 'ok';
}
/**
 * 패턴 하나의 판정. segs: 잰 길이(ms) 배열
 * 돌려주는 값: { ok, word, notes:[{kind, ms, r:'ok'|'long'|'short'|'miss'}] }
 */
export function judgePattern(p, segs) {
  const want = [...p];
  const notes = want.map((kind, i) => (i < segs.length ? { kind, ms: Math.round(segs[i]), r: judgeNote(kind, segs[i]) } : { kind, ms: 0, r: 'miss' }));
  if (segs.length !== want.length) return { ok: false, word: WORD.count, key: 'count', notes };
  const long = notes.filter((x) => x.r === 'long').length; const short = notes.filter((x) => x.r === 'short').length;
  if (!long && !short) return { ok: true, word: WORD.ok, key: 'ok', notes };
  return { ok: false, word: long >= short ? WORD.long : WORD.short, key: long >= short ? 'long' : 'short', notes };
}

/**
 * 소리 켜짐·꺼짐 나누기. feed(rms, t) 를 토막마다 부른다(t: ms).
 * - 잡음 바닥: 조용한 토막에서 천천히 따라간다(시끄러운 방에서도 문턱이 올라간다)
 * - 켜짐 문턱 = max(minOn, 바닥×3.5), 꺼짐 문턱 = 켜짐 문턱×0.6
 * - 처음 0.4초는 바닥만 재고, 4초 넘게 '켜짐'이 이어지면 잡음으로 보고 바닥을 올린다
 * - 120ms 보다 짧은 소리는 버리고(손뼉·잡음), 150ms 보다 짧은 쉼은 이어 붙인다(한 소리 안의 떨림)
 */
export function makeSegmenter({ minOn = 0.012, minLen = 120, bridge = 150, floor = 0.004, warm = 400, stuck = 4000 } = {}) {
  let fl = floor; let on = false; let start = 0; let lastLoud = 0; let pendingEnd = 0; let t0 = null; let warmMax = 0;
  const segs = [];
  const th = () => Math.max(minOn, fl * 3.5);
  return {
    segs,
    get on() { return on; },
    get start() { return start; },
    get threshold() { return th(); },
    get floor() { return fl; },
    /** 돌려주는 값: 'start' | 'end' | 'noise' | null (방금 바뀐 것) */
    feed(rms, t) {
      // 처음 warm ms 는 잡음 바닥만 잰다(그동안 소리를 내지 않게 화면이 '준비'를 보여 준다)
      if (t0 === null) t0 = t;
      if (t - t0 < warm) { warmMax = Math.max(warmMax, rms); fl = Math.max(floor, warmMax * 0.8); return null; }
      // 켜짐이 너무 오래(4초) 이어지면 잡음으로 보고 바닥을 올린다
      if (on && t - start > stuck && rms < th() * 2) { fl = Math.max(fl, rms * 0.9); on = false; return 'noise'; }
      if (!on && rms < th()) fl += (Math.max(1e-4, rms) - fl) * (rms < fl ? 0.2 : 0.02);
      if (!on) {
        if (rms >= th()) {
          // 방금 끝난 소리와 쉼이 짧으면 이어 붙인다
          const last = segs[segs.length - 1];
          if (last && t - last.end < bridge) { segs.pop(); start = last.start; } else start = t;
          on = true; lastLoud = t; return 'start';
        }
        return null;
      }
      if (rms >= th() * 0.6) { lastLoud = t; return null; }
      if (t - lastLoud < 60) return null; // 꺼짐이 60ms 이어져야 끝으로 본다
      on = false; pendingEnd = lastLoud;
      if (pendingEnd - start >= minLen) { segs.push({ start, end: pendingEnd }); return 'end'; }
      return null;
    },
    /** 지금까지 끝난 소리 길이(ms) */
    lengths() { return segs.map((s) => s.end - s.start); },
    /** 지금 나는 소리의 길이(없으면 0) */
    current(t) { return on ? t - start : 0; },
    reset() { segs.length = 0; on = false; },
  };
}

/** 패턴을 다 냈는지: 소리 수가 찼고 마지막 소리 뒤로 조용함이 quietMs 이어졌을 때 */
export function isDone(seg, p, t, quietMs = 700) {
  const last = seg.segs[seg.segs.length - 1];
  return !seg.on && seg.segs.length >= p.length && !!last && t - last.end >= quietMs;
}
/** 패턴 하나에 줄 시간: 목표 길이 합 + 쉼 + 8초 여유 */
export const patternLimit = (p) => [...p].reduce((a, c) => a + UNIT[c] + 400, 0) + 8000;

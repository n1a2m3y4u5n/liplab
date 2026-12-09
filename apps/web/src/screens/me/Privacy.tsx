import { useState } from 'react';
import { m as motion } from 'motion/react';
import { DownloadSimple, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { PageHead } from '../../components/ui/PageHead';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { profileStore, useProfile } from '../../state/profile';
import { dateKo } from './data';
import { Facts } from './Facts';
import { CONSENT_VERSION, meActions, useMe } from './meStore';
import m from './me.module.css';
import css from './Privacy.module.css';

const STORE_NAMES: Record<string, string> = {
  'liplab.profile.v1': '듣기 프로필',
  'liplab.check.v1': '소리 체크 결과',
  'liplab.practice.v1': '듣기 연습 기록',
  'liplab.lips.v1': '입모양 연습 기록',
  'liplab.lips.view.v1': '입모양 보기 방식',
  'liplab.lab.listen.v1': '듣기 실험 기록',
  'liplab.earNotes.v1': '내 귀 노트',
  'liplab.reallife.v1': '실생활 체크',
  'liplab.settings.v1': '보기 설정',
  'liplab.cards.v1': '대화 카드',
  'liplab.cards.say': '쓰다 만 말',
  'liplab.me.v1': '동의 기록',
  'liplab.sharing.v1': '선생님·보호자 연결',
  'liplab.homework.v1': '받은 숙제',
  'liplab.auth.v1': '로그인 상태',
  'liplab.sync.v1': '백업 상태',
  'liplab.onboarding.v1': '처음 설정 답',
};
const KEY_WORDS: Record<string, string> = { health: '건강정보', 'family-voice': '가족 목소리 녹음', 'launch-news': '출시 소식', 'founder-intent': '창립 회원가 의향' };

function readLocal() {
  const out: { key: string; value: unknown }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (!k.startsWith('liplab.')) continue;
      const raw = localStorage.getItem(k) ?? '';
      let value: unknown = raw;
      try { value = JSON.parse(raw); } catch { /* keep raw */ }
      out.push({ key: k, value });
    }
  } catch { /* storage blocked */ }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}
/** 사람이 읽는 이름만, 겹치지 않게(저장 이름과 용량은 화면에 두지 않는다, 결정 0017 §6) */
const namesOf = (local: { key: string }[]) => [...new Set(local.map((x) => STORE_NAMES[x.key] ?? '그 밖의 기록'))];

/**
 * 내 데이터(결정 0020): 왼쪽 = 동의(켜고 끄는 줄, 아래에 받는 것·쓰는 곳·보관·끄면 한 문단 줄) + 동의 기록,
 * 오른쪽 = 이 기기에 저장된 것(민트 면: 이름 알약, 내려받기) + 모두 지우기(테두리 판, 두 단계 확인).
 */
export function Privacy() {
  const calm = useCalm();
  const p = useProfile((s) => s);
  const log = useMe((s) => s.consentLog);
  const [askHealth, setAskHealth] = useState(false);
  const [del, setDel] = useState<0 | 1 | 2>(0);
  const [downloaded, setDownloaded] = useState(false);
  const local = readLocal();
  const names = namesOf(local);

  const setHealth = (on: boolean) => {
    if (!on) { setAskHealth(true); return; }
    profileStore.set({ healthConsent: true });
    meActions.log({ key: 'health', on: true, version: CONSENT_VERSION.health });
  };
  const withdraw = () => {
    profileStore.set({ healthConsent: false, device: null, ciActivated: null, audiogram: null });
    meActions.log({ key: 'health', on: false, version: CONSENT_VERSION.health, note: '기기와 청력검사 결과 지움' });
    setAskHealth(false);
  };
  const download = () => {
    const data = { app: 'LIPLAB', exportedAt: new Date().toISOString(), note: '이 기기에 저장된 립랩 기록 전부예요.', stores: Object.fromEntries(local.map((x) => [x.key, x.value])) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `liplab-내데이터-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
  };
  const wipe = async () => {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('liplab.')).forEach((k) => localStorage.removeItem(k));
    } catch { /* ignore */ }
    // the listening-check kit's recordings (components/lab/store.ts) live in IndexedDB, not localStorage (review L7b)
    await new Promise<void>((done) => {
      const t = window.setTimeout(done, 1500); // another tab holding it open: the delete finishes when that tab closes
      try {
        const req = indexedDB.deleteDatabase('liplab-lab-listen');
        req.onsuccess = req.onerror = req.onblocked = () => { window.clearTimeout(t); done(); };
      } catch { window.clearTimeout(t); done(); }
    });
    window.location.assign('/');
  };

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="내 데이터" />
      <p className={m.lead}>내 기록은 내 것이에요. 지금은 이 기기에만 있어요.</p>

      <div className={m.grid}>
        <div className={m.col}>
          <motion.section className={m.section} aria-labelledby="consent-title" {...enter(0, calm)}>
            <h2 id="consent-title" className={m.h2}>동의</h2>
            <div className={m.switches}>
              {/* 스위치 줄은 이름 하나. 무엇을 받고 어디에 쓰는지는 아래 한 줄 표(결정 0020: 이름 뒤 회색 설명 없음) */}
              <Toggle checked={p.healthConsent} onChange={setHealth} label={<>건강정보 동의<span className="visually-hidden">: 기기와 청력검사 결과로 연습을 맞춰요</span></>}>
                <Facts
                  className={css.explain}
                  label="건강정보 동의 내용"
                  items={[
                    { t: '받는 것', d: '기기, 인공와우 켠 날, 청력검사 결과' },
                    { t: '쓰는 곳', d: '소리 지도와 연습 시작점 계산만' },
                    { t: '보관', d: '가입 전 이 기기, 가입 뒤 암호화' },
                    { t: '끄면', d: '바로 지우고 연습 기록으로만 맞춰요' },
                  ]}
                />
                {askHealth && (
                  <div className={css.inset}>
                    <Confirm label="건강정보 동의 끄기 확인" confirmLabel="끄고 지우기" onConfirm={withdraw} onCancel={() => setAskHealth(false)}>
                      <p><b>동의를 끄면 기기와 청력검사 결과를 지워요.</b> 다시 켜면 프로필에서 새로 입력해요.</p>
                    </Confirm>
                  </div>
                )}
              </Toggle>
            </div>
          </motion.section>

          <motion.section className={`${m.section} ${m.grow}`} aria-labelledby="log-title" {...enter(1, calm)}>
            <div className={m.head}>
              <h2 id="log-title" className={m.h2}>동의 기록</h2>
              <span className={m.headVal}><b className="num">{log.length}</b>건</span>
            </div>
            {log.length ? (
              // 기록 한 건 = 한 줄: 무엇을 켜고 껐는지 · 오른쪽 날짜. 지운 것과 판은 화면 읽기 글로 이어 읽는다
              <ol className={m.rows}>
                {log.map((e, i) => (
                  <li key={i} className={m.row}>
                    <span className={m.rowName}>
                      {KEY_WORDS[e.key]} {e.on ? '동의' : '철회'}
                      <span className="visually-hidden">{e.note ? `, ${e.note}` : ''}, {e.version.replace(/\s*·\s*/g, ', ')}</span>
                    </span>
                    <span className={`${m.rowVal} num`}>{dateKo(e.at)} {new Date(e.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={`${m.note} ${css.empty}`}>처음 동의는 프로필을 만들 때 받았어요.</p>
            )}
          </motion.section>
        </div>

        <div className={m.col}>
          <motion.section className={`${m.tile} ${css.stored}`} data-tone="mint" aria-labelledby="data-title" {...enter(1, calm)}>
            <div className={m.head}>
              <h2 id="data-title" className={m.tileName}>이 기기에 저장된 것</h2>
              <span className={m.headVal}><b className="num">{names.length}</b>가지</span>
            </div>
            {names.length
              ? <ul className={m.chips}>{names.map((n) => <li key={n}>{n}</li>)}</ul>
              : <p className={m.note}>저장된 기록이 없어요.</p>}
            <div className={css.dl}>
              <button type="button" className={m.btn} onClick={download}><DownloadSimple size={20} aria-hidden />내 데이터 파일로 내려받기</button>
              <p className={m.note} aria-live="polite">{downloaded ? '내려받았어요. 다른 앱에서도 열려요(JSON).' : '녹음은 들어 있지 않아요.'}</p>
            </div>
          </motion.section>

          <motion.section className={`${m.frame} ${m.grow} ${css.wipe}`} aria-labelledby="del-title" {...enter(2, calm)}>
            <h2 id="del-title" className={m.tileName}>모두 지우기</h2>
            {del === 0 && (
              <>
                <p className={m.note}>위 기록을 모두 지우고 처음 화면으로 가요.</p>
                <div className={m.actions}><button type="button" className={m.btn} onClick={() => setDel(1)}><Trash size={20} aria-hidden />모든 기록 지우기</button></div>
              </>
            )}
            {del === 1 && (
              <Confirm
                label="지우기 1단계"
                confirmLabel="계속"
                cancelLabel="그만두기"
                onConfirm={() => setDel(2)}
                onCancel={() => setDel(0)}
                extra={!downloaded ? <Button variant="secondary" size="md" onClick={download}>먼저 내려받기</Button> : undefined}
              >
                <p><b>정말 모두 지울까요?</b> 지우면 되돌릴 수 없어요.{!downloaded && ' 먼저 내려받아 두면 나중에 다시 볼 수 있어요.'}</p>
                <ul className={css.wipeList}>{names.map((n) => <li key={n}>{n}</li>)}</ul>
              </Confirm>
            )}
            {del === 2 && (
              <Confirm label="지우기 2단계" confirmLabel="네, 모두 지울게요" cancelLabel="지우지 않을래요" onConfirm={() => void wipe()} onCancel={() => setDel(0)}>
                <p><b>마지막 확인이에요.</b> 아래 버튼을 누르면 바로 지워져요.</p>
              </Confirm>
            )}
          </motion.section>
        </div>
      </div>
    </div>
  );
}

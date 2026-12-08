import { useState } from 'react';
import { motion } from 'motion/react';
import { DownloadSimple, FirstAid, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { profileStore, useProfile } from '../../state/profile';
import { dateKo } from './data';
import { CONSENT_VERSION, meActions, useMe } from './meStore';
import m from './me.module.css';
import css from './Privacy.module.css';

const STORE_NAMES: Record<string, string> = {
  'liplab.profile.v1': '듣기 프로필',
  'liplab.settings.v1': '보기 설정',
  'liplab.cards.v1': '카드와 함께 카드',
  'liplab.me.v1': '동의 기록·연결',
};
const KEY_WORDS: Record<string, string> = { health: '건강정보', 'family-voice': '가족 목소리 녹음', 'launch-news': '출시 소식', 'founder-intent': '창립 회원가 의향' };

function readLocal() {
  const out: { key: string; bytes: number; value: unknown }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (!k.startsWith('liplab.')) continue;
      const raw = localStorage.getItem(k) ?? '';
      let value: unknown = raw;
      try { value = JSON.parse(raw); } catch { /* keep raw */ }
      out.push({ key: k, bytes: new Blob([raw]).size, value });
    }
  } catch { /* storage blocked */ }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

export function Privacy() {
  const calm = useCalm();
  const p = useProfile((s) => s);
  const log = useMe((s) => s.consentLog);
  const [askHealth, setAskHealth] = useState(false);
  const [del, setDel] = useState<0 | 1 | 2>(0);
  const [downloaded, setDownloaded] = useState(false);
  const local = readLocal();
  const total = local.reduce((a, x) => a + x.bytes, 0);

  const setHealth = (on: boolean) => {
    if (!on) { setAskHealth(true); return; }
    profileStore.set({ healthConsent: true });
    meActions.log({ key: 'health', on: true, version: CONSENT_VERSION.health });
  };
  const withdraw = () => {
    profileStore.set({ healthConsent: false, device: null, ciActivated: null, audiogram: null });
    meActions.log({ key: 'health', on: false, version: CONSENT_VERSION.health, note: '기기·청력검사 결과 지움' });
    setAskHealth(false);
  };
  const download = () => {
    const data = { app: 'LIPLAB', exportedAt: new Date().toISOString(), note: '이 기기에 저장된 LIPLAB 기록 전부예요.', stores: Object.fromEntries(local.map((x) => [x.key, x.value])) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `liplab-내데이터-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
  };
  const wipe = () => {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('liplab.')).forEach((k) => localStorage.removeItem(k));
    } catch { /* ignore */ }
    window.location.assign('/');
  };

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="내 데이터" lead="내 기록은 내 것이에요. 가입 전인 지금은 모두 이 기기에만 저장돼요." />

      <div className={m.cols}>
        <div className={m.stack}>
          <motion.section className={m.section} aria-labelledby="consent-title" {...enter(0, calm)}>
            <div className={m.sectionHead}><h2 id="consent-title">동의</h2><span className={m.meta}>언제든 바꿀 수 있어요</span></div>
            <div className={m.panel}>
              <Toggle checked={p.healthConsent} onChange={setHealth} icon={<FirstAid size={22} />} label="건강정보 동의" hint="기기와 청력검사 결과를 받아 연습을 맞추는 데 써요">
                <dl className={css.explain}>
                  <div><dt>받는 것</dt><dd>쓰는 기기(보청기·인공와우), 인공와우 켠 날, 청력검사 결과</dd></div>
                  <div><dt>쓰는 곳</dt><dd>내 소리 지도와 연습 시작점 계산. 다른 곳에는 쓰지 않아요</dd></div>
                  <div><dt>보관</dt><dd>가입 전에는 이 기기에만, 가입 뒤에는 암호화해서 보관해요</dd></div>
                  <div><dt>끄면</dt><dd>위 정보를 바로 지우고, 자기 평가와 연습 기록만으로 맞춰요. 앱은 그대로 쓸 수 있어요</dd></div>
                </dl>
                {askHealth && (
                  <div className={`${m.confirm} ${css.inset}`} role="group" aria-label="건강정보 동의 끄기 확인">
                    <p><b>동의를 끄면 기기와 청력검사 결과를 지워요.</b> 다시 켜면 프로필에서 새로 입력해요.</p>
                    <div className={m.confirmRow}>
                      <Button variant="ink" size="md" onClick={withdraw}>끄고 지우기</Button>
                      <Button variant="quiet" size="md" onClick={() => setAskHealth(false)} autoFocus>그대로 두기</Button>
                    </div>
                  </div>
                )}
              </Toggle>
            </div>
            <details className={css.log}>
              <summary>동의 기록 <span className="num">{log.length}</span>건</summary>
              {log.length ? (
                <ol>
                  {log.map((e, i) => (
                    <li key={i}>
                      <span className="num">{dateKo(e.at)} {new Date(e.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>
                      <span>{KEY_WORDS[e.key]} {e.on ? '동의' : '철회'}{e.note ? ` · ${e.note}` : ''}</span>
                      <span className="mono">{e.version}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={m.note}>이 기기에서 바꾼 기록이 아직 없어요. 처음 동의는 프로필을 만들 때 받았어요.</p>
              )}
            </details>
          </motion.section>
        </div>

        <div className={m.stack}>
          <motion.section className={m.section} aria-labelledby="data-title" {...enter(1, calm)}>
            <div className={m.sectionHead}><h2 id="data-title">이 기기에 저장된 것</h2><span className={`${m.meta} mono`}>{(total / 1024).toFixed(1)}KB</span></div>
            <div className={m.panel}>
              <table className={css.table}>
                <thead><tr><th scope="col">무엇</th><th scope="col" className="num">크기</th></tr></thead>
                <tbody>
                  {local.length ? local.map((x) => (
                    <tr key={x.key}><td>{STORE_NAMES[x.key] ?? x.key}<small className="mono">{x.key}</small></td><td className="mono">{x.bytes < 1024 ? `${x.bytes}B` : `${(x.bytes / 1024).toFixed(1)}KB`}</td></tr>
                  )) : <tr><td colSpan={2}>저장된 기록이 없어요.</td></tr>}
                </tbody>
              </table>
              <div className={css.dl}>
                <Button variant="secondary" onClick={download} icon={<DownloadSimple size={20} aria-hidden />}>내 데이터 내려받기 (JSON)</Button>
                <p className={m.note} aria-live="polite">{downloaded ? '내려받았어요. 다른 앱에서도 열 수 있는 형식이에요.' : '녹음은 들어 있지 않아요. 가족 목소리 녹음은 이 탭의 메모리에만 있어요.'}</p>
              </div>
            </div>
          </motion.section>

          <motion.section className={m.section} aria-labelledby="del-title" {...enter(2, calm)}>
            <div className={m.sectionHead}><h2 id="del-title">모두 지우기</h2></div>
            <div className={`${m.panel} ${m.panelPad}`}>
              {del === 0 && (
                <>
                  <p className={m.note}>프로필, 설정, 카드, 동의 기록을 이 기기에서 모두 지워요. 처음 화면으로 돌아가요.</p>
                  <div><Button variant="quiet" onClick={() => setDel(1)} icon={<Trash size={20} aria-hidden />}>모든 기록 지우기</Button></div>
                </>
              )}
              {del === 1 && (
                <div className={m.confirm} role="group" aria-label="지우기 1단계">
                  <p><b>정말 모두 지울까요?</b> 지우면 되돌릴 수 없어요.{!downloaded && ' 먼저 내려받아 두면 나중에 다시 볼 수 있어요.'}</p>
                  <ul className={css.wipeList}>{local.map((x) => <li key={x.key}>{STORE_NAMES[x.key] ?? x.key}</li>)}</ul>
                  <div className={m.confirmRow}>
                    {!downloaded && <Button variant="secondary" size="md" onClick={download}>먼저 내려받기</Button>}
                    <Button variant="ink" size="md" onClick={() => setDel(2)}>계속</Button>
                    <Button variant="quiet" size="md" onClick={() => setDel(0)}>그만두기</Button>
                  </div>
                </div>
              )}
              {del === 2 && (
                <div className={m.confirm} role="group" aria-label="지우기 2단계">
                  <p><b>마지막 확인이에요.</b> 아래 버튼을 누르면 바로 지워져요.</p>
                  <div className={m.confirmRow}>
                    <Button variant="ink" size="md" onClick={wipe}>네, 모두 지울게요</Button>
                    <Button variant="quiet" size="md" onClick={() => setDel(0)} autoFocus>지우지 않을래요</Button>
                  </div>
                </div>
              )}
            </div>
          </motion.section>
        </div>
      </div>
    </div>
  );
}

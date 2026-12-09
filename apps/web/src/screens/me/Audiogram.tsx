import { useState } from 'react';
import { useNavigate } from 'react-router';
import { m as motion } from 'motion/react';
import { Check, Lock } from '@phosphor-icons/react';
import { AudiogramEditor, type AudioPoint } from '../../components/onboarding/AudiogramEditor';
import { MiniAudiogram, audiogramSentence } from '../../components/me/MiniAudiogram';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { enter, useCalm } from '../../components/ui/useCalm';
import { hearingLine, profileStore, useProfile } from '../../state/profile';
import { CONSENT_VERSION, meActions } from './meStore';
import m from './me.module.css';
import css from './Audiogram.module.css';

/** 온보딩과 같은 동의 내용. 지우는 곳만 지금 이름('내 데이터')으로 */
const CONSENT_ROWS: [string, string][] = [
  ['쓰는 곳', '내 소리 지도에 ‘들리기 어려울 수 있는 곳’을 그리고, 연습 순서를 정해요.'],
  ['받는 것', '높낮이별로 들리기 시작하는 크기(왼쪽 귀, 오른쪽 귀)와 넣은 날짜'],
  ['보관', '가입 전에는 이 기기에만 있어요. 가입하면 암호화해서 보관해요.'],
  ['지우기', '‘나 → 내 데이터’에서 언제든 지울 수 있고, 지우면 바로 사라져요.'],
  ['동의하지 않으면', '불이익은 없어요. 자기 평가와 소리 체크로 시작점을 정해요.'],
];

/** 동의 화면 오른쪽의 예시 선(실제 값이 아님을 이름에 밝힌다) */
const SAMPLE = [
  { hz: 250, db: 20 }, { hz: 500, db: 25 }, { hz: 1000, db: 35 }, { hz: 2000, db: 50 }, { hz: 4000, db: 60 }, { hz: 8000, db: 65 },
];

/** 결과지 기호 하나(선 그림) */
function Mark({ kind }: { kind: 'o' | 'x' }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden className={css.mark}>
      {kind === 'o' ? <circle cx="12" cy="12" r="7" /> : <path d="M6 6 L18 18 M18 6 L6 18" />}
    </svg>
  );
}

/** 건강정보 동의 전: 동의 내용을 읽고 체크해야 넣기로 넘어간다(내 데이터의 동의와 같은 기록을 남긴다). */
function Consent({ onCancel }: { onCancel: () => void }) {
  const calm = useCalm();
  const [ok, setOk] = useState(false);
  const agree = () => {
    profileStore.set({ healthConsent: true });
    meActions.log({ key: 'health', on: true, version: CONSENT_VERSION.health });
  };
  return (
    <div className={m.grid}>
      <motion.section className={m.col} aria-labelledby="consent-doc" {...enter(0, calm)}>
        <div className={m.head}>
          <h2 id="consent-doc" className={`${m.h2} ${css.docTitle}`}><Lock size={22} aria-hidden /> 건강정보 수집과 이용 동의</h2>
          <span className={m.headVal}>선택</span>
        </div>
        <ul className={m.rows}>
          {CONSENT_ROWS.map(([k, v]) => <li key={k}><p className={m.para}><b>{k}</b> {v}</p></li>)}
        </ul>
        <label className={css.agree} data-on={ok || undefined}>
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="visually-hidden" />
          <span className={css.box} aria-hidden>{ok && <Check size={18} weight="bold" />}</span>
          <span>위 내용을 읽었고, 청력검사 결과를 넣는 데 동의해요</span>
        </label>
        <div className={m.actions}>
          <Button variant="primary" disabled={!ok} onClick={agree}>동의하고 결과 넣기</Button>
          <button type="button" className={m.btn} onClick={onCancel}>그만두기</button>
        </div>
      </motion.section>

      <motion.section className={`${m.tile} ${m.grow} ${css.sample}`} data-tone="sky" aria-labelledby="sample-title" {...enter(1, calm)}>
        <h2 id="sample-title" className={m.tileName}>넣으면 이렇게 보여요</h2>
        <div className={css.chart}>
          <MiniAudiogram line={SAMPLE} label="예시 청력도. 높은 소리 쪽이 더 약한 모양" />
        </div>
        <p className={m.note}>예시예요. 결과를 넣으면 내 선으로 그리고, 빗금으로 들리기 어려울 수 있는 곳을 보여 줘요. 앱의 예상이고, 청력검사가 아니에요.</p>
      </motion.section>
    </div>
  );
}

/**
 * /me/audiogram(결정 0020): 듣기 프로필의 '내 청력도'를 넣거나 고친다. 온보딩과 같은 편집기, 같은 저장소(profile.audiogram).
 * PC 두 칸: 왼쪽 = 편집기와 저장, 오른쪽 = 결과지 읽는 법(하늘 면: ○ 오른쪽, ✕ 왼쪽, 빈칸). 동의가 없으면 동의부터.
 */
export function Audiogram() {
  const calm = useCalm();
  const nav = useNavigate();
  const p = useProfile((s) => s);
  const [draft, setDraft] = useState<AudioPoint[] | null>(p.audiogram);
  const back = () => nav('/me/profile');
  const line = hearingLine(draft);
  const save = () => {
    const clean = draft?.filter((q) => q.left !== undefined || q.right !== undefined) ?? null;
    profileStore.set({ audiogram: clean && clean.length ? clean : null });
    nav('/me/profile', { state: { saved: '청력도' } });
  };

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me/profile', label: '듣기 프로필' }} title="내 청력도" />
      {p.healthConsent ? (
        <>
          <p className={m.lead}>결과지의 점을 그대로 옮겨 주세요. ○는 오른쪽, ✕는 왼쪽 귀예요. 모르는 칸은 비워 둬요.</p>
          <div className={m.grid}>
            <motion.div className={m.col} {...enter(0, calm)}>
              <AudiogramEditor value={draft} onChange={setDraft} />
              <div className={m.actions}>
                <Button variant="primary" onClick={save}>저장하기</Button>
                <button type="button" className={m.btn} onClick={back}>취소</button>
              </div>
            </motion.div>

            <motion.section className={`${m.tile} ${m.grow}`} data-tone="sky" aria-labelledby="read-title" {...enter(1, calm)}>
              <h2 id="read-title" className={m.tileName}>결과지 읽는 법</h2>
              <ul className={m.rows}>
                <li className={m.row}><Mark kind="o" /><span className={m.rowName}>오른쪽 귀</span><span className={m.rowVal}>동그라미</span></li>
                <li className={m.row}><Mark kind="x" /><span className={m.rowName}>왼쪽 귀</span><span className={m.rowVal}>가위표</span></li>
                <li><p className={m.para}><b>위아래</b> 위로 갈수록 작은 소리도 들린다는 뜻이에요.</p></li>
                <li><p className={m.para}><b>왼쪽 오른쪽</b> 왼쪽이 낮은 소리, 오른쪽이 높은 소리예요.</p></li>
                <li><p className={m.para}><b>빈칸</b> 모르는 칸은 비워 둬도 돼요.</p></li>
              </ul>
              {line && (
                <div className={css.chart}>
                  <MiniAudiogram line={line} label={`미리 보기, 두 귀 중 더 잘 들리는 쪽. ${audiogramSentence(line)}`} />
                </div>
              )}
              <p className={m.note}>{line ? <><b>{audiogramSentence(line)}</b> </> : null}넣은 결과로 소리 지도에 들리기 어려울 수 있는 곳을 그려요. 앱의 예상이고, 청력검사가 아니에요.</p>
            </motion.section>
          </div>
        </>
      ) : (
        <>
          <p className={m.lead}>청력검사 결과는 건강정보라서 동의를 먼저 받아요.</p>
          <Consent onCancel={back} />
        </>
      )}
    </div>
  );
}

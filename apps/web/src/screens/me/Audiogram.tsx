import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Lock } from '@phosphor-icons/react';
import { AudiogramEditor, type AudioPoint } from '../../components/onboarding/AudiogramEditor';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { profileStore, useProfile } from '../../state/profile';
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

/** 건강정보 동의 전: 동의 내용을 읽고 체크해야 넣기로 넘어간다(내 데이터의 동의와 같은 기록을 남긴다). */
function Consent({ onCancel }: { onCancel: () => void }) {
  const [ok, setOk] = useState(false);
  const agree = () => {
    profileStore.set({ healthConsent: true });
    meActions.log({ key: 'health', on: true, version: CONSENT_VERSION.health });
  };
  return (
    <div className={css.consent}>
      <section className={`${css.doc} sq`} aria-labelledby="consent-doc">
        <h2 id="consent-doc"><Lock size={18} aria-hidden /> 건강정보 수집과 이용 동의 <span>(선택)</span></h2>
        <dl>
          {CONSENT_ROWS.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
        </dl>
      </section>
      <label className={css.agree}>
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
        <span>위 내용을 읽었고, 청력검사 결과를 넣는 데 동의해요</span>
      </label>
      <div className={css.actions}>
        <Button variant="primary" disabled={!ok} onClick={agree}>동의하고 결과 넣기</Button>
        <Button variant="quiet" size="md" onClick={onCancel}>그만두기</Button>
      </div>
    </div>
  );
}

/**
 * /me/audiogram: 듣기 프로필의 '내 청력도'를 넣거나 고친다. 온보딩과 같은 편집기, 같은 저장소(profile.audiogram).
 * 건강정보 동의가 없으면 동의부터. 저장하면 듣기 프로필로 돌아가 '저장했어요'를 보여 준다.
 */
export function Audiogram() {
  const nav = useNavigate();
  const p = useProfile((s) => s);
  const [draft, setDraft] = useState<AudioPoint[] | null>(p.audiogram);
  const back = () => nav('/me/profile');
  const save = () => {
    const clean = draft?.filter((q) => q.left !== undefined || q.right !== undefined) ?? null;
    profileStore.set({ audiogram: clean && clean.length ? clean : null });
    nav('/me/profile', { state: { saved: '청력도' } });
  };

  return (
    <div className={m.page}>
      <PageHead
        back={{ to: '/me/profile', label: '듣기 프로필' }}
        title="내 청력도"
        lead={p.healthConsent
          ? '결과지의 점을 그대로 옮겨 주세요. ○는 오른쪽, ✕는 왼쪽 귀예요. 모르는 칸은 비워 둬요.'
          : '청력검사 결과는 건강정보라서 동의를 먼저 받아요.'}
      />
      {p.healthConsent ? (
        <div className={css.edit}>
          <AudiogramEditor value={draft} onChange={setDraft} />
          <p className={m.note}>넣은 결과로 소리 지도에 들리기 어려울 수 있는 곳을 그려요. 앱의 예상이고, 청력검사가 아니에요.</p>
          <div className={css.actions}>
            <Button variant="primary" onClick={save}>저장하기</Button>
            <Button variant="quiet" size="md" onClick={back}>취소</Button>
          </div>
        </div>
      ) : (
        <Consent onCancel={back} />
      )}
    </div>
  );
}

import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { PencilSimple } from '@phosphor-icons/react';
import { BandLadder } from '../../components/me/BandLadder';
import { ProfileEmpty } from '../../components/me/ProfileEmpty';
import { PageHead } from '../../components/ui/PageHead';
import { TickMeter } from '../../components/ui/ProgressTicks';
import { Row, Rows } from '../../components/ui/Row';
import { enter, useCalm } from '../../components/ui/useCalm';
import { BAND_NAME, estimateBand, useProfile } from '../../state/profile';
import { useSettings } from '../../state/settings';
import { useAuth } from '../../state/auth';
import { useSyncStatus } from '../../state/sync';
import { usePractice } from '../../state/practice';
import { todayPlan } from '../../session/plan';
import { linkCountsFor, sharingStore } from '../../state/sharing';
import { dateKo, daysSince, GOAL_WORDS, profileSentences } from './data';
import { useMe, useVoiceSessions } from './meStore';
import m from './me.module.css';
import css from './MeHome.module.css';

const THEME_WORD = { system: '기기 테마', light: '밝게', dark: '어둡게' } as const;
/** a sound check is suggested again after this many days */
const CHECK_CYCLE = 28;

function localBytes(): number {
  let n = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith('liplab.')) n += k.length + (localStorage.getItem(k)?.length ?? 0);
    }
  } catch { /* private mode */ }
  return n * 2; // UTF-16
}

function ProfileCard() {
  const p = useProfile((s) => s);
  const sessions = usePractice((s) => s.sessions);
  if (!p.onboarded) {
    return (
      <section className={m.panel} aria-labelledby="profile-title">
        <ProfileEmpty headingId="profile-title" />
      </section>
    );
  }
  const band = p.band ?? estimateBand(p);
  const plan = todayPlan({ band, minutes: p.minutes }, sessions);
  const lines = profileSentences(p);
  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  return (
    <section className={`${m.panel} ${css.profile}`} aria-labelledby="profile-title">
      <div className={css.profileHead}>
        <h2 id="profile-title">내 듣기 프로필</h2>
        <Link to="/me/profile" className={css.edit}><PencilSimple size={18} aria-hidden /> 고치기</Link>
      </div>
      {lines.length > 0 && (
        <ul className={css.sentences}>
          {lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      )}
      <div className={css.bandBlock}>
        <p className={css.bandTitle}>연습 시작점 <b>{BAND_NAME[band]}</b></p>
        <BandLadder band={band} />
        {/* the ladder names a stage; say what is practised in it now (critique r2 P2: '낱말·문장' vs 사/자/차) */}
        {plan.listening && <p className={css.nowStep}>지금 연습 <b>{plan.step.title}</b></p>}
        <p className={m.note}>청력 등급이 아니라 연습을 시작한 자리예요. 언제든 한 칸씩 옮길 수 있어요.</p>
      </div>
      <dl className={css.facts}>
        <div><dt>목표</dt><dd>{p.goals.length ? p.goals.map((g) => GOAL_WORDS[g]).join(' · ') : '아직 고르지 않았어요'}</dd></div>
        <div><dt>하루</dt><dd><span className="mono">{p.minutes}</span>분</dd></div>
        <div>
          <dt>소리 체크</dt>
          <dd>
            {p.check.doneAt ? (<><span className="num">{dateKo(p.check.doneAt)}</span> · <span className="mono">{checkDays}</span>일 전</>) : '아직 안 했어요'}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function MeHome() {
  const calm = useCalm();
  const p = useProfile((s) => s);
  const settings = useSettings((s) => s);
  const me = useMe((s) => s);
  const voices = useVoiceSessions();
  const { signedIn, learnerId } = useAuth();
  const sync = useSyncStatus();
  sharingStore.use((s) => s.counts); // re-render when 연결 refreshes the counts
  const links = linkCountsFor(learnerId);
  // what the last visit to 연결 saw; nothing until this device has asked the server (never a guessed '없음')
  const linkValue = !signedIn ? '로그인 필요' : !links ? undefined : links.pending ? `요청 ${links.pending}건` : links.active ? `${links.active}명과 연결` : '연결 없음';
  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  const kb = (localBytes() / 1024).toFixed(1);
  const settingWords = [
    `글자 ${Math.round(settings.textScale * 100)}%`,
    THEME_WORD[settings.theme],
    settings.simple && '필요한 것만',
    settings.contrast === 'high' && '고대비',
    settings.bigButtons && '큰 버튼',
  ].filter(Boolean).join(' · ');

  // real values only: what this device knows, measured
  const checkValue = checkDays === null ? '아직 안 했어요' : (
    <>
      <TickMeter value={Math.min(checkDays, CHECK_CYCLE)} total={CHECK_CYCLE} size="sm" label={`지난 소리 체크 뒤 ${checkDays}일 지났어요. ${CHECK_CYCLE}일마다 권해요`} />
      <span className="mono" aria-hidden>{checkDays >= CHECK_CYCLE ? '다시 할 때' : `${CHECK_CYCLE - checkDays}일 뒤`}</span>
    </>
  );
  const firstVoice = voices[0];
  const voiceValue = firstVoice ? (
    <>
      <TickMeter value={firstVoice.takes.length} total={20} size="sm" label={`${firstVoice.who}: 문장 20개 중 ${firstVoice.takes.length}개 녹음`} />
      <span className="mono" aria-hidden>{firstVoice.takes.length}/20</span>
    </>
  ) : me.invites.length ? `초대 ${me.invites.length}명 · 녹음 전` : '아직 없어요';

  return (
    <div className={m.page}>
      <PageHead
        title="나"
        lead={[p.label, '베타 · 모든 기능 무료'].filter(Boolean).join(' · ')}
      />

      <div className={`${m.cols} ${m.colsWide}`}>
        <motion.div {...enter(1, calm)}><ProfileCard /></motion.div>

        <div className={m.stack}>
          <motion.section className={m.section} aria-labelledby="grp-0" {...enter(2, calm)}>
            <h2 id="grp-0" className={css.groupTitle}>연습과 사람</h2>
            <Rows>
              <Row to="/check/0" tone="peach" icon={<img src="/f3d/ear.webp" alt="" width={30} height={30} />} title="소리 체크 다시 하기" description="청력검사가 아니에요. 연습 시작점을 다시 찾아요." value={checkValue} />
              <Row to="/me/family" tone="mint" icon={<img src="/f3d/mic.webp" alt="" width={30} height={30} />} title="가족 목소리" description="가족이 읽어 준 문장으로 연습해요" value={voiceValue} />
              <Row to="/me/links" tone="sky" icon={<img src="/f3d/teacher.webp" alt="" width={30} height={30} />} title="선생님·보호자 연결" description="숙제를 받고, 내가 허락한 기록만 함께 봐요" value={linkValue} />
            </Rows>
          </motion.section>
          <motion.section className={m.section} aria-labelledby="grp-1" {...enter(3, calm)}>
            <h2 id="grp-1" className={css.groupTitle}>앱</h2>
            <Rows>
              <Row to="/me/settings" tone="lavender" icon={<img src="/f3d/gear.webp" alt="" width={30} height={30} />} title="보기 설정" description="글자 크기, 테마, 고대비, 움직임, 진동" value={settingWords} />
              <Row to="/me/plan" tone="lemon" icon={<img src="/f3d/credit-card.webp" alt="" width={30} height={30} />} title="플랜" description="베타 동안 모든 기능이 무료예요" value="베타 · 무료" />
              <Row
                to="/me/account" tone="sky" icon={<img src="/f3d/cloud.webp" alt="" width={30} height={30} />} title="계정과 백업"
                description={signedIn ? '기기를 바꿔도 이어서 해요' : '계정 없이도 모든 연습을 할 수 있어요'}
                value={!signedIn ? '이 기기에만' : sync.pending ? <><span className="mono">{sync.pending}</span>개 대기</> : '백업됨'}
              />
              <Row to="/me/privacy" tone="peach" icon={<img src="/f3d/card-box.webp" alt="" width={30} height={30} />} title="내 데이터" description="동의, 내려받기, 모두 지우기" value={<>이 기기 <span className="mono">{kb}KB</span></>} />
              <Row to="/me/licenses" tone="mint" icon={<img src="/f3d/scroll.webp" alt="" width={30} height={30} />} title="오픈소스 고지" description="글꼴·아이콘·라이브러리의 라이선스" />
            </Rows>
          </motion.section>
        </div>
      </div>
    </div>
  );
}

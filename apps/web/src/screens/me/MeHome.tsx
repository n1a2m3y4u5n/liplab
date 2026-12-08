import { Link } from 'react-router';
import { motion } from 'motion/react';
import {
  CaretRight, ChalkboardTeacher, CreditCard, Database, Ear, Microphone, PencilSimple, SlidersHorizontal,
} from '@phosphor-icons/react';
import { BandLadder } from '../../components/me/BandLadder';
import { Doka } from '../../components/Doka';
import { ButtonLink } from '../../components/ui/Button';
import { enter, useCalm } from '../../components/ui/useCalm';
import { learner } from '../../data/mock';
import { estimateBand, useProfile } from '../../state/profile';
import { useSettings } from '../../state/settings';
import { dateKo, daysSince, familyRecordings, GOAL_WORDS, profileSentences, therapist } from './data';
import { useMe } from './meStore';
import m from './me.module.css';
import css from './MeHome.module.css';

const THEME_WORD = { system: '기기 테마', light: '밝게', dark: '어둡게' } as const;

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
  if (!p.onboarded) {
    return (
      <section className={`${m.panel} ${m.panelPad} ${css.emptyProfile}`} aria-labelledby="profile-title">
        <Doka state="watching" size={72} />
        <h2 id="profile-title">아직 듣기 프로필이 없어요</h2>
        <p className={m.lead}>평소 어떻게 듣는지 3분이면 알려 줄 수 있어요. 앱이 연습 시작점과 함께 카드를 거기에 맞춰요.</p>
        <ButtonLink to="/welcome" variant="primary">내 프로필 3분 만들기</ButtonLink>
      </section>
    );
  }
  const band = p.band ?? estimateBand(p);
  const lines = profileSentences(p);
  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  return (
    <section className={`${m.panel} ${css.profile}`} aria-labelledby="profile-title">
      <div className={css.profileHead}>
        <h2 id="profile-title">내 듣기 프로필</h2>
        <Link to="/me/profile" className={css.edit}><PencilSimple size={18} aria-hidden /> 고치기</Link>
      </div>
      <ul className={css.sentences}>
        {lines.map((l) => <li key={l}>{l}</li>)}
      </ul>
      <div className={css.bandBlock}>
        <p className={css.bandTitle}>연습 시작점 <b>{['눈으로 먼저', '소리 알아차리기', '소리 구별', '낱말·문장', '실생활 듣기'][band]}</b></p>
        <BandLadder band={band} />
        <p className={m.note}>청력 등급이 아니라 연습을 시작한 자리예요. 언제든 한 칸씩 옮길 수 있어요.</p>
      </div>
      <dl className={css.facts}>
        <div><dt>목표</dt><dd>{p.goals.length ? p.goals.map((g) => GOAL_WORDS[g]).join(' · ') : '아직 고르지 않았어요'}</dd></div>
        <div><dt>하루</dt><dd><span className="num">{p.minutes}분</span></dd></div>
        <div>
          <dt>소리 체크</dt>
          <dd>
            {p.check.doneAt ? (<><span className="num">{dateKo(p.check.doneAt)}</span> · <span className="num">{checkDays}일</span> 전</>) : '아직 안 했어요'}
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
  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  const kb = (localBytes() / 1024).toFixed(1);
  const fam = familyRecordings.filter((r) => !me.hiddenVoices.includes(r.id));
  const settingWords = [
    `글자 ${Math.round(settings.textScale * 100)}%`,
    THEME_WORD[settings.theme],
    settings.simple && '간단하게',
    settings.contrast === 'high' && '고대비',
    settings.bigButtons && '큰 버튼',
  ].filter(Boolean).join(' · ');

  const groups = [
    {
      title: '연습과 사람',
      rows: [
        {
          to: '/check/0', Icon: Ear, title: '소리 체크 다시 하기',
          sub: '청력검사가 아니에요. 연습 시작점을 다시 찾아요.',
          meta: checkDays === null ? '아직 안 했어요' : checkDays >= 28 ? '다시 해 볼 때예요' : `${28 - checkDays}일 뒤 권해요`,
        },
        { to: '/me/family', Icon: Microphone, title: '가족 목소리', sub: '가족이 읽어 준 문장으로 연습해요', meta: fam.length ? fam.map((r) => `${r.who.split(' ')[0]} ${r.done}/${r.total}`).join(' · ') : '아직 없어요' },
        { to: '/me/links', Icon: ChalkboardTeacher, title: '선생님·보호자 연결', sub: '숙제를 받고, 허락한 기록만 함께 봐요', meta: me.therapistConnected ? `${therapist.name} 선생님` : '연결 없음' },
      ],
    },
    {
      title: '앱',
      rows: [
        { to: '/me/settings', Icon: SlidersHorizontal, title: '보기 설정', sub: '글자 크기, 테마, 고대비, 움직임, 진동', meta: settingWords },
        { to: '/me/plan', Icon: CreditCard, title: '플랜', sub: '베타 동안 모든 기능이 무료예요', meta: '베타 · 무료' },
        { to: '/me/privacy', Icon: Database, title: '내 데이터', sub: '동의, 내려받기, 모두 지우기', meta: `이 기기 ${kb}KB` },
      ],
    },
  ];

  return (
    <div className={m.page}>
      <motion.header className={css.hello} {...enter(0, calm)}>
        <span className={`${css.avatar} sq`} aria-hidden>{learner.name.slice(0, 1)}</span>
        <div>
          <h1>{learner.name}</h1>
          <p>{[p.label, '베타 · 모든 기능 무료'].filter(Boolean).join(' · ')}</p>
        </div>
      </motion.header>

      <div className={`${m.cols} ${m.colsWide}`}>
        <motion.div {...enter(1, calm)}><ProfileCard /></motion.div>

        <div className={m.stack}>
          {groups.map((g, gi) => (
            <motion.section key={g.title} className={m.section} aria-labelledby={`grp-${gi}`} {...enter(2 + gi, calm)}>
              <h2 id={`grp-${gi}`} className={css.groupTitle}>{g.title}</h2>
              <ul className={`${m.rows} ${m.panel}`}>
                {g.rows.map(({ to, Icon, title, sub, meta }) => (
                  <li key={to}>
                    <Link to={to} className={m.row} viewTransition>
                      <span className={m.rowIcon}><Icon size={22} aria-hidden /></span>
                      <span className={m.rowText}>
                        <b>{title}</b>
                        <small>{sub}</small>
                        <small className={css.metaPhone}>{meta}</small>
                      </span>
                      <span className={`${m.rowMeta} ${css.metaWide}`}>{meta}</span>
                      <CaretRight size={18} aria-hidden className={m.chev} />
                    </Link>
                  </li>
                ))}
              </ul>
            </motion.section>
          ))}
        </div>
      </div>
    </div>
  );
}

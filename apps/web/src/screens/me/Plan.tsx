import { useId } from 'react';
import { motion } from 'motion/react';
import { Check } from '@phosphor-icons/react';
import { PageHead } from '../../components/ui/PageHead';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { dateKo } from './data';
import { meActions, useMe } from './meStore';
import m from './me.module.css';
import css from './Plan.module.css';

/** 06-monetization §1.1 — these never sit behind a payment, even if billing is down. */
const ALWAYS_FREE = [
  { t: '듣기 프로필과 소리 체크', d: '모든 연습의 시작점' },
  { t: '요청 카드, 상황 카드 읽기', d: '병원·관공서에서 바로 쓰는 도구' },
  { t: '‘나와 대화하는 법’ 카드, 가족 1분 안내', d: '대화 부담을 나눠요' },
  { t: '내 귀 노트와 병원용 내보내기', d: '의료진과 나누는 기록' },
  { t: '데이터 내려받기, 계정 삭제', d: '개인정보 권리' },
  { t: '접근성 설정 전부', d: '큰 글씨, 고대비, 진동, 재생 속도' },
  { t: '피로 점검, 매달 한 번 실제 대화 확인', d: '안전하고 정직한 숫자' },
  { t: '선생님이 낸 숙제 하기', d: '숙제 때문에 결제하지 않아요' },
];

const TIERS = [
  { name: '기본', who: '모두', month: '0원', year: null, gives: '언제나 무료 전부 + 하루 권장량(오늘의 연습 하루 1회, 약 10분)' },
  { name: '플러스', who: '혼자 연습하는 분', month: '7,900원', year: '59,000원', gives: '무제한 연습과 자유 연습, 모든 목소리·소음, 정밀 참고 점수, 자세한 기록' },
  { name: '가족', who: '보호자, 부모님을 돕는 자녀', month: '12,900원', year: '99,000원', gives: '학습자 4명까지 각각 플러스, 보호자 상세 보기' },
  { name: '선생님', who: '언어재활사·청능사', month: '19,900원', year: '199,000원', gives: '학습자 30명, 숙제 묶음, 취약 소리 대시보드' },
];

const STEPS = [
  { k: '지금', t: '베타', d: '모든 기능 무료. 결제 정보를 받지 않아요.' },
  { k: '출시 60일 전', t: '미리 알림', d: '앱과 이메일로 날짜와 가격을 알려 드려요.' },
  { k: '출시일', t: '정식 출시', d: '베타 계정은 30일 동안 모든 기능이 그대로예요.' },
  { k: '출시 30일 뒤', t: '내가 고른 대로', d: '고르지 않으면 기본(무료)으로 돌아가요. 기록은 그대로예요.' },
];

export function Plan() {
  const calm = useCalm();
  const uid = useId();
  const news = useMe((s) => s.launchNews);
  const intent = useMe((s) => s.founderIntent);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="플랜" />

      <motion.section className={css.now} aria-labelledby="now-title" {...enter(0, calm)}>
        <h2 id="now-title">지금은 베타예요.<br />모든 기능이 무료예요.</h2>
        <ul className={css.promises}>
          <li><Check size={18} weight="bold" aria-hidden />결제 정보를 받지 않아요</li>
          <li><Check size={18} weight="bold" aria-hidden />베타가 끝나도 내가 동의하지 않으면 결제되지 않아요</li>
          <li><Check size={18} weight="bold" aria-hidden />어떤 플랜이든 내 기록은 그대로 남아요</li>
        </ul>
      </motion.section>

      <motion.ol className={css.timeline} aria-label="베타에서 정식 출시까지" {...enter(1, calm)}>
        {STEPS.map((s, i) => (
          <li key={s.k} data-now={i === 0 || undefined}>
            <span className={css.when}>{s.k}</span>
            <b>{s.t}</b>
            <span className={css.what}>{s.d}</span>
          </li>
        ))}
      </motion.ol>
      <p className={`${m.note} ${css.dateNote}`}>출시일은 아직 정하지 않았어요. 정해지면 60일 전에 알려 드려요.</p>

      <div className={`${m.cols} ${css.cols}`}>
        <motion.section className={css.free} aria-labelledby="free-title" {...enter(2, calm)}>
          <h2 id="free-title">출시 뒤에도 언제나 무료</h2>
          <p>소통과 안전에 필요한 것은 돈으로 막지 않아요. 결제 서버가 멈춰도 이것들은 동작해요.</p>
          <ul>
            {ALWAYS_FREE.map((f) => (
              <li key={f.t}><Check size={18} weight="bold" aria-hidden /><span><b>{f.t}</b><small>{f.d}</small></span></li>
            ))}
          </ul>
        </motion.section>

        <motion.section className={m.section} aria-labelledby="tiers-title" {...enter(3, calm)}>
          <div className={m.sectionHead}><h2 id="tiers-title">출시 뒤 요금제</h2><span className={m.meta}>부가세 포함 · 예정 가격</span></div>
          <div className={`${m.panel} ${css.tiers}`} role="table" aria-label="요금제 비교">
            <div className={css.tHead} role="row">
              <span role="columnheader">요금제</span><span role="columnheader">한 달</span><span role="columnheader">1년</span>
            </div>
            {TIERS.map((t) => (
              <div key={t.name} className={css.tier} role="row">
                <span role="rowheader" className={css.tName}><b>{t.name}</b><small>{t.who}</small></span>
                <span role="cell" className={`${css.price} num`}>{t.month}</span>
                <span role="cell" className={`${css.price} num`}>{t.year ?? '—'}{t.year && <small>한 달 약 {(Math.round(Number(t.year.replace(/\D/g, '')) / 12 / 10) * 10).toLocaleString('ko-KR')}원</small>}</span>
                <span role="cell" className={css.gives}>{t.gives}</span>
              </div>
            ))}
          </div>
          <dl className={css.extra}>
            <div><dt>베타 창립 회원가</dt><dd>베타 중 연습을 3번 이상 한 계정은 <b className="num">플러스 1년 39,000원</b>, <b className="num">가족 1년 69,000원</b>이에요. 구독을 이어 가는 동안 계속 적용돼요.</dd></div>
            <div><dt>나눔 요금</dt><dd>소득 지원을 받고 있다면 체크만 하면 돼요(증빙 없음). 플러스 1년 <span className="num">12,000원</span>, 가족 1년 <span className="num">19,000원</span>.</dd></div>
            <div><dt>1년 이용권</dt><dd>자동 결제가 불안하면 한 번만 결제하는 이용권이 있어요. 1년 뒤 기본으로 돌아가요.</dd></div>
            <div><dt>그만두기</dt><dd>가입과 같은 길이로 해지해요(나 → 플랜 → 해지 → 확인). ‘1~3개월 쉬기’도 같은 크기로 있어요.</dd></div>
          </dl>
          <p className={m.note}>가격은 출시 전에 바뀔 수 있어요. 바뀌면 30일 전에 알려 드리고, 같은 시기에 사람마다 다른 가격을 보여 주지 않아요.</p>
        </motion.section>
      </div>

      <motion.section className={m.section} aria-labelledby="ask-title" {...enter(4, calm)}>
        <div className={m.sectionHead}><h2 id="ask-title">출시 소식</h2><span className={m.meta}>둘 다 선택이에요. 결제가 아니에요</span></div>
        <div className={`${m.panel} ${css.ask}`}>
          <Toggle
            checked={news.on}
            onChange={meActions.setLaunchNews}
            label="정식 출시 소식 받기"
            hint={news.at ? `${dateKo(news.at)}에 ${news.on ? '신청했어요' : '껐어요'} · 출시 60일 전에 한 번 알려 드려요` : '출시 60일 전에 한 번 알려 드려요. 광고는 보내지 않아요'}
          />
          <label className={css.intent} htmlFor={`${uid}-intent`}>
            <input id={`${uid}-intent`} type="checkbox" checked={intent.on} onChange={(e) => meActions.setFounderIntent(e.target.checked)} />
            <span className={css.box} aria-hidden>{intent.on && <Check size={16} weight="bold" />}</span>
            <span className={css.intentText}>
              <b>창립 회원가로 이어서 쓸 생각이 있어요</b>
              <small>
                {intent.at ? `${dateKo(intent.at)}에 ${intent.on ? '표시했어요' : '지웠어요'}. ` : ''}
                몇 분이 계속 쓰고 싶은지 정직하게 알기 위해 물어봐요. 약속이나 결제가 아니고, 언제든 바꿀 수 있어요.
              </small>
            </span>
          </label>
        </div>
      </motion.section>
    </div>
  );
}

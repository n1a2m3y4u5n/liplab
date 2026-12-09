import { m as motion } from 'motion/react';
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
  { name: '기본', who: '모두', month: '0원', year: null, gives: '언제나 무료 전부, 오늘의 연습 하루 1회(약 10분)' },
  { name: '플러스', who: '혼자 연습하는 분', month: '7,900원', year: '59,000원', gives: '무제한 연습, 모든 목소리·소음, 자세한 기록' },
  { name: '가족', who: '보호자, 부모님을 돕는 자녀', month: '12,900원', year: '99,000원', gives: '학습자 4명까지 플러스, 보호자 상세 보기' },
  { name: '선생님', who: '언어재활사·청능사', month: '19,900원', year: '199,000원', gives: '학습자 30명, 숙제 묶음, 취약 소리 보기' },
];

const STEPS = [
  { k: '지금', t: '베타', d: '지금 이 단계예요.' },
  { k: '출시 60일 전', t: '미리 알림', d: '앱과 이메일로 날짜와 가격을 알려 드려요.' },
  { k: '출시일', t: '정식 출시', d: '베타 계정은 30일 동안 모든 기능이 그대로예요.' },
  { k: '출시 30일 뒤', t: '내가 고른 대로', d: '고르지 않으면 기본(무료)으로 돌아가요. 기록은 그대로예요.' },
];

const perMonth = (year: string) => (Math.round(Number(year.replace(/\D/g, '')) / 12 / 10) * 10).toLocaleString('ko-KR');

/**
 * 플랜(결정 0020): 위 두 칸 = 지금(하늘 면: '모든 기능이 무료예요'와 약속 셋) | 출시까지 네 단계(한 문단 줄).
 * 가운데 = 출시 뒤 요금제 네 칸(같은 회색 면, 큰 값. 추천 표시 없음). 아래 두 칸 = 언제나 무료(민트 면) | 창립 회원가·나눔 요금·그만두기 줄과 출시 소식.
 */
export function Plan() {
  const calm = useCalm();
  const news = useMe((s) => s.launchNews);
  const intent = useMe((s) => s.founderIntent);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="플랜" />

      <div className={m.grid}>
        <div className={m.col}>
          <motion.section className={`${m.tile} ${m.grow} ${css.now}`} data-tone="sky" aria-labelledby="plan-now" {...enter(0, calm)}>
            <h2 id="plan-now" className={m.tileName}>지금은 베타예요</h2>
            <p className={m.big}>모든 기능이 무료예요</p>
            <ul className={m.rows} aria-label="베타 동안의 약속">
              <li className={m.row}><Check size={22} weight="bold" aria-hidden className={css.tick} /><span className={m.rowName}>결제 정보를 받지 않아요</span></li>
              <li className={m.row}><Check size={22} weight="bold" aria-hidden className={css.tick} /><span className={m.rowName}>베타가 끝나도 내가 동의하지 않으면 결제되지 않아요</span></li>
              <li className={m.row}><Check size={22} weight="bold" aria-hidden className={css.tick} /><span className={m.rowName}>어떤 플랜이든 내 기록은 그대로 남아요</span></li>
            </ul>
          </motion.section>
        </div>

        <div className={m.col}>
          <motion.section className={`${m.section} ${css.fine}`} aria-labelledby="plan-steps" {...enter(1, calm)}>
            <h2 id="plan-steps" className={m.h2}>베타에서 정식 출시까지</h2>
            <ol className={`${m.rows} ${css.steps}`}>
              {STEPS.map((s, i) => (
                <li key={s.k} data-now={i === 0 || undefined}>
                  <span className={css.when}>{s.k}</span>
                  <p className={m.para}><b>{s.t}</b> {s.d}</p>
                </li>
              ))}
            </ol>
            <p className={m.note}>출시일은 정해지면 60일 전에 알려 드려요.</p>
          </motion.section>
        </div>
      </div>

      <motion.section className={`${m.section} ${css.tiersSec}`} aria-labelledby="tiers-title" {...enter(2, calm)}>
        <div className={m.head}><h2 id="tiers-title" className={m.h2}>출시 뒤 요금제</h2><span className={m.headVal}>부가세 포함, 예정 가격</span></div>
        {/* 같은 무게의 네 칸: 추천·강조 없음 */}
        <ul className={css.tiers} aria-label="요금제 비교">
          {TIERS.map((t) => (
            <li key={t.name} className={css.tier} aria-labelledby={`tier-${t.name}`}>
              <h3 id={`tier-${t.name}`} className={m.tileName}>{t.name}</h3>
              <p className={css.price}><span className="num">{t.month}</span><small>한 달</small></p>
              <p className={css.year}>
                {t.year
                  ? <>1년 <b className="num">{t.year}</b>, 한 달 약 <span className="num">{perMonth(t.year)}원</span></>
                  : '결제 없이 써요'}
              </p>
              <p className={`${m.para} ${css.gives}`}><b>{t.who}</b> {t.gives}</p>
            </li>
          ))}
        </ul>
      </motion.section>

      <div className={m.grid}>
        <div className={m.col}>
          <motion.section className={`${m.tile} ${m.grow}`} data-tone="mint" aria-labelledby="free-title" {...enter(3, calm)}>
            <h2 id="free-title" className={m.tileName}>출시 뒤에도 언제나 무료</h2>
            <p className={css.free}>소통과 안전에 필요한 것은 돈으로 막지 않아요.</p>
            <ul className={m.rows}>
              {ALWAYS_FREE.map((f) => (
                <li key={f.t} className={m.row}><Check size={20} weight="bold" aria-hidden className={css.tickMint} /><span className={m.rowName}>{f.t}</span></li>
              ))}
            </ul>
          </motion.section>
        </div>

        <div className={m.col}>
          <motion.section className={`${m.section} ${css.fine}`} aria-labelledby="extra-title" {...enter(3, calm)}>
            <h2 id="extra-title" className={m.h2}>더 알아 둘 것</h2>
            <ul className={m.rows}>
              <li><p className={m.para}><b>베타 창립 회원가</b> 베타 중 3번 넘게 연습하면 <b className="num">플러스 1년 39,000원</b>, <b className="num">가족 1년 69,000원</b>을 계속 받아요.</p></li>
              <li><p className={m.para}><b>나눔 요금</b> 소득 지원을 받으면 체크만 해요(증빙 없음). 플러스 1년 <span className="num">12,000원</span>, 가족 1년 <span className="num">19,000원</span>.</p></li>
              <li><p className={m.para}><b>1년 이용권</b> 한 번만 결제하고, 1년 뒤 기본으로 돌아가요.</p></li>
              <li><p className={m.para}><b>그만두기</b> 가입과 같은 길이로 해지해요. ‘1~3개월 쉬기’도 있어요.</p></li>
            </ul>
            <p className={m.note}>가격이 바뀌면 30일 전에 알려 드려요. 사람마다 다른 가격은 없어요.</p>
          </motion.section>

          <motion.section className={m.section} aria-labelledby="ask-title" {...enter(4, calm)}>
            <h2 id="ask-title" className={m.h2}>출시 소식</h2>
            <div className={m.switches}>
              <Toggle
                checked={news.on}
                onChange={meActions.setLaunchNews}
                label={<>정식 출시 소식 받기 <span className={m.hint}>{news.at ? `${dateKo(news.at)}에 ${news.on ? '신청했어요' : '껐어요'}.` : '출시 60일 전에 한 번 알려요. 광고는 없어요.'}</span></>}
              />
              <Toggle
                checked={intent.on}
                onChange={meActions.setFounderIntent}
                label={<>창립 회원가로 이어서 쓸 생각이 있어요 <span className={m.hint}>{intent.at ? `${dateKo(intent.at)}에 ${intent.on ? '표시했어요' : '지웠어요'}. 결제가 아니에요.` : '약속이나 결제가 아니에요. 언제든 바꿔요.'}</span></>}
              />
            </div>
          </motion.section>
        </div>
      </div>
    </div>
  );
}

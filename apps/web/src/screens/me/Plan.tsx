import type { ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { CaretDown, Check } from '@phosphor-icons/react';
import { PageHead } from '../../components/ui/PageHead';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { meActions, useMe } from './meStore';
import m from './me.module.css';
import css from './Plan.module.css';

/** 06-monetization §1.1 — these never sit behind a payment, even if billing is down. */
const ALWAYS_FREE = [
  '듣기 프로필과 소리 체크',
  '요청 카드, 상황 카드 읽기',
  '‘나와 대화하는 법’ 카드, 가족 1분 안내',
  '내 귀 노트와 병원용 내보내기',
  '기록 내려받기, 계정 지우기',
  '글씨 크기·진하게 보기·진동·재생 속도 설정 전부',
  '피로 점검, 매달 한 번 실제 대화 확인',
  '선생님이 낸 숙제 하기',
];

/** 출시 뒤 요금 넷(값은 06-monetization 그대로). 타일에는 이름·한 달 값·1년 값·한 줄만, 들어 있는 것은 펼침 안에 */
const TIERS = [
  { name: '기본', month: '0원', year: null, short: '하루 한 번 연습', gives: '언제나 무료인 것 전부, 오늘의 연습 하루 1회(약 10분)' },
  { name: '혼자 쓰기', month: '7,900원', year: '59,000원', short: '혼자 무제한 연습', gives: '무제한 연습, 모든 목소리·소음, 자세한 기록' },
  { name: '가족', month: '12,900원', year: '99,000원', short: '학습자 4명까지', gives: '학습자 4명까지 혼자 쓰기와 같은 기능, 보호자 자세히 보기' },
  { name: '선생님', month: '19,900원', year: '199,000원', short: '학습자 30명까지', gives: '언어재활사·청능사용. 학습자 30명, 숙제 묶음, 어려워하는 소리 보기' },
];

const STEPS = [
  { k: '지금', t: '무료 기간이에요' },
  { k: '출시 60일 전', t: '앱과 이메일로 날짜와 가격을 알려 드려요' },
  { k: '출시일', t: '30일 동안 모든 기능이 그대로예요' },
  { k: '출시 30일 뒤', t: '고른 요금으로, 안 고르면 기본(무료)으로 돌아가요. 기록은 그대로예요' },
];

const perMonth = (year: string) => (Math.round(Number(year.replace(/\D/g, '')) / 12 / 10) * 10).toLocaleString('ko-KR');

/** 접는 한 줄: 이름(17px heavy)과 오른쪽 값(17px ink-2), 누르면 ink 글이 펼쳐진다(결정 0020 4번 덧붙임) */
function Fold({ name, value, children }: { name: string; value?: ReactNode; children: ReactNode }) {
  return (
    <details className={css.fold}>
      <summary>
        <b>{name}</b>
        {value && <span className={css.foldVal}>{value}</span>}
        <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
      </summary>
      <div className={css.foldBody}>{children}</div>
    </details>
  );
}

/**
 * 요금(결정 0020): 어르신 페르소나 "돈 얘기가 끝없이 길어서 무서워요"(2026-12-09). 위 두 칸 = 지금은 모두 무료(하늘 면,
 * 약속 셋) | 출시 뒤 요금 넷(같은 무게의 회색 면, 큰 값. 추천 표시 없음). 아래 = 나머지는 모두 접는 한 줄
 * (언제나 무료, 요금마다 들어 있는 것, 출시 일정과 소식 받기, 먼저 쓴 분 할인, 나눔 요금, 1년 이용권, 그만두기, 가격이 바뀌면).
 * 영어 외래어(베타·플랜·플러스) 대신 쉬운 말. 값과 결제 사실은 06-monetization 그대로.
 */
export function Plan() {
  const calm = useCalm();
  const news = useMe((s) => s.launchNews);
  const intent = useMe((s) => s.founderIntent);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="요금" />

      <div className={m.grid}>
        <div className={m.col}>
          <motion.section className={`${m.tile} ${m.grow} ${css.now}`} data-tone="sky" aria-labelledby="plan-now" {...enter(0, calm)}>
            <h2 id="plan-now" className={m.tileName}>지금은 모두 무료</h2>
            <p className={m.big}>모든 기능이 무료예요</p>
            <ul className={m.rows} aria-label="무료 기간의 약속">
              <li className={m.row}><Check size={22} weight="bold" aria-hidden className={css.tick} /><span className={m.rowName}>카드 번호 같은 결제 정보를 받지 않아요</span></li>
              <li className={m.row}><Check size={22} weight="bold" aria-hidden className={css.tick} /><span className={m.rowName}>내가 동의하지 않으면 결제되지 않아요</span></li>
              <li className={m.row}><Check size={22} weight="bold" aria-hidden className={css.tick} /><span className={m.rowName}>어떤 요금이든 내 기록은 그대로 남아요</span></li>
              <li className={m.row}><Check size={22} weight="bold" aria-hidden className={css.tick} /><span className={m.rowName}>출시 날짜와 가격은 60일 전에 알려 드려요</span></li>
            </ul>
          </motion.section>
        </div>

        <div className={m.col}>
          <motion.section className={`${m.section} ${m.grow} ${css.tiersSec}`} aria-labelledby="tiers-title" {...enter(1, calm)}>
            <div className={m.head}><h2 id="tiers-title" className={m.h2}>출시 뒤 요금</h2><span className={m.headVal}>세금 포함, 바뀔 수 있어요</span></div>
            {/* 같은 무게의 네 칸: 추천·강조 없음 */}
            <ul className={css.tiers} aria-label="요금 비교">
              {TIERS.map((t) => (
                <li key={t.name} className={css.tier} aria-labelledby={`tier-${t.name}`}>
                  <h3 id={`tier-${t.name}`} className={m.tileName}>{t.name}</h3>
                  <p className={css.price}><span className="num">{t.month}</span><small>한 달</small></p>
                  <p className={css.year}>{t.year ? <>1년 <span className="num">{t.year}</span></> : '결제 없이 써요'}</p>
                  <p className={css.short}>{t.short}</p>
                </li>
              ))}
            </ul>
          </motion.section>
        </div>
      </div>

      <motion.section className={`${m.section} ${css.more}`} aria-labelledby="more-title" {...enter(2, calm)}>
        <h2 id="more-title" className={m.h2}>더 알아 둘 것</h2>
        {/* PC는 두 줄기(각자 펼쳐도 옆 줄기가 밀리지 않게), 휴대폰은 한 줄기 */}
        <div className={css.folds}>
          <div className={css.foldCol}>
            <Fold name="출시 뒤에도 언제나 무료" value={<><span className="num">{ALWAYS_FREE.length}</span>가지</>}>
              <p>소통과 안전에 필요한 것은 돈으로 막지 않아요.</p>
              <ul className={css.checks}>
                {ALWAYS_FREE.map((f) => <li key={f}><Check size={20} weight="bold" aria-hidden className={css.tickMint} />{f}</li>)}
              </ul>
            </Fold>
            <Fold name="요금마다 들어 있는 것" value={<><span className="num">{TIERS.length}</span>가지</>}>
              <ul className={css.lines}>
                {TIERS.map((t) => (
                  <li key={t.name}>
                    <b>{t.name}</b>
                    <span>{t.gives}{t.year && <>. 1년이면 한 달 약 <span className="num">{perMonth(t.year)}원</span></>}</span>
                  </li>
                ))}
              </ul>
            </Fold>
            <Fold name="출시 일정" value="날짜는 60일 전에 알려요">
              <ul className={css.lines}>
                {STEPS.map((s, i) => <li key={s.k} data-now={i === 0 || undefined}><b>{s.k}</b><span>{s.t}</span></li>)}
              </ul>
              <div className={`${m.switches} ${css.switch}`}>
                <Toggle checked={news.on} onChange={meActions.setLaunchNews} label="출시 소식 한 번 받기(광고 없음)" />
              </div>
            </Fold>
            <Fold name="가격이 바뀌면" value="30일 전에 알려요">
              <p>가격이 바뀌면 30일 전에 알려 드려요. 사람마다 다른 가격은 없어요.</p>
            </Fold>
          </div>
          <div className={css.foldCol}>
            <Fold name="먼저 쓴 분 할인" value={<>혼자 쓰기 1년 <span className="num">39,000원</span></>}>
              <p>무료 기간에 3번 넘게 연습하면 혼자 쓰기 1년 <b className="num">39,000원</b>, 가족 1년 <b className="num">69,000원</b>을 계속 받아요.</p>
              <div className={`${m.switches} ${css.switch}`}>
                <Toggle checked={intent.on} onChange={meActions.setFounderIntent} label="이어 쓸 생각이 있어요(결제 아님)" />
              </div>
            </Fold>
            <Fold name="나눔 요금" value={<>혼자 쓰기 1년 <span className="num">12,000원</span></>}>
              <p>소득 지원을 받으면 체크만 해요(증빙 없음). 혼자 쓰기 1년 <b className="num">12,000원</b>, 가족 1년 <b className="num">19,000원</b>.</p>
            </Fold>
            <Fold name="1년 이용권" value="한 번만 결제">
              <p>한 번만 결제하고, 1년 뒤 기본(무료)으로 돌아가요.</p>
            </Fold>
            <Fold name="그만두기" value="가입과 같은 길이로">
              <p>가입과 같은 길이로 해지해요. ‘1~3개월 쉬기’도 있어요.</p>
            </Fold>
          </div>
        </div>
      </motion.section>
    </div>
  );
}

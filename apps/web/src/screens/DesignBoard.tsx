import { useState } from 'react';
import { ArrowRight, Play, Microphone } from '@phosphor-icons/react';
import { Logo } from '../components/Logo';
import { SoundMap } from '../components/SoundMap';
import { Button } from '../components/ui/Button';
import { Rows, Row } from '../components/ui/Row';
import { Segmented } from '../components/ui/Segmented';
import { SAMPLE_AUDIOGRAM, SAMPLE_MASTERY } from '../data/sample'; // dev-only board
import css from './DesignBoard.module.css';

/**
 * 개발용 디자인 보드(/design): 디자인 언어 v4(docs/01-strategy/09-design-language.md)를 실제 토큰과 부품으로 보여 준다.
 * 새 화면을 만들 때 여기 있는 모양만 쓰고, 없는 모양이 필요하면 결정 문서를 먼저 쓴다.
 */

type Swatch = { token: string; use: string; on?: 'ink' | 'white' };

const COLORS: { name: string; rule: string; items: Swatch[] }[] = [
  {
    name: '바탕', rule: '흰색 하나',
    items: [
      { token: '--paper', use: '화면 바탕' },
      { token: '--paper-2', use: '채움·홈' },
      { token: '--paper-3', use: '누름·줄 사이 선' },
    ],
  },
  {
    name: '글자', rule: '안내까지 모두 잉크',
    items: [
      { token: '--ink', use: '본문·안내·이름', on: 'white' },
      { token: '--ink-2', use: '단위·꺼진 상태만', on: 'white' },
    ],
  },
  {
    name: '행동', rule: '꽉 찬 보라는 주 단추 하나',
    items: [
      { token: '--action', use: '주 단추', on: 'white' },
      { token: '--action-tint', use: '고른 상태·보조 단추' },
      { token: '--action-ink', use: '고른 글자·링크', on: 'white' },
    ],
  },
  {
    name: '재료 판', rule: '색은 종류만 나눈다',
    items: [
      { token: '--tile-sky', use: '듣기' },
      { token: '--tile-mint', use: '말하기' },
      { token: '--tile-peach', use: '대화' },
      { token: '--tile-lilac', use: '독화·보여 줄 말' },
      { token: '--tile-lemon', use: '기록' },
    ],
  },
];

const BANDS = [
  { token: '--coral', name: '낮은 소리', hz: '~900Hz', w: 3 },
  { token: '--saffron', name: '중간 소리', hz: '~3.5kHz', w: 4.5 },
  { token: '--iris', name: '높은 소리', hz: '~8kHz', w: 6 },
];

const TYPE = [
  { step: '화면 제목', spec: '32 · PC 40 / 800', cls: 'tPage', sample: '오늘 할 연습' },
  { step: '구역 제목', spec: '20~22 / 800', cls: 'tSection', sample: '다음 수업' },
  { step: '줄·판 이름', spec: '17~19 / 700~800', cls: 'tRow', sample: '높은 소리 구별 ㅅ·ㅈ·ㅊ' },
  { step: '본문·안내', spec: '17 / 600 잉크', cls: 'tBody', sample: '한 줄, 25자 안팎으로 써요.' },
  { step: '작은 글', spec: '15 / 600 잉크', cls: 'tSmall', sample: '기계 생성 음성 · 여성 1' },
] as const;

const MOTION = [
  ['누름', 'scale 0.97 · 120ms'],
  ['색·테두리', '160ms ease-out'],
  ['처음 등장', '아래 8~12px · 40~60ms 간격 · 6개까지'],
  ['판 바뀜', 'AnimatePresence wait · 260ms'],
  ['화면 전환', 'View Transitions 160 / 280ms'],
  ['움직임 줄이기', '모두 즉시'],
];

function Hex({ token }: { token: string }) {
  const [v] = useState(() => (typeof window === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(token).trim()));
  return <span className="num">{v}</span>;
}

export function DesignBoard() {
  const [view, setView] = useState<'ear' | 'eye' | 'both'>('both');
  const [effort, setEffort] = useState(2);
  const [said, setSaid] = useState('');
  return (
    <main className={css.page}>
      <header className={css.head}>
        <Logo height={36} />
        <h1 className={css.h1}>디자인 언어 v4</h1>
        <p className={css.motto}>소리는 모양과 색으로, 말은 큰 글자와 입으로, 할 일은 한 화면에 하나.</p>
      </header>

      <section className={css.sec} aria-labelledby="c">
        <h2 id="c" className={css.h2}>색: 세 가지 뜻만</h2>
        <div className={css.colorGrid}>
          {COLORS.map((g) => (
            <div key={g.name} className={css.colorGroup}>
              <p className={css.groupHead}><b>{g.name}</b> · {g.rule}</p>
              <ul className={css.swatches}>
                {g.items.map((s) => (
                  <li key={s.token} className={css.swatch} style={{ background: `var(${s.token})`, color: s.on === 'white' ? '#fff' : 'var(--ink)' }}>
                    <b>{s.use}</b>
                    <span className={css.tok}>{s.token} <Hex token={s.token} /></span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className={css.colorGroup}>
            <p className={css.groupHead}><b>소리 높이</b> · 파형·지도·범례에만</p>
            <ul className={css.bands}>
              {BANDS.map((b) => (
                <li key={b.token}>
                  <span className={css.bar} style={{ background: `var(${b.token})`, height: b.w * 4 }} aria-hidden />
                  <b>{b.name}</b> <span className="num">{b.hz}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className={css.sec} aria-labelledby="t">
        <h2 id="t" className={css.h2}>글자: 다섯 단계, 15px 아래는 없다</h2>
        <ul className={css.types}>
          {TYPE.map((t) => (
            <li key={t.step}>
              <span className={css.typeStep}>{t.step} · <span className="num">{t.spec}</span></span>
              <span className={css[t.cls]}>{t.sample}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={css.sec} aria-labelledby="p">
        <h2 id="p" className={css.h2}>부품: 여섯 가지 모양</h2>
        <div className={css.parts}>
          <div className={css.cell}>
            <p className={css.cellName}>1 색 면 타일</p>
            <a href="#p" className={css.tile} onClick={(e) => e.preventDefault()}>
              <span className={css.tileArt} aria-hidden>
                <span>사</span><span>자</span><span>차</span>
              </span>
              <span className={css.tileFoot}><b>높은 소리 구별</b><ArrowRight size={22} weight="bold" aria-hidden /></span>
            </a>
          </div>

          <div className={css.cell}>
            <p className={css.cellName}>2 줄</p>
            <Rows label="줄 견본" framed={false}>
              <Row title="글자 크기" value="120%" to="#p" inline />
              <Row title="소리 체크" value="3일 전" to="#p" inline />
              <Row title="받아 적기" value="기기 안에서만" inline />
            </Rows>
          </div>

          <div className={css.cell}>
            <p className={css.cellName}>3 단추</p>
            <div className={css.btns}>
              <Button block>이 크기로 할게요</Button>
              <Button variant="secondary" block>다른 수업 고르기</Button>
              <button type="button" className={css.tool}><Play size={20} weight="fill" aria-hidden />기준 소리 틀기</button>
              <button type="button" className={css.tool} data-on><Microphone size={20} weight="bold" aria-hidden />듣는 중 · 멈추기</button>
            </div>
          </div>

          <div className={css.cell}>
            <p className={css.cellName}>4 고르기</p>
            <Segmented
              label="연습 방법"
              value={view}
              onChange={setView}
              options={[{ value: 'ear', label: '소리만' }, { value: 'eye', label: '입만' }, { value: 'both', label: '같이' }]}
            />
          </div>

          <div className={css.cell}>
            <p className={css.cellName}>5 입력칸</p>
            <label className={css.field}>
              <span>내가 할 말</span>
              <input value={said} onChange={(e) => setSaid(e.target.value)} placeholder="예: 천천히 말씀해 주세요" />
            </label>
          </div>

          <div className={css.cell}>
            <p className={css.cellName}>6 척도</p>
            <div className={css.scale} role="radiogroup" aria-label="얼마나 힘들었나요">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={effort === n} className={css.step} onClick={() => setEffort(n)}>
                  <span className="num">{n}</span>
                </button>
              ))}
              <span className={css.ends}><span>편해요</span><span>힘들어요</span></span>
            </div>
          </div>
        </div>
      </section>

      <section className={css.sec} aria-labelledby="m">
        <h2 id="m" className={css.h2}>움직임: 자연스럽게, 뜻이 있을 때만</h2>
        <ul className={css.motion}>
          {MOTION.map(([k, v]) => (
            <li key={k}><b>{k}</b><span className="num">{v}</span></li>
          ))}
        </ul>
      </section>

      <section className={css.sec} aria-labelledby="s">
        <h2 id="s" className={css.h2}>실제 재료: 내 소리 지도</h2>
        <div className={css.map}>
          <SoundMap mastery={SAMPLE_MASTERY} audiogram={SAMPLE_AUDIOGRAM} focus={['ㅅ', 'ㅈ', 'ㅊ']} reveal />
        </div>
      </section>
    </main>
  );
}

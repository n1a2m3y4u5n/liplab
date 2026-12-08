import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { Check, Play, SpeakerHigh } from '@phosphor-icons/react';
import { contrastsOf, unitById, UNITS, type ContrastUnit } from '../../data/curriculum';
import { MIN_DAYS, MIN_TALKERS, MIN_TRIALS, STATS, THRESHOLD, VOICE_LABEL, VOICES, fmtDot, unitProgress } from '../../data/history';
import { PHONEMES } from '../../data/phonemes';
import { clipUrl } from '../../session/useSession';
import { load, play, unlock } from '../../audio/engine';
import { PhonemeRuler } from '../../components/charts/PhonemeRuler';
import { TalkerDots, TickBar, TickScale, TrialStrip } from '../../components/charts/TickBar';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import css from './UnitDetail.module.css';

const TALKERS = VOICES.map((v) => ({ id: v, short: VOICE_LABEL[v].replace('여성 ', '여').replace('남성 ', '남'), label: VOICE_LABEL[v] }));
const STATE_LABEL = { mastered: '숙달', placed: '건너뜀', practicing: '연습 중', new: '아직' } as const;

function PairPlayer({ x }: { x: ContrastUnit }) {
  const [on, setOn] = useState<number | null>(null);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  const urls = x.examples.map((e) => clipUrl(e, 'f1'));
  if (urls.some((u) => !u) || x.examples.length < 2) return null;
  const run = async () => {
    await unlock();
    for (let i = 0; i < x.examples.length; i++) {
      if (!live.current) return;
      const buf = await load(urls[i]!);
      setOn(i);
      await play(buf).done;
      await new Promise((r) => setTimeout(r, 320));
    }
    if (live.current) setOn(null);
  };
  return (
    <button type="button" className={css.pair} onClick={run} disabled={on !== null}>
      {on === null ? <Play size={16} weight="fill" aria-hidden /> : <SpeakerHigh size={16} weight="fill" aria-hidden />}
      {/* the visible syllables are the button's name; hidden separators + verb make it read "사, 자, 차 차례로 듣기" */}
      <span>{x.examples.map((e, i) => <b key={e} data-on={on === i || undefined}>{i > 0 && <span className="visually-hidden">, </span>}{e}</b>)}</span>
      <span className="visually-hidden"> 차례로 듣기</span>
    </button>
  );
}

function Row({ x, highlight, i }: { x: ContrastUnit; highlight: boolean; i: number }) {
  const s = STATS[x.id];
  const reduce = useCalm();
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [highlight, reduce]);
  const label = `${x.set.join(' 대 ')}${x.where ? `, ${x.where}` : ''}`;
  return (
    <motion.li ref={ref} className={css.row} data-s={s.state} data-hl={highlight || undefined} {...enter(Math.min(i, 8) + 2, reduce)}>
      <div className={css.rowHead}>
        <span className={css.set} style={{ ['--c' as string]: BAND_VAR[x.band] }}>
          {x.set.map((g, k) => <span key={g}>{k > 0 && <i>/</i>}{g}</span>)}
        </span>
        {x.where && <span className={css.where}>{x.where}</span>}
        <span className={css.state} data-s={s.state}>
          {s.state === 'mastered' && <Check size={14} weight="bold" aria-hidden />}
          {STATE_LABEL[s.state]}
          {s.masteredAt && <span className="mono">{fmtDot(s.masteredAt)}</span>}
        </span>
      </div>

      {s.state === 'placed' ? (
        <p className={css.placed}>소리 체크에서 이미 확인했어요. 연습 목록에서는 건너뛰어요.</p>
      ) : (
        <div className={css.measure}>
          <TickBar value={s.ewma} band={x.band} mastered={s.state === 'mastered'} empty={s.trials === 0} label={`${label} 최근 첫 시도 정답 ${pct(s.ewma)}퍼센트, 기준 85퍼센트`} />
          <span className={`${css.val} mono`} data-empty={s.trials === 0 || undefined}>{s.trials ? <>{pct(s.ewma)}<small>%</small></> : '—'}</span>
        </div>
      )}

      {s.state !== 'placed' && (
        <div className={css.metaRow}>
        <dl className={css.meta}>
          <div><dt>시행</dt><dd className="mono">{s.trials}<small>/{MIN_TRIALS}+</small></dd></div>
          <div><dt>목소리</dt><dd><TalkerDots heard={s.talkers} all={TALKERS} /></dd></div>
          <div><dt>날</dt><dd className="mono">{s.days}<small>일</small></dd></div>
          {s.recent.length > 0 && <div className={css.recent}><dt>최근 {s.recent.length}번</dt><dd><TrialStrip outcomes={s.recent} label={label} /></dd></div>}
        </dl>
        <div className={css.listen}><PairPlayer x={x} /></div>
        </div>
      )}
    </motion.li>
  );
}

export function UnitDetail() {
  const { unit: id = 'L3' } = useParams();
  const [q] = useSearchParams();
  const reduce = useCalm();
  const u = unitById(id) ?? UNITS[3];
  const xs = contrastsOf(u.id);
  const prog = unitProgress(u.id);
  const hl = q.get('c');
  const sounds = useMemo(() => {
    const ids = new Set(xs.flatMap((x) => x.phonemes));
    return PHONEMES.filter((p) => ids.has(p.id));
  }, [xs]);
  // engine priority (§4.3): the confusing area of my sound map first, then what I've been doing
  const focusIds = new Set(['s', 'j', 'ch']);
  const next = [...xs]
    .filter((x) => STATS[x.id].state === 'practicing' && STATS[x.id].ewma < THRESHOLD)
    .sort((a, b) => b.phonemes.filter((p) => focusIds.has(p)).length - a.phonemes.filter((p) => focusIds.has(p)).length || STATS[b.id].trials - STATS[a.id].trials)[0]
    ?? xs.find((x) => STATS[x.id].state === 'new');
  const idx = UNITS.findIndex((x) => x.id === u.id);

  return (
    <div className={page.page}>
      <PageHead
        back={{ to: '/practice', label: '연습' }}
        code={u.id}
        title={u.title}
        lead={u.summary}
        actions={<><span className={page.badge} data-tone="quiet">{u.stage}</span><span className={page.badge} data-tone="quiet">밴드 {u.bands}</span></>}
      />

      <div className={css.grid}>
        <motion.div className={css.ctaWrap} {...enter(1, reduce)}>
          <section className={`${page.card} ${css.cta} sq`} aria-labelledby="cta-h">
            <h2 id="cta-h" className={css.ctaTitle}>
              {next ? <>다음 블록은 <b>{next.set.join('/')}</b>{next.where ? ` ${next.where}` : ''}</> : '이 단원은 모두 익숙해요'}
            </h2>
            <p className={page.note}>목표 정답률 80%에 맞춰 한 번에 하나만 어려워져요. 틀린 문항은 조금 뒤 소리만으로 다시 나와요.</p>
            <Link to="/session/demo" className={`${page.primary} sq`} viewTransition>
              <Play size={20} weight="fill" aria-hidden />이 단원 연습
            </Link>
            <div className={css.mix} role="img" aria-label="이 단원의 소리 높낮이 구성">
              <span className={css.mixBar}>
                {prog.bands.map((n, k) => n > 0 && <i key={k} style={{ flexGrow: n, background: BAND_VAR[(['low', 'mid', 'high'] as const)[k]] }} />)}
              </span>
              <span className={css.mixLegend}>
                {(['낮은', '중간', '높은'] as const).map((b, k) => prog.bands[k] > 0 && <span key={b}>{b} <b className="mono">{prog.bands[k]}</b></span>)}
              </span>
            </div>
          </section>

        </motion.div>

        <motion.aside className={css.side} {...enter(2, reduce)}>
          {sounds.length > 0 && (
            <section className={css.strip} aria-labelledby="where-h">
              <h2 id="where-h" className={css.sideH}>이 단원 소리의 자리</h2>
              <PhonemeRuler items={sounds} label={`이 단원 소리 ${sounds.map((p) => p.label).join(', ')}의 높낮이 위치`} />
            </section>
          )}

          <section className={css.rule} aria-labelledby="rule-h">
            <h2 id="rule-h" className={css.sideH}>숙달 기준</h2>
            <dl className={css.ruleList}>
              <div><dt className="mono">85%+</dt><dd>최근 첫 시도 정답</dd></div>
              <div><dt className="mono">{MIN_TRIALS}번+</dt><dd>시행</dd></div>
              <div><dt className="mono">{MIN_TALKERS}명+</dt><dd>서로 다른 목소리</dd></div>
              <div><dt className="mono">{MIN_DAYS}일+</dt><dd>여러 날에 걸쳐</dd></div>
            </dl>
            <p className={page.note}>최근 기록에 더 무게를 둔 정답률이에요. 힌트를 본 뒤 맞힌 건 넣지 않아요.</p>
          </section>
        </motion.aside>

        <section className={css.list} aria-labelledby="list-h">
          <div className={page.blockHead}>
            <h2 id="list-h">대조 단위 <span className="mono">{xs.length}</span></h2>
            <span className={page.meta}>숙달 <b className="num">{prog.mastered}</b>{prog.placed ? <> · 건너뜀 <b className="num">{prog.placed}</b></> : null} · 연습 중 <b className="num">{prog.practicing}</b> · 아직 <b className="num">{prog.total - prog.mastered - prog.practicing - prog.placed}</b></span>
          </div>
          <div className={css.scaleHead} aria-hidden>
            <TickScale />
            <span className="mono">최근</span>
          </div>
          {u.steps.map((step) => {
            const group = xs.filter((x) => x.step === step);
            if (!group.length) return null;
            return (
              <div key={step} className={css.group}>
                <h3 className={css.step}>{step}</h3>
                <ul className={css.rows}>
                  {group.map((x, i) => <Row key={x.id} x={x} i={i} highlight={hl === x.id} />)}
                </ul>
              </div>
            );
          })}
          <nav className={css.pager} aria-label="다른 단원">
            {idx > 0 && <Link to={`/practice/listen/${UNITS[idx - 1].id}`} className={page.secondary}><span className="mono">{UNITS[idx - 1].id}</span> {UNITS[idx - 1].title}</Link>}
            {idx < UNITS.length - 1 && <Link to={`/practice/listen/${UNITS[idx + 1].id}`} className={page.secondary}><span className="mono">{UNITS[idx + 1].id}</span> {UNITS[idx + 1].title}</Link>}
          </nav>
        </section>
      </div>
    </div>
  );
}

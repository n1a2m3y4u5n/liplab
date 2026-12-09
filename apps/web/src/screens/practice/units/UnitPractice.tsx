import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Ear, SpeakerSlash, X } from '@phosphor-icons/react';
import { Badge } from '../../../components/ui/Badge';
import { Button, ButtonLink } from '../../../components/ui/Button';
import { ChoiceList } from '../../../components/ui/ChoiceList';
import { ProgressTicks } from '../../../components/ui/ProgressTicks';
import { Segmented } from '../../../components/ui/Segmented';
import { GearButton, SettingsSheet, SheetField, SheetRules } from '../../../components/session/SettingsSheet';
import { enter, useCalm } from '../../../components/ui/useCalm';
import { audioContext, unlock } from '../../../audio/engine';
import { haptic } from '../../../lib/platform';
import { isSynth, isUnit, itemsFor, STEPS, UNIT_NAME, type StepId, type UnitId } from '../../../listen/bank';
import { buildDeck, deckSeed, playable, requeue, type Card } from '../../../listen/deck';
import { bandOfJamo, diffs } from '../../../listen/hangul';
import { score, trialsFor, type Answer, type Scored } from '../../../listen/log';
import { sylRange } from '../../../listen/numbers';
import { fmtSnr, nextSnr, SNR, snrStart, startTrack, type SnrTrack } from '../../../listen/snr';
import { practiceActions, practiceStore, type SessionLog, type TrialLog } from '../../../state/practice';
import { itemHistory, suggestedStep, unitProgress, unitTag } from '../../../state/units';
import { Keypad, NumberGrid, PickGrid, SentenceList, WordGrid } from './Answers';
import { condOf, stepCounts, stretch, unitOpen, useItemSound, useUnitClip, usePlayer, VOICE_NAME, voicesOf, type UnitClip } from './audio';
import { Done, type Result } from './Done';
import { NumberFeedback, PickFeedback, SentenceFeedback, WordFeedback } from './Feedback';
import { Pad, type Rate } from './Pad';
import { stepName } from './UnitHome';
import css from './UnitPractice.module.css';

type Mode = 'choose' | 'type';

const RULES: Record<UnitId, string[]> = {
  L0: [
    '초인종, 알람처럼 집에서 자주 나는 소리를 기계로 만들어 들려줘요. 실제 소리와는 조금 달라요.',
    '‘있음·없음’에는 아무 소리도 없는 문제가 섞여 있어요. 소리 크기는 기기 볼륨에 따라 달라요.',
    '답하기 전에는 소리 모양을 가려 둬요. 답한 뒤에 보여 줘요.',
  ],
  L1: [
    '말의 뜻보다 모양을 들어요. 몇 음절인지, 짧은지 긴지, 끝이 올라가는지.',
    '‘여섯 소리’는 높낮이가 다른 소리 여섯 개(아, 이, 우, 음, 쉬, 스)를 기계로 만들어 들려줘요.',
    '답하기 전에는 소리 모양을 가려 둬요. 답한 뒤에 보여 줘요.',
  ],
  L4: [
    '보기는 소리 하나만 다른 낱말이에요. 밥, 방, 밤처럼요.',
    '틀린 문제는 두 낱말을 번갈아 들려주고, 조금 뒤에 다른 목소리로 한 번 더 나와요.',
    '같은 소리로 들리는 낱말(입과 잎, 배와 베)은 보기에 함께 넣지 않아요.',
  ],
  L5: [
    '말 전체보다 핵심어를 들으면 돼요. 채점도 핵심어마다 따로 해요.',
    '핵심어 두 개 중 하나를 들었으면 그만큼 들은 걸로 셈해요.',
    '답한 뒤에는 들려준 말을 글로 보여 주고, 핵심어만 다시 들을 수 있어요.',
  ],
  L6: [
    '구와 문장 수업의 말을 소음 속, 전화, 안내 방송으로 바꿔서 들려줘요. 말은 같고 소리만 달라져요.',
    '소음은 말소리가 10 dB 큰 데서 시작해요. 두 번 연달아 맞히면 소음이 커지고, 틀리면 작아져요.',
    '전화와 방송 효과는 기기에서 입혀요. 답한 뒤에 효과 없이도 들어 볼 수 있어요.',
  ],
  L7: [
    '숫자는 묶음마다 채점해요. 6시 50분이면 시와 분을 따로 봐요.',
    '오십과 십오, 세와 네처럼 비슷하게 들리는 수는 ‘비슷한 소리’로 알려 줘요.',
    '답하기 전에 숫자 부분만 다시 들을 수 있어요. 쓰면 ‘도움 받음’으로 기록해요.',
  ],
};
/** What the learner is told about where the sounds come from (every made sound and voice is labelled). */
const VOICE_NOTE: Record<UnitId, string> = {
  L0: '소리는 모두 기계로 만든 소리예요. 녹음한 실제 소리가 아니에요.',
  L1: '말소리는 기계 생성 음성이고, 여섯 소리는 기계로 만든 소리예요.',
  L4: '소리는 모두 기계 생성 음성이에요. 목소리 네 가지가 번갈아 나와요.',
  L5: '소리는 모두 기계 생성 음성이에요. 목소리 네 가지가 번갈아 나와요.',
  L6: '소리는 모두 기계 생성 음성이에요. 소음, 전화, 방송 효과는 기기에서 입혀요.',
  L7: '소리는 모두 기계 생성 음성이에요. 목소리 네 가지가 번갈아 나와요.',
};

export function UnitPractice() {
  const { unit } = useParams();
  const loc = useLocation();
  if (!isUnit(unit)) {
    return (
      <div className={css.shell}>
        <div className={css.sheet}>
          <main className={css.intro}>
            <h1 className={css.h1}>없는 수업이에요</h1>
            <ButtonLink to="/practice?track=listen" variant="secondary">학습으로</ButtonLink>
          </main>
        </div>
      </div>
    );
  }
  // a new visit to the same address (한 번 더) starts a fresh practice
  return <Practice key={loc.key} unit={unit} />;
}

function Practice({ unit }: { unit: UnitId }) {
  const calm = useCalm();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const open = unitOpen(unit);
  const counts = useMemo(() => stepCounts(unit), [unit]);
  const steps = STEPS[unit];
  const [sessions] = useState(() => practiceStore.get().sessions);
  const progress = useMemo(() => unitProgress(sessions, unit, Object.fromEntries(steps.map((s) => [s.id, counts[s.id].ready]))), [sessions, unit, steps, counts]);
  // 들어오자마자 기본값으로 시작한다(critique 2026-12-09). 단계: 주소가 고른 것, 아니면 추천 단계, 그게 아직 닫혀 있으면 열린 첫 단계
  const [step] = useState<StepId>(() => {
    const asked = params.get('step') as StepId | null;
    if (asked && steps.some((s) => s.id === asked)) return asked;
    const want = suggestedStep(unit, progress);
    return counts[want].ready > 0 ? want : steps.find((s) => counts[s.id].ready > 0)?.id ?? want;
  });
  const [mode] = useState<Mode>(params.get('mode') === 'type' ? 'type' : 'choose');
  const [rate, setRate] = useState<Rate>(params.get('rate') === '0.8' ? 0.8 : 1);
  const stepDef = steps.find((s) => s.id === step)!;
  // L6 소음: the speech-to-babble level, 2-down-1-up on first tries; a session starts 3 dB easier than the last ended
  const noisy = unit === 'L6' && step === 'noise';
  const [track0] = useState<SnrTrack>(() => startTrack(snrStart(sessions)));
  const [track, setTrack] = useState<SnrTrack>(track0);

  // topics with enough recorded items to make a deck (L4)
  const topicsOf = useCallback((st: StepId) => {
    if (unit !== 'L4') return [];
    const all = playable(unit, st, voicesOf);
    const names = [...new Set(all.map((x) => x.topic))];
    return names.map((t) => ({ t, n: all.filter((x) => x.topic === t).length })).filter((x) => x.n >= 3);
  }, [unit]);
  const topics = useMemo(() => topicsOf(step), [topicsOf, step]);
  const askedTopic = params.get('topic') ?? '';
  const topicOk = askedTopic && topics.some((x) => x.t === askedTopic) ? askedTopic : '';
  const ready = open ? playable(unit, step, voicesOf, topicOk || null).length : 0;
  // a step whose sounds are all made on the device: no voices, no speed (slowing a made sound only lowers its pitch)
  const made = itemsFor(unit, step).every(isSynth);

  const [phase, setPhase] = useState<'item' | 'done'>('item');
  const [startedAt] = useState(() => Date.now());
  const [deck, setDeck] = useState<Card[]>(() =>
    ready > 0 ? buildDeck({ unit, step, topic: topicOk || null, seed: deckSeed(unit, step, startedAt), voicesOf, history: itemHistory(sessions, unit), log: sessions }) : [],
  );
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState<Scored | null>(null);
  const trials = useRef<TrialLog[]>([]);
  const results = useRef<Result[]>([]);
  const [log, setLog] = useState<SessionLog | null>(null);
  const [sheet, setSheet] = useState(false);
  // the sheet's choices that need a new deck wait for '이 설정으로 새로 시작'
  const [pStep, setPStep] = useState<StepId>(step);
  const [pTopic, setPTopic] = useState(topicOk);
  const [pMode, setPMode] = useState<Mode>(mode);

  // coming from a tap (the unit page's 연습 시작), the browser lets the first sound play by itself
  const hasDeck = deck.length > 0;
  useEffect(() => {
    if (hasDeck) void unlock();
  }, [hasDeck]);

  const save = useCallback(
    (end = Date.now()) => {
      if (!trials.current.length) return null;
      const out: SessionLog = {
        id: `u${startedAt.toString(36)}`,
        unit: unitTag(unit, step),
        title: `${UNIT_NAME[unit]}, ${stepDef.label}`,
        focus: topicOk || (unit === 'L7' && mode === 'type' ? `${stepDef.label} · 입력` : stepDef.label),
        startedAt,
        endedAt: Math.max(end, startedAt),
        trials: [...trials.current],
        effort: null,
      };
      practiceActions.record(out);
      return out;
    },
    [unit, step, stepDef, topicOk, mode, startedAt],
  );

  const onAnswer = (card: Card, a: Answer, ms: number, hinted: boolean, snr: number | null) => {
    const s = score(card, a);
    trials.current.push(...trialsFor({ card, answer: a, at: Date.now(), ms, hinted, ...(snr === null ? {} : { snr }) }));
    results.current.push({ card, scored: s, hinted, ...(snr === null ? {} : { snr }) });
    if (snr !== null && !card.retest) setTrack((t) => nextSnr(t, s.ok));
    if (!s.ok) setDeck((d) => requeue(d, index, voicesOf));
    setAnswered(s);
    haptic(s.ok ? 'success' : 'retry');
  };

  const next = () => {
    if (index + 1 >= deck.length) {
      setLog(save());
      setPhase('done');
      return;
    }
    setIndex((i) => i + 1);
    setAnswered(null);
  };
  // a clip that won't load: drop the card without logging it
  const skip = () => {
    if (index + 1 >= deck.length) {
      setLog(save());
      setPhase('done');
      return;
    }
    setDeck((d) => d.filter((_, i) => i !== index));
    setAnswered(null);
  };

  const back = `/practice/listen/${unit}`;
  const running = phase === 'item' && hasDeck;
  const close = (
    <Link to={back} className={css.close} aria-label={running ? '연습 그만하기 (지금까지 한 건 저장돼요)' : '수업으로 돌아가기'} onClick={() => running && save()}>
      <X size={24} weight="bold" />
    </Link>
  );
  const query = (st: StepId, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ step: st, ...extra });
    if (rate === 0.8) q.set('rate', '0.8');
    return `?${q.toString()}`;
  };

  // nothing to play yet: say so, and offer a step that is open
  if (!hasDeck) {
    const openStep = open ? steps.find((s) => s.id !== step && counts[s.id].ready > 0) : undefined;
    return (
      <div className={css.shell}>
        <div className={css.sheet}>
          <header className={css.top}>{close}</header>
          <motion.main className={css.intro} {...enter(0, calm)}>
            <h1 className={css.h1}>{UNIT_NAME[unit]} <span className={css.h1Step}>{stepName(stepDef)}</span></h1>
            <p className={css.honest}>
              <SpeakerSlash size={20} aria-hidden />
              {open ? (
                <span><b>이 단계는 녹음이 준비되면 열려요.</b> 문제 {counts[step].all}개는 준비해 두었어요.</span>
              ) : (
                <span><b>녹음이 준비되면 열려요.</b> 문제 {itemsFor(unit).length}개는 준비해 두었어요. 목소리 녹음과 검수가 끝나면 여기서 바로 연습할 수 있어요.</span>
              )}
            </p>
            <div className={css.closedActions}>
              {openStep && (
                <ButtonLink to={query(openStep.id)} replace variant="primary" size="lg" iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}>
                  {stepName(openStep)} 연습 시작
                </ButtonLink>
              )}
              <ButtonLink to={back} variant="secondary" size="lg">수업으로 돌아가기</ButtonLink>
            </div>
          </motion.main>
        </div>
      </div>
    );
  }

  if (phase === 'done') return <Done unit={unit} step={step} log={log} results={results.current} close={close} topic={topicOk} mode={mode} snr={noisy ? { start: snrStart(sessions), end: track.level } : null} />;

  const pDef = steps.find((s) => s.id === pStep)!;
  const pTopics = topicsOf(pStep);
  const pTopicOk = pTopic && pTopics.some((x) => x.t === pTopic) ? pTopic : '';
  const pReady = playable(unit, pStep, voicesOf, pTopicOk || null).length;
  const changed = pStep !== step || pTopicOk !== topicOk || pMode !== mode;
  const restart = () => {
    save();
    const extra: Record<string, string> = {};
    if (pTopicOk) extra.topic = pTopicOk;
    if (unit === 'L7' && pMode === 'type') extra.mode = 'type';
    void nav(query(pStep, extra), { replace: true });
  };

  const card = deck[index]!;
  return (
    <div className={css.shell}>
      <div className={css.sheet}>
        <header className={css.top} data-ticks>
          {close}
          <ProgressTicks
            total={deck.length}
            index={index}
            label={`${UNIT_NAME[unit]} 연습 진행`}
            keys={deck.map((d) => d.key)}
            marked={(i) => !!deck[i]?.retest}
            addedText={(n) => (made ? `틀린 문제 ${n}개가 조금 뒤에 다시 나와요` : `틀린 문제 ${n}개가 조금 뒤에 다른 목소리로 다시 나와요`)}
            addedPill={false}
          />
          <span className={css.stepTag}>{stepName(stepDef)}{topicOk ? `, ${topicOk}` : ''}</span>
          <GearButton open={sheet} onOpen={() => setSheet(true)} />
        </header>
        <SettingsSheet open={sheet} onClose={() => setSheet(false)}>
        <SheetField
          label="단계"
          note={
            <>
              {pDef.lead}
              {pReady === 0 && <> <b>이 단계는 녹음이 준비되면 열려요.</b></>}
              {unit === 'L6' && pStep === 'noise' && pReady > 0 && (
                <> 이번엔 말소리가 소음보다 <span className="num">{track0.level}</span> dB 큰 데서 시작해요. 가장 어려운 곳은 <span className="num">{SNR.floor}</span> dB, 같은 크기예요.</>
              )}
            </>
          }
        >
          {steps.length > 1 ? (
            <Segmented
              label="단계"
              value={pStep}
              onChange={(v) => setPStep(v)}
              size="lg"
              options={steps.map((s) => ({ value: s.id, label: s.id === 'ling' ? '여섯 소리' : s.short, aria: `${stepName(s)}, 문제 ${counts[s.id].ready}개` }))}
            />
          ) : (
            <p className={css.sheetValue}>{stepName(pDef)}</p>
          )}
        </SheetField>
        {pTopics.length > 1 && (
          <ChoiceList
            name="unit-topic"
            legend="주제"
            showLegend
            layout="chips"
            value={pTopicOk || 'all'}
            onChange={(v) => setPTopic(v === 'all' ? '' : v)}
            choices={[{ value: 'all', label: '모두' }, ...pTopics.map((x) => ({ value: x.t, label: x.t, count: x.n }))]}
          />
        )}
        {unit === 'L7' && (
          <ChoiceList<Mode>
            name="unit-mode"
            legend="답하는 방법"
            showLegend
            value={pMode}
            onChange={setPMode}
            choices={[
              { value: 'choose', label: '보기에서 고르기', hint: '비슷하게 들리는 수 네 개 가운데서 골라요.' },
              { value: 'type', label: '숫자판으로 누르기', hint: '들은 수를 직접 눌러요. 고르기보다 어려워요.' },
            ]}
          />
        )}
        {changed && (
          <div className={css.restart}>
            <Button variant="primary" size="lg" disabled={!pReady} onClick={restart} icon={<ArrowRight size={20} weight="bold" aria-hidden />}>
              이 설정으로 새로 시작
            </Button>
            <p className={css.fieldNote}>지금까지 푼 문제는 저장돼요.</p>
          </div>
        )}
        <p className={css.voiceNote}><Ear size={18} aria-hidden /> {VOICE_NOTE[unit]}</p>
        <SheetRules rules={RULES[unit]} />
      </SettingsSheet>
      <Item
        key={card.key}
        card={card}
        mode={mode}
        rate={made ? 1 : rate}
        setRate={setRate}
        answered={answered}
        onAnswer={onAnswer}
        onNext={next}
        onSkip={skip}
        last={index + 1 >= deck.length}
        snr={noisy ? track.level : null}
      />
      </div>
    </div>
  );
}

const PROMPT = (card: Card): string => {
  const it = card.item;
  if (it.kind === 'word') return '들린 낱말을 골라 주세요';
  if (it.kind === 'sentence') return it.step === 'question' ? '질문을 듣고 알맞은 대답을 골라 주세요' : '들린 말을 골라 주세요';
  return it.ask;
};

/** Under the pad: what made the sound, and for L6 what was done to it. Never just '음성' for a made sound. */
const sourceOf = (card: Card, clip: UnitClip | null, snr: number | null): string | undefined => {
  const it = card.item;
  if (isSynth(it)) return '기계로 만든 소리';
  const c = condOf(it);
  if (!c) return undefined;
  const who = `기계 생성 음성, ${VOICE_NAME[clip?.voice ?? card.voice]}`;
  if (c === 'noise') return `${who}, ${clip?.noise === 'ssn' ? '고른 잡음' : '소음'} ${fmtSnr(snr ?? SNR.start)}`;
  return `${who}, ${c === 'phone' ? '전화 음질' : '안내 방송'}`;
};

/** One item: the pad (autoplays once), the answers, and the feedback that teaches from the miss. */
function Item({ card, mode, rate, setRate, answered, onAnswer, onNext, onSkip, last, snr: level }: {
  card: Card; mode: Mode; rate: Rate; setRate: (r: Rate) => void; answered: Scored | null;
  onAnswer: (card: Card, a: Answer, ms: number, hinted: boolean, snr: number | null) => void; onNext: () => void; onSkip: () => void; last: boolean;
  snr: number | null;
}) {
  const calm = useCalm();
  const it = card.item;
  // the level this card plays at is fixed when it comes up
  const [snr] = useState(level);
  const { clip, state } = useItemSound(card, { snr });
  const picked = answered?.kind === 'word' && !answered.ok ? answered.picked : null;
  const { clip: pickedClip } = useUnitClip(picked, picked ? card.voice : null, 40);
  const { now, run } = usePlayer();
  const [plays, setPlays] = useState(0);
  const hinted = useRef(false);
  const shownAt = useRef(performance.now());
  const nextBtn = useRef<HTMLButtonElement>(null);
  const fb = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const playAll = useCallback(() => {
    if (!clip) return;
    setPlays((n) => n + 1);
    haptic('tap');
    void run(clip.buf, { rate });
  }, [clip, rate, run]);

  // autoplay once when the clip is ready (the tap that opened the practice, or 다음, already unlocked audio)
  useEffect(() => {
    if (state !== 'ready' || plays > 0 || answered) return;
    if (audioContext().state !== 'running') return;
    const id = window.setTimeout(playAll, calm ? 250 : 450);
    return () => window.clearTimeout(id);
  }, [state, plays, answered, playAll, calm]);

  // after an answer: the feedback in view, focus on 다음 without a jump
  useEffect(() => {
    if (!answered) return;
    nextBtn.current?.focus({ preventScroll: true });
    fb.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }, [answered, calm]);

  const answer = useCallback(
    (a: Answer) => {
      if (answered || plays === 0) return;
      onAnswer(card, a, performance.now() - shownAt.current, hinted.current, snr);
    },
    [answered, plays, onAnswer, card, snr],
  );

  // the number part of the sentence, for '숫자 부분만 다시 듣기' (a hint before answering)
  const sayPart = clip && it.kind === 'number' ? stretch(clip, sylRange(it.text, it.say)) : null;
  const playSay = () => {
    if (!clip || !sayPart) return;
    if (!answered) hinted.current = true;
    void run(clip.buf, { rate, part: sayPart, tag: 'say' });
  };

  // keys: space plays, 1–n picks (choice modes), Enter goes on
  const options = card.choice.options.length;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return; // the settings sheet is open: its keys are its own
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === ' ' && !answered && t?.tagName !== 'BUTTON') {
        e.preventDefault();
        playAll();
        return;
      }
      if (e.key === 'Enter' && answered && t !== nextBtn.current) {
        e.preventDefault();
        onNext();
        return;
      }
      if (mode === 'type' && it.kind === 'number') return; // the keypad takes the digits
      const n = Number(e.key);
      if (!answered && n >= 1 && n <= options) {
        const c = card.choice;
        if (c.kind === 'word') answer({ kind: 'word', picked: c.options[n - 1]! });
        else if (c.kind === 'sentence') answer({ kind: 'sentence', picked: n - 1 });
        else if (c.kind === 'pick') answer({ kind: 'pick', picked: n - 1 });
        else answer({ kind: 'number', picked: n - 1 });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, playAll, onNext, mode, it.kind, options, card.choice, answer]);

  // colour = the frequency of the sound that tells the options apart (words); a sentence is drawn in ink
  const band = useMemo(() => {
    if (card.choice.kind !== 'word') return null;
    const other = card.choice.options.find((o) => o !== card.choice.answer);
    const d = other ? diffs(card.choice.answer, other) : null;
    return d?.[0] ? bandOfJamo(d[0].a || d[0].b) : null;
  }, [card.choice]);
  const mark = clip && now?.part ? { from: now.part.from / clip.dur, to: now.part.to / clip.dur } : null;
  const disabled = plays === 0 || state !== 'ready';

  const common = { card, clip, playing: now, run, onNext, last };
  const feedback = !answered ? null : answered.kind === 'word' ? (
    <WordFeedback ref={nextBtn} {...common} scored={answered} pickedClip={pickedClip} />
  ) : answered.kind === 'sentence' ? (
    <SentenceFeedback ref={nextBtn} {...common} scored={answered} snr={snr} />
  ) : answered.kind === 'pick' ? (
    <PickFeedback ref={nextBtn} {...common} scored={answered} />
  ) : (
    <NumberFeedback ref={nextBtn} {...common} scored={answered} />
  );

  return (
    <main className={css.main} data-answered={answered ? (answered.ok ? 'correct' : 'retry') : undefined} data-kind={it.kind}>
      {/* 휴대폰: 질문 → 소리 무대 → 피드백 → 보기. PC: 왼쪽 하늘색 무대(키 꽉), 오른쪽 질문·피드백·보기 */}
      <div className={css.colPad}>
        <section className={css.stage} aria-label="소리">
          <Pad
            clip={clip}
            state={state}
            playing={now}
            band={band}
            plays={plays}
            onPlay={playAll}
            rate={rate}
            setRate={setRate}
            voice={card.voice}
            mark={mark}
            label={it.kind === 'word' ? '지금 들은 낱말의 소리 모양' : it.kind === 'pick' ? '지금 들은 소리의 모양' : '지금 들은 말의 소리 모양'}
            conceal={it.kind === 'pick' && !answered}
            source={sourceOf(card, clip, snr)}
            rated={!clip?.made}
            snr={condOf(it) === 'noise' ? snr ?? SNR.start : null}
            answered={!!answered}
          >
            {sayPart && plays > 0 && !answered && (
              <div className={css.padExtra}>
                <button type="button" className={css.padBtn} onClick={playSay} disabled={!!now}>
                  <Ear size={20} aria-hidden />숫자 부분만 다시 듣기
                </button>
                <span className={css.padNote}>쓰면 ‘도움 받음’으로 기록해요</span>
              </div>
            )}
          </Pad>
          {(state === 'failed' || state === 'none') && !answered && (
            <Button variant="secondary" size="lg" onClick={onSkip} icon={<ArrowRight size={20} weight="bold" aria-hidden />} className={css.skip}>
              건너뛰기
            </Button>
          )}
        </section>
      </div>

      <div className={css.colAsk}>
        <div className={css.prompt}>
          <div className={css.promptTags}>
            {card.retest && <Badge tone="neutral"><ArrowClockwise size={15} weight="bold" aria-hidden />{isSynth(it) ? '다시 나온 문제' : '다시 나온 문제, 다른 목소리'}</Badge>}
            {it.topic && <Badge tone="accent">{it.topic}</Badge>}
            {it.kind === 'number' && mode === 'type' && <Badge tone="accent">숫자판으로 답해요</Badge>}
          </div>
          <h1 className={css.h1}>{PROMPT(card)}</h1>
        </div>
        <section className={css.answerCol} aria-label={mode === 'type' && it.kind === 'number' ? '숫자 입력' : '보기'}>
          {feedback && <div ref={fb} className={css.feedbackWrap}>{feedback}</div>}
          {card.choice.kind === 'word' && (
            <WordGrid options={card.choice.options} answer={card.choice.answer} picked={answered?.kind === 'word' ? answered.picked : null} disabled={disabled} onPick={(w) => answer({ kind: 'word', picked: w })} />
          )}
          {card.choice.kind === 'pick' && (
            <PickGrid options={card.choice.options} answer={card.choice.answer} picked={answered?.kind === 'pick' ? answered.picked : null} disabled={disabled} onPick={(i) => answer({ kind: 'pick', picked: i })} />
          )}
          {card.choice.kind === 'sentence' && it.kind === 'sentence' && (
            <SentenceList options={card.choice.options} answer={card.choice.answer} picked={answered?.kind === 'sentence' ? answered.picked : null} disabled={disabled} onPick={(i) => answer({ kind: 'sentence', picked: i })} question={it.step === 'question'} />
          )}
          {card.choice.kind === 'number' && it.kind === 'number' && (mode === 'type' && !answered ? (
            <Keypad item={it} disabled={disabled} onSubmit={(heard) => answer({ kind: 'typed', heard })} />
          ) : mode === 'type' ? null : (
            <NumberGrid item={it} options={card.choice.options} answer={card.choice.answer} picked={answered?.kind === 'number' ? answered.picked : null} disabled={disabled} onPick={(i) => answer({ kind: 'number', picked: i })} />
          ))}
          {plays === 0 && state === 'ready' && <p className={css.hint}><Ear size={18} aria-hidden /> 먼저 소리를 들어 보세요</p>}
        </section>
      </div>
    </main>
  );
}


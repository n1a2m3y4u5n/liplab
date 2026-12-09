import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, CaretDown } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { useRecords } from '../../components/records/useRecords';
import { Badge } from '../../components/ui/Badge';
import { ButtonLink } from '../../components/ui/Button';
import { Line, Lines } from '../../components/ui/Lines';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { TabBar } from '../../components/ui/TabBar';
import { PHONEMES } from '../../data/phonemes';
import { TRACK_IDS, type Item, type Level, type TrackId, type TrackView } from '../../learn/tracks';
import { fmtDot } from '../../lib/dates';
import { SAY_PAIRS } from '../../lips/say';
import { NOT_CARE } from '../../listen/notice';
import { reviewCards } from '../../session/review';
import { usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE } from '../../state/records';
import { useConcept } from '../today/data';
import { TrackLive } from '../today/live';
import css from './PracticeHome.module.css';

/**
 * 훈련(v6, 결정 0024):
 * 상단 밑줄 탭(듣기·독화·말하기·상황 대화) 아래 5:7 닫힌 2열.
 * 좌측(5): 현재 수업 요약 + 컴팩트 실시간 미리보기 + 법적 고지 + 해당 훈련 전용 도구.
 * 우측(7): 전체 단계 사다리(커리큘럼).
 * 홈 화면과 역할을 완전히 분리해, 모든 수업과 도구가 두 번 누르기 안에 닿는다.
 */

const pctOf = (x: number) => Math.round(x * 100);

function lowLine(level: Level): string | null {
  const lows = level.items.filter((i) => i.low && i.state !== 'done').map((i) => i.low!);
  const low = lows.sort((a, b) => a.acc - b.acc)[0];
  return low ? `가장 낮은 짝 ${low.label} ${pctOf(low.acc)}% · 기준 ${pctOf(MASTERY_RULE.threshold)}%` : null;
}

function ItemRow({ item, next }: { item: Item; next: boolean }) {
  const word = item.value ?? (item.state === 'soon' ? item.stateText : '');
  const body = (
    <>
      <span className={css.itemTitle}>
        <span className={css.itemName}>{item.title}</span>
        {item.tag && (
          <span className={css.tag}>
            <span className="visually-hidden">, 소리 </span>
            {item.tag}
          </span>
        )}
        {next && item.detail && <span className="visually-hidden">, {item.detail}</span>}
      </span>
      {(word || next) && (
        <span className={css.itemMeta}>
          {word ? (
            <span className={css.itemVal} data-state={item.state}>
              <span className="visually-hidden">, </span>
              {word}
            </span>
          ) : (
            <span className="visually-hidden">, {item.stateText}</span>
          )}
          {next && (
            <Badge tone="accent" className={css.recBadge}>
              추천
            </Badge>
          )}
        </span>
      )}
      {!word && !next && <span className="visually-hidden">, {item.stateText}</span>}
      {item.to && <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />}
    </>
  );

  return (
    <li>
      {item.to ? (
        <Link to={item.to} className={css.item} data-next={next || undefined} viewTransition>
          {body}
        </Link>
      ) : (
        <div className={css.item} data-off>
          {body}
        </div>
      )}
    </li>
  );
}

function LevelRow({
  level,
  index,
  t,
  open,
  onToggle,
}: {
  level: Level;
  index: number;
  t: TrackView;
  open: boolean;
  onToggle: () => void;
}) {
  const state = level.soon
    ? 'soon'
    : level.total > 0 && level.done === level.total
      ? 'done'
      : index === t.at
        ? 'current'
        : 'ahead';
  const id = `level-${t.id}-${level.n}`;
  const low = lowLine(level);

  return (
    <li className={css.level} data-state={state} data-open={open || undefined}>
      <button type="button" className={css.levelHead} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className={css.levelTitle}>
          <span className={css.stepNum}><span className="num">{level.n}</span>단계</span>
          <span>{level.title}</span>
          {index === t.at && !level.soon && <span className="visually-hidden">, 추천</span>}
          {state === 'done' && <span className="visually-hidden">, 다 했어요</span>}
        </span>
        <span className={css.levelMeta} data-off={level.soon || undefined}>
          {level.soon ? (
            '곧 열려요'
          ) : level.total ? (
            <>
              {level.word} <span className="num">{level.done}/{level.total}</span>
            </>
          ) : (
            ''
          )}
        </span>
        <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
      </button>
      {open && (
        <div id={id} className={css.levelBody}>
          {low && <p className={css.lowLine}>{low}</p>}
          <ul className={css.items}>
            {level.items.map((it) => (
              <ItemRow key={it.key} item={it} next={it.key === t.next?.key} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function firstOpen(t: TrackView): Set<number> {
  if (t.id === 'listen' || t.id === 'lips') return new Set([t.at]);
  const open = new Set<number>();
  let items = 0;
  for (let i = t.at; i < t.levels.length && items < 4; i++) {
    if (t.levels[i]!.soon && open.size) break;
    open.add(i);
    items += t.levels[i]!.items.length;
  }
  return open;
}

function Path({ t }: { t: TrackView }) {
  const [open, setOpen] = useState<Set<number>>(() => firstOpen(t));
  const was = useRef(`${t.id}:${t.at}`);
  useEffect(() => {
    if (was.current === `${t.id}:${t.at}`) return;
    was.current = `${t.id}:${t.at}`;
    setOpen(firstOpen(t));
  }, [t]);

  const toggle = (i: number) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  return (
    <Panel title="단계" titleId="path-h" meta={`총 ${t.levels.length}단계`} flush>
      <ol className={css.path}>
        {t.levels.map((l, i) => (
          <LevelRow key={l.n} level={l} index={i} t={t} open={open.has(i)} onToggle={() => toggle(i)} />
        ))}
      </ol>
    </Panel>
  );
}

/* ── 훈련별 전용 도구 ── */

function ListenTools() {
  const rec = useRecords();
  const sessions = usePractice((s) => s.sessions);
  const doneAt = useProfile((p) => p.check.doneAt);
  const { total, due } = useMemo(() => {
    const all = reviewCards(sessions);
    const now = Date.now();
    return { total: all.length, due: all.filter((c) => c.card.due <= now).length };
  }, [sessions]);
  const at = doneAt ? new Date(doneAt) : null;
  const days = at ? Math.floor((Date.now() - at.getTime()) / 86_400_000) : null;
  const checkMeta = !at
    ? '아직 안 했어요'
    : days !== null && days >= 28
      ? '다시 해 볼 때'
      : <><span className="num">{fmtDot(at)}</span>에 했어요</>;
  const reviewMeta = total === 0 ? '아직 없어요' : due > 0 ? <>오늘 <span className="num">{due}</span>개</> : '오늘은 쉬어요';
  return (
    <Panel title="듣기 도구" titleId="tools-h" flush>
      <div className={css.toolLines}>
        <Lines id="tools-listen-list">
          <Line to="/records/map" title="내 소리 지도" meta={<><span className="num">{rec.totals.familiar}</span>/{PHONEMES.length} 익숙해요</>} />
          <Line to="/practice/review" title="다시 들을 짝" meta={reviewMeta} />
          <Line to="/check" title="잡음 속 숫자 듣기" meta={checkMeta} />
          <Line to="/me/family" title="가족 목소리로 연습" meta="초대·녹음" />
        </Lines>
      </div>
    </Panel>
  );
}

function LipsTools() {
  const [a, b] = SAY_PAIRS[0]!;
  return (
    <Panel title="독화 도구" titleId="tools-h" flush>
      <div className={css.toolLines}>
        <Lines id="tools-lips-list">
          <Line to="/practice/lips/say" title="아무 말 입모양" meta="직접 적고 보기" />
          <Line to={`/practice/lips/say?text=${encodeURIComponent(a)}&vs=${encodeURIComponent(b)}`} title="두 말 입모양 견주기" meta={`${a} · ${b}`} />
          <Line to="/practice/lips/round/shapes" title="멈춰서 입모양 견주기" meta="한 모양씩" />
        </Lines>
      </div>
    </Panel>
  );
}

function Tools({ id }: { id: TrackId }) {
  if (id === 'listen') return <ListenTools />;
  if (id === 'lips') return <LipsTools />;
  if (id === 'speak') {
    return (
      <Panel title="말하기 도구" titleId="tools-h" flush>
        <div className={css.toolLines}>
          <Lines id="tools-speak-list">
            <Line to="/practice/speak/mirror" title="카메라로 입 벌림 보기" meta="저장 안 함" />
            <Line to="/practice/speak" title="말하기 단원 전체" meta="5개 단원" />
          </Lines>
        </div>
      </Panel>
    );
  }
  return (
    <Panel title="현장 대화 도구" titleId="tools-h" flush>
      <div className={css.toolLines}>
        <Lines id="tools-talk-list">
          <Line to="/cards" title="대화 도구 열기" meta="큰 글씨 · 자리 고르기" />
          <Line to="/cards/place" title="가기 전에 준비" meta="장소별 표현" />
        </Lines>
      </div>
    </Panel>
  );
}

export function PracticeHome() {
  const { learn, now } = useConcept();
  const [params, setParams] = useSearchParams();
  const asked = params.get('track');
  const id: TrackId = (TRACK_IDS as string[]).includes(asked ?? '') ? (asked as TrackId) : learn.recommended;
  const t = learn.tracks[id];
  const n = now[id];
  const next = t.next;
  const lv = t.levels[t.at]!;
  const pick = (v: TrackId) => setParams({ track: v }, { replace: true, preventScrollReset: true });

  const lessonTitle = id === 'listen' ? n.title : next?.lead ?? next?.title ?? n.title;
  const to = id === 'listen' ? n.to : next?.to ?? n.to;
  const go = id === 'listen' ? n.go : next ? next.go ?? `${next.title} 시작` : n.go;

  const tabItems = TRACK_IDS.map((k) => {
    const tr = learn.tracks[k];
    return {
      value: k,
      label: tr.name,
      badge: `${tr.done}/${tr.total}`,
      srNote: k === learn.recommended ? '추천' : undefined,
    };
  });

  return (
    <div className={`${css.page} hub`}>
      <SheetHead
        title="훈련"
        actions={
          <ButtonLink
            to={to}
            variant="primary"
            size="lg"
            iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
            viewTransition
          >
            {go}
          </ButtonLink>
        }
      />

      <TabBar
        label="학습 종류"
        items={tabItems}
        value={id}
        onChange={pick}
        controlsId="track-panel"
        idPrefix="tab"
      />

      <div key={id} id="track-panel" role="tabpanel" aria-labelledby={`tab-${id}`} className={css.grid}>
        <div className={css.leftCol}>
          <Panel
            title={
              <>
                <span className="visually-hidden">다음 수업: </span>
                {lessonTitle}
              </>
            }
            titleId="track-next"
            meta={`${t.name} ${lv.n}단계 ${lv.title}`}
            flush
          >
            <div className={css.leadBox}>
              <p className={css.why}>{n.why}</p>
              <div className={css.liveBox} aria-label={`${t.name} 미리보기`}>
                <TrackLive key={id} id={id} learn={learn} size="md" clockId={`learn-${id}`} chips />
              </div>
              <div className={css.leadFoot}>
                <span className={css.countText}>
                  {t.word} <b className="num">{t.done}</b> / {t.total}
                </span>
                {id === 'listen' && <p className={css.notice}>{NOT_CARE}</p>}
                {id === 'speak' && (
                  <p className={css.notice}>녹음은 저장하지 않고 이 기기 밖으로 보내지 않아요. 점수는 참고 점수예요.</p>
                )}
              </div>
            </div>
          </Panel>

          <Tools id={id} />
        </div>

        <div className={css.rightCol}>
          <Path t={t} />
        </div>
      </div>
    </div>
  );
}

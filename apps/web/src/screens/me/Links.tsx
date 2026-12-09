import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { ArrowClockwise, ChalkboardTeacher, Check, Copy } from '@phosphor-icons/react';
import { WifiSlash } from '../../components/icons/lite';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { PageHead } from '../../components/ui/PageHead';
import { Row, Rows } from '../../components/ui/Row';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { josa, ro } from '../../lib/josa';
import { useAuth } from '../../state/auth';
import { homework, type LearnerHomework } from '../../state/homework';
import { useProfile } from '../../state/profile';
import {
  DEFAULT_SCOPES, ROLE_WORD, normalizeCode, reachOf, sharing, sharingErrorText, sharingStore, shownCode,
  type LearnerLink, type Reach, type Scope, type SharingOverview, type ViewerLink,
} from '../../state/sharing';
import { dateKo, NEVER_SHARED, SEES } from './data';
import { LinkHomework } from './LinkHomework';
import m from './me.module.css';
import css from './Links.module.css';

type Ready = { kind: 'ready'; overview: SharingOverview | null; mine: ViewerLink[]; homework: LearnerHomework[] };
type Load = { kind: 'loading' } | { kind: Reach } | Ready;

/** Everything on this screen comes from the server; a refresh after each action keeps both sides honest. */
function useSharing(signedIn: boolean, learnerId: string | null) {
  const [load, setLoad] = useState<Load>(signedIn ? { kind: 'loading' } : { kind: 'signed-out' });
  const refresh = useCallback(async () => {
    if (!signedIn) return setLoad({ kind: 'signed-out' });
    try {
      const [overview, mine, given] = await Promise.all([
        learnerId ? sharing.overview(learnerId) : Promise.resolve(null),
        sharing.mine(),
        // homework is secondary here: if it fails, links can still be managed
        learnerId ? homework.mine(learnerId).catch(() => [] as LearnerHomework[]) : Promise.resolve([]),
      ]);
      setLoad({ kind: 'ready', overview, mine, homework: given });
    } catch (e) {
      setLoad({ kind: reachOf(e) });
    }
  }, [signedIn, learnerId]);
  useEffect(() => {
    void refresh();
    const again = () => void refresh();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [refresh]);
  return { load, refresh };
}

const scopeWords = (scopes: Scope[]) => SEES.filter((s) => scopes.includes(s.key)).map((s) => s.label).join(', ');
const ordered = (set: Set<Scope>) => SEES.map((s) => s.key).filter((k) => set.has(k));

/**
 * 선생님·보호자 연결(결정 0020): 왼쪽 = 요청(테두리 판: 사람 한 문단, 켜고 끄는 넷, 이름, 허락) + 함께 보는 사람 + 내가 보는 학습자,
 * 연결이 없거나 로그인 전이면 상태 면 하나와 '허락하면 볼 수 있는 것'(하늘 면). 오른쪽 = 내 연결 코드(큰 여덟 글자) + 받은 코드 넣기,
 * 서버에 닿기 전이면 연결 순서 셋.
 */
export function Links() {
  const calm = useCalm();
  const { signedIn, learnerId } = useAuth();
  const { load, refresh } = useSharing(signedIn, learnerId);
  const ready = load.kind === 'ready' ? load : null;
  const overview = ready?.overview ?? null;
  const child = overview?.learnerKind === 'child';
  const pending = overview?.links.filter((l) => l.status === 'pending') ?? [];
  const active = overview?.links.filter((l) => l.status === 'active') ?? [];

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="선생님·보호자 연결" />
      <p className={m.lead}>내가 허락한 기록만 함께 봐요. 언제든 바꾸거나 끊을 수 있어요.</p>

      <div className={m.grid}>
        <div className={m.col}>
          {load.kind === 'loading' && (
            <section className={m.tile} aria-busy="true">
              <p className={m.line} role="status">연결 상태를 불러오는 중이에요…</p>
            </section>
          )}
          {(load.kind === 'signed-out' || load.kind === 'offline' || load.kind === 'error') && (
            <motion.div {...enter(0, calm)}><Unreachable reach={load.kind} onRetry={refresh} /></motion.div>
          )}
          {!ready && <motion.div {...enter(1, calm)}><HowPanel /></motion.div>}

          {ready && overview && learnerId && pending.length > 0 && (
            <motion.section className={m.section} aria-labelledby="req-title" {...enter(0, calm)}>
              <div className={m.head}>
                <h2 id="req-title" className={m.h2}>연결 요청</h2>
                <span className={m.headVal}>허락하기 전에는 아무것도 보이지 않아요</span>
              </div>
              {pending.map((l) => <PendingCard key={l.id} link={l} learnerId={learnerId} child={child} onDone={refresh} />)}
            </motion.section>
          )}

          {ready && overview && learnerId && (
            active.length ? (
              <motion.section className={m.section} aria-labelledby="t-title" {...enter(1, calm)}>
                <div className={m.head}>
                  <h2 id="t-title" className={m.h2}>함께 보는 사람</h2>
                  <span className={m.headVal}><b className="num">{active.length}</b>명</span>
                </div>
                {active.map((l) => (
                  <ActiveCard key={l.id} link={l} learnerId={learnerId} child={child} onChange={refresh} homework={ready.homework.filter((h) => h.linkId === l.id)} />
                ))}
              </motion.section>
            ) : (
              <>
                <motion.section className={`${m.tile} ${css.empty}`} data-tone="lilac" {...enter(1, calm)}>
                  <p className={css.emptyLine}>
                    <b>함께 보는 선생님·보호자가 없어요.</b> {child ? '아이의' : '내'} 연결 코드를 알려 주면, 요청이 올 때 보여 줄 것을 골라 허락해요.
                  </p>
                </motion.section>
                <motion.section className={m.section} aria-labelledby="g-title" {...enter(2, calm)}>
                  <h2 id="g-title" className={m.h2}>보호자</h2>
                  <ul className={m.rows}>
                    <li><p className={m.para}>보호자도 같은 코드로 연결해요. 처음엔 <b>연습한 날과 시간, 힘듦</b>만 골라 둬요.</p></li>
                  </ul>
                </motion.section>
                {pending.length === 0 && <motion.div className={m.grow} {...enter(3, calm)}><SeesPanel /></motion.div>}
              </>
            )
          )}

          {ready && ready.mine.length > 0 && <ViewerSection mine={ready.mine} onChange={refresh} />}
          {ready && !overview && <motion.div className={m.grow} {...enter(2, calm)}><SeesPanel /></motion.div>}
          {ready && !overview && ready.mine.length === 0 && (
            <motion.section className={`${m.tile} ${css.empty}`} data-tone="lilac" {...enter(0, calm)}>
              <p className={css.emptyLine}><b>아직 함께 보는 학습자가 없어요.</b> 학습자에게 받은 연결 코드를 넣으면, 허락한 것만 보여요.</p>
            </motion.section>
          )}
        </div>

        {ready ? (
          <motion.aside className={`${m.col} ${css.side}`} aria-label="연결 코드" {...enter(1, calm)}>
            {overview && learnerId && <CodePanel learnerId={learnerId} overview={overview} child={child} primary={pending.length === 0} onChange={refresh} />}
            <RedeemPanel onDone={refresh} />
            <HowPanel />
          </motion.aside>
        ) : (
          <motion.div className={m.col} {...enter(2, calm)}><div className={m.grow}><SeesPanel /></div></motion.div>
        )}
      </div>
    </div>
  );
}

// ── states ──────────────────────────────────────────────────────────────────────────────────
function Unreachable({ reach, onRetry }: { reach: Reach; onRetry: () => void }) {
  if (reach === 'signed-out') {
    return (
      <section className={`${m.tile} ${css.state}`} data-tone="lilac" aria-labelledby="out-title">
        <ChalkboardTeacher size={40} aria-hidden className={css.stateArt} />
        <p id="out-title" className={css.stateLine}><b>연결은 로그인한 뒤에 쓸 수 있어요.</b> 연습은 로그인 없이도 돼요.</p>
        <div className={m.actions}><ButtonLink to="/me/account?mode=login" variant="primary" size="md">로그인</ButtonLink></div>
      </section>
    );
  }
  return (
    <section className={`${m.tile} ${css.state}`} aria-labelledby="off-title">
      <WifiSlash size={40} aria-hidden className={css.stateArt} />
      <p id="off-title" role="status" className={css.stateLine}>
        <b>{reach === 'offline' ? '서버에 연결하지 못했어요.' : '연결 상태를 불러오지 못했어요.'}</b> 인터넷이 연결되면 다시 불러올게요.
      </p>
      <div className={m.actions}><button type="button" className={m.btn} onClick={onRetry}><ArrowClockwise size={18} weight="bold" aria-hidden />다시 불러오기</button></div>
    </section>
  );
}

/** 허락하면 볼 수 있는 것 넷(서버가 연습 기록에서 계산하는 것만). 연결 전에도 무엇이 오가는지 먼저 보인다. */
function SeesPanel() {
  return (
    <section className={`${m.tile} ${css.sees}`} data-tone="sky" aria-labelledby="sees-title">
      <h2 id="sees-title" className={m.tileName}>허락하면 볼 수 있는 것</h2>
      <ul className={m.rows}>
        {SEES.map((s) => <li key={s.key}><p className={m.para}><b>{s.label}</b> {s.hint}</p></li>)}
      </ul>
      <p className={m.note}>{NEVER_SHARED}</p>
    </section>
  );
}

function HowPanel() {
  return (
    <section className={m.section} aria-labelledby="how-title">
      <h2 id="how-title" className={m.h2}>연결은 이렇게 돼요</h2>
      <ol className={m.rows}>
        <li><p className={m.para}><b>내가 연결 코드를 만들어 알려 줘요.</b> 24시간 동안, 한 번만 쓸 수 있어요.</p></li>
        <li><p className={m.para}><b>선생님이나 보호자가 코드를 넣어 요청해요.</b> 이때는 아무것도 보이지 않아요.</p></li>
        <li><p className={m.para}><b>내가 보여 줄 것을 골라 허락해요.</b> 언제든 바꾸거나 끊을 수 있어요.</p></li>
      </ol>
    </section>
  );
}

// ── learner side ────────────────────────────────────────────────────────────────────────────
/** 사람 한 줄: 머리글자 원과 한 문단(굵은 이름, 이어서 역할·이메일·날짜) */
function Person({ link }: { link: LearnerLink }) {
  return (
    <div className={css.person}>
      <span className={css.avatar} aria-hidden>{link.viewerName.slice(0, 1)}</span>
      <p className={m.para}>
        <b className={css.personName}>{link.viewerName}</b> {ROLE_WORD[link.role]}, <span className="mono">{link.viewerEmailHint}</span>.{' '}
        {link.approvedAt ? <><span className="num">{dateKo(link.approvedAt)}</span>부터 함께 봐요</> : <><span className="num">{dateKo(link.createdAt)}</span>에 요청했어요</>}
      </p>
    </div>
  );
}

function ScopeToggles({ title, lead, value, onChange, disabled }: {
  title: string; lead?: ReactNode; value: Scope[]; onChange: (next: Scope[]) => void; disabled?: boolean;
}) {
  const set = new Set(value);
  return (
    <div className={css.scopes}>
      {lead && <p className={css.askLine}>{lead}</p>}
      <h3 className={css.h3}>{title}</h3>
      <div className={m.switches}>
        {SEES.map((s) => (
          <Toggle
            key={s.key}
            checked={set.has(s.key)}
            disabled={disabled || (set.has(s.key) && set.size === 1)}
            onChange={(on) => {
              const next = new Set(set);
              if (on) next.add(s.key);
              else next.delete(s.key);
              onChange(ordered(next));
            }}
            label={<>{s.label} <span className={m.hint}>{s.hint}</span></>}
          />
        ))}
      </div>
    </div>
  );
}

function PendingCard({ link, learnerId, child, onDone }: { link: LearnerLink; learnerId: string; child: boolean; onDone: () => Promise<void> }) {
  const uid = useId();
  const label = useProfile((p) => p.label);
  const [scopes, setScopes] = useState<Scope[]>(DEFAULT_SCOPES[link.role]);
  const [name, setName] = useState(label?.trim() ?? '');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askDecline, setAskDecline] = useState(false);
  const can = scopes.length > 0 && name.trim().length > 0 && (!child || consent) && !busy;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onDone();
    } catch (e) {
      setError(sharingErrorText(e));
      setBusy(false);
    }
  };
  const approve = () => run(() => sharing.approve(learnerId, link.id, { scopes, shownName: name.trim(), ...(child ? { guardianConsent: true } : {}) }));
  const decline = () => run(() => sharing.cut(learnerId, link.id));

  return (
    <div className={`${m.frame} ${css.card}`} data-link-status="pending">
      <Person link={link} />
      <ScopeToggles
        title="허락하면 볼 수 있는 것"
        lead={<><b>{link.viewerName}</b>님이 {child ? '아이의' : '내'} 기록을 함께 보고 싶어 해요. 허락하기 전에는 아무것도 보이지 않아요. 모르는 사람이라면 거절해 주세요.</>}
        value={scopes} onChange={setScopes} disabled={busy}
      />
      <div className={css.decide}>
        <div className={m.field}>
          <label htmlFor={`${uid}-name`} className={m.label}>{link.viewerName}님에게 보일 {child ? '아이' : '내'} 이름</label>
          <input id={`${uid}-name`} className={m.input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="예: 김민수" autoComplete="off" />
        </div>
        {child && (
          <div className={m.switches}>
            <Toggle checked={consent} onChange={setConsent} disabled={busy}
              label={<>보호자로서 동의해요 <span className={m.hint}>아이의 기록을 위에서 고른 만큼 이 사람에게 보여 주는 데 동의해요. 언제든 거둘 수 있어요.</span></>} />
          </div>
        )}
        <p className={m.note}>{NEVER_SHARED}</p>
        {error && <p className={m.error} role="alert">{error}</p>}
        {askDecline ? (
          <Confirm label="연결 요청 거절 확인" confirmLabel="거절하기" onConfirm={decline} onCancel={() => setAskDecline(false)}>
            <p><b>{link.viewerName}</b>님의 요청을 거절할까요? 다시 연결하려면 새 코드가 필요해요.</p>
          </Confirm>
        ) : (
          <div className={m.actions}>
            <Button variant="primary" size="md" onClick={approve} disabled={!can}>{busy ? '처리하는 중…' : '허락하고 연결'}</Button>
            <button type="button" className={m.btn} onClick={() => setAskDecline(true)} disabled={busy}>거절</button>
          </div>
        )}
      </div>
    </div>
  );
}

function ActiveCard({ link, learnerId, child, onChange, homework: given }: {
  link: LearnerLink; learnerId: string; child: boolean; onChange: () => Promise<void>; homework: LearnerHomework[];
}) {
  const [scopes, setScopes] = useState<Scope[]>(link.scopes);
  const [ask, setAsk] = useState<null | { kind: 'cut' } | { kind: 'widen'; next: Scope[] }>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setScopes(link.scopes), [link.scopes]);

  const save = async (next: Scope[], consent = false) => {
    const before = scopes;
    setScopes(next);
    setSaving(true);
    setError(null);
    setAsk(null);
    try {
      await sharing.update(learnerId, link.id, { scopes: next, ...(consent ? { guardianConsent: true } : {}) });
      await onChange();
    } catch (e) {
      setScopes(before);
      setError(sharingErrorText(e));
    } finally {
      setSaving(false);
    }
  };
  const change = (next: Scope[]) => {
    const widens = next.some((s) => !scopes.includes(s));
    if (child && widens) setAsk({ kind: 'widen', next });
    else void save(next);
  };
  const cut = async () => {
    setSaving(true);
    setError(null);
    try {
      await sharing.cut(learnerId, link.id);
      await onChange();
    } catch (e) {
      setError(sharingErrorText(e));
      setSaving(false);
    }
  };
  const shown = link.shownName;
  const added = ask?.kind === 'widen' ? scopeWords(ask.next.filter((s) => !scopes.includes(s))) : '';

  return (
    <div className={`${m.frame} ${css.card}`} data-link-status="active">
      <Person link={link} />
      <ScopeToggles title={`${link.viewerName}님이 볼 수 있는 것`} value={scopes} onChange={change} disabled={saving} />
      <LinkHomework items={given} learnerId={learnerId} viewerName={link.viewerName} onChange={onChange} />
      <div className={css.decide}>
        <p className={m.note} aria-live="polite">
          {saving ? '바꾸는 중이에요…' : '바꾸면 바로 적용돼요. 하나도 보여 주지 않으려면 연결을 끊어 주세요.'}
          {shown && <> {link.viewerName}님에게는 <b>{shown}</b>{ro(shown)} 보여요.</>}
        </p>
        {error && <p className={m.error} role="alert">{error}</p>}
        {ask?.kind === 'widen' ? (
          <Confirm label="보호자 동의 확인" confirmLabel="동의하고 보여 주기" onConfirm={() => void save(ask.next, true)} onCancel={() => setAsk(null)}>
            <p>아이의 <b>{added}</b>{josa(added, '을', '를')} {link.viewerName}님에게 더 보여 줄까요? 보호자로서 동의해야 바뀌어요.</p>
          </Confirm>
        ) : ask?.kind === 'cut' ? (
          <Confirm label="연결 끊기 확인" confirmLabel="연결 끊기" onConfirm={cut} onCancel={() => setAsk(null)}>
            <p><b>{link.viewerName}</b>님과 연결을 끊을까요? 끊으면 <b>바로</b> {child ? '아이의' : '내'} 기록을 볼 수 없어요. 연습 기록은 그대로 남고, 다시 연결하려면 새 코드가 필요해요.</p>
          </Confirm>
        ) : (
          <button type="button" className={m.linkBtn} onClick={() => setAsk({ kind: 'cut' })} disabled={saving}>연결 끊기</button>
        )}
      </div>
    </div>
  );
}

function CodePanel({ learnerId, overview, child, primary, onChange }: {
  learnerId: string; overview: SharingOverview; child: boolean; primary: boolean; onChange: () => Promise<void>;
}) {
  sharingStore.use((s) => s.code); // re-render when a new code is remembered
  const code = shownCode(learnerId, overview);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hoursLeft = code ? Math.max(1, Math.ceil((new Date(code.expiresAt).getTime() - Date.now()) / 3_600_000)) : 0;

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      await sharing.newCode(learnerId);
      await onChange();
    } catch (e) {
      setError(sharingErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!code) return;
    try { await navigator.clipboard.writeText(code.code); setCopied(true); window.setTimeout(() => setCopied(false), 2200); } catch { /* ignore */ }
  };

  return (
    <section className={`${m.tile} ${css.codeTile}`} data-tone="lilac" aria-labelledby="code-title">
      <h2 id="code-title" className={m.tileName}>{child ? '아이의 연결 코드' : '내 연결 코드'}</h2>
      {code ? (
        <>
          <p className={`${css.code} mono`} aria-label={`연결 코드 ${code.code.split('').join(' ')}`} data-code={code.code}>
            {code.code.split('').map((ch, i) => <span key={i} className="sq">{ch}</span>)}
          </p>
          <p className={m.note}>
            <b className="num">{hoursLeft}</b>시간 동안, 한 번만 쓸 수 있어요. 코드를 받은 사람이 연결을 요청하면 <b>내가 허락해야</b> 이어져요.
          </p>
          <div className={m.actions}>
            <Button variant={primary ? 'primary' : 'secondary'} size="md" onClick={copy} icon={copied ? <Check size={18} weight="bold" aria-hidden /> : <Copy size={18} aria-hidden />}>{copied ? '복사했어요' : '코드 복사'}</Button>
            <button type="button" className={m.btn} onClick={make} disabled={busy}><ArrowClockwise size={18} weight="bold" aria-hidden />새 코드</button>
          </div>
        </>
      ) : (
        <>
          <p className={m.note}>
            {overview.code
              ? <>다른 기기에서 만든 코드가 아직 살아 있어요. 여기서 새로 만들면 그 코드는 더 쓸 수 없어요.</>
              : <>코드를 만들어 선생님이나 보호자에게 알려 주세요. <b>24시간 동안, 한 번만</b> 쓸 수 있고, 요청이 와도 <b>내가 허락해야</b> 이어져요.</>}
          </p>
          <div className={m.actions}>
            <Button variant={primary ? 'primary' : 'secondary'} size="md" onClick={make} disabled={busy}>{overview.code ? '새 코드 만들기' : '연결 코드 만들기'}</Button>
          </div>
        </>
      )}
      {error && <p className={m.error} role="alert">{error}</p>}
    </section>
  );
}

// ── viewer side ─────────────────────────────────────────────────────────────────────────────
function ViewerSection({ mine, onChange }: { mine: ViewerLink[]; onChange: () => Promise<void> }) {
  const calm = useCalm();
  const [ask, setAsk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const withdraw = async (id: string) => {
    setError(null);
    try {
      await sharing.leave(id);
      setAsk(null);
      await onChange();
    } catch (e) {
      setError(sharingErrorText(e));
    }
  };
  return (
    <motion.section className={m.section} aria-labelledby="v-title" {...enter(2, calm)}>
      <div className={m.head}>
        <h2 id="v-title" className={m.h2}>내가 함께 보는 학습자</h2>
        <span className={m.headVal}><b className="num">{mine.length}</b>명</span>
      </div>
      <Rows label="내가 함께 보는 학습자" framed={false}>
        {mine.map((l) =>
          l.status === 'active' && l.learnerId ? (
            <Row
              key={l.id}
              to={`/shared/${l.learnerId}`}
              title={l.learnerName ?? '학습자'}
              description={<>{l.approvedAt && <><span className="num">{dateKo(l.approvedAt)}</span>부터 함께 봐요. </>}{scopeWords(l.scopes)}</>}
            />
          ) : (
            <Row
              key={l.id}
              title="허락을 기다리는 요청"
              description={<><span className="num">{dateKo(l.createdAt)}</span>에 요청했어요. 학습자가 허락하면 열려요.</>}
              trailing={ask === l.id ? undefined : <button type="button" className={m.linkBtn} onClick={() => setAsk(l.id)}>요청 거두기</button>}
            />
          ),
        )}
      </Rows>
      {ask && (
        <Confirm label="요청 거두기 확인" confirmLabel="요청 거두기" onConfirm={() => void withdraw(ask)} onCancel={() => setAsk(null)}>
          <p>이 연결 요청을 거둘까요? 다시 연결하려면 학습자에게 새 코드를 받아야 해요.</p>
        </Confirm>
      )}
      {error && <p className={m.error} role="alert">{error}</p>}
    </motion.section>
  );
}

function RedeemPanel({ onDone }: { onDone: () => Promise<void> }) {
  const uid = useId();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normalized = normalizeCode(code);
  const ok = !!normalized && name.trim().length > 0 && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok || !normalized) return;
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await sharing.redeem(normalized, name.trim());
      setCode('');
      setSent(true);
      await onDone();
    } catch (err) {
      setError(sharingErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={m.frame} aria-labelledby="enter-title">
      <h2 id="enter-title" className={m.tileName}>연결 코드를 받았나요?</h2>
      <p className={m.note}>학습자에게 받은 코드를 넣으면 연결을 요청해요. 학습자가 허락한 것만, 허락한 동안만 볼 수 있어요.</p>
      <form className={css.enterForm} onSubmit={submit}>
        <div className={m.field}>
          <label htmlFor={`${uid}-code`} className={m.label}>받은 코드</label>
          <input id={`${uid}-code`} className={`${m.input} mono ${css.codeInput}`} value={code} maxLength={9} autoCapitalize="characters" autoComplete="off" spellCheck={false}
            onChange={(e) => setCode(e.target.value)} placeholder="8자리 코드" />
        </div>
        <div className={m.field}>
          <label htmlFor={`${uid}-me`} className={m.label}>학습자에게 보일 내 이름</label>
          <input id={`${uid}-me`} className={m.input} value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} placeholder="예: 박선영 언어재활사, 엄마" />
        </div>
        <Button type="submit" variant="secondary" size="md" disabled={!ok}>{busy ? '보내는 중…' : '연결 요청'}</Button>
      </form>
      {sent && <p className={m.note} aria-live="polite">요청을 보냈어요. 학습자가 허락하면 ‘내가 함께 보는 학습자’에 열려요.</p>}
      {error && <p className={m.error} role="alert">{error}</p>}
    </section>
  );
}

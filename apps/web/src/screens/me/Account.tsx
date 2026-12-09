import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { m as motion } from 'motion/react';
import { Link, useSearchParams } from 'react-router';
import { Check, Cloud, DeviceMobile, Eye, EyeSlash } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { Button } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ApiError } from '../../lib/api';
import { accountLearners, useAuth } from '../../state/auth';
import { usePractice } from '../../state/practice';
import {
  adoptDeviceSessions, awaitingChoice, flush, forgetAccount, keepDeviceSessions, learnerSync, syncStore, useSyncStatus, type SyncStatus,
} from '../../state/sync';
import { Facts } from './Facts';
import m from './me.module.css';
import css from './Account.module.css';

type Mode = 'signup' | 'login';

/** Server error codes → what the person can do about it. Never echoes what they typed. */
function errorText(e: unknown, mode: Mode): string {
  if (!(e instanceof ApiError)) return '잠시 문제가 생겼어요. 다시 해 주세요.';
  if (e.status === 0) return '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.';
  switch (e.code) {
    case 'INVALID_CREDENTIALS': return '이메일이나 비밀번호가 맞지 않아요.';
    case 'ACCOUNT_LOCKED': return '로그인 시도가 많았어요. 15분 뒤에 다시 해 주세요.';
    case 'ACCOUNT_PENDING_DELETION': return '삭제를 기다리는 계정이에요. 이 이메일로는 지금 로그인할 수 없어요.';
    case 'EMAIL_UNAVAILABLE': return '이 이메일로는 가입할 수 없어요. 이미 계정이 있다면 ‘로그인’을 눌러 주세요.';
    case 'WEAK_PASSWORD': return '비밀번호는 8자 이상이고, 흔히 쓰는 비밀번호가 아니어야 해요.';
    case 'RATE_LIMITED': return '요청이 많았어요. 잠시 뒤에 다시 해 주세요.';
    case 'VALIDATION_FAILED': return mode === 'signup' ? '이메일 형식과 동의 여부를 확인해 주세요.' : '이메일 형식을 확인해 주세요.';
    case 'CSRF_FAILED': return '보안 확인에 실패했어요. 화면을 새로 고친 뒤 다시 해 주세요.';
    default: return '잠시 문제가 생겼어요. 다시 해 주세요.';
  }
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });

/** One short headline (the state) and one line of what happens next. */
function statusLine(s: SyncStatus): { head: string; next: string | null } {
  switch (s.state) {
    case 'syncing': return { head: '백업하는 중이에요', next: null };
    case 'offline': return { head: `${s.pending}개가 백업을 기다려요`, next: '인터넷이 끊겼어요. 연결되면 바로 보내요.' };
    case 'waiting': return {
      head: `${s.pending}개가 백업을 기다려요`,
      next: s.nextAttemptAt ? `서버에 닿지 않았어요. ${hhmm(s.nextAttemptAt)}에 다시 보내 볼게요.` : '서버에 닿지 않았어요. 잠시 뒤에 다시 보내 볼게요.',
    };
    case 'idle': return s.pending ? { head: `${s.pending}개가 곧 백업돼요`, next: '연습을 마치고 잠시 뒤에 보내요.' } : { head: '모든 기록이 백업됐어요', next: null };
    default: return { head: '로그인하면 백업을 시작해요', next: null };
  }
}

/** Where the practice log lives: this device ─ (backup). The line is the state, so it reads without the words. */
function Route({ linked, moving, pending }: { linked: boolean; moving: boolean; pending: number }) {
  const calm = useCalm();
  return (
    <div className={css.route} data-linked={linked || undefined} aria-hidden>
      <span className={css.node}><i><DeviceMobile size={28} /></i><small>이 기기</small></span>
      <span className={css.wire}>
        {moving && !calm && (
          <motion.i
            className={css.packet}
            initial={{ left: '0%', opacity: 0 }}
            animate={{ left: ['0%', '100%'], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 1.1, ease: 'easeInOut', repeat: Infinity, repeatDelay: 0.25 }}
          />
        )}
        {linked && pending > 0 && <b className={`${css.count} mono`}>{pending}</b>}
      </span>
      <span className={css.node} data-far><i><Cloud size={28} weight={linked ? 'fill' : 'regular'} /></i><small>{linked ? '백업' : '백업 없음'}</small></span>
    </div>
  );
}

/**
 * Records made on this device before signing in are not the account's until the person says so (security review H1):
 * the device may be shared, so nothing goes up on its own. Asked once; either answer settles every such record.
 */
function DeviceRecords({ learnerId }: { learnerId: string }) {
  const calm = useCalm();
  const count = usePractice((s) => awaitingChoice(s.sessions));
  if (!count) return null;
  return (
    <motion.section className={`${m.tile} ${css.ask}`} data-tone="peach" aria-labelledby="acc-device" {...enter(0, calm)}>
      <h2 id="acc-device" className={m.line}>이 기기에 있는 연습 기록을 이 계정에 올릴까요?</h2>
      <p className={m.note}>
        로그인 전 연습 <b className="num">{count}</b>회가 있어요. 내 기록이 아니면 두세요.
      </p>
      <div className={m.actions}>
        <Button variant="primary" size="md" onClick={() => adoptDeviceSessions(learnerId)}>올리기</Button>
        <button type="button" className={m.btn} onClick={() => keepDeviceSessions()}>이 기기에만 두기</button>
      </div>
    </motion.section>
  );
}

type AfterLogout = 'remove' | 'keep';

/** One radio row of the logout choice: ink, not the action colour (only the screen's main button is iris). */
function Choice({ name, value, on, onPick, title, hint }: { name: string; value: AfterLogout; on: boolean; onPick: (v: AfterLogout) => void; title: string; hint: string }) {
  return (
    <label className={css.choice} data-on={on || undefined}>
      <input type="radio" name={name} value={value} checked={on} onChange={() => onPick(value)} className="visually-hidden" />
      {/* 이름 한 줄 + 오른쪽 짧은 값(결정 0020: 굵은 이름 뒤에 설명 문단을 잇지 않는다) */}
      <span className={css.choiceText}><b>{title}</b><span className={css.choiceVal}><span className="visually-hidden">, </span>{hint}</span></span>
      <span className={css.dot} aria-hidden>{on && <Check size={16} weight="bold" />}</span>
    </label>
  );
}

/** 서버로 가는 것과 가지 않는 것(가입 동의와 같은 말). 로그인한 뒤에도 오른쪽 칸에 그대로 둔다. */
function Disclosure({ title, id }: { title: string; id: string }) {
  return (
    <>
      <h2 id={id} className={m.tileName}>{title}</h2>
      <Facts
        items={[
          { t: '연습 기록', d: '들은 소리, 고른 답, 걸린 시간, 잡음 크기' },
          { t: '보관', d: '서버에서 암호화해요' },
          { t: '보내지 않음', d: '소리 체크, 듣기 프로필, 녹음, 카드' },
        ]}
      />
    </>
  );
}

/** 계정과 이어진 화면 한 줄씩(이름 + 오른쪽 값) */
function Go({ to, name, value }: { to: string; name: string; value: string }) {
  return (
    <li>
      <Link to={to} className={m.row} viewTransition>
        <span className={m.rowName}>{name}</span>
        <span className={m.rowVal}><span className="visually-hidden">, </span>{value}</span>
        <CaretRight size={18} weight="bold" aria-hidden className={m.chev} />
      </Link>
    </li>
  );
}

/**
 * 로그인한 뒤(결정 0020): 왼쪽 = (이 기기 기록을 올릴지 묻기) + 백업 상태(하늘 면: 기기 ─ 백업 길, 상태 한 줄, 큰 숫자 셋, 지금 백업하기),
 * 오른쪽 = 서버로 가는 것(회색 면) + 이어진 화면 줄 + 이 기기에서 로그아웃(지우기 선택). 두 칸 아래끝을 맞춘다.
 */
function SignedIn() {
  const calm = useCalm();
  const uid = useId();
  const { learnerId, logout } = useAuth();
  const status = useSyncStatus();
  const sessions = usePractice((s) => s.sessions.length);
  syncStore.use((d) => d); // re-render when the synced list changes
  const ls = learnerId ? learnerSync(learnerId) : null;
  const backed = ls?.synced.length ?? 0;
  const [asking, setAsking] = useState(false);
  const [after, setAfter] = useState<AfterLogout>('remove');
  const [busy, setBusy] = useState(false);
  const line = statusLine(status);
  const held = (ls?.conflicts.length ?? 0) + (ls?.rejected.length ?? 0);

  const now = async () => {
    setBusy(true);
    try { await flush(); } finally { setBusy(false); }
  };

  /** M4: the account's records leave a shared device unless the person keeps them. Read the account first: logout forgets it. */
  const signOut = async () => {
    const learners = accountLearners();
    setAsking(false);
    await logout();
    forgetAccount(learners, { remove: after === 'remove' });
  };

  return (
    <div className={m.grid}>
      <div className={m.col}>
        {learnerId && <DeviceRecords learnerId={learnerId} />}
        <motion.section className={`${m.tile} ${m.grow} ${css.status}`} data-tone="sky" aria-labelledby="acc-status" {...enter(1, calm)}>
          <h2 id="acc-status" className={m.tileName}>백업 상태</h2>
          <Route linked moving={status.state === 'syncing'} pending={status.pending} />
          <div role="status" className={css.state}>
            <p className={m.line}>{line.head}</p>
            {line.next && <p className={m.note}>{line.next}</p>}
          </div>
          <dl className={css.facts}>
            <div><dt>이 기기 기록</dt><dd><span className="num">{sessions}</span><small>회</small></dd></div>
            <div><dt>백업된 기록</dt><dd><span className="num">{backed}</span><small>회</small></dd></div>
            <div><dt>마지막 백업</dt><dd>{ls?.lastSyncAt ? <span className="num">{hhmm(ls.lastSyncAt)}</span> : <span className={css.none}>아직</span>}</dd></div>
          </dl>
          {held > 0 && (
            <p className={m.note}>
              서버에 있는 기록과 달라 그대로 둔 기록이 <b className="num">{held}</b>개 있어요. 이 기기의 기록은 지워지지 않아요.
            </p>
          )}
          <div className={m.actions}>
            <button type="button" className={m.btn} onClick={now} disabled={busy || status.state === 'syncing'}>지금 백업하기</button>
          </div>
        </motion.section>
      </div>

      <div className={m.col}>
        <motion.section className={m.tile} aria-labelledby="acc-what" {...enter(2, calm)}>
          <Disclosure id="acc-what" title="백업되는 것과 보내지 않는 것" />
        </motion.section>

        <motion.ul className={m.rows} aria-label="계정과 이어진 화면" {...enter(2, calm)}>
          <Go to="/me/links" name="선생님·보호자 연결" value="허락한 기록만" />
          <Go to="/me/privacy" name="내 데이터" value="내려받기, 지우기" />
        </motion.ul>

        <motion.section className={`${m.section} ${m.grow}`} aria-labelledby="acc-out" {...enter(3, calm)}>
          <h2 id="acc-out" className={m.h2}>이 기기에서 로그아웃</h2>
          <p className={m.note}>기록을 이 기기에 남길지 고를 수 있어요.<span className="visually-hidden"> 받은 숙제는 이 기기에서 지워요.</span></p>
          {asking ? (
            <Confirm label="로그아웃 확인" confirmLabel="로그아웃" onConfirm={() => void signOut()} onCancel={() => setAsking(false)}>
              <b>이 기기에서 로그아웃할까요?</b>
              <fieldset className={css.choices}>
                <legend className="visually-hidden">이 계정의 연습 기록</legend>
                <Choice
                  name={`${uid}-after`} value="remove" on={after === 'remove'} onPick={setAfter}
                  title="이 기기에서 지우기" hint="다시 로그인하면 돌아와요"
                />
                <Choice
                  name={`${uid}-after`} value="keep" on={after === 'keep'} onPick={setAfter}
                  title="이 기기에 남겨 두기" hint="다른 사람도 볼 수 있어요"
                />
              </fieldset>
              {status.pending > 0 && (
                <p className={m.note}>
                  아직 백업하지 못한 기록 <b className="num">{status.pending}</b>개는{' '}
                  {after === 'remove' ? '이 기기에 숨겨 두었다가 다시 로그인하면 백업해요.' : '이 기기에만 남아요.'}
                </p>
              )}
            </Confirm>
          ) : (
            <div className={m.actions}><button type="button" className={m.btn} onClick={() => setAsking(true)}>로그아웃</button></div>
          )}
        </motion.section>
      </div>
    </div>
  );
}

/**
 * 로그인 전(결정 0020): 왼쪽 = 기록이 있는 곳(회색 면: 기기 ─ 백업 없음 길, 한 줄) + 계정은 이것에만 써요(한 줄 목록),
 * 오른쪽 = 새로 만들기/로그인 고르기와 입력 칸, 가입이면 서버로 가는 것과 동의 체크, 주 단추 하나.
 */
function SignedOut() {
  const calm = useCalm();
  const uid = useId();
  const { signup, login } = useAuth();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get('mode') === 'login' ? 'login' : 'signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => { setError(null); }, [mode]);
  useEffect(() => { if (error) errRef.current?.focus(); }, [error]);

  const short = password.length > 0 && password.length < 8;
  const ready = email.includes('@') && password.length >= (mode === 'signup' ? 8 : 1) && (mode === 'login' || agree);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signup') await signup({ email: email.trim(), password, acceptTerms: true });
      else await login(email.trim(), password);
      setPassword('');
    } catch (err) {
      setError(errorText(err, mode));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={m.grid}>
      <div className={m.col}>
        <motion.section className={`${m.tile} ${css.status}`} aria-labelledby="acc-where" {...enter(0, calm)}>
          <h2 id="acc-where" className={m.tileName}>기록이 있는 곳</h2>
          <Route linked={false} moving={false} pending={0} />
          <p className={m.line}>지금 연습 기록은 이 기기에만 있어요.</p>
          <p className={m.note}>계정을 만들면 백업되고, 기기를 바꿔도 이어서 해요.</p>
        </motion.section>

        <motion.section className={`${m.section} ${m.grow}`} aria-labelledby="acc-use" {...enter(1, calm)}>
          <h2 id="acc-use" className={m.h2}>계정은 이것에만 써요</h2>
          <ul className={m.rows}>
            <li className={m.row}><span className={m.rowName}>백업</span><span className={m.rowVal}>연습을 마치고 잠시 뒤에</span></li>
            <li className={m.row}><span className={m.rowName}>기기 옮기기</span><span className={m.rowVal}>새 기기에서 로그인하면 이어서</span></li>
            <li className={m.row}><span className={m.rowName}>지우기</span><span className={m.rowVal}>‘내 데이터’에서 언제든</span></li>
            <li className={m.row}><span className={m.rowName}>계정 없이</span><span className={m.rowVal}>연습은 이 기기에서 그대로</span></li>
          </ul>
        </motion.section>
      </div>

      <motion.section className={`${m.col} ${css.formCol}`} aria-labelledby="acc-form" {...enter(2, calm)}>
        <h2 id="acc-form" className="visually-hidden">{mode === 'signup' ? '계정 만들기' : '로그인'}</h2>
        <Segmented<Mode>
          label="계정"
          value={mode}
          onChange={setMode}
          size="lg"
          options={[{ value: 'signup', label: '새로 만들기' }, { value: 'login', label: '로그인' }]}
        />
        <form className={css.form} onSubmit={submit} noValidate>
          <div className={m.field}>
            <label htmlFor={`${uid}-email`} className={m.label}>이메일</label>
            <input
              id={`${uid}-email`} className={m.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
              value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required
            />
          </div>
          <div className={m.field}>
            <label htmlFor={`${uid}-pw`} className={m.label}>비밀번호</label>
            <div className={css.pw}>
              <input
                id={`${uid}-pw`} className={m.input} type={show ? 'text' : 'password'} maxLength={128} required
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                aria-describedby={mode === 'signup' ? `${uid}-pwhint` : undefined}
                value={password} onChange={(e) => setPassword(e.target.value)}
              />
              <button type="button" className={css.eye} onClick={() => setShow((v) => !v)} aria-pressed={show} aria-label={show ? '비밀번호 가리기' : '비밀번호 보기'}>
                {show ? <EyeSlash size={22} aria-hidden /> : <Eye size={22} aria-hidden />}
              </button>
            </div>
            {mode === 'signup' && (
              <p id={`${uid}-pwhint`} className={css.hint} data-warn={short || undefined}>8자 이상, 다른 곳과 다르게 지어요.</p>
            )}
          </div>

          {mode === 'signup' && (
            <div className={`${m.tile} ${css.disclose}`}>
              <Disclosure id={`${uid}-disc`} title="백업하면 서버로 가는 것" />
              <label className={`${css.check} sq`} data-on={agree || undefined}>
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="visually-hidden" />
                <span className={css.box} aria-hidden>{agree && <Check size={18} weight="bold" />}</span>
                <span>위 내용과 이용 안내를 확인했어요. 계정과 기록은 ‘내 데이터’에서 언제든 지울 수 있어요.</span>
              </label>
            </div>
          )}

          {error && <p ref={errRef} tabIndex={-1} className={m.error} role="alert">{error}</p>}

          <Button type="submit" variant="primary" disabled={!ready || busy} block>
            {busy ? (mode === 'signup' ? '만드는 중…' : '확인하는 중…') : mode === 'signup' ? '계정 만들고 백업 시작' : '로그인'}
          </Button>
        </form>
      </motion.section>
    </div>
  );
}

export function Account() {
  const { signedIn } = useAuth();
  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="계정과 백업" />
      {signedIn ? <SignedIn /> : <SignedOut />}
    </div>
  );
}

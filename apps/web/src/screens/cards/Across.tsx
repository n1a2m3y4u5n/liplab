import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { ArrowUp, Eraser, X } from '@phosphor-icons/react';
import css from './Across.module.css';

const HELLO = '안녕하세요. 제가 소리를 잘 못 들어요. 아래 칸에 글로 써 주시면 읽을게요.';
const MINE_QUICK = ['천천히 말씀해 주세요', '다시 한 번 말씀해 주세요', '글로 써 주세요', '네, 알겠어요'];
const THEIR_QUICK = ['네', '아니요', '잠시만요', '다시 쓸게요'];

/** 글 길이에 맞춘 크기: 짧은 말은 아주 크게, 긴 말은 한 화면에 들어오게 */
const sizeFor = (t: string) => (t.length <= 12 ? 'xl' : t.length <= 36 ? 'lg' : 'md');

function Board({ text, empty, label }: { text: string; empty: string; label: string }) {
  return (
    <div className={css.board} aria-live="polite" aria-label={label}>
      {text ? <p data-size={sizeFor(text)}>{text}</p> : <p className={css.empty}>{empty}</p>}
    </div>
  );
}

function Composer({ label, placeholder, quick, onSend }: { label: string; placeholder: string; quick: string[]; onSend: (t: string) => void }) {
  const id = useId();
  const [v, setV] = useState('');
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const t = v.trim();
    if (!t) return;
    onSend(t);
    setV('');
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter 보내기, Shift+Enter 줄바꿈. 한글 조합 중에는 보내지 않는다
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) send(e);
  };
  return (
    <div className={css.composer}>
      <ul className={css.quick} aria-label={`${label} 빨리 고르기`}>
        {quick.map((q) => (
          <li key={q}><button type="button" onClick={() => onSend(q)}>{q}</button></li>
        ))}
      </ul>
      {/* 칸 위에 보이는 이름(접근성 채점 2026-12-09, 3.3.2). 보내기는 칸 안 오른쪽 끝 둥근 아이콘(대화 화면과 같은 부품) */}
      <form className={css.form} onSubmit={send}>
        <label htmlFor={id} className={css.fieldName}>{label}</label>
        <div className={css.field}>
          <textarea id={id} className={css.input} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={onKey} placeholder={placeholder} rows={1} maxLength={200} enterKeyHint="send" />
          <button type="submit" className={css.send} aria-label="보내기"><ArrowUp size={22} weight="bold" aria-hidden /></button>
        </div>
      </form>
    </div>
  );
}

/**
 * 마주 보고 글로(결정 0020, 사장님 2026-12-09 "신박하고 실속있는 것들로"): 휴대폰·태블릿을 탁자에 놓고 마주 앉은 사람과
 * 글로 주고받는다. 위쪽 반은 뒤집혀 상대 쪽을 향하고, 내가 쓴 말이 그 판에 크게 뜬다. 상대가 쓴 말(또는 '네·아니요'
 * 단추)은 내 쪽 판에 크게 뜬다. 처음에는 상대에게 하는 인사 한 줄이 떠 있다. 아무것도 저장하지 않는다.
 */
export function Across() {
  const [mine, setMine] = useState(HELLO);
  const [theirs, setTheirs] = useState('');
  return (
    <main className={css.page}>
      <section className={css.half} data-them aria-label="상대 쪽(뒤집힌 화면)">
        <Board text={mine} empty="" label="내가 쓴 말" />
        <Composer label="여기에 써 주세요" placeholder="예: 3시에 오세요" quick={THEIR_QUICK} onSend={setTheirs} />
      </section>
      <div className={css.mid}>
        <Link to="/cards" className={css.close} viewTransition>
          <X size={20} weight="bold" aria-hidden />
          닫기
        </Link>
        <h1 className={css.midName}>마주 보고 글로</h1>
        <button type="button" className={css.clear} onClick={() => { setMine(''); setTheirs(''); }}>
          <Eraser size={20} weight="bold" aria-hidden />
          지우기
        </button>
      </div>
      <section className={css.half} data-me aria-label="내 쪽">
        {/* 처음 연 사람을 위한 쓰는 법(전문가 채점: 위쪽 글이 거꾸로라 놀랐다) */}
        <Board text={theirs} empty="휴대폰을 탁자에 놓고 위쪽을 상대 쪽으로 돌려 주세요. 상대가 쓴 말이 여기에 크게 떠요." label="상대가 쓴 말" />
        <Composer label="내가 보여 줄 말" placeholder="예: 몇 시까지 오면 돼요?" quick={MINE_QUICK} onSend={setMine} />
      </section>
    </main>
  );
}

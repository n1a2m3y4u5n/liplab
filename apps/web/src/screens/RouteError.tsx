import { useEffect, useState } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import type { ReactNode } from 'react';
import { ArrowClockwise, House, Info, WifiSlash } from '../components/icons/lite';
import { Button, ButtonLink } from '../components/ui/Button';
import css from './RouteError.module.css';

type Kind = 'offline' | 'update' | 'missing' | 'broken';

/** Chunk/CSS fetch failures after a deploy or while offline all surface as one of these messages. */
const CHUNK = /dynamically imported module|Importing a module script failed|preload CSS|Loading chunk|error loading dynamically/i;

function classify(err: unknown, online: boolean): Kind {
  if (isRouteErrorResponse(err) && err.status === 404) return 'missing';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (CHUNK.test(msg)) return online ? 'update' : 'offline';
  if (!online) return 'offline';
  return 'broken';
}

/** v4: 마스코트 대신 상황을 말하는 큰 아이콘 판 하나(연습 끝 화면의 글자 판과 같은 모양) */
const MARK: Record<Kind, ReactNode> = {
  offline: <WifiSlash size={56} weight="bold" />,
  update: <ArrowClockwise size={56} weight="bold" />,
  missing: <span className={css.q}>?</span>,
  broken: <Info size={56} weight="bold" />,
};

const COPY: Record<Kind, { title: string; body: string }> = {
  offline: {
    title: '인터넷이 끊겼어요',
    body: '이 화면은 아직 기기에 저장되지 않았어요. 연결되면 다시 열어 주세요. 한 번 열었던 화면과 연습 기록은 그대로 있어요.',
  },
  update: {
    title: '새 버전이 나왔어요',
    body: '앱이 바뀌는 사이에 화면을 열었어요. 새로 불러오면 바로 이어서 쓸 수 있어요.',
  },
  missing: {
    title: '없는 화면이에요',
    body: '주소가 바뀌었거나 지워진 화면이에요. 홈에서 다시 찾아 주세요.',
  },
  broken: {
    title: '화면을 그리다 멈췄어요',
    body: '연습 기록은 기기에 저장되어 있어서 사라지지 않아요. 새로 불러와도 계속 이러면 설정의 ‘문제 알리기’로 알려 주세요.',
  },
};

function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Root errorElement: replaces React Router's developer error page with a calm, on-brand screen. */
export function RouteError() {
  const err = useRouteError();
  const online = useOnline();
  return <ErrorView kind={classify(err, online)} err={err} online={online} />;
}

/** Catch-all route: same layout, "없는 화면" copy. */
export function NotFound() {
  return <ErrorView kind="missing" err={null} online />;
}

function ErrorView({ kind, err, online }: { kind: Kind; err: unknown; online: boolean }) {
  const c = COPY[kind];

  useEffect(() => {
    if (import.meta.env.DEV && err) console.error(err);
  }, [err]);

  return (
    <main className={css.page}>
      <div className={css.card}>
        <span className={css.mark} data-kind={kind} aria-hidden>{MARK[kind]}</span>
        {kind === 'offline' && (
          <span className={css.tag}>
            <WifiSlash size={16} weight="bold" aria-hidden />
            오프라인
          </span>
        )}
        <h1 className={css.title}>{c.title}</h1>
        <p className={css.body}>{c.body}</p>
        <div className={css.actions}>
          {kind !== 'missing' && (
            <Button onClick={() => window.location.reload()} icon={<ArrowClockwise size={20} weight="bold" aria-hidden />} disabled={kind === 'offline' && !online}>
              새로 불러오기
            </Button>
          )}
          <ButtonLink to="/" variant={kind === 'missing' ? 'primary' : 'secondary'} icon={<House size={20} weight="bold" aria-hidden />} reloadDocument={kind !== 'missing'}>
            홈으로
          </ButtonLink>
        </div>
        {import.meta.env.DEV && kind === 'broken' && (
          <pre className={css.dev}>{err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : JSON.stringify(err, null, 2)}</pre>
        )}
      </div>
    </main>
  );
}

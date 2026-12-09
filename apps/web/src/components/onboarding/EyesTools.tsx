import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTogether } from '../cards/useTogether';
import { PLACES } from '../../place/places';
import css from './EyesTools.module.css';

type Tool = { id: string; to: string; tone: 'peach' | 'lilac' | 'sky'; name: string; what: string; pic: ReactNode; wide?: boolean };

/**
 * 눈으로 먼저 시작하는 사람에게 보여 주는 대화 도구 셋(결정 0020). 칸마다 그 도구가 실제로 보여 주는 것을 그린다:
 * 요청 카드는 큰 글자 카드 그 자체, 나와 대화하는 법은 내 프로필로 만든 실제 부탁, 가기 전에 준비는 준비가 있는 곳.
 * 이름은 한 줄. 설명은 화면 읽기 프로그램에만 읽힌다(그림이 대신 보여 준다).
 * `links`: 시작점 화면에서는 각 도구로 가고, 질문 중(수어·글 먼저)에는 그림으로만 보인다(질문을 끝내는 길은 따로 있다).
 */
export function EyesTools({ links = false, label }: { links?: boolean; label: string }) {
  const t = useTogether();
  const asks = t.lines.filter((l) => l.on).slice(0, 2);
  const tools: Tool[] = [
    {
      id: 'card', to: '/cards', tone: 'peach', name: '요청 카드', what: '상대에게 바로 보여 주는 큰 글자 카드', wide: true,
      pic: <span className={css.card}>천천히<br />말해 주세요</span>,
    },
    {
      id: 'together', to: '/cards/together', tone: 'lilac', name: '나와 대화하는 법', what: '가족과 동료에게 부탁을 링크로 보내는 카드',
      pic: <span className={css.asks}>{asks.map((l) => <span key={l.id}>{l.text}</span>)}</span>,
    },
    {
      id: 'place', to: '/cards/place', tone: 'sky', name: '가기 전에 준비', what: '병원, 은행, 관공서에서 할 일과 보여 줄 말',
      pic: <span className={css.places}>{PLACES.slice(0, 4).map((p) => <span key={p.id}>{p.label}</span>)}</span>,
    },
  ];
  return (
    <ul className={css.grid} aria-label={label}>
      {tools.map((x) => {
        const body = (
          <>
            <span className={css.pic} aria-hidden>{x.pic}</span>
            <span className={css.name}>{x.name}</span>
            <span className="visually-hidden">: {x.what}</span>
          </>
        );
        return (
          <li key={x.id} className={x.wide ? css.wide : undefined}>
            {links
              ? <Link to={x.to} className={`${css.tool} sq`} data-tone={x.tone} data-link viewTransition>{body}</Link>
              : <div className={`${css.tool} sq`} data-tone={x.tone}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

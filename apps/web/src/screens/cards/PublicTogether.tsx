import { useParams } from 'react-router';
import { Check } from '@phosphor-icons/react';
import { Logo } from '../../components/Logo';
import { togetherTitle, useTogether } from '../../components/cards/useTogether';
import { useNoIndex } from '../../components/ui/useNoIndex';
import css from './PublicTogether.module.css';

/** /t/:token — 받는 사람이 보는 함께 카드(v6 Framed Sheet). 로그인·앱 크롬 없이 깨끗한 흰 시트 한 장으로 읽는다. */
export function PublicTogether() {
  const { token } = useParams();
  const t = useTogether();
  const ok = token === t.token || token === 'demo';
  useNoIndex(ok ? togetherTitle(t.name) : '열 수 없는 링크');
  const lines = t.lines.filter((l) => l.on);

  if (!ok) {
    return (
      <div className={css.shell}>
        <main className={css.sheet}>
          <div className={css.missing}>
            <h1>이 링크는 열 수 없어요</h1>
            <p>보낸 사람이 새 링크로 바꿨을 수 있어요. 보낸 분께 새 링크를 부탁해 주세요.</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={css.shell}>
      <main className={css.sheet}>
        <div className={css.inner}>
          <header className={css.head}>
            <p className={css.from}>{t.name ? `${t.name} 님이 보낸 카드예요` : '대화를 부탁하는 카드예요'}</p>
            <h1 className={css.title}>{t.name ? <>{t.name} 님과<br />대화하는 법</> : <>나와<br />대화하는 법</>}</h1>
            <p className={css.lead}>이렇게 해 주시면 대화가 훨씬 편해요. 읽어 주셔서 고마워요.</p>
          </header>

          <ol className={css.lines}>
            {lines.map((l) => (
              <li key={l.id}>
                <span className={css.tick} aria-hidden><Check size={16} weight="bold" /></span>
                <p>{l.text}</p>
              </li>
            ))}
          </ol>

          <footer className={css.foot}>
            <Logo height={18} />
            <p>립랩에서 만든 카드예요. 로그인 없이 보고, 검색에는 나오지 않아요.</p>
          </footer>
        </div>
      </main>
    </div>
  );
}

import { useParams } from 'react-router';
import { m as motion } from 'motion/react';
import { Doka } from '../../components/Doka';
import { Logo } from '../../components/Logo';
import { EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { togetherTitle, useTogether } from '../../components/cards/useTogether';
import { useNoIndex } from '../../components/ui/useNoIndex';
import css from './PublicTogether.module.css';

/** /t/:token — what a family member or colleague sees. No app chrome, no login, nothing to sign up for. */
export function PublicTogether() {
  const { token } = useParams();
  const t = useTogether();
  const calm = useCalm();
  const ok = token === t.token || token === 'demo';
  useNoIndex(ok ? togetherTitle(t.name) : '열 수 없는 링크');
  const lines = t.lines.filter((l) => l.on);

  if (!ok) {
    return (
      <main className={css.missing}>
        <Doka state="retry" size={96} />
        <h1>이 링크는 열 수 없어요</h1>
        <p>보낸 사람이 새 링크로 바꿨을 수 있어요. 보낸 분께 새 링크를 부탁해 주세요.</p>
      </main>
    );
  }

  return (
    <main className={css.page}>
      <div className={css.inner}>
        <header className={css.head}>
          <p className={css.from}>{t.name ? `${t.name} 님이 보낸 카드예요` : '대화를 부탁하는 카드예요'}</p>
          <h1 className={css.title}>{t.name ? <>{t.name} 님과<br />대화하는 법</> : <>나와<br />대화하는 법</>}</h1>
          <p className={css.lead}>이렇게 해 주시면 대화가 훨씬 편해요. 읽어 주셔서 고마워요.</p>
        </header>

        <ol className={css.lines}>
          {lines.map((l, i) => (
            <motion.li
              key={l.id}
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: calm ? 0 : 0.1 + i * 0.06, duration: calm ? 0.2 : 0.5, ease: EASE_OUT }}
            >
              <span className={`${css.num} mono`} aria-hidden>{String(i + 1).padStart(2, '0')}</span>
              <p>{l.text}</p>
            </motion.li>
          ))}
        </ol>

        <footer className={css.foot}>
          <Logo height={18} />
          <p>소리를 눈으로 보며 연습하는 립랩에서 만든 카드예요. 로그인 없이 볼 수 있고, 검색에는 나오지 않아요.</p>
        </footer>
      </div>
    </main>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { motion, useReducedMotion } from 'motion/react';
import { CaretLeft } from '@phosphor-icons/react';
import css from './page.module.css';

type Props = {
  title: ReactNode;
  sub?: ReactNode;
  back?: { to: string; label: string };
  aside?: ReactNode;
  /** small mono code before the title, e.g. "L3" — an identifier, not a label */
  code?: string;
};

export function PageHead({ title, sub, back, aside, code }: Props) {
  const reduce = useReducedMotion();
  return (
    <motion.header
      className={css.head}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      {back && (
        <Link to={back.to} className={css.back} viewTransition>
          <CaretLeft size={18} weight="bold" aria-hidden />{back.label}
        </Link>
      )}
      <div className={css.titleRow}>
        <h1 className={css.title}>{code && <span className={`${css.code} mono`}>{code}</span>}{title}</h1>
        {aside && <div className={css.aside}>{aside}</div>}
      </div>
      {sub && <p className={css.sub}>{sub}</p>}
    </motion.header>
  );
}

export const enter = (i: number, reduce: boolean | null) =>
  reduce ? {} : {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: 0.05 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
  };

import { m as motion } from 'motion/react';
import { ArrowUpRight } from '@phosphor-icons/react';
import { PageHead } from '../../components/ui/PageHead';
import { enter, useCalm } from '../../components/ui/useCalm';
import m from './me.module.css';
import css from './Licenses.module.css';

/** What the app ships that someone else made, with its licence. Kept by hand: add a line when a dependency ships. */
const ITEMS = [
  { name: 'Fluent Emoji', by: 'Microsoft', lic: 'MIT', use: '3D 아이콘', href: '/f3d/LICENSE.txt' },
  { name: 'Pretendard', by: '길형진', lic: 'SIL OFL 1.1', use: '글꼴', href: 'https://github.com/orioncactus/pretendard/blob/main/LICENSE' },
  { name: 'Geist Mono', by: 'Vercel', lic: 'SIL OFL 1.1', use: '숫자 글꼴', href: 'https://github.com/vercel/geist-font/blob/main/LICENSE.TXT' },
  { name: 'Phosphor Icons', by: 'Phosphor', lic: 'MIT', use: '선 아이콘', href: 'https://github.com/phosphor-icons/react/blob/master/LICENSE' },
  { name: 'React, React Router', by: 'Meta, Remix', lic: 'MIT', use: '화면', href: 'https://github.com/facebook/react/blob/main/LICENSE' },
  { name: 'Motion', by: 'Motion Division', lic: 'MIT', use: '움직임', href: 'https://github.com/motiondivision/motion/blob/main/LICENSE.md' },
  { name: 'three.js', by: 'three.js authors', lic: 'MIT', use: '3D 얼굴', href: 'https://github.com/mrdoob/three.js/blob/dev/LICENSE' },
  { name: 'MediaPipe Tasks Vision', by: 'Google', lic: 'Apache-2.0', use: '입모양 거울의 얼굴 찾기(기기 안에서만)', href: 'https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE' },
  { name: 'Capacitor', by: 'Ionic', lic: 'MIT', use: '앱 포장', href: 'https://github.com/ionic-team/capacitor/blob/main/LICENSE' },
  { name: 'uqr', by: 'unjs', lic: 'MIT', use: 'QR 코드', href: 'https://github.com/unjs/uqr/blob/main/LICENSE' },
] as const;

/** 오픈소스 고지(결정 0020): 한 줄에 굵은 이름, 오른쪽에 쓰임·만든 곳 값과 라이선스. PC 두 칸. */
export function Licenses() {
  const calm = useCalm();
  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="오픈소스 고지" />
      <p className={m.lead}>이 앱에 들어 있는 다른 사람의 작업과 그 라이선스예요.</p>
      <motion.ul className={css.list} {...enter(1, calm)}>
        {ITEMS.map((x) => (
          <li key={x.name}>
            <a href={x.href} target="_blank" rel="noreferrer" className={css.item}>
              <span className={css.name}><b>{x.name}</b><span className={css.use}><span className="visually-hidden">, </span>{x.use} · {x.by}</span></span>
              <span className={css.lic}>{x.lic}</span>
              <ArrowUpRight size={18} weight="bold" aria-hidden className={css.out} />
            </a>
          </li>
        ))}
      </motion.ul>
    </div>
  );
}

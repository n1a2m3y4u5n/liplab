import { lazy, Suspense, useState } from 'react';
import type { Track } from '@liplab/avatar-motion';
import { Toggle } from '../ui/Toggle';
import type { LipClock } from './clock';
import css from './DevHead.module.css';

/**
 * DEV ONLY: the same track on the 3D dev stand-in head (lab/avatar Stage, three.js), next to the 2D mouth. The head GLB
 * is served by the Vite dev server only and never ships; in a production build `import.meta.env.DEV` is false, so this
 * lazy import and three.js are removed from the bundle entirely.
 */
const Head = import.meta.env.DEV ? lazy(() => import('./DevHeadStage')) : null;

export function DevHeadToggle({ clock, track }: { clock: LipClock; track: Track }) {
  const [on, setOn] = useState(false);
  if (!Head) return null;
  return (
    <div className={css.dev}>
      <Toggle checked={on} onChange={setOn} label="개발용 3D 머리로 같이 보기" hint="개발 서버에서만 보여요. 배포 빌드에는 들어가지 않아요." />
      {on && (
        <Suspense fallback={<p className={css.note}>3D 머리를 불러오는 중이에요…</p>}>
          <Head clock={clock} track={track} />
        </Suspense>
      )}
    </div>
  );
}

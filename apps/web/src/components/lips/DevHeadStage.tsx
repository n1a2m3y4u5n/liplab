import { useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from '@liplab/avatar-motion';
import { Stage } from '../../screens/lab/avatar/Stage';
import { Player } from '../../screens/lab/avatar/player';
import { HEADS, loadDevModel } from '../../screens/lab/avatar/model';
import { emptyStats, type StageStatus } from '../../screens/lab/avatar/stats';
import { useCalm } from '../ui/useCalm';
import type { LipClock } from './clock';
import css from './DevHead.module.css';

/** DEV ONLY (see DevHead.tsx): the lab's 3D stage driven by the 2D viewer's clock, so both show the same frame. */
export default function DevHeadStage({ clock, track }: { clock: LipClock; track: Track }) {
  const calm = useCalm();
  const [player] = useState(() => new Player(track));
  const model = useMemo(() => loadDevModel(), []);
  const stats = useRef(emptyStats());
  const [status, setStatus] = useState<StageStatus>({ kind: 'loading' });
  useEffect(() => {
    let live = true;
    model.then((r) => live && !r.ok && setStatus({ kind: r.reason }));
    return () => {
      live = false;
    };
  }, [model]);
  useEffect(() => {
    player.setTrack(track);
  }, [player, track]);
  useEffect(() => clock.subscribe((t) => player.seek(Math.min(t, track.duration))), [clock, player, track]);
  useEffect(() => () => player.dispose(), [player]);
  const missing = status.kind === 'missing' || status.kind === 'offline' || status.kind === 'nowebgl';
  return (
    <div className={css.head}>
      {!missing && <Stage player={player} model={model} rig={HEADS.cc.rig} camera="mouth" calm={calm} stats={stats} onStatus={setStatus} />}
      <p className={css.status}>
        {status.kind === 'ready' ? '개발용 머리 · 배포 안 함' : missing ? '개발용 머리 파일이 없어요 (/dev-model)' : status.kind === 'error' ? status.message : '불러오는 중…'}
      </p>
    </div>
  );
}

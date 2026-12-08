import { useId, useImperativeHandle, useRef, type Ref } from 'react';
import { CX, CY, FRONT_STATIC, FRONT_VIEW, SIDE_REST_X, SIDE_VIEW, front, side, type MouthParams } from '../../lips/geometry';
import css from './Face.module.css';

/** Imperative handle: draw a new frame without a React render (the clock calls this every animation frame). */
export type FaceHandle = { draw: (p: MouthParams) => void };

const vb = (v: { x: number; y: number; w: number; h: number }) => `${v.x} ${v.y} ${v.w} ${v.h}`;
const set = (el: Element | null, name: string, value: string) => {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
};

type FrontProps = {
  /** what to draw on the first render (and for still pictures) */
  params: MouthParams;
  /** a start posture drawn as a dashed outline (ㅠ starts from ㅣ) */
  ghost?: MouthParams;
  /** accessible name; omit for decorative copies (aria-hidden) */
  label?: string;
  handle?: Ref<FaceHandle>;
  /** 'icon' trims the frame to the mouth and thins nothing out but the skin lines */
  crop?: 'face' | 'icon';
};

/**
 * Front view of the lower face, drawn from engine parameters: jaw drop (chin and lower teeth move), lip opening, corner
 * width, rounding, the sealed seam during ㅁㅂㅍ, teeth, and the tongue tip on ㄷㄴㄹ. Line drawing on paper, the lips
 * the one warm tint. Everything that moves is a path whose `d` the handle rewrites.
 */
export function MouthFront({ params, ghost, label, handle, crop = 'face' }: FrontProps) {
  const g = front(params);
  const gh = ghost ? front(ghost) : null;
  const clip = `lc${useId().replace(/:/g, '')}`;
  const r = {
    head: useRef<SVGGElement>(null),
    face: useRef<SVGPathElement>(null),
    folds: useRef<SVGPathElement>(null),
    philtrum: useRef<SVGPathElement>(null),
    sulcus: useRef<SVGPathElement>(null),
    chin: useRef<SVGPathElement>(null),
    lips: useRef<SVGPathElement>(null),
    upper: useRef<SVGPathElement>(null),
    line: useRef<SVGPathElement>(null),
    cavity: useRef<SVGPathElement>(null),
    clipPath: useRef<SVGPathElement>(null),
    inner: useRef<SVGPathElement>(null),
    tongue: useRef<SVGPathElement>(null),
    lowerTeeth: useRef<SVGGElement>(null),
    seam: useRef<SVGPathElement>(null),
    open: useRef<SVGGElement>(null),
  };
  useImperativeHandle(handle, () => ({
    draw(p: MouthParams) {
      const n = front(p);
      set(r.head.current, 'transform', n.head);
      set(r.face.current, 'd', n.paths.face);
      set(r.folds.current, 'd', n.paths.folds);
      set(r.philtrum.current, 'd', n.paths.philtrum);
      set(r.sulcus.current, 'd', n.paths.sulcus);
      set(r.chin.current, 'd', n.paths.chin);
      set(r.lips.current, 'd', n.paths.lips);
      set(r.upper.current, 'd', n.paths.upperLip);
      set(r.line.current, 'd', n.paths.lips);
      set(r.cavity.current, 'd', n.paths.cavity);
      set(r.clipPath.current, 'd', n.paths.cavity);
      set(r.inner.current, 'd', n.paths.cavity);
      set(r.tongue.current, 'd', n.paths.tongue);
      set(r.lowerTeeth.current, 'transform', n.lowerTeethShift);
      set(r.seam.current, 'd', n.paths.seam);
      set(r.seam.current, 'opacity', n.seal.toFixed(2));
      set(r.open.current, 'opacity', (1 - n.seal).toFixed(2));
    },
  }));

  const view = crop === 'icon' ? `${CX - 66} ${CY - 34} 132 72` : vb(FRONT_VIEW);
  return (
    <svg
      viewBox={view}
      className={css.svg}
      data-crop={crop}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <defs>
        <clipPath id={clip}>
          <path ref={r.clipPath} d={g.paths.cavity} />
        </clipPath>
      </defs>
      <g ref={r.head} transform={g.head}>
        {crop === 'face' && (
          <>
            <path ref={r.face} className={css.plane} d={g.paths.face} />
            <path className={css.skin} d={FRONT_STATIC.nose} />
            <path ref={r.folds} className={css.fold} d={g.paths.folds} />
            <path ref={r.philtrum} className={css.philtrum} d={g.paths.philtrum} />
            <path ref={r.sulcus} className={css.crease} d={g.paths.sulcus} />
            <path ref={r.chin} className={css.skin} d={g.paths.chin} />
          </>
        )}
        {gh && <path className={css.ghost} d={gh.paths.lips} />}
        <path ref={r.lips} className={css.lips} d={g.paths.lips} />
        <path ref={r.upper} className={css.upper} d={g.paths.upperLip} />
        <g ref={r.open} opacity={(1 - g.seal).toFixed(2)}>
          <path ref={r.cavity} className={css.cavity} d={g.paths.cavity} />
          <g clipPath={`url(#${clip})`}>
            <path ref={r.tongue} className={css.tongue} d={g.paths.tongue} />
            <g ref={r.lowerTeeth} transform={g.lowerTeethShift}>
              <path className={css.teeth} d={FRONT_STATIC.lowerTeeth} />
              <path className={css.teethGap} d={FRONT_STATIC.lowerGaps} />
            </g>
            <path className={css.teeth} d={FRONT_STATIC.upperTeeth} />
            <path className={css.teethGap} d={FRONT_STATIC.upperGaps} />
          </g>
          <path ref={r.inner} className={css.inner} d={g.paths.cavity} />
        </g>
        <path ref={r.line} className={css.lipLine} d={g.paths.lips} />
        <path ref={r.seam} className={css.seam} d={g.paths.seam} opacity={g.seal.toFixed(2)} />
      </g>
    </svg>
  );
}

type SideProps = { params: MouthParams; measure?: boolean; label?: string; handle?: Ref<FaceHandle> };

/** Side view: how far the lips come forward past where they rest (the dashed line), and the jaw. */
export function MouthSide({ params, measure = true, label, handle }: SideProps) {
  const g = side(params);
  const r = {
    head: useRef<SVGGElement>(null),
    face: useRef<SVGPathElement>(null),
    profile: useRef<SVGPathElement>(null),
    lipU: useRef<SVGPathElement>(null),
    lipL: useRef<SVGPathElement>(null),
    cavity: useRef<SVGPathElement>(null),
  };
  useImperativeHandle(handle, () => ({
    draw(p: MouthParams) {
      const n = side(p);
      set(r.head.current, 'transform', n.head);
      set(r.face.current, 'd', n.paths.face);
      set(r.profile.current, 'd', n.paths.profile);
      set(r.lipU.current, 'd', n.paths.lipU);
      set(r.lipL.current, 'd', n.paths.lipL);
      set(r.cavity.current, 'd', n.paths.cavity);
    },
  }));
  return (
    <svg viewBox={vb(SIDE_VIEW)} className={css.svg} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      {measure && (
        <g className={css.ruler} aria-hidden>
          <path d={`M${SIDE_REST_X} ${CY - 24}V${CY + 24}`} className={css.rest} />
        </g>
      )}
      <g ref={r.head} transform={g.head}>
        <path ref={r.face} className={css.sidePlane} d={g.paths.face} />
        <path ref={r.cavity} className={css.cavity} d={g.paths.cavity} />
        <path ref={r.lipU} className={css.lipsFill} d={g.paths.lipU} />
        <path ref={r.lipL} className={css.lipsFill} d={g.paths.lipL} />
        <path ref={r.profile} className={css.profile} d={g.paths.profile} />
      </g>
    </svg>
  );
}

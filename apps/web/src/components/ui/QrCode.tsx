import { useMemo } from 'react';
import { encode, QrCodeDataType } from 'uqr';
import { squirclePath } from '../../lib/shape';
import css from './QrCode.module.css';

type Props = { value: string; size?: number; label: string };

/**
 * QR drawn as our own SVG: data modules are small rounded squares, the three finder eyes are
 * squircles (DOKA's body shape). Always dark-on-light so every scanner reads it, in dark mode too.
 */
export function QrCode({ value, size = 184, label }: Props) {
  const qr = useMemo(() => encode(value, { ecc: 'M', border: 0 }), [value]);
  const n = qr.size;
  const q = 3; // quiet zone in modules
  const dim = n + q * 2;

  const modules = useMemo(() => {
    const out: string[] = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!qr.data[y][x] || qr.types[y][x] === QrCodeDataType.Position) continue;
        const px = x + q + 0.08;
        const py = y + q + 0.08;
        // rounded square 0.84 wide, r 0.3 (one path, fast to render)
        out.push(`M${px + 0.3} ${py}h0.24a0.3 0.3 0 0 1 0.3 0.3v0.24a0.3 0.3 0 0 1 -0.3 0.3h-0.24a0.3 0.3 0 0 1 -0.3 -0.3v-0.24a0.3 0.3 0 0 1 0.3 -0.3z`);
      }
    }
    return out.join('');
  }, [qr, n]);

  const eyes = [
    [q, q],
    [q + n - 7, q],
    [q, q + n - 7],
  ].map(([x, y]) => ({
    outer: squirclePath(x + 3.5, y + 3.5, 3.5, 3.5, 4.2, 64),
    hole: squirclePath(x + 3.5, y + 3.5, 2.5, 2.5, 4.2, 64),
    pupil: squirclePath(x + 3.5, y + 3.5, 1.5, 1.5, 4.2, 48),
  }));

  return (
    <svg className={`${css.qr} sq`} viewBox={`0 0 ${dim} ${dim}`} width={size} height={size} role="img" aria-label={label} shapeRendering="geometricPrecision">
      <rect width={dim} height={dim} rx={dim * 0.08} className={css.plate} />
      <path d={modules} className={css.ink} />
      {eyes.map((e, i) => (
        <g key={i} className={css.ink}>
          <path d={`${e.outer}${e.hole}`} fillRule="evenodd" />
          <path d={e.pupil} />
        </g>
      ))}
    </svg>
  );
}

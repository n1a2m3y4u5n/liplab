import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Largest font size (px) at which `content` fits inside `box` without overflow.
 * Writes it to `--fit` on the content element; returns it for readouts.
 * Binary search on real layout, re-run on resize and once fonts are ready.
 */
export function useFit(
  box: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  key: unknown,
  { min = 20, max = 360 }: { min?: number; max?: number } = {},
): number | null {
  const [size, setSize] = useState<number | null>(null);
  useLayoutEffect(() => {
    const b = box.current;
    const el = content.current;
    if (!b || !el) return;
    let raf = 0;
    const fit = () => {
      const W = b.clientWidth;
      const H = b.clientHeight;
      if (!W || !H) return;
      let lo = min;
      let hi = Math.max(min, Math.min(max, H));
      let best = lo;
      for (let k = 0; k < 16 && hi - lo > 0.5; k++) {
        const mid = (lo + hi) / 2;
        el.style.setProperty('--fit', `${mid}px`);
        if (el.scrollWidth <= W + 0.5 && el.scrollHeight <= H + 0.5) { best = mid; lo = mid; } else hi = mid;
      }
      best = Math.floor(best);
      el.style.setProperty('--fit', `${best}px`);
      setSize(best);
    };
    fit();
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    ro.observe(b);
    document.fonts?.ready.then(fit).catch(() => {});
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [box, content, key, min, max]);
  return size;
}

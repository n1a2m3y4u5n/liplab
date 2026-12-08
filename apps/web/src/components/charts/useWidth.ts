import { useEffect, useRef, useState } from 'react';

/** Width of an element, kept in sync with ResizeObserver. SVG charts draw at real pixels (crisp hairlines). */
export function useWidth<T extends HTMLElement = HTMLDivElement>(initial = 320, min = 120) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w] as const;
}

export const BAND_VAR = { low: 'var(--coral)', mid: 'var(--saffron)', high: 'var(--iris)' } as const;
export const BAND_INK = { low: 'var(--coral-ink)', mid: 'var(--saffron-ink)', high: 'var(--iris-ink)' } as const;
export const EASE = [0.22, 1, 0.36, 1] as const;
export const pct = (v: number) => Math.round(v * 100);

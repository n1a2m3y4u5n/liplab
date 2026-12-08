/** Seeded randomness for the simulator: everything comes from a seed, nothing from the clock or Math.random. */
import { hash, rng } from '../../apps/web/src/listen/rand';

export { hash, rng };

export type Rand = { u: () => number; normal: (sd?: number) => number; pick: <T>(xs: readonly T[]) => T; lognormal: (median: number, sdLog: number) => number };

export function rand(seed: number): Rand {
  const u = rng(seed);
  const normal = (sd = 1) => {
    const a = Math.max(1e-12, u());
    const b = u();
    return sd * Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
  };
  return {
    u,
    normal,
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(u() * xs.length)]!,
    lognormal: (median, sdLog) => median * Math.exp(normal(sdLog)),
  };
}

/** A fixed normal draw for a name (world item difficulties, learner × item quirks): same name → same number. */
export function hnorm(seed: number, name: string, sd = 1): number {
  return rand(hash(`${seed}:${name}`)).normal(sd);
}

export const sigmoid = (x: number) => (x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)));

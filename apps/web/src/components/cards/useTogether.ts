import { useMemo } from 'react';
import { useCards, linesFromProfile, type Side, type TogetherLine } from '../../state/cards';
import { useProfile } from '../../state/profile';
import { learner } from '../../data/mock';

export type TogetherView = {
  name: string;
  side: Side;
  lines: TogetherLine[];
  edited: boolean;
  token: string;
  tokenAt: string;
};

/** The effective together card: the user's edited lines, or lines generated live from the profile. */
export function useTogether(): TogetherView {
  const t = useCards((s) => s.together);
  const profile = useProfile((p) => p);
  return useMemo(
    () => ({
      name: t.name || learner.name,
      side: t.side,
      lines: t.lines ?? linesFromProfile(profile, t.side),
      edited: t.lines !== null,
      token: t.token,
      tokenAt: t.tokenAt,
    }),
    [t, profile],
  );
}

export const shareUrl = (token: string) => `${window.location.origin}/t/${token}`;

import { useMemo } from 'react';
import { useCards, linesFromProfile, type Side, type TogetherLine } from '../../state/cards';
import { useProfile } from '../../state/profile';

export type TogetherView = {
  /** what the user asked to be called; '' until they type one (never a sample name) */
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
      name: t.name,
      side: t.side,
      lines: t.lines ?? linesFromProfile(profile, t.side),
      edited: t.lines !== null,
      token: t.token,
      tokenAt: t.tokenAt,
    }),
    [t, profile],
  );
}

/** "지은 님과 대화하는 법", or "나와 대화하는 법" before a name is set. */
export const togetherTitle = (name: string) => (name ? `${name} 님과 대화하는 법` : '나와 대화하는 법');
export const shareUrl = (token: string) => `${window.location.origin}/t/${token}`;

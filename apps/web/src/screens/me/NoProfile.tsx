import { BandLadder } from '../../components/me/BandLadder';
import { ButtonLink } from '../../components/ui/Button';
import css from './NoProfile.module.css';

/**
 * No hearing profile yet (v4, no mascot): what the profile will hold, shown as the empty ruler it will fill, and the
 * one way to make it. Never a sample result.
 */
export function NoProfile({ headingId }: { headingId?: string }) {
  return (
    <section className={css.empty} aria-labelledby={headingId}>
      <h2 id={headingId} className={css.title}>아직 듣기 프로필이 없어요</h2>
      <p className={css.lead}>평소 어떻게 듣는지 3분이면 알려 줄 수 있어요. 앱이 연습 시작점과 함께 카드를 거기에 맞춰요.</p>
      <div className={css.preview} aria-hidden>
        <span className={css.previewLabel}>프로필을 만들면 여기에 연습 시작점이 표시돼요</span>
        <BandLadder band={null} />
      </div>
      <ButtonLink to="/welcome" variant="primary">내 프로필 3분 만들기</ButtonLink>
    </section>
  );
}

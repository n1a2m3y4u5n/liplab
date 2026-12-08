import { Doka } from '../Doka';
import { ButtonLink } from '../ui/Button';
import { BandLadder } from './BandLadder';
import css from './ProfileEmpty.module.css';

/**
 * No hearing profile yet — the same words on /me and /me/profile. Shows the empty ruler the profile
 * will fill (what will appear), never a sample result.
 */
export function ProfileEmpty({ headingId, level = 2 }: { headingId?: string; level?: 2 | 3 }) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <div className={css.empty}>
      <Doka state="watching" size={64} />
      <H id={headingId} className={css.title}>아직 듣기 프로필이 없어요</H>
      <p className={css.lead}>평소 어떻게 듣는지 3분이면 알려 줄 수 있어요. 앱이 연습 시작점과 함께 카드를 거기에 맞춰요.</p>
      <div className={css.preview} aria-hidden>
        <span className={css.previewLabel}>프로필을 만들면 여기에 연습 시작점이 표시돼요</span>
        <BandLadder band={null} />
      </div>
      <ButtonLink to="/welcome" variant="primary">내 프로필 3분 만들기</ButtonLink>
    </div>
  );
}

import { BandLadder } from '../../components/me/BandLadder';
import { ButtonLink } from '../../components/ui/Button';
import css from './NoProfile.module.css';

/**
 * 듣기 프로필이 아직 없을 때(결정 0020, 마스코트 없음): 보라 회색 면 하나에 큰 제목, 프로필이 채울 빈 눈금자, 만드는 길 하나.
 * PC는 두 칸(왼쪽 말과 단추, 오른쪽 빈 눈금자). 예시 결과는 절대 보여 주지 않는다.
 */
export function NoProfile({ headingId }: { headingId?: string }) {
  return (
    <section className={css.empty} aria-labelledby={headingId}>
      <div className={css.text}>
        <h2 id={headingId} className={css.title}>아직 듣기 프로필이 없어요</h2>
        <p className={css.lead}>평소 어떻게 듣는지 3분이면 알려 줄 수 있어요. 앱이 연습 시작점과 함께 카드를 거기에 맞춰요.</p>
        <ButtonLink to="/welcome" variant="primary">내 프로필 3분 만들기</ButtonLink>
      </div>
      <div className={css.preview} aria-hidden>
        <BandLadder band={null} />
        <span className={css.previewLabel}>프로필을 만들면 여기에 연습 시작점이 표시돼요</span>
      </div>
    </section>
  );
}

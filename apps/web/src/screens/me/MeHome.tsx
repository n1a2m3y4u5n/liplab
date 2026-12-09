import { useMemo } from 'react';
import { Link } from 'react-router';
import { CaretRight } from '../../components/icons/lite';
import { useRecords } from '../../components/records/useRecords';
import { KpiStrip } from '../../components/ui/KpiStrip';
import { Line, Lines } from '../../components/ui/Lines';
import { Panel } from '../../components/ui/Panel';
import { Segmented } from '../../components/ui/Segmented';
import { SheetHead } from '../../components/ui/SheetHead';
import { Toggle } from '../../components/ui/Toggle';
import { PHONEMES } from '../../data/phonemes';
import { familiarPairs, optionsSpan, pairMastery } from '../../learn/pairs';
import { pctOf } from '../../lib/stats';
import { useAuth } from '../../state/auth';
import { useProfile } from '../../state/profile';
import { settingsStore, useSettings, type Settings } from '../../state/settings';
import { linkCountsFor, sharingStore } from '../../state/sharing';
import { useSyncStatus } from '../../state/sync';
import { daysSince, profileTags } from './data';
import { useMe, useVoiceSessions } from './meStore';
import css from './MeHome.module.css';

const SCALES: Settings['textScale'][] = [1, 1.125, 1.25, 1.5];
const CHECK_CYCLE = 28;

/**
 * 설정(v6, 결정 0024 — settings-with-usage 패턴):
 * 기록은 독립 탭(/records)으로 승격되었고, 여기서는 내 청력 프로필·즉시 보기 조절(글자 크기·고대비·큰 버튼·간단한 화면)
 * 그리고 듣기와 소리 / 연결과 계정 2열 설정을 깔끔하게 관리한다.
 */
export function MeHome() {
  const rec = useRecords();
  const p = useProfile((s) => s);
  const s = useSettings((x) => x);
  const me = useMe((x) => x);
  const voices = useVoiceSessions();
  const { signedIn, learnerId } = useAuth();
  const sync = useSyncStatus();
  sharingStore.use((x) => x.counts);
  const links = linkCountsFor(learnerId);

  const name = p.label?.trim() || '나';
  const tags = profileTags(p);
  const t = rec.totals;
  const total = PHONEMES.length;
  const wk = rec.cal.weeks[rec.cal.weeks.length - 1]!;
  const first = pctOf(t.firstCorrect, t.items);
  const pairs = useMemo(() => familiarPairs(pairMastery(rec.sessions)), [rec.sessions]);
  const span = useMemo(() => optionsSpan(rec.sessions), [rec.sessions]);
  const grew = span !== null && span.to > span.from;

  const checkDays = p.check.doneAt ? daysSince(p.check.doneAt) : null;
  const checkValue =
    checkDays === null
      ? '아직 안 했어요'
      : checkDays >= CHECK_CYCLE
        ? '다시 해 볼 때'
        : checkDays === 0
          ? '오늘'
          : `${checkDays}일 전`;
  const voiceValue = voices.length ? `가족 ${voices.length}명` : me.invites.length ? `초대 ${me.invites.length}명` : '초대하기';
  const linkValue = !signedIn
    ? '가입하면 써요'
    : !links
      ? undefined
      : links.pending
        ? `요청 ${links.pending}건`
        : links.active
          ? `${links.active}명과 연결`
          : '연결 없음';
  const syncValue = !signedIn ? '이 기기에만' : sync.pending ? `${sync.pending}개 대기` : '백업됨';

  return (
    <div className={`${css.page} hub`}>
      <SheetHead
        title="설정"
        summary="청력 프로필, 화면 보기, 선생님 연결과 계정을 관리해요."
      />

      {/* 상단 프로필 + 지금까지 요약 스트립 */}
      <div className={css.topStrip}>
        <Link to={p.onboarded ? '/me/profile' : '/welcome'} className={css.whoCard} viewTransition>
          <span className={css.avatar} aria-hidden="true">{name[0] ?? '나'}</span>
          <div className={css.whoText}>
            <b className={css.whoName}>{name}</b>
            <span className={css.whoMeta}>
              {p.onboarded ? (tags.length ? tags.join(', ') : '듣기 프로필 설정됨') : '듣기 프로필 3분 만들기'}
            </span>
          </div>
          <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
        </Link>

        <KpiStrip
          label="지금까지 연습"
          items={[
            {
              key: 'map',
              label: '내 소리 지도',
              value: `${t.familiar}`,
              unit: `/${total}`,
              lead: true,
              to: '/records/map',
            },
            {
              key: 'days',
              label: '연습한 날',
              value: t.days,
              unit: '일',
            },
            {
              key: 'pairs',
              label: '익숙한 짝',
              value: pairs,
              unit: '개',
            },
            grew
              ? {
                  key: 'span',
                  label: '고르는 보기 수',
                  value: <>{span!.from}→{span!.to}</>,
                  unit: '개',
                  ariaValue: `${span!.from}개에서 ${span!.to}`,
                }
              : {
                  key: 'min',
                  label: '연습 시간',
                  value: t.minutes,
                  unit: '분',
                },
          ]}
        />
        {first !== null && (
          <p className={css.firstLine}>
            처음에 바로 맞힘 <b className="num">{first}%</b>, 80% 안팎이면 알맞아요
          </p>
        )}
      </div>

      {/* 화면 보기 즉시 조절 패널 */}
      <Panel
        title="화면과 글자 바로 맞추기"
        titleId="me-quick-display"
        action={<Link to="/me/settings" className={css.headLink} viewTransition>소리·자막 자세히</Link>}
      >
        <div className={css.displayGrid}>
          <div className={css.sizeBox}>
            <span className={css.sizeLabel} aria-hidden="true">글자 크기</span>
            <Segmented<Settings['textScale']>
              label="글자 크기"
              value={s.textScale}
              onChange={(x) => settingsStore.set({ textScale: x })}
              options={SCALES.map((x, i) => ({
                value: x,
                aria: `글자 ${Math.round(x * 100)}%`,
                label: (
                  <span className={css.ga} style={{ ['--k' as string]: 0.92 + i * 0.22 }} aria-hidden="true">
                    가
                  </span>
                ),
              }))}
            />
          </div>

          <div className={css.toggles}>
            <Toggle
              label="고대비 화면"
              checked={s.contrast === 'high'}
              onChange={(on) => settingsStore.set({ contrast: on ? 'high' : 'normal' })}
            />
            <Toggle
              label="큰 버튼으로 보기"
              checked={s.bigButtons}
              onChange={(on) => settingsStore.set({ bigButtons: on })}
            />
            <Toggle
              label="움직임 줄이기"
              checked={s.motion === 'reduced'}
              onChange={(on) => settingsStore.set({ motion: on ? 'reduced' : 'system' })}
            />
          </div>
        </div>
      </Panel>

      {/* 하단 2열 설정 목록 */}
      <div className={css.cols}>
        <Panel title="듣기와 기록" titleId="me-see" flush>
          <div className={css.panelLines}>
            <Lines id="me-see-list">
              <Line
                to="/records"
                title="연습 기록"
                meta={<>이번 주 <span className="num">{wk.practiced}</span>일, <span className="num">{wk.minutes}</span>분</>}
              />
              <Line to="/me/family" title="가족 목소리로 연습" meta={voiceValue} />
              <Line to="/me/audiogram" title="내 청력도" meta={p.audiogram ? '입력됨' : '선택 입력'} />
              <Line to="/check/0" title={checkDays === null ? '소리 체크 하기' : '소리 체크 다시 하기'} meta={checkValue} />
              <Line to="/me/settings" title="글씨 크기·화면·소리" />
            </Lines>
          </div>
        </Panel>

        <Panel title="연결과 계정" titleId="me-app" flush>
          <div className={css.panelLines}>
            <Lines id="me-app-list">
              <Line to="/me/links" title="선생님·보호자 연결" meta={linkValue} />
              <Line to="/me/account" title="가입·기록 옮기기" meta={syncValue} />
              <Line to="/me/plan" title="요금" meta="지금은 무료" />
              <Line to="/me/privacy" title="내 기록 받기·지우기" />
              <Line to="/me/licenses" title="만든 데 쓴 프로그램" />
            </Lines>
          </div>
        </Panel>
      </div>
    </div>
  );
}

import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Segmented } from '../../components/ui/Segmented';
import { useLabData } from '../../components/lab/store';
import { Prepare } from './Prepare';
import { Test } from './Test';
import { Results } from './Results';
import css from './ListenTest.module.css';

type Mode = 'prep' | 'test' | 'result';
const MODES: { value: Mode; label: string }[] = [
  { value: 'prep', label: '준비' },
  { value: 'test', label: '검사' },
  { value: 'result', label: '결과' },
];

/** 합성 음성과 사람 녹음 중 무엇이 필요한지 가리는 연구 도구. 청력검사가 아니에요. */
export function ListenTest() {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get('m');
  const mode: Mode = raw === 'test' || raw === 'result' ? raw : 'prep';
  const data = useLabData();
  const [immersive, setImmersive] = useState(false);
  const go = useCallback((m: Mode) => setSp(m === 'prep' ? {} : { m }, { replace: true }), [setSp]);
  const onImmersive = useCallback((on: boolean) => setImmersive(on), []);

  const hideChrome = mode === 'test' && immersive;

  return (
    <div className={css.page} data-immersive={hideChrome || undefined}>
      {!hideChrome && (
        <header className={css.head}>
          <div className={css.titleRow}>
            <h1 className={css.title}>듣기 확인 키트</h1>
            <p className={css.lead}>합성 음성으로 충분한 소리와 사람 목소리로 다시 녹음해야 할 소리를 가려내는 연구용 도구예요. 청력검사가 아니에요.</p>
          </div>
          <div className={css.switch}>
            <Segmented<Mode> label="화면 바꾸기" size="lg" value={mode} options={MODES} onChange={go} />
          </div>
        </header>
      )}
      <div className={css.body} data-mode={mode} role="main">
        {data.error && mode !== 'test' && (
          <p className={css.err} role="alert">이 브라우저에서는 녹음과 결과를 저장할 수 없어요. 시크릿 창이면 일반 창에서 열어 주세요.</p>
        )}
        {mode === 'prep' && <Prepare data={data} goTest={() => go('test')} />}
        {mode === 'test' && <Test data={data} onImmersive={onImmersive} goPrepare={() => go('prep')} goResults={() => go('result')} />}
        {mode === 'result' && <Results data={data} goTest={() => go('test')} />}
      </div>
    </div>
  );
}

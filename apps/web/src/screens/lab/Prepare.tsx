import { useId, useMemo, useRef, useState } from 'react';
import { Check, Minus, UploadSimple, ArrowRight } from '@phosphor-icons/react';
import { Segmented } from '../../components/ui/Segmented';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { Button } from '../../components/ui/Button';
import { RecordPanel } from '../../components/lab/RecordPanel';
import { ALL_SYLLABLES, SETS, setSyllables, voicesFor, VOICE_LABEL } from '../../components/lab/sets';
import { putRec, recKey, settingsStore, useLabSettings, type LabData } from '../../components/lab/store';
import { buildItems, REPS, speakerLabel } from '../../components/lab/plan';
import { blobToClean } from '../../components/lab/audioProc';
import css from './Prepare.module.css';

type Props = { data: LabData; goTest: () => void };

export function Prepare({ data, goTest }: Props) {
  const s = useLabSettings();
  const { recs } = data;
  const speaker = s.speakers.find((x) => x.id === s.activeSpeaker) ?? s.speakers[0];
  const mine = useMemo(() => new Map(recs.filter((r) => r.speaker === speaker.id).map((r) => [r.syllable, r])), [recs, speaker.id]);
  const [syl, setSyl] = useState<string>(() => ALL_SYLLABLES.find((x) => !mine.has(x)) ?? ALL_SYLLABLES[0]);
  const [report, setReport] = useState<{ ok: string[]; bad: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameId = useId();

  const items = useMemo(() => buildItems(s, recs), [s, recs]);
  const nA = items.filter((i) => i.source === 'A').length;
  const nB = items.length - nA;
  const hasBoth = nA > 0 && nB > 0;

  const nextMissing = () => {
    const order = [...ALL_SYLLABLES.slice(ALL_SYLLABLES.indexOf(syl) + 1), ...ALL_SYLLABLES.slice(0, ALL_SYLLABLES.indexOf(syl))];
    const nx = order.find((x) => !mine.has(x));
    if (nx) setSyl(nx);
  };

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const ok: string[] = [], bad: string[] = [];
    for (const f of Array.from(files)) {
      const base = f.name.normalize('NFC').replace(/\.(wav|m4a|webm|ogg|mp3|aac|opus)$/i, '').trim();
      if (!ALL_SYLLABLES.includes(base)) { bad.push(`${f.name} (이름이 글자와 달라요)`); continue; }
      try {
        const c = await blobToClean(f);
        if (!c) { bad.push(`${f.name} (소리가 거의 없어요)`); continue; }
        await putRec({ key: recKey(speaker.id, base), speaker: speaker.id, syllable: base, blob: c.wav, dur: c.dur, at: Date.now() });
        ok.push(base);
      } catch {
        bad.push(`${f.name} (읽지 못했어요)`);
      }
    }
    setReport({ ok, bad });
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const toggleSet = (id: string) => {
    const on = s.sets.includes(id);
    settingsStore.set({ sets: SETS.map((x) => x.id).filter((x) => (x === id ? !on : s.sets.includes(x))) });
  };

  const rename = (id: string, label: string) =>
    settingsStore.set({ speakers: s.speakers.map((x) => (x.id === id ? { ...x, label } : x)) as typeof s.speakers });

  const bHave = (id: string) => new Set(recs.filter((r) => r.speaker === id).map((r) => r.syllable));
  const testHave = bHave(s.testSpeaker);

  return (
    <div className={css.grid}>
      <section className={css.sets} aria-labelledby="h-sets">
        <h2 id="h-sets" className={css.h2}>검사에 넣을 묶음</h2>
        <p className={css.lead}>세 글자 중 하나를 고르는 문제가 돼요. 합성과 사람 녹음을 둘 다 가진 묶음만 비교할 수 있어요.</p>
        <ChoiceList<string>
          name="sets"
          legend="검사에 넣을 대립 묶음"
          multiple
          value={s.sets}
          onChange={toggleSet}
          choices={SETS.map((set) => {
            const sy = setSyllables(set);
            const a = sy.filter((x) => voicesFor(x).length).length;
            const b = sy.filter((x) => testHave.has(x)).length;
            return {
              value: set.id,
              label: `${set.label}  ${set.groups.map((g) => g.join('·')).join(', ')}`,
              hint: `합성 ${a}/${sy.length} · 사람 ${b}/${sy.length}`,
            };
          })}
        />
        <div className={css.pick}>
          <p className={css.pickLabel} id="lbl-testspk">검사에 쓸 사람 목소리</p>
          <Segmented
            label="검사에 쓸 사람 목소리"
            value={s.testSpeaker}
            options={s.speakers.map((x) => ({ value: x.id, label: x.label || '이름 없음' }))}
            onChange={(v) => settingsStore.set({ testSpeaker: v })}
          />
          <p className={css.small}>합성 음성은 이 목소리와 같은 성별을 먼저 골라요. 두 소스의 소리 크기는 재생할 때 맞춰요.</p>
        </div>
        <div className={css.summary} data-ok={hasBoth || undefined}>
          <p className={css.sumNum}><span className="mono">{items.length}</span>문제</p>
          <p className={`${css.sumSplit} mono`}>합성 {nA} · 사람 {nB} · 글자마다 {REPS}번</p>
          {!hasBoth && <p className={css.sumWarn}>{items.length ? '한쪽 소리만 있어요. 사람 녹음을 더 채우면 둘을 비교할 수 있어요.' : '고른 묶음에 소리가 아직 없어요.'}</p>}
          <Button block variant="ink" icon={<ArrowRight size={22} weight="bold" />} disabled={!items.length} onClick={goTest}>검사 화면으로</Button>
        </div>
      </section>

      <section className={css.rec} aria-labelledby="h-rec">
        <h2 id="h-rec" className={css.h2}>사람 녹음 (소스 B)</h2>
        <p className={css.lead}>글자를 고르고 한 번씩 또렷하게 말해요. 앞뒤 빈 소리는 자동으로 잘라요.</p>
        <div className={css.spk}>
          <Segmented
            label="녹음하는 사람"
            value={s.activeSpeaker}
            options={s.speakers.map((x) => ({ value: x.id, label: x.label || '이름 없음' }))}
            onChange={(v) => { settingsStore.set({ activeSpeaker: v }); setReport(null); }}
          />
          <div className={css.nameField}>
            <label htmlFor={nameId}>이름표</label>
            <input id={nameId} className={`${css.input} sq`} value={speaker.label} maxLength={8} onChange={(e) => rename(speaker.id, e.target.value)} placeholder="예: 남1" />
          </div>
          <p className={`${css.count} mono`}>{mine.size}/{ALL_SYLLABLES.length}</p>
        </div>

        <RecordPanel speaker={speaker} syllable={syl} existing={mine.get(syl)} onSaved={nextMissing} />

        <div className={css.tiles} role="group" aria-label="글자 고르기">
          {ALL_SYLLABLES.map((x) => {
            const r = mine.get(x);
            return (
              <button key={x} type="button" className={`${css.tile} sq`} data-on={x === syl || undefined} data-done={!!r || undefined} aria-pressed={x === syl} aria-label={`${x}, ${r ? '녹음 있음' : '녹음 없음'}`} onClick={() => setSyl(x)}>
                <span className={css.tg} lang="ko">{x}</span>
                <span className={css.tm} aria-hidden>{r ? <Check size={14} weight="bold" /> : <Minus size={14} />}</span>
              </button>
            );
          })}
        </div>

        <div className={css.import}>
          <input ref={fileRef} type="file" multiple accept="audio/*,.wav,.m4a,.webm,.ogg" className="visually-hidden" id="lab-import" aria-label="녹음 파일 고르기" tabIndex={-1} onChange={(e) => void importFiles(e.target.files)} />
          <Button variant="secondary" size="md" icon={<UploadSimple size={20} />} disabled={busy} onClick={() => fileRef.current?.click()}>
            파일로 가져오기
          </Button>
          <p className={css.small}>파일 이름이 글자와 같아야 해요. 예: <span className="mono">사.wav</span>, <span className="mono">빠.m4a</span>. 여러 개를 한꺼번에 골라도 돼요. {speaker.label} 목소리로 저장해요.</p>
          {report && (
            <div className={css.report} role="status">
              {report.ok.length > 0 && <p>가져왔어요: <span lang="ko">{report.ok.join(' ')}</span></p>}
              {report.bad.length > 0 && <ul>{report.bad.map((b) => <li key={b}>{b}</li>)}</ul>}
            </div>
          )}
        </div>
      </section>

      <section className={css.cov} aria-labelledby="h-cov">
        <h2 id="h-cov" className={css.h2}>준비 상태</h2>
        <div className={css.tableWrap}>
          <table className={css.table}>
            <caption className="visually-hidden">글자별로 어느 소스가 준비됐는지</caption>
            <thead>
              <tr>
                <th scope="col">글자</th>
                <th scope="col">합성</th>
                {s.speakers.map((sp) => <th key={sp.id} scope="col">사람 · {speakerLabel(s, sp.id)}</th>)}
              </tr>
            </thead>
            {SETS.map((set) => (
              <tbody key={set.id}>
                <tr className={css.setRow}><th colSpan={4} scope="colgroup">{set.label}</th></tr>
                {setSyllables(set).map((x) => {
                  const v = voicesFor(x);
                  return (
                    <tr key={x}>
                      <th scope="row" lang="ko">{x}</th>
                      <td>{v.length ? <Mark label={v.map((k) => VOICE_LABEL[k]).join('·')} /> : <Gap />}</td>
                      {s.speakers.map((sp) => <td key={sp.id}>{bHave(sp.id).has(x) ? <Mark label="있음" /> : <Gap />}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      </section>
    </div>
  );
}

function Mark({ label }: { label: string }) {
  return <span className={css.mark}><Check size={14} weight="bold" aria-hidden /><span>{label}</span></span>;
}
function Gap() {
  return <span className={css.gap}><Minus size={14} aria-hidden /><span>없음</span></span>;
}

// ST3 · 스토리 이야기 진행 — 대화창 + 2D 인물 얼굴 + 참여 장치 4종 + 클리프행어
// - 소음 속 듣고 고르기 / 입모양으로 맞히기(3D 무음, practice-3d.js + buildMouthTrack) / 갈림길 선택 / 따라 말하기(참고용·무점수)
// - 음성 재생: ../tts-play.js의 say() 사용
import { button, progress, facePlayerBar, icon, esc } from '../components.js';
import { haptic } from '../motion.js';
import { mountHead3D, buildMouthTrack } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { getEpisode, creditLine, STORY_SCENE_ART, setLastViewed } from './story-data.js';
import { ensureStoryCSS, characterAvatar, sceneThumbArt, SEASON_PALETTES } from './story-art.js';

/** 부드러운 배경 소음 합성기 (소음 속 듣고 고르기 전용, 오류 없이 안전 정지) */
function createNoisePlayer() {
  let ctx = null;
  let src = null;
  let gain = null;
  return {
    start() {
      this.stop();
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        const len = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i += 1) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.04 * white) / 1.04;
          data[i] = last * 1.8;
        }
        src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        gain = ctx.createGain();
        gain.gain.value = 0.08;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();
      } catch { /* 오디오 컨텍스트 제한 시 무음 통과 */ }
    },
    stop() {
      try { src?.stop(); } catch { /* ignore */ }
      try { ctx?.close(); } catch { /* ignore */ }
      src = null;
      gain = null;
      ctx = null;
    },
  };
}

function buildSteps(ep) {
  const steps = [];
  (ep.scenes || []).forEach((sc, sIdx) => {
    (sc.lines || []).forEach((line, lIdx) => {
      steps.push({ kind: 'line', sceneIdx: sIdx, scene: sc, line, lineIdx: lIdx });
    });
    if (sc.interaction) {
      steps.push({ kind: 'interaction', sceneIdx: sIdx, scene: sc, interaction: sc.interaction });
    }
  });
  steps.push({ kind: 'cliffhanger', cliffhanger: ep.cliffhanger });
  return steps;
}

export function render(ctx) {
  ensurePracticeCSS();
  ensureStoryCSS();
  const sNum = Number(ctx?.query?.get('s')) || 1;
  const epNum = Number(ctx?.query?.get('ep')) || 1;
  const { season, ep } = getEpisode(sNum, epNum);

  return `<div class="page st-play-page">
    <div class="st-play-grid">
      <section class="st-chat-card" aria-label="이야기 대화창">
        <div class="st-scene-bar">
          <span class="st-scene-place" id="st-scene-place">${esc(ep.title)}</span>
          <span class="st-scene-meta num" id="st-scene-meta">장면 1</span>
        </div>
        <div class="st-chat-stream" id="st-chat-stream" role="log" aria-live="polite"></div>
        <div class="st-chat-controls">
          <button type="button" class="st-speed-btn" id="st-speed-btn" aria-pressed="false">0.75배 느리게</button>
          <div id="st-next-wrap">
            ${button({ label: '다음 대사', variant: 'primary', iconRight: 'arrow-right', id: 'st-next-btn' })}
          </div>
        </div>
      </section>

      <section class="st-stage-card" id="st-stage-card" aria-label="참여 활동 무대"></section>
    </div>

    <footer class="st-credit-foot">
      <span>${esc(creditLine(season))}</span>
    </footer>
  </div>`;
}

export function mount(root, ctx) {
  const sNum = Number(ctx?.query?.get('s')) || 1;
  const epNum = Number(ctx?.query?.get('ep')) || 1;
  const { season, ep } = getEpisode(sNum, epNum);
  const nextEp = season.episodes.find((e) => e.n === ep.n + 1);
  setLastViewed(season.n, ep.n);

  const steps = buildSteps(ep);
  const chatStream = root.querySelector('#st-chat-stream');
  const placeEl = root.querySelector('#st-scene-place');
  const metaEl = root.querySelector('#st-scene-meta');
  const stageEl = root.querySelector('#st-stage-card');
  const speedBtn = root.querySelector('#st-speed-btn');
  const nextWrap = root.querySelector('#st-next-wrap');

  const noise = createNoisePlayer();
  let stepIdx = 0;
  let rate = 1;
  let disposed = false;
  let headCtl = null;
  let cam = 'mouth';
  let lipSpeed = 1;
  let micCleanup = null;
  const messages = [];

  // 대사 사전 로드
  const preloadTexts = [];
  (ep.scenes || []).forEach((sc) => {
    (sc.lines || []).forEach((l) => preloadTexts.push(l.text));
    if (sc.interaction?.targetLine) preloadTexts.push(sc.interaction.targetLine);
  });
  preload(preloadTexts.slice(0, 24));

  const dispose3D = () => {
    if (headCtl) {
      try { headCtl.dispose(); } catch { /* ignore */ }
      headCtl = null;
    }
  };

  const stopMic = () => {
    if (micCleanup) {
      try { micCleanup(); } catch { /* ignore */ }
      micCleanup = null;
    }
  };

  const renderMessages = () => {
    if (!chatStream) return;
    chatStream.innerHTML = messages.map((m, i) => {
      const isLast = i === messages.length - 1;
      if (m.note) {
        return `<div class="st-msg is-note"><div class="st-msg-note">${esc(m.text)}</div></div>`;
      }
      return `<div class="st-msg${isLast ? ' is-active' : ''}${m.branch ? ' is-branch' : ''}">
        ${characterAvatar(m.speakerId, { size: 44, label: m.speakerName })}
        <div class="st-msg-body">
          <div class="st-msg-head">
            <span class="st-speaker-name">${esc(m.speakerName)}</span>
            ${m.silent ? '' : `<button type="button" class="st-say-mini" data-replay-msg="${i}" aria-label="다시 듣기">${icon('replay', { size: 'xs' })}<span>듣기</span></button>`}
          </div>
          <div class="st-bubble">${esc(m.text)}</div>
        </div>
      </div>`;
    }).join('');
    chatStream.scrollTop = chatStream.scrollHeight;
  };

  chatStream?.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-replay-msg]');
    if (!btn) return;
    const msg = messages[Number(btn.dataset.replayMsg)];
    if (msg && !msg.silent) {
      say(msg.text, { rate });
      haptic('select');
    }
  });

  const setNextBtn = ({ label = '다음 대사', hidden = false, disabled = false, onClick = null } = {}) => {
    if (!nextWrap) return;
    if (hidden) {
      nextWrap.innerHTML = '';
      return;
    }
    nextWrap.innerHTML = button({ label, variant: 'primary', iconRight: 'arrow-right', id: 'st-next-btn', disabled });
    const btn = nextWrap.querySelector('#st-next-btn');
    btn?.addEventListener('click', () => {
      haptic('select');
      if (onClick) onClick();
      else advance();
    });
  };

  const advance = () => {
    stopTts();
    noise.stop();
    stopMic();
    dispose3D();
    if (stepIdx + 1 < steps.length) {
      stepIdx += 1;
      enterStep();
    } else {
      ctx.go(`#/story/done?s=${season.n}&ep=${ep.n}`);
    }
  };

  const renderSceneIdleStage = (scene, line) => {
    const art = STORY_SCENE_ART[scene.artId] || { title: scene.place };
    const pal = SEASON_PALETTES[season.n] || SEASON_PALETTES[1];
    stageEl.innerHTML = `
      <div class="st-stage-head">
        <span class="st-mode-label">장면 ${ep.scenes.indexOf(scene) + 1} · 대화</span>
        <span class="st-sec-count">${esc(scene.noiseLabel || '조용한 배경')}</span>
      </div>
      <div style="border-radius:16px;overflow:hidden;background:${pal.bg};padding:10px">
        ${sceneThumbArt(scene.artId, season.n, { unlocked: true })}
      </div>
      <p class="st-stage-prompt">${esc(art.title || scene.place)}</p>
      <p class="st-stage-sub">${esc(scene.description || '')}</p>
      <div class="st-cast-card">
        ${characterAvatar(line.speakerId, { size: 48, label: line.speakerName })}
        <div class="st-cast-info">
          <strong class="st-cast-name">${esc(line.speakerName)}</strong>
          <span class="st-cast-role">말하는 중</span>
        </div>
      </div>
    `;
  };

  const mountNoiseListen = (inter) => {
    let solved = false;
    let captionShown = false;
    let feedbackHtml = '';

    const playChallenge = (r = rate) => {
      noise.start();
      const bars = stageEl.querySelector('#st-noise-bars');
      bars?.classList.add('is-playing');
      say(inter.targetLine, {
        rate: r,
        onEnd() {
          noise.stop();
          bars?.classList.remove('is-playing');
        },
      });
    };

    const draw = () => {
      const opts = inter.options.map((opt, i) => `
        <button type="button" class="st-opt-btn" data-nopt="${i}">
          <span>${esc(opt)}</span>
          ${icon('caret-right', { size: 'xs' })}
        </button>
      `).join('');

      stageEl.innerHTML = `
        <div class="st-stage-head">
          <span class="st-mode-label is-noise">소음 속 듣고 고르기</span>
          <span class="st-sec-count">${esc(inter.noiseType)}</span>
        </div>
        <div class="st-noise-box">
          <div class="st-noise-row">
            <div style="display:flex;align-items:center;gap:10px">
              ${characterAvatar(inter.speakerId, { size: 42, label: inter.speakerName })}
              <strong class="st-speaker-name">${esc(inter.speakerName)}</strong>
            </div>
            <div class="st-noise-bars" id="st-noise-bars" aria-hidden="true">
              <span></span><span></span><span></span><span></span><span></span><span></span><span></span>
            </div>
          </div>
          <div class="st-actions-row">
            <button type="button" class="btn btn-secondary" id="st-noise-replay" style="min-height:42px;padding:0 14px">${icon('replay', { size: 'xs' })}<span>소음 속 다시 듣기</span></button>
            <button type="button" class="btn btn-secondary" id="st-noise-cap" style="min-height:42px;padding:0 14px">${captionShown ? '자막 숨기기' : '자막 힌트'}</button>
          </div>
          ${captionShown ? `<p class="st-stage-sub" style="background:#fff;padding:10px 12px;border-radius:12px">“${esc(inter.targetLine)}”</p>` : ''}
        </div>
        <p class="st-stage-prompt">${esc(inter.prompt)}</p>
        <div id="st-noise-fb">${feedbackHtml}</div>
        <div class="st-opt-list">${opts}</div>
      `;

      stageEl.querySelector('#st-noise-replay')?.addEventListener('click', () => {
        playChallenge(rate);
        haptic('select');
      });
      stageEl.querySelector('#st-noise-cap')?.addEventListener('click', () => {
        captionShown = !captionShown;
        draw();
      });
      stageEl.querySelectorAll('[data-nopt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = Number(btn.dataset.nopt);
          const ok = picked === inter.answerIndex;
          if (ok) {
            solved = true;
            noise.stop();
            stopTts();
            btn.classList.add('is-ok');
            haptic('ok');
            messages.push({ speakerId: inter.speakerId, speakerName: inter.speakerName, text: inter.targetLine });
            renderMessages();
            const fb = stageEl.querySelector('#st-noise-fb');
            if (fb) fb.innerHTML = `<div class="st-feedback is-ok">${icon('check-circle', { size: 'sm', fill: true })}<span>정확히 들었어요! 다음 장면으로 넘어가세요.</span></div>`;
            setNextBtn({ label: '다음 장면으로' });
          } else {
            btn.classList.add('is-retry');
            haptic('select');
            feedbackHtml = `<div class="st-feedback is-retry">${icon('replay', { size: 'sm' })}<span>${esc(inter.wrongRetryLine || '천천히 다시 들려드릴게요.')}</span></div>`;
            const fb = stageEl.querySelector('#st-noise-fb');
            if (fb) fb.innerHTML = feedbackHtml;
            playChallenge(0.8);
          }
        });
      });
    };

    setNextBtn({ label: '답을 골라 주세요', disabled: true });
    draw();
    playChallenge(rate);
  };

  const mountLipread = (inter) => {
    stopTts();
    noise.stop();
    lipSpeed = 1;
    cam = 'mouth';
    const track = buildMouthTrack(inter.silentLine || '');
    const sylGuide = track.syllables.map((s) => s.text).join(' · ');

    const opts = inter.options.map((opt, i) => `
      <button type="button" class="st-opt-btn" data-lopt="${i}">
        <span>${esc(opt)}</span>
        ${icon('caret-right', { size: 'xs' })}
      </button>
    `).join('');

    stageEl.innerHTML = `
      <div class="st-stage-head">
        <span class="st-mode-label is-lipread">입모양으로 맞히기</span>
        <span class="st-sec-count">${esc(inter.speakerName)} · 소리 꺼짐</span>
      </div>
      <div class="st-3d-wrap" id="st-lip-stage">
        <span class="st-mute-chip">소리 꺼짐 · 입모양만</span>
        <canvas class="lip-canvas" id="st-lip-canvas"></canvas>
      </div>
      <div class="face-progress-thin">${progress({ value: 0, max: 1, size: 'thin', id: 'st-lip-bar', label: '입모양 재생 진행' })}</div>
      ${facePlayerBar({ slowOn: false, zoomOn: true, idPrefix: 'st-lip-fp' })}
      <p class="st-stage-sub">${esc(inter.mouthCue || '')}</p>
      <p class="st-stage-prompt">${esc(inter.prompt)}</p>
      <div id="st-lip-fb"></div>
      <div class="st-opt-list">${opts}</div>
    `;

    const canvas = stageEl.querySelector('#st-lip-canvas');
    const bar = stageEl.querySelector('#st-lip-bar');
    if (canvas) {
      headCtl = mountHead3D(canvas, {
        text: inter.silentLine,
        camera: cam,
        onState(st) {
          if (disposed) return;
          if (st === 'ready') {
            headCtl?.play?.(lipSpeed);
          } else if (st === 'fail') {
            // WebGL 미지원 환경에서도 입모양 음절 트랙으로 막히지 않게 표시
            const wrap = stageEl.querySelector('#st-lip-stage');
            if (wrap) {
              wrap.innerHTML = `<span class="st-mute-chip">소리 꺼짐 · 입모양 안내</span>
                <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:18px;text-align:center">
                  ${characterAvatar(inter.speakerId, { size: 64, label: inter.speakerName })}
                  <strong style="font-size:15px;color:var(--c-ink)">${esc(inter.speakerName)}의 입모양 (${track.syllables.length}음절)</strong>
                  <span style="font-size:13px;color:var(--c-ink-2)">3D 미지원 기기에서는 대사 단서로 풀 수 있어요</span>
                </div>`;
            }
          }
        },
        onProgress({ u }) {
          if (bar) bar.style.setProperty('--p', u);
        },
      });
    }

    stageEl.querySelector('#st-lip-fp-replay')?.addEventListener('click', () => {
      stopTts();
      headCtl?.play?.(lipSpeed);
      haptic('select');
    });
    stageEl.querySelector('#st-lip-fp-slow')?.addEventListener('click', (e) => {
      stopTts();
      lipSpeed = lipSpeed === 0.75 ? 1 : 0.75;
      e.currentTarget.classList.toggle('is-on', lipSpeed === 0.75);
      headCtl?.play?.(lipSpeed);
      haptic('select');
    });
    stageEl.querySelector('#st-lip-fp-zoom')?.addEventListener('click', (e) => {
      cam = cam === 'mouth' ? 'front' : 'mouth';
      e.currentTarget.classList.toggle('is-on', cam === 'mouth');
      headCtl?.setCamera?.(cam);
      haptic('select');
    });

    setNextBtn({ label: '입모양 답을 골라 주세요', disabled: true });

    stageEl.querySelectorAll('[data-lopt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = Number(btn.dataset.lopt);
        const fb = stageEl.querySelector('#st-lip-fb');
        if (picked === inter.answerIndex) {
          btn.classList.add('is-ok');
          haptic('ok');
          messages.push({ speakerId: inter.speakerId, speakerName: inter.speakerName, text: inter.silentLine, silent: true });
          renderMessages();
          if (fb) fb.innerHTML = `<div class="st-feedback is-ok">${icon('check-circle', { size: 'sm', fill: true })}<span>입모양을 정확히 읽었어요! (${esc(sylGuide.slice(0, 24))})</span></div>`;
          setNextBtn({ label: '다음 장면으로' });
        } else {
          btn.classList.add('is-retry');
          haptic('select');
          lipSpeed = 0.75;
          headCtl?.play?.(0.75);
          if (fb) fb.innerHTML = `<div class="st-feedback is-retry">${icon('replay', { size: 'sm' })}<span>${esc(inter.wrongRetryLine || '천천히 입모양을 다시 보여드릴게요.')}</span></div>`;
        }
      });
    });
  };

  const mountBranch = (inter) => {
    let chosen = false;
    const choicesHtml = inter.choices.map((ch, i) => `
      <button type="button" class="st-opt-btn" data-bopt="${i}">
        <span>${esc(ch.text)}</span>
        ${icon('caret-right', { size: 'xs' })}
      </button>
    `).join('');

    stageEl.innerHTML = `
      <div class="st-stage-head">
        <span class="st-mode-label is-branch">갈림길 선택</span>
        <span class="st-sec-count">${esc(inter.clueTag || '이야기 분기')}</span>
      </div>
      <p class="st-stage-prompt">${esc(inter.prompt)}</p>
      <div id="st-branch-fb"></div>
      <div class="st-opt-list">${choicesHtml}</div>
    `;

    setNextBtn({ label: '갈림길을 골라 주세요', disabled: true });

    stageEl.querySelectorAll('[data-bopt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (chosen) return;
        chosen = true;
        const ch = inter.choices[Number(btn.dataset.bopt)];
        if (!ch) return;
        btn.classList.add('is-ok');
        haptic('ok');
        if (ch.branchLine) {
          messages.push({
            speakerId: ch.branchLine.speakerId,
            speakerName: ch.branchLine.speakerName,
            text: ch.branchLine.text,
            branch: true,
          });
        }
        if (ch.replyLine) {
          messages.push({
            speakerId: ch.replyLine.speakerId,
            speakerName: ch.replyLine.speakerName,
            text: ch.replyLine.text,
          });
          say(ch.replyLine.text, { rate });
        }
        if (ch.mergeNote) {
          messages.push({ note: true, text: ch.mergeNote });
        }
        renderMessages();
        const fb = stageEl.querySelector('#st-branch-fb');
        if (fb) {
          fb.innerHTML = `<div class="st-feedback is-ok">${icon('check-circle', { size: 'sm', fill: true })}<span>${esc(ch.clueUnlocked || '선택이 이야기에 반영됐어요.')}</span></div>`;
        }
        setNextBtn({ label: '다음 장면으로' });
      });
    });
  };

  const mountShadowSpeak = (inter) => {
    stageEl.innerHTML = `
      <div class="st-stage-head">
        <span class="st-mode-label is-shadow">따라 말하기</span>
        <span class="st-sec-count">참고용 · 점수 없음</span>
      </div>
      <div class="st-shadow-box">
        <div style="display:flex;align-items:center;gap:10px">
          ${characterAvatar(inter.speakerId, { size: 42, label: inter.speakerName })}
          <strong class="st-speaker-name">${esc(inter.speakerName)}</strong>
        </div>
        <p class="st-shadow-quote">“${esc(inter.targetLine)}”</p>
        <div class="st-mic-meter" aria-label="목소리 크기 참고 표시"><div class="st-mic-fill" id="st-mic-fill"></div></div>
        <div class="st-actions-row">
          <button type="button" class="btn btn-secondary" id="st-sh-listen" style="min-height:44px;padding:0 14px">${icon('replay', { size: 'xs' })}<span>먼저 듣기</span></button>
          <button type="button" class="btn btn-primary" id="st-sh-rec" style="min-height:44px;padding:0 16px">${icon('mic', { size: 'xs' })}<span>따라 말하기</span></button>
        </div>
      </div>
      <p class="st-stage-prompt">${esc(inter.prompt)}</p>
      <p class="st-stage-sub">${esc(inter.referenceNote || '점수는 매기지 않아요. 입모양과 호흡만 가볍게 느껴 보세요.')}</p>
      <div id="st-sh-fb"></div>
    `;

    const fill = stageEl.querySelector('#st-mic-fill');
    const fb = stageEl.querySelector('#st-sh-fb');
    const recBtn = stageEl.querySelector('#st-sh-rec');

    say(inter.targetLine, { rate });
    setNextBtn({ label: '다음으로' });

    stageEl.querySelector('#st-sh-listen')?.addEventListener('click', () => {
      say(inter.targetLine, { rate });
      haptic('select');
    });

    recBtn?.addEventListener('click', async () => {
      stopTts();
      stopMic();
      haptic('select');
      let finished = false;
      const doneShadow = () => {
        if (finished || disposed) return;
        finished = true;
        stopMic();
        if (fill) fill.style.width = '100%';
        if (fb) fb.innerHTML = `<div class="st-feedback is-ok">${icon('check-circle', { size: 'sm', fill: true })}<span>따라 말하기를 마쳤어요. 점수는 매기지 않아요.</span></div>`;
        messages.push({ note: true, text: `따라 말하기 완료: “${inter.targetLine}”` });
        renderMessages();
      };

      // 부드러운 체험용 파형 + 마이크 허용 시 실시간 반영
      let simTimer = 0;
      const startSim = () => {
        let tick = 0;
        simTimer = window.setInterval(() => {
          tick += 1;
          if (fill) fill.style.width = `${30 + Math.round(Math.abs(Math.sin(tick * 0.7)) * 65)}%`;
          if (tick >= 14) {
            clearInterval(simTimer);
            doneShadow();
          }
        }, 140);
        micCleanup = () => clearInterval(simTimer);
      };

      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const AC = window.AudioContext || window.webkitAudioContext;
          const ac = new AC();
          const analyser = ac.createAnalyser();
          analyser.fftSize = 256;
          ac.createMediaStreamSource(stream).connect(analyser);
          const arr = new Uint8Array(analyser.frequencyBinCount);
          const t0 = performance.now();
          let raf = 0;
          const poll = () => {
            if (disposed || finished) return;
            analyser.getByteTimeDomainData(arr);
            let sum = 0;
            for (let i = 0; i < arr.length; i += 1) {
              const v = (arr[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.min(1, Math.sqrt(sum / arr.length) * 4.5);
            if (fill) fill.style.width = `${Math.max(12, Math.round(rms * 100))}%`;
            if (performance.now() - t0 >= 2200) {
              doneShadow();
              return;
            }
            raf = requestAnimationFrame(poll);
          };
          raf = requestAnimationFrame(poll);
          micCleanup = () => {
            cancelAnimationFrame(raf);
            stream.getTracks().forEach((t) => t.stop());
            try { ac.close(); } catch { /* ignore */ }
          };
        } catch {
          startSim();
        }
      } else {
        startSim();
      }
    });
  };

  const mountCliffhanger = (text) => {
    stopTts();
    noise.stop();
    stageEl.innerHTML = `
      <div class="st-stage-head">
        <span class="st-mode-label is-cliff">다음 화 예고</span>
        <span class="st-sec-count num">${ep.n}화 끝</span>
      </div>
      <div class="st-cliff-box">
        <h2 class="st-cliff-title">이야기는 여기서 멈추지 않아요</h2>
        <p class="st-cliff-text">${esc(text || '다음 화에서 새로운 단서가 열립니다.')}</p>
      </div>
      <div class="st-actions-row">
        ${nextEp
          ? button({
              label: `다음 화(${nextEp.n}화)로 넘어가기`,
              variant: 'primary',
              iconRight: 'arrow-right',
              href: `#/story/play?s=${season.n}&ep=${nextEp.n}`,
              id: 'st-cliff-next',
            })
          : ''}
        ${button({
          label: '화 마침 · 배지 보기',
          variant: nextEp ? 'secondary' : 'primary',
          href: `#/story/done?s=${season.n}&ep=${ep.n}`,
          id: 'st-cliff-done',
        })}
      </div>
    `;
    setNextBtn({
      label: '화 마침 보기',
      onClick: () => ctx.go(`#/story/done?s=${season.n}&ep=${ep.n}`),
    });
  };

  const enterStep = () => {
    const step = steps[stepIdx];
    ctx.setFocusProgress(stepIdx + 1, steps.length);

    if (step.scene) {
      if (placeEl) placeEl.textContent = step.scene.place || ep.title;
      if (metaEl) metaEl.textContent = `장면 ${step.sceneIdx + 1}/${ep.scenes.length}`;
    }

    if (step.kind === 'line') {
      messages.push({
        speakerId: step.line.speakerId,
        speakerName: step.line.speakerName,
        text: step.line.text,
      });
      renderMessages();
      renderSceneIdleStage(step.scene, step.line);
      say(step.line.text, { rate });
      const nextStep = steps[stepIdx + 1];
      const nextLabel = nextStep?.kind === 'interaction' ? `${nextStep.interaction.label} 열기` : '다음 대사';
      setNextBtn({ label: nextLabel });
    } else if (step.kind === 'interaction') {
      const inter = step.interaction;
      if (inter.type === 'noise_listen') mountNoiseListen(inter);
      else if (inter.type === 'lipread') mountLipread(inter);
      else if (inter.type === 'branch') mountBranch(inter);
      else if (inter.type === 'shadow_speak') mountShadowSpeak(inter);
      else advance();
    } else if (step.kind === 'cliffhanger') {
      mountCliffhanger(step.cliffhanger);
    }
  };

  speedBtn?.addEventListener('click', () => {
    rate = rate === 0.75 ? 1 : 0.75;
    speedBtn.classList.toggle('is-on', rate === 0.75);
    speedBtn.setAttribute('aria-pressed', String(rate === 0.75));
    haptic('select');
  });

  enterStep();

  return () => {
    disposed = true;
    stopTts();
    noise.stop();
    stopMic();
    dispose3D();
  };
}

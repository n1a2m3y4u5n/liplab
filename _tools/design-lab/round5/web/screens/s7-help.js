// S7 · 도움말 · 피드백 · 약관 (사장님 결정 0025: 한 화면으로 합쳐 설정 맨 아래 한 줄에서 진입)
import { appHeader, button, field, notice, toast, doka, icon, esc } from '../components.js';
import { NOTICE } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss } from './dc1-extra.js';

const FAQ = [
  ['소리가 안 나와요', '기기의 음량과 무음 스위치를 먼저 확인해 주세요. 설정에서 ‘소리 없이 화면으로만’을 켜면 소리 없이도 파형과 입모양으로 연습할 수 있어요.'],
  ['입모양이 잘 안 보여요', '독화 연습은 기계로 만든 3D 입모양을 보여 줘요. 화면 밝기를 올리고, 상단에서 0.75배 느리게 보기를 선택해 보세요. 3D가 열리지 않는 기기에서는 글 안내나 듣기 연습으로 바로 바꿀 수 있어요.'],
  ['인터넷이 끊겨도 쓸 수 있나요?', '대화 카드(‘카드’ 탭)와 큰 글씨 보여 주기, 마주 보고 글로는 인터넷 없이도 로그인하지 않고 바로 쓸 수 있어요.'],
  ['연습 기록은 어디에 저장되나요?', '기본으로는 지금 쓰시는 기기에만 저장돼요. 설정의 ‘계정·내 데이터’에서 계정을 만들면 연습 기록을 백업할 수 있고, 언제든 파일로 내려받거나 지울 수 있어요.'],
  ['립랩은 병원 검사나 치료인가요?', '아니에요. 립랩은 일상 듣기·독화·말하기 연습과 소통을 돕는 도구예요. 청력 검사, 진단, 치료를 대신하지 않아요.'],
];

const TERMS_SECTIONS = [
  ['1. 서비스의 성격', '립랩은 청각장애인과 난청인이 일상에서 소리와 입모양을 연습하고 글로 소통할 수 있도록 돕는 학습·소통 도구입니다. 의료기기가 아니며 청력 검사·진단·치료를 제공하지 않습니다.'],
  ['2. 이용과 무료 범위', '대화 카드와 기본 소통 도구는 로그인 없이 무료로 이용할 수 있습니다. 베타 기간에는 모든 연습 기능이 무료이며, 유료 전환 시 최소 30일 전에 화면에서 먼저 안내합니다.'],
  ['3. 이용자의 권리와 기록 삭제', '이용자는 언제든지 기기 안 기록과 서버 백업 계정을 삭제하거나 내려받을 수 있습니다. 삭제한 기록은 복구되지 않습니다.'],
];

const PRIVACY_SECTIONS = [
  ['이 기기에만 남는 정보', '청력 검사표 숫자(오디오그램), 비진단 소리 체크 결과, 말하기 연습 목소리, 대화 카드 문장은 서버로 보내지 않고 이 기기 안에만 보관합니다.'],
  ['선택 백업 시 보관하는 정보', '계정을 만들어 백업을 켠 경우에만 이메일과 연습 진행 기록(들은 소리, 고른 답, 걸린 시간, 힘듦 평정)을 암호화해 저장합니다.'],
  ['건강정보 별도 동의와 철회', '청력 검사표와 소리 체크는 별도 동의 후에만 기기에 저장되며, 설정의 ‘계정·내 데이터’에서 언제든 동의를 거두고 즉시 지울 수 있습니다.'],
  ['문의 방법', '전화 통화를 강요하지 않습니다. 왼쪽 의견 보내기 칸이나 이메일(help@liplab.example)로 글로 문의하시면 확인 후 안내해 드려요.'],
];

export function render() {
  useCss();
  return `<div class="page dc1-page">
    ${appHeader({ title: '도움말 · 피드백 · 약관', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--66">
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="자주 묻는 질문">
          <div class="dc1-help__top">
            ${doka({ pose: 'think', size: 72, label: '도움을 주는 도카' })}
            <div>
              <h2 class="dc1-h2">자주 묻는 질문</h2>
              <p class="dc1-plain" style="margin-top:4px">궁금한 점을 먼저 찾아보시고, 불편한 곳은 아래에서 알려 주세요.</p>
            </div>
          </div>
          <div class="dc1-help">
            ${FAQ.map(([q, a]) => `<details><summary><span>${esc(q)}</span>${icon('caret-down', { size: 'xs' })}</summary><p>${esc(a)}</p></details>`).join('')}
          </div>
        </section>

        <section class="dc1-panel" aria-label="피드백 보내기">
          <h2>불편한 점 · 바라는 점 보내기</h2>
          <p class="dc1-plain">전화하지 않고 글로 바로 남길 수 있어요. 화면이 작거나 헷갈리는 곳을 알려 주시면 고치는 데 바로 써요.</p>
          <form id="s7-fb-form" class="dc1-invite" novalidate>
            ${field({
              label: '의견 내용',
              multiline: true,
              placeholder: '예: 병원 상황 대화에 약국 표현도 있으면 좋겠어요',
              help: '한 줄만 적어 주셔도 꼼꼼히 읽어 볼게요.',
              id: 's7-fb-text',
              name: 'feedback',
            })}
            <div class="dc1-actions">
              ${button({ label: '피드백 보내기', variant: 'primary', id: 's7-fb-send', icon: 'chat' })}
            </div>
          </form>
        </section>
      </div>

      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="이용 약관">
          <div class="dc1-panel__head">
            <h2>이용 약관</h2>
            <span class="dc1-panel__meta">시안 기준 2026년</span>
          </div>
          <div class="dc1-help">
            ${TERMS_SECTIONS.map(([t, body], i) => `<details${i === 0 ? ' open' : ''}><summary><span>${esc(t)}</span>${icon('caret-down', { size: 'xs' })}</summary><p>${esc(body)}</p></details>`).join('')}
          </div>
        </section>

        <section class="dc1-panel" aria-label="개인정보 처리 안내">
          <div class="dc1-panel__head">
            <h2>개인정보 처리 안내</h2>
            <a class="btn btn-head-link" href="#/settings/account"><span>내 데이터 관리</span>${icon('caret-right', { size: 'xs' })}</a>
          </div>
          <div class="dc1-help">
            ${PRIVACY_SECTIONS.map(([t, body], i) => `<details${i === 0 ? ' open' : ''}><summary><span>${esc(t)}</span>${icon('caret-down', { size: 'xs' })}</summary><p>${esc(body)}</p></details>`).join('')}
          </div>
        </section>

        <section class="dc1-panel" aria-label="알아 두실 점">
          <div class="dc1-panel__head">
            <h2>알아 두실 점</h2>
          </div>
          <div class="dc1-help">
            <details open><summary><span>서비스 성격 · 비의료 고지</span>${icon('caret-down', { size: 'xs' })}</summary><p>진단·치료하지 않아요. 청력검사가 아니며 연습 시작점을 찾는 참고 분류예요.</p></details>
            <details><summary><span>음성과 입모양 안내</span>${icon('caret-down', { size: 'xs' })}</summary><p>연습 소리는 기계 생성 음성이고, 독화 얼굴은 기계로 만든 입이에요.</p></details>
            <details><summary><span>말하기·목소리 기록</span>${icon('caret-down', { size: 'xs' })}</summary><p>참고용 기록이에요. 녹음은 기기 안에서만 처리해요.</p></details>
          </div>
        </section>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  const form = root.querySelector('#s7-fb-form');
  const ta = root.querySelector('#s7-fb-text');
  const sendBtn = root.querySelector('#s7-fb-send');
  const fieldWrap = ta?.closest('.field');
  const helpEl = fieldWrap?.querySelector('.field__help');
  const defaultHelp = '한 줄만 적어 주셔도 꼼꼼히 읽어 볼게요.';

  const clearError = () => {
    fieldWrap?.classList.remove('is-error');
    if (helpEl) helpEl.textContent = defaultHelp;
    ta?.removeAttribute('aria-invalid');
  };

  ta?.addEventListener('input', () => {
    if (ta.value.trim()) clearError();
  });

  const submit = () => {
    const val = (ta?.value || '').trim();
    if (!val) {
      fieldWrap?.classList.add('is-error');
      if (helpEl) helpEl.textContent = '내용을 한 글자 이상 적어 주세요.';
      ta?.setAttribute('aria-invalid', 'true');
      ta?.focus();
      haptic('err');
      return;
    }
    clearError();
    ta.value = '';
    haptic('ok');
    toast('보내 주셔서 고마워요', { icon: 'heart' });
  };

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });
  sendBtn?.addEventListener('click', submit);
  staggerIn(root);
}

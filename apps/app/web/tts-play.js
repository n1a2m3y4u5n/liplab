// 공용 음성 재생 모듈 (Ming-3.0 사전 생성 음원 /dev-tts/<sha1_16>.(m4a|ogg) + speechSynthesis 대체)
// - 사파리를 고려해 m4a(AAC)를 먼저 시도하고, 미지원 시 ogg(Opus)로, 파일이 없을 때만 speechSynthesis로 대체한다.
// - 속도 조절은 playbackRate + preservesPitch=true 로 음높이를 유지한다.
// - 자동 재생이 막히면 '소리 켜기' 안내를 한 번만 띄워 사용자 탭으로 풀어 준다.
// - window.liplabSay 로도 노출한다.

const TTS_BASE = '/dev-tts';

/** 순수 JS UTF-8 SHA-1 (HTTP/Tailscale 등 crypto.subtle 미지원 환경에서도 동기 동작) */
function sha1Hex(str) {
  const utf8 = unescape(encodeURIComponent(String(str)));
  const n = utf8.length;
  const words = [];
  for (let i = 0; i < n; i += 1) {
    words[i >> 2] |= (utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
  }
  words[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
  const totalLen = (((n + 8) >> 6) + 1) * 16;
  words[totalLen - 1] = n * 8;

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Int32Array(80);

  for (let i = 0; i < totalLen; i += 16) {
    for (let j = 0; j < 16; j += 1) w[j] = words[i + j] | 0;
    for (let j = 16; j < 80; j += 1) {
      const t = w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16];
      w[j] = (t << 1) | (t >>> 31);
    }
    let a = h0; let b = h1; let c = h2; let d = h3; let e = h4;
    for (let j = 0; j < 80; j += 1) {
      let f; let k;
      if (j < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (j < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[j]) | 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = temp;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const hex = (v) => (v >>> 0).toString(16).padStart(8, '0');
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4);
}

export function cleanText(text) {
  return String(text || '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

export function keyOf(text) {
  const clean = cleanText(text);
  return clean ? sha1Hex(clean).slice(0, 16) : '';
}

// 사전 생성된 음원 키 → 길이(초) 맵 (생성 완료 후 자동 갱신, 음원 파일은 /dev-tts 에서만 제공)
// __KNOWN_KEYS_START__
const KNOWN_KEYS = {"e6480facd1ac8169":2.829,"c66b320c9c58d6b8":1.492,"b09976d4803b6809":2.2353,"d57ad148472a5c8f":2.2253,"8fa392754d4ff894":2.1705,"bf9e9c8410951cf7":3.0584,"859995ccdb62bf42":2.6394,"e9c4d7a94d69f002":1.921,"d44a4836d3880d62":2.4658,"a2cdf98a1e68f604":2.38,"611f2fe94e95f71e":1.6217,"8063eb9359fe1148":1.7863,"df1167e3a10a8ba6":2.3151,"a8212149bd62b4dc":1.6167,"26ec9ac0f10d29b6":2.1206,"8bebf773bda11fec":2.4099,"75bbe96375631536":2.2503,"d90b9750c88e7d2e":2.1256,"f02f8c12c0f72a6e":2.6943,"2840ef1c5e7b9b0d":2.9587,"abe57d786e7ad68f":2.5845,"84f13bbbe044c5f0":1.6616,"64aeabb8aa792369":1.4271,"2f4621ed195af973":0.6606,"4c537d1314627e3c":0.5541,"9b7d34baf22d78dc":0.604,"95471f6b0a1f1bda":0.6489,"7977ad75e99bef27":0.7537,"be6b235a02746233":1.3922,"4118d67c96ecf149":0.5791,"6c0cd2af1e1b5cc0":0.9233,"9a0f8a6048c53ee0":0.6639,"69d9f41b119819cd":0.7437,"b837fba050397f31":0.5591,"ec488add9d1dbf8d":0.5841,"a862646b2e3bfdb4":0.4743,"9bed732d368a1481":0.5541,"f743af38a9344d9f":0.4993,"2bb4ab46ae0f6bd6":0.5641,"8ca534dba12fa070":0.5741,"df4db2933c8046a5":0.7537,"f45277c6441fd13a":0.5841,"fd855fa0469e44b0":0.6339,"4aeffb98e3b47298":0.5641,"eec69a798ea5a12b":1.7664,"9202402d9578ca18":1.6267,"3a40f80f73ba3168":1.4172,"3845248e2861308b":0.5641,"e30db5c581580e16":0.6456,"9e4bb560ba94ddb5":0.5242,"efd23dd5edb260c8":1.1527,"8198fd54dd02ae6c":0.686,"22dc88963b989564":0.5541,"27916ecc49ecdbeb":0.6589,"c94aacfd9480466a":0.5791,"811e029344582f58":0.5142,"9867f2e28aaff5a9":0.594,"db4f4e1c81a62e5d":0.4843,"7dcadffb9083f29e":0.4943,"2f3a267165702c7d":0.6959,"962b85a6b0bbce04":0.5691,"3dc903222d1be714":0.614,"89ee069631db831f":0.4743,"1283cbaee7242813":0.3546,"7ae1a5a07dbce84f":0.4993,"d9e3afc203fdd089":0.589,"5706f152001e8d85":0.5342,"b7f28eb2b6015780":0.5242,"241ded72b323c2c2":0.4593,"b3576909072ef282":0.5142,"6e9d56454f041b6c":0.4494,"3c982b52bdc0de09":0.4793,"f364674308c25f61":0.5691,"0eb7f05e08d1f31c":0.5192,"d973068562e4f069":0.3995,"3127bf62a3a1b9e4":0.4993,"59463e84fb8fa684":0.5541,"3299d0c5f4f33ae3":0.5741,"7a77be30407d5bf5":0.609,"4dcf6be28b6cda83":0.6389,"0f3bf77d6153a8a7":0.589,"90513ec9f19163df":0.599,"f2b9ae62ddcb1915":0.5957,"987f733776e4df2a":0.8905,"b38f3d075119fd38":0.629,"2c96b0a0898f19ff":0.8135,"9743102efe6fb25b":1.063,"02548ec24efc370b":0.8934,"dfd23aa8dd8c4e1b":1.1877,"037204dae4a5c7e0":1.038,"153ff43ea00e9b01":0.6639,"4672972ea1f74bfc":0.5441,"cfc2df5c1da92ce8":0.5741,"8eb09d166479c7a7":0.5691,"2b582952069c274d":0.7138,"97a7500406253fd1":0.6739,"375c1436c3be5521":0.7437,"4a3ea882accca7d8":0.4893,"71c706d652114993":0.5691,"196c53c8f98a5eee":0.7209,"3ac4293ba5f000eb":1.4271,"d234f1a13130cef5":1.502,"e9a95de0add7606b":0.9333,"c2200fe81cdc8cf6":1.6017,"47fc613c71665829":1.5269,"90cf5ef5155ec375":1.2126,"e53e643c131b8fe3":0.9333,"785d85930adf0142":1.256,"33e273aba2bd51a0":1.5868,"2c500600847c2699":1.507,"2d7f112ea8ba77b8":1.1627,"5d12b208e550654e":0.9981,"445026a1e411bb5b":1.5868,"88b028752374f099":1.3922,"27122a203445d022":0.9083,"75b11647e539d0eb":1.0081,"bac0bccc668cff30":1.3174,"6fce2d7f20d0314e":0.9183,"21a6a6f186acb16f":1.5369,"d25cb95453881622":1.6816,"35a9641428e78745":2.0058,"ab5ee0288c9fd344":1.4022,"0901a64d4aaeac85":1.3573,"71a6a63eb7092925":1.6117,"603d71f252fafb88":1.7464,"e31cd29b28f729cc":1.5419,"7a8dabb347149f28":1.6566,"bbd7622d2ac8d3cc":2.5596,"500b0036d045adff":2.7342,"15a5f9e09f8b906a":1.3124,"062aa0fe176c513d":3.1183,"a4fd84f9966e3eb1":1.2675,"1aea19c1d96c8a85":1.507,"819c2227c1e8be4b":1.3324,"5c6fff1e7544b4d1":1.2775,"dd373d4aaafccc3b":1.8711,"2187d248b865b8d9":1.1378,"6ef137eb6e03eddd":1.502,"6dac8bab95e8f539":2.1455,"96d09bdca4a1e7b0":2.0607,"04ca41f23af8cf2d":2.4149,"26bd164a401682e9":2.0058,"f3a53271e04d6f43":0.9532,"ecb407153b206f1a":1.043,"34f8ebc79785bce7":1.9759,"c8daefb671a339bf":1.9759,"73d9d8cb05c3eee3":1.3723,"10a609a3823fd6d4":2.5695,"9ac495fc8eecd6b0":2.809,"02e069d54f7f51ce":2.5396,"b8855c5e9a9fab5c":2.799,"7a6c041b22ec2d7a":2.2303,"09de3e162f7da8e0":2.7142,"e37d76a8862fb64a":2.6743,"1c0dc4478e74469c":2.1455,"7e0bac80b4436694":2.7541,"67a7cbb1ee5d108b":2.819,"fa8e13fb5e5b406b":2.7541,"47c0807497e1f846":2.799,"9f208da796016d03":1.8612,"0506a944829799f4":4.1755,"1b81a6421d975b04":4.2856,"73fb6020e62df71e":4.4802,"66f85e420697a3eb":4.4253,"f5d6227a78d8e533":5.0639,"da1d2d69db411d3f":3.7519,"27374cdffbda9c04":4.8444,"669f4151233dd5d4":4.2657,"ef23acf8ccd2b29e":4.59,"ff40c3c9a0798907":4.4203,"37ac9a60a3fc71f7":5.3133,"6f7645910718c7aa":3.8367,"852b3388a9d189a7":6.5455,"1163591e77e628f1":4.6798,"0e83ea2e4e4a622e":3.9564,"320f8e2128d4d579":3.7369,"f2349219952acb59":3.712,"0ff9431c7ede7409":5.2185,"7b140e6a25cbab29":2.9038,"7a0892e87edaeea5":4.8294,"2feb946b40a94437":2.7959,"4cd115ee1ebd0356":1.946,"ce8a3305e3f91905":2.1754,"a8ad3e83aeb974cb":1.6915,"4bc5d65ee3912d08":0.5541,"ccf0c3a2f89b7a04":0.8705,"c2a643dc22879f36":0.9033,"5ee99b18a8daa0c1":2.4099,"6265399706804362":3.0235,"78c6b392af590cbd":2.2503,"8765ae30dda8894e":2.7491,"83dcfda67703b3fb":1.477,"571cf39562832acd":1.7963,"74d166b3613d639d":1.9559,"db295a8b5addcde1":2.4598,"efe92d8ad391e2f8":2.0208,"fea709be5f29c3d0":1.8661,"0d0e97c056f67daa":2.0258,"bee69d9805d14e0a":2.3201,"0bf4e8936f20c53c":2.1056,"ba8bca53673bc5bb":2.819,"ba3deb112af257b2":2.6643,"a385d666db8fd294":2.6444,"b85c8d6a7214bd96":2.0008,"8dde7b8859c09075":2.6244,"4eb166aa2808e637":2.385,"823943ecfe9fd287":2.7641,"ea01c124442a7ae1":1.6417,"24c4b28dc6783dc0":2.6294,"35443189f018ba9f":2.1006,"c2702f33add1d712":2.6843,"3c3c63dd5501e246":2.2902,"fa288d6edd8b431b":2.6843,"0ffbfa5574c3fe5e":2.8888,"5c8e92d6737dadfd":3.4775,"847669396c83fca3":1.7414,"5bbc3cb3a9089787":2.39,"51485ebdca7eb862":2.0407,"0593a62230da467f":2.7441,"fce721f17c1885f5":4.5101,"1f6ed04a365bf894":2.2905,"305bdc429a8a1c9c":2.2752,"23e3b1e7794bea74":4.3006,"6bea688e6ea4369f":1.6915,"f535c1bf863a9e14":2.4349,"29c4db73d91829f6":4.5051,"3019db36dd805965":2.5047,"c72561bc10d9b502":2.1206,"0b3e0cd1358b303a":4.4403,"cc2f5e936a2b27ab":1.9609,"acb07298561a8e1c":2.3051,"6e20b26b2084baf9":4.9192,"eca26596cb42f69a":2.6743,"036321257fbf14bd":2.2553,"1380d9145ebbbd3b":0.7287,"54aa6c4e8de39531":2.1854,"c04d06a23dfe9525":2.3401,"4061e925e2b47ee7":2.1355,"11c41eebd954c482":0.7986,"24206bd49137d602":2.1804,"0d95e2ea4bf7fc9d":2.2453,"236b0fb57165ffc6":2.1006,"a0a0c5ec5766b5c2":0.5641,"17f081da3a55f79a":2.2652,"7387e993e6be67a8":2.375,"b1ad078f2db53dd4":2.3051,"ebf008d37bba4904":0.604,"55a94635dce664dd":2.2453,"db4ccb28467e54af":2.6943,"ad1ed069b0236236":2.2154,"3d2de1bb7628901c":2.5197,"3810cb4de19cb54c":1.7414,"fc02e8c6fc4e1fb9":2.1305,"56ebb00fb15faccf":1.5768,"d6b50d82ce813046":1.8462,"a18b0da39dd75d7b":1.6067,"6e08140bbd75dcd9":1.6566,"fc16b28099d58d16":1.926,"6ff45cb5bf9683fb":1.5818,"43c48e7ed2f0e737":1.6367,"93f73657e2a4240a":1.916,"808d93005659b73d":1.6816,"0ecc77ca37c5297c":1.6516,"93ec453c21564815":1.6067,"02bb45e87b3b4a66":1.951,"cc2e56e208caccb6":1.7963,"1303ca19f95011b8":1.8562,"e22c44709a8f15d5":2.1006,"1374ff246e268a6d":1.8711,"fb9e33ce4009ed39":2.9237,"38ade249c4abb2f5":3.5872,"7913b5f2be2e0f67":2.819,"4fa7c3cbc8e34b82":3.7219,"3ebe27f559a4b9ac":3.3079,"7838f1a1789485a9":3.4924,"4c1d69d674046df9":2.7841,"735e2f16ed7e2b23":3.0135,"d24782c79422dbc0":1.8761,"d439f50e4843a584":2.2453,"b3a7217173930cd3":2.0607,"97ebe1cb3979e3b6":2.7142,"7a9623db113d9fd1":2.4099,"c7827e03ab69fdc7":2.6593,"1ccc439d960b3590":2.0856,"3a85c6a6ce0856b8":2.6993,"292cdafb0296cd5e":2.2602,"8b518dbb4cea5ad1":3.1782,"41216554635be627":2.9587,"0854569acc26277d":2.6943};
// __KNOWN_KEYS_END__

const audioCache = new Map(); // key -> HTMLAudioElement
const missingKeys = new Set();
let activeAudio = null;
let activeCancel = null;
let unlockShown = false;
let unlockBannerEl = null;
let pendingRetry = null;

function isSilentPref() {
  try {
    const raw = localStorage.getItem('liplab.r5.prefs.v1');
    if (!raw) return false;
    const p = JSON.parse(raw);
    return !!p?.silent;
  } catch {
    return false;
  }
}

function preferredExt() {
  try {
    const a = document.createElement('audio');
    // 사파리 포함 대부분 브라우저에서 m4a(AAC) 우선
    if (a.canPlayType('audio/mp4; codecs="mp4a.40.2"') || a.canPlayType('audio/mp4')) return 'm4a';
    if (a.canPlayType('audio/ogg; codecs="opus"') || a.canPlayType('audio/ogg')) return 'ogg';
  } catch { /* ignore */ }
  return 'm4a';
}

function urlFor(key, ext = preferredExt()) {
  return `${TTS_BASE}/${key}.${ext}`;
}

function getOrCreateAudio(key, ext = preferredExt()) {
  const cacheKey = `${key}.${ext}`;
  let el = audioCache.get(cacheKey);
  if (!el) {
    el = document.createElement('audio');
    el.preload = 'auto';
    el.playsInline = true;
    el.hidden = true;
    el.dataset.liplabTts = key;
    el.src = urlFor(key, ext);
    if (document.body) document.body.appendChild(el);
    audioCache.set(cacheKey, el);
  }
  return el;
}

function setRatePreservePitch(audio, rate) {
  const r = Math.max(0.5, Math.min(2.0, Number(rate) || 1));
  try {
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;
    if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
  } catch { /* ignore */ }
  audio.playbackRate = r;
  return r;
}

function removeUnlockBanner() {
  if (unlockBannerEl) {
    unlockBannerEl.remove();
    unlockBannerEl = null;
  }
}

function showUnlockPrompt(retryFn) {
  pendingRetry = retryFn;
  if (unlockShown || typeof document === 'undefined' || !document.body) return;
  unlockShown = true;

  if (!document.getElementById('liplab-tts-unlock-style')) {
    const st = document.createElement('style');
    st.id = 'liplab-tts-unlock-style';
    st.textContent = `
      .liplab-tts-unlock{
        position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;
        display:inline-flex;align-items:center;gap:10px;padding:12px 20px;border-radius:999px;
        border:1px solid rgba(16,24,40,.12);background:#101828;color:#fff;
        font:700 15px/1.2 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;
        box-shadow:0 16px 40px -12px rgba(16,24,40,.35);cursor:pointer;
      }
      .liplab-tts-unlock:hover{background:#1D2939;}
      .liplab-tts-unlock__dot{width:8px;height:8px;border-radius:999px;background:#60A5FA;}
    `;
    document.head.appendChild(st);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'liplab-tts-unlock';
  btn.setAttribute('aria-label', '소리 켜기');
  btn.innerHTML = '<span class="liplab-tts-unlock__dot" aria-hidden="true"></span><span>소리 켜기</span>';
  btn.addEventListener('click', () => {
    removeUnlockBanner();
    const fn = pendingRetry;
    pendingRetry = null;
    fn?.();
  });
  document.body.appendChild(btn);
  unlockBannerEl = btn;
}

function pickBestKoreanVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices?.() || [];
  const ko = voices.filter((v) => /^ko/i.test(v.lang || ''));
  if (!ko.length) return null;
  // 자연스러운 한국어 음성 우선 선택
  const score = (v) => {
    const n = `${v.name || ''} ${v.voiceURI || ''}`.toLowerCase();
    let s = 0;
    if (/natural|online|neural|google|siri|premium|enhanced/.test(n)) s += 10;
    if (/sunhi|injoon|seo-?hyeon|yuna|sora/.test(n)) s += 5;
    if (v.localService === false) s += 2;
    return s;
  };
  return [...ko].sort((a, b) => score(b) - score(a))[0];
}

function speakSynth(text, { rate = 1, volume = 1, onStart, onEnd } = {}) {
  return new Promise((resolve) => {
    const estDur = Math.max(0.6, (text.length * 0.16) / (Number(rate) || 1));
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      onEnd?.();
      resolve({ duration: estDur, played: false, source: 'silent', key: keyOf(text) });
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = Math.max(0.5, Math.min(1.6, Number(rate) || 1));
      u.volume = volume;
      const v = pickBestKoreanVoice();
      if (v) u.voice = v;
      let done = false;
      const t0 = performance.now();
      const finish = (played) => {
        if (done) return;
        done = true;
        if (activeCancel === cancel) activeCancel = null;
        const dur = played ? Math.max(0.3, (performance.now() - t0) / 1000) : estDur;
        onEnd?.();
        resolve({ duration: dur, played, source: 'synth', key: keyOf(text) });
      };
      const cancel = () => {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
        finish(false);
      };
      activeCancel = cancel;
      u.onstart = () => onStart?.(estDur);
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      window.speechSynthesis.speak(u);
    } catch {
      onEnd?.();
      resolve({ duration: estDur, played: false, source: 'silent', key: keyOf(text) });
    }
  });
}

export function has(text) {
  const key = keyOf(text);
  if (!key || missingKeys.has(key)) return false;
  return Object.prototype.hasOwnProperty.call(KNOWN_KEYS, key);
}

export function getKnownDuration(text) {
  const key = keyOf(text);
  return key && KNOWN_KEYS[key] ? Number(KNOWN_KEYS[key]) : 0;
}

/** 3D 입모양(buildMouthTrack) 길이를 실제 음원 길이에 맞추기 위한 배속 계산 */
export function syncSpeed(trackDuration, audioDuration, rate = 1) {
  const td = Number(trackDuration) || 0;
  const ad = Number(audioDuration) || 0;
  const r = Number(rate) || 1;
  if (td <= 0 || ad <= 0) return r;
  return Math.max(0.35, Math.min(2.5, (td / ad) * r));
}

export function stop() {
  if (activeCancel) {
    const fn = activeCancel;
    activeCancel = null;
    fn();
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch { /* ignore */ }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

export function preload(list = []) {
  if (typeof document === 'undefined' || location.protocol === 'file:') return;
  const ext = preferredExt();
  for (const item of list) {
    const text = typeof item === 'string' ? item : item?.text;
    const key = keyOf(text);
    if (!key || !has(text)) continue;
    const audio = getOrCreateAudio(key, ext);
    if (audio.readyState === 0) {
      try { audio.load(); } catch { /* ignore */ }
    }
  }
}

export function say(text, opts = {}) {
  const clean = cleanText(text);
  const { rate = 1, force = false, onDuration } = opts || {};
  const volume = Math.max(0, Math.min(1, opts?.volume ?? 1)); // 소리 체크처럼 크기를 바꿔 들려줄 때만 준다
  const _onStart = opts?.onStart;
  const _onEnd = opts?.onEnd;
  const onStart = (dur, a) => {
    try { window.dispatchEvent(new CustomEvent('liplab:tts-start', { detail: { duration: dur || 0, rate } })); } catch { /* ignore */ }
    return _onStart?.(dur, a);
  };
  const onEnd = (r) => {
    try { window.dispatchEvent(new CustomEvent('liplab:tts-end')); } catch { /* ignore */ }
    return _onEnd?.(r);
  };
  stop();
  if (!clean) {
    return Promise.resolve({ duration: 0, played: false, source: 'silent', key: '' });
  }
  if (!force && isSilentPref()) {
    const known = getKnownDuration(clean) || Math.max(0.6, clean.length * 0.16);
    onDuration?.(known);
    return Promise.resolve({ duration: known, played: false, source: 'silent', key: keyOf(clean) });
  }

  const key = keyOf(clean);
  const canUseFile = typeof document !== 'undefined' && location.protocol !== 'file:' && has(clean);

  if (!canUseFile) {
    return speakSynth(clean, { rate, volume, onStart, onEnd });
  }

  const ext = preferredExt();
  const knownDur = getKnownDuration(clean);
  if (knownDur > 0) onDuration?.(knownDur);

  const playWithExt = (tryExt) => new Promise((resolve) => {
    const audio = getOrCreateAudio(key, tryExt);
    activeAudio = audio;
    const appliedRate = setRatePreservePitch(audio, rate);
    audio.volume = volume;
    try { audio.currentTime = 0; } catch { /* ignore */ }

    let settled = false;
    const cleanupListeners = () => {
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onErr);
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      if (activeAudio === audio) activeAudio = null;
      if (activeCancel === cancel) activeCancel = null;
      onEnd?.(result);
      resolve(result);
    };
    const cancel = () => {
      try { audio.pause(); audio.currentTime = 0; } catch { /* ignore */ }
      const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
      finish({ duration: dur || 0, played: false, source: 'file', key, audio });
    };
    activeCancel = cancel;

    const onMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        KNOWN_KEYS[key] = Number(audio.duration.toFixed(3));
        onDuration?.(audio.duration);
      }
    };
    const onEnded = () => {
      const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
      finish({ duration: dur || 0, played: true, source: 'file', key, audio });
    };
    const onErr = () => {
      cleanupListeners();
      if (activeAudio === audio) activeAudio = null;
      if (activeCancel === cancel) activeCancel = null;
      if (tryExt === 'm4a') {
        playWithExt('ogg').then(resolve);
      } else {
        missingKeys.add(key);
        speakSynth(clean, { rate: appliedRate, volume, onStart, onEnd }).then(resolve);
      }
    };

    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onErr);

    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      onDuration?.(audio.duration);
    }

    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        removeUnlockBanner();
        const dur = (Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : knownDur;
        onStart?.(dur || 0, audio);
      }).catch((err) => {
        if (settled) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError') {
          showUnlockPrompt(() => { say(clean, opts); });
          finish({ duration: knownDur || 0, played: false, blocked: true, source: 'file', key, audio });
        } else if (name === 'AbortError') {
          finish({ duration: knownDur || 0, played: false, source: 'file', key, audio });
        } else {
          onErr();
        }
      });
    } else {
      onStart?.(knownDur || 0, audio);
    }
  });

  return playWithExt(ext);
}

// 전역 노출: window.liplabSay (+ liplabStop, liplabPreload)
if (typeof window !== 'undefined') {
  const api = Object.assign(
    (text, opts) => say(text, opts),
    { say, stop, preload, has, keyOf, getKnownDuration, syncSpeed },
  );
  window.liplabSay = api;
  window.liplabStop = stop;
  window.liplabPreload = preload;
}

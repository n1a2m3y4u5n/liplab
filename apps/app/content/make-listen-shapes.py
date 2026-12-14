"""듣기 소리 모양 데이터 만들기 → apps/app/web/data/listen-shapes.json
실행(ming3 환경: numpy·soundfile 필요):  python apps/app/content/make-listen-shapes.py
읽는 것: 개발용 합성 음성 폴더(기본 D:/work/liplab-dev-assets/tts-ming, git 밖)의 manifest.json 과 <key>.ogg
쓰는 것: 키 → {d: 길이(초), p: 봉우리, s: 첫소리/모음 경계(0~1, 한 글자 소리만)}

방법
- p: 20 ms 칸마다 실제 소리의 RMS 크기. 파일 길이 전체를 덮으므로 칸 수 = round(길이 × 50)이고 i번째 칸은 시각 i×20 ms.
  값은 (RMS ÷ 파일에서 가장 큰 RMS)^0.6 을 0~1로, 소수 2자리. 아주 조용한 소리(가장 큰 RMS가 -50 dBFS 아래)는 기준을 고정해
  '조용함'이 크게 부풀지 않게 한다.
- s: 한 글자 소리 가운데 첫소리가 ㅅㅆㅎㅈㅉㅊㄱㄲㄷㄸㅂㅃㅋㅌㅍㄴㅁㄹ 인 것만. 10 ms 칸의 RMS와 영교차율(ZCR)로 모음이 시작되는
  첫 칸(RMS가 최대의 35% 이상이고 ZCR 0.15 미만이 3칸 이어짐)을 찾아 파일 길이로 나눈다(에너지 기반, 강제 정렬 아님).
"""
import json, os, sys
import numpy as np
import soundfile as sf

SRC = os.environ.get('LIPLAB_TTS_DIR', 'D:/work/liplab-dev-assets/tts-ming')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'data', 'listen-shapes.json')
CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
KIND = set('ㅅㅆㅎㅈㅉㅊㄱㄲㄷㄸㅂㅃㅋㅌㅍㄴㅁㄹ')


def cho_of(ch):
    c = ord(ch) - 0xAC00
    return CHO[c // 588] if 0 <= c <= 11171 else ''


def frames(x, sr, ms):
    w = int(sr * ms / 1000)
    n = len(x) // w
    return x[:n * w].reshape(n, w), w


def peaks(x, sr):
    f, _ = frames(x, sr, 20)
    n_bins = max(1, round(len(x) / sr * 50))
    rms = np.sqrt(np.mean(f ** 2, axis=1) + 1e-12)
    if len(rms) < n_bins:
        rms = np.pad(rms, (0, n_bins - len(rms)))
    rms = rms[:n_bins]
    mx = float(rms.max())
    ref = mx if mx > 10 ** (-50 / 20) else 10 ** (-50 / 20)
    return np.clip(rms / ref, 0, 1) ** 0.6


def split_of(x, sr):
    f, w = frames(x, sr, 10)
    rms = np.sqrt(np.mean(f ** 2, axis=1) + 1e-12)
    zcr = np.mean(np.abs(np.diff(np.signbit(f), axis=1)), axis=1)
    mx = rms.max()
    on = np.where(rms > 0.1 * mx)[0]
    if not len(on):
        return None
    for i in range(on[0], len(rms) - 2):
        if all(rms[i + k] > 0.35 * mx and zcr[i + k] < 0.15 for k in range(3)):
            return i * w / sr / (len(x) / sr)
    return None


def read_av(path):
    # libsndfile 이 못 여는 옛 ogg 는 PyAV(eval 환경)로 m4a 를 읽는다
    import av
    c = av.open(path)
    parts = [f.to_ndarray().astype('float32').mean(0) for f in c.decode(audio=0)]
    return np.concatenate(parts), c.streams.audio[0].rate


man = json.load(open(os.path.join(SRC, 'manifest.json'), encoding='utf-8'))
out = {}
bad = []
for it in man['items']:
    p = os.path.join(SRC, it['key'] + '.ogg')
    if not os.path.exists(p):
        continue
    try:
        x, sr = sf.read(p, dtype='float32')
    except Exception:
        try:
            x, sr = read_av(os.path.join(SRC, it['key'] + '.m4a'))
        except Exception:
            bad.append(it['text'])
            continue
    x = x if x.ndim == 1 else x.mean(1)
    d = len(x) / sr
    e = {'d': round(d, 3), 'p': [round(float(v), 2) for v in peaks(x, sr)]}
    t = it['text'].strip()
    if len(t) == 1 and cho_of(t) in KIND:
        s = split_of(x, sr)
        if s is not None:
            e['s'] = round(float(s), 3)
    out[it['key']] = e
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('{\n' + ',\n'.join(f'"{k}":{json.dumps(v, separators=(",", ":"))}' for k, v in out.items()) + '\n}\n')
print('읽지 못한 소리', len(bad), bad[:10])
print(len(out), 'shapes', os.path.getsize(OUT), 'bytes', sum(1 for v in out.values() if 's' in v), 'with split')

"""aac32·aac16·opus16·opus8 조건: 'clean' 녹음을 휴대폰 압축(AAC-LC 32/16 kbps, Opus 16/8 kbps)에 한 번 통과시켜 16kHz 모노로 되돌린다.
실행: envs/eval 의 python -I codec.py <var/robust>  (PyAV 필요)"""
import sys
from fractions import Fraction
from pathlib import Path
import av, numpy as np, soundfile as sf
VAR = Path(sys.argv[1])
SPEC = {'aac32': ('aac', 32000), 'aac16': ('aac', 16000), 'opus16': ('libopus', 16000), 'opus8': ('libopus', 8000)}

def roundtrip(y, codec, br):
    rate = 48000 if codec == 'libopus' else 16000
    import io
    buf = io.BytesIO(); fmt = 'ogg' if codec == 'libopus' else 'adts'
    oc = av.open(buf, 'w', format=fmt); st = oc.add_stream(codec, rate=rate); st.bit_rate = br; st.layout = 'mono'
    x = y if rate == 16000 else np.interp(np.arange(int(len(y) * 3)) / 3, np.arange(len(y)), y).astype(np.float32)
    fr = av.AudioFrame.from_ndarray(x[None].astype(np.float32), format='fltp', layout='mono'); fr.sample_rate = rate
    for p in st.encode(fr): oc.mux(p)
    for p in st.encode(None): oc.mux(p)
    oc.close(); buf.seek(0)
    ic = av.open(buf); parts = [f.to_ndarray().astype('float32').mean(0) for f in ic.decode(audio=0)]; sr = ic.streams.audio[0].rate
    z = np.concatenate(parts)
    if sr != 16000: z = z[::sr // 16000] if sr % 16000 == 0 else np.interp(np.arange(int(len(z) * 16000 / sr)) * sr / 16000, np.arange(len(z)), z)
    return z.astype(np.float32)

n = 0
for cond, (codec, br) in SPEC.items():
    for f in (VAR / 'takes' / cond).rglob('*.wav'):
        y, _ = sf.read(f, dtype='float32'); z = roundtrip(y, codec, br)
        z = np.pad(z, (0, max(0, len(y) - len(z))))[:len(y)] if abs(len(z) - len(y)) < 4000 else z
        sf.write(f, z, 16000, subtype='PCM_16'); n += 1
print('codec files', n)

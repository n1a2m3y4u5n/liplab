import wave, sys, numpy as np
Q = sys.argv[1]
for n in ('bad1', 'ok1'):
    w = wave.open(f'{Q}/{n}.wav'); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32)
    print(n, 'peak', round(float(np.abs(x).max() / 32768), 3), 'rms dB', round(float(20 * np.log10(np.sqrt(((x / 32768) ** 2).mean()))), 1))
    X = np.fft.rfft(x); Y = np.zeros(len(x) * 3 // 2 + 1, complex); Y[:len(X)] = X; y = (np.fft.irfft(Y, len(x) * 3) * 3).astype(np.float32)
    y = np.concatenate([np.zeros(4800, np.float32), y, np.zeros(48000 * 4, np.float32)])
    o = wave.open(f'{n}-48kpad.wav', 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(48000); o.writeframes(np.clip(y, -32768, 32767).astype(np.int16).tobytes()); o.close()

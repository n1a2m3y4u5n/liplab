import { CC_DEV_RIG, METAHUMAN_RIG, type RigProfile } from '@liplab/avatar-motion';

/**
 * 개발용 두상. Vite 개발 서버(vite.config.ts devModel)만 내어 주고 배포 빌드에는 절대 들어가지 않는다.
 * - cc: 상용 캐릭터 도구로 만든 대역 두상(realistic_face.glb)
 * - mh: 메타휴먼 DNA → RigLogic → 굽기 → GLB(scripts/metahuman/build_glb.py). LIPLAB 얼굴(MH_Head, 자동 리깅 완료),
 *   UE에서 꺼낸 텍스처(얼굴 색·노멀, 이 색·노멀, 눈 흰자+홍채)를 넣었다
 */
export type HeadName = 'cc' | 'mh';
export const HEADS: Record<HeadName, { url: string; rig: RigProfile; label: string }> = {
  cc: { url: '/dev-model/realistic_face.glb', rig: CC_DEV_RIG, label: '대역 두상' },
  mh: { url: '/dev-model/mh_head.glb', rig: METAHUMAN_RIG, label: '메타휴먼' },
};
/** 웹에 내어 줄 메타휴먼 두상: mh_head.glb를 meshopt로 압축한 것(텍스처 포함 59MB -> 12MB, scripts/metahuman/README.md) */
export const MH_WEB_URL = '/dev-model/mh_head_web.glb';
export const asHead = (v: string | null): HeadName => (v === 'mh' ? 'mh' : 'cc');
/** 예전 이름: 대역 두상 주소 */
export const DEV_MODEL_URL = HEADS.cc.url;

export type ModelResult = { ok: true; buf: ArrayBuffer; bytes: number; ms: number } | { ok: false; reason: 'missing' | 'offline' };

const cache = new Map<string, Promise<ModelResult>>();

/** Fetch a GLB once per page. Anything that is not a glTF binary (404, an HTML fallback page) counts as missing. */
export function loadDevModel(url: string = DEV_MODEL_URL): Promise<ModelResult> {
  if (!import.meta.env.DEV) return Promise.resolve({ ok: false, reason: 'missing' });
  let p = cache.get(url);
  if (!p) {
    p = (async (): Promise<ModelResult> => {
      const t0 = performance.now();
      try {
        const res = await fetch(url);
        if (!res.ok) return { ok: false, reason: 'missing' };
        const buf = await res.arrayBuffer();
        const magic = buf.byteLength >= 4 ? new DataView(buf).getUint32(0, true) : 0;
        if (magic !== 0x46546c67) return { ok: false, reason: 'missing' }; // 'glTF'
        return { ok: true, buf, bytes: buf.byteLength, ms: performance.now() - t0 };
      } catch {
        cache.delete(url);
        return { ok: false, reason: navigator.onLine ? 'missing' : 'offline' };
      }
    })();
    cache.set(url, p);
  }
  return p;
}

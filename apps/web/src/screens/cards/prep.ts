import { PACKS } from '../../data/curriculum';
import type { PlaceId } from '../../place/places';
import { SCENES, type Scene } from '../practice/scenes';

/**
 * 장소 준비 화면(/cards/place)이 이어 주는 상황 대화 수업. 수업이 열려 있는 곳(병원·은행·회의)만 돌려준다.
 * 장소 '회의·수업'(meeting)은 회의 수업으로 잇는다. 전화 수업은 장소 목록에 '전화' 자리가 없어 학습 탭에서만 연다.
 * 예전 '가기 전에 준비' 타일 목록(PREP)은 대화 탭이 적는 칸 + 아는 곳 칩으로 바뀌어 지웠다(2026-12-09).
 */
export const packFor = (id: PlaceId): Scene | null => {
  const scene = (SCENES as Partial<Record<string, Scene>>)[id];
  return scene && PACKS.find((p) => p.id === id)?.ready ? scene : null;
};

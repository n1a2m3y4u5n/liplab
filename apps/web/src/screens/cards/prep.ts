import { HOSPITAL, PACKS } from '../../data/curriculum';
import type { PlaceId } from '../../place/places';

/**
 * 장소 준비 화면(/cards/place)이 이어 주는 상황 연습 묶음. 묶음이 열려 있는 곳(지금은 병원)만 돌려준다.
 * 예전 '가기 전에 준비' 타일 목록(PREP)은 대화 탭이 적는 칸 + 아는 곳 칩으로 바뀌어 지웠다(2026-12-09).
 */
export const packFor = (id: PlaceId) => (id === 'hospital' && PACKS.find((p) => p.id === 'hospital')?.ready ? HOSPITAL : null);

import { HOSPITAL, PACKS } from '../../data/curriculum';
import { placeById, type PlaceId } from '../../place/places';

/**
 * 가기 전에 준비 (대화 tab): the four places people go most. Every tile opens the same screen, that place's preparation
 * (/cards/place?at=…), so the 대화 tab stays lit (결정 0017-7: one feature, one path). Where a 상황 연습 pack is open
 * (병원), the place screen links to it. The small line counts what is behind the tile, never a promise.
 */
export type Prep = { id: PlaceId; label: string; to: string; line: string };

const TILES: PlaceId[] = ['hospital', 'bank', 'office', 'restaurant'];

/** The 상황 연습 pack a place leads to, when that pack is open. */
export const packFor = (id: PlaceId) => (id === 'hospital' && PACKS.find((p) => p.id === 'hospital')?.ready ? HOSPITAL : null);

export const PREP: Prep[] = TILES.map((id) => {
  const place = placeById(id);
  return {
    id,
    label: place.label,
    to: `/cards/place?at=${place.id}`,
    line: packFor(id) ? `할 일 ${place.tips.length}가지, 말 연습` : `할 일 ${place.tips.length}가지, 부탁 카드`,
  };
});

import { HOSPITAL, PACKS } from '../../data/curriculum';
import { placeById, type PlaceId } from '../../place/places';

/**
 * 가기 전에 준비 (대화 tab): the four places people go most, from the 대화 준비 packs. A ready pack opens its words and
 * practice (/practice/situations/<pack>); until a pack is ready the place opens 자리 고르기 at the matching kind of
 * place, which already has what to do there and a request to carry as a card. The small line counts what is behind
 * the tile, never a promise.
 */
export type Prep = { id: string; label: string; art: string; to: string; line: string | null };

const TILES: { pack: string; label: string; art: string; place: PlaceId }[] = [
  { pack: 'hospital', label: '병원', art: 'hospital', place: 'counter' },
  { pack: 'bank', label: '은행', art: 'bank', place: 'counter' },
  { pack: 'office', label: '관공서', art: 'office-building', place: 'counter' },
  { pack: 'restaurant', label: '식당', art: 'restaurant', place: 'restaurant' },
];

export const PREP: Prep[] = TILES.map((t) => {
  const ready = PACKS.find((p) => p.id === t.pack)?.ready ?? false;
  if (ready && t.pack === 'hospital') {
    return { id: t.pack, label: t.label, art: t.art, to: `/practice/situations/${t.pack}`, line: `말 ${HOSPITAL.phrases.length}개, 연습 ${HOSPITAL.scenarios.length}개` };
  }
  const place = placeById(t.place);
  return { id: t.pack, label: t.label, art: t.art, to: `/cards/place?at=${place.id}`, line: `할 일 ${place.tips.length}가지, 자리 재기` };
});

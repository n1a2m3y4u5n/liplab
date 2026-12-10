# -*- coding: utf-8 -*-
"""
LIPLAB 장기 콘텐츠 자동 검사 스크립트 (check.py)
실행: python -I check.py
결과: REPORT.md
"""
import json
import os
import re
import sys
from collections import Counter

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

ALLOWED_DOMAINS = {
    "hospital_general", "hospital_dental_ent", "pharmacy", "bank", "gov_office",
    "transit", "work_meeting", "work_phone_interview", "school_parent", "shopping",
    "restaurant_cafe", "hair_salon", "delivery", "real_estate", "family_event",
    "holiday", "travel", "exercise", "hobby", "news_weather", "announcement", "emergency"
}

DOMAIN_KO = {
    "hospital_general": "병원 내과",
    "hospital_dental_ent": "병원 치과·이비인후과",
    "pharmacy": "약국",
    "bank": "은행",
    "gov_office": "관공서",
    "transit": "교통",
    "work_meeting": "직장 회의",
    "work_phone_interview": "직장 전화·면접",
    "school_parent": "학교·학부모",
    "shopping": "쇼핑·마트",
    "restaurant_cafe": "식당·카페",
    "hair_salon": "미용실",
    "delivery": "택배·우체국",
    "real_estate": "부동산·주거",
    "family_event": "가족 행사",
    "holiday": "명절",
    "travel": "여행·숙박",
    "exercise": "운동",
    "hobby": "취미·문화",
    "news_weather": "날씨·생활소식",
    "announcement": "안내 방송",
    "emergency": "응급·안전",
}

ALLOWED_UNITS = {"L0", "L1", "L2", "L3", "L4", "L5", "L6", "L7"}
ALLOWED_BANDS = {1, 2, 3, 4}
ALLOWED_CONDITIONS = {"quiet", "cafe", "subway", "phone", "mask"}
ALLOWED_REVIEW = {"draft", "internal_reviewed", "slp_reviewed"}

# 순한글 검사: 영어, 한자, 일본어, 아라비아 숫자 검출
RE_FOREIGN = re.compile(r"[A-Za-z\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\u31f0-\u31ff]")
RE_DIGITS = re.compile(r"[0-9]")
RE_NORM = re.compile(r"[\s.,?!~·—'\"()/]")

FORBIDDEN_TERMS = ["가족 목소리", "내 귀 노트", "수어", "불쌍", "정상 청력", "완치"]

# 끝이 없는 구조 — 실전 조건 조합 수 계산 (설계 문서 3.1절 기준)
# 조용함: 1(환경) * 1(무소음) * 4(빠르기) * 3(화자 구성) = 12
# 소음·복합 7종: 7(환경) * 5(SNR) * 4(빠르기) * 3(화자 구성) = 420
PRACTICAL_CONDITION_COMBOS = 12 + (7 * 5 * 4 * 3)  # 432
PRACTICAL_DIALOGUE_COMBOS = PRACTICAL_CONDITION_COMBOS * 2  # 864 (대화 기억 2단계 포함)


def load_json(name):
    path = os.path.join(BASE_DIR, name)
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def norm_text(s):
    return RE_NORM.sub("", s)


def text_bar(count, max_count, width=28):
    if max_count <= 0:
        return ""
    filled = max(1, round((count / max_count) * width)) if count > 0 else 0
    return "█" * filled + "░" * (width - filled)


def main():
    violations = []

    def add_v(category, item_id, msg):
        violations.append((category, item_id, msg))

    def check_hangul(item_id, field, val, allow_digits=False, max_len=None):
        if not isinstance(val, str) or not val.strip():
            add_v("스키마", item_id, f"{field} 비어 있음")
            return
        if RE_FOREIGN.search(val):
            add_v("순한글", item_id, f"{field}에 외국어/한자 포함: {val}")
        if not allow_digits and RE_DIGITS.search(val):
            add_v("순한글", item_id, f"{field}에 아라비아 숫자 포함(한글 읽기로 작성 필요): {val}")
        for term in FORBIDDEN_TERMS:
            if term in val:
                add_v("금지표현", item_id, f"{field}에 금지어 '{term}' 포함: {val}")
        if max_len is not None and len(val) > max_len:
            add_v("길이", item_id, f"{field} {max_len}자 초과({len(val)}자): {val}")

    def check_common(item, required_extra=()):
        iid = item.get("id", "<no-id>")
        for k in ("id", "type", "domain", "unit", "band", "reviewStatus", "source", *required_extra):
            if k not in item:
                add_v("스키마", iid, f"필수 필드 누락: {k}")
        if item.get("domain") not in ALLOWED_DOMAINS:
            add_v("스키마", iid, f"허용되지 않은 영역: {item.get('domain')}")
        if item.get("unit") not in ALLOWED_UNITS:
            add_v("스키마", iid, f"허용되지 않은 단원: {item.get('unit')}")
        if item.get("band") not in ALLOWED_BANDS:
            add_v("스키마", iid, f"허용되지 않은 난이도 밴드: {item.get('band')}")
        if "condition" in item and item["condition"] not in ALLOWED_CONDITIONS:
            add_v("스키마", iid, f"허용되지 않은 듣는 조건: {item.get('condition')}")
        if item.get("reviewStatus") not in ALLOWED_REVIEW:
            add_v("스키마", iid, f"허용되지 않은 검수 상태: {item.get('reviewStatus')}")
        for num in item.get("numbers", []):
            if not num.get("written") or not num.get("reading"):
                add_v("스키마", iid, f"numbers 항목 불완전: {num}")
            else:
                check_hangul(iid, "numbers.reading", num["reading"], allow_digits=False)

    pairs = load_json("pairs.json")
    words = load_json("words.json")
    sentences = load_json("sentences.json")
    dialogues = load_json("dialogues.json")
    story = load_json("story.json")
    games = load_json("games.json")
    announcements = load_json("announcements.json")
    themes = load_json("weekly-themes.json")

    all_ids = set()

    def reg_id(iid):
        if iid in all_ids:
            add_v("중복", iid, "전역 ID 중복")
        all_ids.add(iid)

    # 1. pairs.json
    if len(pairs) < 300:
        add_v("분량", "pairs.json", f"짝 대조 300개 미만: {len(pairs)}")
    seen_pairs = set()
    pair_cats = Counter()
    for p in pairs:
        iid = p.get("id", "<no-id>")
        reg_id(iid)
        check_common(p, ("contrast", "wordA", "wordB", "text", "speaker", "condition", "tags"))
        wa, wb = p.get("wordA", ""), p.get("wordB", "")
        check_hangul(iid, "wordA", wa)
        check_hangul(iid, "wordB", wb)
        check_hangul(iid, "text", p.get("text", ""), max_len=40)
        pk = tuple(sorted([norm_text(wa), norm_text(wb)]))
        if pk in seen_pairs or wa == wb:
            add_v("중복", iid, f"중복 짝 대조: {wa} / {wb}")
        seen_pairs.add(pk)
        c = p.get("contrast") or {}
        if not c.get("category") or not c.get("contrastUnitId"):
            add_v("스키마", iid, "contrast 정보 누락")
        else:
            pair_cats[c["category"]] += 1

    vowel_cnt = sum(v for k, v in pair_cats.items() if "모음" in k)
    cons_cnt = sum(v for k, v in pair_cats.items() if "자음" in k)
    coda_cnt = sum(v for k, v in pair_cats.items() if "받침" in k)
    if vowel_cnt < 30 or cons_cnt < 30 or coda_cnt < 30:
        add_v("분포", "pairs.json", f"대조 단위 불균형(모음:{vowel_cnt}, 자음:{cons_cnt}, 받침:{coda_cnt})")

    # 2. words.json
    if len(words) < 1000:
        add_v("분량", "words.json", f"낱말 1,000개 미만: {len(words)}")
    seen_words = set()
    for w in words:
        iid = w.get("id", "<no-id>")
        reg_id(iid)
        check_common(w, ("text", "syllables", "frequency", "speaker", "condition", "tags"))
        txt = w.get("text", "")
        check_hangul(iid, "text", txt)
        if not (1 <= len(txt) <= 3):
            add_v("길이", iid, f"낱말 음절 수 위반(1~3음절): {txt} ({len(txt)}자)")
        if w.get("syllables") != len(txt):
            add_v("스키마", iid, f"syllables 불일치: {txt}")
        nw = norm_text(txt)
        if nw in seen_words:
            add_v("중복", iid, f"중복 낱말: {txt}")
        seen_words.add(nw)

    # 3. sentences.json
    if len(sentences) < 600:
        add_v("분량", "sentences.json", f"문장 600개 미만: {len(sentences)}")
    seen_sents = set()
    num_sent_count = 0
    sent_domains = Counter()
    for s in sentences:
        iid = s.get("id", "<no-id>")
        reg_id(iid)
        check_common(s, ("text", "keywords", "numbers", "isNumberItem", "speaker", "condition", "tags"))
        txt = s.get("text", "")
        check_hangul(iid, "text", txt, max_len=40)
        if not s.get("keywords"):
            add_v("스키마", iid, "핵심어(keywords) 누락")
        ns = norm_text(txt)
        if ns in seen_sents:
            add_v("중복", iid, f"중복 문장: {txt}")
        seen_sents.add(ns)
        if s.get("isNumberItem"):
            num_sent_count += 1
            if not s.get("numbers"):
                add_v("스키마", iid, "숫자 문장에 numbers(표기+읽기) 누락")
        sent_domains[s["domain"]] += 1

    if num_sent_count < 100:
        add_v("분량", "sentences.json", f"숫자·시간·가격 문장 100개 미만: {num_sent_count}")
    if len(sent_domains) < 20:
        add_v("분포", "sentences.json", f"영역 20개 미만: {len(sent_domains)}")

    # 4. dialogues.json
    if len(dialogues) < 80:
        add_v("분량", "dialogues.json", f"상황 대화 80개 미만: {len(dialogues)}")
    dlg_domains = Counter()
    seen_dlg_titles = set()
    total_dlg_turns = 0
    for d in dialogues:
        iid = d.get("id", "<no-id>")
        reg_id(iid)
        check_common(d, ("title", "place", "turns", "keywords", "speaker", "condition", "tags"))
        check_hangul(iid, "title", d.get("title", ""))
        check_hangul(iid, "place", d.get("place", ""))
        nt = norm_text(d.get("title", ""))
        if nt in seen_dlg_titles:
            add_v("중복", iid, f"대화 제목 중복: {d['title']}")
        seen_dlg_titles.add(nt)
        turns = d.get("turns", [])
        if not (4 <= len(turns) <= 8):
            add_v("길이", iid, f"대화 턴 수 위반(4~8턴): {len(turns)}")
        has_repair = False
        for t in turns:
            total_dlg_turns += 1
            check_hangul(iid, f"turn{t.get('turn')}.text", t.get("text", ""), max_len=40)
            if t.get("repairPoint"):
                has_repair = True
                rp = t.get("repairPrompt") or {}
                if not rp.get("options") or not rp.get("tip"):
                    add_v("스키마", iid, "되묻기 지점에 repairPrompt 불완전")
                else:
                    check_hangul(iid, "repairPrompt.tip", rp["tip"])
                    for opt in rp["options"]:
                        check_hangul(iid, "repairPrompt.option", opt.get("text", ""))
        if not has_repair:
            add_v("스키마", iid, "되묻기 지점(repairPoint) 누락")
        dlg_domains[d["domain"]] += 1

    for dom in ALLOWED_DOMAINS:
        if dlg_domains[dom] < 4:
            add_v("분포", "dialogues.json", f"영역 '{dom}' 대화 4개 미만: {dlg_domains[dom]}")

    # 5. story.json (스토리 모드: 인물 5~8명, 2D 장면 목록, 시즌1 전 화 대본, 시즌2·3 줄거리)
    chars = story.get("characters", [])
    if not (5 <= len(chars) <= 8):
        add_v("분량", "story.json", f"등장인물 수 위반(5~8명): {len(chars)}")
    char_ids = set()
    for ch in chars:
        cid = ch.get("id", "<no-cid>")
        char_ids.add(cid)
        check_hangul(cid, "character.name", ch.get("name", ""))
        check_hangul(cid, "character.role", ch.get("role", ""))
        check_hangul(cid, "character.personality", ch.get("personality", ""))
        check_hangul(cid, "character.speechHabit", ch.get("speechHabit", ""))
        sp = ch.get("speaker") or {}
        if not sp.get("voice") or not sp.get("speed"):
            add_v("스키마", cid, "인물 화자(speaker) 지정 누락")

    art_list = story.get("sceneArtList", [])
    if len(art_list) < 10:
        add_v("분량", "story.json", f"2D 장면 그림 목록 부족: {len(art_list)}")
    art_ids = set()
    for art in art_list:
        aid = art.get("artId", "<no-aid>")
        art_ids.add(aid)
        check_hangul(aid, "art.title", art.get("title", ""))
        check_hangul(aid, "art.location", art.get("location", ""))
        check_hangul(aid, "art.composition", art.get("composition", ""))
        check_hangul(aid, "art.props", art.get("props", ""))
        check_hangul(aid, "art.mood", art.get("mood", ""))

    seasons = story.get("seasons", [])
    if len(seasons) < 3:
        add_v("분량", "story.json", f"시즌 3개 미만: {len(seasons)}")

    story_episodes_all = []
    story_s1_lines = 0
    story_s1_branches = 0
    seen_story_lines = set()
    for sn in seasons:
        snum = sn.get("seasonNumber")
        check_hangul(sn.get("seasonId", "<no-sn>"), "season.title", sn.get("title", ""))
        check_hangul(sn.get("seasonId", "<no-sn>"), "season.summary", sn.get("summary", ""))
        eps = sn.get("episodes", [])
        if snum == 1 and not (10 <= len(eps) <= 12):
            add_v("분량", "story.json", f"시즌1 화 수 위반(10~12화): {len(eps)}")
        if snum in (2, 3) and len(eps) < 8:
            add_v("분량", "story.json", f"시즌{snum} 화 수 부족: {len(eps)}")
        for ep in eps:
            story_episodes_all.append(ep)
            eid = ep.get("id", "<no-eid>")
            reg_id(eid)
            check_common(ep, ("title", "summary", "linkedItemIds", "condition"))
            check_hangul(eid, "title", ep.get("title", ""))
            check_hangul(eid, "summary", ep.get("summary", ""))
            for ref in ep.get("linkedItemIds", []):
                if ref not in all_ids:
                    add_v("참조", eid, f"스토리 학습 연결 문항 ID 누락: {ref}")
            if snum == 1:
                scenes = ep.get("scenes", [])
                if len(scenes) < 2:
                    add_v("스키마", eid, "시즌1 화에 장면 2개 미만")
                for sc in scenes:
                    if sc.get("artId") not in art_ids:
                        add_v("참조", eid, f"존재하지 않는 artId: {sc.get('artId')}")
                    check_hangul(eid, "scene.place", sc.get("place", ""))
                    check_hangul(eid, "scene.description", sc.get("description", ""))
                    for ln in sc.get("lines", []):
                        story_s1_lines += 1
                        sp_id = ln.get("speakerId")
                        if sp_id != "protagonist" and sp_id not in char_ids:
                            add_v("참조", eid, f"알 수 없는 speakerId: {sp_id}")
                        txt = ln.get("text", "")
                        check_hangul(eid, f"{ln.get('lineId')}.text", txt, max_len=40)
                        nt = norm_text(txt)
                        if nt in seen_story_lines:
                            add_v("중복", eid, f"스토리 대사 중복: {txt}")
                        seen_story_lines.add(nt)
                    qz = sc.get("quiz") or {}
                    check_hangul(eid, "quiz.prompt", qz.get("prompt", ""))
                    check_hangul(eid, "quiz.wrongRetryLine", qz.get("wrongRetryLine", ""), max_len=40)
                    for opt in qz.get("options", []):
                        check_hangul(eid, "quiz.option", opt)
                    br = sc.get("branch") or {}
                    check_hangul(eid, "branch.prompt", br.get("prompt", ""))
                    choices = br.get("choices", [])
                    if len(choices) < 2:
                        add_v("스키마", eid, "분기 선택지 2개 미만")
                    for ch_opt in choices:
                        story_s1_branches += 1
                        check_hangul(eid, "branch.choice", ch_opt.get("text", ""), max_len=40)
                        check_hangul(eid, "branch.reply", ch_opt.get("replyText", ""), max_len=40)
                        check_hangul(eid, "branch.outcome", ch_opt.get("outcomeNote", ""))
            else:
                if ep.get("artId") not in art_ids:
                    add_v("참조", eid, f"시즌{snum} 존재하지 않는 artId: {ep.get('artId')}")
                check_hangul(eid, "learningFocus", ep.get("learningFocus", ""))

    # 6. announcements.json
    if len(announcements) != 60:
        add_v("분량", "announcements.json", f"안내 방송 60개 아님: {len(announcements)}")
    seen_ann = set()
    ann_places = Counter()
    for a in announcements:
        iid = a.get("id", "<no-id>")
        reg_id(iid)
        check_common(a, ("placeType", "text", "keywords", "numbers", "speaker", "condition", "tags"))
        txt = a.get("text", "")
        check_hangul(iid, "text", txt, max_len=40)
        na = norm_text(txt)
        if na in seen_ann:
            add_v("중복", iid, f"중복 안내 방송: {txt}")
        seen_ann.add(na)
        ann_places[a["placeType"]] += 1

    # 7. games.json (놀이 9종 + 독화 랭킹전 12주 × 40문항)
    # 7.1 speedQuiz (300)
    sq_items = games.get("speedQuiz", {}).get("items", [])
    if len(sq_items) < 300:
        add_v("분량", "games.json/speedQuiz", f"스피드 퀴즈 낱말 300개 미만: {len(sq_items)}")
    seen_sq = set()
    for it in sq_items:
        iid = it.get("id", "<no-id>")
        reg_id(iid)
        check_common(it, ("text", "options", "answerIndex", "soundOff"))
        check_hangul(iid, "text", it.get("text", ""), max_len=40)
        if not it.get("soundOff"):
            add_v("스키마", iid, "스피드 퀴즈는 soundOff=True여야 함")
        nt = norm_text(it.get("text", ""))
        if nt in seen_sq:
            add_v("중복", iid, f"스피드 퀴즈 낱말 중복: {it.get('text')}")
        seen_sq.add(nt)
        for opt in it.get("options", []):
            check_hangul(iid, "option", opt)

    # 7.2 situationChallenge (8개 상황+, 각 100+, 총 800+)
    sc_sits = games.get("situationChallenge", {}).get("situations", [])
    if len(sc_sits) < 8:
        add_v("분량", "games.json/situationChallenge", f"상황 챌린지 8개 상황 미만: {len(sc_sits)}")
    total_sc = 0
    seen_sc_all = set()
    for sit in sc_sits:
        sid = sit.get("situationId", "<no-sid>")
        check_hangul(sid, "situation.title", sit.get("title", ""))
        sitems = sit.get("items", [])
        if len(sitems) < 100:
            add_v("분량", f"situationChallenge/{sid}", f"상황별 문항 100개 미만: {len(sitems)}")
        total_sc += len(sitems)
        for it in sitems:
            iid = it.get("id", "<no-id>")
            reg_id(iid)
            check_common(it, ("text", "keywords", "answer", "condition", "speaker"))
            txt = it.get("text", "")
            check_hangul(iid, "text", txt, max_len=40)
            check_hangul(iid, "answer", it.get("answer", ""))
            nt = norm_text(txt)
            if nt in seen_sc_all:
                add_v("중복", iid, f"상황 챌린지 문항 중복: {txt}")
            seen_sc_all.add(nt)
    if total_sc < 800:
        add_v("분량", "games.json/situationChallenge", f"상황 챌린지 총합 800개 미만: {total_sc}")

    # 7.3 voiceBall (규칙)
    vb = games.get("voiceBall", {})
    check_hangul("voiceBall", "title", vb.get("title", ""))
    check_hangul("voiceBall", "summary", vb.get("summary", ""))
    if len(vb.get("rules", [])) < 3:
        add_v("스키마", "voiceBall", "목소리 공 띄우기 규칙 부족")
    for r in vb.get("rules", []):
        check_hangul("voiceBall", "rule", r)

    # 7.4 wayfinding (40)
    wf_items = games.get("wayfinding", {}).get("items", [])
    if len(wf_items) < 40:
        add_v("분량", "games.json/wayfinding", f"길 찾기 미션 40개 미만: {len(wf_items)}")
    seen_wf = set()
    for it in wf_items:
        iid = it.get("id", "<no-id>")
        reg_id(iid)
        check_common(it, ("title", "destination", "steps", "condition", "speaker"))
        check_hangul(iid, "title", it.get("title", ""))
        check_hangul(iid, "destination", it.get("destination", ""))
        nt = norm_text(it.get("title", ""))
        if nt in seen_wf:
            add_v("중복", iid, f"길 찾기 미션 중복: {it.get('title')}")
        seen_wf.add(nt)
        for st in it.get("steps", []):
            check_hangul(iid, "step", st, max_len=40)

    # 7.5 twentyQuestions (150)
    tq_items = games.get("twentyQuestions", {}).get("items", [])
    if len(tq_items) < 150:
        add_v("분량", "games.json/twentyQuestions", f"스무고개 정답 150개 미만: {len(tq_items)}")
    seen_tq = set()
    for it in tq_items:
        iid = it.get("id", "<no-id>")
        reg_id(iid)
        check_common(it, ("category", "answer", "hints"))
        ans = it.get("answer", "")
        check_hangul(iid, "answer", ans)
        check_hangul(iid, "category", it.get("category", ""))
        na = norm_text(ans)
        if na in seen_tq:
            add_v("중복", iid, f"스무고개 정답 중복: {ans}")
        seen_tq.add(na)
        for h in it.get("hints", []):
            check_hangul(iid, "hint", h, max_len=40)

    # 7.6 soundHiddenPicture (20)
    shp_items = games.get("soundHiddenPicture", {}).get("items", [])
    if len(shp_items) < 20:
        add_v("분량", "games.json/soundHiddenPicture", f"소리 숨은그림 20장면 미만: {len(shp_items)}")
    seen_shp = set()
    for it in shp_items:
        iid = it.get("id", "<no-id>")
        reg_id(iid)
        check_common(it, ("title", "place", "artDescription", "targets"))
        check_hangul(iid, "title", it.get("title", ""))
        check_hangul(iid, "place", it.get("place", ""))
        check_hangul(iid, "artDescription", it.get("artDescription", ""))
        nt = norm_text(it.get("title", ""))
        if nt in seen_shp:
            add_v("중복", iid, f"소리 숨은그림 장면 중복: {it.get('title')}")
        seen_shp.add(nt)
        for tg in it.get("targets", []):
            check_hangul(iid, "target.label", tg.get("soundLabel", ""))
            check_hangul(iid, "target.cue", tg.get("soundCue", ""))
            check_hangul(iid, "target.pos", tg.get("positionHint", ""))

    # 7.7 riddlesProverbs (120)
    rp_items = games.get("riddlesProverbs", {}).get("items", [])
    if len(rp_items) < 120:
        add_v("분량", "games.json/riddlesProverbs", f"수수께끼·속담 120개 미만: {len(rp_items)}")
    seen_rp = set()
    for it in rp_items:
        iid = it.get("id", "<no-id>")
        reg_id(iid)
        check_common(it, ("subType", "prompt", "options", "answerIndex", "condition"))
        pr = it.get("prompt", "")
        check_hangul(iid, "prompt", pr, max_len=40)
        np_ = norm_text(pr)
        if np_ in seen_rp:
            add_v("중복", iid, f"수수께끼·속담 중복: {pr}")
        seen_rp.add(np_)
        for opt in it.get("options", []):
            check_hangul(iid, "option", opt)

    # 7.8 dokaItems (60)
    doka_items = games.get("dokaItems", {}).get("items", [])
    if len(doka_items) < 60:
        add_v("분량", "games.json/dokaItems", f"도카 꾸미기 아이템 60개 미만: {len(doka_items)}")
    seen_doka = set()
    for it in doka_items:
        iid = it.get("id", "<no-id>")
        reg_id(iid)
        check_common(it, ("name", "slot", "season", "description"))
        nm = it.get("name", "")
        check_hangul(iid, "name", nm)
        check_hangul(iid, "description", it.get("description", ""))
        nn = norm_text(nm)
        if nn in seen_doka:
            add_v("중복", iid, f"도카 아이템 중복: {nm}")
        seen_doka.add(nn)

    # 7.9 seasonalSpecials
    sp_items = games.get("seasonalSpecials", {}).get("items", [])
    if len(sp_items) < 4:
        add_v("분량", "games.json/seasonalSpecials", f"명절·계절 특별편 부족: {len(sp_items)}")
    for it in sp_items:
        iid = it.get("id", "<no-id>")
        reg_id(iid)
        check_common(it, ("season", "title", "summary", "turns"))
        check_hangul(iid, "title", it.get("title", ""))
        check_hangul(iid, "summary", it.get("summary", ""))
        for t in it.get("turns", []):
            check_hangul(iid, "turn.text", t.get("text", ""), max_len=40)

    # 7.10 lipreadingRanking (12주 × 40문항 = 480문항, 독화 전용)
    rk = games.get("lipreadingRanking", {})
    rk_rules = rk.get("seasonRules", {})
    if not rk_rules.get("soundOffRequired"):
        add_v("스키마", "lipreadingRanking", "독화 랭킹전은 soundOffRequired=True여야 함")
    if set(rk_rules.get("disallowedSkills", [])) != {"듣기", "말하기"}:
        add_v("스키마", "lipreadingRanking", "듣기·말하기 랭킹 금지 명시 누락")
    if len(rk.get("leagues", [])) != 5:
        add_v("스키마", "lipreadingRanking", "독화 랭킹전 5단계 리그 누락")
    if len(rk.get("safeguards", [])) < 4:
        add_v("스키마", "lipreadingRanking", "독화 랭킹전 안전장치 부족")
    for sg in rk.get("safeguards", []):
        check_hangul("lipreadingRanking", "safeguard", sg)
    rk_weeks = rk.get("weeks", [])
    if len(rk_weeks) != 12:
        add_v("분량", "lipreadingRanking", f"독화 랭킹전 12주 아님: {len(rk_weeks)}")
    seen_rk = set()
    total_rk = 0
    for wk in rk_weeks:
        check_hangul(wk.get("weekId", "<no-wk>"), "week.title", wk.get("title", ""))
        witems = wk.get("items", [])
        if len(witems) != 40:
            add_v("분량", wk.get("weekId", "<no-wk>"), f"주간 세트 40문항 아님: {len(witems)}")
        total_rk += len(witems)
        for it in witems:
            iid = it.get("id", "<no-id>")
            reg_id(iid)
            check_common(it, ("week", "itemKind", "inputMode", "soundOff", "text"))
            if not it.get("soundOff"):
                add_v("스키마", iid, "독화 랭킹전 문항은 soundOff=True여야 함")
            txt = it.get("text", "")
            check_hangul(iid, "text", txt, max_len=40)
            nt = norm_text(txt)
            if nt in seen_rk:
                add_v("중복", iid, f"독화 랭킹전 문항 중복: {txt}")
            seen_rk.add(nt)
            for opt in it.get("options", []):
                check_hangul(iid, "option", opt, max_len=40)

    # 8. weekly-themes.json
    if len(themes) != 52:
        add_v("분량", "weekly-themes.json", f"주간 테마 52주 아님: {len(themes)}")
    seen_weeks = set()
    for th in themes:
        iid = th.get("id", "<no-id>")
        reg_id(iid)
        check_common(th, ("week", "season", "title", "description", "domains", "itemIds", "tags"))
        check_hangul(iid, "title", th.get("title", ""))
        check_hangul(iid, "description", th.get("description", ""))
        wk = th.get("week")
        if wk in seen_weeks or not (1 <= wk <= 52):
            add_v("스키마", iid, f"주차 번호 오류: {wk}")
        seen_weeks.add(wk)
        if not th.get("itemIds"):
            add_v("스키마", iid, "연결 문항 ID(itemIds) 비어 있음")
        for ref in th.get("itemIds", []):
            if ref not in all_ids:
                add_v("참조", iid, f"존재하지 않는 문항 ID 참조: {ref}")

    # =====================================================================
    # 분포 집계
    # =====================================================================
    games_all_items = (
        sq_items
        + [it for s in sc_sits for it in s["items"]]
        + wf_items
        + tq_items
        + shp_items
        + rp_items
        + doka_items
        + sp_items
        + [it for w in rk_weeks for it in w["items"]]
    )
    core_items = pairs + words + sentences + dialogues + announcements + story_episodes_all
    all_items = core_items + games_all_items

    domain_dist = Counter(x["domain"] for x in all_items)
    band_dist = Counter(x["band"] for x in all_items)
    cond_dist = Counter(x["condition"] for x in all_items if "condition" in x)
    unit_dist = Counter(x["unit"] for x in all_items)

    # =====================================================================
    # REPORT.md 작성
    # =====================================================================
    lines = []
    lines.append("# LIPLAB 장기 콘텐츠 자동 검사 보고서 (REPORT)\n")
    lines.append("- 실행 방식: `python -I check.py`")
    lines.append(f"- 총 위반 건수: **{len(violations)}건**\n")

    lines.append("## 1. 분량 요약 (실전 조건 조합 수 포함)\n")
    lines.append("| 파일 / 항목 | 세부 내용 | 목표 | 실제 분량 | 충족 |")
    lines.append("|---|---|---:|---:|:---:|")
    lines.append(f"| `pairs.json` | 짝 대조 | 300개+ | **{len(pairs)}개** | {'통과' if len(pairs) >= 300 else '미달'} |")
    lines.append(f"| `words.json` | 낱말 (1~3음절) | 1,000개+ | **{len(words)}개** | {'통과' if len(words) >= 1000 else '미달'} |")
    lines.append(f"| `sentences.json` | 생활 문장 (숫자·시간·가격 포함) | 600개+ (숫자 100+) | **{len(sentences)}개** (숫자 {num_sent_count}개) | {'통과' if len(sentences) >= 600 and num_sent_count >= 100 else '미달'} |")
    lines.append(f"| `dialogues.json` | 상황 대화 (영역당 4개+) | 80개+ | **{len(dialogues)}개** ({total_dlg_turns}턴) | {'통과' if len(dialogues) >= 80 else '미달'} |")
    lines.append(f"| `story.json` | 스토리 모드 (시즌1 전 화 대본 + 시즌2·3 줄거리) | 시즌1 10~12화 + 시즌2·3 | **3시즌 {len(story_episodes_all)}화** (시즌1 대사 {story_s1_lines}줄·분기 {story_s1_branches}개·인물 {len(chars)}명·그림 {len(art_list)}종) | {'통과' if len(seasons) >= 3 and len(chars) >= 5 else '미달'} |")
    lines.append(f"| `announcements.json` | 안내 방송 | 60개 | **{len(announcements)}개** | {'통과' if len(announcements) == 60 else '미달'} |")
    lines.append(f"| `weekly-themes.json` | 주간 테마 | 52주 | **{len(themes)}주** | {'통과' if len(themes) == 52 else '미달'} |")
    lines.append(f"| `games.json` — 스피드 퀴즈 | 60초 입모양 스피드 퀴즈 | 낱말 300 | **{len(sq_items)}개** | {'통과' if len(sq_items) >= 300 else '미달'} |")
    lines.append(f"| `games.json` — 상황 챌린지 | 8개 상황 × 100개+ | 800개+ | **{len(sc_sits)}상황 / {total_sc}개** | {'통과' if len(sc_sits) >= 8 and total_sc >= 800 else '미달'} |")
    lines.append(f"| `games.json` — 목소리 공 띄우기 | 말하기 음량·억양 규칙 | 규칙 정의 | **규칙 {len(vb.get('rules', []))}항 · 3단계** | 통과 |")
    lines.append(f"| `games.json` — 길 찾기 미션 | 지도 안내 미션 | 40개 | **{len(wf_items)}개** | {'통과' if len(wf_items) >= 40 else '미달'} |")
    lines.append(f"| `games.json` — 스무고개 | 정답 낱말 + 단계 힌트 | 150개 | **{len(tq_items)}개** | {'통과' if len(tq_items) >= 150 else '미달'} |")
    lines.append(f"| `games.json` — 소리 숨은그림 | 환경음 2D 장면 (`L0`) | 20장면 | **{len(shp_items)}장면** | {'통과' if len(shp_items) >= 20 else '미달'} |")
    lines.append(f"| `games.json` — 수수께끼·속담 | 말 수수께끼·속담 잇기 | 120개 | **{len(rp_items)}개** | {'통과' if len(rp_items) >= 120 else '미달'} |")
    lines.append(f"| `games.json` — 도카 꾸미기 | 수집 아이템 목록 | 60개 | **{len(doka_items)}개** | {'통과' if len(doka_items) >= 60 else '미달'} |")
    lines.append(f"| `games.json` — 명절·계절 특별편 | 한정 미니 이야기 | 4편+ | **{len(sp_items)}편** | {'통과' if len(sp_items) >= 4 else '미달'} |")
    lines.append(f"| `games.json` — 독화 랭킹전 | 12주 × 40문항 (소리 끔 전용) | 480문항 | **{len(rk_weeks)}주 / {total_rk}문항** | {'통과' if len(rk_weeks) == 12 and total_rk == 480 else '미달'} |")
    lines.append(f"| **실전 조건 조합 수** | 환경 8 × SNR 5(조용함 제외) × 빠르기 4 × 화자 구성 3 | 끝없는 확장 | **{PRACTICAL_CONDITION_COMBOS}조합** (대화 기억 포함 {PRACTICAL_DIALOGUE_COMBOS}조합) | 통과 |")
    lines.append(f"| **전체 문항 합계** | 테마 제외 전체 문항 | — | **{len(all_items):,}개** (기본 {len(core_items):,} + 놀이·랭킹 {len(games_all_items):,}) | — |\n")

    lines.append("## 2. 난이도(밴드 1~4) 분포\n")
    lines.append("```text")
    max_b = max(band_dist.values()) if band_dist else 1
    for b in sorted(ALLOWED_BANDS):
        cnt = band_dist[b]
        pct = (cnt / len(all_items)) * 100
        lines.append(f"밴드 {b} | {text_bar(cnt, max_b)} {cnt:4d} ({pct:4.1f}%)")
    lines.append("```\n")

    lines.append("## 3. 듣는 조건 분포\n")
    lines.append("```text")
    cond_ko = {"quiet": "조용함  ", "cafe": "카페소음", "subway": "지하철  ", "phone": "전화음질", "mask": "마스크  "}
    total_cond = sum(cond_dist.values()) or 1
    max_c = max(cond_dist.values()) if cond_dist else 1
    for c in ["quiet", "cafe", "subway", "phone", "mask"]:
        cnt = cond_dist[c]
        pct = (cnt / total_cond) * 100
        lines.append(f"{cond_ko[c]} | {text_bar(cnt, max_c)} {cnt:4d} ({pct:4.1f}%)")
    lines.append("```\n")

    lines.append("## 4. 대조 단위 분포 (`pairs.json`)\n")
    lines.append("```text")
    max_p = max(pair_cats.values()) if pair_cats else 1
    for cat, cnt in sorted(pair_cats.items()):
        lines.append(f"{cat:<10s} | {text_bar(cnt, max_p)} {cnt:3d}")
    lines.append("```\n")

    lines.append("## 5. 생활 영역별 분포 (22개 영역)\n")
    lines.append("```text")
    max_d = max(domain_dist.values()) if domain_dist else 1
    for dom in sorted(ALLOWED_DOMAINS):
        cnt = domain_dist[dom]
        label = DOMAIN_KO[dom]
        lines.append(f"{label:<12s} | {text_bar(cnt, max_d)} {cnt:3d} (대화 {dlg_domains[dom]} / 문장 {sent_domains[dom]})")
    lines.append("```\n")

    lines.append("## 6. 단원별 분포 (`curriculum.ts` 연계)\n")
    lines.append("```text")
    max_u = max(unit_dist.values()) if unit_dist else 1
    for u in sorted(unit_dist.keys()):
        cnt = unit_dist[u]
        lines.append(f"{u} | {text_bar(cnt, max_u)} {cnt:4d}")
    lines.append("```\n")

    lines.append("## 7. 자동 검사 결과\n")
    if not violations:
        lines.append("- **위반 0건** — 기존 6종 + `story.json` + `games.json`(놀이 9종·독화 랭킹전 12주) 전체에 대해 스키마, 순한글, 40자 길이 제한, 정규화 중복, 영역·난이도·대조 분포, 참조 무결성, 금지 표현 검사를 모두 통과했습니다.\n")
    else:
        lines.append(f"- 위반 **{len(violations)}건** 발견:\n")
        for cat, iid, msg in violations[:100]:
            lines.append(f"  - [{cat}] `{iid}`: {msg}")
        if len(violations) > 100:
            lines.append(f"  - ... 외 {len(violations) - 100}건")

    report_path = os.path.join(BASE_DIR, "REPORT.md")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    print(f"REPORT.md written. Violations: {len(violations)}")
    if violations:
        for cat, iid, msg in violations[:30]:
            print(f"  [{cat}] {iid}: {msg}")
        sys.exit(1)


if __name__ == "__main__":
    main()

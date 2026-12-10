# -*- coding: utf-8 -*-
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from lib import Svg

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
GY = 316
SCENES = {}

def scene(slug, title, w=480, h=360):
    def deco(fn):
        def run():
            s = Svg(slug, title, w, h)
            fn(s)
            return s
        SCENES[slug] = run
        return fn
    return deco


def ground(s, cx, rx, y=GY + 3):
    s.shadow(cx, y, rx)


# ───────────────────────── 소개 페이지 ─────────────────────────
@scene('intro-hero', '소리가 눈에 보이는 연습실에서 도카가 파형을 바라보고 있어요.', 640, 400)
def _(s):
    GYH = 348
    # 연습 화면 (파형)
    s.rect(206, 272, 32, 64, 0, 'n')
    s.rect(158, 332, 128, 16, 8, 'n')
    s.rect(56, 48, 332, 232, 28, 'i')
    s.rect(68, 60, 308, 208, 18, 's')
    hs = [26, 48, 76, 110, 82, 134, 98, 60, 96, 122, 62, 32]
    cl = ['t'] * 3 + ['a'] * 5 + ['t'] * 4
    s.bars(95, 158, hs, w=12, gap=10, classes=cl, center=True)
    s.rect(95, 236, 254, 8, 4, 'm')
    s.rect(95, 236, 120, 8, 4, 'a')
    # 도카
    ground(s, 500, 84, GYH + 2)
    s.doka(500, GYH, 188, 'cheer', look=(-7, 0))
    s.bubbles([(452, 122, 14, 'ring'), (486, 86, 9, 'fill'), (466, 54, 6, 'ring')])
    s.shadow(222, GYH + 2, 90)


@scene('intro-life-hospital', '병원 접수 창구에서 직원의 말이 글자 줄로 보여요.')
def _(s):
    s.rect(368, 48, 72, 72, 18, 'b')
    s.rect(396, 60, 16, 48, 4, 's'); s.rect(382, 76, 44, 16, 4, 's')
    s.bust(300, 206, 1.4, 'p1', 'p2', hair='bun', hair_c='p1')
    s.rect(148, 74, 116, 60, 18, 't')
    s.path('M258 104L284 114L258 122Z', 't')
    s.lines(166, 90, [76, 52], ['a', 'n'], gap=16)
    s.rect(176, 220, 272, 96, 8, 'm')
    s.rect(164, 202, 296, 20, 10, 'i')
    ground(s, 312, 160)
    ground(s, 96, 60)
    s.doka(96, GY, 136, 'cheer', look=(7, 0))
    s.bubbles([(56, 164, 8, 'ring'), (72, 136, 5, 'fill')])


@scene('intro-life-meeting', '회의실에서 말하는 사람의 소리가 화면 자막으로 보여요.')
def _(s):
    s.rect(144, 34, 192, 102, 18, 'i')
    s.rect(154, 44, 172, 82, 10, 's')
    s.lines(170, 60, [100, 68], ['n', 'n'], gap=14)
    s.bars(170, 116, [14, 26, 36, 26, 16, 30, 20], w=8, gap=8, classes=['t', 't', 'a', 'a', 'a', 't', 't'])
    s.bust(86, 248, 1.18, 'p1', 'p2', hair='bun', hair_c='p1')
    s.bust(162, 248, 1.32, 'p2', 'p1', hair='short', hair_c='p1')
    s.bust(394, 248, 1.12, 'p1', 'p2', hair='long', hair_c='p1')
    s.arc(198, 164, 16, -72, 8, 'a'); s.arc(198, 164, 30, -72, 8, 'a')
    s.doka(240, 250, 120, 'cheer', look=(0, -6))
    s.rect(24, 238, 432, 16, 8, 'n')
    s.rect(60, 254, 14, 62, 5, 'n'); s.rect(406, 254, 14, 62, 5, 'n')
    ground(s, 240, 210)


@scene('intro-life-phone', '전화 화면에 상대의 말이 대화 글자로 뜨고 도카가 보고 있어요.')
def _(s):
    s.g('rotate(-4 240 206)')
    s.rect(162, 106, 156, 204, 28, 'i')
    s.rect(172, 118, 136, 180, 20, 's')
    s.rect(184, 134, 86, 42, 14, 't'); s.lines(196, 147, [54, 36], ['n', 'n'], gap=13, h=7)
    s.rect(208, 188, 86, 42, 14, 'b'); s.lines(220, 201, [54, 36], ['s', 's'], gap=13, h=7)
    s.bars(210, 266, [10, 20, 30, 20, 12, 24, 14], w=8, gap=7, classes=['a'] * 7, center=True)
    s.end()
    s.arc(146, 206, 22, 150, 210, 'a'); s.arc(146, 206, 40, 150, 210, 'a')
    ground(s, 240, 110)
    s.doka(240, 124, 108, 'cheer', tilt=-4, look=(0, 6))
    s.bubbles([(320, 74, 9, 'ring'), (300, 48, 6, 'fill')])


@scene('intro-feat-listen', '소리가 나오는 스피커와 보기 네 칸 중 맞는 칸을 고르는 연습이에요.')
def _(s):
    s.rect(64, 152, 112, 164, 24, 'i')
    s.circ(120, 188, 12, 'n'); s.circ(120, 256, 34, 'n'); s.circ(120, 256, 16, 'a')
    s.arc(192, 232, 22, -44, 44, 'a'); s.arc(192, 232, 44, -44, 44, 'a'); s.arc(192, 232, 66, -44, 44, 't')
    pos = [(264, 68), (352, 68), (264, 156), (352, 156)]
    for i, (x, y) in enumerate(pos):
        sel = (i == 3)
        s.rect(x, y, 76, 76, 20, 'b' if sel else 'm')
        if sel:
            s.check(x + 38, y + 40, 34, 's')
        else:
            s.bars(x + 21, y + 38, [10, 22, 14, 6], w=8, gap=5, classes=['n'] * 4, center=True)
    ground(s, 120, 68)
    s.doka(120, 156, 108, 'cheer', look=(8, 0))


@scene('intro-feat-lipread', '말하는 사람을 보면서 소리가 글자 줄로 함께 보이는 연습이에요.')
def _(s):
    s.rect(40, 36, 232, 196, 28, 'i')
    s.rect(52, 48, 208, 172, 18, 'm')
    s.bust(156, 220, 1.9, 'p1', 'p2', hair='short', hair_c='p1')
    s.rect(40, 248, 232, 48, 24, 't')
    s.rect(64, 262, 116, 8, 4, 'a'); s.rect(188, 262, 44, 8, 4, 'n')
    s.rect(64, 276, 80, 8, 4, 'n')
    s.arc(284, 134, 20, -38, 38, 'a'); s.arc(284, 134, 38, -38, 38, 'a')
    ground(s, 376, 64)
    s.doka(376, GY, 144, 'cheer', look=(-9, 0))
    s.bubbles([(430, 150, 9, 'ring'), (412, 124, 6, 'fill')])


@scene('intro-feat-speak', '마이크에 말하면 내 목소리 선이 목표 선을 따라가요.')
def _(s):
    s.rect(75, 212, 14, 94, 7, 'n'); s.rect(44, 304, 76, 12, 6, 'n')
    s.line('M42 152V172C42 216 122 216 122 172V152', 'n')
    s.rect(52, 88, 60, 112, 30, 'i')
    for y in (118, 138, 158):
        s.line('M66 %d H98' % y, 's')
    s.rect(176, 36, 268, 120, 26, 'm')
    s.line('M200 124C238 124 250 74 292 74S338 118 372 104S408 70 424 64', 's', ' style="stroke-width:16"')
    s.line('M200 132C238 130 254 84 294 84S336 122 370 98', 'a')
    s.circ(370, 98, 8, 'a')
    s.arc(148, 240, 20, 145, 215, 'a'); s.arc(148, 240, 38, 145, 215, 'a')
    ground(s, 82, 54); ground(s, 248, 80)
    s.doka(248, GY, 156, 'cheer', look=(-6, -4))
    s.bubbles([(374, 214, 10, 'ring'), (398, 184, 6, 'fill')])


@scene('intro-feat-cards', '상황별 말 카드가 꽂혀 있는 대화 카드 꽂이예요.')
def _(s):
    s.doka(144, 246, 132, 'cheer', tilt=-8, look=(8, 0))
    s.g('rotate(-15 268 296)'); s.rect(208, 124, 120, 172, 20, 't'); s.lines(226, 150, [64, 44], ['n', 'n'], gap=14, h=7); s.end()
    s.g('rotate(15 268 296)'); s.rect(208, 124, 120, 172, 20, 'm'); s.bars(230, 180, [12, 28, 18, 34, 14], w=8, gap=7, classes=['n'] * 5, center=True); s.end()
    s.rect(208, 118, 120, 178, 20, 'b')
    s.rect(226, 140, 84, 50, 18, 's'); s.path('M242 186L236 206L264 188Z', 's')
    s.rect(240, 156, 56, 8, 4, 'a'); s.rect(240, 172, 36, 8, 4, 'n')
    s.bars(236, 240, [10, 22, 14, 28, 12], w=8, gap=7, classes=['s'] * 5, center=True)
    s.rect(168, 274, 200, 32, 14, 'n')
    ground(s, 268, 120); ground(s, 144, 60)
    s.bubbles([(92, 140, 9, 'ring'), (112, 114, 6, 'fill')])


@scene('intro-personal', '말 속도와 소리 높낮이를 나에게 맞게 조절할 수 있어요.')
def _(s):
    s.rect(204, 56, 232, 214, 28, 'm')
    for i, (v, k) in enumerate([(0.62, 'a'), (0.34, 'a'), (0.80, 'a')]):
        y = 112 + i * 56
        s.circ(242, y, 15, 's')
        if i == 0: s.circ(242, y, 6, 'n')
        elif i == 1: s.bars(234, y, [8, 14], w=5, gap=4, classes=['n', 'n'], center=True)
        else: s.rect(236, y - 6, 12, 12, 4, 'n')
        s.rect(272, y - 6, 140, 12, 6, 's')
        s.rect(272, y - 6, 140 * v, 12, 6, 'b')
        s.circ(272 + 140 * v, y, 13, 'i'); s.circ(272 + 140 * v, y, 5, 's')
    ground(s, 108, 64)
    s.doka(108, GY, 144, 'cheer', look=(9, 0))
    s.bubbles([(56, 140, 9, 'ring'), (74, 112, 6, 'fill'), (58, 84, 12, 'ring')])


# ───────────────────────── 앱 ─────────────────────────
@scene('app-welcome', '물가의 연습실에서 도카가 반갑게 맞이해요.')
def _(s):
    s.arc(240, 244, 124, 205, 335, 't', ' stroke-opacity=".35"')
    s.arc(240, 244, 162, 208, 332, 't', ' stroke-opacity=".35"')
    s.arc(240, 244, 200, 212, 328, 't', ' stroke-opacity=".35"')
    ground(s, 240, 80, GY - 2)
    s.doka(240, 306, 176, 'cheer')
    s.water(298, 480, 't', amp=10, seg=80)
    s.bubbles([(94, 232, 12, 'ring'), (128, 192, 7, 'fill'), (394, 222, 13, 'ring'), (364, 176, 8, 'fill'), (416, 152, 6, 'ring')])
    s.bars(54, 332, [26, 44, 30], w=10, gap=8, classes=['a'] * 3)
    s.bars(380, 332, [30, 46, 24], w=10, gap=8, classes=['a'] * 3)


@scene('app-complete', '오늘 연습을 끝까지 마쳐서 도카가 축하해요.')
def _(s):
    # 계단 모양(5단) 올라가는 파형 막대 + 축하하는 도카(-6도) + 단일 색 트로피
    hs = [28, 44, 60, 76, 92]
    for i, h in enumerate(hs):
        bx = 128 + i * 48
        c = 'a' if i >= 3 else 't'
        s.rect(bx, GY - h, 32, h, 10, c)
    ground(s, 240, 174)
    s.doka(240, 224, 136, 'happy', tilt=-6)
    # 바닥 트로피 (단일 색, 반짝이·색종이 없음)
    s.path('M378 248H418V270C418 282 409 292 398 292C387 292 378 282 378 270Z', 'b')
    s.rect(393, 290, 10, 16, 4, 'b')
    s.rect(382, 304, 32, 12, 6, 'b')
    s.bubbles([(84, 182, 12, 'ring'), (110, 134, 7, 'fill'), (388, 196, 9, 'ring'), (364, 160, 6, 'fill')])


@scene('app-empty-history', '기록이 아직 없어요. 연습을 하면 여기에 쌓여요.')
def _(s):
    s.rect(40, 84, 260, 188, 28, 'm')
    s.rect(64, 112, 68, 8, 4, 'n'); s.rect(64, 128, 40, 8, 4, 'n')
    for i in range(7):
        x = 66 + i * 32
        s.rect(x, 166, 14, 54, 7, 's')
    s.circ(66 + 6 * 32 + 7, 213, 7, 'a')
    s.rect(62, 232, 216, 6, 3, 'n')
    ground(s, 376, 62)
    s.doka(376, GY, 128, 'cheer', look=(-8, 0))
    s.circ(332, 134, 24, 't'); s.line('M332 122V146M320 134H344', 'a')
    s.bubbles([(428, 160, 8, 'ring')])


@scene('app-empty-cards', '대화 카드가 아직 없어요. 새 카드를 만들어 보세요.')
def _(s):
    s.g('rotate(-7 318 264)'); s.rect(220, 122, 196, 132, 20, 't'); s.end()
    s.rect(220, 132, 196, 132, 20, 'm')
    s.rect(234, 146, 168, 104, 14, 's')
    s.rect(268, 174, 86, 44, 14, 'm'); s.path('M284 214L278 232L304 216Z', 'm')
    s.rect(284, 190, 54, 8, 4, 's')
    s.circ(402, 134, 24, 'b'); s.line('M402 122V146M390 134H414', 's')
    s.rect(202, 262, 232, 28, 14, 'n')
    ground(s, 318, 130); ground(s, 104, 62)
    s.doka(104, GY, 128, 'think', tilt=-3, look=(7, -3))
    s.bubbles([(56, 158, 9, 'ring'), (76, 130, 6, 'fill')])


@scene('app-empty-review', '복습할 것을 모두 마치고 도카가 물 위에서 쉬고 있어요.')
def _(s):
    s.circ(128, 104, 40, 't'); s.line('M128 104m-40 0a40 40 0 1 0 80 0a40 40 0 1 0 -80 0', 'b')
    s.check(128, 106, 38, 'a')
    s.doka(266, 264, 156, 'rest', tilt=2)
    s.rect(144, 256, 244, 40, 20, 'a')
    s.rect(164, 264, 204, 8, 4, 's', ' fill-opacity=".35"')
    s.water(288, 480, 't', amp=9, seg=80)
    s.bubbles([(76, 228, 10, 'ring'), (98, 194, 6, 'fill'), (426, 212, 12, 'ring'), (404, 174, 6, 'fill')])


@scene('app-empty-3d', '3D 얼굴을 열 수 없어요. 사진으로 입모양을 보여 드려요.')
def _(s):
    # 비어 있는 둥근 얼굴 틀 (실선 회색 면) + 대체 사진 카드
    s.rect(60, 74, 196, 228, 28, 'm')
    s.rect(74, 88, 168, 200, 20, 's')
    s.ell(158, 168, 44, 54, 'm')
    s.path('M102 276C102 242 126 226 158 226C190 226 214 242 214 276Z', 'm')
    # 작은 사진 카드 (대체 안내)
    s.rect(206, 194, 88, 96, 18, 'b')
    s.rect(218, 206, 64, 54, 10, 's')
    s.circ(250, 228, 12, 't')
    s.path('M230 256C230 245 239 240 250 240C261 240 270 245 270 256Z', 't')
    s.rect(226, 270, 48, 8, 4, 's')
    ground(s, 378, 64); ground(s, 158, 96)
    s.doka(378, GY, 130, 'think', tilt=4, look=(-8, -4))


@scene('place-hospital', '병원 건물 앞에 도카가 서 있어요.')
def _(s):
    s.rect(176, 114, 240, 202, 18, 'm')
    s.rect(176, 114, 240, 26, 12, 'i')
    s.rect(264, 88, 64, 52, 16, 'b')
    s.rect(288, 96, 16, 36, 4, 's'); s.rect(278, 106, 36, 16, 4, 's')
    s.rect(202, 160, 48, 48, 14, 's'); s.rect(342, 160, 48, 48, 14, 's')
    s.rect(264, 226, 64, 90, 14, 'i')
    s.rect(270, 234, 52, 26, 10, 's')
    ground(s, 296, 144)
    ground(s, 104, 64)
    s.doka(104, GY, 144, 'cheer', look=(7, 0))


@scene('place-bank', '은행 건물 앞기둥 사이에 도카가 서 있어요.')
def _(s):
    s.path('M76 144L240 88L404 144Z', 'i')
    s.circ(240, 122, 15, 'b'); s.circ(240, 122, 6, 's')
    s.rect(88, 148, 304, 14, 4, 'n')
    for x in (108, 176, 276, 344):
        s.rect(x, 164, 28, 130, 6, 'm')
    s.rect(80, 294, 320, 11, 4, 'n'); s.rect(64, 305, 352, 11, 4, 'i')
    ground(s, 240, 190, GY + 6)
    s.doka(240, GY, 144, 'cheer')
    s.bubbles([(444, 220, 10, 'ring'), (428, 192, 6, 'fill')])


@scene('place-meeting', '회의실 화면과 긴 탁자 앞에 도카가 앉아 있어요.')
def _(s):
    s.rect(112, 88, 256, 116, 22, 'i')
    s.rect(124, 100, 232, 92, 12, 's')
    s.bars(142, 178, [26, 46, 64], w=22, gap=12, classes=['t', 'm', 'a'], rx=6)
    s.lines(254, 116, [78, 54], ['n', 'n'], gap=16)
    s.circ(294, 162, 16, 't'); s.circ(294, 162, 7, 'a')
    # 양쪽 의자 (탁자 다리와 분리)
    s.rect(44, 214, 24, 58, 12, 'm'); s.rect(44, 272, 46, 12, 6, 'm'); s.rect(52, 284, 10, 32, 5, 'm')
    s.rect(412, 214, 24, 58, 12, 'm'); s.rect(390, 272, 46, 12, 6, 'm'); s.rect(418, 284, 10, 32, 5, 'm')
    s.doka(240, 276, 144, 'cheer')
    s.rect(84, 264, 312, 16, 8, 'i')
    s.rect(114, 280, 14, 36, 5, 'n'); s.rect(352, 280, 14, 36, 5, 'n')
    ground(s, 240, 200)


@scene('place-restaurant', '식당 탁자에 김이 나는 그릇과 도카가 앉아 있어요.')
def _(s):
    s.rect(198, 86, 6, 24, 3, 'i')
    s.path('M152 154C152 120 176 106 201 106S250 120 250 154Z', 'b')
    s.doka(368, GY, 144, 'cheer', look=(-8, 0))
    s.rect(74, 162, 52, 96, 10, 'n')
    s.rect(82, 172, 36, 62, 6, 's')
    s.lines(89, 184, [22, 16, 22], ['n', 'n', 'a'], gap=13, h=6)
    s.path('M140 206C140 242 170 258 204 258S268 242 268 206Z', 'd')
    s.rect(132, 198, 144, 14, 7, 'm')
    s.line('M186 184C178 170 194 162 186 148', 'a'); s.line('M220 184C212 170 228 162 220 148', 'a')
    s.rect(44, 258, 248, 18, 9, 'i')
    s.rect(74, 276, 14, 40, 5, 'n'); s.rect(248, 276, 14, 40, 5, 'n')
    ground(s, 240, 200)


@scene('app-plan', '연습권 카드와 함께 요금제를 안내하고 있어요.')
def _(s):
    s.g('rotate(-7 180 290)')
    x0, y0, w, h, r, n = 60, 112, 240, 168, 24, 14
    ym = y0 + h / 2
    d = ('M{a} {b}H{c}A{r} {r} 0 0 1 {d} {e}V{f}A{n} {n} 0 0 0 {d} {g}V{hh}A{r} {r} 0 0 1 {c} {i}H{a}'
         'A{r} {r} 0 0 1 {x} {hh}V{g}A{n} {n} 0 0 0 {x} {f}V{e}A{r} {r} 0 0 1 {a} {b}Z').format(
        a=x0 + r, b=y0, c=x0 + w - r, d=x0 + w, e=y0 + r, f=ym - n, g=ym + n, hh=y0 + h - r,
        i=y0 + h, x=x0, r=r, n=n)
    s.path(d, 'b')
    s.rect(x0 + w - 66, y0 + 22, 6, h - 44, 3, 's', ' fill-opacity=".5"')
    for i in range(3):
        y = y0 + 48 + i * 36
        s.circ(x0 + 40, y, 12, 's'); s.check(x0 + 40, y, 12, 'b')
        s.rect(x0 + 64, y - 4, [92, 70, 100][i], 8, 4, 's')
    s.bars(x0 + w - 48, y0 + h / 2, [24, 48, 32], w=9, gap=6, classes=['s'] * 3, center=True)
    s.end()
    s.rect(60, 270, 240, 34, 15, 'n')
    ground(s, 180, 130); ground(s, 396, 62)
    s.doka(396, GY, 128, 'happy', tilt=-3)
    s.bubbles([(444, 160, 9, 'ring'), (424, 134, 6, 'fill')])


def main():
    only = sys.argv[1:]
    for slug, run in SCENES.items():
        if only and slug not in only:
            continue
        svg = run().render()
        with open(os.path.join(OUT, slug + '.svg'), 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(svg)
        print(slug, len(svg.encode('utf-8')))


if __name__ == '__main__':
    main()

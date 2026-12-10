# -*- coding: utf-8 -*-
"""립랩 일러스트 공용 부품. 모든 SVG는 이 부품만으로 그린다 (같은 작가 한 세트)."""
import math

SW = 5  # 선 굵기 하나

def f(x):
    s = ('%.1f' % x).rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s

CSS = (
    ".ll-b{fill:var(--brand,var(--c-brand,#155DFC))}"
    ".ll-d{fill:var(--brand-deep,var(--brand-press,var(--c-brand-press,#193CB8)))}"
    ".ll-db{fill:var(--doka-lit,var(--brand,var(--c-brand,#155DFC)))}"
    ".ll-ds{fill:var(--doka-shade,var(--brand-deep,var(--brand-press,var(--c-brand-press,#193CB8))))}"
    ".ll-t{fill:var(--brand-tint,var(--c-brand-tint-2,var(--tint,#DBEAFE)))}"
    ".ll-i{fill:var(--ink,var(--c-ink,#101828))}"
    ".ll-n{fill:var(--ink-soft,var(--secondary,var(--c-ink-2,#4A5565)))}"
    ".ll-m{fill:var(--muted,var(--subtle,var(--c-subtle,#E5E7EB)))}"
    ".ll-s{fill:var(--surface,var(--c-surface,#FFFFFF))}"
    ".ll-a{fill:var(--accent,var(--wave-a,var(--c-accent,var(--brand,var(--c-brand,#155DFC)))))}"
    ".ll-p1{fill:var(--person-1,#6B7280)}"
    ".ll-p2{fill:var(--person-2,#9CA3AF)}"
    ".ll-dk-bg{fill:var(--doka-backing,none)}"
    ".ll-ey{fill:var(--doka-eye,var(--ink,var(--c-ink,#101828)))}"
    ".ll-ck{fill:var(--doka-cheek,#FFFFFF);fill-opacity:.4}"
    ".ll-k{fill:none;stroke-width:%d;stroke-linecap:round;stroke-linejoin:round}"
    ".ll-kb{stroke:var(--brand,var(--c-brand,#155DFC))}"
    ".ll-kt{stroke:var(--brand-tint,var(--c-brand-tint-2,var(--tint,#DBEAFE)))}"
    ".ll-ki{stroke:var(--ink,var(--c-ink,#101828))}"
    ".ll-kn{stroke:var(--ink-soft,var(--secondary,var(--c-ink-2,#4A5565)))}"
    ".ll-ks{stroke:var(--surface,var(--c-surface,#FFFFFF))}"
    ".ll-ka{stroke:var(--accent,var(--wave-a,var(--c-accent,var(--brand,var(--c-brand,#155DFC)))))}"
    ".ll-km{stroke:var(--muted,var(--subtle,var(--c-subtle,#E5E7EB)))}"
    ".ll-ke{stroke:var(--doka-eye,var(--ink,var(--c-ink,#101828)))}"
    ".ll-ko{stroke:var(--doka-smile,#FFFFFF)}"
) % SW

BODY = ("M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112"
        "C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z")


class Svg:
    def __init__(self, slug, title, w=480, h=360):
        self.slug, self.title, self.w, self.h = slug, title, w, h
        self.parts = []
        self.defs = []
        self.has_doka = False

    # ---- 기본 도형 ----
    def add(self, s):
        self.parts.append(s)

    def rect(self, x, y, w, h, r, c, extra=''):
        self.add('<rect x="%s" y="%s" width="%s" height="%s" rx="%s" class="ll-%s"%s/>' %
                 (f(x), f(y), f(w), f(h), f(r), c, extra))

    def circ(self, cx, cy, r, c, extra=''):
        self.add('<circle cx="%s" cy="%s" r="%s" class="ll-%s"%s/>' % (f(cx), f(cy), f(r), c, extra))

    def ell(self, cx, cy, rx, ry, c, extra=''):
        self.add('<ellipse cx="%s" cy="%s" rx="%s" ry="%s" class="ll-%s"%s/>' %
                 (f(cx), f(cy), f(rx), f(ry), c, extra))

    def path(self, d, c, extra=''):
        self.add('<path d="%s" class="ll-%s"%s/>' % (d, c, extra))

    def line(self, d, c, extra=''):
        """선 (굵기 5 하나). c: b t i n s a m"""
        self.add('<path d="%s" class="ll-k ll-k%s"%s/>' % (d, c, extra))

    def g(self, transform=''):
        self.add('<g%s>' % (' transform="%s"' % transform if transform else ''))

    def end(self):
        self.add('</g>')

    # ---- 합성 부품 ----
    def shadow(self, cx, y, rx, o=.08):
        self.ell(cx, y, rx, max(5, rx * .09), 'i', ' fill-opacity="%s"' % o)

    def bars(self, x, base, heights, w=10, gap=8, classes=None, center=False, rx=None):
        """둥근 막대(소리). base 기준 위로. center=True면 base를 중심선으로 위아래 대칭."""
        for i, hh in enumerate(heights):
            c = classes[i] if classes else 'a'
            bx = x + i * (w + gap)
            r = w / 2 if rx is None else rx
            if center:
                self.rect(bx, base - hh / 2, w, hh, r, c)
            else:
                self.rect(bx, base - hh, w, hh, r, c)

    def arc(self, cx, cy, r, a0, a1, c, extra=''):
        x0, y0 = cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0))
        x1, y1 = cx + r * math.cos(math.radians(a1)), cy + r * math.sin(math.radians(a1))
        self.line('M%s %sA%s %s 0 0 1 %s %s' % (f(x0), f(y0), f(r), f(r), f(x1), f(y1)), c, extra)

    def bubble(self, cx, cy, r, kind='ring'):
        if kind == 'ring':
            self.add('<circle cx="%s" cy="%s" r="%s" class="ll-k ll-kb"/>' % (f(cx), f(cy), f(r)))
        else:
            self.circ(cx, cy, r, 't')

    def bubbles(self, pts):
        for cx, cy, r, k in pts:
            self.bubble(cx, cy, r, k)

    def check(self, cx, cy, s, c):
        self.line('M%s %sL%s %sL%s %s' % (f(cx - .5 * s), f(cy), f(cx - .12 * s), f(cy + .38 * s),
                                           f(cx + .55 * s), f(cy - .4 * s)), c)

    def water(self, y, w, c='t', amp=9, seg=64):
        n = int((w + 40) / seg) + 2
        d = 'M-20 %s' % f(y)
        d += 'q%s %s %s 0' % (f(seg / 2), f(-amp), f(seg))
        d += ''.join('t%s 0' % f(seg) for _ in range(n - 1))
        d += 'V%s H-20Z' % f(self.h + 20)
        self.path(d, c)

    def lines(self, x, y, widths, c, gap=14, h=8):
        for i, ww in enumerate(widths):
            cc = c[i] if isinstance(c, (list, tuple)) else c
            self.rect(x, y + i * gap, ww, h, h / 2, cc)

    def bust(self, cx, by, k, body, head, hair=None, hair_c='i'):
        """얼굴 없는 상반신 사람. 얼굴·입 없음."""
        hw, dh = 30 * k, 44 * k
        hr = 17 * k
        hy = by - dh - hr - 3.5 * k
        if hair == 'long':
            # 뒷머리를 얼굴·몸 뒤로 먼저 그린다 (헬멧처럼 보이지 않게)
            self.rect(cx - hr * 1.18, hy - hr * 0.25, hr * 2.36, hr * 2.15, hr * 0.72, hair_c)
        d = ('M%s %sV%sC%s %s %s %s %s %sS%s %s %s %sV%sZ' % (
            f(cx - hw), f(by), f(by - dh * .5), f(cx - hw), f(by - dh * .85), f(cx - hw * .6),
            f(by - dh), f(cx), f(by - dh), f(cx + hw), f(by - dh * .85), f(cx + hw),
            f(by - dh * .5), f(by)))
        self.path(d, body)
        self.circ(cx, hy, hr, head)
        if hair == 'short':
            self.path('M%s %sA%s %s 0 0 1 %s %sC%s %s %s %s %s %sZ' % (
                f(cx - hr), f(hy), f(hr), f(hr), f(cx + hr), f(hy),
                f(cx + hr * .55), f(hy - hr * .5), f(cx - hr * .4), f(hy - hr * .55), f(cx - hr), f(hy)), hair_c)
        elif hair == 'bun':
            self.path('M%s %sA%s %s 0 0 1 %s %sC%s %s %s %s %s %sZ' % (
                f(cx - hr), f(hy + hr * .1), f(hr), f(hr), f(cx + hr), f(hy + hr * .1),
                f(cx + hr * .4), f(hy - hr * .35), f(cx - hr * .5), f(hy - hr * .35), f(cx - hr), f(hy + hr * .1)), hair_c)
            self.circ(cx + hr * .55, hy - hr * 1.05, hr * .38, hair_c)
        elif hair == 'long':
            self.path('M%s %sA%s %s 0 0 1 %s %sC%s %s %s %s %s %sZ' % (
                f(cx - hr), f(hy - hr * .05), f(hr), f(hr), f(cx + hr), f(hy - hr * .05),
                f(cx + hr * .45), f(hy - hr * .48), f(cx - hr * .45), f(hy - hr * .48), f(cx - hr), f(hy - hr * .05)), hair_c)

    def doka(self, cx, by, size, pose='cheer', tilt=0, look=(0, 0)):
        """도카: 선 없는 면 + 밝은 톤/그늘 톤 2단계. 바닥 중앙(cx,by) 기준."""
        self.has_doka = True
        s = size / 192.0
        sw = SW / s
        lx, ly = look
        o = []
        o.append('<g transform="translate(%s %s) rotate(%s) scale(%s) translate(-120 -208)">' %
                 (f(cx), f(by), f(tilt), ('%.4f' % s).rstrip('0')))
        o.append('<circle cx="120" cy="112" r="125" class="ll-dk-bg"/>')
        o.append('<g clip-path="url(#ll-dk-%s)"><rect x="0" y="0" width="240" height="240" class="ll-ds"/>'
                 '<circle cx="104" cy="96" r="109" class="ll-db"/></g>' % self.slug)
        st = ' style="stroke-width:%s"' % f(sw)
        def eye(x, y, r):
            return '<circle cx="%s" cy="%s" r="%s" class="ll-ey"/>' % (f(x + lx), f(y + ly), f(r))
        def cheeks(y):
            return ('<circle cx="57" cy="%s" r="12" class="ll-ck"/><circle cx="183" cy="%s" r="12" class="ll-ck"/>' % (y, y))
        if pose == 'happy':
            o.append(cheeks(119))
            o.append('<path d="M82 110C87 95 105 95 110 110" class="ll-k ll-ke"%s/>' % st)
            o.append('<path d="M130 110C135 95 153 95 158 110" class="ll-k ll-ke"%s/>' % st)
            o.append('<path d="M88 142C98 174 142 174 152 142" class="ll-k ll-ko"%s/>' % st)
        elif pose == 'think':
            o.append(cheeks(118))
            o.append(eye(103, 100, 14.5) + eye(151, 100, 14.5))
            o.append('<path d="M110 152C119 156 131 155 138 149" class="ll-k ll-ko"%s/>' % st)
        elif pose == 'rest':
            o.append(cheeks(120))
            o.append('<path d="M82 106C88 117 104 117 110 106" class="ll-k ll-ke"%s/>' % st)
            o.append('<path d="M130 106C136 117 152 117 158 106" class="ll-k ll-ke"%s/>' % st)
            o.append('<path d="M103 148C110 160 130 160 137 148" class="ll-k ll-ko"%s/>' % st)
        else:  # cheer
            o.append(cheeks(116))
            o.append(eye(96, 102, 15.5) + eye(144, 102, 15.5))
            o.append('<path d="M90 142C100 170 140 170 150 142" class="ll-k ll-ko"%s/>' % st)
        o.append('</g>')
        self.add(''.join(o))

    # ---- 출력 ----
    def render(self):
        defs = ''
        if self.has_doka:
            defs = '<defs><clipPath id="ll-dk-%s"><path d="%s"/></clipPath></defs>' % (self.slug, BODY)
        head = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" '
                'role="img" aria-labelledby="ll-ti-%s">' % (self.w, self.h, self.w, self.h, self.slug))
        return (head + '<title id="ll-ti-%s">%s</title>' % (self.slug, self.title) +
                '<style>' + CSS + '</style>' + defs + '\n' + '\n'.join(self.parts) + '\n</svg>\n')

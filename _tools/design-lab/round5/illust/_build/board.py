# -*- coding: utf-8 -*-
"""비교판 HTML 생성: 일러스트 전체 × 테마 3(BC1·BC2·BC3) + 48px 검증줄."""
import os, re, sys, glob
HERE = os.path.dirname(__file__)
ILL = os.path.abspath(os.path.join(HERE, '..'))

THEMES = {
    'BC1 선명한 한 색': dict(canvas='#F3F4F6', v={
        'brand': '#155DFC', 'brand-deep': '#193CB8', 'brand-tint': '#DBEAFE', 'ink': '#101828',
        'ink-soft': '#4A5565', 'surface': '#FFFFFF', 'muted': '#E5E7EB', 'accent': '#155DFC',
        'doka-lit': '#155DFC', 'doka-shade': '#193CB8',
        'doka-eye': '#101828', 'doka-smile': '#FFFFFF', 'doka-cheek': '#FFFFFF'}),
    'BC2 소리가 색이 된다': dict(canvas='#F4F4F5', v={
        'brand': '#3A3A42', 'brand-deep': '#27272A', 'brand-tint': '#E4E4E7', 'ink': '#3A3A42',
        'ink-soft': '#52525C', 'surface': '#FFFFFF', 'muted': '#D4D4D8', 'accent': '#0084D1',
        'doka-lit': '#3A3A42', 'doka-shade': '#18181B', 'doka-backing': '#FFFFFF',
        'doka-eye': '#FFFFFF', 'doka-smile': '#FFA336', 'doka-cheek': '#E17100'}),
    'BC3 따뜻한 주색': dict(canvas='#F5F5F4', v={
        'brand': '#CA3500', 'brand-deep': '#9F2D00', 'brand-tint': '#FFEDD5', 'ink': '#1C1917',
        'ink-soft': '#57534D', 'surface': '#FFFFFF', 'muted': '#E7E5E4', 'accent': '#CA3500',
        'doka-lit': '#CA3500', 'doka-shade': '#9F2D00',
        'doka-eye': '#1C1917', 'doka-smile': '#FFFFFF', 'doka-cheek': '#FFFFFF'}),
}

ORDER = ['intro-hero', 'intro-life-hospital', 'intro-life-meeting', 'intro-life-phone',
         'intro-feat-listen', 'intro-feat-lipread', 'intro-feat-speak', 'intro-feat-cards',
         'intro-personal', 'app-welcome', 'app-complete', 'app-empty-history', 'app-empty-cards',
         'app-empty-review', 'app-empty-3d', 'place-hospital', 'place-bank', 'place-meeting',
         'place-restaurant', 'app-plan']


def load(slug):
    return open(os.path.join(ILL, slug + '.svg'), encoding='utf-8').read()


def prefix(svg, tag):
    """한 페이지에 같은 그림을 여러 번 넣을 때 id 충돌 방지."""
    return svg.replace('ll-dk-', 'll-dk-%s-' % tag).replace('ll-ti-', 'll-ti-%s-' % tag)


def theme_css(i, t):
    return '.th%d{%s;background:%s}' % (i, ';'.join('--%s:%s' % kv for kv in t['v'].items()), t['canvas'])


def build(cols=5, only=None, small=True):
    slugs = [s for s in ORDER if os.path.exists(os.path.join(ILL, s + '.svg'))]
    if only:
        slugs = [s for s in slugs if s in only]
    css = ('*{box-sizing:border-box}body{margin:0;background:#fff;font-family:Pretendard,"Malgun Gothic",sans-serif;color:#101828;max-width:1860px;width:100%%;overflow-x:hidden}'
           'h1{font-size:clamp(22px,3vw,30px);margin:0;padding:28px 24px 6px}p.sub{margin:0;padding:0 24px 18px;font-size:15px;color:#4A5565}'
           'section{margin:0 0 8px}h2{font-size:clamp(18px,2.2vw,22px);margin:0;padding:14px 24px;background:#101828;color:#fff}'
           '.grid{display:grid;grid-template-columns:repeat(%d,minmax(0,1fr));gap:16px;padding:20px 24px 16px}'
           '@media(max-width:1200px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}'
           '@media(max-width:720px){.grid{grid-template-columns:1fr;padding:16px}}'
           '.cell{border-radius:16px;overflow:hidden;background:#fff;display:flex;flex-direction:column;justify-content:space-between}'
           '.cell .art{padding:10px 10px 4px;flex:1;display:flex;align-items:center;justify-content:center}'
           '.cell svg{display:block;width:100%%;height:auto}'
           '.cap{font-size:14px;font-weight:600;padding:8px 14px 10px;color:#4A5565;border-top:1px solid rgba(16,24,40,.06)}'
           '.row48-wrap{padding:4px 24px 26px}'
           '.row48-lbl{font-size:13px;font-weight:600;color:#4A5565;margin-bottom:8px}'
           '.row48{display:flex;flex-wrap:wrap;gap:12px;align-items:center}'
           '.row48 .u{width:48px;height:48px;border-radius:10px;background:#fff;padding:2px;box-sizing:border-box;display:flex;align-items:center;justify-content:center}'
           '.row48 .u svg{width:44px;height:44px;display:block}'
           ) % cols
    body = ['<h1>립랩 일러스트 세트 비교판</h1><p class="sub">테마 3종(BC1·BC2·BC3) × %d장 · 같은 SVG 한 벌에 CSS 변수만 바꿔 렌더링 (각 하단 48px 축소 검증 포함)</p>' % len(slugs)]
    for ti, (name, t) in enumerate(THEMES.items()):
        css += theme_css(ti, t)
        body.append('<section class="th%d"><h2>%s</h2><div class="grid">' % (ti, name))
        for s in slugs:
            body.append('<div class="cell"><div class="art">%s</div><div class="cap">%s</div></div>' % (prefix(load(s), 't%d%s' % (ti, s)), s))
        body.append('</div>')
        if small:
            body.append('<div class="row48-wrap"><div class="row48-lbl">48px 축소 시인성 점검</div><div class="row48">')
            for s in slugs:
                body.append('<div class="u">%s</div>' % (prefix(load(s), 'u%d%s' % (ti, s))))
            body.append('</div></div>')
        body.append('</section>')
    return '<!doctype html><meta charset="utf-8"><style>%s</style>%s' % (css, ''.join(body))


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'board.html')
    open(out, 'w', encoding='utf-8').write(build())
    print(out)

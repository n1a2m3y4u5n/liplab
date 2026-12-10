# -*- coding: utf-8 -*-
"""빠른 점검용: python preview.py out.html [테마번호=0] [열수=3] [slug ...]"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import board
out = sys.argv[1]; ti = int(sys.argv[2]); cols = int(sys.argv[3]); only = sys.argv[4:]
keys = list(board.THEMES.keys())
board.THEMES = {keys[ti]: board.THEMES[keys[ti]]}
open(out, 'w', encoding='utf-8').write(board.build(cols=cols, only=only or None, small=False))

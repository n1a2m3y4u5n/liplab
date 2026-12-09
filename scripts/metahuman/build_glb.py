"""bake_poses.py 결과 폴더를 웹용 GLB 한 파일로 묶는다(numpy만 사용, 외부 glTF 도구 없음).

    python build_glb.py <bake 폴더> <출력.glb> [--meshes head_lod0_mesh,teeth_lod0_mesh] [--poses jawOpen,...]

- 메시마다 glTF 메시 하나. 정점은 layouts.npy(glTF 정점 -> 위치·UV·노멀 색인)로 펼친다.
- 단위: DNA cm -> m(×0.01). 축은 DNA와 glTF가 같다(x 왼쪽, y 위, z 앞).
- UV: DNA(Maya)는 왼쪽 아래가 원점 -> glTF는 (u, 1 - v).
- 표정(자세)은 모프 타깃. 움직인 정점만 담는 희소(sparse) 접근자라서 파일이 작다.
  표정이 그 메시를 안 움직이면 버퍼 없는 접근자(전부 0)를 공유한다.
- 타깃 이름은 mesh.extras.targetNames(three.js가 morphTargetDictionary로 읽는다).
- 재질은 이름만 붙인 기본 PBR. 실제 피부·눈 재질은 앱의 avatar-real/look.ts와 텍스처가 맡는다.
- --textures <폴더>: 메타휴먼 내보내기(dcc 묶음, 또는 UE export_materials가 굳힌 mh-export/tex)의 텍스처를
  재질에 붙여 GLB 안에 넣는다. 파일 이름으로 부위(head·teeth·eye)와 종류(색·노멀·거칠기·그늘)를 가린다(find_textures).
  색은 PNG(색 번짐 없이), 노멀은 JPEG 95(4:4:4) 또는 --normal-png, 거칠기·그늘은 glTF 규칙대로 한 장(R=그늘, G=거칠기)으로.
  얼굴 긴 변은 --tex-size(기본 2048), 이·눈은 --tex-size-small(기본 1024).
- 노멀맵의 초록(G) 방향은 그림에서 직접 판정한다(normal_is_directx). UE에서 꺼낸 노멀은 DirectX식(G 아래)이라 뒤집어 glTF식으로 넣는다.
- 눈: 흰자 그림 가운데에 홍채 그림을 얹어 한 장으로 만든다(eye_image). 메타휴먼 눈 UV는 (0.5, 0.5)가 각막 중심이다.
- 속눈썹: UE 플러그인의 카드 커버리지(T_Eyelashes_<종류>_Coverage, _tools/metahuman/ue/export_lashes.py가 꺼냄)를 알파로 넣어
  알파 블렌드·양면으로 그린다(--lashes, 기본 S_Sparse). 모든 종류가 같은 카드 배치를 쓴다(알파의 99% 이상이 카드 안).
  그림이 없거나 --lashes none이면 속눈썹 메시를 뺀다. 그림 없이 불투명 판으로 그리면 검은 덩어리와 아래 눈꺼풀의 회색 띠가 된다.
- 이 파일이 만드는 GLB는 개발 자산이다. 저장소·앱 번들에 넣지 않는다.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import struct
import sys
from pathlib import Path

import numpy as np

TO_M = 0.01
# 메시 이름 -> (재질 이름, 기본 색). 실제 렌더는 재질 이름으로 부위를 가른다(look.ts의 LookProfile)
MATERIALS = {
    'head': ('MH_Skin_Head', (0.78, 0.6, 0.52, 1.0)),
    'teeth': ('MH_Teeth', (0.92, 0.88, 0.82, 1.0)),
    'saliva': ('MH_Saliva', (1.0, 1.0, 1.0, 0.0)),
    'eyeLeft': ('MH_Eye_L', (0.95, 0.95, 0.95, 1.0)),
    'eyeRight': ('MH_Eye_R', (0.95, 0.95, 0.95, 1.0)),
    'eyeshell': ('MH_EyeShell', (1.0, 1.0, 1.0, 0.0)),
    'eyelashes': ('MH_Eyelash', (0.08, 0.06, 0.05, 1.0)),
    'eyeEdge': ('MH_EyeEdge', (1.0, 1.0, 1.0, 0.0)),
    'cartilage': ('MH_Cartilage', (1.0, 1.0, 1.0, 0.0)),
}
F32, U16, U32 = 5126, 5123, 5125
# 속눈썹 색(선형). UE는 HairMelanin 0.3·HairRedness 0.28로 계산하는데, 웹 조명에서 짙은 밤색이 자연스러웠다
LASH_COLOR = (0.035, 0.022, 0.016)
# 눈가 그늘(UE MI_Face_EyeShell ← MI_eye_occlusion_unified 값, _tools/metahuman/ue/export_lashes.py·probe_occlusion.py로 읽음).
# 면별 (반지름, 경도): 위는 v=0, 아래는 v=1, 바깥 눈구석은 u=0, 안쪽 눈구석은 u=1(glTF UV = UE UV)
EYE_SHADOW = {
    'side': {'outer': (0.0, 0.0), 'inner': (0.2744, 0.708), 'top': (0.7504, 0.4864), 'bottom': (0.0, 0.0)},
    'border': {'outer': (0.102, 0.0), 'inner': (0.2044, 0.3824), 'top': (0.1844, 0.0), 'bottom': (0.05, 0.0)},
    'multiply': 0.25,  # ShadowMultiply
    'tint': 0.901042,  # ShadowTint(회색)
}

# 텍스처 파일 이름 → (부위, 종류). 메타휴먼 내보내기 이름이 판마다 조금씩 달라서 넓게 잡는다.
# UE export_materials는 'MI_<재질>__<텍스처>'로 쓰므로 부위는 '__' 앞(재질), 종류는 '__' 뒤(텍스처)에서 본다.
# 'MI_Face_Teeth'처럼 재질 이름에 Face가 붙어 있어서 이·눈을 머리보다 먼저 본다.
TEX_PART = [('eyelashes', re.compile(r'lash', re.I)),  # 'Eyelashes_L_Curl'이 왼눈으로 잡히지 않게 맨 앞
            ('teeth', re.compile(r'teeth|tooth|mouth', re.I)),
            ('eyeLeft', re.compile(r'eye.*(_l(\b|_)|left)|(_l|left).*eye', re.I)), ('eyeRight', re.compile(r'eye.*(_r(\b|_)|right)|(_r|right).*eye', re.I)),
            ('head', re.compile(r'(head|face|skin)', re.I))]
TEX_KIND = [('coverage', re.compile(r'coverage|opacity', re.I)),
            ('normal', re.compile(r'normal|_nrm|_n(\.|_|$)', re.I)), ('rough', re.compile(r'rough|_r(\.|_|$)', re.I)),
            ('ao', re.compile(r'occlusion|_ao(\.|_|$)', re.I)),
            ('color', re.compile(r'base_?colou?r|albedo|diffuse|colou?r|_bc(\.|_|$)|_d(\.|_|$)', re.I))]
# 바탕 텍스처가 아닌 것: 표정 때만 섞는 주름 노멀(Normal_Animated_WM1~3)·표정 색(BasecolorAnimatedCm1~3), 1픽셀 자리 채움(T_Flat_*),
# 바둑판처럼 반복하는 세부 노멀(DetailNormal), 속옷, 몸. 메타휴먼 Cavity는 그늘(AO)이 아니라 여러 마스크를 묶은 그림이라 쓰지 않는다
# (그늘로 쓰면 얼굴 전체가 평균 0.16배로 어두워진다).
TEX_SKIP = re.compile(r'animated|_wm\d|_cm\d|flat|detail|underwear|cavity|(^|_)body_|(^|_)chest_', re.I)
TEX_EXT = {'.png', '.jpg', '.jpeg', '.tga', '.tif', '.tiff', '.bmp'}


def tex_slot(stem: str) -> tuple[str | None, str | None]:
    """파일 이름(확장자 뺀) → (부위, 종류). 홍채 그림은 종류 앞에 'iris_'를 붙여 흰자와 따로 둔다."""
    mat, _, name = stem.rpartition('__') if '__' in stem else ('', '', stem)
    part = next((k for k, rx in TEX_PART if rx.search(mat or stem)), None)
    kind = next((k for k, rx in TEX_KIND if rx.search(name)), None)
    if kind and re.search(r'iris', name, re.I):
        kind = 'iris_' + kind
    return part, kind


def find_textures(folder: Path) -> dict[str, dict[str, Path]]:
    """폴더 아래(하위 폴더 포함) 텍스처를 {부위: {종류: 경로}}로. 같은 자리에 둘이면 큰 파일(해상도가 높은 쪽)을 쓴다."""
    out: dict[str, dict[str, Path]] = {}
    for f in sorted(folder.rglob('*')):
        if f.suffix.lower() not in TEX_EXT or f.stat().st_size < 1024 or TEX_SKIP.search(f.stem):
            continue
        part, kind = tex_slot(f.stem)
        if not part or not kind:
            continue
        cur = out.setdefault(part, {}).get(kind)
        if cur is None or f.stat().st_size > cur.stat().st_size:
            out[part][kind] = f
    return out


def _fit(im, size: int):
    from PIL import Image
    if max(im.size) > size:
        im = im.copy()
        im.thumbnail((size, size), Image.LANCZOS)
    return im


def _save(im, fmt: str) -> bytes:
    b = io.BytesIO()
    if fmt == 'png':
        im.save(b, 'PNG', optimize=True)
    else:  # 4:4:4: 색 번짐 없이(노멀은 채널끼리 섞이면 안 된다)
        im.save(b, 'JPEG', quality=95, subsampling=0, optimize=True)
    return b.getvalue()


def encode_image(path: Path, size: int, fmt: str, mode: str = 'RGB') -> bytes:
    from PIL import Image  # 텍스처를 넣을 때만 필요
    return _save(_fit(Image.open(path).convert(mode), size), fmt)


def normal_is_directx(rgb) -> bool:
    """노멀맵이 DirectX식(G = 그림 아래쪽)인지 그림에서 판정한다.
    진짜 높이장에서 나온 기울기는 회전(curl)이 0이다. G를 위/아래로 읽은 두 경우의 회전량을 비교해 작은 쪽을 고른다.
    UE 5.8 얼굴·이·눈·몸 노멀 넷 모두 DirectX 쪽이 1.5~2.3배 작았다(2026-12-09)."""
    import numpy as np
    a = np.asarray(rgb, dtype=np.float32) / 127.5 - 1.0
    h, w = a.shape[:2]
    a = a[h // 8: h - h // 8, w // 8: w - w // 8]  # 가장자리(UV 바깥 빈칸) 빼고
    nz = np.maximum(a[..., 2], 0.2)
    gx = -a[..., 0] / nz
    curl = {}
    for name, sgn in (('gl', 1.0), ('dx', -1.0)):
        gr = sgn * a[..., 1] / nz  # 그림 아래 방향(행) 기울기: glTF(+Y 위)면 +ny/nz
        curl[name] = float(np.abs(np.diff(gx, axis=0)[:, :-1] - np.diff(gr, axis=1)[:-1, :]).mean())
    return curl['dx'] < curl['gl']


def normal_image(path: Path, size: int, fmt: str, flip: str = 'auto') -> tuple[bytes, bool]:
    """glTF식(+Y 위) 노멀맵. flip: auto(그림으로 판정)·dx(뒤집음)·gl(그대로)."""
    from PIL import Image, ImageOps
    im = _fit(Image.open(path).convert('RGB'), size)
    dx = normal_is_directx(im) if flip == 'auto' else flip == 'dx'
    if dx:
        r, g, b = im.split()
        im = Image.merge('RGB', (r, ImageOps.invert(g), b))
    return _save(im, fmt), dx


def teeth_image(path: Path, size: int, whiten: float) -> bytes:
    """이 색 그림에서 법랑질(밝고 채도 낮은 픽셀)만 채도를 줄이고 조금 밝힌다. 잇몸·혀(채도 높음)는 그대로.
    UE의 이 재질은 셰이더에서 이 색을 보정하는데 그림에는 그 보정이 없어서, 그대로 쓰면 앞니가 누런 카키색으로 보였다
    (렌더 155,141,119, 2026-12-09). 채도를 whiten만큼 줄이고 밝기를 1 + 0.25·whiten배로.
    whiten 0.6: 앞니 평균 204,177,148 → 약 218,206,193(상아색. 더 하얗게 하면 라미네이트처럼 보인다)."""
    import numpy as np
    from PIL import Image
    im = _fit(Image.open(path).convert('RGB'), size)
    if whiten <= 0:
        return _save(im, 'png')
    a = np.asarray(im, dtype=np.float32) / 255
    mx, mn = a.max(2), a.min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-4)

    def ss(e0, e1, x):
        t = np.clip((x - e0) / (e1 - e0), 0, 1)
        return t * t * (3 - 2 * t)

    m = (ss(0.5, 0.68, mx) * (1 - ss(0.3, 0.42, sat)))[..., None]
    lum = (a * [0.2126, 0.7152, 0.0722]).sum(2, keepdims=True)
    b = np.clip((a + (lum - a) * whiten * m) * (1 + 0.25 * whiten * m), 0, 1)
    return _save(Image.fromarray((b * 255 + 0.5).astype(np.uint8), 'RGB'), 'png')


def skin_image(path: Path, size: int, spots: float) -> bytes:
    """얼굴 색에서 작은 점(갈색·붉은 반점)만 둘레 피부색으로 메운다. 사진 보정의 잡티 지우기와 같은 일.

    - 그림의 점은 렌더에서 볼·턱·입가의 붉은 점으로 보였다(디자인 검토 2026-12-09, 학습 앱에서 여드름처럼 읽힌다).
    - 둘레 중앙값(1024²에서 13px 창)보다 밝기가 6/spots % 넘게 어두운 작은 덩어리(1024²에서 가로세로 13px·넓이 90px 이하)만 고른다.
    - 입술·입꼬리와 콧구멍 둘레(6px)는 건드리지 않는다: 독화에서 입꼬리 그늘과 입술 선이 모양을 말한다.
    - 피부 결(땀구멍)은 노멀맵이 맡아서 그대로다. spots 0이면 그림 그대로.
    """
    from PIL import Image
    im = _fit(Image.open(path).convert('RGB'), size)
    if spots <= 0:
        return _save(im, 'png')
    from scipy import ndimage
    a = np.asarray(im).astype(np.float32) / 255
    s = im.size[0] / 1024
    lw = np.array([0.2126, 0.7152, 0.0722], np.float32)
    med = np.stack([ndimage.median_filter(a[..., c], size=max(5, round(13 * s)) | 1) for c in range(3)], -1)
    lum, mlum = a @ lw, med @ lw
    cand = ((mlum - lum) / np.maximum(mlum, 1e-3) > 0.06 / spots) & (mlum > 0.3)
    lip = (med[..., 0] - med[..., 1]) / np.maximum(med[..., 0], 1e-3) > 0.33
    guard = ndimage.binary_dilation(lip | (mlum <= 0.3), iterations=max(1, round(6 * s)))
    lab, n = ndimage.label(cand)
    keep = np.zeros(n + 1, bool)
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        part = lab[sl] == i
        small = max(part.shape) <= 13 * s and part.sum() <= 90 * s * s
        keep[i] = small and not guard[sl][part].any()
    mask = ndimage.binary_dilation(keep[lab], iterations=1)
    soft = np.clip(ndimage.gaussian_filter(mask.astype(np.float32), 0.8) * 1.6, 0, 1)[..., None]
    out = a * (1 - soft) + med * soft
    print(f'  얼굴 점 지우기: {int(keep.sum())}개, {int(mask.sum())}px')
    return _save(Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)), 'png')


def lash_image(coverage: Path, size: int) -> bytes:
    """속눈썹 카드: RGB는 흰색(색은 재질 baseColorFactor), 알파 = 커버리지.
    UE M_Eyelashes_Cards도 불투명도 = 커버리지^Exp(1.0) × Opacity(1.0)이고 색은 HairMelanin·HairRedness로 계산한다."""
    from PIL import Image
    cov = _fit(Image.open(coverage).convert('L'), size)
    white = Image.new('L', cov.size, 255)
    return _save(Image.merge('RGBA', (white, white, white, cov)), 'png')


def eye_shadow_image(size: int, strength: float, p: dict = EYE_SHADOW) -> bytes:
    """눈가 그늘을 겹 메시(eyeshell) UV에 굽는다: RGB 검정, 알파 = 1 − 그늘 계수(조명 없는 재질로 블렌드하면 뒤 색 × 계수).
    UE M_eye_occlusion_unified의 그늘 부분을 그대로 옮긴 식(probe_occlusion.py로 그래프를 덤프해 확인, 2026-12-09):
      구마스크(d, 반지름 R, 경도 H) = saturate((1 − d/R) / (1 − H))      (UE SphereMask)
      s = saturate((1 − Π면(1 − 구마스크)) × Π테두리(1 − 구마스크))²
      계수 = lerp(1, ShadowTint, s) × lerp(1, 1 − ShadowMultiply, s)
    UE는 여기에 장면 색 블러(Blur*)도 섞는데, 웹에는 장면 색을 흐리는 단계가 없어 그늘만 옮긴다. strength는 알파 배율."""
    import numpy as np
    from PIL import Image
    c = (np.arange(size) + 0.5) / size
    v, u = np.meshgrid(c, c, indexing='ij')  # 그림 행 = glTF v(위 = 0)
    dist = {'outer': u, 'inner': 1 - u, 'top': v, 'bottom': 1 - v}

    def sphere(d, r, h):
        return np.clip((1 - d / max(r, 1e-5)) / max(1 - h, 1e-5), 0, 1)

    side = np.ones_like(u)
    border = np.ones_like(u)
    for k, d in dist.items():
        side *= 1 - sphere(d, *p['side'][k])
        border *= 1 - sphere(d, *p['border'][k])
    s = np.clip((1 - side) * border, 0, 1) ** 2
    m = (1 + (p['tint'] - 1) * s) * (1 - p['multiply'] * s)
    a = np.clip((1 - m) * strength, 0, 1)
    zero = Image.new('L', (size, size), 0)
    alpha = Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'L')
    return _save(Image.merge('RGBA', (zero, zero, zero, alpha)), 'png')


def eye_image(sclera: Path, iris: Path | None, size: int, iris_r: float) -> bytes:
    """흰자 그림 가운데에 홍채 그림을 얹는다. 홍채 그림 전체([0,1])가 눈 UV 0.5±iris_r에 놓인다(메타휴먼 눈 셰이더의 IrisUVRadius).
    홍채 그림 반지름 0.45~0.5에서 흰자로 넘어간다(홍채 그림 가장자리가 이미 어두운 띠라서 그대로 쓴다).
    LIPLAB 눈 메시: 각막이 부푼 경계가 UV 반지름 0.10~0.14, 축에서 0.54cm(UV 0.14) → 홍채 지름 약 11mm."""
    import numpy as np
    from PIL import Image
    sc = Image.open(sclera).convert('RGB').resize((size, size), Image.LANCZOS)
    if iris is None:
        return _save(sc, 'png')
    d = max(2, round(2 * iris_r * size))
    ir = Image.open(iris).convert('RGB').resize((d, d), Image.LANCZOS)
    yy, xx = np.mgrid[0:d, 0:d]
    r = np.hypot(xx - (d - 1) / 2, yy - (d - 1) / 2) / d
    t = np.clip((r - 0.45) / 0.05, 0, 1)
    alpha = 1 - t * t * (3 - 2 * t)
    mask = Image.fromarray((alpha * 255).astype(np.uint8), 'L')
    o = (size - d) // 2
    sc.paste(ir, (o, o), mask)
    return _save(sc, 'png')


def orm_image(rough: Path | None, ao: Path | None, size: int) -> bytes:
    """glTF 거칠기 텍스처: G=거칠기, B=금속(0), R=그늘(occlusionTexture가 같은 그림을 읽는다)."""
    from PIL import Image
    src = [Image.open(p).convert('L') for p in (rough, ao) if p]
    w, h = src[0].size
    r = Image.open(ao).convert('L').resize((w, h)) if ao else Image.new('L', (w, h), 255)
    g = Image.open(rough).convert('L').resize((w, h)) if rough else Image.new('L', (w, h), 140)
    im = Image.merge('RGB', (r, g, Image.new('L', (w, h), 0)))
    if max(im.size) > size:
        im.thumbnail((size, size), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=92, optimize=True)
    return b.getvalue()


class Writer:
    def __init__(self):
        self.bin = bytearray()
        self.views: list[dict] = []
        self.accessors: list[dict] = []

    def view(self, data: bytes, target: int | None = None) -> int:
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.bin += data
        self.views.append(v)
        return len(self.views) - 1

    def acc(self, arr: np.ndarray, kind: str, target: int | None = None, minmax: bool = False) -> int:
        arr = np.ascontiguousarray(arr)
        ct = {np.dtype('float32'): F32, np.dtype('uint16'): U16, np.dtype('uint32'): U32}[arr.dtype]
        a = {'bufferView': self.view(arr.tobytes(), target), 'componentType': ct, 'count': int(arr.shape[0]), 'type': kind}
        if minmax:
            a['min'] = [float(x) for x in arr.min(axis=0)]
            a['max'] = [float(x) for x in arr.max(axis=0)]
        self.accessors.append(a)
        return len(self.accessors) - 1

    def sparse_vec3(self, n: int, rows: np.ndarray, vals: np.ndarray, minmax: bool) -> int:
        """n개 정점 중 rows만 값이 있는 VEC3 접근자. rows가 비면 버퍼 없는 0 접근자."""
        a: dict = {'componentType': F32, 'count': n, 'type': 'VEC3'}
        if len(rows):
            it = U16 if n < 65536 else U32
            idx = rows.astype(np.uint16 if it == U16 else np.uint32)
            a['sparse'] = {
                'count': int(len(rows)),
                'indices': {'bufferView': self.view(idx.tobytes()), 'componentType': it},
                'values': {'bufferView': self.view(np.ascontiguousarray(vals, dtype=np.float32).tobytes())},
            }
        if minmax:
            lo = np.minimum(vals.min(axis=0), 0) if len(rows) else np.zeros(3)
            hi = np.maximum(vals.max(axis=0), 0) if len(rows) else np.zeros(3)
            a['min'] = [float(x) for x in lo]
            a['max'] = [float(x) for x in hi]
        self.accessors.append(a)
        return len(self.accessors) - 1


def load_mesh(d: Path):
    g = lambda n: np.load(d / f'{n}.npy')
    return g('positions'), g('uvs'), g('normals'), g('layouts'), g('indices')


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('bake')
    ap.add_argument('out')
    ap.add_argument('--meshes', default='')
    ap.add_argument('--poses', default='')
    ap.add_argument('--no-normals', action='store_true', help='노멀 모프 생략(파일이 더 작아진다)')
    ap.add_argument('--textures', default='', help='텍스처 폴더(메타휴먼 dcc 내보내기, 또는 mh-export/tex: 하위 폴더까지 본다)')
    ap.add_argument('--tex-size', type=int, default=2048, help='얼굴 텍스처 긴 변 상한(px)')
    ap.add_argument('--tex-size-small', type=int, default=1024, help='이·눈 텍스처 긴 변 상한(px)')
    ap.add_argument('--normal-png', action='store_true', help='노멀맵을 JPEG 95 대신 PNG로(얼굴 2048²이 1.7MB → 5MB)')
    ap.add_argument('--normal-y', choices=('auto', 'dx', 'gl'), default='auto', help='노멀맵 G 방향: auto는 그림으로 판정')
    ap.add_argument('--iris-uv-radius', type=float, default=0.15, help='홍채 그림이 덮는 눈 UV 반지름')
    ap.add_argument('--teeth-whiten', type=float, default=0.6, help='이 법랑질 채도 줄이기(0이면 그림 그대로)')
    ap.add_argument('--lashes', default='S_Sparse',
                    help='속눈썹 커버리지 종류(T_Eyelashes_<종류>_Coverage: S_Sparse·S_Fine·S_Thin·L_Curl·L_SlightCurl·L_ThickCurl). '
                         'none이면 속눈썹 메시를 빼고, 그림을 못 찾으면 속눈썹 메시를 뺀다(검은 판 덩어리보다 없는 게 낫다)')
    ap.add_argument('--eye-shadow', type=float, default=1.0,
                    help='눈가 그늘(UE eye occlusion의 그늘 부분) 세기. 1이면 UE 값 그대로(가장 어두운 곳 0.68배), 0이면 넣지 않음')
    ap.add_argument('--skin-spots', type=float, default=1.0,
                    help='얼굴 색의 작은 점(갈색·붉은 반점) 지우기 세기. 1이면 둘레보다 6%% 넘게 어두운 작은 점, 0이면 그림 그대로')
    a = ap.parse_args(argv)
    bake = Path(a.bake)
    man = json.loads((bake / 'manifest.json').read_text(encoding='utf-8'))
    meshes = [m for m in man['meshes'] if not a.meshes or m in a.meshes.split(',')]
    want = [p for p in man['poses'] if not a.poses or p in a.poses.split(',')]
    # 고른 메시 중 하나라도 움직이는 표정만
    poses = [p for p in want if any(man['meshes'][m]['poses'].get(p, {}).get('count', 0) for m in meshes)]

    w = Writer()
    gl_meshes, nodes, materials, mat_ix = [], [], [], {}
    texs = find_textures(Path(a.textures)) if a.textures else {}
    # 속눈썹: 고른 종류의 커버리지만. 텍스처를 넣는 빌드에서 그림이 없으면(또는 none) 속눈썹 메시를 뺀다.
    # 이 캐릭터는 UE에서 속눈썹 종류가 None이라 export_materials가 커버리지 자리에 검정 자리 채움을 넣었다(2026-12-09)
    texs.pop('eyelashes', None)
    if a.textures and a.lashes.lower() != 'none':
        hit = sorted(Path(a.textures).rglob(f'*Eyelashes_{a.lashes}_Coverage.*'))
        if hit:
            texs['eyelashes'] = {'coverage': hit[0]}
    if a.textures and 'eyelashes' not in texs:
        dropped = [m for m in meshes if m.startswith('eyelashes')]
        meshes = [m for m in meshes if m not in dropped]
        if dropped:
            print(f'속눈썹 그림 없음({a.lashes}) -> 메시 뺌: {", ".join(dropped)}')
    images, textures = [], []

    tex_by_hash: dict[str, int] = {}

    def add_tex(data: bytes, mime: str) -> int:
        """같은 그림(왼눈·오른눈)은 한 번만 넣는다."""
        h = hashlib.sha1(data).hexdigest()
        if h in tex_by_hash:
            return tex_by_hash[h]
        images.append({'bufferView': w.view(data), 'mimeType': mime})
        textures.append({'source': len(images) - 1, 'sampler': 0})
        tex_by_hash[h] = len(textures) - 1
        return len(textures) - 1

    ext_used: set[str] = set()

    def dress(m: dict, key: str) -> None:
        """재질에 이 부위 텍스처를 붙인다(없으면 그대로)."""
        if key == 'eyeshell' and a.textures and a.eye_shadow > 0:
            # 눈가 그늘: 조명 없는 검정 + 알파(KHR_materials_unlit). 블렌드하면 흰자·눈꺼풀 가장자리가 그늘 계수만큼 어두워진다
            pbr = m['pbrMetallicRoughness']
            pbr['baseColorTexture'] = {'index': add_tex(eye_shadow_image(256, a.eye_shadow), 'image/png')}
            pbr['baseColorFactor'] = [1.0, 1.0, 1.0, 1.0]
            m['alphaMode'] = 'BLEND'
            m['extensions'] = {'KHR_materials_unlit': {}}
            ext_used.add('KHR_materials_unlit')
            print(f'텍스처 eyeshell: 눈가 그늘(UE eye occlusion 식, 세기 {a.eye_shadow}) 256² 알파')
            return
        t = texs.get(key)
        if not t:
            return
        # 얼굴과 속눈썹은 큰 쪽(속눈썹 가닥은 1024²로 줄이면 흐려져 거의 안 보였다), 이·눈은 작은 쪽
        size = a.tex_size if key in ('head', 'eyelashes') else a.tex_size_small
        nfmt = 'png' if a.normal_png else 'jpg'
        pbr = m['pbrMetallicRoughness']
        used = []
        if 'coverage' in t:  # 속눈썹 카드: 알파 블렌드, 양면, 반사 없이(UE MI의 Specular 0)
            pbr['baseColorTexture'] = {'index': add_tex(lash_image(t['coverage'], size), 'image/png')}
            pbr['baseColorFactor'] = list(LASH_COLOR) + [1.0]
            pbr['roughnessFactor'] = 1.0
            m['alphaMode'] = 'BLEND'
            m['doubleSided'] = True
            used.append(('커버리지(알파)', t['coverage']))
        if 'color' in t:
            if key.startswith('eye'):
                data = eye_image(t['color'], t.get('iris_color'), size, a.iris_uv_radius)
                used += [('색', t['color'])] + ([('홍채', t['iris_color'])] if 'iris_color' in t else [])
            elif key == 'teeth':
                data = teeth_image(t['color'], size, a.teeth_whiten)
                used.append((f'색(법랑질 {a.teeth_whiten})', t['color']))
            elif key.startswith('head'):
                data = skin_image(t['color'], size, a.skin_spots)
                used.append((f'색(점 지우기 {a.skin_spots})', t['color']))
            else:
                data = encode_image(t['color'], size, 'png')
                used.append(('색', t['color']))
            pbr['baseColorTexture'] = {'index': add_tex(data, 'image/png')}
            pbr['baseColorFactor'] = [1.0, 1.0, 1.0, pbr['baseColorFactor'][3]]
        # 눈 노멀(흰자 핏줄·홍채 결)은 화면에서 몇 픽셀이라 넣지 않는다(흰자 노멀만 2048² 17MB)
        if 'normal' in t and not key.startswith('eye'):
            data, dx = normal_image(t['normal'], size, nfmt, a.normal_y)
            m['normalTexture'] = {'index': add_tex(data, f'image/{"png" if nfmt == "png" else "jpeg"}')}
            used.append(('노멀' + (' G뒤집음' if dx else ''), t['normal']))
        if 'rough' in t or 'ao' in t:
            i = add_tex(orm_image(t.get('rough'), t.get('ao'), size), 'image/jpeg')
            if 'rough' in t:
                pbr['metallicRoughnessTexture'] = {'index': i}
                pbr['roughnessFactor'] = 1.0
                used.append(('거칠기', t['rough']))
            if 'ao' in t:
                m['occlusionTexture'] = {'index': i}
                used.append(('그늘', t['ao']))
        print(f'텍스처 {key}: ' + ', '.join(f'{k}={v.parent.name}/{v.name}' for k, v in used))
    stats = []
    for mname in meshes:
        P, UV, N, L, I = load_mesh(bake / man['meshes'][mname]['dir'])
        V = len(L)
        pos = (P[L[:, 0]] * TO_M).astype(np.float32)
        uv = UV[L[:, 1]].astype(np.float32).copy()
        uv[:, 1] = 1.0 - uv[:, 1]
        nrm = N[L[:, 2]].astype(np.float32)
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-8)
        tri = I.reshape(-1)
        if tri.max() >= V:
            sys.exit(f'{mname}: 면 색인이 정점 수를 넘어요({tri.max()} >= {V})')
        attrs = {
            'POSITION': w.acc(pos, 'VEC3', 34962, minmax=True),
            'NORMAL': w.acc(nrm, 'VEC3', 34962),
            'TEXCOORD_0': w.acc(uv, 'VEC2', 34962),
        }
        ind = w.acc(tri.astype(np.uint16 if V < 65536 else np.uint32), 'SCALAR', 34963)
        key = mname.split('_lod')[0]
        mat_name, color = MATERIALS.get(key, (f'MH_{key}', (0.8, 0.8, 0.8, 1.0)))
        if mat_name not in mat_ix:
            mat_ix[mat_name] = len(materials)
            m = {'name': mat_name, 'pbrMetallicRoughness': {'baseColorFactor': list(color), 'metallicFactor': 0.0, 'roughnessFactor': 0.55}}
            if color[3] < 1:
                m['alphaMode'] = 'BLEND'
            dress(m, key)
            materials.append(m)
        prim = {'attributes': attrs, 'indices': ind, 'material': mat_ix[mat_name]}
        # 표정: 위치 색인별 차이값 -> glTF 정점으로 펼친 뒤 0이 아닌 행만
        targets, names, zero_acc, moved = [], [], None, 0
        pos_of = L[:, 0]
        nrm_of = L[:, 2]
        for p in poses:
            info = man['meshes'][mname]['poses'].get(p)
            t = {}
            if info and info.get('count'):
                pdir = bake / man['meshes'][mname]['dir'] / 'poses'
                full = np.zeros((len(P), 3), np.float32)
                full[np.load(pdir / f'{p}.idx.npy')] = np.load(pdir / f'{p}.delta.npy') * TO_M
                dv = full[pos_of]
                rows = np.nonzero(np.abs(dv).max(axis=1) > 0)[0]
                t['POSITION'] = w.sparse_vec3(V, rows, dv[rows], minmax=True)
                moved += 1
                if not a.no_normals and (pdir / f'{p}.nidx.npy').exists():
                    nf = np.zeros((len(N), 3), np.float32)
                    nf[np.load(pdir / f'{p}.nidx.npy')] = np.load(pdir / f'{p}.ndelta.npy')
                    dn = nf[nrm_of]
                    nrows = np.nonzero(np.abs(dn).max(axis=1) > 0)[0]
                    t['NORMAL'] = w.sparse_vec3(V, nrows, dn[nrows], minmax=False)
            else:
                if zero_acc is None:
                    zero_acc = w.sparse_vec3(V, np.zeros(0, int), np.zeros((0, 3), np.float32), minmax=True)
                t['POSITION'] = zero_acc
            if not a.no_normals and 'NORMAL' not in t:
                t['NORMAL'] = zero_acc if zero_acc is not None else w.sparse_vec3(V, np.zeros(0, int), np.zeros((0, 3), np.float32), minmax=False)
            targets.append(t)
            names.append(p)
        mesh = {'name': mname, 'primitives': [prim]}
        if moved:
            prim['targets'] = targets
            mesh['weights'] = [0.0] * len(names)
            mesh['extras'] = {'targetNames': names}
        gl_meshes.append(mesh)
        nodes.append({'name': mname, 'mesh': len(gl_meshes) - 1})
        stats.append((mname, V, len(tri) // 3, moved))

    root = {'name': 'MH_Head', 'children': list(range(len(nodes)))}
    nodes.append(root)
    gltf = {
        'asset': {'version': '2.0', 'generator': 'liplab scripts/metahuman/build_glb.py'},
        **({'extensionsUsed': sorted(ext_used)} if ext_used else {}),
        'scene': 0,
        'scenes': [{'nodes': [len(nodes) - 1]}],
        'nodes': nodes,
        'meshes': gl_meshes,
        'materials': materials,
        **({'images': images, 'textures': textures,
            'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]} if images else {}),
        'accessors': w.accessors,
        'bufferViews': w.views,
        'buffers': [{'byteLength': len(w.bin)}],
        'extras': {'dna': man.get('dna', {}), 'poses': poses},
    }
    js = json.dumps(gltf, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    js += b' ' * ((4 - len(js) % 4) % 4)
    binb = bytes(w.bin) + b'\0' * ((4 - len(w.bin) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binb)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(binb), 0x004E4942) + binb)
    for s in stats:
        print(f'{s[0]}: 정점 {s[1]}, 삼각형 {s[2]}, 표정 {s[3]}')
    print(f'표정 {len(poses)}개 -> {out} ({total / 1e6:.1f} MB)')


if __name__ == '__main__':
    main()

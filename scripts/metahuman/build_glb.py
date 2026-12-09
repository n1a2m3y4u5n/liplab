"""bake_poses.py 결과 폴더를 웹용 GLB 한 파일로 묶는다(numpy만 사용, 외부 glTF 도구 없음).

    python build_glb.py <bake 폴더> <출력.glb> [--meshes head_lod0_mesh,teeth_lod0_mesh] [--poses jawOpen,...]

- 메시마다 glTF 메시 하나. 정점은 layouts.npy(glTF 정점 -> 위치·UV·노멀 색인)로 펼친다.
- 단위: DNA cm -> m(×0.01). 축은 DNA와 glTF가 같다(x 왼쪽, y 위, z 앞).
- UV: DNA(Maya)는 왼쪽 아래가 원점 -> glTF는 (u, 1 - v).
- 표정(자세)은 모프 타깃. 움직인 정점만 담는 희소(sparse) 접근자라서 파일이 작다.
  표정이 그 메시를 안 움직이면 버퍼 없는 접근자(전부 0)를 공유한다.
- 타깃 이름은 mesh.extras.targetNames(three.js가 morphTargetDictionary로 읽는다).
- 재질은 이름만 붙인 기본 PBR. 실제 피부·눈 재질은 앱의 avatar-real/look.ts와 텍스처가 맡는다.
- --textures <폴더>: 메타휴먼 내보내기(export_head.py의 dcc 묶음)의 텍스처를 재질에 붙여 GLB 안에 넣는다.
  파일 이름으로 부위(head·teeth·eye)와 종류(색·노멀·거칠기·그늘)를 가린다. 색은 JPEG, 노멀은 PNG,
  거칠기·그늘은 glTF 규칙대로 한 장(R=그늘, G=거칠기, B=금속 0)으로 묶는다. 긴 변은 --tex-size(기본 2048).
- 이 파일이 만드는 GLB는 개발 자산이다. 저장소·앱 번들에 넣지 않는다.
"""
from __future__ import annotations

import argparse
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

# 텍스처 파일 이름 → (부위, 종류). 메타휴먼 내보내기 이름이 판마다 조금씩 달라서 넓게 잡는다.
TEX_PART = [('head', re.compile(r'(head|face|skin)', re.I)), ('teeth', re.compile(r'teeth|tooth|mouth', re.I)),
            ('eyeLeft', re.compile(r'eye.*(_l\b|left)|(_l|left).*eye', re.I)), ('eyeRight', re.compile(r'eye.*(_r\b|right)|(_r|right).*eye', re.I))]
TEX_KIND = [('normal', re.compile(r'normal|_nrm|_n(\.|_|$)', re.I)), ('rough', re.compile(r'rough|_r(\.|_|$)', re.I)),
            ('ao', re.compile(r'cavity|occlusion|_ao(\.|_|$)', re.I)),
            ('color', re.compile(r'base_?colou?r|albedo|diffuse|colou?r|_bc(\.|_|$)|_d(\.|_|$)', re.I))]
TEX_EXT = {'.png', '.jpg', '.jpeg', '.tga', '.tif', '.tiff', '.bmp'}


def find_textures(folder: Path) -> dict[str, dict[str, Path]]:
    """폴더 아래 텍스처를 {부위: {종류: 경로}}로. 같은 자리에 둘이면 큰 파일(해상도가 높은 쪽)을 쓴다."""
    out: dict[str, dict[str, Path]] = {}
    for f in sorted(folder.rglob('*')):
        if f.suffix.lower() not in TEX_EXT:
            continue
        stem = f.stem
        part = next((k for k, rx in TEX_PART if rx.search(stem)), None)
        kind = next((k for k, rx in TEX_KIND if rx.search(stem)), None)
        if not part or not kind:
            continue
        cur = out.setdefault(part, {}).get(kind)
        if cur is None or f.stat().st_size > cur.stat().st_size:
            out[part][kind] = f
    return out


def encode_image(path: Path, size: int, fmt: str, mode: str = 'RGB') -> bytes:
    from PIL import Image  # 텍스처를 넣을 때만 필요
    im = Image.open(path)
    im = im.convert(mode)
    if max(im.size) > size:
        im.thumbnail((size, size), Image.LANCZOS)
    b = io.BytesIO()
    if fmt == 'png':
        im.save(b, 'PNG', optimize=True)
    else:
        im.save(b, 'JPEG', quality=90, optimize=True)
    return b.getvalue()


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
    ap.add_argument('--textures', default='', help='텍스처 폴더(메타휴먼 dcc 내보내기)')
    ap.add_argument('--tex-size', type=int, default=2048, help='텍스처 긴 변 상한(px)')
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
    images, textures = [], []

    def add_tex(data: bytes, mime: str) -> int:
        images.append({'bufferView': w.view(data), 'mimeType': mime})
        textures.append({'source': len(images) - 1, 'sampler': 0})
        return len(textures) - 1

    def dress(m: dict, key: str) -> None:
        """재질에 이 부위 텍스처를 붙인다(없으면 그대로)."""
        t = texs.get(key)
        if not t:
            return
        pbr = m['pbrMetallicRoughness']
        if 'color' in t:
            pbr['baseColorTexture'] = {'index': add_tex(encode_image(t['color'], a.tex_size, 'jpg'), 'image/jpeg')}
            pbr['baseColorFactor'] = [1.0, 1.0, 1.0, pbr['baseColorFactor'][3]]
        if 'normal' in t:
            m['normalTexture'] = {'index': add_tex(encode_image(t['normal'], a.tex_size, 'png'), 'image/png')}
        if 'rough' in t or 'ao' in t:
            i = add_tex(orm_image(t.get('rough'), t.get('ao'), a.tex_size), 'image/jpeg')
            if 'rough' in t:
                pbr['metallicRoughnessTexture'] = {'index': i}
                pbr['roughnessFactor'] = 1.0
            if 'ao' in t:
                m['occlusionTexture'] = {'index': i}
        print(f'텍스처 {key}: ' + ', '.join(f'{k}={v.name}' for k, v in t.items()))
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

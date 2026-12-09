"""bake_poses.py 결과 폴더를 웹용 GLB 한 파일로 묶는다(numpy만 사용, 외부 glTF 도구 없음).

    python build_glb.py <bake 폴더> <출력.glb> [--meshes head_lod0_mesh,teeth_lod0_mesh] [--poses jawOpen,...]

- 메시마다 glTF 메시 하나. 정점은 layouts.npy(glTF 정점 -> 위치·UV·노멀 색인)로 펼친다.
- 단위: DNA cm -> m(×0.01). 축은 DNA와 glTF가 같다(x 왼쪽, y 위, z 앞).
- UV: DNA(Maya)는 왼쪽 아래가 원점 -> glTF는 (u, 1 - v).
- 표정(자세)은 모프 타깃. 움직인 정점만 담는 희소(sparse) 접근자라서 파일이 작다.
  표정이 그 메시를 안 움직이면 버퍼 없는 접근자(전부 0)를 공유한다.
- 타깃 이름은 mesh.extras.targetNames(three.js가 morphTargetDictionary로 읽는다).
- 재질은 이름만 붙인 기본 PBR. 실제 피부·눈 재질은 앱의 avatar-real/look.ts와 텍스처가 맡는다.
- 이 파일이 만드는 GLB는 개발 자산이다. 저장소·앱 번들에 넣지 않는다.
"""
from __future__ import annotations

import argparse
import json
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
    a = ap.parse_args(argv)
    bake = Path(a.bake)
    man = json.loads((bake / 'manifest.json').read_text(encoding='utf-8'))
    meshes = [m for m in man['meshes'] if not a.meshes or m in a.meshes.split(',')]
    want = [p for p in man['poses'] if not a.poses or p in a.poses.split(',')]
    # 고른 메시 중 하나라도 움직이는 표정만
    poses = [p for p in want if any(man['meshes'][m]['poses'].get(p, {}).get('count', 0) for m in meshes)]

    w = Writer()
    gl_meshes, nodes, materials, mat_ix = [], [], [], {}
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

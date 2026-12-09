"""Bake corrective morphs ("A__B", "A__B__C") so that summed morph targets follow the real rig.

usage:
  python bake_combos.py FACE.dna arkit_poses.json BAKE_DIR [--channels ...] [--triples ...]
                        [--grid 0.35,0.7,1] [--min 0.05] [--eps 1e-4]

Why: a baked morph is the rig's answer for one channel at weight 1. Adding morphs is linear, but RigLogic is not:
its PSD (combination) controls, joint rotation and skinning make "funnel + pucker" or "jawOpen + pucker" differ from
the sum of the two morphs. On LIPLAB's MetaHuman head the plain sum pushed the lips of 우 0.64 cm past the rig
(50% more protrusion than the rig itself). A corrective with weight = product of its channels' weights fixes that:

    rig(a, b, c) ~ neutral + a*D_A + b*D_B + c*D_C + a*b*C_AB + a*c*C_AC + b*c*C_BC + a*b*c*C_ABC

Each corrective is a least-squares fit over a small grid of weights, so it is right on average over the range
speech uses, not only at all-ones.
- Pairs fit what the singles still miss: rig(a,b) - neutral - a*D_A - b*D_B. That also soaks up each channel's own
  curvature where pairs are active. Measured on 5 sentences it beat the pure interaction
  rig(a,b) - rig(a,0) - rig(0,b) + neutral everywhere (95th-percentile lip error per frame 0.06-0.11 cm vs
  0.09-0.32 cm).
- Triples fit the pure 3-way interaction (inclusion-exclusion over the 8 corners of the weight box). Fitting their
  residual instead let the leftover of a pair leak into every triple that contains it: jawOpen+mouthClose+anything
  came out as a 2.8 cm "corrective" even with smile, which has nothing to do with closing the lips.
Pairs come from --channels, triples from the smaller --triples set (a closure into a rounded vowel, 보 in 바보,
piles up jaw + close + press + funnel + pucker).

Each channel contributes its own raw controls (controls - base). A channel baked on top of another one ("_base":
ARKit mouthClose on jawOpen) is a fraction of its base: ARKit's mouthClose = c with jawOpen = j closes the lips by
c / j, while MetaHuman's mouthLipsTogether = 1 seals them at any jaw (measured: gap 0.02-0.05 cm for jaw 0.1-1, but
0.69 cm for jaw 0.4 with lipsTogether 0.4). So it drives its own controls with min(1, c / j), nothing without its
base, and its combinations only exist together with the base, on grid points with c <= j.

Reads BAKE_DIR (written by bake_poses.py: manifest.json + <mesh>/poses/<pose>.idx/.delta.npy) and adds a pose per
kept combination whose corrective moves some vertex more than --min (DNA units, cm), with the same file layout.
manifest.poses[name].combo = [A, B(, C)]. The app sets that morph's weight to the product of the channel weights
(avatar lab: apps/web/src/screens/lab/avatar/headScene.ts). A re-run replaces the previous correctives.
"""

from __future__ import annotations

import argparse
import itertools
import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dna_reader  # noqa: E402
import pose_mesh  # noqa: E402
import riglogic  # noqa: E402
from bake_poses import load_pose_table, safe_name, vertex_normals  # noqa: E402

# the channels avatar-motion's METAHUMAN_RIG drives while speaking (packages/avatar-motion/src/rig.ts) + tongue poses
SPEECH = [
    "jawOpen", "mouthClose", "mouthFunnel", "mouthPucker", "mouthShrugUpper",
    "mouthPressLeft", "mouthPressRight", "mouthStretchLeft", "mouthStretchRight",
    "mouthSmileLeft", "mouthSmileRight", "mouthUpperUpLeft", "mouthUpperUpRight",
    "mouthLowerDownLeft", "mouthLowerDownRight", "cheekSquintLeft", "cheekSquintRight",
    "tongueAlveolar", "tongueVelar", "tongueBehindLowerTeeth",
]

# triples: the lip channels that pile up at a closure into a rounded vowel and around a wide jaw
TRIPLES = [
    "jawOpen", "mouthClose", "mouthFunnel", "mouthPucker", "mouthPressLeft", "mouthPressRight",
    "mouthStretchLeft", "mouthStretchRight", "mouthSmileLeft", "mouthSmileRight",
    "mouthUpperUpLeft", "mouthUpperUpRight", "mouthLowerDownLeft", "mouthLowerDownRight",
]


def own_controls(spec):
    """raw controls a channel adds on its own (pose - base), so channels can be summed like the app sums morphs"""
    out = dict(spec["controls"])
    for k, v in spec["base"].items():
        out[k] = out.get(k, 0.0) - v
    return {k: v for k, v in out.items() if abs(v) > 1e-9}


def base_channels(table):
    """{channel: the channel its "_base" pose is} (mouthClose -> jawOpen)"""
    out = {}
    for c, spec in table.items():
        if spec["base"]:
            match = [b for b, sb in table.items() if b != c and sb["controls"] == spec["base"] and not sb["base"]]
            if match:
                out[c] = match[0]
    return out


def raw_controls(ws, table, bases):
    """raw rig controls for ARKit-style channel weights, the way the app means them (see the module docstring)"""
    raw = {}
    for c, w in ws.items():
        if not w:
            continue
        if c in bases:
            wb = ws.get(bases[c], 0.0)
            w = min(1.0, w / wb) if wb > 0 else 0.0
        for k, v in own_controls(table[c]).items():
            raw[k] = raw.get(k, 0.0) + w * v
    return raw


def valid(combo, g, bases):
    """a based channel never exceeds its base (the app's seal follows the jaw)"""
    ws = dict(zip(combo, g))
    return all(ws[c] <= ws[b] + 1e-9 for c, b in bases.items() if c in ws and b in ws)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dna")
    ap.add_argument("poses")
    ap.add_argument("bake")
    ap.add_argument("--channels", default=",".join(SPEECH), help="channels for 2-way correctives")
    ap.add_argument("--triples", default=",".join(TRIPLES), help="channels for 3-way correctives ('' = none)")
    ap.add_argument("--grid", default="0.35,0.7,1")
    ap.add_argument("--min", type=float, default=0.05, help="keep a corrective if it moves a vertex > this (cm)")
    ap.add_argument("--eps", type=float, default=1e-4)
    a = ap.parse_args(argv)

    t_start = time.time()
    bake = Path(a.bake)
    manifest = json.loads((bake / "manifest.json").read_text(encoding="utf-8"))
    old = [k for k, v in manifest["poses"].items() if v.get("combo")]
    for k in old:
        del manifest["poses"][k]
        for mm in manifest["meshes"].values():
            mm["poses"].pop(k, None)
    table = load_pose_table(a.poses)
    chans = [c for c in a.channels.split(",") if c in table and c in manifest["poses"]]
    missing = [c for c in a.channels.split(",") if c not in chans]
    if missing:
        print("건너뜀(자세표나 굽기 결과에 없음):", ", ".join(missing))
    grid = [float(g) for g in a.grid.split(",")]
    lod = manifest["dna"]["lod"]

    mesh_names = list(manifest["meshes"].keys())
    dna = dna_reader.load(a.dna, meshes=[manifest["meshes"][n]["index"] for n in mesh_names])
    meshes = {}
    for n in mesh_names:
        mm = manifest["meshes"][n]
        m = dna.geometry.meshes[mm["index"]]
        tri = np.load(bake / mm["dir"] / "indices.npy")
        meshes[n] = dict(mi=mm["index"], dir=bake / mm["dir"], P=len(m.positions), tris_pos=m.layouts[tri, 0])

    bases = base_channels(table)
    single_cache = {}
    calls = [0]
    tri_set = set(a.triples.split(","))

    def keep(ws):
        # singles, and pairs inside the triple set (the triples' box corners reuse them); every other combination
        # is used once, and keeping all of them would take gigabytes
        return len(ws) <= 1 or (len(ws) == 2 and tri_set.issuperset(ws))

    def posed(ws):
        ws = {c: w for c, w in ws.items() if w}
        key = tuple(sorted(ws.items()))
        if keep(ws) and key in single_cache:
            return single_cache[key]
        rig = riglogic.evaluate(dna, raw_controls(ws, table, bases), lod=lod)
        calls[0] += 1
        out = {n: pose_mesh.posed_vertices(dna, info["mi"], rig=rig) for n, info in meshes.items()}
        if keep(ws):
            single_cache[key] = out
        return out

    def dense(n, pose, kind="delta"):
        info = meshes[n]
        d = np.zeros((info["P"], 3))
        f = info["dir"] / "poses" / f"{safe_name(pose)}.{'idx' if kind == 'delta' else 'nidx'}.npy"
        if f.exists():
            d[np.load(f)] = np.load(info["dir"] / "poses" / f"{safe_name(pose)}.{kind}.npy")
        return d

    neutral = posed({})
    D = {c: {n: dense(n, c) for n in mesh_names} for c in chans}
    n0 = {n: vertex_normals(neutral[n], meshes[n]["tris_pos"]) for n in mesh_names}
    DN = {c: {n: dense(n, c, "ndelta") for n in mesh_names} for c in chans}
    C, CN = {}, {}  # kept correctives (positions; normals at all-ones) by channel tuple, in `chans` order

    def subs(combo):
        return [k for r in range(2, len(combo)) for k in itertools.combinations(combo, r) if k in C]

    def predict(ws, combo, n):
        """lower-order model: neutral + singles + kept correctives of the sub-combinations"""
        v = neutral[n] + sum(ws[c] * D[c][n] for c in combo)
        for k in subs(combo):
            v = v + float(np.prod([ws[c] for c in k])) * C[k][n]
        return v

    def fit(combo):
        num = {n: np.zeros((meshes[n]["P"], 3)) for n in mesh_names}
        den = 0.0
        for g in itertools.product(grid, repeat=len(combo)):
            if not valid(combo, g, bases):
                continue
            ws = dict(zip(combo, g))
            wprod = float(np.prod(g))
            if len(combo) == 2:
                truth = posed(ws)
                resid = {n: truth[n] - predict(ws, combo, n) for n in mesh_names}
            else:  # pure k-way interaction: sum over the corners of the box, sign (-1)^(number of channels left out)
                resid = {n: np.zeros((meshes[n]["P"], 3)) for n in mesh_names}
                for keep in itertools.product((1, 0), repeat=len(combo)):
                    sign = (-1) ** (len(combo) - sum(keep))
                    corner = posed({c: w for c, w, k in zip(combo, g, keep) if k})
                    for n in mesh_names:
                        resid[n] += sign * corner[n]
            for n in mesh_names:
                num[n] += wprod * resid[n]
            den += wprod ** 2
        corr = {n: num[n] / den for n in mesh_names}
        peak = max(float(np.linalg.norm(corr[n], axis=1).max(initial=0)) for n in mesh_names)
        if peak <= a.min:
            return None
        cn = {}
        if len(combo) == 2:
            ones = posed({c: 1.0 for c in combo})
            for n in mesh_names:
                cn[n] = vertex_normals(ones[n], meshes[n]["tris_pos"]) - n0[n] - sum(DN[c][n] for c in combo)
        else:  # same inclusion-exclusion on the recomputed normals at the all-ones corner
            for n in mesh_names:
                cn[n] = np.zeros_like(n0[n])
            for keep in itertools.product((1, 0), repeat=len(combo)):
                sign = (-1) ** (len(combo) - sum(keep))
                corner = posed({c: 1.0 for c, k in zip(combo, keep) if k})
                for n in mesh_names:
                    cn[n] += sign * vertex_normals(corner[n], meshes[n]["tris_pos"])
        return corr, cn, peak

    def save(combo, corr, cn):
        name = "__".join(combo)
        fn = safe_name(name)
        entry = dict(file=fn, label=None, controls={}, base=None, combo=list(combo),
                     note="corrective, weight = product of the channel weights (bake_combos.py)",
                     animated_maps={}, max_abs_delta={})
        for n in mesh_names:
            info = meshes[n]
            mag = np.linalg.norm(corr[n], axis=1)
            idx = np.nonzero(mag > a.eps)[0]
            np.save(info["dir"] / "poses" / f"{fn}.idx.npy", idx.astype(np.int32))
            np.save(info["dir"] / "poses" / f"{fn}.delta.npy", corr[n][idx].astype(np.float32))
            nidx = np.nonzero(np.linalg.norm(cn[n], axis=1) > 1e-3)[0]
            np.save(info["dir"] / "poses" / f"{fn}.nidx.npy", nidx.astype(np.int32))
            np.save(info["dir"] / "poses" / f"{fn}.ndelta.npy", cn[n][nidx].astype(np.float32))
            pm = dict(count=int(len(idx)), max_abs=round(float(mag.max(initial=0.0)), 5), normal_count=int(len(nidx)))
            manifest["meshes"][n]["poses"][name] = pm
            entry["max_abs_delta"][n] = pm["max_abs"]
        manifest["poses"][name] = entry
        return name

    kept = []
    tri_chans = [c for c in a.triples.split(",") if c in chans]
    candidates = list(itertools.combinations(chans, 2)) + [
        tuple(sorted(t, key=chans.index)) for t in itertools.combinations(tri_chans, 3)]
    # a based channel (mouthClose) only ever moves together with its base (jawOpen)
    candidates = [k for k in candidates if all(bases[c] in k for c in k if c in bases)]
    for combo in candidates:
        r = fit(combo)
        if r is None:
            continue
        corr, cn, peak = r
        C[combo], CN[combo] = corr, cn
        kept.append((save(combo, corr, cn), peak))
        print(f"  {'__'.join(combo):64s} 최대 {peak:.3f} cm", flush=True)

    manifest["combos"] = dict(generator="liplab scripts/metahuman/bake_combos.py", mode="residual", channels=chans,
                              triples=tri_chans, grid=grid, min=a.min, kept=[k for k, _ in kept])
    (bake / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    n2 = sum(1 for k, _ in kept if k.count("__") == 1)
    print(f"보정 짝 {n2}개, 세 표정 묶음 {len(kept) - n2}개 / 후보 {len(candidates)}개, 리그 계산 {calls[0]}번, "
          f"{time.time() - t_start:.0f}초")


if __name__ == "__main__":
    main()

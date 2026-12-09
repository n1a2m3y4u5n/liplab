"""Bake a pose table into per-mesh morph-target deltas (.npy + manifest.json), plus OBJ previews.

usage:
  python bake_poses.py FACE.dna arkit_poses.json OUT_DIR [--lod 0] [--meshes head_lod0_mesh,teeth_lod0_mesh]
                       [--obj all|none|jawOpen,mouthPucker] [--eps 1e-4] [--no-normals]

Pose table: {poseName: {controlName: value, "_note": str, "_base": {controlName: value}}}
  - control names: DNA raw control names (CTRL_expressions.jawOpen); CTRL_expressions_jawOpen
    and bare jawOpen are accepted too.
  - "_base" (optional): the delta is posed(pose) - posed(base) instead of posed(pose) - neutral.
    Used for ARKit mouthClose, which is defined on top of jawOpen.
  - keys starting with "_" at the top level (e.g. "_meta") are ignored.

Output (DNA coordinate system and units; MetaHuman: x = character's left, y = up, z = front, cm):
  OUT/manifest.json
  OUT/<mesh>/positions.npy  (P,3) float32  neutral vertex positions (DNA position index)
  OUT/<mesh>/uvs.npy        (U,2) float32  DNA texture coordinates (origin bottom-left)
  OUT/<mesh>/normals.npy    (N,3) float32  DNA normals
  OUT/<mesh>/layouts.npy    (L,3) int32    glTF vertex -> [position, uv, normal] index
  OUT/<mesh>/indices.npy    (T,3) int32    triangles over glTF vertices (layout indices)
  OUT/<mesh>/poses/<pose>.idx.npy     (k,)  int32    position indices with a non-zero delta
  OUT/<mesh>/poses/<pose>.delta.npy   (k,3) float32  posed - neutral (DNA units)
  OUT/<mesh>/poses/<pose>.nidx.npy / .ndelta.npy     normal deltas (recomputed smooth normals)
  OUT/obj/<pose>.obj        all baked meshes of the pose, for eyeballing
To build a glTF morph target for a mesh: for each glTF vertex l, delta[l] = D[layouts[l,0]]
where D is the dense (P,3) array filled from idx/delta (zero elsewhere).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dna_reader  # noqa: E402
import pose_mesh  # noqa: E402
import riglogic  # noqa: E402

AXIS_NAMES = ["left", "right", "up", "down", "front", "back"]


def load_pose_table(path):
    with open(path, encoding="utf-8") as fh:
        table = json.load(fh)
    poses = {}
    for name, spec in table.items():
        if name.startswith("_"):
            continue
        controls = {k: float(v) for k, v in spec.items() if not k.startswith("_")}
        base = {k: float(v) for k, v in spec.get("_base", {}).items()}
        poses[name] = {"controls": controls, "base": base, "note": spec.get("_note"), "label": spec.get("_label")}
    return poses


def safe_name(name):
    return re.sub(r"[^A-Za-z0-9_.-]", "_", name)


def vertex_normals(positions, tris_pos):
    """Area-weighted smooth normals per position index."""
    p = positions[tris_pos]
    fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    n = np.zeros_like(positions)
    for k in range(3):
        np.add.at(n, tris_pos[:, k], fn)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    return n / np.where(ln > 0, ln, 1.0)


def write_obj(path, parts):
    """parts: list of (name, positions (P,3), uvs (U,2), tris_pos (T,3), tris_uv (T,3))."""
    with open(path, "w", encoding="ascii") as fh:
        fh.write("# baked by liplab scripts/metahuman/bake_poses.py (DNA units)\n")
        vo = to = 0
        for name, pos, uvs, tp, tt in parts:
            fh.write(f"o {name}\n")
            fh.write("".join(f"v {x:.5f} {y:.5f} {z:.5f}\n" for x, y, z in pos))
            fh.write("".join(f"vt {u:.5f} {v:.5f}\n" for u, v in uvs))
            fh.write("".join(f"f {a + vo}/{d + to} {b + vo}/{e + to} {c + vo}/{f + to}\n"
                             for (a, b, c), (d, e, f) in zip(tp + 1, tt + 1)))
            vo += len(pos)
            to += len(uvs)


def manifest_units(dna):
    return "cm" if dna.descriptor.translation_unit == 0 else "m"


def bake(dna, poses, out_dir, mesh_indices, lod=0, eps=1e-4, obj_poses=(), normals=True, log=print):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    f = dna.definition
    d = dna.descriptor
    winding_cw = dna.descriptor_ext.face_winding_order == 1

    mesh_info = {}
    for mi in mesh_indices:
        m = dna.geometry.meshes[mi]
        name = f.mesh_names[mi]
        tri = pose_mesh.triangles(m, winding_cw=False)  # keep DNA order; winding reported in manifest
        mdir = out_dir / safe_name(name)
        (mdir / "poses").mkdir(parents=True, exist_ok=True)
        np.save(mdir / "positions.npy", m.positions.astype(np.float32))
        np.save(mdir / "uvs.npy", m.uvs.astype(np.float32))
        np.save(mdir / "normals.npy", m.normals.astype(np.float32))
        np.save(mdir / "layouts.npy", m.layouts.astype(np.int32))
        np.save(mdir / "indices.npy", tri.astype(np.int32))
        tris_pos = m.layouts[tri, 0]
        tris_uv = m.layouts[tri, 1]
        mesh_info[mi] = dict(name=name, dir=mdir, tri=tri, tris_pos=tris_pos, tris_uv=tris_uv,
                             n0=vertex_normals(m.positions.astype(np.float64), tris_pos) if normals else None,
                             manifest=dict(
                                 index=mi, dir=safe_name(name), positions=len(m.positions), uvs=len(m.uvs),
                                 normals=len(m.normals), vertices=len(m.layouts), triangles=len(tri),
                                 blend_shape_targets=len(m.blend_shape_targets), poses={}))

    neutral_rig = riglogic.evaluate(dna, {}, lod=lod)
    neutral_pos = {mi: pose_mesh.posed_vertices(dna, mi, rig=neutral_rig) for mi in mesh_indices}
    if obj_poses and ("neutral" in obj_poses or "all" in obj_poses):
        (out_dir / "obj").mkdir(exist_ok=True)
        write_obj(out_dir / "obj" / "neutral.obj",
                  [(mesh_info[mi]["name"], neutral_pos[mi], dna.geometry.meshes[mi].uvs,
                    mesh_info[mi]["tris_pos"], mesh_info[mi]["tris_uv"]) for mi in mesh_indices])

    pose_manifest = {}
    rig_cache = {}

    def rig_for(ctrls):
        key = tuple(sorted(ctrls.items()))
        if key not in rig_cache:
            rig_cache[key] = riglogic.evaluate(dna, ctrls, lod=lod)
        return rig_cache[key]

    for pname, spec in poses.items():
        t0 = time.time()
        rig = rig_for(spec["controls"])
        base_rig = rig_for(spec["base"]) if spec["base"] else None
        entry = dict(file=safe_name(pname), label=spec["label"], controls=spec["controls"],
                     base=spec["base"] or None, note=spec["note"],
                     animated_maps={dna.definition.animated_map_names[i]: round(float(v), 4)
                                    for i, v in enumerate(rig.animated_maps) if v > 1e-4},
                     max_abs_delta={})
        obj_parts = []
        for mi in mesh_indices:
            info = mesh_info[mi]
            posed = pose_mesh.posed_vertices(dna, mi, rig=rig)
            ref = pose_mesh.posed_vertices(dna, mi, rig=base_rig) if base_rig is not None else neutral_pos[mi]
            delta = posed - ref
            mag = np.linalg.norm(delta, axis=1)
            idx = np.nonzero(mag > eps)[0]
            fn = safe_name(pname)
            np.save(info["dir"] / "poses" / f"{fn}.idx.npy", idx.astype(np.int32))
            np.save(info["dir"] / "poses" / f"{fn}.delta.npy", delta[idx].astype(np.float32))
            pm = dict(count=int(len(idx)), max_abs=round(float(mag.max(initial=0.0)), 5))
            if normals:
                n_pose = vertex_normals(posed, info["tris_pos"])
                n_ref = vertex_normals(ref, info["tris_pos"]) if base_rig is not None else info["n0"]
                dn = n_pose - n_ref
                nidx = np.nonzero(np.linalg.norm(dn, axis=1) > 1e-3)[0]
                np.save(info["dir"] / "poses" / f"{fn}.nidx.npy", nidx.astype(np.int32))
                np.save(info["dir"] / "poses" / f"{fn}.ndelta.npy", dn[nidx].astype(np.float32))
                pm["normal_count"] = int(len(nidx))
            info["manifest"]["poses"][pname] = pm
            entry["max_abs_delta"][info["name"]] = pm["max_abs"]
            if pname in obj_poses or "all" in obj_poses:
                # the OBJ shows the full pose (base included), not neutral + delta
                obj_parts.append((info["name"], posed, dna.geometry.meshes[mi].uvs, info["tris_pos"], info["tris_uv"]))
        if obj_parts:
            (out_dir / "obj").mkdir(exist_ok=True)
            write_obj(out_dir / "obj" / f"{safe_name(pname)}.obj", obj_parts)
        if rig.warnings:
            entry["warnings"] = rig.warnings
        pose_manifest[pname] = entry
        per_mesh = "  ".join(f"{k.replace('_lod0_mesh', '')}={v:.3f}" for k, v in entry["max_abs_delta"].items() if v > 0)
        log(f"  {pname:24s} max |d| ({manifest_units(dna)}): {per_mesh}")

    cs = d.coordinate_system
    manifest = dict(
        generator="liplab scripts/metahuman/bake_poses.py",
        dna=dict(name=d.name, version=f"{dna.version[0]}.{dna.version[1]}", layers=dna.layers,
                 lod=lod, db_name=d.db_name, metadata=dict(d.metadata)),
        units=dict(translation="cm" if d.translation_unit == 0 else "m",
                   to_meters=0.01 if d.translation_unit == 0 else 1.0),
        coordinate_system=dict(x=AXIS_NAMES[cs[0]], y=AXIS_NAMES[cs[1]], z=AXIS_NAMES[cs[2]],
                               gltf_note="MetaHuman DNA is (x=left, y=up, z=front), right-handed: same axes "
                                         "as glTF; only scale by to_meters."),
        uv_origin="bottom-left (Maya). glTF TEXCOORD_0 = (u, 1 - v).",
        face_winding=("cw" if winding_cw else "ccw") + " (DNA descriptor; indices.npy keeps DNA order)",
        delta_threshold=eps,
        files=dict(positions="positions.npy", uvs="uvs.npy", normals="normals.npy", layouts="layouts.npy",
                   indices="indices.npy", pose_idx="poses/<pose>.idx.npy", pose_delta="poses/<pose>.delta.npy",
                   pose_normal_idx="poses/<pose>.nidx.npy", pose_normal_delta="poses/<pose>.ndelta.npy"),
        meshes={info["name"]: info["manifest"] for info in mesh_info.values()},
        poses=pose_manifest,
    )
    with open(out_dir / "manifest.json", "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)
    return manifest


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dna")
    ap.add_argument("poses")
    ap.add_argument("out")
    ap.add_argument("--lod", type=int, default=0)
    ap.add_argument("--meshes", default="", help="comma-separated mesh names/indices (default: all meshes of the LOD)")
    ap.add_argument("--obj", default="neutral,jawOpen,mouthPucker,mouthSmileLeft",
                    help="poses to also write as OBJ: 'all', 'none' or a comma list (neutral = rest mesh)")
    ap.add_argument("--eps", type=float, default=1e-4, help="skip vertices whose |delta| <= eps (DNA units)")
    ap.add_argument("--no-normals", action="store_true")
    args = ap.parse_args(argv)

    t0 = time.time()
    head = dna_reader.load(args.dna, meshes=[])  # definition only, to pick meshes
    if args.meshes:
        wanted = [int(x) if x.isdigit() else x for x in args.meshes.split(",")]
        mesh_indices = [head.mesh_index(x) for x in wanted]
    else:
        mesh_indices = head.meshes_for_lod(args.lod)
    dna = dna_reader.load(args.dna, meshes=mesh_indices)
    print(dna.summary())
    for w in ("warning", "layer_warning"):
        if getattr(dna, w, None):
            print("WARNING:", getattr(dna, w))
    poses = load_pose_table(args.poses)
    for pname, spec in poses.items():  # validate control names up front
        for c in list(spec["controls"]) + list(spec["base"]):
            riglogic.resolve_control(dna, c)
    obj = () if args.obj == "none" else tuple(x for x in args.obj.split(",") if x)
    print(f"baking {len(poses)} poses x {len(mesh_indices)} meshes -> {args.out}")
    bake(dna, poses, args.out, mesh_indices, lod=args.lod, eps=args.eps, obj_poses=obj,
         normals=not args.no_normals)
    print(f"done in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()

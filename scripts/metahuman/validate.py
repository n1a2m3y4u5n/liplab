"""Validate the DNA reader + RigLogic evaluator + skinning on a MetaHuman face DNA.

usage: python validate.py FACE.dna [OUT_DIR] [--poses arkit_poses.json]

Checks (units are the DNA's, MetaHuman = cm):
  1. LOD0 head mesh: posed vertex count == DNA position count (and skin weights / layouts agree)
  2. neutral controls reproduce the rest mesh exactly
  3. jawOpen = 1: chin and lower lip go down, upper lip mostly still
  4. mouthPucker: lips forward, mouth corners toward the midline
  5. mouthSmileLeft: character-left (+x) corner goes up, right corner still
  6. eyeBlinkLeft: left lid aperture closes, right eye unchanged
  7. PSD corrective: a combination channel fires only for its control combination
  8. GUI -> raw mapping: CTRL_C_jaw.ty = 1 equals raw jawOpen = 1
  9. table of max |delta| per pose (head mesh) for every pose in the pose table
 10. tongue tip distance to the upper/lower teeth and midline palate clearance for the tongue poses
 11. OBJ files for neutral, jawOpen, mouthPucker, mouthSmileLeft in OUT_DIR
Exit code 0 when every check passes.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bake_poses  # noqa: E402
import dna_reader  # noqa: E402
import pose_mesh  # noqa: E402
import riglogic  # noqa: E402

HERE = Path(__file__).resolve().parent


class Report:
    def __init__(self):
        self.failed = 0

    def check(self, ok, label, detail=""):
        print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  ({detail})" if detail else ""))
        self.failed += not ok
        return ok

    def info(self, text):
        print(f"         {text}")


def find_mesh(dna, prefix, lod=0):
    for i in dna.meshes_for_lod(lod):
        if dna.definition.mesh_names[i].startswith(prefix):
            return i
    return None


def joint_landmark(dna, mesh_index, joint, rig0, radius=0.3):
    """Front-most mesh vertex at the joint's x/y (skin surface in front of the joint).
    Midline lip/chin joints are not skinned on the MetaHuman head, so weights cannot be used."""
    J = dna.definition.joint_names
    if joint not in J:
        return None
    c = rig0.neutral_world[J.index(joint)][:3, 3]
    P = dna.geometry.meshes[mesh_index].positions
    near = np.nonzero((np.abs(P[:, 0] - c[0]) < radius) & (np.abs(P[:, 1] - c[1]) < radius))[0]
    if len(near) == 0:
        return None
    return int(near[np.argmax(P[near, 2])])


def lid_margin(dna, head, pupil_joint, rig0):
    """Upper/lower lid margin vertices on the vertical line through the pupil (neutral pose)."""
    J = dna.definition.joint_names
    if pupil_joint not in J:
        return None
    c = rig0.neutral_world[J.index(pupil_joint)][:3, 3]
    P = dna.geometry.meshes[head].positions
    # front surface only: the conjunctival side of the lids sits deeper (z < pupil z - 0.3)
    col = np.nonzero((np.abs(P[:, 0] - c[0]) < 0.25) & (P[:, 2] > c[2] - 0.3) & (np.abs(P[:, 1] - c[1]) < 1.6))[0]
    up = col[P[col, 1] > c[1]]
    lo = col[P[col, 1] < c[1]]
    if len(up) == 0 or len(lo) == 0:
        return None
    return int(up[np.argmin(P[up, 1])]), int(lo[np.argmax(P[lo, 1])])


def main(argv=None):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("dna")
    ap.add_argument("out", nargs="?", default=None)
    ap.add_argument("--poses", default=str(HERE / "arkit_poses.json"))
    args = ap.parse_args(argv)
    rep = Report()

    meta = dna_reader.load(args.dna, meshes=[])
    lod0 = meta.meshes_for_lod(0)
    dna = dna_reader.load(args.dna, meshes=lod0)
    units = "cm" if dna.descriptor.translation_unit == 0 else "m"
    print(dna.summary())
    for w in ("warning", "layer_warning"):
        if getattr(dna, w, None):
            print("WARNING:", getattr(dna, w))
    head = find_mesh(dna, "head")
    teeth = find_mesh(dna, "teeth")
    J = dna.definition.joint_names
    print(f"LOD0 meshes: {[dna.definition.mesh_names[i] for i in lod0]}")

    # 1. vertex count -------------------------------------------------------
    print("\n1. head mesh vertex count")
    m = dna.geometry.meshes[head]
    rig0 = riglogic.evaluate(dna, {})
    v0 = pose_mesh.posed_vertices(dna, head, rig=rig0)
    rep.check(len(v0) == len(m.positions), f"posed vertices {len(v0)} == DNA positions {len(m.positions)}")
    rep.check(len(m.skin_offsets) - 1 == len(m.positions), f"skin weight entries {len(m.skin_offsets) - 1} == positions")
    rep.check(int(m.layouts[:, 0].max()) < len(m.positions), f"layouts ({len(m.layouts)} glTF vertices) index valid positions")
    bs_max = max((int(t.vertex_indices.max()) for t in m.blend_shape_targets if len(t.vertex_indices)), default=-1)
    rep.check(bs_max < len(m.positions), f"blend shape targets ({len(m.blend_shape_targets)}) index valid positions")
    tri = pose_mesh.triangles(m)
    p = m.positions[m.layouts[tri, 0]]
    fnorm = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    vnorm = m.normals[m.layouts[tri, 2]].sum(1)
    agree = float(np.mean(np.einsum("ij,ij->i", fnorm, vnorm) > 0))
    rep.info(f"face winding: {agree * 100:.1f}% of triangles agree with stored normals as CCW "
             f"(DNA says {'cw' if dna.descriptor_ext.face_winding_order else 'ccw'})")

    # 2. neutral -------------------------------------------------------------
    print("\n2. neutral pose")
    err = float(np.abs(v0 - m.positions).max())
    rep.check(err < 1e-4, f"zero controls reproduce the rest mesh (max error {err:.2e} {units})")

    def pose_delta(ctrls, mesh=head):
        rig = riglogic.evaluate(dna, ctrls)
        return rig, pose_mesh.posed_vertices(dna, mesh, rig=rig) - dna.geometry.meshes[mesh].positions

    # 3. jawOpen ---------------------------------------------------------------
    print(f"\n3. jawOpen = 1  (units: {units})")
    rig, d = pose_delta({"CTRL_expressions.jawOpen": 1})
    lm = {k: joint_landmark(dna, head, j, rig0) for k, j in
          [("upper lip", "FACIAL_C_LipUpper"), ("lower lip", "FACIAL_C_LipLower"),
           ("chin", "FACIAL_C_Chin"), ("nose tip", "FACIAL_C_NoseTip")]}
    for k, i in lm.items():
        if i is not None:
            rep.info(f"{k:10s} v{i:<6d} rest y={m.positions[i, 1]:7.2f} z={m.positions[i, 2]:6.2f}  "
                     f"delta=({d[i, 0]:+.2f}, {d[i, 1]:+.2f}, {d[i, 2]:+.2f})  |d|={np.linalg.norm(d[i]):.2f}")
    jaw = J.index("FACIAL_C_Jaw") if "FACIAL_C_Jaw" in J else None
    if jaw is not None:
        rep.info(f"FACIAL_C_Jaw rotation delta (deg) = {np.round(rig.joint_deltas[jaw, 3:6], 2).tolist()}")
    if None not in (lm["chin"], lm["lower lip"], lm["upper lip"]):
        chin, low, up = d[lm["chin"]], d[lm["lower lip"]], d[lm["upper lip"]]
        rep.check(chin[1] < -1.0 * (1 if units == "cm" else 0.01), "chin moves down", f"dy={chin[1]:+.2f} {units}")
        rep.check(low[1] < -1.0 * (1 if units == "cm" else 0.01), "lower lip moves down", f"dy={low[1]:+.2f} {units}")
        rep.check(np.linalg.norm(up) < 0.25 * np.linalg.norm(low), "upper lip mostly still",
                  f"|d upper|={np.linalg.norm(up):.2f} vs |d lower|={np.linalg.norm(low):.2f}")
        gap0 = m.positions[lm["upper lip"], 1] - m.positions[lm["lower lip"], 1]
        gap1 = gap0 + up[1] - low[1]
        rep.info(f"lip landmark vertical gap {gap0:.2f} -> {gap1:.2f} {units}; max |d| on head = "
                 f"{np.linalg.norm(d, axis=1).max():.2f} {units}")

    # 4. mouthPucker -------------------------------------------------------------
    print("\n4. mouthPucker (lips purse)")
    pucker = {f"CTRL_expressions.mouthLipsPurse{s}": 1 for s in ("UL", "UR", "DL", "DR")}
    _, d = pose_delta(pucker)
    cl, cr = joint_landmark(dna, head, "FACIAL_L_LipCorner", rig0), joint_landmark(dna, head, "FACIAL_R_LipCorner", rig0)
    if None not in (cl, cr, lm["upper lip"], lm["lower lip"]):
        w0 = m.positions[cl, 0] - m.positions[cr, 0]
        w1 = w0 + d[cl, 0] - d[cr, 0]
        rep.check(w1 < w0 - 0.3, "mouth narrows (corner-to-corner width)", f"{w0:.2f} -> {w1:.2f} {units}")
        fwd = (d[lm["upper lip"], 2] + d[lm["lower lip"], 2]) / 2
        rep.check(fwd > 0.1, "lips move forward (+z)", f"mean dz={fwd:+.2f} {units}")

    # 5. mouthSmileLeft ---------------------------------------------------------
    print("\n5. mouthSmileLeft (mouthCornerPullL)")
    _, d = pose_delta({"CTRL_expressions.mouthCornerPullL": 1})
    if None not in (cl, cr):
        rep.info(f"left corner v{cl} x={m.positions[cl, 0]:+.2f} delta=({d[cl, 0]:+.2f}, {d[cl, 1]:+.2f}, {d[cl, 2]:+.2f})")
        rep.info(f"right corner v{cr} x={m.positions[cr, 0]:+.2f} delta=({d[cr, 0]:+.2f}, {d[cr, 1]:+.2f}, {d[cr, 2]:+.2f})")
        rep.check(m.positions[cl, 0] > 0, "character-left corner is on +x (DNA x axis = left)")
        rep.check(d[cl, 1] > 0.3 and d[cl, 0] > 0, "left corner moves up and outward", f"dy={d[cl, 1]:+.2f} dx={d[cl, 0]:+.2f}")
        rep.check(np.linalg.norm(d[cr]) < 0.1 * np.linalg.norm(d[cl]), "right corner stays",
                  f"|d|={np.linalg.norm(d[cr]):.3f}")
        side = np.linalg.norm(d, axis=1)
        far = m.positions[:, 0] < m.positions[cr, 0] - 0.8  # right cheek, beyond the right corner
        rep.check(side[far].max() < 0.1 * side.max(), "right cheek stays",
                  f"max |d| beyond right corner: {side[far].max():.3f} vs {side.max():.2f}")

    # 6. eyeBlinkLeft -----------------------------------------------------------
    print("\n6. eyeBlinkLeft (eyeBlinkL)")
    _, d = pose_delta({"CTRL_expressions.eyeBlinkL": 1})
    for side_name, pupil, should_close in (("left", "FACIAL_L_Pupil", True), ("right", "FACIAL_R_Pupil", False)):
        mg = lid_margin(dna, head, pupil, rig0)
        if mg is None:
            rep.info(f"{side_name} lid margin not found")
            continue
        u, lo = mg
        a0 = m.positions[u, 1] - m.positions[lo, 1]
        a1 = a0 + d[u, 1] - d[lo, 1]
        if should_close:
            rep.check(a1 < 0.25 * a0, f"{side_name} eye closes", f"lid aperture {a0:.2f} -> {a1:.2f} {units}, "
                                                                f"upper lid dy={d[u, 1]:+.2f}")
        else:
            rep.check(abs(a1 - a0) < 0.02, f"{side_name} eye unchanged", f"aperture {a0:.2f} -> {a1:.2f}")

    # 7. PSD ------------------------------------------------------------------
    print("\n7. PSD correctives")
    names = dna.definition.blend_shape_channel_names
    combo = "EcheekRaise_Eblink_L"
    if combo in names:
        ci = names.index(combo)
        a = riglogic.evaluate(dna, {"eyeCheekRaiseL": 1}).blend_shapes[ci]
        b = riglogic.evaluate(dna, {"eyeBlinkL": 1}).blend_shapes[ci]
        c = riglogic.evaluate(dna, {"eyeCheekRaiseL": 1, "eyeBlinkL": 1}).blend_shapes[ci]
        h = riglogic.evaluate(dna, {"eyeCheekRaiseL": 0.5, "eyeBlinkL": 1}).blend_shapes[ci]
        rep.check(a == 0 and b == 0 and c > 0.99, f"channel {combo} = 0 / 0 / {c:.2f} for cheekRaise / blink / both")
        rep.info(f"half cheekRaise + blink -> {h:.3f} (product of clamped inputs)")
    else:
        rep.info(f"{combo} not in this DNA; skipped")
    psd_in = int((dna.behavior.controls.psd_columns >= len(dna.definition.raw_control_names)).sum())
    rep.info(f"PSD count {dna.behavior.controls.psd_count}, PSD inputs that are themselves PSDs: {psd_in}")

    # 8. GUI -> raw ---------------------------------------------------------------
    print("\n8. GUI -> raw mapping")
    if "CTRL_C_jaw.ty" in dna.definition.gui_control_names:
        g = riglogic.evaluate(dna, gui_controls={"CTRL_C_jaw.ty": 1})
        r = riglogic.evaluate(dna, {"CTRL_expressions.jawOpen": 1})
        rep.check(np.allclose(g.controls, r.controls) and np.allclose(g.world, r.world),
                  "CTRL_C_jaw.ty = 1 equals CTRL_expressions.jawOpen = 1")
    else:
        rep.info("no CTRL_C_jaw.ty GUI control; skipped")

    # 9. max |delta| table ----------------------------------------------------------
    print(f"\n9. max |delta| per pose, head mesh ({units})")
    poses = bake_poses.load_pose_table(args.poses)
    rows = []
    for name, spec in poses.items():
        try:
            rig = riglogic.evaluate(dna, spec["controls"])
        except KeyError as exc:
            rows.append((name, None, str(exc)))
            continue
        posed = pose_mesh.posed_vertices(dna, head, rig=rig)
        ref = pose_mesh.posed_vertices(dna, head, rig=riglogic.evaluate(dna, spec["base"])) if spec["base"] else m.positions
        mag = np.linalg.norm(posed - ref, axis=1)
        tmax = 0.0
        if teeth is not None:
            tp = pose_mesh.posed_vertices(dna, teeth, rig=rig)
            tr = (pose_mesh.posed_vertices(dna, teeth, rig=riglogic.evaluate(dna, spec["base"])) if spec["base"]
                  else dna.geometry.meshes[teeth].positions)
            tmax = float(np.linalg.norm(tp - tr, axis=1).max())
        rows.append((name, (float(mag.max()), int((mag > 1e-4).sum()), tmax), None))
    print(f"  {'pose':26s} {'head max|d|':>11s} {'moved verts':>11s} {'teeth max|d|':>12s}")
    for name, val, errmsg in rows:
        if val is None:
            print(f"  {name:26s} ERROR {errmsg}")
            rep.failed += 1
        else:
            print(f"  {name:26s} {val[0]:11.3f} {val[1]:11d} {val[2]:12.3f}")

    # 10. tongue -----------------------------------------------------------------
    print("\n10. tongue tip contact (Korean tongue poses)")
    if teeth is not None:
        tm = dna.geometry.meshes[teeth]
        vid, jnt, w, _ = pose_mesh._skin_csr(tm)
        n = len(tm.positions)

        def weight_to(names_):
            ids = [J.index(x) for x in names_ if x in J]
            return np.bincount(vid, weights=w * np.isin(jnt, ids), minlength=n)
        tongue_v = np.nonzero(weight_to([x for x in J if "Tongue" in x]) > 0.5)[0]
        upper_v = np.nonzero(weight_to(["FACIAL_C_TeethUpper"]) > 0.5)[0]
        lower_v = np.nonzero(weight_to(["FACIAL_C_TeethLower"]) > 0.5)[0]
        def palate_gap(V, T):
            """min over midline tongue vertices of (palate underside y - tongue y); < 0 = into the palate."""
            U = V[upper_v]
            gaps = []
            for t in T[np.abs(T[:, 0]) < 0.8]:
                col = U[(np.abs(U[:, 0] - t[0]) < 0.35) & (np.abs(U[:, 2] - t[2]) < 0.35), 1]
                if len(col):
                    gaps.append(col.min() - t[1])
            return min(gaps) if gaps else float("nan")

        print(f"  {'pose':24s} {'':6s} {'tip y':>7s} {'tip z':>6s}  {'tip-upper':>9s} {'tip-lower':>9s}"
              f"  {'palate gap':>10s} {'gap @jaw.25':>11s}   ({units}; gap < 0 = tongue inside the palate)")
        for name in ["neutral"] + [k for k in poses if k.startswith("tongue")]:
            ctr = {} if name == "neutral" else poses[name]["controls"]
            V = pose_mesh.posed_vertices(dna, teeth, ctr)
            T = V[tongue_v]
            tip = T[np.argsort(-T[:, 2])[:15]]
            du = np.min(np.linalg.norm(tip[:, None] - V[upper_v][None], axis=2))
            dl = np.min(np.linalg.norm(tip[:, None] - V[lower_v][None], axis=2))
            c = tip.mean(0)
            Vj = pose_mesh.posed_vertices(dna, teeth, {**ctr, "CTRL_expressions.jawOpen": 0.25})
            label = poses[name]["label"] if name in poses and poses[name]["label"] else ""
            print(f"  {name:24s} {label:6s} {c[1]:7.2f} {c[2]:6.2f}  {du:9.2f} {dl:9.2f}"
                  f"  {palate_gap(V, T):+10.2f} {palate_gap(Vj, Vj[tongue_v]):+11.2f}")

    # 11. OBJ --------------------------------------------------------------------
    if args.out:
        out = Path(args.out)
        out.mkdir(parents=True, exist_ok=True)
        print(f"\n11. OBJ -> {out}")
        objs = {"neutral": {}, "jawOpen": {"CTRL_expressions.jawOpen": 1}, "mouthPucker": pucker,
                "mouthSmileLeft": {"CTRL_expressions.mouthCornerPullL": 1}}
        for name, ctr in objs.items():
            rig = riglogic.evaluate(dna, ctr)
            parts = []
            for mi in lod0:
                mm = dna.geometry.meshes[mi]
                t = pose_mesh.triangles(mm)
                parts.append((dna.definition.mesh_names[mi], pose_mesh.posed_vertices(dna, mi, rig=rig), mm.uvs,
                              mm.layouts[t, 0], mm.layouts[t, 1]))
            bake_poses.write_obj(out / f"{name}.obj", parts)
            print(f"  wrote {out / (name + '.obj')}")

    print(f"\n{'ALL CHECKS PASSED' if rep.failed == 0 else f'{rep.failed} CHECK(S) FAILED'}")
    return 1 if rep.failed else 0


if __name__ == "__main__":
    sys.exit(main())

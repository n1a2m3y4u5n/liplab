"""Posed vertex positions for a DNA mesh: blend shapes, then linear blend skinning.

Order (same as MetaHuman in UE / Maya: morph targets before the skin deformer):
  1. v_bs = v_neutral + sum_c w_c * delta_c        (geometry blend shape targets, per channel)
  2. v    = sum_j w_vj * (W_j_posed @ W_j_neutral^-1) @ v_bs
     W_j = joint world matrix; the bind pose is the DNA neutral joint pose.

All positions are in the DNA coordinate system and units (MetaHuman: x = character's left,
y = up, z = front, centimetres).
"""

from __future__ import annotations

import numpy as np

import riglogic

__all__ = ["posed_vertices", "mesh_lod", "skinning_matrices", "triangles", "lod0_meshes"]


def mesh_lod(dna, mesh_index):
    """Lowest LOD that lists the mesh in the definition's LOD->mesh mapping."""
    for lod in range(dna.descriptor.lod_count):
        if mesh_index in dna.meshes_for_lod(lod):
            return lod
    return 0


def lod0_meshes(dna):
    return [(i, dna.definition.mesh_names[i]) for i in dna.meshes_for_lod(0)]


def skinning_matrices(rig):
    """(J, 4, 4) matrices mapping bind-pose positions to posed positions."""
    return rig.world @ np.linalg.inv(rig.neutral_world)


def _skin_csr(mesh):
    cache = mesh.__dict__.get("_skin_cache")
    if cache is None:
        counts = np.diff(mesh.skin_offsets)
        vid = np.repeat(np.arange(len(counts)), counts)
        w = mesh.skin_weights.astype(np.float64)
        total = np.bincount(vid, weights=w, minlength=len(counts))
        norm = np.where(total[vid] > 0, w / np.where(total[vid] > 0, total[vid], 1.0), 0.0)
        cache = (vid, mesh.skin_joints.astype(np.int64), norm, total > 0)
        mesh.__dict__["_skin_cache"] = cache
    return cache


def apply_blend_shapes(mesh, weights, positions=None):
    v = (mesh.positions if positions is None else positions).astype(np.float64).copy()
    for t in mesh.blend_shape_targets:
        w = float(weights[t.channel_index])
        if w != 0.0 and len(t.vertex_indices):
            v[t.vertex_indices] += w * t.deltas
    return v


def apply_skinning(mesh, skin, positions):
    vid, jnt, w, has = _skin_csr(mesh)
    if len(vid) == 0:
        return positions.copy()
    m = skin[jnt]                                   # (K, 4, 4)
    p = positions[vid]                              # (K, 3)
    moved = np.einsum("kij,kj->ki", m[:, :3, :3], p) + m[:, :3, 3]
    out = np.zeros_like(positions)
    for axis in range(3):
        out[:, axis] = np.bincount(vid, weights=w * moved[:, axis], minlength=len(positions))
    out[~has] = positions[~has]                     # unweighted vertices keep their position
    return out


def posed_vertices(dna, mesh_name_or_index, raw_controls=None, *, rig=None, gui_controls=None,
                   blend_shapes=True, skinning=True, lod=None):
    """(N, 3) posed positions (float64) of a mesh, N = number of vertex positions in the DNA mesh.

    raw_controls : {CTRL_expressions.* name: value}; underscore / bare names are accepted too.
    rig          : a precomputed riglogic.evaluate(...) result (to pose many meshes at once).
    lod          : rig LOD to evaluate; default = the LOD the mesh belongs to (0 for *_lod0_mesh).
    """
    mi = dna.mesh_index(mesh_name_or_index)
    mesh = dna.geometry.meshes[mi]
    if mesh is None:
        raise ValueError(f"mesh {mi} was not decoded (dna_reader.load(..., meshes=...))")
    if rig is None:
        rig = riglogic.evaluate(dna, raw_controls, lod=mesh_lod(dna, mi) if lod is None else lod,
                                gui_controls=gui_controls)
    v = apply_blend_shapes(mesh, rig.blend_shapes) if blend_shapes else mesh.positions.astype(np.float64)
    if skinning:
        v = apply_skinning(mesh, skinning_matrices(rig), v)
    return v


def triangles(mesh, winding_cw=False):
    """Fan-triangulate DNA faces -> (T, 3) layout indices (counter-clockwise unless winding_cw)."""
    offs = mesh.face_offsets
    flat = mesh.face_layout_indices
    sizes = np.diff(offs)
    tris = []
    for k in range(3, int(sizes.max(initial=3)) + 1):
        sel = np.nonzero(sizes == k)[0]
        if len(sel) == 0:
            continue
        base = offs[sel]
        for j in range(1, k - 1):
            tris.append(np.stack([flat[base], flat[base + j], flat[base + j + 1]], axis=1))
    t = np.concatenate(tris) if tris else np.zeros((0, 3), np.int64)
    if winding_cw:
        t = t[:, [0, 2, 1]]
    return t

"""RigLogic evaluator for a parsed DNA (pure Python + numpy).

Mirrors OpenRigLogic (MIT) rl4::RigLogic::calculate() for the classic face path:

  1. GUI -> raw controls     (controls/Controls.cpp, conditionaltable/ConditionalTable.cpp)
  2. PSD (corrective) controls (psdnet/PSDNetFactory.cpp, PSDNetImpl.cpp)
  3. joints                  (joints/cpu/bpcm/*: per-group dense row-major matrix x control vector)
  4. blend shape channels    (blendshapes/BlendShapesImpl.cpp: out[o[i]] = in[i[i]])
  5. animated maps           (animatedmaps/AnimatedMapsImpl.cpp: conditional table, clamped 0..1)

Control vector layout (RigMetadata::getControlInputCount):
  [ raw controls | PSD controls | ML controls | RBF pose controls ]

Joint outputs are deltas, 9 per joint in DNA order [tx ty tz rx ry rz sx sy sz]
(RotationType::EulerAngles, the default Configuration), in DNA units (descriptor
translation_unit / rotation_unit; MetaHuman = cm and degrees). They combine with the
neutral pose as in openriglogic/examples/Advanced.cpp:

  translation = neutral_t + delta_t
  rotation    = q(neutral_r) * q(delta_r)      (Hamilton product, tdm::fquat)
  scale       = 1 + delta_s                     (neutral scale is 1, JointsFactory::copyNeutralValues)

Euler -> quaternion follows tdm/Quat.h euler_to_quat<rot_seq>: angles are multiplied by the
per-axis rotation sign, and for rot_seq "abc" the quaternion is q_c * q_b * q_a, i.e. the
rotation about axis a is applied first (Maya-style rotate order). Local joint matrix is
T * R * S (column vectors), world = parent_world * local.

Not evaluated (reported in result.warnings when the DNA carries them):
  - machine-learned behavior (mlbh/mlbe layers): ML controls stay 0
  - RBF behavior (rbfb/rbfe): RBF pose controls stay 0
  - twist/swing (twsw) and quaternion-represented joints (jbmd): body rig features
"""

from __future__ import annotations

import difflib

import numpy as np

from dna_reader import NS, lod_indices

__all__ = ["evaluate", "resolve_control", "euler_to_quat", "quat_to_matrix", "quat_mul",
           "neutral_world_matrices", "control_layout"]

ATTRS_PER_JOINT = 9
# tdm::rot_seq enum order
ROT_SEQ_NAMES = ["xyz", "xzy", "yxz", "yzx", "zxy", "zyx"]


# ---------------------------------------------------------------------------
# Rotation math (tdm conventions)
# ---------------------------------------------------------------------------

def quat_mul(a, b):
    """Hamilton product a*b for (..., 4) arrays in (x, y, z, w) order (tdm::quat::operator*=)."""
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by + ay * bw + az * bx - ax * bz,
        aw * bz + az * bw + ax * by - ay * bx,
        aw * bw - ax * bx - ay * by - az * bz,
    ], axis=-1)


def _axis_quat(axis, angle):
    h = 0.5 * angle
    q = np.zeros(angle.shape + (4,), dtype=np.float64)
    q[..., "xyz".index(axis)] = np.sin(h)
    q[..., 3] = np.cos(h)
    return q


def euler_to_quat(angles, rotation_sequence=0, rotation_sign=(1, 1, 1), degrees=True):
    """(..., 3) Euler angles -> (..., 4) quaternions (x, y, z, w), tdm::impl::euler2quat."""
    a = np.asarray(angles, dtype=np.float64)
    if degrees:
        a = np.deg2rad(a)
    a = a * np.asarray(rotation_sign, dtype=np.float64)
    seq = ROT_SEQ_NAMES[rotation_sequence]
    q = {ax: _axis_quat(ax, a[..., "xyz".index(ax)]) for ax in "xyz"}
    # rot_seq "abc": q = q_c * q_b * q_a (verified against the explicit formulas in tdm/Quat.h)
    return quat_mul(quat_mul(q[seq[2]], q[seq[1]]), q[seq[0]])


def quat_to_matrix(q):
    """(..., 4) unit quaternions (x, y, z, w) -> (..., 3, 3) rotation matrices (column vectors)."""
    x, y, z, w = np.moveaxis(np.asarray(q, dtype=np.float64), -1, 0)
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    m = np.empty(q.shape[:-1] + (3, 3), dtype=np.float64)
    m[..., 0, 0] = 1 - 2 * (yy + zz)
    m[..., 0, 1] = 2 * (xy - wz)
    m[..., 0, 2] = 2 * (xz + wy)
    m[..., 1, 0] = 2 * (xy + wz)
    m[..., 1, 1] = 1 - 2 * (xx + zz)
    m[..., 1, 2] = 2 * (yz - wx)
    m[..., 2, 0] = 2 * (xz - wy)
    m[..., 2, 1] = 2 * (yz + wx)
    m[..., 2, 2] = 1 - 2 * (xx + yy)
    return m


def _trs_matrices(t, q, s):
    n = len(t)
    m = np.zeros((n, 4, 4), dtype=np.float64)
    m[:, :3, :3] = quat_to_matrix(q) * s[:, None, :]  # R * diag(S)
    m[:, :3, 3] = t
    m[:, 3, 3] = 1.0
    return m


def _world_matrices(local, parents):
    n = len(local)
    world = np.empty_like(local)
    done = np.zeros(n, dtype=bool)

    def solve(i):
        stack = []
        while not done[i]:
            stack.append(i)
            p = int(parents[i])
            if p == i or p >= n:  # root (DNA roots are their own parent)
                break
            i = p
        for j in reversed(stack):
            p = int(parents[j])
            world[j] = local[j] if (p == j or p >= n) else world[p] @ local[j]
            done[j] = True

    for i in range(n):
        if not done[i]:
            solve(i)
    return world


# ---------------------------------------------------------------------------
# Controls
# ---------------------------------------------------------------------------

def control_layout(dna):
    """Sizes and offsets of the control input vector."""
    raw = len(dna.definition.raw_control_names)
    psd = int(dna.behavior.controls.psd_count)
    ml = len(dna.machine_learned_behavior.ml_control_names) if getattr(dna, "machine_learned_behavior", None) else 0
    rbf = len(dna.rbf_behavior_ext.pose_control_names) if getattr(dna, "rbf_behavior_ext", None) else 0
    return NS(raw=raw, psd=psd, ml=ml, rbf=rbf, psd_offset=raw, ml_offset=raw + psd,
              rbf_offset=raw + psd + ml, total=raw + psd + ml + rbf)


def _name_index(dna, attr):
    cache = dna.__dict__.setdefault("_name_index_cache", {})
    if attr not in cache:
        names = getattr(dna.definition, attr)
        cache[attr] = {n: i for i, n in enumerate(names)}
    return cache[attr]


def resolve_control(dna, name, kind="raw"):
    """Map a control name to its index. Accepts the DNA name ('CTRL_expressions.jawOpen'),
    the underscore form ('CTRL_expressions_jawOpen') and the bare suffix ('jawOpen')."""
    attr = "raw_control_names" if kind == "raw" else "gui_control_names"
    idx = _name_index(dna, attr)
    if name in idx:
        return idx[name]
    candidates = []
    if name.startswith("CTRL_expressions_"):
        candidates.append("CTRL_expressions." + name[len("CTRL_expressions_"):])
    if "." not in name and not name.startswith("CTRL_"):
        candidates.append("CTRL_expressions." + name)
    for c in candidates:
        if c in idx:
            return idx[c]
    close = difflib.get_close_matches(name, list(idx.keys()), n=3, cutoff=0.6)
    raise KeyError(f"unknown {kind} control {name!r}; close: {close}")


def _conditional_rows(ct):
    """Prepare a conditional table like ConditionalTable's constructor (swap reversed ranges,
    precompute the interval skip map)."""
    inp = ct.input_indices.astype(np.int64)
    out = ct.output_indices.astype(np.int64)
    frm = ct.from_values.astype(np.float32).copy()
    to = ct.to_values.astype(np.float32).copy()
    swap = frm > to
    frm[swap], to[swap] = to[swap], frm[swap].copy()
    n = min(len(inp), len(out), len(frm), len(to), len(ct.slope_values), len(ct.cut_values))
    skip = np.zeros(n, dtype=np.int64)
    i = 0
    while i < n:
        k = 1
        while i + k < n and inp[i + k] == inp[i] and out[i + k] == out[i]:
            k += 1
        skip[i:i + k] = np.arange(k - 1, -1, -1)
        i += k
    return NS(inp=inp, out=out, frm=frm, to=to, slope=ct.slope_values.astype(np.float32),
              cut=ct.cut_values.astype(np.float32), skip=skip, n=n)


def _conditional_forward(rows, inputs, output_count, row_count=None):
    """ConditionalTable::calculateForward: first matching interval per (input, output) run,
    inclusive bounds, outputs clamped to [0, 1]."""
    out = np.zeros(output_count, dtype=np.float32)
    n = rows.n if row_count is None else min(int(row_count), rows.n)
    r = 0
    while r < n:
        x = np.float32(inputs[rows.inp[r]])
        if rows.frm[r] <= x <= rows.to[r]:
            out[rows.out[r]] += rows.slope[r] * x + rows.cut[r]
            r += int(rows.skip[r])
        r += 1
    return np.clip(out, 0.0, 1.0)


def _psd_table(dna):
    """PSDNetFactory: each PSD output = product(weights) * product(clamped inputs), capped at 1."""
    c = dna.behavior.controls
    R = len(dna.definition.raw_control_names)
    P = int(c.psd_count)
    n = min(len(c.psd_rows), len(c.psd_columns), len(c.psd_values))
    rows = c.psd_rows[:n].astype(np.int64)
    cols = c.psd_columns[:n].astype(np.int64)
    vals = c.psd_values[:n].astype(np.float64)
    weights = np.ones(P, dtype=np.float64)
    members = [[] for _ in range(P)]
    for r, col, v in zip(rows, cols, vals):
        if R <= r < R + P:
            members[r - R].append(int(col))
            weights[r - R] *= v
    return NS(weights=weights.astype(np.float32), members=[np.array(m, np.int64) for m in members])


def _prepare(dna):
    cache = dna.__dict__.get("_rl_cache")
    if cache is not None:
        return cache
    cache = NS()
    cache.layout = control_layout(dna)
    cache.gui_to_raw = _conditional_rows(dna.behavior.controls.gui_to_raw)
    cache.anim = _conditional_rows(dna.behavior.animated_maps.conditionals)
    cache.psd = _psd_table(dna)
    f = dna.definition
    ext = dna.descriptor_ext
    deg = dna.descriptor.rotation_unit == 0
    cache.neutral_t = f.neutral_joint_translations.astype(np.float64)
    cache.neutral_q = euler_to_quat(f.neutral_joint_rotations, ext.rotation_sequence, ext.rotation_sign, deg)
    J = len(f.joint_names)
    cache.neutral_local = _trs_matrices(cache.neutral_t, cache.neutral_q, np.ones((J, 3)))
    cache.parents = f.joint_hierarchy.astype(np.int64)
    cache.neutral_world = _world_matrices(cache.neutral_local, cache.parents)
    dna.__dict__["_rl_cache"] = cache
    return cache


def neutral_world_matrices(dna):
    """(J, 4, 4) bind-pose world matrices built from the DNA neutral joint transforms."""
    return _prepare(dna).neutral_world


# ---------------------------------------------------------------------------
# Evaluation
# ---------------------------------------------------------------------------

def evaluate(dna, raw_controls=None, lod=0, gui_controls=None, strict=True, half_float=False):
    """Evaluate the rig.

    raw_controls : {name: value} raw control values (CTRL_expressions.*). Applied after the
                   GUI mapping, so they override it. Values are not clamped (same as RigLogic).
    gui_controls : optional {name: value} GUI control values (CTRL_L_mouth_*.ty, ...); when given
                   the raw section is first filled by the GUI->raw conditional table.
    lod          : level of detail (0 = full rig).
    half_float   : emulate RigLogic's default FloatingPointType::HalfFloat storage of the joint
                   matrices (float16 values). Default False = float32 (the DNA's own precision).

    Returns NS with:
      controls        (total,)  full input vector [raw | psd | ml | rbf]
      raw, psd        views into controls
      joint_deltas    (J, 9)    [tx ty tz rx ry rz sx sy sz] deltas in DNA units
      translation     (J, 3)    local translation  = neutral + delta
      rotation        (J, 4)    local rotation quaternion (x, y, z, w) = q(neutral) * q(delta)
      scale           (J, 3)    local scale        = 1 + delta
      local, world    (J, 4, 4) posed joint matrices (column vectors, DNA coordinate system)
      neutral_world   (J, 4, 4) bind pose
      blend_shapes    (C,)      blend shape channel weights
      animated_maps   (A,)      animated map (wrinkle mask) values in [0, 1]
      warnings        list[str]
    """
    cache = _prepare(dna)
    lay = cache.layout
    beh = dna.behavior
    warnings = []
    inputs = np.zeros(lay.total, dtype=np.float32)

    # 1. GUI -> raw
    if gui_controls:
        gui = np.zeros(len(dna.definition.gui_control_names), dtype=np.float32)
        for name, v in gui_controls.items():
            try:
                gui[resolve_control(dna, name, "gui")] = v
            except KeyError:
                if strict:
                    raise
                warnings.append(f"ignored unknown GUI control {name!r}")
        inputs[:lay.raw] = _conditional_forward(cache.gui_to_raw, gui, lay.raw)

    for name, v in (raw_controls or {}).items():
        try:
            inputs[resolve_control(dna, name, "raw")] = v
        except KeyError:
            if strict:
                raise
            warnings.append(f"ignored unknown raw control {name!r}")

    # 2. ML and RBF controls (not evaluated)
    if lay.ml:
        warnings.append("machine-learned behavior present but not evaluated (ML controls = 0)")
    if lay.rbf:
        # MetaHuman faces (UE 5.6+) carry one RBF solver for neck correctives, driven by the raw
        # quaternion controls neck_01/neck_02/head.q*. With the head at rest the solver lands on its
        # "default" pose, which has no outputs, so 0 is exact for static face poses.
        warnings.append("RBF behavior present but not evaluated (RBF pose controls = 0; exact only while "
                        "the solver's input joints, e.g. neck/head, stay at rest)")

    # 3. PSD: clamp inputs to [0, 1] first, then products, capped at 1
    clamped = np.clip(inputs, 0.0, 1.0)
    for k in range(lay.psd):
        cols = cache.psd.members[k]
        if len(cols) == 0:
            continue
        inputs[lay.psd_offset + k] = min(1.0, float(cache.psd.weights[k] * np.prod(clamped[cols])))

    # 4. joints: out[outputIndices[:rows]] = values[:rows] @ inputs[inputIndices]
    J = len(dna.definition.joint_names)
    out = np.zeros(J * ATTRS_PER_JOINT, dtype=np.float64)
    for g in beh.joints.groups:
        rows = int(g.lods[lod]) if lod < len(g.lods) else 0
        if rows == 0 or len(g.input_indices) == 0:
            continue
        vals = g.values[:rows]
        if half_float:
            vals = vals.astype(np.float16)
        x = inputs[g.input_indices.astype(np.int64)].astype(np.float64)
        out[g.output_indices[:rows].astype(np.int64)] = vals.astype(np.float64) @ x
    deltas = out.reshape(J, ATTRS_PER_JOINT)

    tw = getattr(dna, "twist_swing_behavior", None)
    if tw is not None and (tw.twists or tw.swings):
        warnings.append("twist/swing behavior present but not evaluated")
    jb = getattr(dna, "joint_behavior_metadata", None)
    if jb is not None and any(r[1] != 0 for r in jb.joint_representations):
        warnings.append("some joints use quaternion rotation representation; evaluated as Euler")

    # 5. blend shapes: out[outputIndices[i]] = inputs[inputIndices[i]] for i < lods[lod]
    bsc = beh.blend_shape_channels
    C = len(dna.definition.blend_shape_channel_names)
    blend = np.zeros(C, dtype=np.float32)
    n_bs = int(bsc.lods[lod]) if lod < len(bsc.lods) else 0
    if n_bs:
        blend[bsc.output_indices[:n_bs].astype(np.int64)] = inputs[bsc.input_indices[:n_bs].astype(np.int64)]

    # 6. animated maps (conditional table over raw + psd, clamped)
    am = beh.animated_maps
    A = len(dna.definition.animated_map_names)
    n_am = int(am.lods[lod]) if lod < len(am.lods) else 0
    anim = _conditional_forward(cache.anim, inputs, A, n_am) if A else np.zeros(0, np.float32)

    # combine with neutral pose
    ext = dna.descriptor_ext
    deg = dna.descriptor.rotation_unit == 0
    t = cache.neutral_t + deltas[:, 0:3]
    dq = euler_to_quat(deltas[:, 3:6], ext.rotation_sequence, ext.rotation_sign, deg)
    q = quat_mul(cache.neutral_q, dq)
    s = 1.0 + deltas[:, 6:9]
    local = _trs_matrices(t, q, s)
    world = _world_matrices(local, cache.parents)

    return NS(
        controls=inputs,
        raw=inputs[:lay.raw],
        psd=inputs[lay.psd_offset:lay.psd_offset + lay.psd],
        joint_deltas=deltas,
        translation=t,
        rotation=q,
        scale=s,
        local=local,
        world=world,
        neutral_world=cache.neutral_world,
        blend_shapes=blend,
        animated_maps=anim,
        warnings=warnings,
        lod=lod,
    )

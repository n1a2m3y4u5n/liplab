"""MetaHuman DNA (.dna) reader: pure Python + numpy.

The layout follows OpenRigLogic (MIT, github.com/EpicGames/openriglogic):
  - src/dna/DNA.h                         (every Raw* struct and its field order)
  - src/terse/archives/binary/InputArchive.h (terse binary serializer)
  - src/dna/stream/FilteredBinaryInputArchive.h (uint32 sizes/offsets, Network = big-endian)

Wire format (terse, big-endian)
  - scalars: raw big-endian bytes (u8/u16/u32/f32); bool = u8
  - std::vector / DynArray / std::string: u32 element count, then elements
  - std::array<T, N>: N elements, no count
  - Matrix<T> = Vector<Vector<T>>
  - tuple/pair: elements back to back

File header
  'DNA' (3 bytes), u16 generation, u16 version   -> e.g. 2.1, 2.2 ... 2.8

  v2.1:  SectionLookupTable = 8 x u32 absolute offsets
         (descriptor, definition, behavior, controls, joints, blendShapeChannels,
          animatedMaps, geometry). Meshes carry an absolute u32 "next mesh" offset.
         File ends with the signature 'AND'.
  v2.2+: IndexTable = Vector<{u32 id, u32 version, u32 offset, u32 size}>.
         Each layer lives at [offset, offset+size). Layer ids are 4CC:
           desc 1.1 descriptor          defn 1.1 definition
           bhvr 1.1 behavior            geom 1.1 geometry
           mlbh 1.0 machine-learned behavior (>= 2.3)
           rbfb 1.0 RBF behavior (>= 2.4)   rbfe 1.0 RBF behavior ext (>= 2.5)
           jbmd 1.0 joint behavior metadata (>= 2.4)
           twsw 1.0 twist/swing behavior (>= 2.4)
           mlbe 1.0 machine-learned behavior ext (>= 2.6)
           dsce 1.0 descriptor ext (>= 2.7; face winding order added in 2.8)
         Meshes carry a u32 size (bytes after the size field) instead of an offset.
         Unknown layers are kept as raw bytes.

Entry points
  read_dna_bytes(data, meshes=None)  -> DNA   (pure function of the bytes)
  load(path, meshes=None)            -> DNA   (reads the file, then read_dna_bytes)

`meshes` optionally limits which geometry meshes are decoded (indices or names);
skipped meshes are jumped over via their offset/size exactly like the C++ filter.
"""

from __future__ import annotations

import struct
from types import SimpleNamespace

import numpy as np

__all__ = ["DNA", "DNAFormatError", "read_dna_bytes", "load", "lod_indices"]

SUPPORTED_GENERATION = 2
LATEST_KNOWN_VERSION = (2, 8)


class DNAFormatError(ValueError):
    pass


class NS(SimpleNamespace):
    """Plain attribute bag (a dict with dots)."""

    def keys(self):
        return list(self.__dict__.keys())


# ---------------------------------------------------------------------------
# Low-level big-endian stream
# ---------------------------------------------------------------------------

_U16 = struct.Struct(">H")
_U32 = struct.Struct(">I")
_I32 = struct.Struct(">i")
_F32 = struct.Struct(">f")


class _Stream:
    __slots__ = ("buf", "pos", "size")

    def __init__(self, buf, pos=0):
        self.buf = buf
        self.pos = pos
        self.size = len(buf)

    # scalars -------------------------------------------------------------
    def u8(self):
        v = self.buf[self.pos]
        self.pos += 1
        return v

    def u16(self):
        v = _U16.unpack_from(self.buf, self.pos)[0]
        self.pos += 2
        return v

    def u32(self):
        v = _U32.unpack_from(self.buf, self.pos)[0]
        self.pos += 4
        return v

    def i32(self):
        v = _I32.unpack_from(self.buf, self.pos)[0]
        self.pos += 4
        return v

    def f32(self):
        v = _F32.unpack_from(self.buf, self.pos)[0]
        self.pos += 4
        return v

    def raw(self, n):
        if self.pos + n > self.size:
            raise DNAFormatError(f"read past end of data at {self.pos} (+{n})")
        b = bytes(self.buf[self.pos:self.pos + n])
        self.pos += n
        return b

    def seek(self, pos):
        if pos < 0 or pos > self.size:
            raise DNAFormatError(f"seek out of range: {pos}")
        self.pos = pos

    # sequences -----------------------------------------------------------
    def _count(self, item_size):
        n = self.u32()
        if self.pos + n * item_size > self.size:
            raise DNAFormatError(f"array of {n} x {item_size}B at {self.pos - 4} exceeds file size")
        return n

    def _arr(self, dtype_be, itemsize, native):
        n = self._count(itemsize)
        a = np.frombuffer(self.buf, dtype=dtype_be, count=n, offset=self.pos).astype(native)
        self.pos += n * itemsize
        return a

    def arr_u16(self):
        return self._arr(">u2", 2, np.uint16)

    def arr_u32(self):
        return self._arr(">u4", 4, np.uint32)

    def arr_f32(self):
        return self._arr(">f4", 4, np.float32)

    def string(self):
        n = self._count(1)
        s = bytes(self.buf[self.pos:self.pos + n]).decode("utf-8", errors="replace")
        self.pos += n
        return s

    def vec(self, fn):
        n = self.u32()
        if n > self.size:
            raise DNAFormatError(f"implausible vector length {n} at {self.pos - 4}")
        return [fn(self) for _ in range(n)]

    def strings(self):
        return self.vec(_Stream.string)

    def matrix_u16(self):
        return self.vec(_Stream.arr_u16)

    # small arrays read via struct (faster than numpy for tiny lengths) ---
    def small_f32(self):
        n = self._count(4)
        v = struct.unpack_from(">%df" % n, self.buf, self.pos)
        self.pos += 4 * n
        return v

    def small_u16(self):
        n = self._count(2)
        v = struct.unpack_from(">%dH" % n, self.buf, self.pos)
        self.pos += 2 * n
        return v

    def small_u32(self):
        n = self._count(4)
        v = struct.unpack_from(">%dI" % n, self.buf, self.pos)
        self.pos += 4 * n
        return v


# ---------------------------------------------------------------------------
# Raw struct readers (field order == serialize() order in DNA.h)
# ---------------------------------------------------------------------------

def _vec3(s):
    xs = s.arr_f32()
    ys = s.arr_f32()
    zs = s.arr_f32()
    if not (len(xs) == len(ys) == len(zs)):
        raise DNAFormatError("RawVector3Vector with mismatched xs/ys/zs")
    return np.stack([xs, ys, zs], axis=1) if len(xs) else np.zeros((0, 3), np.float32)


def _lod_mapping(s):
    lods = s.arr_u16()
    indices = s.matrix_u16()
    return NS(lods=lods, indices=indices)


def lod_indices(mapping, lod):
    """LODMapping::getIndices: indices[lods[lod]] (empty if out of range)."""
    if lod >= len(mapping.lods):
        return np.zeros(0, np.uint16)
    k = int(mapping.lods[lod])
    if k >= len(mapping.indices):
        return np.zeros(0, np.uint16)
    return mapping.indices[k]


def _descriptor(s):
    d = NS()
    d.name = s.string()
    d.archetype = s.u16()
    d.gender = s.u16()
    d.age = s.u16()
    d.metadata = s.vec(lambda t: (t.string(), t.string()))
    d.translation_unit = s.u16()  # 0 = cm, 1 = m
    d.rotation_unit = s.u16()     # 0 = degrees, 1 = radians
    d.coordinate_system = (s.u16(), s.u16(), s.u16())  # tdm::axis_dir for x, y, z
    d.lod_count = s.u16()
    d.max_lod = s.u16()
    d.complexity = s.string()
    d.db_name = s.string()
    return d


def _descriptor_ext(s, end, file_version):
    # v2.1-v2.7 layout: rotationSequence (u32), rotationSign (3 x u32 as int)
    # v2.8+: + faceWindingOrder (u8)
    e = NS()
    e.rotation_sequence = s.u32()
    e.rotation_sign = (s.i32(), s.i32(), s.i32())
    e.face_winding_order = 0
    if file_version >= (2, 8) and (end is None or s.pos < end):
        e.face_winding_order = s.u8()
    return e


def _default_descriptor_ext():
    return NS(rotation_sequence=0, rotation_sign=(1, 1, 1), face_winding_order=0)


def _definition(s):
    d = NS()
    d.lod_joint_mapping = _lod_mapping(s)
    d.lod_blend_shape_mapping = _lod_mapping(s)
    d.lod_animated_map_mapping = _lod_mapping(s)
    d.lod_mesh_mapping = _lod_mapping(s)
    d.gui_control_names = s.strings()
    d.raw_control_names = s.strings()
    d.joint_names = s.strings()
    d.blend_shape_channel_names = s.strings()
    d.animated_map_names = s.strings()
    d.mesh_names = s.strings()
    frm = s.arr_u16()
    to = s.arr_u16()
    d.mesh_blend_shape_channel_mapping = NS(mesh=frm, channel=to)
    d.joint_hierarchy = s.arr_u16()
    d.neutral_joint_translations = _vec3(s)
    d.neutral_joint_rotations = _vec3(s)
    return d


def _conditional_table(s):
    return NS(
        input_indices=s.arr_u16(),
        output_indices=s.arr_u16(),
        from_values=s.arr_f32(),
        to_values=s.arr_f32(),
        slope_values=s.arr_f32(),
        cut_values=s.arr_f32(),
    )


def _controls(s):
    c = NS()
    c.psd_count = s.u16()
    c.gui_to_raw = _conditional_table(s)
    c.psd_rows = s.arr_u16()
    c.psd_columns = s.arr_u16()
    c.psd_values = s.arr_f32()
    return c


def _joint_group(s):
    g = NS()
    g.lods = s.arr_u16()
    g.input_indices = s.arr_u16()
    g.output_indices = s.arr_u16()
    g.values = s.arr_f32()
    g.joint_indices = s.arr_u16()
    rows, cols = len(g.output_indices), len(g.input_indices)
    if rows * cols != len(g.values):
        raise DNAFormatError(f"joint group values {len(g.values)} != rows {rows} x cols {cols}")
    # DNA stores each joint group as a dense row-major sub-matrix (row = output attribute, col = input control)
    g.values = g.values.reshape(rows, cols) if rows and cols else np.zeros((rows, cols), np.float32)
    return g


def _joints(s):
    j = NS()
    j.row_count = s.u16()
    j.col_count = s.u16()
    j.groups = s.vec(_joint_group)
    return j


def _blend_shape_channels(s):
    return NS(lods=s.arr_u16(), input_indices=s.arr_u16(), output_indices=s.arr_u16())


def _animated_maps(s):
    return NS(lods=s.arr_u16(), conditionals=_conditional_table(s))


def _behavior_v22(s):
    b = NS()
    b.controls = _controls(s)
    b.joints = _joints(s)
    b.blend_shape_channels = _blend_shape_channels(s)
    b.animated_maps = _animated_maps(s)
    return b


def _behavior_v21(s, sections):
    b = NS()
    s.seek(sections["controls"])
    b.controls = _controls(s)
    s.seek(sections["joints"])
    b.joints = _joints(s)
    s.seek(sections["blendShapeChannels"])
    b.blend_shape_channels = _blend_shape_channels(s)
    s.seek(sections["animatedMaps"])
    b.animated_maps = _animated_maps(s)
    return b


# --- geometry ---------------------------------------------------------------

def _mesh_body(s):
    m = NS()
    m.positions = _vec3(s)
    us = s.arr_f32()
    vs = s.arr_f32()
    m.uvs = np.stack([us, vs], axis=1) if len(us) else np.zeros((0, 2), np.float32)
    m.normals = _vec3(s)
    lp = s.arr_u32()
    lt = s.arr_u32()
    ln = s.arr_u32()
    m.layouts = np.stack([lp, lt, ln], axis=1).astype(np.int64) if len(lp) else np.zeros((0, 3), np.int64)
    # faces: Vector<Vector<u32 layout index>> -> CSR (face_offsets, face_layout_indices)
    nf = s.u32()
    offs = np.zeros(nf + 1, np.int64)
    chunks = []
    for i in range(nf):
        f = s.small_u32()
        chunks.append(f)
        offs[i + 1] = offs[i] + len(f)
    flat = np.fromiter((x for f in chunks for x in f), dtype=np.int64, count=int(offs[-1]))
    m.face_offsets = offs
    m.face_layout_indices = flat
    m.maximum_influence_per_vertex = s.u16()
    # skin weights: one entry per vertex position -> CSR
    nv = s.u32()
    w_offs = np.zeros(nv + 1, np.int64)
    w_vals, w_jnts = [], []
    for i in range(nv):
        w = s.small_f32()
        j = s.small_u16()
        if len(w) != len(j):
            raise DNAFormatError("skin weights / joint indices length mismatch")
        w_vals.append(w)
        w_jnts.append(j)
        w_offs[i + 1] = w_offs[i] + len(w)
    total = int(w_offs[-1])
    m.skin_offsets = w_offs
    m.skin_weights = np.fromiter((x for w in w_vals for x in w), dtype=np.float32, count=total)
    m.skin_joints = np.fromiter((x for j in w_jnts for x in j), dtype=np.int64, count=total)
    # blend shape targets
    nt = s.u32()
    targets = []
    for _ in range(nt):
        t = NS()
        t.deltas = _vec3(s)
        t.vertex_indices = s.arr_u32().astype(np.int64)
        t.channel_index = s.u16()  # global blend shape channel index (definition.blend_shape_channel_names)
        targets.append(t)
    m.blend_shape_targets = targets
    return m


def _geometry(s, version, wanted):
    count = s.u32()
    meshes = []
    for i in range(count):
        if version == (2, 1):
            nxt = s.u32()  # absolute offset of the next mesh
            if wanted is None or i in wanted:
                m = _mesh_body(s)
            else:
                m = None
            s.seek(nxt)
        else:
            size = s.u32()
            base = s.pos
            if wanted is None or i in wanted:
                m = _mesh_body(s)
            else:
                m = None
            s.seek(base + size)
        meshes.append(m)
    return NS(meshes=meshes)


# --- newer layers -----------------------------------------------------------

def _activation(s):
    return NS(function_id=s.u16(), parameters=s.arr_f32())


def _nn_layer(s):
    return NS(biases=s.arr_f32(), weights=s.arr_f32(), activation=_activation(s))


def _neural_network(s):
    size = s.u32()
    base = s.pos
    n = NS()
    n.output_indices = s.arr_u16()
    n.input_indices = s.arr_u16()
    n.layers = s.vec(_nn_layer)
    s.seek(base + size)
    return n


def _machine_learned_behavior(s):
    m = NS()
    m.ml_control_names = s.strings()
    m.lod_neural_network_mapping = _lod_mapping(s)
    m.region_names = s.vec(lambda t: t.strings())          # [mesh][region]
    m.region_indices = s.vec(lambda t: t.matrix_u16())       # [mesh][region][net...]
    m.neural_networks = s.vec(_neural_network)
    return m


def _rbf_solver(s):
    size = s.u32()
    base = s.pos
    r = NS()
    r.name = s.string()
    r.raw_control_indices = s.arr_u16()
    r.pose_indices = s.arr_u16()
    r.raw_control_values = s.arr_f32()
    r.radius = s.f32()
    r.weight_threshold = s.f32()
    r.solver_type = s.u16()
    r.automatic_radius = s.u16()
    r.distance_method = s.u16()
    r.normalize_method = s.u16()
    r.function_type = s.u16()
    r.twist_axis = s.u16()
    s.seek(base + size)
    return r


def _rbf_behavior(s):
    r = NS()
    r.lod_solver_mapping = _lod_mapping(s)
    r.solvers = s.vec(_rbf_solver)
    r.poses = s.vec(lambda t: NS(name=t.string(), scale=t.f32()))
    return r


def _rbf_behavior_ext(s):
    r = NS()
    r.pose_control_names = s.strings()
    r.poses = s.vec(lambda t: NS(input_control_indices=t.arr_u16(),
                                 output_control_indices=t.arr_u16(),
                                 output_control_weights=t.arr_f32()))
    return r


def _joint_behavior_metadata(s):
    # per joint: translation, rotation, scale representation enums (u16 each)
    return NS(joint_representations=s.vec(lambda t: (t.u16(), t.u16(), t.u16())))


def _twist_swing(s):
    def twist(t):
        return NS(blend_weights=t.arr_f32(), output_joint_indices=t.arr_u16(),
                  input_control_indices=t.arr_u16(), twist_axis=t.u16())
    return NS(twists=s.vec(twist), swings=s.vec(twist))


def _ml_behavior_ext(s):
    def op(t):
        return NS(parameters=t.arr_u32(), set_dependency_indices=t.arr_u16(),
                  dependency_indices=t.arr_u16(), operation_type=t.u16())

    def type_data(t):
        return NS(lod_operation_mappings=t.vec(_lod_mapping), operations=t.vec(lambda u: u.vec(op)))

    m = NS()
    m.type_data = s.vec(type_data)
    m.joints = NS(parameter_keys=s.arr_u16(), parameter_values=s.arr_u16(),
                  input_indices=s.arr_u16(), output_indices=s.arr_u16())
    return m


def _sid4(name):
    return struct.unpack(">I", name.encode("ascii"))[0]


def _rev(gen, ver):
    return (gen << 16) | ver


_LAYERS = {
    (_sid4("desc"), _rev(1, 1)): "descriptor",
    (_sid4("defn"), _rev(1, 1)): "definition",
    (_sid4("bhvr"), _rev(1, 1)): "behavior",
    (_sid4("geom"), _rev(1, 1)): "geometry",
    (_sid4("mlbh"), _rev(1, 0)): "machine_learned_behavior",
    (_sid4("rbfb"), _rev(1, 0)): "rbf_behavior",
    (_sid4("rbfe"), _rev(1, 0)): "rbf_behavior_ext",
    (_sid4("jbmd"), _rev(1, 0)): "joint_behavior_metadata",
    (_sid4("twsw"), _rev(1, 0)): "twist_swing_behavior",
    (_sid4("mlbe"), _rev(1, 0)): "machine_learned_behavior_ext",
    (_sid4("dsce"), _rev(1, 0)): "descriptor_ext",
}


def _layer_label(lid, lver):
    try:
        tag = struct.pack(">I", lid).decode("ascii")
    except UnicodeDecodeError:
        tag = hex(lid)
    return f"{tag}{lver >> 16}.{lver & 0xFFFF}"


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

class DNA(NS):
    """Parsed DNA. Attributes: version, layers, descriptor, descriptor_ext, definition,
    behavior, geometry, and (when present) machine_learned_behavior, rbf_behavior,
    rbf_behavior_ext, joint_behavior_metadata, twist_swing_behavior,
    machine_learned_behavior_ext, unknown_layers."""

    # convenience lookups -------------------------------------------------
    def mesh_index(self, name_or_index):
        if isinstance(name_or_index, (int, np.integer)):
            return int(name_or_index)
        names = self.definition.mesh_names
        if name_or_index in names:
            return names.index(name_or_index)
        low = [n.lower() for n in names]
        if name_or_index.lower() in low:
            return low.index(name_or_index.lower())
        raise KeyError(f"mesh {name_or_index!r} not in {names}")

    def meshes_for_lod(self, lod=0):
        return [int(i) for i in lod_indices(self.definition.lod_mesh_mapping, lod)]

    def joints_for_lod(self, lod=0):
        return [int(i) for i in lod_indices(self.definition.lod_joint_mapping, lod)]

    @property
    def raw_control_names(self):
        return self.definition.raw_control_names

    @property
    def gui_control_names(self):
        return self.definition.gui_control_names

    def summary(self):
        d, f = self.descriptor, self.definition
        lines = [
            f"DNA {self.version[0]}.{self.version[1]}  name={d.name!r}  lods={d.lod_count}",
            f"  units: translation={'cm' if d.translation_unit == 0 else 'm'} "
            f"rotation={'deg' if d.rotation_unit == 0 else 'rad'}  coord_sys={d.coordinate_system}",
            f"  rotation_sequence={self.descriptor_ext.rotation_sequence} sign={self.descriptor_ext.rotation_sign}",
            f"  gui={len(f.gui_control_names)} raw={len(f.raw_control_names)} psd={self.behavior.controls.psd_count} "
            f"joints={len(f.joint_names)} groups={len(self.behavior.joints.groups)} "
            f"blendshapes={len(f.blend_shape_channel_names)} animmaps={len(f.animated_map_names)} meshes={len(f.mesh_names)}",
            f"  layers: {', '.join(self.layers)}",
        ]
        return "\n".join(lines)


def _parse_wanted(meshes, definition):
    if meshes is None:
        return None
    out = set()
    names = definition.mesh_names
    for m in meshes:
        if isinstance(m, (int, np.integer)):
            out.add(int(m))
        elif m in names:
            out.add(names.index(m))
        else:
            raise KeyError(f"mesh {m!r} not found")
    return out


def read_dna_bytes(data, meshes=None) -> DNA:
    """Parse DNA bytes. Pure function of `data`.

    meshes: None = decode all meshes; otherwise an iterable of mesh indices/names to decode
            (others are left as None in dna.geometry.meshes).
    """
    buf = memoryview(data)
    s = _Stream(buf)
    if s.raw(3) != b"DNA":
        raise DNAFormatError("missing 'DNA' signature")
    gen = s.u16()
    ver = s.u16()
    version = (gen, ver)
    if gen != SUPPORTED_GENERATION:
        raise DNAFormatError(f"unsupported DNA generation {gen}.{ver}")
    dna = DNA(version=version, layers=[], unknown_layers=[])
    dna.descriptor_ext = _default_descriptor_ext()

    if version == (2, 1):
        names = ["descriptor", "definition", "behavior", "controls", "joints",
                 "blendShapeChannels", "animatedMaps", "geometry"]
        sections = {n: s.u32() for n in names}
        dna.sections = sections
        s.seek(sections["descriptor"])
        dna.descriptor = _descriptor(s)
        s.seek(sections["definition"])
        dna.definition = _definition(s)
        dna.behavior = _behavior_v21(s, sections)
        s.seek(sections["geometry"])
        dna.geometry = _geometry(s, version, _parse_wanted(meshes, dna.definition))
        eof = s.raw(3)
        if eof != b"AND":
            raise DNAFormatError(f"v2.1 end signature mismatch: {eof!r}")
        dna.layers = ["desc(v2.1 sections)", "defn", "bhvr", "geom"]
        return dna

    # v2.2+ : index table of layers
    n = s.u32()
    index = []
    for _ in range(n):
        index.append((s.u32(), s.u32(), s.u32(), s.u32()))  # id, version, offset, size
    dna.index_table = index
    dna.layer_usage = {}
    known = {}
    for lid, lver, off, size in index:
        name = _LAYERS.get((lid, lver))
        dna.layers.append(_layer_label(lid, lver) + ("" if name else "(unknown)"))
        if name is None:
            dna.unknown_layers.append(NS(id=lid, version=lver, label=_layer_label(lid, lver),
                                         data=bytes(buf[off:off + size])))
        else:
            known[name] = (off, size)

    def parse(name, fn, *args):
        if name not in known:
            return None
        off, size = known[name]
        sub = _Stream(buf, off)
        out = fn(sub, *args)
        if sub.pos > off + size:
            raise DNAFormatError(f"layer {name} overran its size ({sub.pos - off} > {size})")
        # A layer that is not consumed to the byte means the layout differs from what we know
        # (e.g. a newer DNA version added fields). Kept as a warning, see dna.layer_usage.
        dna.layer_usage[name] = (sub.pos - off, size)
        return out

    # descriptor and definition first (geometry filtering needs mesh names)
    dna.descriptor = parse("descriptor", _descriptor)
    dna.definition = parse("definition", _definition)
    if dna.descriptor is None or dna.definition is None:
        raise DNAFormatError("descriptor/definition layer missing")
    if "descriptor_ext" in known:
        off, size = known["descriptor_ext"]
        sub = _Stream(buf, off)
        dna.descriptor_ext = _descriptor_ext(sub, off + size, version)
        dna.layer_usage["descriptor_ext"] = (sub.pos - off, size)
    dna.behavior = parse("behavior", _behavior_v22)
    dna.geometry = parse("geometry", _geometry, version, _parse_wanted(meshes, dna.definition))
    if dna.geometry is None:
        dna.geometry = NS(meshes=[])
    dna.machine_learned_behavior = parse("machine_learned_behavior", _machine_learned_behavior)
    dna.rbf_behavior = parse("rbf_behavior", _rbf_behavior)
    dna.rbf_behavior_ext = parse("rbf_behavior_ext", _rbf_behavior_ext)
    dna.joint_behavior_metadata = parse("joint_behavior_metadata", _joint_behavior_metadata)
    dna.twist_swing_behavior = parse("twist_swing_behavior", _twist_swing)
    dna.machine_learned_behavior_ext = parse("machine_learned_behavior_ext", _ml_behavior_ext)

    # DNA::postLoadActions: synthesize RBF pose ext when only the old RBF layer exists
    if dna.rbf_behavior is not None and dna.rbf_behavior_ext is None and dna.rbf_behavior.poses:
        offset = (len(dna.definition.raw_control_names) + dna.behavior.controls.psd_count
                  + (len(dna.machine_learned_behavior.ml_control_names) if dna.machine_learned_behavior else 0))
        dna.rbf_behavior_ext = NS(
            pose_control_names=[p.name for p in dna.rbf_behavior.poses],
            poses=[NS(input_control_indices=np.zeros(0, np.uint16),
                      output_control_indices=np.array([offset + i], np.uint16),
                      output_control_weights=np.array([1.0], np.float32))
                   for i in range(len(dna.rbf_behavior.poses))])
    partial = {k: v for k, v in dna.layer_usage.items() if v[0] != v[1]}
    if partial:
        dna.layer_warning = f"layers not consumed exactly (read, size): {partial}"
    if version > LATEST_KNOWN_VERSION:
        dna.warning = (f"DNA {gen}.{ver} is newer than the newest layout read from OpenRigLogic "
                       f"({LATEST_KNOWN_VERSION[0]}.{LATEST_KNOWN_VERSION[1]}); parsed with the latest layout")
    return dna


def load(path, meshes=None) -> DNA:
    with open(path, "rb") as fh:
        data = fh.read()
    return read_dna_bytes(data, meshes=meshes)


if __name__ == "__main__":  # quick inspection: python dna_reader.py file.dna
    import sys
    import time

    t0 = time.time()
    d = load(sys.argv[1])
    print(d.summary())
    print(f"  parsed in {time.time() - t0:.1f}s")
    for i, name in enumerate(d.definition.mesh_names):
        m = d.geometry.meshes[i]
        if m is not None:
            print(f"  mesh {i:2d} {name:28s} v={len(m.positions):6d} layouts={len(m.layouts):6d} "
                  f"faces={len(m.face_offsets) - 1:6d} bs={len(m.blend_shape_targets)}")

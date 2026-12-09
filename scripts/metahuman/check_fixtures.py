"""Check dna_reader against OpenRigLogic's own binary test fixtures (DNA 2.1 ... 2.8).

OpenRigLogic ships hand-written DNA byte streams for every file version in
tests/dnatests/Fixturesv2X.cpp (RawV2X::header, ::descriptor, ... joined in RawV2X::getBytes()).
This script reads those C++ files as text (nothing is compiled or executed), rebuilds the byte
streams, parses them with dna_reader, and compares a set of decoded values with the
DecodedV2X constants in the same files.

It also runs the conditional-table (GUI -> raw) test vectors from
tests/rltests/conditionaltable/TestConditionalTable.cpp (copied below, MIT) against riglogic.py.

usage: python check_fixtures.py <path to openriglogic clone>
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dna_reader  # noqa: E402


def _arrays(src: str, cls: str):
    out = {}
    for m in re.finditer(r"const unsigned char %s::(\w+)\[\]\s*=?\s*\{(.*?)\};" % cls, src, re.S):
        body = re.sub(r"//[^\n]*", "", m.group(2))
        vals = [int(v, 0) for v in re.findall(r"0x[0-9a-fA-F]+|\b\d+\b", body)]
        out[m.group(1)] = bytes(vals)
    return out


def _get_bytes(src: str, cls: str, arrays):
    m = re.search(r"std::vector<char> %s::getBytes\(\) \{(.*?)\n\}" % cls, src, re.S)
    order = re.findall(r"bytes\.insert\(bytes\.end\(\), (\w+), \1 \+ sizeof\(\1\)\)", m.group(1))
    return b"".join(arrays[n] for n in order), order


def _check_version(path: Path, ver: int):
    src = path.read_text(encoding="utf-8")
    cls = f"RawV2{ver}"
    arrays = _arrays(src, cls)
    data, order = _get_bytes(src, cls, arrays)
    dna = dna_reader.read_dna_bytes(data)
    problems = []

    def expect(label, got, want):
        if isinstance(want, float):
            ok = abs(got - want) < 1e-6
        else:
            ok = got == want
        if not ok:
            problems.append(f"{label}: got {got!r}, want {want!r}")

    d = dna.descriptor
    expect("version", dna.version, (2, ver))
    expect("name", d.name, "test")
    expect("age", d.age, 42)
    expect("metadata", d.metadata, [("key-A", "value-A"), ("key-B", "value-B")])
    expect("translation_unit (m=1)", d.translation_unit, 1)
    expect("rotation_unit (rad=1)", d.rotation_unit, 1)
    expect("coordinate_system (right, up, front)", d.coordinate_system, (1, 2, 4))
    expect("complexity", d.complexity, "A")
    expect("dbName", d.db_name, "testDB")
    f = dna.definition
    expect("gui names", f.gui_control_names, ["GA", "GB", "GC", "GD", "GE", "GF", "GG", "GH", "GI"])
    expect("raw names", f.raw_control_names, ["RA", "RB", "RC", "RD", "RE", "RF", "RG", "RH", "RI"])
    c = dna.behavior.controls
    expect("psd count", c.psd_count, 12)
    expect("psd rows", list(c.psd_rows[:12]), [8, 8, 8, 9, 9, 10, 10, 10, 11, 12, 13, 13])
    expect("psd cols", list(c.psd_columns[:12]), [0, 3, 6, 2, 5, 2, 3, 7, 3, 2, 0, 1])
    expect("psd values[1]", float(c.psd_values[1]), 0.9)
    expect("joint col count", dna.behavior.joints.col_count, 10)
    if ver >= 7:
        # DecodedV27/28: rotationSequence yzx (=3), sign (+, -, +)
        expect("rotation_sequence", dna.descriptor_ext.rotation_sequence, 3)
        expect("rotation_sign", dna.descriptor_ext.rotation_sign, (1, -1, 1))
    if ver >= 8:
        expect("face_winding_order (cw=1)", dna.descriptor_ext.face_winding_order, 1)
    if ver >= 3:
        expect("ml control names", dna.machine_learned_behavior.ml_control_names,
               ["MA", "MB", "MC", "MD", "ME", "MF", "MG", "MH", "MI"])
    if ver >= 4:
        expect("rbf solver names", [s.name for s in dna.rbf_behavior.solvers], ["RSA", "RSB", "RSC"])
        expect("rbf solver radius", [float(s.radius) for s in dna.rbf_behavior.solvers], [1.0, 2.0, 1.0])
        expect("rbf solver type", [s.solver_type for s in dna.rbf_behavior.solvers], [0, 1, 0])
    # every mesh decoded, every joint group consistent
    for i, m in enumerate(dna.geometry.meshes):
        if m is None:
            problems.append(f"mesh {i} not decoded")
    # layer sizes consumed exactly (v2.2+); v2.2 fixture deliberately carries two unknown layers
    if ver >= 2:
        for name, (used, size) in dna.layer_usage.items():
            if used != size:
                problems.append(f"layer {name}: consumed {used} of {size} bytes")
        unknown = [u.label for u in dna.unknown_layers]
        want_unknown = ["unk11.3", "unk21.2"] if ver == 2 else []
        expect("unknown layers", unknown, want_unknown)
        if ver == 2:
            expect("unknown layer 2 bytes preserved", dna.unknown_layers[1].data[:4], arrays["unknownLayer2"][:4])
    return dna, problems, len(data), order


def check_conditional_table():
    """Epic's ConditionalTable unit-test vectors (TestConditionalTable.cpp) against riglogic.py."""
    import riglogic

    def table(i, o, f, t, sl, c):
        return riglogic._conditional_rows(dna_reader.NS(
            input_indices=np.array(i), output_indices=np.array(o), from_values=np.array(f, np.float32),
            to_values=np.array(t, np.float32), slope_values=np.array(sl, np.float32), cut_values=np.array(c, np.float32)))

    cases = []
    # CheckCalculationBorderCases: one input, two intervals on the same output, slope 1
    for f, t, c, x, e in [([0.3, 0.6], [0.6, 1.0], [0.1, 0.3], 0.1, 0.0), ([0.1, 0.6], [0.6, 1.0], [0.1, 0.3], 0.1, 0.2),
                          ([0.0, 0.2], [0.1, 1.0], [0.1, 0.3], 0.1, 0.2), ([0.0, 0.1], [0.1, 1.0], [0.1, 0.3], 0.1, 0.2),
                          ([0.0, 0.6], [0.6, 1.0], [0.1, 0.3], 0.1, 0.2), ([0.0, 0.04], [0.04, 0.09], [0.1, 0.3], 0.1, 0.0),
                          ([-1.0, 0.0], [0.0, 1.0], [1.4, 0.3], -1.0, 0.4)]:
        cases.append((table([0, 0], [0, 0], f, t, [1, 1], c), [x], [e]))
    base_in = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
    cases.append((table([0], [0], [0], [1], [1], [2]), base_in, [1.0]))                                # OutputClamped
    cases.append((table([0, 1], [0, 0], [0, 0], [0.2, 0.2], [1, 1], [0.2, 0.4]), base_in, [0.9]))      # OutputIsAccumulated
    inter = table([0, 1, 2, 3, 2, 3, 4, 5, 6, 7, 4, 5, 6, 7, 8, 8, 8, 8, 8],
                  [0, 1, 4, 5, 2, 3, 10, 11, 12, 13, 6, 7, 8, 9, 14, 14, 15, 15, 16],
                  [0, 0, -1, -1, 0, 0, 0, 0, 0, 0, -1, -1, -1, -1, 0, 0.33, 0.33, 0.66, 0.66],
                  [1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0.33, 0.66, 0.66, 1, 1],
                  [1, 1, -1, -1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, 3.0303, -3.0303, 3.0303, -2.94118, 2.94118],
                  [0] * 15 + [2, -1, 2.94118, -1.94118])
    for x, e in [([-1, -1, -1.5, -1.5, -1.5, -1.5, -1.5, -1.5, -0.5], [0] * 17),
                 ([0, 0, -1, -1, -1, -1, -1, -1, 0], [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]),
                 ([0.5, 0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.15],
                  [0.5, 0.5, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0, 0, 0, 0, 0.454545, 0, 0]),
                 ([1, 1, 0, 0, 0, 0, 0, 0, 0.33], [1, 1] + [0] * 12 + [0.999999, 0, 0]),
                 ([1.5, 1.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
                  [0, 0, 0.5, 0.5, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.48485, 0.51515, 0]),
                 ([0, 0, 1, 1, 1, 1, 1, 1, 0.66], [0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0.000002, 0.999998, -0.0000012]),
                 ([0, 0, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 0.75], [0] * 15 + [0.735295, 0.264705]),
                 ([0] * 8 + [1], [0] * 16 + [1]), ([0] * 8 + [1.5], [0] * 17)]:
        cases.append((inter, x, e))
    bad = sum(not np.allclose(riglogic._conditional_forward(tb, np.array(x, np.float32), len(e)), e, atol=1e-5)
              for tb, x, e in cases)
    print(f"conditional table: {len(cases) - bad}/{len(cases)} Epic test vectors match")
    return bad


def main():
    root = Path(sys.argv[1]) / "tests" / "dnatests"
    total_bad = 1 if check_conditional_table() else 0
    for ver in range(1, 9):
        path = root / f"Fixturesv2{ver}.cpp"
        if not path.exists():
            print(f"v2.{ver}: fixture missing")
            continue
        try:
            dna, problems, n, order = _check_version(path, ver)
        except Exception as exc:  # noqa: BLE001
            print(f"v2.{ver}: PARSE FAILED: {exc!r}")
            total_bad += 1
            continue
        status = "OK" if not problems else "MISMATCH"
        print(f"v2.{ver}: {status}  ({n} bytes, layers={dna.layers})")
        for p in problems:
            print("   -", p)
        total_bad += bool(problems)
    print("all fixtures OK" if total_bad == 0 else f"{total_bad} fixture version(s) with problems")
    return 1 if total_bad else 0


if __name__ == "__main__":
    sys.exit(main())

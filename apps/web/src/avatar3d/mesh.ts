/**
 * Plain mesh data (typed arrays) for the procedural head: no three.js here, so the geometry and the morph targets can be
 * unit-tested in Node and handed to the GPU unchanged (scene.ts wraps them in BufferGeometry).
 */

export type Morphs = {
  names: readonly string[];
  /** per target: position deltas (morphTargetsRelative), same length as `position` */
  position: Float32Array[];
  /** per target: normal deltas */
  normal: Float32Array[];
};

export type MeshData = {
  position: Float32Array;
  normal: Float32Array;
  /** linear RGB vertex colours */
  color: Float32Array;
  index: Uint32Array;
  uv?: Float32Array;
  /** 0..1 per vertex: how much of the lip material (smoother, wetter) the skin shader blends in */
  lip?: Float32Array;
  morphs?: Morphs;
};

/** sRGB hex → linear RGB triple */
export function lin(hex: number): [number, number, number] {
  const c = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [c((hex >> 16) & 255), c((hex >> 8) & 255), c(hex & 255)];
}

export const mixRgb = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [
  a[0]! + (b[0]! - a[0]!) * t,
  a[1]! + (b[1]! - a[1]!) * t,
  a[2]! + (b[2]! - a[2]!) * t,
];

/** Area-weighted vertex normals for an indexed triangle list. */
export function vertexNormals(pos: ArrayLike<number>, index: ArrayLike<number>, out = new Float32Array(pos.length)): Float32Array {
  out.fill(0);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]! * 3, b = index[i + 1]! * 3, c = index[i + 2]! * 3;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      out[k] += nx;
      out[k + 1] += ny;
      out[k + 2] += nz;
    }
  }
  for (let k = 0; k < out.length; k += 3) {
    const l = Math.sqrt(out[k]! ** 2 + out[k + 1]! ** 2 + out[k + 2]! ** 2) || 1;
    out[k] /= l;
    out[k + 1] /= l;
    out[k + 2] /= l;
  }
  return out;
}

/** Normal deltas of a morph: normals of (base + scale·delta) minus the base normals. */
export function morphNormalDelta(pos: Float32Array, index: Uint32Array, baseNormal: Float32Array, deltas: Float32Array[], scales: number[]): Float32Array {
  const p = new Float32Array(pos);
  deltas.forEach((d, j) => {
    const s = scales[j]!;
    for (let k = 0; k < p.length; k++) p[k] += d[k]! * s;
  });
  const n = vertexNormals(p, index);
  for (let k = 0; k < n.length; k++) n[k] -= baseNormal[k]!;
  return n;
}

/** Growable vertex / index buffers for the part builders. */
export class Builder {
  pos: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  get count() {
    return this.pos.length / 3;
  }
  vert(x: number, y: number, z: number, rgb: readonly number[], u = 0, v = 0): number {
    this.pos.push(x, y, z);
    this.col.push(rgb[0]!, rgb[1]!, rgb[2]!);
    this.uv.push(u, v);
    return this.count - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  /** quad a-b-c-d counter-clockwise seen from outside */
  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }
  /**
   * A (rows × cols) grid already pushed as consecutive vertices starting at `start`, row-major. `wrap` closes the
   * columns into a ring. `flip` reverses the winding.
   */
  grid(start: number, rows: number, cols: number, wrap = false, flip = false) {
    const cmax = wrap ? cols : cols - 1;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cmax; c++) {
        const c1 = (c + 1) % cols;
        const a = start + r * cols + c, b = start + r * cols + c1, d = start + (r + 1) * cols + c, e = start + (r + 1) * cols + c1;
        if (flip) this.quad(a, b, e, d);
        else this.quad(a, d, e, b);
      }
    }
  }
  /** number of triangles so far (a mark for `orient`) */
  get tris() {
    return this.idx.length / 3;
  }
  /**
   * Make every triangle since `from` face away from `inside(x, y, z)` (a point inside the part, possibly depending on
   * where the triangle is): winding by construction, not by remembering which way each grid was built.
   */
  orient(from: number, inside: (x: number, y: number, z: number) => readonly number[]) {
    const P = this.pos, I = this.idx;
    for (let t = from; t < I.length / 3; t++) {
      const a = I[t * 3]! * 3, b = I[t * 3 + 1]! * 3, c = I[t * 3 + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
      const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const mx = (P[a]! + P[b]! + P[c]!) / 3, my = (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3, mz = (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3;
      const o = inside(mx, my, mz);
      if (nx * (mx - o[0]!) + ny * (my - o[1]!) + nz * (mz - o[2]!) < 0) {
        const s = I[t * 3 + 1]!;
        I[t * 3 + 1] = I[t * 3 + 2]!;
        I[t * 3 + 2] = s;
      }
    }
  }
  done(withUv = false): MeshData {
    const position = new Float32Array(this.pos);
    const index = new Uint32Array(this.idx);
    return { position, normal: vertexNormals(position, index), color: new Float32Array(this.col), index, uv: withUv ? new Float32Array(this.uv) : undefined };
  }
}

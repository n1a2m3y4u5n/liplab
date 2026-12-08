/** Python's round(x, digits): correctly rounded on the exact binary value, exact ties to even. */
export function pyRound(x: number, digits = 0): number {
  if (!Number.isFinite(x)) return x;
  const probe = Math.abs(x).toFixed(digits + 30); // exact decimal expansion of the double
  const tail = probe.slice(probe.length - 30);
  if (/^50*$/.test(tail)) {
    // exact tie: toFixed would round up, Python rounds to even
    const down = Math.trunc(Math.abs(x) * 10 ** digits);
    const mag = (down % 2 === 0 ? down : down + 1) / 10 ** digits;
    return x < 0 ? -mag : mag;
  }
  return Number(x.toFixed(digits));
}

export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export function smooth(t: number, start: number, end: number) {
  const x = clamp((t - start) / (end - start));
  return x * x * (3 - 2 * x);
}

/** Silicon Accounts' portal (its silk-split.ts): the mark stretches, bows out at the waist, then parts over the hero. */
export function silkSplit(
  bands: NodeListOf<SVGPathElement>,
  width: number,
  height: number,
  cy: number,
  t: number,
) {
  const dot = Math.max(7.2, Math.min(10.6, width * 0.0108));
  const stretch = smooth(t, 0, 0.478);
  const open = smooth(t, 0.233, 0.923);
  const length = dot * 1.08 + height * 0.82 * stretch ** 1.8;
  const thickness = Math.min(
    length - dot * 0.2,
    dot * 0.74 + width * 0.206 * smooth(t, 0.014, 0.526) ** 1.53,
  );
  const cap = dot * 0.15 + width * 0.52 * open ** 2;
  const bow = width * 0.227 * smooth(t, 0.201, 0.726);
  const tilt = Math.sin(Math.PI * open) * width * 0.048;

  // One closed contour per colour keeps both halves joined at every scale.
  function contour(u: number) {
    const radius = thickness * u + dot * 0.19;
    const half = length - (1 - u) * thickness * (1 - stretch);
    const bend = bow * (1 - 0.31 * u);
    function side(sign: number) {
      const r = sign * radius,
        y = sign * (half - radius),
        x = sign * bend;
      return (
        `c${r * 0.77} 0 ${r} ${r * 0.23} ${r} ${r}` +
        `c0 ${y * 0.44} ${x - sign * tilt} ${y * 0.47} ${x} ${y}` +
        `s${-x} ${y * 0.56} ${-x} ${y}` +
        `c0 ${r * 0.77} ${-r * 0.23} ${r} ${-r} ${r}h${-2 * sign * cap}`
      );
    }
    return `M${width / 2 + cap} ${cy - half}${side(1)}${side(-1)}Z`;
  }

  bands.forEach((band, index) =>
    band.setAttribute("d", contour(1 - index / bands.length)),
  );
  return contour(0);
}

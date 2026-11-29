const mix = (x: number): number => {
  let h = x | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) | 0;
};

/** A uniform keyed by run, order and slot, so every scenario sees the same luck. */
export function uniformAt(seed: number, run: number, order: number, slot: number): number {
  let h = mix(seed ^ 0x9e3779b9);
  h = mix((h + Math.imul(run + 1, 0x9e3779b1)) ^ 0x5bd1e995);
  h = mix((h + Math.imul(order + 1, 0x85ebca77)) ^ 0x27d4eb2f);
  h = mix((h + Math.imul(slot + 1, 0xc2b2ae3d)) ^ 0x165667b1);
  return ((h >>> 0) + 0.5) / 4294967296;
}

/** Acklam rational approximation of the inverse normal. */
export function normalInv(p: number): number {
  const tail = (q: number): number =>
    (((((-7.784894002430293e-3 * q - 3.223964580411365e-1) * q - 2.400758277161838) * q - 2.549732539343734) * q +
      4.374664141464968) *
      q +
      2.938163982698783) /
    ((((7.784695709041462e-3 * q + 3.224671290700398e-1) * q + 2.445134137142996) * q + 3.754408661907416) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 0.97575) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((-39.69683028665376 * r + 220.9460984245205) * r - 275.9285104469687) * r + 138.357751867269) * r -
      30.66479806614716) *
      r +
      2.506628277459239) *
      q) /
    (((((-54.47609879822406 * r + 161.5858368580409) * r - 155.6989798598866) * r + 66.80131188771972) * r -
      13.28068155288572) *
      r +
      1)
  );
}

export const lognormalFrom = (u: number, mean: number, sigma: number): number =>
  mean * Math.exp(sigma * normalInv(u) - (sigma * sigma) / 2);

/** Standard normal lower tail, accurate to about 1e-7. */
export function normalCdf(z: number): number {
  if (z > 0) return 1 - normalCdf(-z);
  const t = 1 / (1 - 0.2316419 * z);
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return (Math.exp(-(z * z) / 2) / Math.sqrt(2 * Math.PI)) * poly;
}

/** What is left of a lognormal duration, given that this much of it has already passed. */
export function remainingLognormal(u: number, mean: number, sigma: number, elapsed: number): number {
  if (elapsed <= 0) return lognormalFrom(u, mean, sigma);
  if (sigma === 0) return Math.max(mean - elapsed, 0);
  const z = (Math.log(elapsed) - Math.log(mean) + (sigma * sigma) / 2) / sigma;
  const passed = Math.min(normalCdf(z), 1 - 1e-9);
  return Math.max(lognormalFrom(passed + u * (1 - passed), mean, sigma) - elapsed, 0);
}

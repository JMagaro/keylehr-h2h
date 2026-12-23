/**
 * Closed-form win probability between two independent-normal scoring models.
 *
 * `simulate.ts` answers "how often does each owner make the playoff field" via
 * Monte Carlo over the WHOLE remaining schedule. This answers the narrower
 * "who wins THIS one game" question exactly (no simulation needed): if each
 * side's score is Normal(mean, stdev), their difference is also Normal, so the
 * win probability is one call to the normal CDF.
 */

/** One owner's weekly scoring model: Normal(mean, stdev). Shared with `simulate.ts`. */
export interface ScoringModel {
  mean: number;
  stdev: number;
}

/** Standard normal CDF via the Abramowitz & Stegun erf approximation (max error ~1.5e-7). */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const t = 1 / (1 + p * ax);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/**
 * P(a's score > b's score), treating both as independent normal draws from
 * their own scoring models. Ties (continuous distributions) have probability 0.
 */
export function winProbability(a: ScoringModel, b: ScoringModel): number {
  const diffMean = a.mean - b.mean;
  const diffSd = Math.sqrt(a.stdev ** 2 + b.stdev ** 2);
  if (diffSd === 0) return diffMean > 0 ? 1 : diffMean < 0 ? 0 : 0.5;
  return normalCdf(diffMean / diffSd);
}

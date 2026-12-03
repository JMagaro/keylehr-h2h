/**
 * A tiny seeded PRNG (Numerical Recipes LCG) returning floats in [0, 1).
 * We control the seed so the whole simulation is reproducible — important
 * because the snapshots are persisted and rendered as a stable trend line.
 */
export class Lcg {
  private state: number;
  constructor(seed: number) {
    // Avoid a zero state; coerce to a 32-bit unsigned int.
    this.state = (seed >>> 0) || 0x9e3779b9;
  }
  /** Next float in [0, 1). */
  next(): number {
    // 32-bit LCG (Numerical Recipes constants), kept in unsigned 32-bit space.
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 0x100000000;
  }
  /**
   * One standard-normal draw via Box–Muller. We discard the second variate for
   * simplicity; the cost is negligible at these sim counts.
   */
  normal(): number {
    let u = this.next();
    const v = this.next();
    // Guard against log(0).
    if (u < 1e-12) u = 1e-12;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
}

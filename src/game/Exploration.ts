export const WARP_COST = 50;
export const WARP_DURATION = 3;
export const WARP_FACTOR = 2.5;

export class Exploration {
  energy = 0;
  warpRemaining = 0;

  get warping(): boolean { return this.warpRemaining > 0; }

  collect(): void { this.energy = Math.min(100, this.energy + 25); }

  startWarp(): boolean {
    if (this.warping || this.energy < WARP_COST) return false;
    this.energy -= WARP_COST;
    this.warpRemaining = WARP_DURATION;
    return true;
  }

  // Split the final warp frame so speed and immunity end at exactly the same instant.
  step(dt: number): { warpSeconds: number; normalSeconds: number } {
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const warpSeconds = Math.min(delta, this.warpRemaining);
    this.warpRemaining = Math.max(0, this.warpRemaining - delta);
    return { warpSeconds, normalSeconds: delta - warpSeconds };
  }

  reset(): void {
    this.energy = 0;
    this.warpRemaining = 0;
  }
}

export class HullIntegrity {
  private integrity = 100;
  private immunity = 0;

  get value(): number { return this.integrity; }
  get invulnerable(): boolean { return this.immunity > 0; }

  update(dt: number): void {
    if (Number.isFinite(dt) && dt > 0) this.immunity = Math.max(0, this.immunity - dt);
  }

  damage(amount: number): boolean {
    if (this.integrity <= 0 || this.invulnerable || !Number.isFinite(amount) || amount <= 0) return false;
    this.integrity = Math.max(0, this.integrity - amount);
    this.immunity = 1;
    return true;
  }

  reset(): void {
    this.integrity = 100;
    this.immunity = 0;
  }
}

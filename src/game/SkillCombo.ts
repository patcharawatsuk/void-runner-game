export const COMBO_SECONDS = 5;

export class SkillCombo {
  count = 0;
  best = 0;
  remaining = 0;
  totalBonus = 0;

  update(dt: number, resting = false): void {
    if (resting || !Number.isFinite(dt) || dt <= 0) return;
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.remaining === 0) this.count = 0;
  }

  record(): number {
    this.count++;
    this.best = Math.max(this.best, this.count);
    this.remaining = COMBO_SECONDS;
    const bonus = Math.min(100, Math.floor(this.count / 3) * 25);
    this.totalBonus += bonus;
    return bonus;
  }

  break(): void {
    this.count = 0;
    this.remaining = 0;
  }

  reset(): void {
    this.break();
    this.best = 0;
    this.totalBonus = 0;
  }
}

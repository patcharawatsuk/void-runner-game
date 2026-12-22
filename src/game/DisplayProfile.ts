export class AdaptiveDisplay {
  scale = 1;
  private slowSeconds = 0;
  private cooldown = 0;

  update(dt: number): boolean {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown > 0 || this.scale <= 2 / 3) return false;
    this.slowSeconds = dt > 0.025 ? this.slowSeconds + dt : Math.max(0, this.slowSeconds - dt * 2);
    if (this.slowSeconds < 2) return false;
    this.scale = Math.max(4, Math.round(this.scale * 6) - 1) / 6;
    this.slowSeconds = 0;
    this.cooldown = 8;
    return true;
  }
}

export function displayProfile(touch: boolean, width: number, height: number, devicePixelRatio: number) {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const area = Math.max(1, width) * Math.max(1, height);
  // Prioritize crisp scene edges over glow resolution, retaining the mobile pixel budget.
  const pixelRatio = touch ? Math.min(dpr, 1.5, Math.sqrt(1_500_000 / area)) : Math.min(dpr, 2);
  return { pixelRatio, bloomRatio: Math.min(pixelRatio, touch ? 0.5 : 1), portrait: touch && height > width };
}

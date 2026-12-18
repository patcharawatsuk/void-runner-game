export class StageAnnouncement {
  private stage: number | null = null;
  remaining = 0;

  update(stage: number, dt: number): boolean {
    if (stage !== this.stage) {
      const changed = this.stage !== null;
      this.stage = stage;
      this.remaining = changed ? 3.2 : 0;
      return changed;
    }
    this.remaining = Math.max(0, this.remaining - Math.max(0, dt));
    return false;
  }

  reset(): void {
    this.stage = null;
    this.remaining = 0;
  }
}

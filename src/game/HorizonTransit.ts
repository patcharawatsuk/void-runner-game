import * as THREE from 'three';

export type HorizonPhase = 'DORMANT' | 'APPROACH' | 'STORM' | 'EXIT';
export const STORM_SECONDS = 8;

export class HorizonTransit {
  phase: HorizonPhase = 'DORMANT';
  readonly position = new THREE.Vector3();
  readonly pull = new THREE.Vector2();
  private countdown = 18;
  private timer = 0;

  get progress(): number {
    return this.phase === 'STORM' ? this.timer / STORM_SECONDS : this.phase === 'EXIT' ? this.timer / 2 : 0;
  }

  update(dt: number, speed: number, player: THREE.Vector3, region: number, regionCount: number, allowStart = true): { entered: boolean; destination: number | null } {
    const result = { entered: false, destination: null as number | null };
    this.pull.set(0, 0);
    if (!Number.isFinite(dt) || dt <= 0) return result;
    if (this.phase === 'DORMANT') {
      if (!allowStart) return result;
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.phase = 'APPROACH';
        this.position.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, -140);
      }
    } else if (this.phase === 'APPROACH') {
      const previousZ = this.position.z;
      this.position.z += Math.max(12, Math.min(28, speed * 0.55)) * dt;
      const dx = this.position.x - player.x;
      const dy = this.position.y - player.y;
      const lateral = Math.hypot(dx, dy);
      const dz = this.position.z - player.z;
      if (Math.hypot(lateral, dz) < 12) {
        const strength = (1 - Math.abs(dz) / 12) * 5;
        const blend = 1 - Math.exp(-Math.max(0, strength) * dt);
        this.pull.set(dx * blend, dy * blend);
      }
      const crosses = previousZ <= player.z + 4 && this.position.z >= player.z - 4;
      if (crosses && lateral <= 2.4) {
        this.phase = 'STORM';
        this.timer = 0;
        this.pull.set(0, 0);
        result.entered = true;
      } else if (this.position.z > 18) {
        this.phase = 'DORMANT';
        this.countdown = 25 + Math.random() * 15;
      }
    } else if (this.phase === 'STORM') {
      this.timer = Math.min(STORM_SECONDS, this.timer + dt);
      if (this.timer >= STORM_SECONDS) {
        this.phase = 'EXIT';
        this.timer = 0;
        // Pick a different region without rejection loops.
        result.destination = regionCount > 1 ? (region + 1 + Math.floor(Math.random() * (regionCount - 1))) % regionCount : 0;
      }
    } else {
      this.timer += dt;
      if (this.timer >= 2) {
        this.phase = 'DORMANT';
        this.timer = 0;
        this.countdown = 30 + Math.random() * 15;
      }
    }
    return result;
  }

  reset(): void {
    this.phase = 'DORMANT';
    this.countdown = 18;
    this.timer = 0;
    this.position.set(0, 0, -140);
    this.pull.set(0, 0);
  }
}

import { FIELD_INFO, FIELD_PATTERNS, type FieldPattern } from './FieldPatterns.ts';
import { STAGE_HAZARDS } from './StageHazards.ts';
import type { JourneyZone } from './journey.ts';

export type EncounterPhase = 'CRUISE' | 'WARNING' | 'FIELD' | 'CLEARING' | 'RECOVERY';
export type SpawnMode = 'normal' | 'warning' | 'field' | 'clearing' | 'recovery';

const MODES: Record<EncounterPhase, SpawnMode> = {
  CRUISE: 'normal', WARNING: 'warning', FIELD: 'field', CLEARING: 'clearing', RECOVERY: 'recovery',
};

export class EncounterDirector {
  phase: EncounterPhase = 'CRUISE';
  remaining = 8;
  corridorX = 0;
  pattern: FieldPattern = 'scatter';
  patternSeed = 0;
  private patterns: FieldPattern[] = [];
  private previousPattern: FieldPattern | null = null;
  completed = 0;
  cleanCompleted = 0;
  private clean = true;
  private readonly random: () => number;
  private stage: JourneyZone['name'] | null = null;

  setStage(stage: JourneyZone['name']): void {
    if (this.stage === stage) return;
    this.stage = stage;
    this.patterns = [];
  }

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  get spawnMode(): SpawnMode { return MODES[this.phase]; }
  get exclusive(): boolean { return this.phase !== 'CRUISE'; }
  get resting(): boolean { return this.phase === 'WARNING' || this.phase === 'RECOVERY'; }
  get fieldName(): string { return FIELD_INFO[this.pattern].name; }
  get fieldHint(): string { return FIELD_INFO[this.pattern].hint; }

  private choosePattern(): void {
    if (this.patterns.length === 0) this.patterns = [...(this.stage ? STAGE_HAZARDS[this.stage].patterns : FIELD_PATTERNS)];
    const alternatives = this.patterns.filter(pattern => pattern !== this.previousPattern);
    const choices = alternatives.length ? alternatives : this.patterns;
    this.pattern = choices[Math.min(choices.length - 1, Math.floor(this.random() * choices.length))]!;
    this.patterns.splice(this.patterns.indexOf(this.pattern), 1);
    this.previousPattern = this.pattern;
    this.patternSeed = this.random();
  }

  update(dt: number, busy: boolean, hazardsRemain: boolean): { completed: boolean; clean: boolean } {
    const result = { completed: false, clean: false };
    if (!Number.isFinite(dt) || dt <= 0) return result;
    if (this.phase === 'CRUISE') {
      this.remaining = Math.max(0, this.remaining - dt);
      if (this.remaining === 0 && !busy) {
        this.corridorX = (Math.min(2, Math.floor(this.random() * 3)) - 1) * 5;
        this.choosePattern();
        this.phase = 'WARNING';
        this.remaining = 4;
        this.clean = true;
      }
      return result;
    }
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.phase === 'WARNING' && this.remaining === 0 && !hazardsRemain && !busy) {
      this.phase = 'FIELD';
      this.remaining = 10;
    } else if (this.phase === 'FIELD' && this.remaining === 0) {
      // Finish only after the last spawned row has passed, not when its spawn timer expires.
      this.phase = 'CLEARING';
    } else if (this.phase === 'CLEARING' && !hazardsRemain) {
      this.completed++;
      if (this.clean) this.cleanCompleted++;
      result.completed = true;
      result.clean = this.clean;
      this.phase = 'RECOVERY';
      this.remaining = 6;
    } else if (this.phase === 'RECOVERY' && this.remaining === 0) {
      this.phase = 'CRUISE';
      this.remaining = 20 + this.random() * 8;
    }
    return result;
  }

  forfeitClean(): void {
    if (this.phase === 'FIELD' || this.phase === 'CLEARING') this.clean = false;
  }

  reset(): void {
    this.phase = 'CRUISE';
    this.remaining = 8;
    this.corridorX = 0;
    this.pattern = 'scatter';
    this.patternSeed = 0;
    this.patterns = [];
    this.previousPattern = null;
    this.completed = this.cleanCompleted = 0;
    this.clean = true;
  }
}

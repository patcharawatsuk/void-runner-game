export const FLIGHT_BOUNDS = { x: 7, y: 4 } as const;

export function clampAxis(value: number, bound: number): number {
  return Math.max(-bound, Math.min(bound, value));
}

export function speedAtTime(seconds: number): number {
  return Math.min(105, 28 + Math.max(0, seconds) * 0.42);
}

export function multiplierFor(cores: number): number {
  return Math.min(8, 1 + Math.floor(cores / 5));
}

export function readBest(storage: Pick<Storage, 'getItem'>): number {
  try {
    const value = Number(storage.getItem('voidrunner.best'));
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

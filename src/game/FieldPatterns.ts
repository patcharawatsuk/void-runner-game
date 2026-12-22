export type HazardKind =
  | 'asteroid'
  | 'ice'
  | 'comet'
  | 'satellite'
  | 'wreckage'
  | 'metallic-asteroid'
  | 'solar-crystal'
  | 'space-mine'
  | 'meteoroid'
  | 'ring-debris'
  | 'rocket-stage'
  | 'collision-debris'
  | 'astronaut-equipment'
  | 'micro-debris';
export type FieldPattern = 'scatter' | 'slalom' | 'ice-wave' | 'comet-fan' | 'salvage' | 'metal-belt' | 'kessler-ring' | 'orbital-debris';

export const FIELD_PATTERNS: readonly FieldPattern[] = ['scatter', 'slalom', 'ice-wave', 'comet-fan', 'salvage', 'metal-belt', 'kessler-ring', 'orbital-debris'];
export const FIELD_INFO: Record<FieldPattern, { name: string; hint: string }> = {
  scatter: { name: 'ROCK CLUSTERS', hint: 'หินกระจายหลายระดับ · อ่านช่องว่างใหม่' },
  slalom: { name: 'SLALOM BELT', hint: 'ช่องเลี้ยวไม่เป็นจังหวะ · ตามคอร์' },
  'ice-wave': { name: 'ICE WAVES', hint: 'กลุ่มน้ำแข็งและผลึกอวกาศเยื้องแนว · ดูช่องผ่าน' },
  'comet-fan': { name: 'COMET FAN', hint: 'ดาวหางและอุกกาบาตร้อนต่างระยะ · หางไม่ทำความเสียหาย' },
  salvage: { name: 'SALVAGE FIELD', hint: 'ซากยานกระจายไม่เป็นแถว · ยิงหรือหลบ' },
  'metal-belt': { name: 'IRON BELT', hint: 'แถบอุกกาบาตโลหะชนิด M และอุกกาบาตลุกไหม้ · หลบหรือยิง' },
  'kessler-ring': { name: 'KESSLER DEBRIS', hint: 'วงแหวนสถานีชำรุดและทุ่นเตือนโคจร · เฝ้าระวังเศษซาก' },
  'orbital-debris': { name: 'ORBITAL DEBRIS', hint: 'ดาวเทียมปลดระวาง · ชิ้นส่วนจรวด · เศษชนและระเบิด · อุปกรณ์หลุดมือ · เศษเล็กความเร็วสูง' },
};

interface Point { x: number; y: number }

export interface FieldRow {
  core: Point;
  interval: number;
  hazards: { kind: HazardKind; x: number; y: number; depth: number; scale: number }[];
}

const MATERIALS: Record<FieldPattern, readonly HazardKind[]> = {
  scatter: ['asteroid', 'asteroid', 'ice'],
  slalom: ['asteroid', 'asteroid', 'wreckage'],
  'ice-wave': ['ice', 'ice', 'solar-crystal', 'comet'],
  'comet-fan': ['comet', 'comet', 'meteoroid', 'ice'],
  salvage: ['satellite', 'wreckage', 'satellite', 'wreckage'],
  'metal-belt': ['metallic-asteroid', 'metallic-asteroid', 'meteoroid', 'asteroid'],
  'kessler-ring': ['ring-debris', 'space-mine', 'satellite', 'wreckage'],
  'orbital-debris': ['satellite', 'rocket-stage', 'collision-debris', 'astronaut-equipment', 'micro-debris'],
};

function randomFor(seed: number, stream: number): () => number {
  let state = ((seed * 0x100000000) >>> 0) ^ Math.imul(stream + 1, 0x9e3779b1);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
  };
}

const clamp = (value: number, limit: number): number => Math.max(-limit, Math.min(limit, value));

function routeAt(row: number, originX: number, seed: number): { previous: Point; core: Point; next: Point } {
  const random = randomFor(seed, 0);
  let point = { x: clamp(originX * 0.5 + (random() - 0.5) * 2, 4.8), y: (random() - 0.5) * 3.8 };
  let angle = random() * Math.PI * 2;
  let previous = { ...point };
  let core = { ...point };
  for (let i = 0; i <= row; i++) {
    if (i === row) core = { ...point };
    else previous = { ...point };
    angle += (random() - 0.5) * Math.PI * 1.4;
    const step = 0.8 + random() * 1.2;
    let dx = Math.cos(angle) * step;
    let dy = Math.sin(angle) * step;
    if (Math.abs(point.x + dx) > 4.8) dx = -dx;
    if (Math.abs(point.y + dy) > 2.6) dy = -dy;
    angle = Math.atan2(dy, dx);
    point = { x: clamp(point.x + dx, 4.8), y: clamp(point.y + dy, 2.6) };
  }
  return { previous, core, next: point };
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  const t = length > 0 ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length)) : 0;
  return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy);
}

/** Reserve both transitions, including depth-staggered hazards arriving before/after the core. */
export function fieldRow(pattern: FieldPattern, row: number, originX: number, seed: number, materials: readonly HazardKind[] = MATERIALS[pattern]): FieldRow {
  const theme = FIELD_PATTERNS.indexOf(pattern);
  const random = randomFor(seed, 10 + row * 7 + theme);
  const { previous, core, next } = routeAt(row, originX, seed);
  const interval = 1.25 + random() * 0.7;
  const targetCount = 4 + Math.floor(random() * 4);
  const formation = Math.floor(random() * 3);
  const angle = random() * Math.PI * 2;
  const center = { x: (random() - 0.5) * 5, y: (random() - 0.5) * 2.5 };
  const hazards: FieldRow['hazards'] = [];
  // Bounded rejection avoids overlapping solids and reserves a route without fixed empty lanes.
  for (let attempt = 0; attempt < 96 && hazards.length < targetCount; attempt++) {
    let x = (random() - 0.5) * 12.4;
    let y = (random() - 0.5) * 6.6;
    if (attempt < 24 && formation === 1) {
      const along = (random() - 0.5) * 12;
      const across = (random() - 0.5) * 2;
      x = center.x + Math.cos(angle) * along - Math.sin(angle) * across;
      y = center.y + Math.sin(angle) * along + Math.cos(angle) * across;
    } else if (attempt < 24 && formation === 2) {
      const arc = angle + random() * Math.PI * 1.5;
      const radius = 2.5 + random() * 3;
      x = center.x + Math.cos(arc) * radius;
      y = center.y + Math.sin(arc) * radius * 0.65;
    }
    const kind = materials[Math.floor(random() * materials.length)]!;
    const scale = 0.65 + random() * 0.65;
    if (Math.abs(x) > 6.2 || Math.abs(y) > 3.3) continue;
    const point = { x, y };
    if (distanceToSegment(point, previous, core) < scale + 1.25 || distanceToSegment(point, core, next) < scale + 1.25) continue;
    if (hazards.some(other => Math.hypot(x - other.x, y - other.y) < scale + other.scale + 0.15)) continue;
    const slot = hazards.length;
    const layer = targetCount > 1 ? (slot / (targetCount - 1)) * 2 - 1 : 0;
    const stagger = (random() - 0.5) * 2;
    const depth = layer * 17 + stagger;
    hazards.push({ kind, x, y, depth, scale });
  }
  return { core, interval, hazards };
}

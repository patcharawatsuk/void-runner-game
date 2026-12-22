import type { HazardKind, FieldPattern } from './FieldPatterns.ts';
import type { JourneyZone } from './journey.ts';

interface HazardProfile {
  /** Repeated entries weight normal spawns without allocating a distribution each frame. */
  kinds: readonly HazardKind[];
  patterns: readonly FieldPattern[];
}

const orbital: HazardProfile = {
  kinds: ['satellite', 'satellite', 'asteroid', 'asteroid', 'rocket-stage', 'collision-debris', 'astronaut-equipment', 'micro-debris', 'wreckage'],
  patterns: ['orbital-debris', 'salvage', 'scatter'],
};
const rocky: HazardProfile = {
  kinds: ['asteroid', 'asteroid', 'asteroid', 'metallic-asteroid', 'metallic-asteroid'],
  patterns: ['scatter', 'slalom', 'metal-belt'],
};
const icy: HazardProfile = {
  kinds: ['ice', 'ice', 'ice', 'ice', 'asteroid', 'comet'],
  patterns: ['ice-wave', 'scatter', 'comet-fan'],
};
const comets: HazardProfile = {
  kinds: ['comet', 'comet', 'comet', 'ice', 'ice', 'asteroid'],
  patterns: ['comet-fan', 'ice-wave'],
};
const dust: HazardProfile = {
  kinds: ['asteroid', 'asteroid', 'ice', 'metallic-asteroid'],
  patterns: ['scatter', 'slalom'],
};
const hot: HazardProfile = {
  kinds: ['meteoroid', 'meteoroid', 'meteoroid', 'metallic-asteroid', 'metallic-asteroid', 'asteroid'],
  patterns: ['metal-belt', 'scatter', 'slalom'],
};

// Cinematic foreground debris, not a claim that gas, galaxies or dark matter are solid obstacles.
export const STAGE_HAZARDS: Record<JourneyZone['name'], HazardProfile> = {
  'SOL SYSTEM': orbital,
  'MOON': { kinds: ['asteroid', 'asteroid', 'asteroid', 'satellite', 'rocket-stage'], patterns: ['scatter', 'slalom', 'salvage'] },
  'MARS': { kinds: ['asteroid', 'asteroid', 'metallic-asteroid', 'satellite', 'wreckage'], patterns: ['scatter', 'metal-belt', 'salvage'] },
  'ASTEROID BELT': rocky,
  'JUPITER': { kinds: ['asteroid', 'asteroid', 'ice', 'comet', 'metallic-asteroid'], patterns: ['scatter', 'comet-fan', 'ice-wave'] },
  'SATURN': { kinds: ['ice', 'ice', 'ice', 'ice', 'asteroid'], patterns: ['ice-wave', 'scatter'] },
  'URANUS': icy,
  'NEPTUNE': icy,
  'KUIPER FRONTIER': icy,
  'OORT CLOUD': comets,
  'INTERSTELLAR MEDIUM': dust,
  'EXOPLANETS': { kinds: ['asteroid', 'asteroid', 'ice', 'comet', 'metallic-asteroid'], patterns: ['scatter', 'ice-wave', 'metal-belt'] },
  'STELLAR NURSERY': { kinds: ['ice', 'ice', 'asteroid', 'asteroid', 'comet'], patterns: ['ice-wave', 'scatter'] },
  'PROTOSTAR': hot,
  'MAIN-SEQUENCE BINARY': rocky,
  'RED GIANT': hot,
  'PLANETARY NEBULA': dust,
  'WHITE DWARF': { kinds: ['asteroid', 'metallic-asteroid', 'metallic-asteroid', 'meteoroid'], patterns: ['metal-belt', 'scatter'] },
  'SUPERNOVA REMNANT': hot,
  'NEUTRON STAR': hot,
  'EVENT HORIZON': hot,
  'GLOBULAR CLUSTER': rocky,
  'MILKY WAY': dust,
  'ANDROMEDA': dust,
  'GALAXY CLUSTER': rocky,
  'QUASAR': hot,
  'DEEP FIELD': dust,
  'COSMIC WEB': dust,
};

export function stageHazard(zone: JourneyZone['name'], roll: number): HazardKind {
  const kinds = STAGE_HAZARDS[zone].kinds;
  const index = Math.floor(Math.max(0, Math.min(1, Number.isFinite(roll) ? roll : 0)) * kinds.length);
  return kinds[Math.min(index, kinds.length - 1)]!;
}

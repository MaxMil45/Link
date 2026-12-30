/**
 * Registered exhibit IDs in their default ring order around the central figure.
 * Kept free of Three.js imports so build-time config validation and scene math share one source of truth.
 */
export const EXHIBIT_IDS = [
  'smartdoorbell',
  'knightforge',
  'contextflow',
  'ownership',
  'stonesoup',
  'gamesboard',
  'whydunit',
] as const;

export type ExhibitId = (typeof EXHIBIT_IDS)[number];

export const EXHIBIT_COUNT = EXHIBIT_IDS.length;

export function isExhibitId(id: string): id is ExhibitId {
  return (EXHIBIT_IDS as readonly string[]).includes(id);
}

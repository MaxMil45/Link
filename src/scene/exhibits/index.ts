import type { ExhibitDef } from './kit';
import { EXHIBIT_IDS, isExhibitId, type ExhibitId } from './registry';
import { contextflow } from './contextflow';
import { doorbell } from './doorbell';
import { gamesboard } from './gamesboard';
import { knightforge } from './knightforge';
import { ownership } from './ownership';
import { stonesoup } from './stonesoup';
import { whydunit } from './whydunit';

/** Every registered exhibit, keyed by the `id` used in tessera.yml. */
export const EXHIBIT_REGISTRY: Record<ExhibitId, ExhibitDef> = {
  smartdoorbell: doorbell,
  knightforge,
  contextflow,
  ownership,
  stonesoup,
  gamesboard,
  whydunit,
};

/** Resolve exhibit definitions in the requested order (defaults to `EXHIBIT_IDS`). */
export function resolveExhibits(ids: readonly string[] = EXHIBIT_IDS): ExhibitDef[] {
  return ids.map((id) => {
    if (!isExhibitId(id)) {
      throw new Error(`Unknown exhibit id "${id}". Registered exhibits: ${EXHIBIT_IDS.join(', ')}`);
    }
    return EXHIBIT_REGISTRY[id];
  });
}

/** Exhibits in the default ring order around the figure. */
export const EXHIBITS: ExhibitDef[] = resolveExhibits();

export { EXHIBIT_COUNT, EXHIBIT_IDS, isExhibitId, type ExhibitId } from './registry';

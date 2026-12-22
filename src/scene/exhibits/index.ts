import type { ExhibitDef } from './kit';
import { contextflow } from './contextflow';
import { doorbell } from './doorbell';
import { gamesboard } from './gamesboard';
import { knightforge } from './knightforge';
import { ley } from './ley';
import { ownership } from './ownership';
import { stonesoup } from './stonesoup';

/** Exhibits by the `id` used in tessera.yml, in the order they stand around the figure. */
export const EXHIBITS: ExhibitDef[] = [knightforge, contextflow, ownership, stonesoup, gamesboard, ley, doorbell];

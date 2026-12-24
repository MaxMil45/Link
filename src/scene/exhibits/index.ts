import type { ExhibitDef } from './kit';
import { contextflow } from './contextflow';
import { doorbell } from './doorbell';
import { gamesboard } from './gamesboard';
import { knightforge } from './knightforge';
import { ownership } from './ownership';
import { stonesoup } from './stonesoup';
import { whydunit } from './whydunit';

/** Exhibits by the `id` used in tessera.yml, in the order they stand around the figure. */
export const EXHIBITS: ExhibitDef[] = [doorbell, knightforge, contextflow, ownership, stonesoup, gamesboard, whydunit];

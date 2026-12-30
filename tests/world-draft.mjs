// Builds the world layout in Node (no graphics) for the rule tests.
import { Terrain } from '../src/world/terrain.js';
import { WorldDraft } from '../src/world/site.js';
import { buildTown, buildVillage } from '../src/world/buildings.js';
import { buildCountry, plantTrees } from '../src/world/country.js';
import { makeEnv } from '../src/game/env.js';
export function draft() {
  const T = new Terrain(),
    D = new WorldDraft(T, { add: () => [0, 0, 1, 1] });
  buildTown(D);
  buildVillage(D);
  buildCountry(D);
  D.planted = plantTrees(D);
  return { T, D, env: makeEnv(D, T) };
}

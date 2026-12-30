// The places that a run passes through.

import { calm, type FightConditions } from "./fight.ts";
import type { Origin } from "./parts.ts";

export interface Area {
  id: "scrapfields" | "foundry" | "stormworks" | "port";
  name: string;
  /** The colors of parts made here. */
  origin: Origin;
  /** What is special about fighting here, or null. */
  rule: string | null;
  conditions: FightConditions;
  /** Multiplies the SI of the enemies. */
  enemySi: number;
  /** Multiplies the damage that the enemies do. */
  enemyDamage: number;
}

export const areas: readonly Area[] = [
  {
    id: "scrapfields",
    name: "The Scrapfields",
    origin: "scrap",
    rule: null,
    conditions: calm,
    enemySi: 1,
    enemyDamage: 0.8,
  },
  {
    id: "foundry",
    name: "The Foundry",
    origin: "foundry",
    rule: "The air is burning hot.  Everything cools more slowly.",
    conditions: { ...calm, coolingFactor: 0.75 },
    enemySi: 1.21,
    enemyDamage: 1.15,
  },
  {
    id: "stormworks",
    name: "The Stormworks",
    origin: "storm",
    rule: "Lightning strikes whichever robot is hotter.",
    conditions: { ...calm, coolingFactor: 1.1, lightningEvery: 14 },
    enemySi: 1.38,
    enemyDamage: 1.26,
  },
  {
    id: "port",
    name: "The Port",
    origin: "port",
    rule: "Dock drones slowly repair enemy components.",
    conditions: { ...calm, enemyPartRepair: 0.45 },
    enemySi: 1.54,
    enemyDamage: 1.9,
  },
];

/** Stops in each area.  The last one is the boss. */
export const stopsPerArea = 4;

/** True if the text may hint that the player is being helped. */
export function mayHintAtHelp(area: number): boolean {
  return area > 0;
}

export function areaAt(index: number): Area {
  const area = areas[index];
  if (area === undefined) {
    throw new Error(`There is no area ${index}`);
  }
  return area;
}

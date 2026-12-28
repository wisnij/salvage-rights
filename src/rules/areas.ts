// The places that a run passes through.

import { calm, type FightConditions } from "./fight.ts";
import type { Origin } from "./parts.ts";

export interface Area {
  id: "scrapfields" | "foundry" | "stormworks" | "port";
  name: string;
  /** The colours of parts made here. */
  origin: Origin;
  /** What is special about fighting here, or null. */
  rule: string | null;
  conditions: FightConditions;
}

export const areas: readonly Area[] = [
  {
    id: "scrapfields",
    name: "The Scrapfields",
    origin: "scrap",
    rule: null,
    conditions: calm,
  },
  {
    id: "foundry",
    name: "The Foundry",
    origin: "foundry",
    rule: "The air is burning hot.  Everything cools more slowly.",
    conditions: { ...calm, coolingFactor: 0.75 },
  },
  {
    id: "stormworks",
    name: "The Stormworks",
    origin: "storm",
    rule: "Lightning strikes whichever robot is hotter.",
    conditions: { ...calm, coolingFactor: 1.1, lightningEvery: 14 },
  },
  {
    id: "port",
    name: "The Port",
    origin: "port",
    rule: "Dock drones slowly repair enemy components.",
    conditions: { ...calm, enemyPartRepair: 0.45 },
  },
];

/** Stops in each area.  The last one is the boss. */
export const stopsPerArea = 4;

export function areaAt(index: number): Area {
  const area = areas[index];
  if (area === undefined) {
    throw new Error(`There is no area ${index}`);
  }
  return area;
}

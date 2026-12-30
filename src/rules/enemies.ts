// The robots that the player meets.

import type { BoardId } from "./boards.ts";
import type { TrickId } from "./tricks.ts";
import type { Origin, PartKind } from "./parts.ts";

/** How an enemy behaves in a fight. */
export interface Habits {
  /** Chance to aim at the frame instead of a component. */
  frameFocus: number;
  /** The kind of component it prefers to aim at. */
  prefers?: PartKind;
  /** Multiplies the time it takes to aim. */
  aimFactor: number;
  /** Multiplies the time that it waits between attacks.  The default is 1. */
  delayFactor?: number;
  /** It does not fire if that would take its heat above this. */
  heatLimit: number;
  /** Chance to evade a slow shot that is on its way. */
  evades: number;
  /** How many weapons it can aim at once. */
  aimsAtOnce: number;
  trick?: TrickId;
  /** Multiplies the time between its tricks. */
  trickPace?: number;
  /** Multiplies the time that the player has for an answer. */
  trickTime?: number;
}

export type Rank = "normal" | "elite" | "boss";

export interface EnemyDesign {
  id: string;
  name: string;
  rank: Rank;
  /** Index into the list of areas. */
  area: number;
  si: number;
  armor: number;
  parts: string[];
  spares?: string[];
  trick?: TrickId;
  /** The control board that a boss carries. */
  board?: BoardId;
  thermalTaken?: number;
  shockTaken?: number;
  style: Origin;
  size: number;
  description: string;
  /** What works against it. */
  hint: string;
  habits: Habits;
}

const wild: Habits = {
  frameFocus: 0.65,
  aimFactor: 1.25,
  heatLimit: 80,
  evades: 0,
  aimsAtOnce: 1,
};
const hotHeaded: Habits = {
  frameFocus: 0.6,
  aimFactor: 1.05,
  heatLimit: 200,
  evades: 0,
  aimsAtOnce: 1,
};
const nimble: Habits = {
  frameFocus: 0.55,
  aimFactor: 0.95,
  heatLimit: 75,
  evades: 0.5,
  aimsAtOnce: 1,
};
const exact: Habits = {
  frameFocus: 0.45,
  aimFactor: 0.9,
  heatLimit: 78,
  evades: 0.25,
  aimsAtOnce: 2,
};

export const enemyDesigns: EnemyDesign[] = [
  // The Scrapfields
  {
    id: "picker",
    name: "Picker",
    rank: "normal",
    area: 0,
    si: 46,
    armor: 0,
    parts: ["rattler", "cell", "walker"],
    style: "scrap",
    size: 0.9,
    description: "A small scrap sorter carrying an autocannon.",
    hint: "Fragile.  Finish it quickly and keep the gun.",
    habits: wild,
  },
  {
    id: "tinderbox",
    name: "Tinderbox",
    rank: "normal",
    area: 0,
    si: 48,
    armor: 0,
    parts: ["furnace", "fins", "cell", "walker"],
    trick: "overload",
    style: "scrap",
    size: 0.95,
    description: "A cable stripper that burns off the insulation with a flamer.",
    hint:
      "When it is nearly defeated, its power cell overloads.  Hit the cell, tear it off, and it blows up in its face.",
    habits: wild,
  },
  {
    id: "gnaw",
    name: "Gnaw",
    rank: "normal",
    area: 0,
    si: 56,
    armor: 0,
    parts: ["breaker", "cell", "treads", "optics"],
    style: "scrap",
    size: 1,
    description: "A hull cutter on treads, with a saw made for breaking up ships.",
    hint: "Its saw goes for your components.  Evade it, or break the saw.",
    habits: { ...wild, frameFocus: 0.25 },
  },
  {
    id: "magpie",
    name: "Magpie",
    rank: "normal",
    area: 0,
    si: 46,
    armor: 0,
    parts: ["lancet", "cell", "walker", "optics"],
    trick: "playDead",
    style: "scrap",
    size: 0.9,
    description: "A scrap collector with a cutting laser.",
    hint: "It pretends to be dead.  Keep hitting it.",
    habits: wild,
  },
  {
    id: "faithful",
    name: "Old Faithful",
    rank: "elite",
    area: 0,
    si: 84,
    armor: 0,
    parts: ["lancet", "rattler", "drum", "geyser", "treads", "optics"],
    trick: "lockedShot",
    style: "scrap",
    size: 1.1,
    description: "A tracked utility robot, old but well maintained.",
    hint: "Its laser can lock on, and then evading does not help.  Hit the laser to stop it.",
    habits: { ...wild, aimFactor: 1.1 },
  },
  {
    id: "hoarder",
    name: "The Hoarder",
    rank: "boss",
    area: 0,
    si: 132,
    armor: 0,
    parts: ["longhammer", "rattler", "breaker", "drum", "slab", "treads", "optics"],
    board: "magnet",
    trick: "grab",
    style: "scrap",
    size: 1.45,
    description:
      "The largest robot in the Scrapfields.  It hauls in the wrecks and guards the heaps.",
    hint: "It takes weapons.  Evade when it reaches, or tear yours back.",
    habits: { ...wild, aimFactor: 1.15 },
  },

  // The Foundry
  {
    id: "smelter",
    name: "Smelter",
    rank: "normal",
    area: 1,
    si: 82,
    armor: 1,
    parts: ["furnace", "lancet", "drum", "loop", "walker", "optics"],
    thermalTaken: 0.6,
    trick: "overload",
    style: "foundry",
    size: 1.05,
    description: "A furnace worker that skims slag, with a flamer and a laser.",
    hint: "When it is nearly defeated, its turbine overloads.  Hit it, then tear it off.",
    habits: hotHeaded,
  },
  {
    id: "anvil",
    name: "Anvil",
    rank: "normal",
    area: 1,
    si: 88,
    armor: 0,
    parts: ["longhammer", "drum", "slab", "treads", "optics", "plates"],
    thermalTaken: 0.7,
    trick: "lockedShot",
    style: "foundry",
    size: 1.2,
    description: "A heavily plated robot that the Foundry uses to test its cannons.",
    hint: "Its cannon can lock on, and then evading does not help.  Hit the cannon.",
    habits: { ...hotHeaded, frameFocus: 0.7 },
  },
  {
    id: "bellows",
    name: "Bellows",
    rank: "normal",
    area: 1,
    si: 78,
    armor: 1,
    parts: ["furnace", "hornet", "drum", "loop", "walker", "optics"],
    thermalTaken: 0.7,
    trick: "overload",
    style: "foundry",
    size: 1.1,
    description: "It pumps air into the furnaces, and carries a flamer and a rocket pod.",
    hint: "It runs very hot, and overloads when it is nearly defeated.  Tear off its turbine.",
    habits: hotHeaded,
  },
  {
    id: "rivet",
    name: "Rivet",
    rank: "normal",
    area: 1,
    si: 76,
    armor: 1,
    parts: ["rattler", "breaker", "bank", "fins", "sprinter", "optics"],
    thermalTaken: 0.7,
    trick: "flurry",
    style: "foundry",
    size: 0.95,
    description: "A fast assembly robot with an autocannon and a saw.",
    hint: "It attacks three times in a row.  Evade each one, and it loses its balance.",
    habits: { ...hotHeaded, frameFocus: 0.4 },
  },
  {
    id: "forgemaster",
    name: "Forgemaster",
    rank: "elite",
    area: 1,
    si: 104,
    armor: 0,
    parts: ["sunspot", "furnace", "drum", "loop", "treads", "marksman", "plates"],
    thermalTaken: 0.5,
    trick: "lockedShot",
    style: "foundry",
    size: 1.25,
    description: "The Foundry's inspector.  It checks new machines and melts down the rejects.",
    hint: "Its plasma lobber can lock on.  Hit the lobber, and break the coolant loop.",
    habits: hotHeaded,
  },
  {
    id: "crucible",
    name: "Crucible",
    rank: "boss",
    area: 1,
    si: 135,
    armor: 1,
    parts: ["sunspot", "thumper", "drum", "loop", "treads", "optics"],
    thermalTaken: 0.4,
    board: "slagHeart",
    trick: "pour",
    style: "foundry",
    size: 1.55,
    description: "It pours the Foundry's castings, and carries a plasma lobber and a mortar.",
    hint: "When it pours, it cannot fight.  Hit its frame until it chokes.",
    habits: { ...hotHeaded, aimFactor: 1.1 },
  },

  // The Stormworks
  {
    id: "skitter",
    name: "Skitter",
    rank: "normal",
    area: 2,
    si: 88,
    armor: 0,
    parts: ["arc", "rattler", "bank", "loop", "sprinter", "listener"],
    shockTaken: 0.7,
    trick: "flurry",
    style: "storm",
    size: 0.95,
    description: "A fast power line inspector with an arc caster and an autocannon.",
    hint: "It is hard to hit, and attacks three times in a row.  Break its legs first.",
    habits: nimble,
  },
  {
    id: "lantern",
    name: "Lantern",
    rank: "normal",
    area: 2,
    si: 84,
    armor: 0,
    parts: ["stillwater", "lancet", "bulb", "loop", "skirt", "marksman", "bubble"],
    trick: "playDead",
    style: "storm",
    size: 1,
    description: "A hovering guide light for the causeway, with a shield and a laser.",
    hint: "It has a shield, and pretends to be dead.  Keep hitting it.",
    habits: nimble,
  },
  {
    id: "eel",
    name: "Eel",
    rank: "normal",
    area: 2,
    si: 94,
    armor: 0,
    parts: ["arc", "stillwater", "bank", "fins", "skirt", "optics", "mesh"],
    shockTaken: 0.6,
    trick: "flurry",
    style: "storm",
    size: 1.05,
    description: "It maintains the flooded turbine hall.  Both of its weapons are electrical.",
    hint: "It drains your weapons, and attacks three times in a row.  Evade each one.",
    habits: { ...nimble, evades: 0.3 },
  },
  {
    id: "wasp",
    name: "Wasp",
    rank: "normal",
    area: 2,
    si: 84,
    armor: 0,
    parts: ["hornet", "rattler", "bulb", "loop", "sprinter", "marksman"],
    trick: "overload",
    style: "storm",
    size: 0.95,
    description: "A pest control robot with a rocket pod and an autocannon.",
    hint: "When it is nearly defeated, its fusion bulb overloads.  Hit it, then tear it off.",
    habits: nimble,
  },
  {
    id: "thunderhead",
    name: "Thunderhead",
    rank: "elite",
    area: 2,
    si: 124,
    armor: 0,
    parts: ["arc", "needle", "bulb", "loop", "skirt", "marksman", "bubble"],
    shockTaken: 0.6,
    trick: "lockedShot",
    style: "storm",
    size: 1.15,
    description: "A hovering weather station with a railgun and a shield.",
    hint: "Its railgun can lock on.  Hit the railgun, or steam it.",
    habits: { ...nimble, frameFocus: 0.4 },
  },
  {
    id: "relay",
    name: "Relay Nine",
    rank: "boss",
    area: 2,
    si: 195,
    armor: 0,
    parts: ["arc", "stillwater", "hornet", "bulb", "loop", "skirt", "bubble"],
    shockTaken: 0.5,
    board: "stormCaller",
    trick: "storm",
    style: "storm",
    size: 1.45,
    description: "The last working relay in the Stormworks.  It has a shield and three weapons.",
    hint:
      "When it calls the storm, lightning strikes the hotter robot.  Vent, and let it be the hotter one.",
    habits: { ...nimble, evades: 0.35, aimsAtOnce: 2 },
  },

  // The Port
  {
    id: "stevedore",
    name: "Stevedore",
    rank: "normal",
    area: 3,
    si: 122,
    armor: 1,
    parts: ["longhammer", "lancet", "drum", "slab", "treads", "marksman", "plates"],
    trick: "lockedShot",
    style: "port",
    size: 1.25,
    description: "An armored cargo loader with a cannon and a laser.",
    hint: "Its cannon can lock on.  Hit the cannon, and evade the laser.",
    habits: exact,
  },
  {
    id: "customs",
    name: "Customs",
    rank: "normal",
    area: 3,
    si: 114,
    armor: 0,
    parts: ["needle", "arc", "bulb", "loop", "walker", "marksman", "mirror"],
    trick: "flurry",
    style: "port",
    size: 1.1,
    description: "A port inspection robot with a railgun and a mirrored hull.",
    hint: "It attacks three times in a row.  The mirror stops most heat, so use something else.",
    habits: exact,
  },
  {
    id: "wharfinger",
    name: "Wharfinger",
    rank: "normal",
    area: 3,
    si: 122,
    armor: 1,
    parts: ["thumper", "rattler", "bank", "fins", "treads", "optics", "tender"],
    trick: "playDead",
    style: "port",
    size: 1.2,
    description: "A dock robot with a mortar and its own repair drone.",
    hint: "It repairs itself, and pretends to be dead.  Keep hitting it.",
    habits: exact,
  },
  {
    id: "signalman",
    name: "Signalman",
    rank: "normal",
    area: 3,
    si: 112,
    armor: 0,
    parts: ["stillwater", "sunspot", "bulb", "geyser", "skirt", "listener", "governor"],
    trick: "overload",
    style: "port",
    size: 1.1,
    description: "It guides ships in to land, and carries an ion lance and a plasma lobber.",
    hint: "It overloads when it is nearly defeated.  Heat it up, or tear off its bulb.",
    habits: { ...exact, heatLimit: 200 },
  },
  {
    id: "quarantine",
    name: "Quarantine",
    rank: "elite",
    area: 3,
    si: 145,
    armor: 1,
    parts: ["needle", "longhammer", "bulb", "loop", "sprinter", "marksman", "bubble"],
    trick: "lockedShot",
    style: "port",
    size: 1.2,
    description: "A port guard built to turn ships away, with a railgun and a cannon.",
    hint: "Two heavy guns, and one can lock on.  Hit the one that does.",
    habits: exact,
  },
  {
    id: "berth",
    name: "Berth Zero",
    rank: "boss",
    area: 3,
    si: 225,
    armor: 1,
    // These only matter until its components are copied from the player's robot.
    parts: ["needle", "sunspot", "stillwater", "bulb", "loop", "sprinter", "marksman"],
    spares: ["longhammer", "lancet", "drum"],
    style: "scrap",
    size: 1,
    description: "A copy of your robot, made this morning.  It has your components.",
    hint: "It has what you have, and gets up once.  Save something for that.",
    habits: { ...exact, evades: 0.4 },
  },
];

export function findEnemy(id: string): EnemyDesign {
  const design = enemyDesigns.find((enemy) => enemy.id === id);
  if (design === undefined) {
    throw new Error(`There is no enemy called ${id}`);
  }
  return design;
}

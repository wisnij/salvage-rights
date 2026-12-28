// The robots that the player meets.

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
    description: "It sorts bolts by size.  It has decided that you are a bolt.",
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
    style: "scrap",
    size: 0.95,
    description: "Built to burn insulation off old cable.",
    hint: "Its flames build up your heat.  Vent before you overheat.",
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
    description: "A hull cutter with nothing left to cut.",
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
    style: "scrap",
    size: 0.9,
    description: "It collects shiny things.  Your ship was very shiny.",
    hint: "The laser is precise but slow to aim.  Hit the laser to interrupt it.",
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
    style: "scrap",
    size: 1.1,
    description: "Its service tag lists forty years without a fault.",
    hint: "Two weapons and a solid build.  Disable one weapon early.",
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
    style: "scrap",
    size: 1.45,
    description:
      "Every wreck in the Scrapfields was carried here by one machine.  It does not share.",
    hint: "Evade the cannon.  It aims slowly, so you have time.",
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
    style: "foundry",
    size: 1.05,
    description: "It still skims slag from a pool that went cold in one place.",
    hint: "It never stops firing.  Break its coolant and it will cook itself.",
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
    style: "foundry",
    size: 1.2,
    description: "The Foundry tests new hammers on it.  It has outlasted all of them.",
    hint: "Thick armour.  Small hits bounce off, so hit hard or break its plates.",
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
    style: "foundry",
    size: 1.1,
    description: "It breathes for the furnaces.  You can hear it from a long way off.",
    hint: "Runs very hot.  Its coolant loop is the weak point.",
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
    style: "foundry",
    size: 0.95,
    description: "Four hundred rivets a minute, for a hull that was never finished.",
    hint: "Fast attacks that armour stops well.  Its capacitor drives the pace.",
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
    style: "foundry",
    size: 1.25,
    description: "It inspects every machine that leaves.  You are leaving.",
    hint: "Break the coolant loop, then evade until it shuts down.",
    habits: hotHeaded,
  },
  {
    id: "crucible",
    name: "Crucible",
    rank: "boss",
    area: 1,
    si: 150,
    armor: 1,
    parts: ["sunspot", "thumper", "drum", "loop", "treads", "optics"],
    thermalTaken: 0.4,
    style: "foundry",
    size: 1.55,
    description:
      "The Foundry pours one machine at a time.  This one never left the mould.",
    hint: "Its shots are slow and enormous.  Save your evasion for them.",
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
    style: "storm",
    size: 0.95,
    description: "A line inspector.  It has not touched the ground in years.",
    hint: "Very hard to hit.  Break its legs first, or use precise weapons.",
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
    style: "storm",
    size: 1,
    description: "It walks the causeway at night so that nobody falls in.",
    hint: "Shielded.  Keep hitting it so the shield cannot recharge.",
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
    style: "storm",
    size: 1.05,
    description: "It lives in the flooded turbine hall, and hums.",
    hint: "It drains your weapons.  Heavy single shots waste less charge.",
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
    style: "storm",
    size: 0.95,
    description: "Pest control.  The pests are long gone.",
    hint: "Its fusion bulb is fragile.  Break it and the swarm slows down.",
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
    style: "storm",
    size: 1.15,
    description: "The storm has been over the Stormworks for nineteen years.  So has this.",
    hint: "Interrupt the railgun.  A single hit can remove a component.",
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
    style: "storm",
    size: 1.45,
    description:
      "Relays one to eight have failed.  Relay Nine carries the signal alone.",
    hint: "Break the shield projector, then the bulb.  Stay cooler than it does.",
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
    style: "port",
    size: 1.25,
    description: "It has loaded the same empty container eleven thousand times.",
    hint: "Armoured and steady.  Evade the cannon and wear it down.",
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
    style: "port",
    size: 1.1,
    description: "Do you have anything to declare?",
    hint: "The railgun ignores armour.  Interrupt it.  Heat weapons do little.",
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
    style: "port",
    size: 1.2,
    description: "It keeps the dock clear.  You are on the dock.",
    hint: "It repairs itself.  Break the tender drone or hit hard.",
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
    style: "port",
    size: 1.1,
    description: "It is waving you in.  It has always been waving you in.",
    hint: "Overclocked and hot.  Heat it further and it will shut down.",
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
    style: "port",
    size: 1.2,
    description: "The last machine built to keep people out, and not in.",
    hint: "Two heavy guns.  Its bulb and coolant are both fragile.",
    habits: exact,
  },
  {
    id: "berth",
    name: "Berth Zero",
    rank: "boss",
    area: 3,
    si: 225,
    armor: 1,
    parts: ["needle", "sunspot", "stillwater", "bulb", "loop", "sprinter", "marksman"],
    spares: ["longhammer", "lancet", "drum"],
    style: "port",
    size: 1.4,
    description:
      "It stands between you and the last ship on Ossery.  It is built exactly like you.",
    hint: "It swaps broken parts for spares, as you do.  Use the gaps.",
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

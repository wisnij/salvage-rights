// The catalog of components.

export type DamageType = "kinetic" | "thermal" | "blast" | "shock";

export type PartKind =
  | "weapon"
  | "generator"
  | "radiator"
  | "legs"
  | "sensors"
  | "module";

interface BaseModel {
  id: string;
  name: string;
  /** Used on small buttons. */
  shortName: string;
  durability: number;
  /** Power used.  Generators supply power instead. */
  power: number;
  /** Scrap gained by breaking down an undamaged part. */
  scrap: number;
  blurb: string;
}

export interface WeaponModel extends BaseModel {
  kind: "weapon";
  damageType: DamageType;
  chargeSeconds: number;
  heat: number;
  /** Damage per shot. */
  frameDamage: number;
  partDamage: number;
  shots: number;
  /** How long an enemy aims this weapon before it fires. */
  aimSeconds: number;
  /** Heat added to the target per shot. */
  heatsTarget?: number;
  /** Damage per shot to every other working component. */
  splash?: number;
  /** Charge removed from each of the target's weapons per shot, from 0 to 1. */
  drain?: number;
  ignoresArmor?: boolean;
  /** Never strays, and is harder to dodge. */
  precise?: boolean;
  /** Hits components reliably without sensors too. */
  needsNoSensors?: boolean;
  /** Seconds that a component is offline after it is hit. */
  stun?: number;
  /** Takes hold of components: it never misses one, and tears off what it breaks. */
  tears?: boolean;
}

export interface GeneratorModel extends BaseModel {
  kind: "generator";
  output: number;
  chargeRate: number;
}

export interface RadiatorModel extends BaseModel {
  kind: "radiator";
  /** Heat removed per second. */
  cooling: number;
  /** Heat removed by venting. */
  vent: number;
}

export interface LegsModel extends BaseModel {
  kind: "legs";
  dodge: number;
  evadeSeconds: number;
  evadeCooldown: number;
  armor: number;
}

export interface SensorsModel extends BaseModel {
  kind: "sensors";
  /** Chance that a shot at a component does extra damage. */
  critChance: number;
  /** Added to the time that enemies take to aim. */
  warningSeconds: number;
}

export interface ModuleModel extends BaseModel {
  kind: "module";
  armor?: number;
  shield?: number;
  repairPerSecond?: number;
  thermalTaken?: number;
  shockTaken?: number;
  chargeRate?: number;
  heatFactor?: number;
}

export type PartModel =
  | WeaponModel
  | GeneratorModel
  | RadiatorModel
  | LegsModel
  | SensorsModel
  | ModuleModel;

const weapons: Omit<WeaponModel, "kind">[] = [
  {
    id: "rattler",
    name: "Rattler autocannon",
    shortName: "Rattler",
    durability: 26,
    power: 2,
    scrap: 8,
    damageType: "kinetic",
    chargeSeconds: 3.6,
    heat: 6,
    frameDamage: 3,
    partDamage: 3,
    shots: 3,
    aimSeconds: 1.2,
    blurb: "Fast, cool bursts.  Armor stops most of it.",
  },
  {
    id: "longhammer",
    name: "Longhammer cannon",
    shortName: "Hammer",
    durability: 36,
    power: 4,
    scrap: 14,
    damageType: "kinetic",
    chargeSeconds: 8,
    heat: 20,
    frameDamage: 23,
    partDamage: 14,
    shots: 1,
    aimSeconds: 2.2,
    blurb: "One heavy shell.  Best against the frame, and armor barely slows it.",
  },
  {
    id: "needle",
    name: "Needle railgun",
    shortName: "Needle",
    durability: 20,
    power: 5,
    scrap: 20,
    damageType: "kinetic",
    chargeSeconds: 9.5,
    heat: 24,
    frameDamage: 19,
    partDamage: 28,
    shots: 1,
    aimSeconds: 2.4,
    ignoresArmor: true,
    precise: true,
    blurb: "Ignores armor and removes components.  Slow and fragile.",
  },
  {
    id: "breaker",
    name: "Breaker saw",
    shortName: "Saw",
    durability: 38,
    power: 2,
    scrap: 10,
    damageType: "kinetic",
    chargeSeconds: 5,
    heat: 7,
    frameDamage: 7,
    partDamage: 16,
    shots: 1,
    aimSeconds: 1.5,
    tears: true,
    blurb: "Cuts components off at close range, and you keep them.  Weak against the frame.",
  },
  {
    id: "lancet",
    name: "Lancet laser",
    shortName: "Lancet",
    durability: 24,
    power: 3,
    scrap: 12,
    damageType: "thermal",
    chargeSeconds: 5.5,
    heat: 13,
    frameDamage: 8,
    partDamage: 15,
    shots: 1,
    aimSeconds: 1.5,
    heatsTarget: 4,
    precise: true,
    needsNoSensors: true,
    blurb: "Always hits the component you choose, unless the target dodges.",
  },
  {
    id: "furnace",
    name: "Furnace flamer",
    shortName: "Furnace",
    durability: 30,
    power: 3,
    scrap: 12,
    damageType: "thermal",
    chargeSeconds: 4.5,
    heat: 9,
    frameDamage: 6,
    partDamage: 5,
    shots: 1,
    aimSeconds: 1.3,
    heatsTarget: 17,
    blurb: "Little damage, but it cooks the target.  Push them into shutdown.",
  },
  {
    id: "sunspot",
    name: "Sunspot plasma lobber",
    shortName: "Sunspot",
    durability: 26,
    power: 5,
    scrap: 20,
    damageType: "thermal",
    chargeSeconds: 8,
    heat: 26,
    frameDamage: 24,
    partDamage: 18,
    shots: 1,
    aimSeconds: 2.1,
    heatsTarget: 12,
    blurb: "Heavy damage and heavy heat, for both robots.",
  },
  {
    id: "hornet",
    name: "Hornet rocket pod",
    shortName: "Hornet",
    durability: 22,
    power: 3,
    scrap: 12,
    damageType: "blast",
    chargeSeconds: 6.5,
    heat: 12,
    frameDamage: 5,
    partDamage: 5,
    shots: 3,
    aimSeconds: 1.8,
    splash: 1,
    blurb: "Three rockets that shake every component a little.",
  },
  {
    id: "thumper",
    name: "Thumper mortar",
    shortName: "Thumper",
    durability: 34,
    power: 4,
    scrap: 16,
    damageType: "blast",
    chargeSeconds: 9,
    heat: 16,
    frameDamage: 22,
    partDamage: 18,
    shots: 1,
    aimSeconds: 2.6,
    splash: 5,
    blurb: "A huge blast that damages everything, including your salvage.",
  },
  {
    id: "arc",
    name: "Arc caster",
    shortName: "Arc",
    durability: 24,
    power: 3,
    scrap: 12,
    damageType: "shock",
    chargeSeconds: 5,
    heat: 9,
    frameDamage: 8,
    partDamage: 7,
    shots: 1,
    aimSeconds: 1.4,
    drain: 0.22,
    blurb: "Drains charge from every enemy weapon.  Shreds shields.",
  },
  {
    id: "stillwater",
    name: "Stillwater ion lance",
    shortName: "Stillwater",
    durability: 22,
    power: 4,
    scrap: 18,
    damageType: "shock",
    chargeSeconds: 7,
    heat: 14,
    frameDamage: 13,
    partDamage: 13,
    shots: 1,
    aimSeconds: 1.8,
    stun: 6,
    blurb: "Knocks the component it hits offline for a few seconds.",
  },
];

const generators: Omit<GeneratorModel, "kind" | "power">[] = [
  {
    id: "cell",
    name: "Salvaged power cell",
    shortName: "Cell",
    durability: 26,
    scrap: 6,
    output: 9,
    chargeRate: 1,
    blurb: "It works.  Mostly.",
  },
  {
    id: "drum",
    name: "Drum turbine",
    shortName: "Turbine",
    durability: 42,
    scrap: 12,
    output: 12,
    chargeRate: 1,
    blurb: "Solid output in a housing that can take a beating.",
  },
  {
    id: "bulb",
    name: "Fusion bulb",
    shortName: "Bulb",
    durability: 18,
    scrap: 20,
    output: 17,
    chargeRate: 1,
    blurb: "Enormous output.  Do not let anything touch it.",
  },
  {
    id: "bank",
    name: "Capacitor bank",
    shortName: "Capacitor",
    durability: 28,
    scrap: 16,
    output: 11,
    chargeRate: 1.18,
    blurb: "Average output, but every weapon charges faster.",
  },
];

const radiators: Omit<RadiatorModel, "kind">[] = [
  {
    id: "fins",
    name: "Finned radiator",
    shortName: "Fins",
    durability: 26,
    power: 1,
    scrap: 7,
    cooling: 2.8,
    vent: 32,
    blurb: "Plain, cheap, and dependable.",
  },
  {
    id: "loop",
    name: "Coolant loop",
    shortName: "Coolant",
    durability: 15,
    power: 2,
    scrap: 14,
    cooling: 4.2,
    vent: 36,
    blurb: "Excellent cooling, until something punctures it.",
  },
  {
    id: "slab",
    name: "Slab heat sink",
    shortName: "Slab",
    durability: 46,
    power: 1,
    scrap: 11,
    cooling: 2.3,
    vent: 28,
    blurb: "Cools slowly and refuses to break.",
  },
  {
    id: "geyser",
    name: "Geyser vent",
    shortName: "Geyser",
    durability: 22,
    power: 1,
    scrap: 14,
    cooling: 2.1,
    vent: 60,
    blurb: "Poor cooling, but one vent removes most of your heat.",
  },
];

const legs: Omit<LegsModel, "kind">[] = [
  {
    id: "walker",
    name: "Walker legs",
    shortName: "Walker",
    durability: 32,
    power: 1,
    scrap: 6,
    dodge: 0.1,
    evadeSeconds: 1.1,
    evadeCooldown: 8,
    armor: 0,
    blurb: "One foot, then the other.",
  },
  {
    id: "sprinter",
    name: "Sprinter legs",
    shortName: "Sprinter",
    durability: 20,
    power: 2,
    scrap: 13,
    dodge: 0.2,
    evadeSeconds: 1.3,
    evadeCooldown: 6,
    armor: 0,
    blurb: "Quick to dodge and quick to break.",
  },
  {
    id: "treads",
    name: "Hauler treads",
    shortName: "Treads",
    durability: 52,
    power: 1,
    scrap: 12,
    dodge: 0.02,
    evadeSeconds: 0.8,
    evadeCooldown: 10,
    armor: 1,
    blurb: "Hardly dodges, but adds armor and shrugs off damage.",
  },
  {
    id: "skirt",
    name: "Hover skirt",
    shortName: "Hover",
    durability: 24,
    power: 2,
    scrap: 15,
    dodge: 0.14,
    evadeSeconds: 1.8,
    evadeCooldown: 8,
    armor: 0,
    blurb: "Long, forgiving evasion.",
  },
];

const sensors: Omit<SensorsModel, "kind">[] = [
  {
    id: "optics",
    name: "Optic cluster",
    shortName: "Optics",
    durability: 22,
    power: 1,
    scrap: 6,
    critChance: 0,
    warningSeconds: 0,
    blurb: "You can hit what you aim at.",
  },
  {
    id: "marksman",
    name: "Marksman array",
    shortName: "Marksman",
    durability: 18,
    power: 2,
    scrap: 15,
    critChance: 0.25,
    warningSeconds: 0,
    blurb: "One hit in four on a component does much more damage.",
  },
  {
    id: "listener",
    name: "Listener dish",
    shortName: "Listener",
    durability: 24,
    power: 1,
    scrap: 13,
    critChance: 0,
    warningSeconds: 0.9,
    blurb: "Hears enemies aiming sooner, which leaves more time to react.",
  },
];

const modules: Omit<ModuleModel, "kind">[] = [
  {
    id: "plates",
    name: "Bolted plates",
    shortName: "Plates",
    durability: 44,
    power: 1,
    scrap: 12,
    armor: 2,
    blurb: "Armor.  Reduces the damage of every hit.",
  },
  {
    id: "mirror",
    name: "Mirror coating",
    shortName: "Mirror",
    durability: 26,
    power: 1,
    scrap: 13,
    thermalTaken: 0.4,
    blurb: "Reflects most thermal damage and heat.",
  },
  {
    id: "mesh",
    name: "Grounding mesh",
    shortName: "Mesh",
    durability: 26,
    power: 1,
    scrap: 13,
    shockTaken: 0.4,
    blurb: "Carries shock damage and drain into the ground.",
  },
  {
    id: "bubble",
    name: "Shield projector",
    shortName: "Shield",
    durability: 20,
    power: 3,
    scrap: 18,
    shield: 22,
    blurb: "A shield that recharges when it is not hit for a while.",
  },
  {
    id: "tender",
    name: "Tender drone",
    shortName: "Tender",
    durability: 16,
    power: 2,
    scrap: 18,
    repairPerSecond: 0.55,
    blurb: "Slowly repairs SI during a fight, up to 25.",
  },
  {
    id: "governor",
    name: "Broken governor",
    shortName: "Governor",
    durability: 24,
    power: 2,
    scrap: 15,
    chargeRate: 1.3,
    heatFactor: 1.2,
    blurb: "Weapons charge much faster and run hotter.",
  },
];

const allModels: PartModel[] = [
  ...weapons.map((m): PartModel => ({ ...m, kind: "weapon" })),
  ...generators.map((m): PartModel => ({ ...m, kind: "generator", power: 0 })),
  ...radiators.map((m): PartModel => ({ ...m, kind: "radiator" })),
  ...legs.map((m): PartModel => ({ ...m, kind: "legs" })),
  ...sensors.map((m): PartModel => ({ ...m, kind: "sensors" })),
  ...modules.map((m): PartModel => ({ ...m, kind: "module" })),
];

export const partModels: ReadonlyMap<string, PartModel> = new Map(
  allModels.map((model) => [model.id, model]),
);

export const punch: WeaponModel = {
  kind: "weapon",
  id: "punch",
  name: "Punch",
  shortName: "Punch",
  durability: 1,
  power: 0,
  scrap: 0,
  damageType: "kinetic",
  chargeSeconds: 3.2,
  heat: 2,
  frameDamage: 8,
  partDamage: 6,
  shots: 1,
  aimSeconds: 1.2,
  tears: true,
  blurb: "Always available.  Tears off the components that it breaks.",
};

export const damageTypeNames: Record<DamageType, string> = {
  kinetic: "Kinetic",
  thermal: "Thermal",
  blast: "Blast",
  shock: "Shock",
};

export const kindNames: Record<PartKind, string> = {
  weapon: "Weapon",
  generator: "Generator",
  radiator: "Radiator",
  legs: "Legs",
  sensors: "Sensors",
  module: "Module",
};

/** A particular component.  Plain data, so that it can be saved. */
export interface Part {
  uid: number;
  model: string;
  durability: number;
  /** True after its one repair. */
  patched: boolean;
  /** Where it was made, which decides its colors. */
  origin: Origin;
  /**
   * Which of the slots for its kind it is in, from 0, or null if it is not
   * equipped.  Weapon slots 0 and 1 are the hands, and the rest are shoulders.
   */
  slot: number | null;
  /** For a weapon that the player just took: how many fights it still does more damage. */
  fresh?: number;
}

/** How many fights a weapon stays fresh, and how much more damage it does in them. */
export const freshFights = 2;
export const freshDamage = 1.5;

export function isFresh(part: Part): boolean {
  return (part.fresh ?? 0) > 0;
}

export function makeFresh(part: Part): void {
  if (modelOf(part).kind === "weapon") {
    part.fresh = freshFights;
  }
}

export type Origin = "survey" | "scrap" | "foundry" | "storm" | "port";

let lastUid = 0;

/** Makes sure that new parts do not reuse the ids of loaded ones. */
export function reserveUids(parts: Part[]): void {
  lastUid = Math.max(lastUid, ...parts.map((part) => part.uid));
}

export function createPart(
  modelId: string,
  condition = 1,
  origin: Origin = "survey",
): Part {
  lastUid += 1;
  return {
    uid: lastUid,
    model: modelId,
    durability: Math.max(1, Math.round(findModel(modelId).durability * condition)),
    patched: false,
    origin,
    slot: null,
  };
}

/** The first slot for a kind of part that none of these parts is in. */
export function freeSlot(parts: Part[], kind: PartKind): number {
  const taken = parts.filter((p) => modelOf(p).kind === kind).map((p) => p.slot);
  let slot = 0;
  while (taken.includes(slot)) {
    slot += 1;
  }
  return slot;
}

/** Gives a slot to each of a robot's parts that does not have one yet. */
export function assignSlots(parts: Part[]): Part[] {
  for (const part of parts) {
    part.slot ??= freeSlot(parts, modelOf(part).kind);
  }
  return parts;
}

/** Compares two parts of the same kind, to sort them by slot. */
export function bySlot(a: Part, b: Part): number {
  return (a.slot ?? 0) - (b.slot ?? 0);
}

export function findModel(id: string): PartModel {
  const model = partModels.get(id);
  if (model === undefined) {
    throw new Error(`There is no component called ${id}`);
  }
  return model;
}

export function modelOf(part: Part): PartModel {
  return findModel(part.model);
}

export function isWorking(part: Part): boolean {
  return part.durability > 0;
}

/** The share of its durability that a part has left. */
export function partCondition(part: Part): number {
  return part.durability / modelOf(part).durability;
}

/** Power without any generator. */
const basePower = 4;

export function powerSupply(parts: Part[]): number {
  for (const part of parts) {
    const model = modelOf(part);
    if (model.kind === "generator") {
      return model.output;
    }
  }
  return basePower;
}

export function powerUsed(parts: Part[]): number {
  return parts.reduce((sum, part) => sum + modelOf(part).power, 0);
}

export function fitsPower(parts: Part[]): boolean {
  return powerUsed(parts) <= powerSupply(parts);
}

/** A component, or a robot, is in danger at this share of what it can take. */
export const failingAt = 0.4;

/** True if a part still works, but a hit or two would destroy it. */
export function isFailing(part: Part): boolean {
  return isWorking(part) && partCondition(part) <= failingAt;
}

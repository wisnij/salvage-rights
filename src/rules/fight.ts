// Combat rules.  This module has no knowledge of the interface or graphics.

import {
  bySlot,
  freeSlot,
  isWorking,
  modelOf,
  punch,
  type GeneratorModel,
  type LegsModel,
  type ModuleModel,
  type Part,
  type PartKind,
  type RadiatorModel,
  type SensorsModel,
  type WeaponModel,
} from "./parts.ts";

/** Returns a number from 0 (inclusive) to 1 (exclusive), like Math.random. */
export type Random = () => number;
export type Side = "player" | "enemy";
export type Target = "frame" | Part;

export const rules = {
  maxHeat: 100,
  /** Above this heat, weapons charge more slowly. */
  hotAt: 50,
  /** Above this heat, the robot also loses SI. */
  overheatAt: 80,
  chargeRateAtMaxHeat: 0.5,
  siLossAtMaxHeat: 3,
  /** A robot that shut down restarts when it cools to this heat. */
  restartAt: 55,
  shutdownCooling: 9,
  shutdownDamageTaken: 1.4,

  coolingWithoutRadiator: 1.1,
  ventWithoutRadiator: 14,
  ventSeconds: 2.2,
  ventCooldown: 13,

  chargeRateWithoutGenerator: 0.6,

  evadeHeat: 8,

  missChanceWithoutSensors: 0.45,
  strayChance: 0.08,
  critFactor: 1.8,

  siDamageFromPartHit: 0.35,
  /** Charge that a weapon loses when it is hit. */
  chargeLostWhenHit: 0.3,

  shieldDelay: 6,
  shieldPerSecond: 5,
  shockShieldFactor: 2.5,

  swapSeconds: 5,
  shotSpacing: 0.13,
} as const;

/** What a fighter is built from. */
export interface FighterSpec {
  name: string;
  si: number;
  maxSi: number;
  armor: number;
  parts: Part[];
  spares: Part[];
  /** SI damage multipliers that belong to the frame itself. */
  thermalTaken?: number;
  shockTaken?: number;
  /** Multiplies the damage of this fighter's weapons. */
  damageDealt?: number;
}

export interface Aim {
  target: Target;
  secondsLeft: number;
  totalSeconds: number;
}

export interface Weapon {
  model: WeaponModel;
  /** Null for the punch. */
  part: Part | null;
  /** From 0 (just fired) to 1 (ready). */
  charge: number;
  /** Set while an enemy is about to fire. */
  aim: Aim | null;
}

export interface Swap {
  /** The part being replaced, or null if the slot was empty. */
  outgoing: Part | null;
  incoming: Part;
  secondsLeft: number;
}

export interface Fighter extends FighterSpec {
  heat: number;
  shield: number;
  shieldWait: number;
  /** The punch, and then the other weapons in the order of their slots. */
  weapons: Weapon[];
  evadeLeft: number;
  evadeCooldown: number;
  ventLeft: number;
  ventCooldown: number;
  shutdown: boolean;
  /** Seconds that each stunned part stays offline, by uid. */
  stuns: Map<number, number>;
  swap: Swap | null;
}

interface Shot {
  side: Side;
  weapon: WeaponModel;
  target: Target;
  secondsLeft: number;
}

/** Things that happened, for the interface and graphics to show. */
export type FightEvent =
  | {
      type: "fired";
      side: Side;
      weapon: Weapon;
      target: Target;
      flightSeconds: number;
      shots: number;
    }
  | {
      type: "hit";
      side: Side;
      weapon: WeaponModel;
      target: Target;
      siDamage: number;
      partDamage: number;
      shieldDamage: number;
      strayed: boolean;
      critical: boolean;
      /** Armor stopped at least half of the damage. */
      blocked: boolean;
    }
  | {
      type: "missed";
      side: Side;
      weapon: WeaponModel;
      target: Target;
      reason: "dodged" | "evaded" | "aim";
    }
  | { type: "destroyed"; side: Side; part: Part }
  | { type: "interrupted"; side: Side; weapon: Weapon }
  | { type: "aiming"; side: Side; weapon: Weapon }
  | { type: "evade" | "vent" | "shutdown" | "restart"; side: Side }
  | { type: "shieldDown"; side: Side }
  | { type: "swapStarted" | "swapped"; side: Side; swap: Swap }
  | { type: "lightningWarning"; seconds: number }
  | { type: "lightning"; side: Side; damage: number }
  | { type: "ended"; winner: Side };

/** Conditions that affect both robots, depending on the area. */
export interface FightConditions {
  coolingFactor: number;
  /** Seconds between lightning strikes, or 0 for none. */
  lightningEvery: number;
  /** Durability that enemy components regain per second. */
  enemyPartRepair: number;
}

export const calm: FightConditions = {
  coolingFactor: 1,
  lightningEvery: 0,
  enemyPartRepair: 0,
};

const lightningWarningSeconds = 3;
const lightningDamage = 11;

export function otherSide(side: Side): Side {
  return side === "player" ? "enemy" : "player";
}

function createWeapon(part: Part | null): Weapon {
  const model = part === null ? punch : modelOf(part);
  if (model.kind !== "weapon") {
    throw new Error(`${model.name} is not a weapon`);
  }
  return { model, part, charge: 0, aim: null };
}

export function createFighter(spec: FighterSpec): Fighter {
  const fighter: Fighter = {
    ...spec,
    parts: [...spec.parts],
    spares: [...spec.spares],
    heat: 0,
    shield: 0,
    shieldWait: 0,
    weapons: [
      createWeapon(null),
      ...spec.parts
        .filter((part) => modelOf(part).kind === "weapon")
        .sort(bySlot)
        .map(createWeapon),
    ],
    evadeLeft: 0,
    evadeCooldown: 0,
    ventLeft: 0,
    ventCooldown: 0,
    shutdown: false,
    stuns: new Map(),
    swap: null,
  };
  fighter.shield = maxShield(fighter);
  return fighter;
}

/** True if a part works right now: not broken, stunned, or being swapped. */
export function isOnline(fighter: Fighter, part: Part): boolean {
  return (
    isWorking(part) &&
    !fighter.stuns.has(part.uid) &&
    fighter.swap?.outgoing !== part
  );
}

function online(fighter: Fighter, kind: PartKind) {
  return fighter.parts
    .filter((part) => isOnline(fighter, part))
    .map(modelOf)
    .filter((model) => model.kind === kind);
}

const generatorOf = (f: Fighter) =>
  online(f, "generator")[0] as GeneratorModel | undefined;
const radiatorOf = (f: Fighter) =>
  online(f, "radiator")[0] as RadiatorModel | undefined;
export const legsOf = (f: Fighter) =>
  online(f, "legs")[0] as LegsModel | undefined;
export const sensorsOf = (f: Fighter) =>
  online(f, "sensors")[0] as SensorsModel | undefined;
const modulesOf = (f: Fighter) => online(f, "module") as ModuleModel[];

function product(values: (number | undefined)[]): number {
  return values.reduce<number>((total, value) => total * (value ?? 1), 1);
}

export function maxShield(fighter: Fighter): number {
  return modulesOf(fighter).reduce((sum, m) => sum + (m.shield ?? 0), 0);
}

export function armorOf(fighter: Fighter): number {
  return (
    fighter.armor +
    (legsOf(fighter)?.armor ?? 0) +
    modulesOf(fighter).reduce((sum, m) => sum + (m.armor ?? 0), 0)
  );
}

/** How fast weapons charge, where 1 is the normal rate. */
export function chargeRate(fighter: Fighter): number {
  if (fighter.shutdown || fighter.ventLeft > 0) {
    return 0;
  }
  const hotFraction =
    Math.max(0, fighter.heat - rules.hotAt) / (rules.maxHeat - rules.hotAt);
  return (
    (1 - hotFraction * (1 - rules.chargeRateAtMaxHeat)) *
    (generatorOf(fighter)?.chargeRate ?? rules.chargeRateWithoutGenerator) *
    product(modulesOf(fighter).map((m) => m.chargeRate))
  );
}

/** Heat that a fighter gains by firing a weapon. */
export function shotHeat(fighter: Fighter, weapon: Weapon): number {
  return (
    weapon.model.heat * product(modulesOf(fighter).map((m) => m.heatFactor))
  );
}

export function canUse(fighter: Fighter, weapon: Weapon): boolean {
  return weapon.part === null || isOnline(fighter, weapon.part);
}

export function canFire(fighter: Fighter, weapon: Weapon): boolean {
  return (
    canUse(fighter, weapon) &&
    weapon.charge >= 1 &&
    !fighter.shutdown &&
    fighter.ventLeft <= 0
  );
}

export function canEvade(fighter: Fighter): boolean {
  return (
    legsOf(fighter) !== undefined &&
    fighter.evadeCooldown <= 0 &&
    !fighter.shutdown
  );
}

export function canVent(fighter: Fighter): boolean {
  return (
    fighter.ventCooldown <= 0 && !fighter.shutdown && fighter.heat > 0
  );
}

export function isValidTarget(target: Target): boolean {
  return target === "frame" || isWorking(target);
}

export class Fight {
  readonly player: Fighter;
  readonly enemy: Fighter;
  readonly conditions: FightConditions;
  winner: Side | null = null;
  time = 0;
  private readonly random: Random;
  private shots: Shot[] = [];
  private events: FightEvent[] = [];
  private lightningIn: number;

  constructor(
    player: FighterSpec,
    enemy: FighterSpec,
    random: Random,
    conditions: FightConditions = calm,
  ) {
    this.player = createFighter(player);
    this.enemy = createFighter(enemy);
    this.random = random;
    this.conditions = conditions;
    this.lightningIn = conditions.lightningEvery;
  }

  /** Returns the events since the last call. */
  takeEvents(): FightEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  /** Seconds until the next shot reaches this side, or null if there is none. */
  incoming(side: Side): number | null {
    const times = this.shots
      .filter((shot) => shot.side !== side)
      .map((shot) => shot.secondsLeft);
    return times.length > 0 ? Math.min(...times) : null;
  }

  /** Moves the fight forward.  Does nothing once the fight is over. */
  step(seconds: number): void {
    if (this.winner !== null) {
      return;
    }
    this.time += seconds;
    this.stepFighter("player", seconds);
    this.stepFighter("enemy", seconds);
    this.stepLightning(seconds);
    for (const shot of this.shots) {
      shot.secondsLeft -= seconds;
    }
    const landed = this.shots.filter((shot) => shot.secondsLeft <= 0);
    this.shots = this.shots.filter((shot) => shot.secondsLeft > 0);
    for (const shot of landed) {
      this.land(shot);
    }
    this.updateWinner();
  }

  fire(side: Side, weapon: Weapon, target: Target): void {
    const fighter = this[side];
    if (this.winner !== null) {
      throw new Error("The fight is over");
    }
    if (!fighter.weapons.includes(weapon)) {
      throw new Error(`${fighter.name} does not have this ${weapon.model.name}`);
    }
    if (!canFire(fighter, weapon)) {
      throw new Error(`${weapon.model.name} cannot fire yet`);
    }
    if (!isValidTarget(target)) {
      throw new Error("The target is already destroyed");
    }
    const flightSeconds = flightTime(weapon.model);
    weapon.charge = 0;
    weapon.aim = null;
    for (let i = 0; i < weapon.model.shots; i++) {
      this.shots.push({
        side,
        weapon: weapon.model,
        target,
        secondsLeft: flightSeconds + i * rules.shotSpacing,
      });
    }
    this.events.push({
      type: "fired",
      side,
      weapon,
      target,
      flightSeconds,
      shots: weapon.model.shots,
    });
    this.addHeat(side, shotHeat(fighter, weapon));
  }

  /** Starts aiming.  The weapon fires by itself when the time runs out. */
  aim(side: Side, weapon: Weapon, target: Target, seconds: number): void {
    weapon.aim = { target, secondsLeft: seconds, totalSeconds: seconds };
    this.events.push({ type: "aiming", side, weapon });
  }

  evade(side: Side): boolean {
    const fighter = this[side];
    const legs = legsOf(fighter);
    if (this.winner !== null || legs === undefined || !canEvade(fighter)) {
      return false;
    }
    fighter.evadeLeft = legs.evadeSeconds;
    fighter.evadeCooldown = legs.evadeCooldown;
    this.events.push({ type: "evade", side });
    this.addHeat(side, rules.evadeHeat);
    return true;
  }

  vent(side: Side): boolean {
    const fighter = this[side];
    if (this.winner !== null || !canVent(fighter)) {
      return false;
    }
    fighter.ventLeft = rules.ventSeconds;
    fighter.ventCooldown = rules.ventCooldown;
    this.events.push({ type: "vent", side });
    return true;
  }

  /** Starts to replace a part with a spare. */
  startSwap(side: Side, incoming: Part, outgoing: Part | null): boolean {
    const fighter = this[side];
    if (
      this.winner !== null ||
      fighter.swap !== null ||
      !fighter.spares.includes(incoming)
    ) {
      return false;
    }
    fighter.swap = { incoming, outgoing, secondsLeft: rules.swapSeconds };
    const weapon = fighter.weapons.find((w) => w.part === outgoing);
    if (outgoing !== null && weapon !== undefined) {
      weapon.charge = 0;
      weapon.aim = null;
    }
    this.events.push({ type: "swapStarted", side, swap: fighter.swap });
    return true;
  }

  private stepFighter(side: Side, seconds: number): void {
    const fighter = this[side];
    fighter.evadeLeft = Math.max(0, fighter.evadeLeft - seconds);
    fighter.evadeCooldown = Math.max(0, fighter.evadeCooldown - seconds);
    fighter.ventCooldown = Math.max(0, fighter.ventCooldown - seconds);
    for (const [uid, left] of fighter.stuns) {
      if (left <= seconds) {
        fighter.stuns.delete(uid);
      } else {
        fighter.stuns.set(uid, left - seconds);
      }
    }
    this.stepSwap(side, seconds);
    this.stepWeapons(side, seconds);
    this.stepHeat(side, seconds);

    const repair = modulesOf(fighter).reduce(
      (sum, m) => sum + (m.repairPerSecond ?? 0),
      0,
    );
    if (fighter.si > 0) {
      fighter.si = Math.min(fighter.maxSi, fighter.si + repair * seconds);
    }
    if (side === "enemy") {
      for (const part of fighter.parts.filter(isWorking)) {
        part.durability = Math.min(
          modelOf(part).durability,
          part.durability + this.conditions.enemyPartRepair * seconds,
        );
      }
    }

    fighter.shieldWait = Math.max(0, fighter.shieldWait - seconds);
    const limit = maxShield(fighter);
    if (fighter.shieldWait <= 0) {
      fighter.shield += rules.shieldPerSecond * seconds;
    }
    fighter.shield = Math.min(limit, fighter.shield);
  }

  private stepWeapons(side: Side, seconds: number): void {
    const fighter = this[side];
    const gained = chargeRate(fighter) * seconds;
    for (const weapon of fighter.weapons) {
      if (!canUse(fighter, weapon)) {
        weapon.aim = null;
        continue;
      }
      weapon.charge = Math.min(
        1,
        weapon.charge + gained / weapon.model.chargeSeconds,
      );
      if (weapon.aim !== null && canFire(fighter, weapon)) {
        weapon.aim.secondsLeft -= seconds;
        if (!isValidTarget(weapon.aim.target)) {
          weapon.aim.target = "frame";
        }
        if (weapon.aim.secondsLeft <= 0) {
          this.fire(side, weapon, weapon.aim.target);
        }
      }
    }
  }

  private stepHeat(side: Side, seconds: number): void {
    const fighter = this[side];
    const radiator = radiatorOf(fighter);
    let cooling =
      (radiator?.cooling ?? rules.coolingWithoutRadiator) *
      this.conditions.coolingFactor;
    if (fighter.ventLeft > 0) {
      const amount = radiator?.vent ?? rules.ventWithoutRadiator;
      cooling += amount / rules.ventSeconds;
      fighter.ventLeft = Math.max(0, fighter.ventLeft - seconds);
    }
    if (fighter.shutdown) {
      cooling += rules.shutdownCooling;
    } else if (fighter.heat > rules.overheatAt) {
      const fraction =
        (fighter.heat - rules.overheatAt) / (rules.maxHeat - rules.overheatAt);
      fighter.si = Math.max(
        0,
        fighter.si - fraction * rules.siLossAtMaxHeat * seconds,
      );
    }
    fighter.heat = Math.max(0, fighter.heat - cooling * seconds);
    if (fighter.shutdown && fighter.heat <= rules.restartAt) {
      fighter.shutdown = false;
      this.events.push({ type: "restart", side });
    }
  }

  private stepSwap(side: Side, seconds: number): void {
    const fighter = this[side];
    const swap = fighter.swap;
    if (swap === null) {
      return;
    }
    swap.secondsLeft -= seconds;
    if (swap.secondsLeft > 0) {
      return;
    }
    fighter.swap = null;
    const { incoming, outgoing } = swap;
    const { kind } = modelOf(incoming);
    fighter.spares = fighter.spares.filter((part) => part !== incoming);
    if (outgoing === null) {
      incoming.slot = freeSlot(fighter.parts, kind);
      fighter.parts.push(incoming);
    } else {
      incoming.slot = outgoing.slot;
      outgoing.slot = null;
      fighter.parts[fighter.parts.indexOf(outgoing)] = incoming;
      fighter.spares.push(outgoing);
    }
    if (kind === "weapon") {
      const [fist, ...others] = fighter.weapons.filter(
        (w) => w.part === null || w.part !== outgoing,
      );
      const next = others.findIndex((w) => w.part !== null && bySlot(w.part, incoming) > 0);
      others.splice(next < 0 ? others.length : next, 0, createWeapon(incoming));
      fighter.weapons = [fist!, ...others];
    }
    this.events.push({ type: "swapped", side, swap });
  }

  private stepLightning(seconds: number): void {
    if (this.conditions.lightningEvery <= 0) {
      return;
    }
    const before = this.lightningIn;
    this.lightningIn -= seconds;
    if (
      before > lightningWarningSeconds &&
      this.lightningIn <= lightningWarningSeconds
    ) {
      this.events.push({
        type: "lightningWarning",
        seconds: lightningWarningSeconds,
      });
    }
    if (this.lightningIn <= 0) {
      this.lightningIn = this.conditions.lightningEvery;
      const side = this.player.heat >= this.enemy.heat ? "player" : "enemy";
      const fighter = this[side];
      const damage = lightningDamage * shockFactor(fighter);
      const absorbed = this.hitShield(side, damage, true);
      const siDamage = damage - absorbed;
      fighter.si = Math.max(0, fighter.si - siDamage);
      this.events.push({ type: "lightning", side, damage: siDamage });
    }
  }

  private addHeat(side: Side, heat: number): void {
    const fighter = this[side];
    fighter.heat = Math.min(rules.maxHeat, fighter.heat + heat);
    if (fighter.heat >= rules.maxHeat && !fighter.shutdown) {
      fighter.shutdown = true;
      fighter.ventLeft = 0;
      for (const weapon of fighter.weapons) {
        weapon.aim = null;
      }
      this.events.push({ type: "shutdown", side });
    }
  }

  private land(shot: Shot): void {
    const { side, weapon } = shot;
    const defenderSide = otherSide(side);
    const defender = this[defenderSide];
    // The component may have failed while the shot was in the air.
    let target = isValidTarget(shot.target) ? shot.target : "frame";

    const reason = this.missReason(side, weapon, target);
    if (reason !== null) {
      this.events.push({ type: "missed", side, weapon, target, reason });
      return;
    }

    const strayed =
      target !== "frame" &&
      weapon.precise !== true &&
      this.random() < rules.strayChance;
    if (strayed) {
      target = "frame";
    }
    const critical =
      target !== "frame" &&
      this.random() < (sensorsOf(this[side])?.critChance ?? 0);

    let factor =
      typeFactor(defender, weapon) *
      (critical ? rules.critFactor : 1) *
      (this[side].damageDealt ?? 1);
    if (defender.shutdown) {
      factor *= rules.shutdownDamageTaken;
    }
    const base = target === "frame" ? weapon.frameDamage : weapon.partDamage;
    const armor = weapon.ignoresArmor === true ? 0 : armorOf(defender);
    const full = base * factor;
    const damage = Math.max(Math.min(1, full), full - armor);

    const shieldDamage = this.hitShield(
      defenderSide,
      damage,
      weapon.damageType === "shock",
    );
    const through = damage - shieldDamage;
    const partDamage = target === "frame" ? 0 : through;
    const siDamage =
      target === "frame" ? through : through * rules.siDamageFromPartHit;
    defender.si = Math.max(0, defender.si - siDamage);
    this.events.push({
      type: "hit",
      side,
      weapon,
      target,
      siDamage,
      partDamage,
      shieldDamage,
      strayed,
      critical,
      blocked: damage <= full / 2,
    });
    if (through > 0) {
      this.applyEffects(defenderSide, weapon, target, through);
    }
  }

  private missReason(
    side: Side,
    weapon: WeaponModel,
    target: Target,
  ): "dodged" | "evaded" | "aim" | null {
    const defender = this[otherSide(side)];
    if (defender.evadeLeft > 0) {
      return "evaded";
    }
    const dodge = defender.shutdown ? 0 : (legsOf(defender)?.dodge ?? 0);
    if (this.random() < dodge * (weapon.precise === true ? 0.5 : 1)) {
      return "dodged";
    }
    if (
      target !== "frame" &&
      sensorsOf(this[side]) === undefined &&
      this.random() < rules.missChanceWithoutSensors
    ) {
      return "aim";
    }
    return null;
  }

  /** Damages the shield, and returns how much damage it absorbed. */
  private hitShield(side: Side, damage: number, shock: boolean): number {
    const fighter = this[side];
    fighter.shieldWait = rules.shieldDelay;
    if (fighter.shield <= 0) {
      return 0;
    }
    const factor = shock ? rules.shockShieldFactor : 1;
    const absorbed = Math.min(damage, fighter.shield / factor);
    fighter.shield = Math.max(0, fighter.shield - absorbed * factor);
    if (fighter.shield <= 0.001) {
      fighter.shield = 0;
      this.events.push({ type: "shieldDown", side });
    }
    return absorbed;
  }

  private applyEffects(
    side: Side,
    weapon: WeaponModel,
    target: Target,
    damage: number,
  ): void {
    const fighter = this[side];
    if (target !== "frame") {
      this.damagePart(side, target, damage);
      this.knockBack(side, target);
      if (weapon.stun !== undefined && isWorking(target)) {
        fighter.stuns.set(target.uid, weapon.stun * shockFactor(fighter));
      }
    }
    if (weapon.splash !== undefined) {
      const splash = weapon.splash * (this[otherSide(side)].damageDealt ?? 1);
      for (const part of fighter.parts) {
        if (part !== target && isWorking(part)) {
          this.damagePart(side, part, splash);
        }
      }
    }
    if (weapon.drain !== undefined) {
      const drain = weapon.drain * shockFactor(fighter);
      for (const other of fighter.weapons) {
        if (other.aim === null) {
          other.charge = Math.max(0, other.charge - drain);
        }
      }
    }
    if (weapon.heatsTarget !== undefined && !fighter.shutdown) {
      this.addHeat(side, weapon.heatsTarget * thermalFactor(fighter));
    }
  }

  /** A hit on a weapon knocks back its charge and spoils its aim. */
  private knockBack(side: Side, target: Part): void {
    const weapon = this[side].weapons.find((w) => w.part === target);
    if (weapon === undefined) {
      return;
    }
    if (weapon.aim !== null) {
      weapon.aim = null;
      weapon.charge = 0.45;
      this.events.push({ type: "interrupted", side, weapon });
    } else {
      weapon.charge = Math.max(0, weapon.charge - rules.chargeLostWhenHit);
    }
  }

  private damagePart(side: Side, part: Part, damage: number): void {
    const fighter = this[side];
    part.durability = Math.max(0, part.durability - damage);
    if (part.durability > 0.001) {
      return;
    }
    part.durability = 0;
    for (const weapon of fighter.weapons) {
      if (weapon.part === part) {
        weapon.charge = 0;
        weapon.aim = null;
      }
    }
    this.events.push({ type: "destroyed", side, part });
  }

  /** If both robots are at zero SI, the player loses. */
  private updateWinner(): void {
    if (this.player.si <= 0) {
      this.winner = "enemy";
    } else if (this.enemy.si <= 0) {
      this.winner = "player";
    }
    if (this.winner !== null) {
      this.events.push({ type: "ended", winner: this.winner });
    }
  }
}

function thermalFactor(fighter: Fighter): number {
  return (
    (fighter.thermalTaken ?? 1) *
    product(modulesOf(fighter).map((m) => m.thermalTaken))
  );
}

function shockFactor(fighter: Fighter): number {
  return (
    (fighter.shockTaken ?? 1) *
    product(modulesOf(fighter).map((m) => m.shockTaken))
  );
}

function typeFactor(defender: Fighter, weapon: WeaponModel): number {
  switch (weapon.damageType) {
    case "thermal":
      return thermalFactor(defender);
    case "shock":
      return shockFactor(defender);
    default:
      return 1;
  }
}

/** Seconds between firing and impact. */
export function flightTime(weapon: WeaponModel): number {
  switch (weapon.id) {
    case "lancet":
    case "arc":
    case "stillwater":
    case "needle":
      return 0.12;
    case "thumper":
    case "sunspot":
      return 0.85;
    case "hornet":
      return 0.6;
    default:
      return 0.32;
  }
}

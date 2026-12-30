// Combat rules.  This module has no knowledge of the interface or graphics.

import type { BoardId } from "./boards.ts";
import {
  bySlot,
  fitsPower,
  freeSlot,
  isFailing,
  isWorking,
  modelOf,
  partCondition,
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

  /** Used if a difficulty does not say otherwise. */
  perfectSeconds: 0.5,
  steadySeconds: 6,
  /** How long the enemy is open, in seconds, for each cause. */
  openAfterPerfect: 2.2,
  openAfterInterrupt: 1.1,
  openAfterFall: 3,
  openAfterSteam: 2,
  /** Multiplies damage to the frame of an open enemy. */
  openDamageTaken: 1.5,

  /** A component in this condition or worse can be torn off an open enemy. */
  looseAt: 0.5,
  tearSeconds: 0.6,
  /** An open enemy with this share of its SI can be finished off. */
  finishAt: 0.15,
  heldShots: 3,
  heldShotsIfSlow: 2,
  slowWeaponSeconds: 7,
  tornModuleSi: 10,

  /** What the loss of a component does to an enemy. */
  lostRadiatorHeat: 35,
  blindedAim: 1.4,
  enemyPunchFactor: 0.6,

  rushFrom: 0.5,
  rushHeatPerSecond: 6,
  /** Venting at this heat or above steams the enemy. */
  steamAt: 80,
  steamHeat: 10,

  /** The effects of control boards. */
  counterpunchDelay: 0.22,
  afterburnerSeconds: 2,
  afterburnerCharge: 3,
  hotBarrelsDamage: 1.5,
  redlineCharge: 0.6,
  bareKnucklesDamage: 5,
  hardPullDamage: 12,
  deepMagazineShots: 2,
  chainBlastDamage: 8,
  wornInCharge: 2,
  slagHeartDamage: 35,
  stormCallerDamage: 10,

  lastStandSeconds: 6,
  lastStandCharge: 2,
  lastStandSi: 10,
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
  /** The control boards that change its rules.  Only the player's do anything. */
  boards?: BoardId[];
  /** How many weapons it can carry.  The default is 2. */
  weaponSlots?: number;
  /** An evade this long before the hit is perfect. */
  perfectSeconds?: number;
  /** How long it keeps its balance after it was open. */
  steadySeconds?: number;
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
  /** Set for a weapon that was torn off and is only held, in place of the fist. */
  shotsLeft?: number;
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
  /** Seconds since the present evade began. */
  evadeAge: number;
  /** True once the present evade was found to be perfect or not. */
  evadeJudged: boolean;
  /** True if the present evade was perfect. */
  evadePerfect: boolean;
  /** While this is above 0, it has lost its balance and cannot act. */
  openLeft: number;
  /** While this is above 0, it cannot be put off balance so easily. */
  steadyLeft: number;
  /** True after it lost its sensors. */
  blinded: boolean;
  /** Seconds until it can act again after it tore something off. */
  tearLeft: number;
  /** Seconds left of its last stand, or null if it is not in one. */
  lastStand: number | null;
  hadLastStand: boolean;
}

interface Shot {
  side: Side;
  weapon: WeaponModel;
  target: Target;
  secondsLeft: number;
  /** The same for all shots that were fired together. */
  volley: number;
  /** The component that fired it.  The fist has none. */
  source: Part | null;
  /** Multiplies its damage. */
  factor: number;
}

/** The next attack that reaches the player. */
export interface Threat {
  target: Target;
  /** Seconds until the first and the last shot land. */
  first: number;
  last: number;
  /** The same for as long as it is the same attack. */
  key: object;
}

export type OpenCause = "perfect" | "interrupt" | "fall" | "steam";

/** What happened to a component that the player tore off. */
export type TornFate = "fitted" | "held" | "kept";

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
  | { type: "board"; side: Side; board: BoardId; damage: number }
  | { type: "torn"; side: Side; part: Part; fate: TornFate }
  | { type: "finish"; side: Side }
  | { type: "emptied"; side: Side; part: Part }
  | { type: "perfect"; side: Side }
  | { type: "opened"; side: Side; seconds: number; cause: OpenCause }
  | { type: "steadied"; side: Side }
  | { type: "rushed"; side: Side; weapon: Weapon }
  | { type: "steam"; side: Side }
  | { type: "lastStand" | "survived"; side: Side }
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
    evadeAge: Infinity,
    evadeJudged: true,
    evadePerfect: false,
    openLeft: 0,
    steadyLeft: 0,
    blinded: false,
    tearLeft: 0,
    lastStand: null,
    hadLastStand: false,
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
export function hasBoard(fighter: Fighter, board: BoardId): boolean {
  return fighter.boards?.includes(board) ?? false;
}

export function chargeRate(fighter: Fighter): number {
  if (fighter.shutdown || fighter.ventLeft > 0 || fighter.openLeft > 0) {
    return 0;
  }
  const hotFraction =
    Math.max(0, fighter.heat - rules.hotAt) / (rules.maxHeat - rules.hotAt);
  const heatFactor = hasBoard(fighter, "redline")
    ? 1 + hotFraction * rules.redlineCharge
    : 1 - hotFraction * (1 - rules.chargeRateAtMaxHeat);
  const burning = hasBoard(fighter, "afterburner") && fighter.evadeAge < rules.afterburnerSeconds;
  return (
    heatFactor *
    (burning ? rules.afterburnerCharge : 1) *
    (fighter.lastStand !== null ? rules.lastStandCharge : 1) *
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
    !isOpen(fighter) &&
    fighter.ventLeft <= 0 &&
    fighter.tearLeft <= 0
  );
}

export function canEvade(fighter: Fighter): boolean {
  return (
    legsOf(fighter) !== undefined &&
    fighter.evadeCooldown <= 0 &&
    !isOpen(fighter)
  );
}

export function canVent(fighter: Fighter): boolean {
  return fighter.ventCooldown <= 0 && !isOpen(fighter) && fighter.heat > 0;
}

/** True if venting now would also hit the enemy with steam. */
export function canSteam(fighter: Fighter): boolean {
  const from = hasBoard(fighter, "steamValve") ? rules.hotAt : rules.steamAt;
  return canVent(fighter) && fighter.heat >= from;
}

/** True while a fighter cannot act or defend itself. */
export function isOpen(fighter: Fighter): boolean {
  return fighter.openLeft > 0 || fighter.shutdown;
}

/** Heat that it costs to make a weapon ready at once. */
export function rushHeat(fighter: Fighter, weapon: Weapon): number {
  return (
    (1 - weapon.charge) *
    weapon.model.chargeSeconds *
    rules.rushHeatPerSecond *
    product(modulesOf(fighter).map((m) => m.heatFactor))
  );
}

export function canRush(fighter: Fighter, weapon: Weapon): boolean {
  return (
    canUse(fighter, weapon) &&
    weapon.charge >= rules.rushFrom &&
    weapon.charge < 1 &&
    !isOpen(fighter) &&
    fighter.ventLeft <= 0
  );
}

/** A component stops being a target when it is destroyed or torn off. */
export function isValidTarget(fighter: Fighter, target: Target): boolean {
  return target === "frame" || (isWorking(target) && fighter.parts.includes(target));
}

export class Fight {
  readonly player: Fighter;
  readonly enemy: Fighter;
  readonly conditions: FightConditions;
  winner: Side | null = null;
  time = 0;
  /** Components that the player tore off and could not fit. */
  readonly haul: Part[] = [];
  /** How often things happened, for the summary and the simulator. */
  readonly tally = { perfects: 0, evades: 0, opens: 0, tears: 0, rushes: 0, steams: 0, lastStands: 0, survivals: 0 };
  private readonly random: Random;
  /** The uids of components that came loose while the enemy was open. */
  private readonly loosened = new Set<number>();
  private volley = 0;
  private threatKeys = new Map<number, object>();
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

  /** The next attack on the player, whether it is being aimed or on its way. */
  threat(): Threat | null {
    const threats: Threat[] = [];
    const flying = this.shots.filter((shot) => shot.side === "enemy");
    for (const volley of new Set(flying.map((shot) => shot.volley))) {
      const shots = flying.filter((shot) => shot.volley === volley);
      const times = shots.map((shot) => shot.secondsLeft);
      threats.push({
        target: shots[0]!.target,
        first: Math.min(...times),
        last: Math.max(...times),
        key: this.threatKeys.get(volley) ?? shots[0]!,
      });
    }
    for (const { aim, model } of this.enemy.weapons) {
      if (aim !== null) {
        const first = aim.secondsLeft + flightTime(model);
        threats.push({
          target: aim.target,
          first,
          last: first + (model.shots - 1) * rules.shotSpacing,
          key: aim,
        });
      }
    }
    return threats.reduce<Threat | null>(
      (next, threat) => (next === null || threat.first < next.first ? threat : next),
      null,
    );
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
    if (!isValidTarget(this[otherSide(side)], target)) {
      throw new Error("The target is already destroyed");
    }
    const flightSeconds = flightTime(weapon.model);
    this.volley += 1;
    if (weapon.aim !== null) {
      this.threatKeys.set(this.volley, weapon.aim);
    }
    const hotBarrels = hasBoard(fighter, "hotBarrels") && fighter.heat > rules.hotAt;
    weapon.charge = 0;
    weapon.aim = null;
    for (let i = 0; i < weapon.model.shots; i++) {
      this.shots.push({
        side,
        weapon: weapon.model,
        target,
        secondsLeft: flightSeconds + i * rules.shotSpacing,
        volley: this.volley,
        source: weapon.part,
        factor: hotBarrels ? rules.hotBarrelsDamage : 1,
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
    this.useHeldShot(side, weapon);
  }

  /** A held weapon goes back to half charge, until it is empty. */
  private useHeldShot(side: Side, weapon: Weapon): void {
    if (weapon.shotsLeft === undefined) {
      return;
    }
    weapon.shotsLeft -= 1;
    weapon.charge = rules.rushFrom;
    if (weapon.shotsLeft <= 0 && weapon.part !== null) {
      this[side].weapons[0] = { ...createWeapon(null), charge: rules.rushFrom };
      this.events.push({ type: "emptied", side, part: weapon.part });
    }
  }

  /** Spends heat to make a weapon ready at once. */
  rush(side: Side, weapon: Weapon): boolean {
    const fighter = this[side];
    if (this.winner !== null || !fighter.weapons.includes(weapon) || !canRush(fighter, weapon)) {
      return false;
    }
    this.addHeat(side, rushHeat(fighter, weapon));
    weapon.charge = 1;
    this.tally.rushes += 1;
    this.events.push({ type: "rushed", side, weapon });
    return true;
  }

  /** True if a component would come off an open enemy with one pull. */
  isLoose(part: Part): boolean {
    return (
      isValidTarget(this.enemy, part) &&
      (partCondition(part) <= rules.looseAt || this.loosened.has(part.uid))
    );
  }

  /** True if the player can tear this off now.  For the frame, that ends the fight. */
  canTear(target: Target): boolean {
    const { player, enemy } = this;
    if (this.winner !== null || !isOpen(enemy) || player.shutdown || player.tearLeft > 0) {
      return false;
    }
    if (target === "frame") {
      return enemy.si <= enemy.maxSi * rules.finishAt;
    }
    const magnet = hasBoard(player, "magnet") && modelOf(target).kind === "weapon";
    return this.isLoose(target) || (magnet && isValidTarget(enemy, target));
  }

  tear(target: Target): boolean {
    if (!this.canTear(target)) {
      return false;
    }
    if (target === "frame") {
      this.enemy.si = 0;
      this.events.push({ type: "finish", side: "enemy" });
      return true;
    }
    this.player.tearLeft = rules.tearSeconds;
    this.takePart(target);
    return true;
  }

  /** The player gets a component of the enemy, and uses it at once. */
  private takePart(part: Part): void {
    const { player, enemy } = this;
    const model = modelOf(part);
    enemy.parts = enemy.parts.filter((p) => p !== part);
    enemy.weapons = enemy.weapons.filter((w) => w.part !== part);
    enemy.stuns.delete(part.uid);
    if (enemy.swap?.outgoing === part) {
      enemy.swap = null;
    }
    this.tally.tears += 1;

    let fate: TornFate = "kept";
    if (this.fit(part)) {
      fate = "fitted";
    } else {
      this.haul.push(part);
      if (model.kind === "weapon") {
        fate = "held";
        player.weapons[0] = {
          ...createWeapon(part),
          charge: 1,
          shotsLeft:
            (model.chargeSeconds >= rules.slowWeaponSeconds
              ? rules.heldShotsIfSlow
              : rules.heldShots) +
            (hasBoard(player, "deepMagazine") ? rules.deepMagazineShots : 0),
        };
      }
    }
    switch (model.kind) {
      case "generator":
        for (const weapon of player.weapons) {
          weapon.charge = canUse(player, weapon) ? 1 : weapon.charge;
        }
        break;
      case "radiator":
        player.heat = 0;
        break;
      case "legs":
        player.evadeCooldown = 0;
        break;
      case "module":
        if (player.lastStand === null) {
          player.si = Math.min(player.maxSi, player.si + rules.tornModuleSi);
        }
        break;
      default:
        break;
    }
    this.events.push({ type: "torn", side: "enemy", part, fate });
    this.lostPart(part);
    if (hasBoard(player, "hardPull")) {
      this.strike(rules.hardPullDamage, "hardPull");
    }
  }

  /** Damage to the frame of the enemy that a board does, not a shot. */
  private strike(damage: number, board: BoardId): void {
    const { enemy } = this;
    const siDamage = damage - this.hitShield("enemy", damage, false);
    enemy.si = Math.max(0, enemy.si - siDamage);
    this.events.push({ type: "board", side: "enemy", board, damage: siDamage });
  }

  /** Fits a component into a slot of the player that is empty or destroyed. */
  private fit(part: Part): boolean {
    const { player } = this;
    const { kind } = modelOf(part);
    if (player.swap !== null && modelOf(player.swap.incoming).kind === kind) {
      return false;
    }
    const same = player.parts.filter((p) => modelOf(p).kind === kind);
    const working = same.filter(isWorking);
    const room = kind === "weapon" ? (player.weaponSlots ?? 2) : 1;
    if (working.length >= room || !fitsPower([...player.parts.filter(isWorking), part])) {
      return false;
    }
    if (same.length >= room) {
      const broken = same.find((p) => !isWorking(p));
      player.parts = player.parts.filter((p) => p !== broken);
      player.weapons = player.weapons.filter((w) => w.part === null || w.part !== broken);
    }
    part.slot = freeSlot(player.parts, kind);
    player.parts.push(part);
    if (kind === "weapon") {
      this.addWeapon(player, { ...createWeapon(part), charge: 1 });
    }
    return true;
  }

  /** Adds a weapon after the fist, in the order of the slots. */
  private addWeapon(fighter: Fighter, weapon: Weapon): void {
    const [fist, ...others] = fighter.weapons;
    const next = others.findIndex(
      (w) => w.part !== null && weapon.part !== null && bySlot(w.part, weapon.part) > 0,
    );
    others.splice(next < 0 ? others.length : next, 0, weapon);
    fighter.weapons = [fist!, ...others];
  }

  /** What an enemy suffers at once when it loses a component. */
  private lostPart(part: Part): void {
    const { enemy } = this;
    switch (modelOf(part).kind) {
      case "legs":
        this.open(rules.openAfterFall, "fall", true);
        break;
      case "generator":
        for (const weapon of enemy.weapons) {
          weapon.charge = 0;
          weapon.aim = null;
        }
        break;
      case "radiator":
        this.addHeat("enemy", rules.lostRadiatorHeat);
        break;
      case "sensors":
        enemy.blinded = true;
        break;
      default:
        break;
    }
  }

  /**
   * Puts the enemy off balance.  Unless it `always` works, it does nothing for a
   * while after the last time.
   */
  private open(seconds: number, cause: OpenCause, always = false): void {
    const { enemy } = this;
    if (enemy.si <= 0 || (!always && enemy.steadyLeft > 0 && enemy.openLeft <= 0)) {
      return;
    }
    for (const weapon of enemy.weapons) {
      weapon.aim = null;
    }
    enemy.evadeLeft = 0;
    if (enemy.openLeft <= 0 && hasBoard(this.player, "stormCaller")) {
      this.strike(rules.stormCallerDamage, "stormCaller");
    }
    enemy.openLeft = Math.max(enemy.openLeft, seconds);
    this.tally.opens += 1;
    this.events.push({ type: "opened", side: "enemy", seconds, cause });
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
    fighter.evadeAge = 0;
    fighter.evadeJudged = false;
    fighter.evadePerfect = false;
    this.events.push({ type: "evade", side });
    this.addHeat(side, rules.evadeHeat);
    return true;
  }

  vent(side: Side): boolean {
    const fighter = this[side];
    if (this.winner !== null || !canVent(fighter)) {
      return false;
    }
    const steams = side === "player" && canSteam(fighter);
    fighter.ventLeft = rules.ventSeconds;
    fighter.ventCooldown = rules.ventCooldown;
    this.events.push({ type: "vent", side });
    if (steams) {
      this.tally.steams += 1;
      this.events.push({ type: "steam", side });
      this.open(rules.openAfterSteam, "steam", true);
      this.addHeat("enemy", rules.steamHeat);
    }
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
    fighter.evadeAge += seconds;
    fighter.tearLeft = Math.max(0, fighter.tearLeft - seconds);
    if (fighter.openLeft > 0) {
      fighter.openLeft = Math.max(0, fighter.openLeft - seconds);
      if (fighter.openLeft <= 0) {
        fighter.steadyLeft = fighter.steadySeconds ?? rules.steadySeconds;
        this.events.push({ type: "steadied", side });
      }
    } else {
      fighter.steadyLeft = Math.max(0, fighter.steadyLeft - seconds);
    }
    if (fighter.lastStand !== null) {
      fighter.lastStand = Math.max(0, fighter.lastStand - seconds);
    }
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
      const worn = weapon.part !== null && isFailing(weapon.part) && hasBoard(fighter, "wornIn");
      weapon.charge = Math.min(
        1,
        weapon.charge + (gained * (worn ? rules.wornInCharge : 1)) / weapon.model.chargeSeconds,
      );
      if (weapon.aim !== null && canFire(fighter, weapon)) {
        weapon.aim.secondsLeft -= seconds;
        if (!isValidTarget(this[otherSide(side)], weapon.aim.target)) {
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
      fighter.weapons = fighter.weapons.filter((w) => w.part === null || w.part !== outgoing);
      this.addWeapon(fighter, createWeapon(incoming));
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
    if (fighter.lastStand !== null) {
      return;
    }
    fighter.heat = Math.min(rules.maxHeat, fighter.heat + heat);
    if (fighter.heat >= rules.maxHeat && !fighter.shutdown) {
      fighter.shutdown = true;
      fighter.ventLeft = 0;
      for (const weapon of fighter.weapons) {
        weapon.aim = null;
      }
      this.events.push({ type: "shutdown", side });
      if (hasBoard(fighter, "slagHeart")) {
        this.strike(rules.slagHeartDamage, "slagHeart");
        this.open(rules.openAfterFall, "steam", true);
      }
    }
  }

  private land(shot: Shot): void {
    const { side, weapon } = shot;
    const defenderSide = otherSide(side);
    const defender = this[defenderSide];
    // The component may have failed while the shot was in the air.
    let target = isValidTarget(defender, shot.target) ? shot.target : "frame";

    const reason = this.missReason(side, weapon, target);
    if (reason !== null) {
      this.events.push({ type: "missed", side, weapon, target, reason });
      if (reason === "evaded") {
        this.judgeEvade(defenderSide, shot);
      }
      return;
    }

    const strayed =
      target !== "frame" &&
      weapon.precise !== true &&
      weapon.tears !== true &&
      this.random() < rules.strayChance;
    if (strayed) {
      target = "frame";
    }
    const critical =
      target !== "frame" &&
      this.random() < (sensorsOf(this[side])?.critChance ?? 0);

    let factor =
      shot.factor *
      typeFactor(defender, weapon) *
      (critical ? rules.critFactor : 1) *
      (this[side].damageDealt ?? 1);
    if (defender.shutdown) {
      factor *= rules.shutdownDamageTaken;
    } else if (defender.openLeft > 0 && target === "frame") {
      factor *= rules.openDamageTaken;
    }
    if (side === "enemy" && weapon.id === punch.id) {
      factor *= rules.enemyPunchFactor;
    }
    const base =
      (target === "frame" ? weapon.frameDamage : weapon.partDamage) +
      (weapon.id === punch.id ? this.bareKnuckles(side) : 0);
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

  private bareKnuckles(side: Side): number {
    const fighter = this[side];
    if (!hasBoard(fighter, "bareKnuckles")) {
      return 0;
    }
    const guns = fighter.parts.filter((p) => isWorking(p) && modelOf(p).kind === "weapon").length;
    return Math.max(0, (fighter.weaponSlots ?? 2) - guns) * rules.bareKnucklesDamage;
  }

  /** The first shot of an attack decides if an evade was perfect. */
  private judgeEvade(side: Side, shot: Shot): void {
    if (side !== "player") {
      return;
    }
    const fighter = this[side];
    if (!fighter.evadeJudged) {
      this.judgeFirst(shot);
    }
    // Every shot of a burst flies back, but a fist does not.
    if (fighter.evadePerfect && shot.weapon.tears !== true && hasBoard(fighter, "returnFire")) {
      this.strike(shot.weapon.frameDamage, "returnFire");
    }
  }

  private judgeFirst(shot: Shot): void {
    const fighter = this.player;
    fighter.evadeJudged = true;
    this.tally.evades += 1;
    if (hasBoard(fighter, "counterpunch")) {
      this.volley += 1;
      this.shots.push({
        side: "player",
        weapon: punch,
        target: shot.source ?? "frame",
        secondsLeft: rules.counterpunchDelay,
        volley: this.volley,
        source: null,
        factor: 1,
      });
      this.events.push({ type: "board", side: "enemy", board: "counterpunch", damage: 0 });
    }
    if (fighter.evadeAge > (fighter.perfectSeconds ?? rules.perfectSeconds)) {
      return;
    }
    fighter.heat = Math.max(0, fighter.heat - rules.evadeHeat);
    fighter.evadeCooldown = Math.min(
      fighter.evadeCooldown,
      (legsOf(fighter)?.evadeCooldown ?? 0) / 2,
    );
    fighter.evadePerfect = true;
    this.tally.perfects += 1;
    this.events.push({ type: "perfect", side: "player" });
    this.open(rules.openAfterPerfect, "perfect");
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
    const dodge = isOpen(defender) ? 0 : (legsOf(defender)?.dodge ?? 0);
    if (this.random() < dodge * (weapon.precise === true ? 0.5 : 1)) {
      return "dodged";
    }
    if (
      target !== "frame" &&
      weapon.tears !== true &&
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
      const torn = side === "enemy" && weapon.tears === true && damage >= target.durability - 0.001;
      const wasOpen = isOpen(fighter);
      this.knockBack(side, target);
      if (torn) {
        this.takePart(target);
      } else {
        this.damagePart(side, target, damage);
        if (side === "enemy" && wasOpen) {
          this.loosened.add(target.uid);
        }
      }
      if (weapon.stun !== undefined && isValidTarget(fighter, target)) {
        fighter.stuns.set(target.uid, weapon.stun * shockFactor(fighter));
      }
    }
    if (weapon.splash !== undefined) {
      const splash = weapon.splash * (this[otherSide(side)].damageDealt ?? 1);
      for (const part of [...fighter.parts]) {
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
      if (side === "enemy") {
        if (hasBoard(this.player, "backfire")) {
          this.strike(weapon.model.frameDamage * weapon.model.shots, "backfire");
        }
        this.open(rules.openAfterInterrupt, "interrupt");
      }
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
    if (side === "enemy") {
      this.lostPart(part);
      if (hasBoard(this.player, "chainBlast")) {
        this.events.push({ type: "board", side: "enemy", board: "chainBlast", damage: 0 });
        for (const other of [...this.enemy.parts]) {
          if (isWorking(other)) {
            this.damagePart("enemy", other, rules.chainBlastDamage);
          }
        }
      }
    }
  }

  /** The player gets a few seconds at zero SI to win anyway, once in each fight. */
  private updateWinner(): void {
    const { player, enemy } = this;
    if (enemy.si <= 0) {
      if (player.si <= 0) {
        this.survive();
      }
      this.winner = "player";
    } else if (player.si <= 0) {
      if (!player.hadLastStand) {
        this.startLastStand();
      } else if (player.lastStand === null || player.lastStand <= 0) {
        this.winner = "enemy";
      }
    }
    if (this.winner !== null) {
      this.events.push({ type: "ended", winner: this.winner });
    }
  }

  private startLastStand(): void {
    const { player } = this;
    player.hadLastStand = true;
    player.lastStand = rules.lastStandSeconds;
    player.heat = 0;
    player.shutdown = false;
    player.ventLeft = 0;
    player.evadeCooldown = 0;
    for (const weapon of player.weapons) {
      weapon.charge = canUse(player, weapon) ? 1 : weapon.charge;
    }
    this.tally.lastStands += 1;
    this.events.push({ type: "lastStand", side: "player" });
  }

  private survive(): void {
    this.player.lastStand = null;
    this.player.si = rules.lastStandSi;
    this.tally.survivals += 1;
    this.events.push({ type: "survived", side: "player" });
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

// Combat rules.  This module has no knowledge of the interface or graphics.

import type { BoardId } from "./boards.ts";
import { blast, grabbing, shove, slag, trickRules, type ActiveTrick } from "./tricks.ts";
import {
  freshDamage,
  isFresh,
  makeFresh,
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
/** Where an enemy carries a weapon that it took from the player. */
export const stolenSlot = 3;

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
  /** How long the enemy is off balance, in seconds, for each cause. */
  offBalanceAfterPerfect: 2.2,
  offBalanceAfterInterrupt: 1.1,
  offBalanceAfterFall: 3,
  offBalanceAfterSteam: 2,
  /** Multiplies damage to the frame of an enemy that is off balance. */
  offBalanceDamageTaken: 1.5,

  /** A component in this condition or worse can be torn off an enemy that is off balance. */
  looseAt: 0.5,
  tearSeconds: 0.6,
  /** An enemy that is off balance and has this share of its SI can be finished off. */
  finishAt: 0.15,
  heldShots: 3,
  heldShotsIfSlow: 2,
  slowWeaponSeconds: 7,
  tornModuleSi: 10,

  /** A Tender drone stops after it has repaired this much SI in a fight. */
  mostSiRepair: 25,

  /** What the loss of a component does to an enemy. */
  lostRadiatorHeat: 35,
  blindedAim: 1.4,
  /** Every shot is announced at least this long before it hits, so that a person can react. */
  shortestWarning: 1,

  /** An evade is called safe if it ends at least this long after the attack. */
  evadeMargin: 0.05,

  /** The enemy guards a spot after this many attacks in a row have hit it. */
  guardAfter: 2,
  guardedDamage: 0.5,

  /** An enemy without any weapon puts all its power into its fist. */
  enemyPunchFactor: 0.6,
  disarmedPunchFactor: 1.2,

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
  slagHeartDamage: 20,
  slagHeartOffBalance: 1.5,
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
  /** Multiplies how fast its weapons charge.  The default is 1. */
  haste?: number;
  /** The control boards that change its rules.  Only the player's do anything. */
  boards?: BoardId[];
  /** How many weapons it can carry.  The default is 2. */
  weaponSlots?: number;
  /** True if it guards a spot that is hit again and again. */
  guards?: boolean;
  /** How many modules it can carry.  The default is 1. */
  moduleSlots?: number;
  /** An evade this long before the hit is perfect. */
  perfectSeconds?: number;
  /** How long it keeps its balance after it was off balance. */
  steadySeconds?: number;
  /** It gets up again the first time that it is defeated. */
  getsUp?: boolean;
}

export interface Aim {
  target: Target;
  secondsLeft: number;
  totalSeconds: number;
  /** It cannot be evaded.  Hitting the weapon stops it. */
  locked?: boolean;
  /** Several attacks, one after the other. */
  flurry?: Flurry;
}

export interface Flurry {
  /** Attacks that are still to come, with the present one. */
  left: number;
  /** How many of them the player evaded perfectly. */
  perfects: number;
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
  /** While this is above 0, it is off balance and cannot act. */
  offBalanceLeft: number;
  /** While this is above 0, it cannot be put off balance so easily. */
  steadyLeft: number;
  /** True after it lost its sensors. */
  blinded: boolean;
  /** Seconds until it can act again after it tore something off. */
  tearLeft: number;
  /** Seconds left of its last stand, or null if it is not in one. */
  lastStand: number | null;
  hadLastStand: boolean;
  /** Multiplies how fast its weapons charge. */
  haste: number;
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
  locked?: boolean;
  flurry?: Flurry;
  /** The component that it takes from the player. */
  steals?: Part;
}

/** The next attack that reaches the player. */
export interface Threat {
  target: Target;
  /** Seconds until the first and the last shot land. */
  first: number;
  last: number;
  evadable: boolean;
  /** The same for as long as it is the same attack. */
  key: object;
}

export type OffBalanceCause = "perfect" | "interrupt" | "fall" | "steam" | "trick";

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
      /** The enemy guarded this spot. */
      guarded: boolean;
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
  | { type: "trick"; side: Side; trick: ActiveTrick["id"] | "lockedShot" | "flurry" }
  | { type: "stolen"; side: Side; part: Part }
  | { type: "thrown"; side: Side; part: Part; damage: number }
  | { type: "choked" | "caught" | "rose"; side: Side }
  | { type: "emptied"; side: Side; part: Part }
  | { type: "perfect"; side: Side }
  | { type: "offBalance"; side: Side; seconds: number; cause: OffBalanceCause }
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
    offBalanceLeft: 0,
    steadyLeft: 0,
    blinded: false,
    tearLeft: 0,
    lastStand: null,
    hadLastStand: false,
    haste: spec.haste ?? 1,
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
  if (fighter.shutdown || fighter.ventLeft > 0 || fighter.offBalanceLeft > 0) {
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
    fighter.haste *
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
    !isOffBalance(fighter) &&
    fighter.ventLeft <= 0 &&
    fighter.tearLeft <= 0
  );
}

export function canEvade(fighter: Fighter): boolean {
  return (
    legsOf(fighter) !== undefined &&
    fighter.evadeCooldown <= 0 &&
    !isOffBalance(fighter)
  );
}

export function canVent(fighter: Fighter): boolean {
  return fighter.ventCooldown <= 0 && !isOffBalance(fighter) && fighter.heat > 0;
}

/** True if venting now would also hit the enemy with steam. */
export function canSteam(fighter: Fighter): boolean {
  const from = hasBoard(fighter, "steamValve") ? rules.hotAt : rules.steamAt;
  return canVent(fighter) && fighter.heat >= from;
}

/** True while a fighter cannot act or defend itself. */
export function isOffBalance(fighter: Fighter): boolean {
  return fighter.offBalanceLeft > 0 || fighter.shutdown;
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
    !isOffBalance(fighter) &&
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
  readonly tally = {
    perfects: 0,
    evades: 0,
    offBalances: 0,
    tears: 0,
    rushes: 0,
    steams: 0,
    lastStands: 0,
    survivals: 0,
    tricks: 0,
    answers: 0,
    /** Attacks that reached the player, evaded or not. */
    faced: 0,
    frameShots: 0,
    partShots: 0,
  };
  /** What the enemy does at the moment, apart from normal attacks. */
  trick: ActiveTrick | null = null;
  /** A component of the player that the enemy has now. */
  stolen: Part | null = null;
  private stolenFrom: number | null = null;
  /** The enemy aims its next attack faster. */
  hurry = false;
  private hasRisen = false;
  /** SI that the player's Tender drone has repaired. */
  private siRepaired = 0;
  private readonly guards: boolean;
  /** The spot that the player hit last, and how many attacks in a row hit it. */
  private lastHit: { target: Target; attacks: number } | null = null;
  /** The present attack, which can have several shots, and whether it hits a guard. */
  private lastAttack = { volley: -1, guarded: false };
  private readonly random: Random;
  /** The uids of components that came loose while the enemy was off balance. */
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
    this.guards = enemy.guards === true;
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
        evadable: shots[0]!.locked !== true,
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
          evadable: aim.locked !== true,
          key: aim,
        });
      }
    }
    const { trick } = this;
    const flight =
      trick === null
        ? undefined
        : { grab: 0, pour: trickRules.pourFlight, overload: trickRules.blastFlight }[trick.id as string];
    if (trick !== null && flight !== undefined) {
      const first = trick.secondsLeft + flight;
      threats.push({ target: trick.target ?? "frame", first, last: first, evadable: true, key: trick });
    }
    return threats.reduce<Threat | null>(
      (next, threat) => (next === null || threat.first < next.first ? threat : next),
      null,
    );
  }

  /** True if the enemy guards this spot, so that hits there do less damage. */
  isGuarded(target: Target): boolean {
    return (
      this.lastHit !== null &&
      this.lastHit.target === target &&
      this.lastHit.attacks >= rules.guardAfter
    );
  }

  /** Remembers what the player hits.  Returns true if the enemy guards against this shot. */
  private meetsGuard(volley: number, target: Target): boolean {
    if (!this.guards) {
      return false;
    }
    if (volley !== this.lastAttack.volley) {
      this.lastAttack = { volley, guarded: this.isGuarded(target) };
      const attacks = this.lastHit?.target === target ? this.lastHit.attacks + 1 : 1;
      this.lastHit = { target, attacks };
    }
    // Off balance, it cannot guard, but it still remembers where it was hit.
    return this.lastAttack.guarded && !isOffBalance(this.enemy);
  }

  /** True if an evade that starts now lasts until the whole attack is over. */
  isSafeToEvade(threat: Threat): boolean {
    const lasts = legsOf(this.player)?.evadeSeconds ?? 0;
    return threat.evadable && threat.last <= lasts - rules.evadeMargin;
  }

  /** Moves the fight forward.  Does nothing once the fight is over. */
  step(seconds: number): void {
    if (this.winner !== null) {
      return;
    }
    this.time += seconds;
    this.stepFighter("player", seconds);
    this.stepFighter("enemy", seconds);
    this.stepTrick(seconds);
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
    const { locked, flurry } = weapon.aim ?? {};
    const factor =
      (hasBoard(fighter, "hotBarrels") && fighter.heat > rules.hotAt ? rules.hotBarrelsDamage : 1) *
      (side === "player" && weapon.part !== null && isFresh(weapon.part) ? freshDamage : 1) *
      (locked === true ? trickRules.lockedDamage : 1) *
      (flurry !== undefined ? trickRules.flurryDamage : 1);
    if (side === "player") {
      this.tally[target === "frame" ? "frameShots" : "partShots"] += 1;
    } else {
      this.tally.faced += 1;
    }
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
        factor,
        locked,
        flurry,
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
    this.addHeat(side, shotHeat(fighter, weapon) * (flurry === undefined ? 1 : trickRules.flurryHeat));
    this.useHeldShot(side, weapon);
  }

  /** The enemy takes aim in a way that the player cannot evade. */
  lockOn(weapon: Weapon, target: Target, seconds: number): void {
    weapon.charge = 1;
    this.aim("enemy", weapon, target, seconds * trickRules.lockedAim);
    weapon.aim!.locked = true;
    this.announce("lockedShot");
  }

  /** The enemy attacks several times in a row. */
  startFlurry(weapon: Weapon, target: Target, seconds: number): void {
    weapon.charge = 1;
    this.aim("enemy", weapon, target, seconds);
    weapon.aim!.flurry = { left: trickRules.flurryAttacks, perfects: 0 };
    // The player needs a chance to evade the first attack too.
    this.player.evadeCooldown = Math.min(this.player.evadeCooldown, seconds / 2);
    this.announce("flurry");
  }

  private announce(trick: ActiveTrick["id"] | "lockedShot" | "flurry"): void {
    this.tally.tricks += 1;
    this.events.push({ type: "trick", side: "enemy", trick });
  }

  startTrick(id: ActiveTrick["id"], seconds: number, strikesLeft = 0): void {
    for (const weapon of this.enemy.weapons) {
      weapon.aim = null;
    }
    this.enemy.ventLeft = 0;
    this.trick = { id, secondsLeft: seconds, totalSeconds: seconds, target: null, strikesLeft };
    if (id === "grab") {
      this.trick.target = this.mostValuable();
    }
    this.announce(id);
  }

  /** The weapon that a grab goes for. */
  private mostValuable(): Part | null {
    return (
      this.player.parts
        .filter((part) => isWorking(part) && modelOf(part).kind === "weapon")
        .sort((a, b) => modelOf(b).scrap - modelOf(a).scrap)[0] ?? null
    );
  }

  private stepTrick(seconds: number): void {
    const { trick, enemy } = this;
    if (trick === null) {
      return;
    }
    trick.secondsLeft -= seconds;
    if (trick.id === "grab" && trick.target !== null && !isValidTarget(this.player, trick.target)) {
      trick.target = this.mostValuable();
    }
    if (trick.secondsLeft > 0) {
      return;
    }
    if (trick.id === "storm") {
      this.strikeHotter();
      trick.strikesLeft -= 1;
      trick.secondsLeft = trickRules.stormGap;
      trick.totalSeconds = trickRules.stormGap;
      if (trick.strikesLeft <= 0) {
        this.trick = null;
      }
      return;
    }
    this.trick = null;
    switch (trick.id) {
      case "grab":
        this.attack(trick, trick.target === null ? shove : grabbing, 0);
        break;
      case "pour":
        this.attack(trick, slag, trickRules.pourFlight);
        break;
      case "overload":
        this.attack(trick, blast, trickRules.blastFlight);
        this.trick = {
          ...trick,
          id: "blast",
          secondsLeft: trickRules.blastFlight + 0.05,
          totalSeconds: trickRules.blastFlight + 0.05,
        };
        break;
      case "blast":
        for (const part of enemy.parts) {
          part.durability /= 2;
        }
        enemy.si = 0;
        break;
      case "playDead":
        this.hurry = true;
        for (const weapon of enemy.weapons) {
          weapon.charge = canUse(enemy, weapon) ? 1 : weapon.charge;
        }
        break;
      case "fallen":
        this.rise();
        break;
    }
  }

  /** An attack that does not come from a component. */
  private attack(trick: ActiveTrick, weapon: WeaponModel, flight: number): void {
    this.volley += 1;
    this.tally.faced += 1;
    this.threatKeys.set(this.volley, trick);
    this.shots.push({
      side: "enemy",
      weapon,
      target: "frame",
      secondsLeft: flight,
      volley: this.volley,
      source: null,
      factor: 1,
      steals: trick.target ?? undefined,
    });
  }

  private strikeHotter(): void {
    if (this.player.heat >= this.enemy.heat) {
      this.strikeWithLightning("player", trickRules.stormDamage);
      return;
    }
    this.enemy.shield = 0;
    this.strikeWithLightning("enemy", 0);
    this.tally.answers += 1;
    this.unbalance(rules.offBalanceAfterSteam, "trick", true);
  }

  /** The player found the answer to a trick. */
  private answer(): void {
    this.trick = null;
    this.tally.answers += 1;
  }

  /** The enemy takes a weapon and uses it. */
  private steal(part: Part): void {
    const { player, enemy } = this;
    if (!isValidTarget(player, part)) {
      return;
    }
    if (player.swap?.outgoing === part) {
      player.swap = null;
    }
    player.parts = player.parts.filter((p) => p !== part);
    player.weapons = player.weapons.filter((w) => w.part !== part);
    player.stuns.delete(part.uid);
    this.stolenFrom = part.slot;
    part.slot = stolenSlot;
    enemy.parts.push(part);
    enemy.weapons.push({ ...createWeapon(part), charge: 0.5 });
    this.stolen = part;
    this.events.push({ type: "stolen", side: "player", part });
  }

  /** True while the enemy lies on the ground, but will get up again. */
  get isDown(): boolean {
    return this.trick?.id === "fallen";
  }

  private fall(): void {
    const { enemy } = this;
    this.hasRisen = true;
    this.startTrick("fallen", trickRules.fallenSeconds);
    enemy.heat = 0;
    enemy.shutdown = false;
    enemy.offBalanceLeft = 0;
    enemy.evadeLeft = 0;
    this.shots = [];
  }

  private rise(): void {
    const { enemy } = this;
    enemy.si = enemy.maxSi * trickRules.riseSi;
    enemy.haste *= trickRules.riseCharge;
    enemy.steadyLeft = 0;
    for (const weapon of enemy.weapons) {
      weapon.charge = canUse(enemy, weapon) ? 1 : weapon.charge;
    }
    this.events.push({ type: "rose", side: "enemy" });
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

  /** True if a component would come off an enemy that is off balance with one pull. */
  isLoose(part: Part): boolean {
    return (
      isValidTarget(this.enemy, part) &&
      (partCondition(part) <= rules.looseAt || this.loosened.has(part.uid))
    );
  }

  /** True if the player can tear this off now.  For the frame, that ends the fight. */
  canTear(target: Target): boolean {
    const { player, enemy } = this;
    if (this.winner !== null || this.isDown || player.shutdown || player.tearLeft > 0) {
      return false;
    }
    const overloaded =
      this.trick?.id === "overload" && target !== "frame" && modelOf(target).kind === "generator";
    if (!isOffBalance(enemy) && !overloaded) {
      return false;
    }
    if (target === "frame") {
      return enemy.si <= enemy.maxSi * rules.finishAt;
    }
    const magnet = hasBoard(player, "magnet") && modelOf(target).kind === "weapon";
    return this.isLoose(target) || target === this.stolen || (magnet && isValidTarget(enemy, target));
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
    if (this.trick?.id === "overload" && model.kind === "generator") {
      this.throwBack(part);
      return;
    }
    const own = part === this.stolen;
    if (own) {
      this.stolen = null;
    } else {
      makeFresh(part);
    }

    let fate: TornFate = "kept";
    if (this.fit(part, own)) {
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

  /** An overloaded generator goes back to its owner. */
  private throwBack(part: Part): void {
    this.answer();
    const damage = this.hurtEnemy(trickRules.thrownDamage);
    this.events.push({ type: "thrown", side: "enemy", part, damage });
    this.lostPart(part);
  }

  private hurtEnemy(damage: number): number {
    if (this.isDown) {
      return 0;
    }
    const siDamage = damage - this.hitShield("enemy", damage, false);
    this.enemy.si = Math.max(0, this.enemy.si - siDamage);
    return siDamage;
  }

  /** Damage to the frame of the enemy that a board does, not a shot. */
  private strike(damage: number, board: BoardId): void {
    this.events.push({ type: "board", side: "enemy", board, damage: this.hurtEnemy(damage) });
  }

  /** True if the player has the power for one more component. */
  private hasPowerFor(part: Part): boolean {
    const { parts, swap } = this.player;
    // Count a swap as if it was done, and a stolen weapon as if it was back.
    const later = [swap?.incoming, this.stolen, part].filter((p) => p !== undefined && p !== null);
    return fitsPower([...parts.filter((p) => isWorking(p) && p !== swap?.outgoing), ...later]);
  }

  /**
   * Fits a component into a slot of the player that is empty or destroyed.  The
   * player's own weapon goes back to its slot, and had its power already.
   */
  private fit(part: Part, own = false): boolean {
    const { player } = this;
    const { kind } = modelOf(part);
    if (player.swap !== null && modelOf(player.swap.incoming).kind === kind) {
      return false;
    }
    const same = player.parts.filter((p) => modelOf(p).kind === kind);
    const working = same.filter(isWorking);
    const room =
      kind === "weapon"
        ? (player.weaponSlots ?? 2)
        : kind === "module"
          ? (player.moduleSlots ?? 1)
          : 1;
    if (working.length >= room || !(own || this.hasPowerFor(part))) {
      return false;
    }
    if (same.length >= room) {
      const broken = same.find((p) => !isWorking(p));
      player.parts = player.parts.filter((p) => p !== broken);
      player.weapons = player.weapons.filter((w) => w.part === null || w.part !== broken);
    }
    const before = own ? this.stolenFrom : null;
    const isFree = before !== null && !player.parts.some((p) => modelOf(p).kind === kind && p.slot === before);
    part.slot = isFree ? before : freeSlot(player.parts, kind);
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
        this.unbalance(rules.offBalanceAfterFall, "fall", true);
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
  private unbalance(seconds: number, cause: OffBalanceCause, always = false): void {
    const { enemy } = this;
    if (enemy.si <= 0 || this.isDown || (!always && enemy.steadyLeft > 0 && enemy.offBalanceLeft <= 0)) {
      return;
    }
    for (const weapon of enemy.weapons) {
      weapon.aim = null;
    }
    enemy.evadeLeft = 0;
    if (this.trick !== null && ["grab", "pour", "playDead"].includes(this.trick.id)) {
      this.answer();
    }
    if (enemy.offBalanceLeft <= 0 && hasBoard(this.player, "stormCaller")) {
      this.strike(rules.stormCallerDamage, "stormCaller");
    }
    enemy.offBalanceLeft = Math.max(enemy.offBalanceLeft, seconds);
    this.tally.offBalances += 1;
    this.events.push({ type: "offBalance", side: "enemy", seconds, cause });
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
      this.unbalance(rules.offBalanceAfterSteam, "steam", true);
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
    if (fighter.offBalanceLeft > 0) {
      fighter.offBalanceLeft = Math.max(0, fighter.offBalanceLeft - seconds);
      if (fighter.offBalanceLeft <= 0) {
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
    // Not in the last stand, and not without end, or waiting would be free.
    const left = side === "player" ? rules.mostSiRepair - this.siRepaired : Infinity;
    if (repair > 0 && left > 0 && fighter.si > 0 && fighter.si < fighter.maxSi) {
      const amount = Math.min(repair * seconds, left, fighter.maxSi - fighter.si);
      fighter.si += amount;
      this.siRepaired += side === "player" ? amount : 0;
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
          const { target, flurry } = weapon.aim;
          this.fire(side, weapon, target);
          if (flurry !== undefined && flurry.left > 1 && !fighter.shutdown) {
            const gap = trickRules.flurryGap;
            weapon.charge = 1;
            weapon.aim = {
              target,
              secondsLeft: gap,
              totalSeconds: gap,
              flurry: { left: flurry.left - 1, perfects: flurry.perfects },
            };
          }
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
    if (side === "enemy" && this.trick?.id === "pour") {
      return; // It is full of molten metal.
    }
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
    if (this.conditions.lightningEvery <= 0 || this.trick?.id === "storm" || this.isDown) {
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
      this.strikeWithLightning(side, lightningDamage);
    }
  }

  private strikeWithLightning(side: Side, fullDamage: number): void {
    const fighter = this[side];
    const damage = fullDamage * shockFactor(fighter);
    const siDamage = damage - this.hitShield(side, damage, true);
    fighter.si = Math.max(0, fighter.si - siDamage);
    this.events.push({ type: "lightning", side, damage: siDamage });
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
      if (side === "enemy" && this.trick?.id === "grab") {
        this.answer();
      }
      if (side === "enemy" && this.trick?.id === "pour") {
        this.answer();
        this.hurtEnemy(trickRules.chokeDamage);
        this.events.push({ type: "choked", side });
      }
      if (hasBoard(fighter, "slagHeart")) {
        this.strike(rules.slagHeartDamage, "slagHeart");
        this.unbalance(rules.slagHeartOffBalance, "steam", true);
      }
    }
  }

  private land(shot: Shot): void {
    const { side, weapon } = shot;
    const defenderSide = otherSide(side);
    const defender = this[defenderSide];
    if (side === "player" && this.isDown) {
      return;
    }
    // The component may have failed while the shot was in the air.
    let target = isValidTarget(defender, shot.target) ? shot.target : "frame";

    const reason = shot.locked === true ? null : this.missReason(side, weapon, target);
    if (reason !== null) {
      this.events.push({ type: "missed", side, weapon, target, reason });
      if (reason === "evaded") {
        this.judgeEvade(defenderSide, shot);
      }
      return;
    }

    const aimedAt = target;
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
    } else if (defender.offBalanceLeft > 0 && target === "frame") {
      factor *= rules.offBalanceDamageTaken;
    }
    if (side === "enemy" && weapon.id === punch.id) {
      const armed = this.enemy.parts.some((p) => isWorking(p) && modelOf(p).kind === "weapon");
      factor *= armed ? rules.enemyPunchFactor : rules.disarmedPunchFactor;
    }
    const guarded = side === "player" && this.meetsGuard(shot.volley, aimedAt);
    if (guarded) {
      factor *= rules.guardedDamage;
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
      guarded,
    });
    if (through > 0) {
      this.applyEffects(defenderSide, weapon, target, through);
    }
    if (shot.steals !== undefined) {
      this.steal(shot.steals);
    }
    if (side === "player" && this.trick?.id === "playDead") {
      this.events.push({ type: "caught", side: "enemy" });
      this.unbalance(trickRules.offBalanceAfterTrick, "trick", true);
    } else if (side === "player" && this.trick?.id === "pour" && target === "frame") {
      this.addHeat("enemy", siDamage * trickRules.pourHeat);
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
    if (shot.flurry !== undefined) {
      fighter.evadeCooldown = Math.min(fighter.evadeCooldown, trickRules.flurryEvadeCooldown);
    }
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
    this.unbalanceAfterEvade(shot);
  }

  /** In a flurry, only the last attack puts the enemy off balance, for longer if all were perfect. */
  private unbalanceAfterEvade({ flurry, weapon }: Shot): void {
    if (flurry === undefined) {
      this.unbalance(rules.offBalanceAfterPerfect, "perfect");
      return;
    }
    flurry.perfects += 1;
    const next = this.enemy.weapons.find((w) => w.model === weapon && w.aim?.flurry !== undefined);
    if (next?.aim?.flurry !== undefined) {
      next.aim.flurry.perfects = flurry.perfects;
    } else if (flurry.left <= 1) {
      const all = flurry.perfects >= trickRules.flurryAttacks;
      if (all) {
        this.tally.answers += 1;
      }
      this.unbalance(all ? trickRules.offBalanceAfterFlurry : rules.offBalanceAfterPerfect, "perfect", all);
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
    // An enemy that locks on or plays a trick holds still.
    const still =
      isOffBalance(defender) ||
      (side === "player" && (this.trick !== null || defender.weapons.some((w) => w.aim?.locked === true)));
    const dodge = still ? 0 : (legsOf(defender)?.dodge ?? 0);
    if (this.random() < dodge * (weapon.precise === true ? 0.5 : 1)) {
      return "dodged";
    }
    if (
      target !== "frame" &&
      weapon.tears !== true &&
      weapon.needsNoSensors !== true &&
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
      const torn =
        side === "enemy" &&
        weapon.tears === true &&
        (damage >= target.durability - 0.001 || target === this.stolen);
      const wasOffBalance =
        isOffBalance(fighter) ||
        (this.trick?.id === "overload" && modelOf(target).kind === "generator");
      this.knockBack(side, target);
      if (torn) {
        this.takePart(target);
      } else {
        this.damagePart(side, target, damage);
        if (side === "enemy" && wasOffBalance) {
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
      const { locked } = weapon.aim;
      weapon.aim = null;
      weapon.charge = 0.45;
      this.events.push({ type: "interrupted", side, weapon });
      if (side === "enemy") {
        if (hasBoard(this.player, "backfire")) {
          this.strike(weapon.model.frameDamage * weapon.model.shots, "backfire");
        }
        if (locked === true) {
          this.tally.answers += 1;
          this.unbalance(trickRules.offBalanceAfterLocked, "trick", true);
        } else {
          this.unbalance(rules.offBalanceAfterInterrupt, "interrupt");
        }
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
      if (part === this.stolen) {
        this.stolen = null;
      }
      this.lostPart(part);
      if (this.trick?.id === "overload" && modelOf(part).kind === "generator") {
        this.answer();
        this.unbalance(trickRules.offBalanceAfterTrick, "trick", true);
      }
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
    if (this.isDown) {
      // Nobody loses against an enemy that lies on the ground.
      player.si = Math.max(player.si, 1);
      return;
    }
    if (enemy.si <= 0) {
      if (player.si <= 0) {
        this.survive();
      }
      if (enemy.getsUp === true && !this.hasRisen) {
        this.fall();
        return;
      }
      this.takeBack();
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

  /** The winner gets a stolen weapon back. */
  private takeBack(): void {
    const { stolen, enemy } = this;
    if (stolen === null) {
      return;
    }
    this.stolen = null;
    enemy.parts = enemy.parts.filter((part) => part !== stolen);
    if (!this.fit(stolen, true)) {
      this.haul.push(stolen);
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

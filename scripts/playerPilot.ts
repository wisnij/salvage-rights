// Decides what a simulated player does in a fight.  It only uses what a person could see
// on the screen, or remember.

import { findDifficulty } from "../src/rules/difficulty.ts";
import {
  armorOf,
  canEvade,
  canFire,
  canRush,
  canSteam,
  canVent,
  flightTime,
  isOffBalance,
  legsOf,
  rules,
  rushHeat,
  sensorsOf,
  shotHeat,
  type Fight,
  type Fighter,
  type Random,
  type Target,
  type Weapon,
} from "../src/rules/fight.ts";
import {
  freshDamage,
  isFresh,
  isWorking,
  modelOf,
  type Part,
  type PartKind,
  type WeaponModel,
} from "../src/rules/parts.ts";
import { planEquip, type FightOption, type Run } from "../src/rules/run.ts";
import { worth } from "./betweenFights.ts";
import { type Lesson, type Person, ringLead } from "./people.ts";

/** What the hint before a fight says to break, for the enemies where it names a component. */
const hintedKinds: Partial<Record<string, PartKind>> = { gnaw: "weapon", skitter: "legs", forgemaster: "radiator" };
/** The tricks whose answer the notice in the fight gives. */
const hintedTricks: Lesson[] = ["lockedShot", "overload", "pour"];

/** From here, the Vent button is lit. */
const ventLitAt = 70;
/** People who read the heat warnings stop here, and those who want steam go further. */
const carefulHeat = 82;
const steamHeat = 97;
/** The extra time to react during another choice, and to tap a weapon first, in seconds. */
const dividedAttention = 0.17;
const extraTap = 0.25;
/**
 * People who hold their fire fire anyway after this long, in seconds.  After an evaded attack,
 * they fire for a moment, even if the enemy kept its balance.
 */
const patience = 7;
const afterEvade = 2;
/** People who are too late still tap Evade for this long after the hit, in seconds.  (Measured.) */
const lateTap = 0.35;
/** The game runs slowly after a perfect evade, which gives a person this much more time. */
const slowMotion = 0.3;

const frameDamage = (model: WeaponModel): number => model.frameDamage * model.shots;
const partDamage = (model: WeaponModel): number => model.partDamage * model.shots;

/** A person's plan for one attack by the enemy. */
interface Answer {
  noticedAt: number;
  /** When they tap Evade, once they know. */
  tapAt: number | null;
  /** True if they have tapped already, or let it hit. */
  done: boolean;
  /** When someone who follows the ring taps, in seconds before the hit.  Below 0 is too late. */
  ringTap: number;
  /** When they last saw the attack coming, and when it hits. */
  seenAt: number;
  hitAt: number;
}

interface Shot {
  weapon: Weapon;
  target: Target;
}

export class PlayerPilot {
  private readonly fight: Fight;
  private readonly person: Person;
  private readonly run: Run;
  private readonly option: FightOption;
  private readonly random: Random;
  private readonly hints: boolean;
  private readonly steadySeconds: number;
  /** The components that the enemy had at the start. */
  private readonly body: Part[];

  /** A person does one thing at a time. */
  private busyUntil: number;
  /** Charged weapons in the order that they became ready, as in the game, and when that was noticed. */
  private ready = new Map<Weapon, number>();
  private answers = new Map<object, Answer>();
  private lastOffBalance = -Infinity;
  /** When the last attack that the person evaded was over. */
  private evadedAt = -Infinity;
  /** When the person sees that the enemy is off balance, or null if it is not. */
  private sawOffBalance: number | null = null;
  private seesTear = true;
  private trick: { key: object; from: number; isKnown: boolean } | null = null;
  private ventAt: number | null = null;
  private idleSince: number | null = null;
  /** True right after a shot that leaves enough heat for steam. */
  private steamNext = false;

  constructor(fight: Fight, person: Person, run: Run, option: FightOption, random: Random) {
    this.fight = fight;
    this.person = person;
    this.run = run;
    this.option = option;
    this.random = random;
    const { hints, steadySeconds } = findDifficulty(run.difficulty);
    this.hints = hints && this.knows("followHints");
    this.steadySeconds = steadySeconds;
    this.body = [...fight.enemy.parts];
    this.busyUntil = 1 + this.choiceTime();
  }

  /** Call this after each step of the fight. */
  step(): void {
    const { fight } = this;
    this.look();
    if (fight.winner !== null) {
      return;
    }
    this.considerEvading();
    if (this.isBusy || fight.player.shutdown || this.person.plan === "evade") {
      return;
    }
    // The first of these that does something takes the time.
    void (
      this.answerTrick() ||
      this.useOffBalance() ||
      this.considerVenting() ||
      this.considerSwapping() ||
      this.considerFiring() ||
      this.considerRushing()
    );
  }

  // The person

  /** True for a plan that decides what to shoot at, whatever happens. */
  private get hasFixedTarget(): boolean {
    const { plan } = this.person;
    return plan === "frame" || plan === "weapons" || plan === "interrupt";
  }

  private knows(lesson: Lesson): boolean {
    return this.person.knows.has(lesson);
  }

  /** A random number from the standard normal distribution. */
  private normal(): number {
    return Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random());
  }

  /** People are sometimes much slower than usual, but never much faster. */
  private time(median: number): number {
    const { hands } = this.person;
    const { player } = this.fight;
    return median * Math.exp(hands.spread * this.normal()) * (player.si < player.maxSi * 0.4 ? hands.panic : 1);
  }

  private choiceTime(): number {
    return this.time(this.person.hands.choice);
  }

  private signalTime(): number {
    return this.time(this.person.hands.signal);
  }

  private get isBusy(): boolean {
    return this.fight.time < this.busyUntil;
  }

  private spend(seconds = this.choiceTime()): true {
    this.busyUntil = this.fight.time + seconds;
    return true;
  }

  // What they see

  private look(): void {
    const { fight, random } = this;
    const { player, enemy } = fight;
    for (const event of fight.takeEvents()) {
      if (event.type === "offBalance") {
        const sooner = event.cause === "perfect" ? slowMotion : 0;
        this.sawOffBalance ??= fight.time + Math.max(0.05, this.signalTime() - sooner);
        this.seesTear = random() >= this.person.hands.missesTear;
      }
    }
    if (enemy.offBalanceLeft > 0) {
      this.lastOffBalance = fight.time;
    } else {
      this.sawOffBalance = null;
    }
    for (const weapon of player.weapons) {
      if (canFire(player, weapon) && !this.ready.has(weapon)) {
        this.ready.set(weapon, fight.time + this.signalTime() * 0.7);
      }
    }
    for (const weapon of this.ready.keys()) {
      if (!player.weapons.includes(weapon)) {
        this.ready.delete(weapon);
      }
    }
  }

  /** Weapons that the person knows are ready.  The first one is the default. */
  private readyWeapons(): Weapon[] {
    const { fight } = this;
    return [...this.ready]
      .filter(([weapon, seenAt]) => canFire(fight.player, weapon) && fight.time >= seenAt)
      .map(([weapon]) => weapon);
  }

  private enemyGuns(): Weapon[] {
    return this.fight.enemy.weapons.filter((w) => w.part !== null && isWorking(w.part));
  }

  private biggestGun(): Part | undefined {
    const [gun] = this.enemyGuns().sort((a, b) => frameDamage(b.model) - frameDamage(a.model));
    return gun?.part ?? undefined;
  }

  /** True if the enemy was not off balance lately, so a perfect evade should work again. */
  private expectsOffBalance(): boolean {
    return this.fight.time - this.lastOffBalance >= this.steadySeconds;
  }

  private canAim(weapon: Weapon): boolean {
    const { tears, needsNoSensors } = weapon.model;
    const isReliable = sensorsOf(this.fight.player) !== undefined || tears === true || needsNoSensors === true;
    return isReliable || !this.knows("sensorsMatter");
  }

  private heatAfter(weapon: Weapon): number {
    return this.fight.player.heat + shotHeat(this.fight.player, weapon);
  }

  private heatAfterRush(weapon: Weapon): number {
    return this.heatAfter(weapon) + rushHeat(this.fight.player, weapon);
  }

  /** Roughly what a hit will do, for people who know how armor and damage types work. */
  private estimate({ model, part }: Weapon, target: Target): number {
    const { fight } = this;
    const { enemy } = fight;
    const isOff = isOffBalance(enemy);
    const factor =
      typeFactor(enemy, model) *
      (part !== null && isFresh(part) ? freshDamage : 1) *
      (isOff && target === "frame" ? rules.offBalanceDamageTaken : 1) *
      (!isOff && fight.isGuarded(target) ? rules.guardedDamage : 1);
    const full = (target === "frame" ? model.frameDamage : model.partDamage) * factor;
    const armor = model.ignoresArmor === true ? 0 : armorOf(enemy);
    return model.shots * Math.max(Math.min(1, full), full - armor);
  }

  private strongest(weapons: Weapon[]): Weapon | undefined {
    return [...weapons].sort((a, b) => this.estimate(b, "frame") - this.estimate(a, "frame"))[0];
  }

  // Evading

  private considerEvading(): void {
    const { fight } = this;
    const { player } = fight;
    const { cue, hands } = this.person;
    const threat = fight.threat();
    this.tapLate(threat?.key);
    if (threat === null) {
      return;
    }
    let answer = this.answers.get(threat.key);
    if (answer === undefined) {
      const isMissed = this.isBusy && this.random() < hands.missesThreat;
      answer = {
        noticedAt: isMissed ? Infinity : Math.max(fight.time, this.busyUntil) + this.signalTime() * 0.6,
        tapAt: null,
        done: this.letsHit(threat.key),
        ringTap: ringLead + hands.ringError * this.normal(),
        seenAt: 0,
        hitAt: 0,
      };
      this.answers.set(threat.key, answer);
    }
    answer.seenAt = fight.time;
    answer.hitAt = fight.time + threat.first;
    if (answer.done || !threat.evadable || fight.time < answer.noticedAt) {
      return;
    }
    if (answer.tapAt === null) {
      const perfect = player.perfectSeconds ?? rules.perfectSeconds;
      const attention = this.isBusy ? dividedAttention : 0;
      if (cue === "notice") {
        answer.tapAt = fight.time + this.choiceTime();
      } else if (cue === "yellow" ? fight.isSafeToEvade(threat) : cue === "white" && threat.first <= perfect) {
        answer.tapAt = fight.time + attention + this.signalTime();
      } else if (cue === "ring" && threat.first <= answer.ringTap) {
        answer.tapAt = fight.time;
      }
    }
    // The rules decide whether this was too early.
    if (answer.tapAt !== null && fight.time >= answer.tapAt && canEvade(player)) {
      answer.done = true;
      fight.evade("player");
      this.evadedAt = fight.time + threat.last;
    }
  }

  /** Taps Evade for an attack that has just hit.  This wastes the evade. */
  private tapLate(nextThreat: object | undefined): void {
    const { fight } = this;
    for (const [key, answer] of this.answers) {
      // More shots of the same attack may still come.
      if (answer.done || answer.hitAt > fight.time || key === nextThreat) {
        continue;
      }
      const tapAt = this.person.cue === "ring" ? answer.hitAt - answer.ringTap : answer.tapAt;
      const isTooLate = tapAt === null || tapAt > answer.hitAt + lateTap;
      // An attack that was stopped is not there at the end.
      const wasStopped = answer.hitAt - answer.seenAt > 0.1;
      if (isTooLate || wasStopped || answer.noticedAt > answer.hitAt) {
        answer.done = true;
      } else if (fight.time >= tapAt) {
        answer.done = true;
        if (canEvade(fight.player)) {
          fight.evade("player");
          this.evadedAt = fight.time;
        }
      }
    }
  }

  /** True if the person saves the evade, because a heavier attack is next. */
  private letsHit(key: object): boolean {
    if (!this.knows("saveEvade") || this.expectsOffBalance()) {
      return false;
    }
    const aiming = this.fight.enemy.weapons.find((w) => w.aim === key);
    const isLight = aiming !== undefined && frameDamage(aiming.model) < 10 && aiming.aim?.flurry === undefined;
    return isLight && this.enemyGuns().some((w) => w !== aiming && frameDamage(w.model) >= 14 && w.charge > 0.6);
  }

  // Tricks

  /** Returns true if the person is busy with the trick. */
  private answerTrick(): boolean {
    const { fight } = this;
    const locked = fight.enemy.weapons.find((w) => w.aim?.locked === true);
    const key = locked?.aim ?? fight.trick;
    if (key === null || this.hasFixedTarget) {
      return false;
    }
    if (key !== this.trick?.key) {
      const lesson = (locked === undefined ? fight.trick?.id : "lockedShot") as Lesson;
      const isLearned = this.knows(lesson);
      this.trick = {
        key,
        // It takes longer to read the hint.
        from: fight.time + this.time(isLearned ? this.person.hands.signal : 1.2),
        isKnown: isLearned || (this.hints && hintedTricks.includes(lesson)),
      };
    }
    if (fight.time < this.trick.from) {
      return false;
    }
    const { isKnown } = this.trick;
    if (locked !== undefined) {
      return isKnown && this.stopLockedShot(locked);
    }
    switch (fight.trick?.id) {
      case "overload":
        return isKnown && this.throwGenerator();
      case "playDead":
        // Otherwise it looks defeated, so there is nothing to shoot at.
        return !isKnown;
      case "pour": {
        const [weapon] = this.readyWeapons();
        return isKnown && weapon !== undefined && this.shoot({ weapon, target: "frame" });
      }
      case "storm":
        if (!isKnown || fight.player.heat < fight.enemy.heat - 5) {
          return false;
        }
        this.vent();
        return true; // It does not heat up any more.
      case "fallen":
        if (this.knows("planVents") && fight.player.heat > 25) {
          this.vent();
        }
        return true;
      default:
        return false;
    }
  }

  private stopLockedShot(locked: Weapon): boolean {
    const { player } = this.fight;
    if (locked.part === null) {
      return false;
    }
    if (this.knows("steam") && canSteam(player)) {
      return this.vent();
    }
    let weapons = this.readyWeapons().filter((w) => this.canAim(w));
    if (this.knows("matchWeapon")) {
      // The smallest one that arrives in time is enough.
      const left = locked.aim?.secondsLeft ?? 0;
      weapons = weapons
        .filter((w) => flightTime(w.model) < left)
        .sort((a, b) => frameDamage(a.model) - frameDamage(b.model));
    }
    const [weapon] = weapons;
    if (weapon !== undefined) {
      return this.shoot({ weapon, target: locked.part });
    }
    const next = player.weapons.find((w) => this.canAim(w) && this.heatAfterRush(w) < steamHeat && canRush(player, w));
    return this.person.rushHabit === "purpose" && next !== undefined && this.rush(next);
  }

  /** Hits an overloaded generator, and then throws it back. */
  private throwGenerator(): boolean {
    const { fight } = this;
    const generator = fight.enemy.parts.find((p) => isWorking(p) && modelOf(p).kind === "generator");
    if (generator === undefined) {
      return false;
    }
    if (fight.tear(generator)) {
      return this.spend();
    }
    const weapons = this.readyWeapons();
    if (this.knows("matchWeapon")) {
      // A heavy hit would destroy it.
      weapons.sort((a, b) => partDamage(a.model) - partDamage(b.model));
    }
    const [weapon] = weapons;
    return weapon !== undefined && this.shoot({ weapon, target: generator });
  }

  // While the enemy is off balance

  private useOffBalance(): boolean {
    const { fight, person } = this;
    const { enemy } = fight;
    const isSeen = this.sawOffBalance !== null && fight.time >= this.sawOffBalance;
    if (!isSeen || !isOffBalance(enemy) || person.plan === "frame") {
      return false;
    }
    if (fight.tear("frame")) {
      return true;
    }
    const loose = enemy.parts.filter((part) => fight.canTear(part));
    if (this.knows("useOffBalance") && !this.hasFixedTarget) {
      return this.spendOffBalance(loose);
    }
    if (loose.length === 0 || !this.seesTear) {
      return false;
    }
    const value = (part: Part) => worth(part, person.level, this.run.area);
    const [best] = loose.sort((a, b) => value(b) - value(a));
    const gun = loose.find((part) => modelOf(part).kind === "weapon");
    return this.tear((person.level === "novice" ? gun : undefined) ?? best!);
  }

  /** First loosens what it wants, then fires everything, and then tears. */
  private spendOffBalance(loose: Part[]): boolean {
    const { player, enemy } = this.fight;
    const left = enemy.offBalanceLeft;
    const weapons = this.readyWeapons();
    const wanted = this.goal();
    if (loose.length === 0 && wanted !== "frame") {
      const [quick] = weapons
        .filter((w) => this.canAim(w) && flightTime(w.model) + this.person.hands.choice + 0.2 < left)
        .filter((w) => flightTime(w.model) <= 0.32 && this.estimate(w, wanted) < wanted.durability)
        .sort((a, b) => frameDamage(a.model) - frameDamage(b.model));
      if (quick !== undefined) {
        return this.shoot({ weapon: quick, target: wanted });
      }
    }
    const heavy = this.strongest(
      weapons.filter((w) => flightTime(w.model) < left && this.heatAfter(w) < steamHeat),
    );
    if (heavy !== undefined && (loose.length === 0 || left >= 0.8)) {
      return this.shoot({ weapon: heavy, target: "frame" });
    }
    const need = (part: Part): number => {
      const model = modelOf(part);
      switch (model.kind) {
        case "weapon":
          return 2 * frameDamage(model);
        case "generator":
          return 12 * player.weapons.filter((w) => w.charge < 0.5).length;
        case "radiator":
          return 0.5 * player.heat;
        case "legs":
          return 18;
        case "module":
          return player.si < player.maxSi - rules.tornModuleSi ? 20 : 8;
        case "sensors":
          return 5;
      }
    };
    const [best] = loose.sort((a, b) => need(b) - need(a));
    return best !== undefined && this.tear(best);
  }

  private tear(part: Part): boolean {
    return this.fight.tear(part) && this.spend();
  }

  // Heat

  private vent(): boolean {
    this.ventAt = null;
    return this.fight.vent("player") && this.spend();
  }

  private considerVenting(): boolean {
    const { fight } = this;
    const { player } = fight;
    const shotInAir = this.steamNext;
    this.steamNext = false;
    if (!canVent(player)) {
      return false;
    }
    if (this.knows("steam") && canSteam(player) && (shotInAir || !isOffBalance(fight.enemy))) {
      return this.vent();
    }
    if (this.knows("planVents")) {
      const isPause = player.weapons.every((w) => w.charge < 0.6) && fight.threat() === null;
      return player.heat > 60 && isPause && this.vent();
    }
    if (player.heat <= ventLitAt) {
      this.ventAt = null;
      return false;
    }
    // Some people do not look at their heat, and notice the button late.
    this.ventAt ??= fight.time + (this.knows("readHeat") ? this.signalTime() : 1 + 2 * this.random());
    return fight.time >= this.ventAt && this.vent();
  }

  // Spares

  private considerSwapping(): boolean {
    const { fight, run } = this;
    const { player } = fight;
    const broken = player.parts.find((p) => !isWorking(p));
    if (broken === undefined || player.swap !== null) {
      return false;
    }
    const spare = player.spares.find((s) => isWorking(s) && modelOf(s).kind === modelOf(broken).kind);
    if (spare === undefined || typeof planEquip({ ...run, parts: player.parts }, spare, broken) === "string") {
      return false;
    }
    fight.startSwap("player", spare, broken);
    return this.spend(0.3); // The fight waits while the person chooses.
  }

  // Firing

  /** What the person wants to hit, if nothing else is going on. */
  private goal(): Target {
    const { enemy } = this.fight;
    const gun = this.biggestGun() ?? "frame";
    if (this.person.plan === "frame" || this.person.plan === "weapons") {
      return this.person.plan === "frame" ? "frame" : gun;
    }
    if (this.knows("componentEffects")) {
      const lost = this.body.filter((p) => !isWorking(p) || !enemy.parts.includes(p)).length;
      const [useful] = enemy.parts
        .filter((p) => isWorking(p) && ["radiator", "legs", "generator"].includes(modelOf(p).kind))
        .sort((a, b) => a.durability - b.durability);
      return useful !== undefined && lost < 2 && enemy.si > enemy.maxSi * 0.2 ? useful : gun;
    }
    const hinted = this.hints ? hintedKinds[this.option.enemy] : undefined;
    const named = enemy.parts.find((p) => isWorking(p) && modelOf(p).kind === hinted);
    return named ?? (this.person.focus === "weapons" ? gun : "frame");
  }

  private shoot({ weapon, target }: Shot): true {
    const { fight } = this;
    const [first] = this.ready.keys();
    fight.fire("player", weapon, target);
    this.ready.delete(weapon);
    return this.spend(this.choiceTime() + (weapon === first ? 0 : extraTap));
  }

  private considerFiring(): boolean {
    const { fight, person } = this;
    const { player, enemy } = fight;
    const isLastStand = player.lastStand !== null;
    let weapons = this.readyWeapons();
    if (person.plan === "interrupt") {
      // It waits until the enemy aims, or is off balance.
      const aiming = this.enemyGuns().find((w) => w.aim !== null)?.part ?? null;
      const target = aiming ?? (isOffBalance(enemy) ? "frame" : null);
      const [weapon] = weapons;
      return target !== null && weapon !== undefined && this.shoot({ weapon, target });
    }
    if (isLastStand && this.knows("freeLastStand") && !this.hasFixedTarget) {
      return this.fireEverything(weapons);
    }
    if (this.knows("waitOutEvade") && enemy.evadeLeft > 0) {
      return false;
    }
    if (this.knows("readHeat") && !isLastStand) {
      const limit = this.knows("steam") ? steamHeat : carefulHeat;
      weapons = weapons.filter((w) => this.heatAfter(w) < limit || this.estimate(w, "frame") > enemy.si);
    }
    const threat = fight.threat();
    if (threat !== null && threat.evadable && canEvade(player) && !isOffBalance(enemy)) {
      // The ring needs all of the person's attention at the end.
      if (person.cue === "ring" && threat.first < 0.6) {
        return false;
      }
    }
    if (this.knows("holdFire") && this.isHolding(weapons)) {
      return false;
    }
    if (weapons.length === 0) {
      return false;
    }
    if (this.knows("matchWeapon") && !this.hasFixedTarget) {
      const shot = this.bestShot(weapons);
      this.shoot(shot);
      if (this.knows("steam") && player.heat >= rules.steamAt) {
        // It vents while the shot is still on its way.
        this.steamNext = true;
        this.spend(0.25);
      }
      return true;
    }
    return this.shoot(this.simpleShot(weapons));
  }

  /** True if the person waits for the next attack, to evade it and then fire everything. */
  private isHolding(weapons: Weapon[]): boolean {
    const { fight } = this;
    const { player, enemy } = fight;
    const sinceEvade = fight.time - this.evadedAt;
    const isMoment = isOffBalance(enemy) || (sinceEvade >= 0 && sinceEvade < afterEvade);
    const canWin = weapons.some((w) => this.estimate(w, "frame") >= enemy.si);
    const isTired = weapons.some((w) => fight.time - (this.ready.get(w) ?? fight.time) > patience);
    return !isMoment && !canWin && !isTired && legsOf(player) !== undefined && !this.hasFixedTarget;
  }

  /** Uses the last stand, where heat does not rise. */
  private fireEverything(weapons: Weapon[]): boolean {
    const { player } = this.fight;
    const weapon = this.strongest(weapons);
    if (weapon !== undefined) {
      return this.shoot({ weapon, target: "frame" });
    }
    const next = this.strongest(player.weapons.filter((w) => canRush(player, w)));
    return next !== undefined && this.rush(next);
  }

  /** The enemy weapon that is worth stopping now. */
  private gunToStop(): Weapon | undefined {
    const aiming = this.enemyGuns().find((w) => w.aim !== null);
    const isHeavy = aiming !== undefined && frameDamage(aiming.model) >= 9;
    return this.knows("interrupt") && isHeavy && !canEvade(this.fight.player) ? aiming : undefined;
  }

  /** The best pair of weapon and target. */
  private bestShot(weapons: Weapon[]): Shot {
    const { fight } = this;
    const isOff = isOffBalance(fight.enemy);
    const wanted = this.goal();
    const aiming = this.gunToStop();
    const score = ({ weapon, target }: Shot): number => {
      const { model } = weapon;
      const damage = this.estimate(weapon, target);
      let value = damage;
      if (target !== "frame") {
        value = rules.siDamageFromPartHit * damage + (target === wanted ? 2 : 0.5) * Math.min(target.durability, damage);
        if (model.tears === true && damage >= target.durability) {
          value += 25;
        }
        if (!isOff && fight.isGuarded("frame") && frameDamage(model) < 14) {
          value += 8; // A cheap hit ends the guard on the frame.
        }
        if (aiming?.part === target && flightTime(model) < (aiming.aim?.secondsLeft ?? 0)) {
          value += 1.5 * frameDamage(aiming.model);
        }
      }
      return value / Math.sqrt(model.chargeSeconds);
    };
    const targets = new Set<Target>([wanted, aiming?.part ?? "frame"]);
    targets.delete("frame");
    const shots = weapons.flatMap((weapon): Shot[] => [
      { weapon, target: "frame" },
      ...[...targets]
        .filter((target) => this.canAim(weapon) && (isOff || target === aiming?.part || !this.wouldWaste(weapon, target)))
        .map((target) => ({ weapon, target })),
    ]);
    return shots.sort((a, b) => score(b) - score(a))[0]!;
  }

  /** True if the person would rather tear this off later. */
  private wouldWaste(weapon: Weapon, target: Target): boolean {
    return target !== "frame" && this.fight.isLoose(target) && weapon.model.tears !== true;
  }

  /** Chooses a target, and then a weapon. */
  private simpleShot(weapons: Weapon[]): Shot {
    const target = this.simpleTarget();
    const [first] = weapons;
    const damage = target === "frame" ? frameDamage : partDamage;
    const picked = this.knows("pickWeapon") ? [...weapons].sort((a, b) => damage(b.model) - damage(a.model)) : [first!];
    const weapon = picked[0]!;
    if (target === "frame" || this.canAim(weapon)) {
      return { weapon, target };
    }
    const other = picked.find((w) => this.canAim(w));
    return other !== undefined ? { weapon: other, target } : { weapon, target: "frame" };
  }

  private simpleTarget(): Target {
    const { fight } = this;
    const { player, enemy } = fight;
    if (this.hasFixedTarget) {
      return this.goal();
    }
    if (player.lastStand !== null || isOffBalance(enemy)) {
      return "frame";
    }
    let target: Target = this.gunToStop()?.part ?? this.goal();
    const loose = enemy.parts.find((part) => fight.isLoose(part));
    if (loose !== undefined && !this.knows("spareLooseParts")) {
      target = loose; // Its dashed outline seems to say so.
    } else if (target !== "frame" && fight.isLoose(target)) {
      target = "frame";
    }
    if (this.knows("avoidGuard") && fight.isGuarded(target)) {
      return target === "frame" ? (this.biggestGun() ?? enemy.parts.find(isWorking) ?? "frame") : "frame";
    }
    return target;
  }

  // Rushing

  private rush(weapon: Weapon): boolean {
    this.idleSince = null;
    return this.fight.rush("player", weapon) && this.spend(extraTap);
  }

  private considerRushing(): boolean {
    const { fight } = this;
    const { player, enemy } = fight;
    const { rushHabit } = this.person;
    if (rushHabit === "never" || player.lastStand !== null) {
      return false;
    }
    const weapons = player.weapons.filter((w) => canRush(player, w));
    if (rushHabit === "purpose") {
      // To use the moment when the enemy is off balance, or to win.
      const left = isOffBalance(enemy) ? enemy.offBalanceLeft : 0;
      const next = this.strongest(
        weapons.filter(
          (w) =>
            this.heatAfterRush(w) < steamHeat &&
            (left > flightTime(w.model) + 0.5 || this.estimate(w, "frame") >= enemy.si),
        ),
      );
      return next !== undefined && this.rush(next);
    }
    if (player.weapons.some((w) => canFire(player, w))) {
      this.idleSince = null;
      return false;
    }
    this.idleSince ??= fight.time;
    if (rushHabit === "bored" && fight.time - this.idleSince < 1) {
      return false;
    }
    const [next] = weapons.sort((a, b) => b.charge - a.charge);
    const isTooHot = next !== undefined && this.knows("readHeat") && this.heatAfterRush(next) > 78;
    return next !== undefined && !isTooHot && this.rush(next);
  }
}

/** How much of this damage type an enemy takes, from what the descriptions say. */
function typeFactor(enemy: Fighter, model: WeaponModel): number {
  const modules = enemy.parts.filter(isWorking).map(modelOf);
  const product = (own: number | undefined, of: (module: (typeof modules)[number]) => number | undefined) =>
    modules.reduce((total, module) => total * (of(module) ?? 1), own ?? 1);
  switch (model.damageType) {
    case "thermal":
      return product(enemy.thermalTaken, (m) => (m.kind === "module" ? m.thermalTaken : 1));
    case "shock":
      return enemy.shield > 0 ? 2 : product(enemy.shockTaken, (m) => (m.kind === "module" ? m.shockTaken : 1));
    default:
      return 1;
  }
}

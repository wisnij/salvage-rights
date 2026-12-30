// Decides what an enemy does in a fight.

import type { Habits } from "./enemies.ts";
import {
  canEvade,
  canFire,
  canUse,
  canVent,
  chargeRate,
  flightTime,
  isOffBalance,
  rules,
  sensorsOf,
  shotHeat,
  type Fight,
  type Random,
  type Target,
  type Weapon,
} from "./fight.ts";
import { isWorking, modelOf } from "./parts.ts";
import { thresholds, trickRules, type TrickId } from "./tricks.ts";

const minDelay = 0.35;
const maxDelay = 1.2;
const ventAt = 62;
/** It holds back its fist if a gun is ready within this time. */
const patience = 1.5;

export class EnemyPilot {
  private readonly habits: Habits;
  private readonly random: Random;
  private delay: number;
  /** True once it has decided whether to evade the shot in the air. */
  private sawShot = false;
  /** Seconds until it may use its trick. */
  private trickIn: number;
  /** How many of its events a boss has used. */
  private tricksUsed = 0;

  constructor(habits: Habits, random: Random) {
    this.habits = habits;
    this.random = random;
    this.delay = 1 + this.nextDelay();
    const { trick, trickPace = 1 } = habits;
    // Tricks that depend on its SI can start at any time.
    this.trickIn = trick !== undefined && thresholds[trick] !== undefined ? 0 : trickRules.firstAfter * trickPace;
  }

  step(fight: Fight, seconds: number): void {
    const { enemy } = fight;
    if (fight.winner !== null || isOffBalance(enemy)) {
      return;
    }
    const storm = fight.trick?.id === "storm";
    if ((fight.trick !== null && !storm) || this.considerTrick(fight, seconds)) {
      return;
    }
    this.considerEvading(fight);
    this.considerSwapping(fight);

    const aiming = enemy.weapons.filter((weapon) => weapon.aim !== null);
    if (enemy.heat > ventAt && !storm && aiming.length === 0 && canVent(enemy)) {
      fight.vent("enemy");
      return;
    }

    this.delay -= seconds;
    if (this.delay > 0 || aiming.length >= this.habits.aimsAtOnce) {
      return;
    }
    const weapon = this.chooseWeapon(fight);
    if (weapon === undefined) {
      return;
    }
    this.delay = this.nextDelay();
    const hurry = fight.hurry ? trickRules.playDeadAim : 1;
    fight.hurry = false;
    fight.aim("enemy", weapon, this.chooseTarget(fight), this.aimSeconds(fight, weapon, hurry));
  }

  private aimSeconds({ player, enemy }: Fight, weapon: Weapon, hurry = 1): number {
    const factor = this.habits.aimFactor * (enemy.blinded ? rules.blindedAim : 1) * hurry;
    const shortest = rules.shortestWarning - flightTime(weapon.model);
    const seconds = Math.max(shortest, weapon.model.aimSeconds * factor);
    return seconds + (sensorsOf(player)?.warningSeconds ?? 0);
  }

  /** Starts its trick if it is time for it. */
  private considerTrick(fight: Fight, seconds: number): boolean {
    const { trick, trickPace = 1, trickTime = 1 } = this.habits;
    this.trickIn -= seconds;
    if (trick === undefined || this.trickIn > 0 || fight.trick !== null) {
      return false;
    }
    const { enemy } = fight;
    const steps = thresholds[trick];
    if (steps !== undefined) {
      const next = steps[this.tricksUsed];
      if (next === undefined || enemy.si > enemy.maxSi * next) {
        return false;
      }
      if (trick === "grab" && fight.stolen !== null) {
        return false;
      }
      this.tricksUsed += 1;
      this.trickIn = trickRules.bossPause;
      this.startEvent(fight, trick, trickTime);
      return true;
    }
    const guns = enemy.weapons
      .filter((w) => w.part !== null && canUse(enemy, w))
      .sort((a, b) => b.model.chargeSeconds - a.model.chargeSeconds);
    const gun = trick === "lockedShot" ? guns[0] : guns.at(-1);
    if (gun === undefined || enemy.ventLeft > 0 || enemy.weapons.some((w) => w.aim !== null)) {
      return false;
    }
    this.trickIn = (trickRules.againAfter + this.random() * trickRules.againSpread) * trickPace;
    this.delay = this.nextDelay();
    const target = this.chooseTarget(fight);
    if (trick === "lockedShot") {
      fight.lockOn(gun, target, this.aimSeconds(fight, gun));
    } else {
      fight.startFlurry(gun, target, this.aimSeconds(fight, gun));
    }
    return true;
  }

  private startEvent(fight: Fight, trick: TrickId, time: number): void {
    switch (trick) {
      case "overload":
        if (fight.enemy.parts.some((p) => isWorking(p) && modelOf(p).kind === "generator")) {
          fight.startTrick("overload", trickRules.overloadSeconds * time);
        }
        break;
      case "playDead":
        fight.startTrick("playDead", trickRules.playDeadSeconds);
        break;
      case "grab":
        fight.startTrick("grab", trickRules.grabSeconds * time);
        break;
      case "pour":
        fight.startTrick("pour", trickRules.pourSeconds);
        break;
      case "storm":
        fight.startTrick("storm", trickRules.stormWindup, trickRules.stormStrikes);
        break;
      default:
        break;
    }
  }

  /** The heaviest gun that is ready.  It only punches if no gun is ready soon. */
  private chooseWeapon({ enemy }: Fight): Weapon | undefined {
    const usable = enemy.weapons.filter(
      (w) =>
        w.aim === null &&
        canUse(enemy, w) &&
        enemy.heat + shotHeat(enemy, w) <= this.habits.heatLimit,
    );
    const guns = usable
      .filter((w) => w.part !== null)
      .sort((a, b) => b.model.chargeSeconds - a.model.chargeSeconds);
    const ready = guns.find((w) => canFire(enemy, w));
    if (ready !== undefined) {
      return ready;
    }
    const rate = Math.max(0.01, chargeRate(enemy));
    const soon = guns.some((w) => ((1 - w.charge) * w.model.chargeSeconds) / rate < patience);
    return soon ? undefined : usable.find((w) => w.part === null && canFire(enemy, w));
  }

  private nextDelay(): number {
    const delay = minDelay + this.random() * (maxDelay - minDelay);
    return delay * (this.habits.delayFactor ?? 1);
  }

  private considerEvading(fight: Fight): void {
    const incoming = fight.incoming("enemy");
    if (incoming === null) {
      this.sawShot = false;
      return;
    }
    if (this.sawShot || incoming < 0.25) {
      return;
    }
    this.sawShot = true;
    if (canEvade(fight.enemy) && this.random() < this.habits.evades) {
      fight.evade("enemy");
    }
  }

  private considerSwapping(fight: Fight): void {
    const { enemy } = fight;
    if (enemy.swap !== null || enemy.spares.length === 0) {
      return;
    }
    for (const part of enemy.parts) {
      if (!isWorking(part)) {
        const spare = enemy.spares.find(
          (s) => isWorking(s) && modelOf(s).kind === modelOf(part).kind,
        );
        if (spare !== undefined) {
          fight.startSwap("enemy", spare, part);
          return;
        }
      }
    }
  }

  private chooseTarget(fight: Fight): Target {
    if (this.random() < this.habits.frameFocus) {
      return "frame";
    }
    const working = fight.player.parts.filter(isWorking);
    const preferred = working.filter(
      (part) => modelOf(part).kind === this.habits.prefers,
    );
    const choices = preferred.length > 0 ? preferred : working;
    return choices[Math.floor(this.random() * choices.length)] ?? "frame";
  }
}

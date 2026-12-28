// Decides when the enemy fires and what it aims at.

import {
  canFire,
  isWorking,
  rules,
  type Fight,
  type Random,
  type Target,
  type Weapon,
} from "./fight.ts";

export interface Shot {
  weapon: Weapon;
  target: Target;
}

const minDelaySeconds = 0.4;
const maxDelaySeconds = 1.4;
const frameTargetChance = 0.6;

export class EnemyPilot {
  private delay: number;
  private readonly random: Random;

  constructor(random: Random) {
    this.random = random;
    this.delay = this.nextDelay();
  }

  /** Returns the shot to fire now, or null to wait. */
  decide(fight: Fight, seconds: number): Shot | null {
    // The enemy never overheats on purpose.
    const weapon = fight.enemy.weapons.find(
      (w) =>
        canFire(fight.enemy, w) &&
        fight.enemy.heat + w.stats.heat <= rules.overheatAt,
    );
    if (weapon === undefined) {
      return null;
    }
    this.delay -= seconds;
    if (this.delay > 0) {
      return null;
    }
    this.delay = this.nextDelay();
    return { weapon, target: this.chooseTarget(fight) };
  }

  private nextDelay(): number {
    return (
      minDelaySeconds + this.random() * (maxDelaySeconds - minDelaySeconds)
    );
  }

  private chooseTarget(fight: Fight): Target {
    if (this.random() < frameTargetChance) {
      return "frame";
    }
    const working = fight.player.components.filter(isWorking);
    return working[Math.floor(this.random() * working.length)] ?? "frame";
  }
}

// Decides what an enemy does in a fight.

import type { Habits } from "./enemies.ts";
import {
  canEvade,
  canFire,
  canUse,
  canVent,
  chargeRate,
  isOpen,
  rules,
  sensorsOf,
  shotHeat,
  type Fight,
  type Random,
  type Target,
  type Weapon,
} from "./fight.ts";
import { isWorking, modelOf } from "./parts.ts";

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

  constructor(habits: Habits, random: Random) {
    this.habits = habits;
    this.random = random;
    this.delay = 1 + this.nextDelay();
  }

  step(fight: Fight, seconds: number): void {
    const { enemy } = fight;
    if (fight.winner !== null || isOpen(enemy)) {
      return;
    }
    this.considerEvading(fight);
    this.considerSwapping(fight);

    const aiming = enemy.weapons.filter((weapon) => weapon.aim !== null);
    if (enemy.heat > ventAt && aiming.length === 0 && canVent(enemy)) {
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
    const warning = sensorsOf(fight.player)?.warningSeconds ?? 0;
    fight.aim(
      "enemy",
      weapon,
      this.chooseTarget(fight),
      weapon.model.aimSeconds * this.habits.aimFactor * (enemy.blinded ? rules.blindedAim : 1) +
        warning,
    );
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

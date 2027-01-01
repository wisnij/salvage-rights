// Plays one run with a simulated player, without any graphics.

import { areaAt } from "../src/rules/areas.ts";
import { findEnemy } from "../src/rules/enemies.ts";
import { Fight, type Random } from "../src/rules/fight.ts";
import { EnemyPilot } from "../src/rules/pilot.ts";
import {
  enemyHabits,
  enemySpec,
  finishFight,
  leaveWorkshop,
  playerSpec,
  type FightOption,
  type Run,
} from "../src/rules/run.ts";
import { chooseStop, takeEncounter, useWorkshop } from "./betweenFights.ts";
import type { Person } from "./people.ts";
import { PlayerPilot } from "./playerPilot.ts";

export function seeded(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const step = 0.05;
/** A fight that takes longer than this counts as lost, in seconds. */
const longestFight = 400;

/** Who wants to know what happens in a run. */
interface Watcher {
  /** At each stop, before the person chooses. */
  stop?: () => void;
  fightStarts?: (fight: Fight, option: FightOption) => void;
  /** Before the run changes. */
  fought?: (fight: Fight, option: FightOption) => void;
}

function playFight(run: Run, option: FightOption, person: Person, random: Random, watcher: Watcher): Fight {
  const design = findEnemy(option.enemy);
  const fight = new Fight(playerSpec(run), enemySpec(run, option), random, areaAt(run.area).conditions);
  watcher.fightStarts?.(fight, option);
  const enemyPilot = new EnemyPilot(enemyHabits(run, design), random);
  const playerPilot = new PlayerPilot(fight, person, run, option, random);
  while (fight.winner === null && fight.time < longestFight) {
    enemyPilot.step(fight, step);
    fight.step(step);
    playerPilot.step();
  }
  return fight;
}

/** Plays until the run is won or lost. */
export function playRun(run: Run, person: Person, random: Random, watcher: Watcher): void {
  while (run.phase !== "lost" && run.phase !== "won") {
    watcher.stop?.();
    const option = chooseStop(run, person, random);
    if (option.type === "encounter") {
      takeEncounter(run, option, person, random);
    } else {
      const fight = playFight(run, option, person, random, watcher);
      watcher.fought?.(fight, option);
      finishFight(run, option, fight, random);
    }
    if (run.phase === "workshop") {
      useWorkshop(run, person, random);
      leaveWorkshop(run);
    }
  }
}

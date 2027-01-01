// Plays whole runs with simulated players, to check the balance.
// Usage: npm run simulate -- [runs per player] [novice|average|expert, or a plan] [easy|normal|hard]
//        [boards to start with] [set of random numbers]
// people.ts has the players, and the plans that an average player can follow.

import { areaAt } from "../src/rules/areas.ts";
import { findBoard, type BoardId } from "../src/rules/boards.ts";
import { findDifficulty, type DifficultyId } from "../src/rules/difficulty.ts";
import { findEnemy } from "../src/rules/enemies.ts";
import { Fight, type Random } from "../src/rules/fight.ts";
import { EnemyPilot } from "../src/rules/pilot.ts";
import {
  enemyHabits,
  enemySpec,
  finishFight,
  leaveWorkshop,
  playerSpec,
  startRun,
  type FightOption,
  type Run,
} from "../src/rules/run.ts";
import { chooseStop, takeEncounter, useWorkshop } from "./betweenFights.ts";
import { createPerson, levels, plans, type Level, type Person, type Plan } from "./people.ts";
import { PlayerPilot } from "./playerPilot.ts";

declare const process: { argv: string[] };

/** A kind of player. */
interface Player {
  name: string;
  level: Level;
  plan: Plan | null;
}

const players: Player[] = [
  ...levels.map((level) => ({ name: level, level, plan: null })),
  // Only used if they are named.
  ...plans.map((plan) => ({ name: plan, level: "average" as const, plan })),
];

function seeded(seed: number): Random {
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

function playFight(run: Run, option: FightOption, person: Person, random: Random): Fight {
  const design = findEnemy(option.enemy);
  const fight = new Fight(playerSpec(run), enemySpec(run, option), random, areaAt(run.area).conditions);
  const enemyPilot = new EnemyPilot(enemyHabits(run, design), random);
  const playerPilot = new PlayerPilot(fight, person, run, option, random);
  while (fight.winner === null && fight.time < longestFight) {
    enemyPilot.step(fight, step);
    fight.step(step);
    playerPilot.step();
  }
  return fight;
}

/** Plays whole runs.  Another `set` has other random numbers. */
function simulate(
  player: Player,
  difficulty: DifficultyId,
  runs: number,
  startingBoards: BoardId[],
  set: number,
): void {
  const deaths = new Map<string, number>();
  const reached = [0, 0, 0, 0];
  const seconds = [0, 0, 0, 0];
  const fights = [0, 0, 0, 0];
  let won = 0;
  let total = 0;
  let fought = 0;
  const totals: Record<string, number> = {};
  const used: Record<string, number> = {};
  for (let i = 0; i < runs; i++) {
    const random = seeded(i * 7919 + 17 + set * 10000019);
    // Each run has another person of the same level.
    const person = createPerson(player.level, player.plan, random);
    const run = startRun(random, difficulty);
    run.boards = [...startingBoards];
    let lastArea = -1;
    while (run.phase !== "lost" && run.phase !== "won") {
      if (run.area !== lastArea) {
        lastArea = run.area;
        reached[run.area]! += 1;
      }
      const option = chooseStop(run, person, random);
      if (option.type === "encounter") {
        takeEncounter(run, option, person, random);
      } else {
        const { area } = run;
        const fight = playFight(run, option, person, random);
        seconds[area]! += fight.time;
        fights[area]! += 1;
        fought += 1;
        for (const [name, count] of Object.entries(fight.tally)) {
          totals[name] = (totals[name] ?? 0) + count;
          used[name] = (used[name] ?? 0) + (count > 0 ? 1 : 0);
        }
        finishFight(run, option, fight, random);
        if (fight.winner !== "player") {
          deaths.set(option.enemy, (deaths.get(option.enemy) ?? 0) + 1);
        }
      }
      if (run.phase === "workshop") {
        useWorkshop(run, person, random);
        leaveWorkshop(run);
      }
    }
    won += run.phase === "won" ? 1 : 0;
    total += run.stats.fightSeconds;
  }
  const percent = (n: number) => `${Math.round((100 * n) / runs)}%`;
  console.log(
    `${player.name}, ${difficulty}: won ${percent(won)}, reached areas ${reached.map(percent).join(" ")}, ` +
      `seconds per fight ${seconds.map((s, a) => Math.round(s / Math.max(1, fights[a]!))).join(" ")}, ` +
      `fighting ${Math.round(total / runs / 60)} min per run`,
  );
  console.log(
    `  per fight (share of fights): ${Object.keys(totals)
      .map((name) => `${name} ${(totals[name]! / fought).toFixed(1)} (${Math.round((100 * used[name]!) / fought)}%)`)
      .join(", ")}`,
  );
  console.log(
    `  deaths: ${[...deaths].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n}`).join(", ")}`,
  );
}

function findPlayer(name: string): Player {
  const player = players.find((p) => p.name === name);
  if (player === undefined) {
    throw new Error(`Unknown player: ${name}`);
  }
  return player;
}

const [first, second, third, fourth, fifth] = process.argv.slice(2);
const chosen = second === undefined ? players.filter((p) => p.plan === null) : [findPlayer(second)];
/** Boards to start with, separated by commas, to measure one build. */
const startingBoards = (fourth ?? "").split(",").filter(Boolean).map((id) => findBoard(id).id);
for (const player of chosen) {
  simulate(
    player,
    findDifficulty(third ?? "normal").id,
    Number(first ?? 150),
    startingBoards,
    Number(fifth ?? 0),
  );
}

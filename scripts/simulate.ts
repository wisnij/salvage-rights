// Plays whole runs with simple automated players, to check the balance.
// Usage: npm run simulate -- [runs per player] [novice|average|expert] [easy|normal|hard]

import { areaAt } from "../src/rules/areas.ts";
import { findDifficulty } from "../src/rules/difficulty.ts";
import { findEncounter } from "../src/rules/encounters.ts";
import { findEnemy } from "../src/rules/enemies.ts";
import {
  canEvade,
  canFire,
  canVent,
  sensorsOf,
  Fight,
  shotHeat,
  type Random,
  type Target,
} from "../src/rules/fight.ts";
import { isWorking, modelOf, type Part } from "../src/rules/parts.ts";
import { EnemyPilot } from "../src/rules/pilot.ts";
import {
  breakDown,
  buyPatch,
  buyRepair,
  buyUpgrade,
  enemyHabits,
  enemySpec,
  equip,
  finishEncounter,
  finishFight,
  leaveWorkshop,
  maxSi,
  partsOfKind,
  planEquip,
  playerSpec,
  slotsFor,
  spareSlots,
  startRun,
  stow,
  upgradePrice,
  upgrades,
  type FightOption,
  type Run,
} from "../src/rules/run.ts";

declare const process: { argv: string[] };

interface Skill {
  name: string;
  /** Seconds between actions. */
  reaction: number;
  /** Chance to evade a shot that is about to be fired. */
  evades: number;
  vents: boolean;
  heatLimit: number;
  /** Chance to aim at a weapon instead of the frame. */
  aimsAtWeapons: number;
  interrupts: boolean;
}

const skills: Skill[] = [
  { name: "novice", reaction: 1.3, evades: 0.15, vents: false, heatLimit: 95, aimsAtWeapons: 0.2, interrupts: false },
  { name: "average", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false },
  { name: "expert", reaction: 0.55, evades: 0.8, vents: true, heatLimit: 80, aimsAtWeapons: 0.6, interrupts: true },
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

function playFight(run: Run, option: FightOption, skill: Skill, random: Random): Fight {
  const design = findEnemy(option.enemy);
  const fight = new Fight(playerSpec(run), enemySpec(option), random, areaAt(run.area).conditions);
  const pilot = new EnemyPilot(enemyHabits(run, design), random);
  const { player, enemy } = fight;
  let wait = skill.reaction;
  const judged = new Set<object>();
  while (fight.winner === null && fight.time < 400) {
    pilot.step(fight, step);
    fight.step(step);
    fight.takeEvents();
    for (const { aim, model } of enemy.weapons) {
      if (aim !== null && aim.secondsLeft < 0.3 && !judged.has(aim)) {
        const damage = Math.max(model.frameDamage, model.partDamage) * model.shots;
        judged.add(aim);
        if (damage >= 12 && canEvade(player) && random() < skill.evades) {
          fight.evade("player");
        }
      }
    }
    wait -= step;
    if (wait > 0) {
      continue;
    }
    if (skill.vents && player.heat > 60 && canVent(player)) {
      fight.vent("player");
      wait = skill.reaction;
      continue;
    }
    const broken = player.parts.find((p) => !isWorking(p));
    const spare = player.spares.find(
      (s) => isWorking(s) && broken !== undefined && modelOf(s).kind === modelOf(broken).kind,
    );
    if (broken !== undefined && spare !== undefined && player.swap === null) {
      if (typeof planEquip(run, spare, broken) !== "string") {
        fight.startSwap("player", spare, broken);
      }
    }
    const weapon = player.weapons
      .filter((w) => canFire(player, w) && player.heat + shotHeat(player, w) < skill.heatLimit)
      .sort((a, b) => b.model.heat - a.model.heat)[0];
    if (weapon === undefined || fight.winner !== null) {
      continue;
    }
    let target: Target = "frame";
    const working = enemy.weapons.filter((w) => w.part !== null && isWorking(w.part));
    const aiming = working.find((w) => w.aim !== null);
    const canAim = sensorsOf(player) !== undefined || weapon.model.precise === true;
    const heavy = aiming !== undefined && aiming.model.frameDamage * aiming.model.shots >= 12;
    if (skill.interrupts && canAim && heavy && aiming.part && !canEvade(player)) {
      target = aiming.part;
    } else if (canAim && weapon.model.partDamage >= weapon.model.frameDamage && working.length > 0 && random() < skill.aimsAtWeapons) {
      target = working[0]?.part ?? "frame";
    }
    fight.fire("player", weapon, target);
    wait = skill.reaction;
  }
  return fight;
}

function worth(part: Part): number {
  const model = modelOf(part);
  return isWorking(part)
    ? model.scrap * (0.5 + (0.5 * part.durability) / model.durability)
    : 0;
}

function useWorkshop(run: Run): void {
  for (let pass = 0; pass < 3; pass++) {
    for (const part of [...run.salvage, ...run.spares].sort((a, b) => worth(b) - worth(a))) {
      const { kind } = modelOf(part);
      const current = partsOfKind(run, kind).sort((a, b) => worth(a) - worth(b));
      const weakest = current[0];
      if (current.length < slotsFor(run, kind)) {
        equip(run, part, null);
      } else if (weakest !== undefined && worth(part) > worth(weakest)) {
        equip(run, part, weakest);
      }
    }
  }
  for (const part of [...run.spares].filter((p) => !isWorking(p))) {
    breakDown(run, part);
  }
  for (const part of [...run.salvage].sort((a, b) => worth(b) - worth(a))) {
    if (run.spares.length < spareSlots(run) && isWorking(part)) {
      stow(run, part);
    } else {
      breakDown(run, part);
    }
  }
  for (const part of run.parts.filter((p) => !isWorking(p))) {
    buyPatch(run, part);
  }
  buyRepair(run, Math.max(0, maxSi(run) * 0.75 - run.si));
  for (const upgrade of upgrades) {
    const price = upgradePrice(run, upgrade);
    if (price !== null && run.scrap >= price + 10) {
      buyUpgrade(run, upgrade);
    }
  }
  buyRepair(run, maxSi(run));
}

const runs = Number(process.argv[2] ?? 150);
const only = process.argv[3];
const difficulty = findDifficulty(process.argv[4] ?? "normal");
for (const skill of skills.filter((s) => only === undefined || s.name === only)) {
  const deaths = new Map<string, number>();
  const reached = [0, 0, 0, 0];
  const seconds = [0, 0, 0, 0];
  const fights = [0, 0, 0, 0];
  let won = 0;
  let total = 0;
  for (let i = 0; i < runs; i++) {
    const random = seeded(i * 7919 + 17);
    const run = startRun(random, difficulty.id);
    let lastArea = -1;
    while (run.phase !== "lost" && run.phase !== "won") {
      if (run.area !== lastArea) {
        lastArea = run.area;
        reached[run.area]! += 1;
      }
      const choices = run.options.filter(
        (o) => o.type === "encounter" || findEnemy(o.enemy).rank !== "elite" || run.si > maxSi(run) * 0.8,
      );
      const option = choices[Math.floor(random() * choices.length)] ?? run.options[0]!;
      if (option.type === "encounter") {
        const choice = findEncounter(option.encounter).choices[0]!;
        if (choice.cost !== undefined && choice.cost <= run.scrap) {
          run.scrap -= choice.cost;
        }
        const outcome = choice.apply(run, random);
        finishEncounter(run, option.encounter, random, outcome.stops);
      } else {
        const { area } = run;
        const fight = playFight(run, option, skill, random);
        seconds[area]! += fight.time;
        fights[area]! += 1;
        finishFight(run, option, fight, random);
        if (fight.winner !== "player") {
          deaths.set(option.enemy, (deaths.get(option.enemy) ?? 0) + 1);
        }
      }
      if (run.phase === "workshop") {
        useWorkshop(run);
        leaveWorkshop(run);
      }
    }
    won += run.phase === "won" ? 1 : 0;
    total += run.stats.fightSeconds;
  }
  const percent = (n: number) => `${Math.round((100 * n) / runs)}%`;
  console.log(
    `${skill.name}, ${difficulty.id}: won ${percent(won)}, reached areas ${reached.map(percent).join(" ")}, ` +
      `seconds per fight ${seconds.map((s, a) => Math.round(s / Math.max(1, fights[a]!))).join(" ")}, ` +
      `fighting ${Math.round(total / runs / 60)} min per run`,
  );
  console.log(
    `  deaths: ${[...deaths].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${n}`).join(", ")}`,
  );
}

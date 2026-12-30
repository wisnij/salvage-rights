// Plays whole runs with simple automated players, to check the balance.
// Usage: npm run simulate -- [runs per player] [novice|average|expert] [easy|normal|hard]
//        [boards to start with] [set of random numbers]

import { findBoard, type BoardId } from "../src/rules/boards.ts";
import { areaAt } from "../src/rules/areas.ts";
import { findDifficulty, type DifficultyId } from "../src/rules/difficulty.ts";
import { findEncounter } from "../src/rules/encounters.ts";
import { findEnemy } from "../src/rules/enemies.ts";
import {
  canEvade,
  canFire,
  canRush,
  canVent,
  isOffBalance,
  rushHeat,
  sensorsOf,
  Fight,
  legsOf,
  shotHeat,
  type Random,
  type Target,
  type Weapon,
} from "../src/rules/fight.ts";
import { isFresh, isWorking, modelOf, partCondition, type Part } from "../src/rules/parts.ts";
import { EnemyPilot } from "../src/rules/pilot.ts";
import {
  breakDown,
  buyPartRepair,
  buyRepair,
  buyUpgrade,
  enemyHabits,
  enemySpec,
  boardSlots,
  equip,
  finishEncounter,
  finishFight,
  installBoard,
  leaveWorkshop,
  maxSi,
  partsOfKind,
  planEquip,
  playerSpec,
  slotsFor,
  sparesUsed,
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
  /** Chance that an evade is timed perfectly. */
  perfect: number;
  /** Chance to use the moment when the enemy is off balance to tear something off. */
  tears: number;
  /** Chance to rush a weapon, each time that nothing is ready. */
  rushes: number;
  /** Chance to know the answer to a trick. */
  answers: number;
  /** Chance to choose another target, if the enemy guards this one. */
  varies: number;
  /** A player who only ever does one thing.  These should lose more than an average one. */
  only?: "favorites" | "frame" | "weapons" | "rush" | "interrupt" | "evade";
}

const skills: Skill[] = [
  { name: "novice", reaction: 1.3, evades: 0.15, vents: false, heatLimit: 95, aimsAtWeapons: 0.2, interrupts: false, perfect: 0.05, tears: 0.4, rushes: 0.1, answers: 0.15, varies: 0.3 },
  { name: "average", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false, perfect: 0.35, tears: 0.8, rushes: 0.4, answers: 0.5, varies: 0.7 },
  { name: "expert", reaction: 0.55, evades: 0.8, vents: true, heatLimit: 80, aimsAtWeapons: 0.6, interrupts: true, perfect: 0.75, tears: 1, rushes: 0.7, answers: 0.85, varies: 1 },
  // Only used if they are named.
  { name: "favorites", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false, perfect: 0.35, tears: 0.8, rushes: 0.4, answers: 0.5, varies: 0.7, only: "favorites" },
  { name: "frame", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false, perfect: 0.35, tears: 0.8, rushes: 0.4, answers: 0.5, varies: 0.7, only: "frame" },
  { name: "weapons", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false, perfect: 0.35, tears: 0.8, rushes: 0.4, answers: 0.5, varies: 0.7, only: "weapons" },
  { name: "rush", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false, perfect: 0.35, tears: 0.8, rushes: 0.4, answers: 0.5, varies: 0.7, only: "rush" },
  { name: "interrupt", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false, perfect: 0.35, tears: 0.8, rushes: 0.4, answers: 0.5, varies: 0.7, only: "interrupt" },
  { name: "evade", reaction: 0.9, evades: 0.45, vents: true, heatLimit: 85, aimsAtWeapons: 0.45, interrupts: false, perfect: 0.35, tears: 0.8, rushes: 0.4, answers: 0.5, varies: 0.7, only: "evade" },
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
  const fight = new Fight(playerSpec(run), enemySpec(run, option), random, areaAt(run.area).conditions);
  const pilot = new EnemyPilot(enemyHabits(run, design), random);
  const { player, enemy } = fight;
  let wait = skill.reaction;
  const considered = new Set<Weapon>();
  let trick: object | null = null;
  let answers = false;
  let judged: object | null = null;
  let evadeAt: number | null = null;
  let offBalanceFor = 0;
  let usesChance = false;
  while (fight.winner === null && fight.time < 400) {
    pilot.step(fight, step);
    fight.step(step);
    fight.takeEvents();
    // Once for each attack, it decides whether to evade, and how well.
    const threat = fight.threat();
    const safe = legsOf(player)?.evadeSeconds ?? 0;
    if (skill.only !== "frame" && threat !== null && threat.key !== judged && threat.evadable && threat.last <= safe) {
      judged = threat.key;
      evadeAt = null;
      if (random() < skill.evades) {
        evadeAt = random() < skill.perfect ? 0.3 : safe;
      }
    }
    if (evadeAt !== null && threat !== null && threat.first <= evadeAt && canEvade(player)) {
      fight.evade("player");
      evadeAt = null;
    }
    // Once for each trick, it decides whether to give the right answer.
    const locked = enemy.weapons.find((w) => w.aim?.locked === true);
    const now = fight.trick ?? locked?.aim ?? null;
    if (now !== trick) {
      trick = now;
      answers = random() < skill.answers;
    }
    const overloaded = enemy.parts.find((p) => isWorking(p) && modelOf(p).kind === "generator");
    if (answers && fight.trick?.id === "overload" && overloaded !== undefined && fight.tear(overloaded)) {
      continue;
    }
    // Each time that the enemy is off balance, it decides whether to tear something off.
    const offBalance = isOffBalance(enemy);
    offBalanceFor = offBalance ? offBalanceFor + step : 0;
    if (offBalance && offBalanceFor <= step) {
      usesChance = random() < skill.tears;
    }
    if (skill.only === "evade") {
      continue;
    }
    if (offBalance && usesChance && skill.only !== "frame" && offBalanceFor >= skill.reaction * 0.7) {
      const loose = enemy.parts.filter((part) => fight.canTear(part)).sort((a, b) => worth(b) - worth(a))[0];
      if (fight.canTear("frame")) {
        fight.tear("frame");
        continue;
      }
      if (loose !== undefined) {
        fight.tear(loose);
        wait = Math.max(wait, 0.6);
      }
    }
    wait -= step;
    if (wait > 0 || fight.winner !== null || fight.isDown) {
      continue;
    }
    if (answers && fight.trick?.id === "storm" && player.heat >= enemy.heat - 5) {
      if (canVent(player)) {
        fight.vent("player");
      }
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
      const next = player.weapons
        .filter((w) => canRush(player, w) && player.heat + rushHeat(player, w) + shotHeat(player, w) < 78)
        .sort((a, b) => b.model.frameDamage * b.model.shots - a.model.frameDamage * a.model.shots)[0];
      // Once for each time that a weapon charges.
      if (next !== undefined && !considered.has(next)) {
        considered.add(next);
        if (skill.only === "rush" || random() < skill.rushes) {
          fight.rush("player", next);
          wait = 0.2;
        }
      }
      continue;
    }
    let target: Target = "frame";
    const working = enemy.weapons.filter((w) => w.part !== null && isWorking(w.part));
    const aiming = working.find((w) => w.aim !== null);
    const canAim =
      sensorsOf(player) !== undefined || weapon.model.precise === true || weapon.model.tears === true;
    const heavy = aiming !== undefined && aiming.model.frameDamage * aiming.model.shots >= 12;
    if (skill.interrupts && canAim && heavy && aiming.part && !canEvade(player)) {
      target = aiming.part;
    } else if (
      canAim &&
      !isOffBalance(enemy) &&
      (weapon.model.tears === true || weapon.model.partDamage >= weapon.model.frameDamage) &&
      working.length > 0 &&
      random() < skill.aimsAtWeapons
    ) {
      target = working[0]?.part ?? "frame";
    }
    if (fight.isGuarded(target) && !isOffBalance(enemy) && random() < skill.varies) {
      const others = working.map((w) => w.part!).filter((part) => part !== target);
      target = target !== "frame" ? "frame" : canAim ? (others[0] ?? enemy.parts.find(isWorking) ?? target) : target;
    }
    if (skill.only === "frame") {
      target = "frame";
    } else if (skill.only === "weapons" && canAim) {
      target = working[0]?.part ?? "frame";
    } else if (skill.only === "interrupt" && canAim) {
      target = aiming?.part ?? "frame";
      if (aiming === undefined && !isOffBalance(enemy)) {
        continue; // It waits until the enemy aims.
      }
    } else if (answers && locked?.part) {
      target = locked.part;
    } else if (answers && fight.trick?.id === "overload" && overloaded !== undefined) {
      target = overloaded;
    } else if (answers && fight.trick?.id === "pour") {
      target = "frame";
    }
    fight.fire("player", weapon, target);
    considered.delete(weapon);
    wait = skill.reaction;
  }
  return fight;
}

function worth(part: Part): number {
  const model = modelOf(part);
  if (!isWorking(part)) {
    return 0;
  }
  if (model.kind === "weapon") {
    // How much it does in a fight matters more than what it sells for.
    const damage = (model.frameDamage + 0.4 * model.partDamage) * model.shots;
    const perSecond = damage / (model.chargeSeconds + 0.12 * model.heat);
    return 10 * perSecond * (0.7 + 0.3 * partCondition(part)) * (isFresh(part) ? 1.4 : 1);
  }
  return model.scrap * (0.5 + 0.5 * partCondition(part));
}

function useWorkshop(run: Run, skill: Skill, random: () => number): void {
  for (const id of [...run.newBoards]) {
    const full = run.boards.length >= boardSlots(run);
    const old = run.boards[Math.floor(random() * run.boards.length)] ?? null;
    installBoard(run, id, full ? old : null);
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const part of [...run.salvage, ...run.spares].sort((a, b) => worth(b) - worth(a))) {
      const { kind } = modelOf(part);
      const current = partsOfKind(run, kind).sort((a, b) => worth(a) - worth(b));
      const weakest = current[0];
      if (current.length < slotsFor(run, kind)) {
        equip(run, part, null);
      } else if (skill.only === "favorites" && kind === "weapon") {
        continue; // It keeps its weapons for as long as they work.
      } else if (weakest !== undefined && worth(part) > worth(weakest)) {
        equip(run, part, weakest);
      }
    }
  }
  for (const part of [...run.salvage].sort((a, b) => worth(b) - worth(a))) {
    if (sparesUsed(run) < spareSlots(run) && isWorking(part)) {
      stow(run, part);
    } else {
      breakDown(run, part);
    }
  }
  for (const part of run.parts.filter((p) => partCondition(p) < 0.5)) {
    buyPartRepair(run, part);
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

/** Plays whole runs.  Another `set` has other random numbers. */
function simulate(
  skill: Skill,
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
    const run = startRun(random, difficulty);
    run.boards = [...startingBoards];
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
        useWorkshop(run, skill, random);
        leaveWorkshop(run);
      }
    }
    won += run.phase === "won" ? 1 : 0;
    total += run.stats.fightSeconds;
  }
  const percent = (n: number) => `${Math.round((100 * n) / runs)}%`;
  console.log(
    `${skill.name}, ${difficulty}: won ${percent(won)}, reached areas ${reached.map(percent).join(" ")}, ` +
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

function findSkill(name: string): Skill {
  const skill = skills.find((s) => s.name === name);
  if (skill === undefined) {
    throw new Error(`Unknown skill: ${name}`);
  }
  return skill;
}

const [first, second, third, fourth, fifth] = process.argv.slice(2);
const players =
  second === undefined ? skills.filter((s) => s.only === undefined) : [findSkill(second)];
/** Boards to start with, separated by commas, to measure one build. */
const startingBoards = (fourth ?? "").split(",").filter(Boolean).map((id) => findBoard(id).id);
for (const skill of players) {
  simulate(
    skill,
    findDifficulty(third ?? "normal").id,
    Number(first ?? 150),
    startingBoards,
    Number(fifth ?? 0),
  );
}

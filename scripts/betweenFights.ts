// What the simulated players do between fights: the route, encounters, and the workshop.

import { partnerOf, type BoardId } from "../src/rules/boards.ts";
import { findEncounter, type Choice } from "../src/rules/encounters.ts";
import { findEnemy } from "../src/rules/enemies.ts";
import type { Random } from "../src/rules/fight.ts";
import {
  freshDamage,
  isFresh,
  isWorking,
  modelOf,
  partCondition,
  type Part,
  type PartKind,
} from "../src/rules/parts.ts";
import {
  boardSlots,
  breakDown,
  buyPartRepair,
  buyRepair,
  buyUpgrade,
  equip,
  finishEncounter,
  installBoard,
  isBossStop,
  maxSi,
  partsOfKind,
  slotsFor,
  spareSlots,
  sparesUsed,
  stow,
  upgradePrice,
  upgrades,
  type EncounterOption,
  type FightOption,
  type Run,
  type StopOption,
  type UpgradeId,
} from "../src/rules/run.ts";
import type { Level, Person } from "./people.ts";

/** The armor that experts expect from the enemies of each area. */
const usualArmor = [0, 1.5, 0, 1.5];

/** How much a person of this level likes a component. */
export function worth(part: Part, level: Level, area: number): number {
  const model = modelOf(part);
  if (!isWorking(part)) {
    return 0;
  }
  const condition = partCondition(part);
  if (model.kind !== "weapon") {
    return model.scrap * (0.5 + 0.5 * condition);
  }
  const frame = model.frameDamage * model.shots;
  switch (level) {
    case "novice":
      // The biggest number, and the star.
      return frame + (isFresh(part) ? 8 : 0);
    case "average":
      return (frame + 0.4 * model.partDamage * model.shots) * (0.6 + 0.4 * condition) * (isFresh(part) ? 1.4 : 1);
    case "expert": {
      const armor = model.ignoresArmor === true ? 0 : (usualArmor[area] ?? 0);
      const hit = (damage: number) =>
        model.shots * Math.max(1, damage * (isFresh(part) ? freshDamage : 1) - armor);
      const perSecond =
        (hit(model.frameDamage) + 0.5 * hit(model.partDamage)) / (model.chargeSeconds + 0.12 * model.heat);
      return 10 * perSecond * (0.7 + 0.3 * condition);
    }
  }
}

// The route

/** The control boards, in the order that experts like them. */
const favoriteBoards: BoardId[] = [
  "afterburner",
  "magnet",
  "returnFire",
  "counterpunch",
  "hotBarrels",
  "hardPull",
  "steamValve",
  "redline",
  "stormCaller",
  "backfire",
  "wornIn",
  "bareKnuckles",
  "slagHeart",
  "deepMagazine",
  "chainBlast",
];
const boardRank = (id: BoardId): number => favoriteBoards.indexOf(id);

/** The option that scores best. */
function bestOf<T>(options: T[], score: (option: T) => number): T | undefined {
  return [...options].sort((a, b) => score(b) - score(a))[0];
}

function preferredFight(run: Run, level: Level, fights: FightOption[], random: Random): FightOption | undefined {
  const bestPart = (option: FightOption) => Math.max(...option.parts.map((part) => worth(part, level, run.area)));
  switch (level) {
    case "novice":
      return random() < 0.6 ? fights[0] : fights.at(-1);
    case "average":
      return bestOf(fights, bestPart);
    case "expert": {
      const lacking = (["radiator", "sensors"] as PartKind[]).filter((kind) => partsOfKind(run, kind).length === 0);
      return bestOf(fights, (option) => {
        const gaps = lacking.filter((kind) => option.parts.some((part) => modelOf(part).kind === kind)).length;
        const boards = option.boards.map((id) => favoriteBoards.length - boardRank(id));
        return 0.3 * bestPart(option) + 20 * gaps + Math.max(0, ...boards);
      });
    }
  }
}

export function chooseStop(run: Run, { level }: Person, random: Random): StopOption {
  const health = run.si / maxSi(run);
  const encounter = run.options.find((option): option is EncounterOption => option.type === "encounter");
  const fights = run.options.filter((option): option is FightOption => option.type === "fight");
  const elite = fights.find((option) => findEnemy(option.enemy).rank === "elite");
  if (encounter !== undefined) {
    // No fight looks safe to a novice.  The others know that it costs them salvage.
    const likely = level === "novice" ? (health < 0.5 ? 0.9 : 0.4) : health < 0.6 ? 1 : 0;
    if (random() < likely) {
      return encounter;
    }
  }
  if (level === "average" && elite !== undefined && health > 0.8) {
    return elite;
  }
  const others = fights.filter((option) => option !== elite);
  const option = preferredFight(run, level, others, random) ?? run.options[0];
  if (option === undefined) {
    throw new Error("There is nowhere to go");
  }
  return option;
}

function preferredChoice(run: Run, level: Level, choices: Choice[], random: Random): Choice | undefined {
  const repairs = choices.find((choice) => /recover|repair/i.test(choice.effect));
  if (run.si < maxSi(run) * 0.6 && repairs !== undefined) {
    return repairs;
  }
  switch (level) {
    case "novice":
      return choices[Math.floor(random() * choices.length)];
    case "average":
      return choices[0];
    case "expert":
      return (
        choices.find(({ effect }) => /part|scrap/i.test(effect) && !/damage/i.test(effect)) ?? choices.at(-1)
      );
  }
}

export function takeEncounter(run: Run, option: EncounterOption, { level }: Person, random: Random): void {
  const affordable = findEncounter(option.encounter).choices.filter((choice) => (choice.cost ?? 0) <= run.scrap);
  const choice = preferredChoice(run, level, affordable, random);
  if (choice === undefined) {
    throw new Error(`Nothing in ${option.encounter} is affordable`);
  }
  run.scrap -= choice.cost ?? 0;
  const outcome = choice.apply(run, random);
  finishEncounter(run, option.encounter, random, outcome.stops);
}

// The workshop

/** Buys what it can, in this order, and keeps some scrap. */
function buyUpgrades(run: Run, order: UpgradeId[], reserve: number): void {
  for (const id of order) {
    const upgrade = upgrades.find((u) => u.id === id)!;
    const price = upgradePrice(run, upgrade);
    if (price !== null && run.scrap >= price + reserve) {
      buyUpgrade(run, upgrade);
    }
  }
}

/** The order in which the screen shows them. */
const shownUpgrades = upgrades.map((upgrade) => upgrade.id);
const expertUpgrades: UpgradeId[] = ["mount", "plating", "hull", "bay", "socket", "rack"];

function installBoards(run: Run, level: Level): void {
  for (const id of [...run.newBoards]) {
    if (run.boards.length < boardSlots(run)) {
      installBoard(run, id, null);
    } else if (level === "average") {
      // It collects boards that go together.
      const alone = run.boards.find((other) => partnerOf(other, run.boards) === undefined);
      if (alone !== undefined && partnerOf(id, run.boards) !== undefined) {
        installBoard(run, id, alone);
      }
    } else if (level === "expert") {
      const worst = bestOf(run.boards, boardRank);
      if (worst !== undefined && boardRank(id) < boardRank(worst)) {
        installBoard(run, id, worst);
      }
    }
  }
}

/** A novice repairs first, and then does what each lit button offers. */
function useLitButtons(run: Run, random: Random): void {
  buyRepair(run, maxSi(run));
  const value = (part: Part) => worth(part, "novice", run.area);
  for (const part of [...run.salvage]) {
    const { kind } = modelOf(part);
    const weakest = bestOf(partsOfKind(run, kind), (p) => -value(p));
    if (weakest === undefined || partsOfKind(run, kind).length < slotsFor(run, kind)) {
      // Components that do no damage look less important.
      if (kind === "weapon" || kind === "module" || random() < 0.6) {
        equip(run, part, null);
      }
    } else if (kind === "weapon" ? value(part) > value(weakest) : partCondition(weakest) < 0.35) {
      equip(run, part, weakest);
    }
  }
  if (run.scrap >= 40) {
    buyUpgrades(run, shownUpgrades, 0);
  }
}

/** What an expert deals with first.  A new robot has no radiator and no sensors. */
const urgentKinds: PartKind[] = ["radiator", "sensors", "generator", "weapon", "legs", "module"];

function equipBest(run: Run, { level, plan }: Person): void {
  const value = (part: Part) => worth(part, level, run.area);
  const urgency = (part: Part) => urgentKinds.indexOf(modelOf(part).kind);
  for (let pass = 0; pass < 3; pass++) {
    const parts = [...run.salvage, ...run.spares].sort((a, b) => value(b) - value(a));
    if (level === "expert" && pass === 0) {
      parts.sort((a, b) => urgency(a) - urgency(b));
    }
    for (const part of parts) {
      const { kind } = modelOf(part);
      const current = partsOfKind(run, kind);
      const weakest = bestOf(current, (p) => -value(p));
      if (current.length < slotsFor(run, kind)) {
        equip(run, part, null);
      } else if (plan === "favorites" && kind === "weapon") {
        continue; // It keeps its weapons for as long as they work.
      } else if (weakest !== undefined && value(part) > value(weakest)) {
        equip(run, part, weakest);
      }
    }
  }
  for (const part of [...run.salvage].sort((a, b) => value(b) - value(a))) {
    if (sparesUsed(run) < spareSlots(run)) {
      stow(run, part);
    } else {
      breakDown(run, part);
    }
  }
}

export function useWorkshop(run: Run, person: Person, random: Random): void {
  const { level } = person;
  installBoards(run, level);
  if (level === "novice") {
    useLitButtons(run, random);
    return;
  }
  equipBest(run, person);
  for (const part of run.parts.filter((p) => partCondition(p) < 0.5)) {
    buyPartRepair(run, part);
  }
  // An expert repairs as much as the next fight needs.
  const enough = level === "average" ? 0.75 : isBossStop(run) ? 0.9 : 0.65;
  buyRepair(run, Math.max(0, maxSi(run) * enough - run.si));
  buyUpgrades(run, level === "expert" ? expertUpgrades : shownUpgrades, 10);
  buyRepair(run, maxSi(run));
}

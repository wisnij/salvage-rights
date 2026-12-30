// A whole run: the route, the player's robot, salvage, and scrap.

import { areaAt, areas, stopsPerArea } from "./areas.ts";
import { findDifficulty, type DifficultyId } from "./difficulty.ts";
import { encounters } from "./encounters.ts";
import { enemyDesigns, findEnemy, type EnemyDesign, type Habits } from "./enemies.ts";
import type { Fight, FighterSpec, Random } from "./fight.ts";
import { boardScrap, chooseBoards, findBoard, type BoardId } from "./boards.ts";
import {
  isFresh,
  makeFresh,
  assignSlots,
  bySlot,
  createPart,
  fitsPower,
  freeSlot,
  isWorking,
  modelOf,
  partModels,
  powerSupply,
  powerUsed,
  reserveUids,
  type Part,
  type PartKind,
} from "./parts.ts";

export type UpgradeId = "hull" | "plating" | "mount" | "bay" | "socket" | "rack";

export interface Upgrade {
  id: UpgradeId;
  name: string;
  effect: string;
  /** The cost of each level. */
  costs: number[];
}

export const upgrades: readonly Upgrade[] = [
  {
    id: "hull",
    name: "Reinforced spine",
    effect: "+25 maximum SI, and repairs 25 SI",
    costs: [30, 50, 75, 100],
  },
  {
    id: "plating",
    name: "Welded armor",
    effect: "+1 armor, which reduces every hit",
    costs: [45, 90],
  },
  {
    id: "mount",
    name: "Shoulder mount",
    effect: "A third weapon slot",
    costs: [70],
  },
  {
    id: "bay",
    name: "Module bay",
    effect: "A second module slot",
    costs: [50],
  },
  {
    id: "socket",
    name: "Board socket",
    effect: "One more control board slot",
    costs: [35, 60],
  },
  {
    id: "rack",
    name: "Cargo rack",
    effect: "One more spare slot",
    costs: [25, 45],
  },
];

export interface FightOption {
  type: "fight";
  enemy: string;
  si: number;
  parts: Part[];
  spares: Part[];
  /** The control boards that the player gets for winning. */
  boards: BoardId[];
}

export interface EncounterOption {
  type: "encounter";
  encounter: string;
}

export type StopOption = FightOption | EncounterOption;

export interface RunStats {
  fightsWon: number;
  partsTaken: number;
  scrapFound: number;
  fightSeconds: number;
  perfects: number;
  /** Components torn off in fights. */
  tears: number;
  /** How the player fights.  The last enemy copies it. */
  shotsFaced: number;
  shotsEvaded: number;
  frameShots: number;
  partShots: number;
}

/** Plain data, so that it can be saved. */
export interface Run {
  version: number;
  difficulty: DifficultyId;
  area: number;
  stop: number;
  phase: "choose" | "workshop" | "lost" | "won";
  si: number;
  scrap: number;
  parts: Part[];
  spares: Part[];
  /** Parts from the last fight that the player has not dealt with yet. */
  salvage: Part[];
  /** Installed control boards. */
  boards: BoardId[];
  /** Boards in spare slots, which components use too. */
  spareBoards: BoardId[];
  /** Boards from the last fight that the player has not dealt with yet. */
  newBoards: BoardId[];
  levels: Record<UpgradeId, number>;
  options: StopOption[];
  /** Enemies and encounters that have already appeared. */
  seen: string[];
  stats: RunStats;
}

export const runVersion = 2;
const baseSi = 130;
const siPerHull = 25;
export const siPerScrap = 4;
/** The cost to repair a component, as a share of its scrap value. */
const partRepairFactor = 0.6;
const firstWeaponCondition = 0.75;

function noStats(): RunStats {
  return {
    fightsWon: 0,
    partsTaken: 0,
    scrapFound: 0,
    fightSeconds: 0,
    perfects: 0,
    tears: 0,
    shotsFaced: 0,
    shotsEvaded: 0,
    frameShots: 0,
    partShots: 0,
  };
}

function noLevels(): Record<UpgradeId, number> {
  return { hull: 0, plating: 0, mount: 0, bay: 0, socket: 0, rack: 0 };
}

export function startRun(random: Random, difficulty: DifficultyId = "normal"): Run {
  const run: Run = {
    version: runVersion,
    difficulty,
    area: 0,
    stop: 0,
    phase: "choose",
    si: baseSi,
    scrap: 12,
    parts: assignSlots([createPart("cell"), createPart("walker")]),
    spares: [],
    salvage: [],
    boards: [],
    spareBoards: [],
    newBoards: [],
    levels: noLevels(),
    options: [],
    seen: [],
    stats: noStats(),
  };
  run.options = createOptions(run, random);
  return run;
}

// The robot

export function maxSi(run: Run): number {
  return baseSi + run.levels.hull * siPerHull;
}

export function slotsFor(run: Run, kind: PartKind): number {
  switch (kind) {
    case "weapon":
      return 2 + run.levels.mount;
    case "module":
      return 1 + run.levels.bay;
    default:
      return 1;
  }
}

export function boardSlots(run: Run): number {
  return 2 + run.levels.socket;
}

/** How many spares fit, components and control boards together. */
export function spareSlots(run: Run): number {
  return 2 + run.levels.rack;
}

export function sparesUsed(run: Run): number {
  return run.spares.length + run.spareBoards.length;
}

/** The equipped parts of one kind, in the order of their slots. */
export function partsOfKind(run: Run, kind: PartKind): Part[] {
  return run.parts.filter((part) => modelOf(part).kind === kind).sort(bySlot);
}

/** The equipped parts after a change, or a reason that it is not allowed. */
export function planEquip(
  run: Run,
  part: Part,
  replaced: Part | null,
): Part[] | string {
  const { kind } = modelOf(part);
  const parts = [...run.parts.filter((p) => p !== replaced), part];
  if (parts.filter((p) => modelOf(p).kind === kind).length > slotsFor(run, kind)) {
    return "There is no free slot";
  }
  if (!fitsPower(parts)) {
    return `Needs ${powerUsed(parts)} power, but only ${powerSupply(parts)} is available`;
  }
  return parts;
}

/**
 * Equips a spare or salvaged part, in the slot of the part that it replaces or in
 * the first free slot.  The part that it replaces takes its place in the list.
 * Returns a reason if this is not allowed.
 */
export function equip(run: Run, part: Part, replaced: Part | null): string | null {
  const plan = planEquip(run, part, replaced);
  if (typeof plan === "string") {
    return plan;
  }
  const list = run.spares.includes(part) ? run.spares : run.salvage;
  const index = list.indexOf(part);
  if (index < 0) {
    return "You do not have this part";
  }
  if (list === run.salvage) {
    run.stats.partsTaken += 1;
  }
  if (replaced === null) {
    part.slot = freeSlot(run.parts, modelOf(part).kind);
    list.splice(index, 1);
  } else {
    part.slot = replaced.slot;
    replaced.slot = null;
    list.splice(index, 1, replaced);
  }
  run.parts = plan;
  return null;
}

/** Moves an equipped or salvaged part to a spare slot. */
export function stow(run: Run, part: Part): string | null {
  if (sparesUsed(run) >= spareSlots(run)) {
    return "Your spare slots are full";
  }
  if (run.parts.includes(part)) {
    const rest = run.parts.filter((p) => p !== part);
    if (modelOf(part).kind === "generator" && !fitsPower(rest)) {
      return "The rest of your parts need this generator";
    }
    run.parts = rest;
  } else {
    run.salvage = run.salvage.filter((p) => p !== part);
    run.stats.partsTaken += 1;
  }
  part.slot = null;
  run.spares.push(part);
  return null;
}

// Control boards

/** All boards that the player has, installed or not. */
export function ownedBoards(run: Run): BoardId[] {
  return [...run.boards, ...run.spareBoards, ...run.newBoards];
}

/**
 * Installs a new or spare board, in a free slot or in place of another one.  The
 * board that it replaces takes its place in the list.  Returns a reason if this is
 * not allowed.
 */
export function installBoard(run: Run, id: BoardId, replaced: BoardId | null): string | null {
  const list = run.spareBoards.includes(id) ? run.spareBoards : run.newBoards;
  const index = list.indexOf(id);
  if (index < 0) {
    return "You do not have this board";
  }
  if (run.boards.includes(id)) {
    return "This board is already installed";
  }
  if (replaced !== null && run.boards.includes(replaced)) {
    run.boards = [...run.boards.filter((other) => other !== replaced), id];
    list.splice(index, 1, replaced);
    return null;
  }
  if (run.boards.length >= boardSlots(run)) {
    return "There is no free slot";
  }
  run.boards = [...run.boards, id];
  list.splice(index, 1);
  return null;
}

/** Moves an installed or new board to a spare slot. */
export function stowBoard(run: Run, id: BoardId): string | null {
  if (sparesUsed(run) >= spareSlots(run)) {
    return "Your spare slots are full";
  }
  if (run.boards.includes(id)) {
    run.boards = run.boards.filter((other) => other !== id);
  } else {
    run.newBoards = run.newBoards.filter((other) => other !== id);
  }
  run.spareBoards.push(id);
  return null;
}

export function scrapBoard(run: Run, id: BoardId): string | null {
  // If the player somehow has two, the new one goes first.
  const list = [run.newBoards, run.spareBoards, run.boards].find((boards) => boards.includes(id));
  if (list === undefined) {
    return "You do not have this board";
  }
  list.splice(list.indexOf(id), 1);
  gainScrap(run, boardScrap);
  return null;
}

// Scrap

export function scrapValue(part: Part): number {
  const model = modelOf(part);
  const condition = part.durability / model.durability;
  return Math.max(1, Math.round(model.scrap * (0.35 + 0.65 * condition) * 0.6));
}

export function gainScrap(run: Run, amount: number): void {
  run.scrap += amount;
  run.stats.scrapFound += amount;
}

export function breakDown(run: Run, part: Part): string | null {
  if (run.parts.includes(part)) {
    const rest = run.parts.filter((p) => p !== part);
    if (modelOf(part).kind === "generator" && !fitsPower(rest)) {
      return "The rest of your parts need this generator";
    }
    run.parts = rest;
  }
  run.spares = run.spares.filter((p) => p !== part);
  run.salvage = run.salvage.filter((p) => p !== part);
  gainScrap(run, scrapValue(part));
  return null;
}

/** Scrap to repair a component, in proportion to its damage. */
export function partRepairPrice(part: Part): number {
  const model = modelOf(part);
  const damage = 1 - part.durability / model.durability;
  return Math.ceil(partRepairFactor * model.scrap * damage);
}

/** True if a component is damaged and has not had its one repair. */
export function needsPartRepair(part: Part): boolean {
  return isWorking(part) && !part.patched && part.durability < modelOf(part).durability;
}

export function buyPartRepair(run: Run, part: Part): boolean {
  const price = partRepairPrice(part);
  if (!needsPartRepair(part) || run.scrap < price) {
    return false;
  }
  run.scrap -= price;
  part.durability = modelOf(part).durability;
  part.patched = true;
  return true;
}

/** Scrap for a repair of up to `amount` SI, limited by need and by scrap. */
export function repairPrice(run: Run, amount: number): number {
  const needed = Math.ceil(Math.min(amount, maxSi(run) - run.si) / siPerScrap);
  return Math.max(0, Math.min(run.scrap, needed));
}

export function heal(run: Run, amount: number): void {
  run.si = Math.min(maxSi(run), run.si + amount);
}

export function buyRepair(run: Run, amount: number): void {
  const price = repairPrice(run, amount);
  run.scrap -= price;
  heal(run, price * siPerScrap);
}

export function upgradePrice(run: Run, upgrade: Upgrade): number | null {
  return upgrade.costs[run.levels[upgrade.id]] ?? null;
}

export function buyUpgrade(run: Run, upgrade: Upgrade): boolean {
  const price = upgradePrice(run, upgrade);
  if (price === null || price > run.scrap) {
    return false;
  }
  run.scrap -= price;
  run.levels[upgrade.id] += 1;
  if (upgrade.id === "hull") {
    heal(run, siPerHull);
  }
  return true;
}

// The route

export function isBossStop(run: Run): boolean {
  return run.stop === stopsPerArea - 1;
}

function pick<T>(items: T[], random: Random): T | undefined {
  return items[Math.floor(random() * items.length)];
}

function createFightOption(
  run: Run,
  design: EnemyDesign,
  random: Random,
  boards: BoardId[] = [],
): FightOption {
  const partIds = [...design.parts];
  // Some enemies carry an unexpected part, which keeps salvage surprising.
  if (design.rank === "normal" && run.area > 0 && random() < 0.4) {
    const index = Math.floor(random() * partIds.length);
    const kind = partModels.get(partIds[index] ?? "")?.kind;
    const other = pick(
      [...partModels.values()].filter(
        (m) => m.kind === kind && !partIds.includes(m.id),
      ),
      random,
    );
    if (other !== undefined) {
      partIds[index] = other.id;
    }
  }
  const growth = design.rank === "boss" ? 1 : 0.92 + 0.09 * run.stop;
  return {
    type: "fight",
    enemy: design.id,
    si: Math.round(
      design.si * growth * areaAt(run.area).enemySi * findDifficulty(run.difficulty).enemySi,
    ),
    parts: assignSlots(
      partIds.map((id) => {
        // The first enemy's weapon is worn, so that a new player soon tears it off.
        const worn = run.area === 0 && run.stop === 0 && partModels.get(id)?.kind === "weapon";
        return createPart(id, worn ? firstWeaponCondition : 1, design.style);
      }),
    ),
    spares: (design.spares ?? []).map((id) => createPart(id, 1, design.style)),
    boards,
  };
}

/** The enemy that is a copy of the player's robot. */
const copyId = "berth";
const copySi = 1.15;

/** Models that the copy gets if the player has nothing of a kind. */
const copyBasics: [PartKind, string][] = [
  ["generator", "drum"],
  ["radiator", "loop"],
  ["legs", "walker"],
  ["sensors", "optics"],
];

/** Gives the last enemy the components that the player has now. */
function updateCopy(run: Run): void {
  const option = run.options.find((o) => o.type === "fight" && o.enemy === copyId);
  if (option?.type !== "fight") {
    return;
  }
  const copy = (part: Part): Part => ({ ...createPart(part.model, 1, part.origin), slot: part.slot });
  const own = (kind: PartKind): Part[] =>
    partsOfKind(run, kind).sort((a, b) => modelOf(b).scrap - modelOf(a).scrap);
  const guns = own("weapon").slice(0, 3).map(copy);
  for (const id of ["lancet", "longhammer"]) {
    if (guns.length < 2) {
      guns.push(createPart(id));
    }
  }
  const others = copyBasics.flatMap(([kind, basic]) => {
    const parts = own(kind).map(copy);
    return parts.length > 0 ? parts : [createPart(basic)];
  });
  option.parts = assignSlots([...guns, ...others, ...own("module").slice(0, 1).map(copy)]);
  option.spares = run.spares.map((part) => createPart(part.model, 1, part.origin));
  option.si = Math.round(maxSi(run) * copySi * findDifficulty(run.difficulty).enemySi);
}

export function createOptions(run: Run, random: Random): StopOption[] {
  const local = enemyDesigns.filter((enemy) => enemy.area === run.area);
  if (isBossStop(run)) {
    return local
      .filter((enemy) => enemy.rank === "boss")
      .map((enemy) =>
        createFightOption(run, enemy, random, enemy.board === undefined ? [] : [enemy.board]),
      );
  }

  const firstStop = run.area === 0 && run.stop === 0;
  // The player has not dealt with the boards of the last fight yet.
  const owned = ownedBoards(run);
  const offered: BoardId[] = [];
  const takeBoards = (count: number, related: boolean): BoardId[] => {
    // The first fight has enough to learn without them.
    const chosen = firstStop ? [] : chooseBoards(count, owned, offered, related, random);
    offered.push(...chosen);
    return chosen;
  };

  const options: StopOption[] = [];
  const normal = local.filter((enemy) => enemy.rank === "normal");
  const fresh = normal.filter((enemy) => !run.seen.includes(enemy.id));
  const known = normal.filter((enemy) => run.seen.includes(enemy.id));
  while (options.length < 2) {
    const pool = fresh.length > 0 ? fresh : known;
    const enemy = pick(pool, random);
    if (enemy === undefined) {
      break;
    }
    pool.splice(pool.indexOf(enemy), 1);
    options.push(createFightOption(run, enemy, random, takeBoards(1, options.length === 0)));
  }

  const elite = local.find(
    (enemy) => enemy.rank === "elite" && !run.seen.includes(enemy.id),
  );
  const encounter = pick(
    encounters.filter(
      (e) =>
        !run.seen.includes(e.id) &&
        (e.area === undefined || e.area === run.area),
    ),
    random,
  );
  // The elite waits until later in the first area, when the player has a weapon.
  const offerElite =
    elite !== undefined &&
    (run.area === 0 ? run.stop === 2 : random() < 0.45);
  if (offerElite) {
    options.push(createFightOption(run, elite, random, takeBoards(2, true)));
  } else if (encounter !== undefined && !firstStop) {
    options.push({ type: "encounter", encounter: encounter.id });
  }
  return options;
}

export function playerSpec(run: Run): FighterSpec {
  return {
    name: "You",
    si: run.si,
    maxSi: maxSi(run),
    armor: run.levels.plating,
    parts: run.parts,
    spares: run.spares,
    boards: run.boards,
    weaponSlots: slotsFor(run, "weapon"),
    moduleSlots: slotsFor(run, "module"),
    perfectSeconds: findDifficulty(run.difficulty).perfectSeconds,
  };
}

export function enemySpec(run: Run, option: FightOption): FighterSpec {
  const design = findEnemy(option.enemy);
  const difficulty = findDifficulty(run.difficulty);
  return {
    name: design.name,
    si: option.si,
    maxSi: option.si,
    armor: design.id === copyId ? run.levels.plating : design.armor,
    getsUp: design.id === copyId,
    // The first fight has enough to learn without it.
    guards: !(run.area === 0 && run.stop === 0),
    parts: option.parts,
    spares: option.spares,
    thermalTaken: design.thermalTaken,
    shockTaken: design.shockTaken,
    damageDealt: difficulty.enemyDamage * areaAt(run.area).enemyDamage,
    haste: difficulty.enemyHaste,
    steadySeconds: difficulty.steadySeconds,
  };
}

/** How an enemy behaves at the difficulty of this run. */
export function enemyHabits(run: Run, design: EnemyDesign): Habits {
  const { aimTime, attackDelay, trickPace, extraAims, extraEvades } = findDifficulty(run.difficulty);
  const { shotsFaced, shotsEvaded, frameShots, partShots } = run.stats;
  const share = (part: number, all: number, low: number, high: number): number =>
    Math.min(high, Math.max(low, all > 0 ? part / all : low));
  const copied =
    design.id === copyId
      ? {
          evades: share(shotsEvaded, shotsFaced, 0.2, 0.6),
          frameFocus: share(frameShots, frameShots + partShots, 0.3, 0.75),
        }
      : {};
  const habits = { ...design.habits, ...copied };
  return {
    ...habits,
    aimsAtOnce: habits.aimsAtOnce + extraAims,
    evades: habits.evades > 0 ? habits.evades + extraEvades : 0,
    // The first enemy of a run has nothing but normal attacks.
    trick: run.area === 0 && run.stop === 0 ? undefined : design.trick,
    trickPace,
    trickTime: aimTime,
    aimFactor: design.habits.aimFactor * aimTime,
    delayFactor: (design.habits.delayFactor ?? 1) * attackDelay,
  };
}

/** Scrap for winning, before any parts are broken down. */
export function reward(run: Run, design: EnemyDesign): number {
  const bonus = { normal: 0, elite: 14, boss: 24 }[design.rank];
  return 10 + run.area * 4 + bonus;
}

function moveOn(run: Run, random: Random, stops = 1): void {
  run.stop = Math.min(run.stop + stops, stopsPerArea - 1);
  run.options = createOptions(run, random);
}

/** Applies the result of a fight, and moves on if the player won. */
export function finishFight(
  run: Run,
  option: FightOption,
  fight: Fight,
  random: Random,
): void {
  const design = findEnemy(option.enemy);
  run.seen.push(design.id);
  run.stats.fightSeconds += fight.time;
  run.stats.perfects += fight.tally.perfects;
  run.stats.tears += fight.tally.tears;
  run.stats.shotsFaced += fight.tally.faced;
  run.stats.shotsEvaded += fight.tally.evades;
  run.stats.frameShots += fight.tally.frameShots;
  run.stats.partShots += fight.tally.partShots;
  run.si = Math.ceil(fight.player.si);
  run.parts = fight.player.parts.filter(isWorking);
  run.spares = fight.player.spares.filter(isWorking);
  if (fight.winner !== "player") {
    run.phase = "lost";
    return;
  }
  run.stats.fightsWon += 1;
  gainScrap(run, reward(run, design));
  run.salvage = [...fight.haul, ...fight.enemy.parts, ...fight.enemy.spares].filter(isWorking);
  for (const part of run.parts.filter(isFresh)) {
    part.fresh = (part.fresh ?? 0) - 1;
  }
  for (const part of run.salvage) {
    // The player's own weapon can be here, if it was stolen and did not fit any more.
    if (part.fresh === undefined) {
      makeFresh(part);
    }
    part.slot = null;
    part.durability = Math.max(1, Math.round(part.durability));
  }
  for (const part of [...run.parts, ...run.spares]) {
    part.durability = Math.ceil(part.durability);
  }
  run.newBoards = [...option.boards];
  run.phase = "workshop";
  if (design.rank !== "boss") {
    moveOn(run, random);
    return;
  }
  if (run.area === areas.length - 1) {
    run.phase = "won";
    return;
  }
  run.area += 1;
  run.stop = 0;
  heal(run, Math.round(maxSi(run) * 0.35));
  run.options = createOptions(run, random);
}

/** Leaves an encounter.  Some of them skip a stop. */
export function finishEncounter(
  run: Run,
  id: string,
  random: Random,
  stops = 1,
): void {
  run.seen.push(id);
  run.phase = "workshop";
  moveOn(run, random, stops);
}

/**
 * Breaks down unclaimed salvage and returns to the route.  Boards that still fit
 * are installed.
 */
export function leaveWorkshop(run: Run): void {
  for (const board of [...run.newBoards]) {
    if (installBoard(run, board, null) !== null) {
      scrapBoard(run, board);
    }
  }
  for (const part of [...run.salvage]) {
    breakDown(run, part);
  }
  run.phase = "choose";
  updateCopy(run);
}

/** Reads a saved run, or returns null if it cannot be used. */
export function parseRun(text: string | null): Run | null {
  if (text === null) {
    return null;
  }
  try {
    // Runs that were saved before there was a choice of difficulty are normal.
    const run = { difficulty: "normal", ...(JSON.parse(text) as object) } as Run;
    if (run.version !== runVersion) {
      return null;
    }
    run.stats = { ...noStats(), ...run.stats };
    run.levels = { ...noLevels(), ...run.levels };
    findDifficulty(run.difficulty); // Throws if it is unknown.
    const parts = [
      ...run.parts,
      ...run.spares,
      ...run.salvage,
      ...run.options.flatMap((option) =>
        option.type === "fight" ? [...option.parts, ...option.spares] : [],
      ),
    ];
    // Runs that were saved before there were boards have none.
    run.boards ??= [];
    run.spareBoards ??= [];
    run.newBoards ??= [];
    for (const option of run.options) {
      if (option.type === "fight") {
        option.boards ??= [];
        option.boards.forEach(findBoard); // Throws if one no longer exists.
      }
    }
    ownedBoards(run).forEach(findBoard);
    parts.forEach(modelOf); // Throws if a component no longer exists.
    // Older runs have no slots, and used the order of the parts instead.
    parts.forEach((part) => (part.slot ??= null));
    assignSlots(run.parts);
    for (const option of run.options) {
      if (option.type === "fight") {
        assignSlots(option.parts);
      }
    }
    areaAt(run.area);
    reserveUids(parts);
    updateCopy(run);
    return run;
  } catch {
    return null;
  }
}

// Control boards: each one changes a rule for the player's robot.

import type { Random } from "./fight.ts";

export type BoardFamily = "evade" | "heat" | "fist" | "wreck" | "boss";

export interface Board {
  id: BoardId;
  name: string;
  family: BoardFamily;
  effect: string;
}

const normalBoards = [
  {
    id: "returnFire",
    name: "Return Fire",
    family: "evade",
    effect: "When you evade perfectly, the shots fly back at the enemy.",
  },
  {
    id: "counterpunch",
    name: "Counterpunch",
    family: "evade",
    effect: "When you evade an attack, your fist strikes back at once.",
  },
  {
    id: "afterburner",
    name: "Afterburner",
    family: "evade",
    effect: "Your weapons charge three times as fast for 2 seconds after you tap Evade.",
  },
  {
    id: "hotBarrels",
    name: "Hot Barrels",
    family: "heat",
    effect: "Past the first mark on your heat bar, your shots do half again as much damage.",
  },
  {
    id: "redline",
    name: "Redline",
    family: "heat",
    effect: "Heat makes your weapons charge faster, not slower.",
  },
  {
    id: "steamValve",
    name: "Steam Valve",
    family: "heat",
    effect: "You can steam the enemy from the first mark on your heat bar.",
  },
  {
    id: "bareKnuckles",
    name: "Bare Knuckles",
    family: "fist",
    effect: "Your fist hits harder for each weapon slot that is empty or destroyed.",
  },
  {
    id: "hardPull",
    name: "Hard Pull",
    family: "fist",
    effect: "Each component that you tear off also hurts the frame.",
  },
  {
    id: "deepMagazine",
    name: "Deep Magazine",
    family: "fist",
    effect: "A weapon that you tear off and hold has two more shots.",
  },
  {
    id: "chainBlast",
    name: "Chain Blast",
    family: "wreck",
    effect: "When you destroy a component, the blast hits all the others.",
  },
  {
    id: "backfire",
    name: "Backfire",
    family: "wreck",
    effect: "A weapon that you interrupt goes off in the enemy's hands.",
  },
  {
    id: "wornIn",
    name: "Worn In",
    family: "wreck",
    effect: "Your badly damaged weapons charge twice as fast.",
  },
] as const;

/** Each boss of an area except the last carries its own. */
const bossBoards = [
  {
    id: "magnet",
    name: "Magnet",
    family: "boss",
    effect: "While the enemy is off balance, you can tear off any weapon, loose or not.",
  },
  {
    id: "slagHeart",
    name: "Slag Heart",
    family: "boss",
    effect: "When you shut down, the heat blasts the enemy and knocks it off balance.",
  },
  {
    id: "stormCaller",
    name: "Storm Caller",
    family: "boss",
    effect: "Lightning strikes the enemy each time that it loses its balance.",
  },
] as const;

export type BoardId = (typeof normalBoards)[number]["id"] | (typeof bossBoards)[number]["id"];

export const boards: Board[] = [...normalBoards, ...bossBoards];

/** Scrap for a board that the player does not want. */
export const boardScrap = 8;

export function findBoard(id: string): Board {
  const board = boards.find((b) => b.id === id);
  if (board === undefined) {
    throw new Error(`There is no board called ${id}`);
  }
  return board;
}

/** Another board of the same family that the player owns, if there is one. */
export function partnerOf(id: BoardId, owned: BoardId[]): Board | undefined {
  const { family } = findBoard(id);
  return owned
    .filter((other) => other !== id)
    .map(findBoard)
    .find((other) => family !== "boss" && other.family === family);
}

/**
 * Picks different boards that the player does not own.  With `related`, the first
 * one goes with a board that the player owns, if any is left.
 */
export function chooseBoards(
  count: number,
  owned: BoardId[],
  taken: BoardId[],
  related: boolean,
  random: Random,
): BoardId[] {
  const pool = normalBoards.map((b) => b.id as BoardId).filter((id) => !owned.includes(id) && !taken.includes(id));
  const chosen: BoardId[] = [];
  while (chosen.length < count && pool.length > 0) {
    const partners = related && chosen.length === 0 ? pool.filter((id) => partnerOf(id, owned) !== undefined) : [];
    const from = partners.length > 0 ? partners : pool;
    const id = from[Math.floor(random() * from.length)]!;
    pool.splice(pool.indexOf(id), 1);
    chosen.push(id);
  }
  return chosen;
}

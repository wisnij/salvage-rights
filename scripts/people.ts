// The simulated players.  They differ in what they know from earlier runs, and not only
// in how fast they are.  Most numbers here are estimates.  Those marked "measured" come from
// the debug log of one experienced player, in a run on Normal and a run on Hard, so they are
// only a little better.

import type { Random } from "../src/rules/fight.ts";

/**
 * How long before the hit people mean to tap Evade when they follow the ring, in seconds.
 * (Measured: the same on Normal and on Hard, although a perfect evade is shorter on Hard.)
 */
export const ringLead = 0.29;

export const levels = ["novice", "average", "expert"] as const;
export type Level = (typeof levels)[number];

/** The chance that a person of each level knows something: novice, average, expert. */
export const lessons = {
  // A tip or a hint says it, but it is easy to forget or to misread.
  /** A loose component only comes off an enemy that is off balance, so do not shoot it. */
  spareLooseParts: [0.35, 0.85, 1],
  /** Hit another spot if the enemy guards this one. */
  avoidGuard: [0.25, 0.75, 1],
  /** Read the heat warnings before firing. */
  readHeat: [0.3, 0.9, 1],
  /** Do what the hints on Easy and Normal say. */
  followHints: [0.6, 0.6, 1],

  // People find this out by playing.
  /**
   * Choose a weapon.  Otherwise the game fires the one that was ready first.  Many people
   * know that they could, but have enough to do in a fight.  (Measured: never.)
   */
  pickWeapon: [0.05, 0.35, 1],
  /** A hit on a weapon that is aiming stops it. */
  interrupt: [0.05, 0.55, 1],
  /** Without sensors, most weapons often miss components. */
  sensorsMatter: [0.15, 0.7, 1],
  /** Do not fire at an enemy that is evading. */
  waitOutEvade: [0.05, 0.45, 0.95],

  // People work this out after many runs.
  /** Choose the weapon and the target together, for the armor and the damage type. */
  matchWeapon: [0, 0.15, 0.95],
  /** What the enemy loses with its radiator, legs, or generator. */
  componentEffects: [0, 0.2, 0.95],
  /** Keep the ready weapons until the enemy attacks, and fire after the evade.  (Measured: often.) */
  holdFire: [0, 0.5, 0.9],
  /** Do not evade a light attack if a heavy one is next. */
  saveEvade: [0, 0.15, 0.9],
  /** Fire, loosen, and tear in the best order while the enemy is off balance. */
  useOffBalance: [0, 0.2, 0.95],
  /** Vent when no weapon is nearly ready, and not when the button lights up. */
  planVents: [0, 0.1, 0.95],
  /** Get very hot on purpose, and put the enemy off balance with steam. */
  steam: [0, 0.1, 0.9],
  /** Heat does not rise in the last stand. */
  freeLastStand: [0, 0.15, 0.9],

  // The answers to tricks.  Bosses come late, so fewer people know theirs.
  lockedShot: [0.3, 0.8, 1],
  overload: [0.3, 0.8, 1],
  playDead: [0.4, 0.9, 1],
  pour: [0.05, 0.45, 1],
  storm: [0.05, 0.45, 1],
} as const satisfies Record<string, readonly [number, number, number]>;
export type Lesson = keyof typeof lessons;

/**
 * What tells a person to tap Evade: the notice that the enemy aims, the button when it
 * turns yellow or white, or the ring, which shows the moment in advance.
 */
export type Cue = "notice" | "yellow" | "white" | "ring";
/** When a person rushes a weapon. */
export type RushHabit = "never" | "bored" | "purpose" | "always";
/** What a person shoots at, without a better idea. */
export type Focus = "frame" | "weapons";

type Shares<T> = readonly (readonly [T, number])[];

const cues: Record<Level, Shares<Cue>> = {
  novice: [["notice", 0.3], ["yellow", 0.6], ["white", 0.1]],
  average: [["notice", 0.05], ["yellow", 0.25], ["white", 0.35], ["ring", 0.35]],
  expert: [["white", 0.1], ["ring", 0.9]],
};
const rushHabits: Record<Level, Shares<RushHabit>> = {
  novice: [["never", 0.65], ["bored", 0.35]],
  // Measured: never.
  average: [["never", 0.5], ["bored", 0.4], ["purpose", 0.1]],
  expert: [["bored", 0.05], ["purpose", 0.95]],
};
const focuses: Record<Level, Shares<Focus>> = {
  novice: [["frame", 0.7], ["weapons", 0.3]],
  average: [["frame", 0.3], ["weapons", 0.7]],
  expert: [["weapons", 1]],
};

/** How fast and how reliable a person is, apart from what they know. */
export interface Hands {
  /** The median time to choose the next action, in seconds. */
  choice: number;
  /** The median time to react to something expected, in seconds. */
  signal: number;
  /** How much these times vary. */
  spread: number;
  /** How far a tap that follows the ring is off, in seconds.  Measured: 0.3. */
  ringError: number;
  /** Chance to miss an attack that starts during another choice. */
  missesThreat: number;
  /** Chance to miss that something can be torn off. */
  missesTear: number;
  /** Multiplies the times when SI is low. */
  panic: number;
}

const handsOf: Record<Level, Hands> = {
  novice: { choice: 0.9, signal: 0.6, spread: 0.35, ringError: 0.35, missesThreat: 0.25, missesTear: 0.4, panic: 1.25 },
  average: { choice: 0.65, signal: 0.45, spread: 0.3, ringError: 0.3, missesThreat: 0.1, missesTear: 0, panic: 1.1 },
  expert: { choice: 0.4, signal: 0.32, spread: 0.22, ringError: 0.2, missesThreat: 0.02, missesTear: 0, panic: 1 },
};

/**
 * Average players who only ever do one thing.  They should not win more often than an
 * average player who varies.
 */
export const plans = ["favorites", "frame", "weapons", "rush", "interrupt", "evade"] as const;
export type Plan = (typeof plans)[number];

/** One person.  What they know does not change during a run. */
export interface Person {
  level: Level;
  knows: ReadonlySet<Lesson>;
  cue: Cue;
  rushHabit: RushHabit;
  focus: Focus;
  hands: Hands;
  plan: Plan | null;
}

function draw<T>(shares: Shares<T>, random: Random): T {
  let at = random();
  for (const [value, share] of shares) {
    at -= share;
    if (at < 0) {
      return value;
    }
  }
  return shares.at(-1)![0];
}

export function createPerson(level: Level, plan: Plan | null, random: Random): Person {
  const index = levels.indexOf(level);
  const names = Object.keys(lessons) as Lesson[];
  return {
    level,
    knows: new Set(names.filter((name) => random() < lessons[name][index]!)),
    cue: draw(cues[level], random),
    rushHabit: plan === "rush" ? "always" : draw(rushHabits[level], random),
    focus: plan === "frame" || plan === "weapons" ? plan : draw(focuses[level], random),
    hands: handsOf[level],
    plan,
  };
}

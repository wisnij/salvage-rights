// Compares real players, from the files that "Save debug log" gives, with the simulated ones.
// Usage: npm run compare -- <file>...

import { readFileSync } from "node:fs";
import { difficulties, type DifficultyId } from "../src/rules/difficulty.ts";
import { startRun } from "../src/rules/run.ts";
import { recordFight, type Action, type FightRecord } from "../src/debugLog.ts";
import { createPerson, levels, type Level } from "./people.ts";
import { playRun, seeded } from "./playRun.ts";

declare const process: { argv: string[] };

const runsPerLevel = 60;
/** Fewer examples than this say little about a person. */
const fewExamples = 10;

/** The fights of one kind of player, sorted into what the measurements need. */
class Habits {
  readonly fights: FightRecord[];
  readonly actions: Action[];

  constructor(fights: FightRecord[]) {
    this.fights = fights;
    this.actions = fights.flatMap((fight) => fight.actions);
  }

  of<T extends Action["type"]>(type: T): Extract<Action, { type: T }>[] {
    return this.actions.filter((action): action is Extract<Action, { type: T }> => action.type === type);
  }

  get shots() {
    return this.of("fire");
  }

  get attacks() {
    return this.fights.flatMap((fight) => fight.attacks);
  }

  get offBalances() {
    return this.fights.flatMap((fight) => fight.offBalances);
  }

  /** Evades of an attack, and not of nothing. */
  get evades() {
    return this.of("evade").flatMap((evade) =>
      evade.first === null || evade.last === null ? [] : [{ ...evade, first: evade.first, last: evade.last }],
    );
  }
}

interface Measured {
  text: string;
  /** How many examples it comes from. */
  examples: number;
}

/** The share of the items for which something is true. */
function share<T>(items: T[], isTrue: (item: T) => boolean): Measured {
  const count = items.filter(isTrue).length;
  return { text: items.length === 0 ? "–" : `${Math.round((100 * count) / items.length)}%`, examples: items.length };
}

/** The middle half of the values, which shows how much they vary. */
function middle(values: number[], digits: number): Measured {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (part: number) => sorted[Math.floor(part * (sorted.length - 1))]?.toFixed(digits);
  return { text: sorted.length === 0 ? "–" : `${at(0.25)} ${at(0.5)} ${at(0.75)}`, examples: sorted.length };
}

function perFight(habits: Habits, count: number): Measured {
  const { length } = habits.fights;
  return { text: length === 0 ? "–" : (count / length).toFixed(1), examples: length };
}

const measurements: [string, (habits: Habits) => Measured][] = [
  ["Fights won", (h) => share(h.fights.filter((f) => f.winner !== null), (f) => f.winner === "player")],
  ["Seconds per fight", (h) => middle(h.fights.map((f) => f.seconds), 0)],
  ["Shots at the frame", (h) => share(h.shots, (s) => s.targetKind === "frame")],
  ["Shots at weapons", (h) => share(h.shots, (s) => s.targetKind === "weapon")],
  ["Not the first weapon, of shots with a choice", (h) => share(h.shots.filter((s) => s.ready > 1), (s) => !s.isFirst)],
  ["Seconds that a weapon was ready", (h) => middle(h.shots.map((s) => s.waited), 1)],
  ["Shots at a guarded spot", (h) => share(h.shots, (s) => s.isGuarded)],
  ["Shots at an enemy that evades", (h) => share(h.shots, (s) => s.isEvading)],
  ["Shots at a loose part, enemy not off balance", (h) => share(h.shots.filter((s) => !s.isOffBalance), (s) => s.isLoose)],
  ["Shots at a weapon that aims", (h) => share(h.shots, (s) => s.isAiming)],
  ["Shots at components, without sensors", (h) => share(h.shots.filter((s) => !s.hasSensors), (s) => s.target !== "frame")],
  ["Attacks that were evaded, if possible", (h) => share(h.attacks.filter((a) => a.couldEvade), (a) => a.wasEvaded)],
  ["Seconds before the hit, at the evade", (h) => middle(h.evades.map((e) => e.first), 2)],
  ["Evades that ended too early", (h) => share(h.evades, (e) => e.last > e.lasts)],
  ["Perfect evades", (h) => share(h.evades, (e) => e.isPerfect)],
  ["Parts torn off, when possible", (h) => share(h.offBalances.filter((o) => o.couldTear), (o) => o.didTear)],
  ["Seconds off balance before a tear", (h) => middle(h.of("tear").flatMap((t) => t.after ?? []), 1)],
  ["Heat at a shot", (h) => middle(h.shots.map((s) => s.heat), 0)],
  ["Heat at a vent", (h) => middle(h.of("vent").map((v) => v.heat), 0)],
  ["Vents with steam", (h) => share(h.of("vent"), (v) => v.isSteam)],
  ["Vents with a weapon ready", (h) => share(h.of("vent"), (v) => v.ready > 0)],
  ["Shutdowns per fight", (h) => perFight(h, h.fights.reduce((sum, f) => sum + f.shutdowns, 0))],
  ["Rushes per fight", (h) => perFight(h, h.of("rush").length)],
  ["Charge at a rush", (h) => middle(h.of("rush").map((r) => r.charge), 2)],
];

/** The fights of many simulated people of one level. */
function simulated(level: Level, difficulty: DifficultyId): Habits {
  const fights: FightRecord[] = [];
  for (let i = 0; i < runsPerLevel; i++) {
    const random = seeded(i * 7919 + 17);
    const person = createPerson(level, null, random);
    const run = startRun(random, difficulty);
    playRun(run, person, random, {
      fightStarts: (fight, option) => fights.push(recordFight(fight, run, option)),
    });
  }
  return new Habits(fights);
}

function readFights(files: string[]): FightRecord[] {
  // A later file from the same browser repeats the fights of an earlier one.
  const lines = new Set(files.flatMap((file) => readFileSync(file, "utf8").split("\n")).filter((line) => line !== ""));
  return [...lines].map((line) => JSON.parse(line) as FightRecord);
}

const files = process.argv.slice(2);
if (files.length === 0) {
  throw new Error("Name at least one file from the button \"Save debug log\"");
}
const fights = readFights(files);
console.log("Three numbers are the lower quarter, the median, and the upper quarter.");
console.log(`* means fewer than ${fewExamples} examples.`);
for (const { id, name } of difficulties) {
  const played = new Habits(fights.filter((fight) => fight.difficulty === id));
  if (played.fights.length === 0) {
    continue;
  }
  const players = [played, ...levels.map((level) => simulated(level, id))];
  const row = (title: string, cells: string[]) => `${title.padEnd(46)}${cells.map((c) => c.padStart(17)).join("")}`;
  console.log(`\n${row(`${name}, ${played.fights.length} fights`, ["real", ...levels])}`);
  for (const [title, measure] of measurements) {
    const cells = players.map((habits) => {
      const { text, examples } = measure(habits);
      return examples > 0 && examples < fewExamples ? `${text}*` : text;
    });
    console.log(row(title, cells));
  }
}

// The debug log writes down what a player does, and does not change the fight.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPerson, levels } from "../scripts/people.ts";
import { playRun, seeded } from "../scripts/playRun.ts";
import { type FightRecord, recordFight, saveBeforeLog, saveFight } from "../src/debugLog.ts";
import { canFire, type Fight } from "../src/rules/fight.ts";
import { startRun } from "../src/rules/run.ts";

/** Plays one run, and returns its fights, with their records if they were recorded. */
function play(level: (typeof levels)[number], isRecorded: boolean) {
  const random = seeded(11);
  const person = createPerson(level, null, random);
  const run = startRun(random, "normal");
  const fights: Fight[] = [];
  const records: FightRecord[] = [];
  /** How many weapons were ready at each shot. */
  const ready: number[] = [];
  playRun(run, person, random, {
    fightStarts: (fight, option) => {
      fights.push(fight);
      if (isRecorded) {
        records.push(recordFight(fight, run, option));
        const { fire } = fight;
        fight.fire = (side, weapon, target) => {
          if (side === "player") {
            ready.push(fight.player.weapons.filter((w) => canFire(fight.player, w)).length);
          }
          fire.call(fight, side, weapon, target);
        };
      }
    },
  });
  return { fights, records, ready };
}

describe.each(levels)("the debug log of a simulated %s", (level) => {
  const { fights, records, ready } = play(level, true);
  const pairs = fights.map((fight, i) => ({ fight, record: records[i]! }));

  it("does not change the fights", () => {
    const facts = (fight: Fight) => [fight.time, fight.winner, fight.player.si, fight.enemy.si, fight.tally];
    expect(fights.map(facts)).toEqual(play(level, false).fights.map(facts));
  });

  it("has every action", () => {
    for (const { fight, record } of pairs) {
      const count = (type: string) => record.actions.filter((action) => action.type === type).length;
      expect(count("fire")).toBe(fight.tally.frameShots + fight.tally.partShots);
      expect(count("rush")).toBe(fight.tally.rushes);
      expect(record.actions.filter((a) => a.type === "vent" && a.isSteam)).toHaveLength(fight.tally.steams);
      expect(record.winner).toBe(fight.winner);
      expect(record.seconds).toBeCloseTo(fight.time, 2);
    }
  });

  it("knows which evades were perfect", () => {
    for (const { fight, record } of pairs) {
      const perfects = record.actions.filter((a) => a.type === "evade" && a.isPerfect).length;
      expect(perfects).toBe(fight.tally.perfects);
    }
  });

  it("only counts weapons that the player can fire", () => {
    const counted = records.flatMap((record) => record.actions).flatMap((a) => (a.type === "fire" ? a.ready : []));
    expect(counted).toEqual(ready);
  });

  it("survives being saved", () => {
    expect(JSON.parse(JSON.stringify(records))).toEqual(records);
  });
});

describe("the debug log in the browser", () => {
  const logKey = "salvage-rights-debug-log";
  const items = new Map<string, string>();
  let space = 0;
  const record = play("novice", true).records[0]!;

  beforeEach(() => {
    items.clear();
    space = Infinity;
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      removeItem: (key: string) => items.delete(key),
      setItem: (key: string, value: string) => {
        const others = [...items].filter(([k]) => k !== key).reduce((sum, [, v]) => sum + v.length, 0);
        if (others + value.length > space) {
          throw new Error("There is no space");
        }
        items.set(key, value);
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the newest fights when it is full", () => {
    for (let si = 0; si < 400; si++) {
      saveFight({ ...record, si });
    }
    const log = items.get(logKey)!;
    const fights = log.trim().split("\n").map((line) => (JSON.parse(line) as FightRecord).si);
    expect(log.length).toBeLessThanOrEqual(500_000);
    expect(fights.length).toBeGreaterThan(20);
    expect(fights).toEqual(fights.map((_, i) => 400 - fights.length + i));
  });

  it("goes if the run needs the space", () => {
    saveFight(record);
    space = items.get(logKey)!.length + 5;
    saveBeforeLog("run", "1234567890");
    expect(items.get("run")).toBe("1234567890");
    expect(items.has(logKey)).toBe(false);
  });

  it("stays if there is space for both", () => {
    saveFight(record);
    saveBeforeLog("run", "1234567890");
    expect(items.has(logKey)).toBe(true);
  });
});

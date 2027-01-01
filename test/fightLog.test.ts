// The fight log writes down what a player does, and does not change the fight.

import { describe, expect, it } from "vitest";
import { createPerson, levels } from "../scripts/people.ts";
import { playRun, seeded } from "../scripts/playRun.ts";
import { type FightRecord, recordFight } from "../src/fightLog.ts";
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

describe.each(levels)("the fight log of a simulated %s", (level) => {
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

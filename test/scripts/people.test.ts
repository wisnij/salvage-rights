// The simulated players behave as their knowledge says.

import { describe, expect, it, vi } from "vitest";
import { takeEncounter } from "../../scripts/betweenFights.ts";
import { createPerson, lessons, levels, type Lesson, type Person, ringLead } from "../../scripts/people.ts";
import { PlayerPilot } from "../../scripts/playerPilot.ts";
import { findEnemy } from "../../src/rules/enemies.ts";
import { Fight, isOffBalance, legsOf, type Target, type Threat, type Weapon } from "../../src/rules/fight.ts";
import { assignSlots, createPart } from "../../src/rules/parts.ts";
import { EnemyPilot } from "../../src/rules/pilot.ts";
import { enemySpec, playerSpec, startRun, type FightOption } from "../../src/rules/run.ts";

const step = 0.05;

function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** An average player with these lessons and no others. */
function someone(knows: Lesson[], changes: Partial<Person> = {}): Person {
  const person = createPerson("average", null, random(1));
  return { ...person, knows: new Set(knows), cue: "ring", rushHabit: "never", focus: "frame", ...changes };
}

interface Seen {
  shots: { at: number; weapon: Weapon; target: Target; isGuarded: boolean }[];
  /** What the person tapped Evade for, or null if nothing was coming. */
  evades: (Threat | null)[];
}

/** Plays a fight against an Anvil, which has one slow cannon, and notes what the person does. */
function play(person: Person, seconds: number, prepare?: (fight: Fight) => void): { fight: Fight; seen: Seen } {
  const run = startRun(random(2));
  run.stop = 1;
  run.parts.push(createPart("rattler"), createPart("longhammer"), createPart("optics"));
  assignSlots(run.parts);
  const design = findEnemy("anvil");
  const option: FightOption = {
    type: "fight",
    enemy: design.id,
    si: 1000,
    parts: assignSlots(design.parts.map((part) => createPart(part))),
    spares: [],
    boards: [],
  };
  const chance = random(3);
  const fight = new Fight({ ...playerSpec(run), si: 1000, maxSi: 1000 }, enemySpec(run, option), chance);
  prepare?.(fight);
  const seen: Seen = { shots: [], evades: [] };
  const { fire, evade } = fight;
  vi.spyOn(fight, "fire").mockImplementation((side, weapon, target) => {
    if (side === "player") {
      seen.shots.push({ at: fight.time, weapon, target, isGuarded: fight.isGuarded(target) && !isOffBalance(fight.enemy) });
    }
    fire.call(fight, side, weapon, target);
  });
  vi.spyOn(fight, "evade").mockImplementation((side) => {
    if (side === "player") {
      seen.evades.push(fight.threat());
    }
    return evade.call(fight, side);
  });
  const enemyPilot = new EnemyPilot({ ...design.habits, trick: undefined }, chance);
  const pilot = new PlayerPilot(fight, person, run, option, chance);
  while (fight.winner === null && fight.time < seconds) {
    enemyPilot.step(fight, step);
    fight.step(step);
    pilot.step();
  }
  return { fight, seen };
}

describe("a simulated person", () => {
  it("is not less likely to know something at a higher level", () => {
    for (const [name, chances] of Object.entries(lessons)) {
      expect([...chances].sort((a, b) => a - b), name).toEqual([...chances]);
    }
  });

  it("is the same again with the same random numbers", () => {
    expect(createPerson("average", null, random(5))).toEqual(createPerson("average", null, random(5)));
  });

  it("fires the weapon that was ready first, unless it knows how to choose", () => {
    const prepare = ({ player }: Fight) => {
      // The small gun is ready at once, and the big one a moment later.
      player.weapons.forEach((w) => (w.charge = { rattler: 1, longhammer: 0.95 }[w.model.id] ?? 0));
    };
    const first = (knows: Lesson[]) => play(someone(knows), 5, prepare).seen.shots[0]?.weapon.model.id;
    expect(first([])).toBe("rattler");
    expect(first(["pickWeapon"])).toBe("longhammer");
  });

  it("keeps hitting a guarded spot, unless it knows better", () => {
    const guarded = (knows: Lesson[]) => play(someone(knows), 60).seen.shots.filter((s) => s.isGuarded).length;
    expect(guarded([])).toBeGreaterThan(3);
    expect(guarded(["avoidGuard", "spareLooseParts"])).toBe(0);
  });

  it("evades a slow shot too early if it follows the notice, and not if it follows the ring", () => {
    const early = (cue: Person["cue"]) => {
      const { fight, seen } = play(someone([], { cue }), 90);
      const lasts = legsOf(fight.player)!.evadeSeconds;
      expect(seen.evades.length).toBeGreaterThan(2);
      return seen.evades.filter((threat) => threat !== null && threat.last > lasts).length;
    };
    expect(early("notice")).toBeGreaterThan(0);
    expect(early("ring")).toBe(0);
  });

  it("means to evade at the same time before the hit, however short a perfect evade is", () => {
    const person = someone([]);
    const exact = { ...person, hands: { ...person.hands, ringError: 0 } };
    for (const perfectSeconds of [0.4, 0.7]) {
      const { evades } = play(exact, 90, ({ player }) => (player.perfectSeconds = perfectSeconds)).seen;
      expect(evades.length).toBeGreaterThan(2);
      // Some are later, because the evade was not ready.
      const earliest = Math.max(...evades.map((threat) => threat?.first ?? 0));
      expect(earliest).toBeGreaterThan(ringLead - 2 * step);
      expect(earliest).toBeLessThanOrEqual(ringLead);
    }
  });

  it("sometimes evades too late, when the shot has hit", () => {
    const { evades } = play(someone([]), 200).seen;
    const late = evades.filter((threat) => threat === null).length;
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(evades.length / 2);
  });

  it("fires later if it waits for the enemy to attack", () => {
    const first = (knows: Lesson[]) => play(someone(knows), 60, ({ player }) => player.weapons.forEach((w) => (w.charge = 1))).seen;
    const waiting = first(["holdFire"]);
    expect(first([]).shots[0]!.at).toBeLessThan(3);
    expect(waiting.shots[0]!.at).toBeGreaterThan(3);
  });

  it("sticks to its plan", () => {
    const targets = play(someone([], { plan: "frame", focus: "frame" }), 60).seen.shots.map((s) => s.target);
    expect(new Set(targets)).toEqual(new Set(["frame"]));
  });

  it.each(levels)("does not take what it cannot afford: %s", (level) => {
    for (let seed = 1; seed < 20; seed++) {
      const run = startRun(random(seed));
      run.scrap = 0;
      takeEncounter(run, { type: "encounter", encounter: "kiosk" }, createPerson(level, null, random(seed)), random(seed));
      expect(run.salvage).toEqual([]);
      expect(run.scrap).toBeGreaterThanOrEqual(0);
    }
  });
});

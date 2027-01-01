// The reaction times of the simulated players are estimates, so these tests protect people.

import { describe, expect, it } from "vitest";
import { calm, Fight, flightTime } from "../../src/rules/fight.ts";
import { difficulties } from "../../src/rules/difficulty.ts";
import { enemyDesigns } from "../../src/rules/enemies.ts";
import { assignSlots, createPart, modelOf } from "../../src/rules/parts.ts";
import { EnemyPilot } from "../../src/rules/pilot.ts";
import { enemyHabits, enemySpec, playerSpec, startRun, type FightOption } from "../../src/rules/run.ts";

const step = 1 / 60;

describe.each(difficulties)("on $name", ({ id, perfectSeconds }) => {
  it("has a window for a perfect evade that a person can hit", () => {
    expect(perfectSeconds).toBeGreaterThanOrEqual(0.4);
  });

  it.each(enemyDesigns)("$name announces each shot at least 1 second before it hits", (design) => {
    const run = startRun(() => 0.5, id);
    run.area = design.area;
    run.stop = 2;
    const option: FightOption = {
      type: "fight",
      enemy: design.id,
      si: design.si,
      parts: assignSlots(design.parts.map((part) => createPart(part))),
      spares: [],
      boards: [],
    };
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const player = { ...playerSpec(run), si: 1e6, maxSi: 1e6 };
    const fight = new Fight(player, enemySpec(run, option), random, calm);
    const pilot = new EnemyPilot(enemyHabits(run, design), random);
    const seen = new Set<object>();
    let shots = 0;
    const watch = (seconds: number) => {
      for (let t = 0; t < seconds; t += step) {
        pilot.step(fight, step);
        for (const { aim, model } of fight.enemy.weapons) {
          // The later attacks of a flurry follow a rhythm.
          if (aim !== null && !seen.has(aim) && (aim.flurry === undefined || aim.flurry.left === 3)) {
            seen.add(aim);
            shots += 1;
            expect(aim.secondsLeft + flightTime(model)).toBeGreaterThanOrEqual(1 - 1e-6);
          }
        }
        fight.step(step);
      }
    };
    watch(40);
    // Now it uses the tricks for when it is nearly defeated.
    fight.enemy.si = fight.enemy.maxSi * 0.3;
    watch(20);
    expect(shots).toBeGreaterThan(5);
  });

  it("announces the hurried shot of an enemy that played dead in time too", () => {
    for (const design of enemyDesigns) {
      const parts = assignSlots(design.parts.map((part) => createPart(part)));
      for (const gun of parts.filter((part) => modelOf(part).kind === "weapon")) {
        const run = startRun(() => 0.5, id);
        const others = parts.filter((part) => modelOf(part).kind !== "weapon");
        const enemy = { name: design.name, si: 100, maxSi: 100, armor: 0, parts: [...others, gun], spares: [] };
        const fight = new Fight(playerSpec(run), enemy, () => 0.5, calm);
        const pilot = new EnemyPilot({ ...enemyHabits(run, design), trick: undefined }, () => 0.5);
        const weapon = fight.enemy.weapons.find((w) => w.part === gun)!;
        weapon.charge = 1;
        fight.hurry = true;
        while (weapon.aim === null && fight.time < 10) {
          pilot.step(fight, step);
          fight.step(weapon.aim === null ? step : 0);
        }
        const warning = weapon.aim!.secondsLeft + flightTime(weapon.model);
        expect(warning, `${design.name}, ${gun.model}`).toBeGreaterThanOrEqual(1 - 1e-6);
      }
    }
  });
});

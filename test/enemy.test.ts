import { describe, expect, it } from "vitest";
import { EnemyPilot } from "../src/enemy.ts";
import { createFight, rules, type Fight } from "../src/fight.ts";
import { enemyRobot, playerRobot } from "../src/robots.ts";

function readyFight(): Fight {
  const fight = createFight(playerRobot, enemyRobot);
  for (const weapon of fight.enemy.weapons) {
    weapon.charge = 1;
  }
  return fight;
}

describe("EnemyPilot", () => {
  it("waits for a short time before it fires", () => {
    const fight = readyFight();
    const pilot = new EnemyPilot(() => 0.5);
    expect(pilot.decide(fight, 0.1)).toBeNull();
    expect(pilot.decide(fight, 2)).not.toBeNull();
  });

  it("never aims at a disabled component", () => {
    const fight = readyFight();
    for (const component of fight.player.components) {
      component.durability = 0;
    }
    const pilot = new EnemyPilot(() => 0.99);
    expect(pilot.decide(fight, 2)?.target).toBe("frame");
  });

  it("does not fire if that would make it overheat", () => {
    const fight = readyFight();
    fight.enemy.heat = rules.overheatAt;
    const pilot = new EnemyPilot(() => 0.5);
    expect(pilot.decide(fight, 2)).toBeNull();
  });
});

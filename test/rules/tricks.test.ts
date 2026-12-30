import { describe, expect, it } from "vitest";
import { enemyDesigns } from "../../src/rules/enemies.ts";
import {
  canFire,
  Fight,
  isOffBalance,
  rules,
  type FighterSpec,
  type Side,
  type Weapon,
} from "../../src/rules/fight.ts";
import { assignSlots, createPart, type Part } from "../../src/rules/parts.ts";
import { EnemyPilot } from "../../src/rules/pilot.ts";
import {
  createOptions,
  enemyHabits,
  enemySpec,
  leaveWorkshop,
  maxSi,
  startRun,
  type FightOption,
} from "../../src/rules/run.ts";
import { trickNotice, trickRules } from "../../src/rules/tricks.ts";

const step = 1 / 60;
const high = () => 0.99;

function spec(parts: string[], extra: Partial<FighterSpec> = {}): FighterSpec {
  return {
    name: "Test robot",
    si: 100,
    maxSi: 100,
    armor: 0,
    parts: assignSlots(parts.map((id) => createPart(id))),
    spares: [],
    ...extra,
  };
}

function newFight(player: string[], enemy: string[], extra: Partial<FighterSpec> = {}): Fight {
  return new Fight(spec(player), spec(enemy, extra), high);
}

function weaponOf(fight: Fight, side: Side, id: string): Weapon {
  return fight[side].weapons.find((w) => w.model.id === id)!;
}

function partOf(fight: Fight, side: Side, id: string): Part {
  return fight[side].parts.find((p) => p.model === id)!;
}

function wait(fight: Fight, seconds: number): void {
  for (let t = 0; t < seconds; t += step) {
    fight.step(step);
  }
}

function strike(fight: Fight, id: string, target: Part | "frame"): void {
  const weapon = weaponOf(fight, "player", id);
  weapon.charge = 1;
  fight.fire("player", weapon, target);
  wait(fight, 0.4);
}

describe("a locked shot", () => {
  function locked(): Fight {
    const fight = newFight(["walker"], ["lancet", "drum"]);
    fight.lockOn(weaponOf(fight, "enemy", "lancet"), "frame", 1);
    return fight;
  }

  it("cannot be evaded", () => {
    const fight = locked();
    expect(fight.threat()!.evadable).toBe(false);
    wait(fight, trickRules.lockedAim - 0.1);
    fight.evade("player");
    wait(fight, 0.5);
    expect(fight.player.si).toBeLessThan(100);
  });

  it("stops if the player hits the weapon, and that always puts the enemy off balance", () => {
    const fight = locked();
    fight.enemy.steadyLeft = 9;
    strike(fight, "punch", partOf(fight, "enemy", "lancet"));
    expect(isOffBalance(fight.enemy)).toBe(true);
    wait(fight, 2);
    expect(fight.player.si).toBe(100);
  });
});

describe("a flurry", () => {
  it("has three attacks, and three perfect evades put the enemy off balance", () => {
    const fight = newFight(["walker"], ["lancet", "drum"]);
    fight.enemy.steadyLeft = 9;
    fight.startFlurry(weaponOf(fight, "enemy", "lancet"), "frame", 1);
    let attacks = 0;
    let key: object | null = null;
    for (let t = 0; t < 5 && fight.threat() !== null; t += step) {
      const threat = fight.threat()!;
      if (threat.key !== key && threat.first < 0.3) {
        key = threat.key;
        attacks += 1;
        expect(fight.evade("player")).toBe(true);
      }
      fight.step(step);
    }
    expect(attacks).toBe(trickRules.flurryAttacks);
    expect(fight.player.si).toBe(100);
    expect(fight.enemy.offBalanceLeft).toBeGreaterThan(rules.offBalanceAfterPerfect);
  });
});

describe("an overload", () => {
  it("can be thrown back", () => {
    const fight = newFight([], ["lancet", "drum"]);
    fight.startTrick("overload", trickRules.overloadSeconds);
    const drum = partOf(fight, "enemy", "drum");
    expect(fight.canTear(drum)).toBe(false);
    strike(fight, "punch", drum);
    expect(fight.canTear(drum)).toBe(true);
    const before = fight.enemy.si;
    fight.tear(drum);
    expect(before - fight.enemy.si).toBeCloseTo(trickRules.thrownDamage);
    expect(fight.trick).toBeNull();
    expect(fight.haul).toEqual([]);
    expect(fight.player.parts).toEqual([]);
  });

  it("destroys the enemy and spoils its parts if nobody stops it", () => {
    const fight = newFight(["walker"], ["lancet", "drum"]);
    fight.startTrick("overload", trickRules.overloadSeconds);
    wait(fight, trickRules.overloadSeconds + 0.5);
    expect(fight.winner).toBe("player");
    expect(fight.player.si).toBeLessThan(100);
    expect(partOf(fight, "enemy", "lancet").durability).toBe(createPart("lancet").durability / 2);
  });

  it("has a blast that can be evaded", () => {
    const fight = newFight(["walker"], ["drum"]);
    fight.startTrick("overload", trickRules.overloadSeconds);
    while (fight.threat()!.first > 0.35) {
      fight.step(step);
    }
    fight.evade("player");
    wait(fight, 0.6);
    expect(fight.winner).toBe("player");
    expect(fight.player.si).toBe(100);
  });
});

describe("playing dead", () => {
  it("fails if the player hits it", () => {
    const fight = newFight([], ["lancet"]);
    fight.startTrick("playDead", trickRules.playDeadSeconds);
    strike(fight, "punch", "frame");
    expect(fight.trick).toBeNull();
    expect(isOffBalance(fight.enemy)).toBe(true);
  });

  it("gives it charged weapons if nobody does", () => {
    const fight = newFight([], ["longhammer"]);
    fight.startTrick("playDead", trickRules.playDeadSeconds);
    wait(fight, trickRules.playDeadSeconds + 0.1);
    expect(weaponOf(fight, "enemy", "longhammer").charge).toBe(1);
    expect(fight.hurry).toBe(true);
  });
});

describe("a grab", () => {
  function robbed(): { fight: Fight; lancet: Part } {
    const fight = newFight(["lancet", "drum", "walker"], ["drum"]);
    const lancet = partOf(fight, "player", "lancet");
    fight.startTrick("grab", trickRules.grabSeconds);
    expect(fight.threat()).toMatchObject({ target: lancet, evadable: true });
    wait(fight, trickRules.grabSeconds + 0.1);
    return { fight, lancet };
  }

  it("takes a weapon, which the enemy then uses", () => {
    const { fight, lancet } = robbed();
    expect(fight.player.parts).not.toContain(lancet);
    expect(fight.player.weapons).toHaveLength(1);
    const stolen = weaponOf(fight, "enemy", "lancet");
    expect(stolen.part).toBe(lancet);
    stolen.charge = 1;
    expect(canFire(fight.enemy, stolen)).toBe(true);
  });

  it("can be evaded", () => {
    const fight = newFight(["lancet", "drum", "walker"], ["drum"]);
    fight.startTrick("grab", trickRules.grabSeconds);
    while (fight.threat()!.first > 0.4) {
      fight.step(step);
    }
    fight.evade("player");
    wait(fight, 0.5);
    expect(fight.stolen).toBeNull();
    expect(isOffBalance(fight.enemy)).toBe(true);
  });

  it("can be undone with one punch", () => {
    const { fight, lancet } = robbed();
    strike(fight, "punch", lancet);
    expect(fight.player.parts).toContain(lancet);
    expect(fight.stolen).toBeNull();
    expect(lancet.slot).toBe(0);
  });

  it("gives the weapon back at the end, once", () => {
    const { fight, lancet } = robbed();
    fight.enemy.si = 0;
    fight.step(step);
    expect(fight.winner).toBe("player");
    expect(fight.enemy.parts).not.toContain(lancet);
    expect([...fight.player.parts, ...fight.haul].filter((p) => p === lancet)).toHaveLength(1);
  });
});

describe("pouring", () => {
  it("chokes if the player hits the frame hard enough", () => {
    const fight = newFight(["longhammer", "drum"], ["drum"]);
    fight.enemy.heat = 60;
    fight.startTrick("pour", trickRules.pourSeconds);
    strike(fight, "longhammer", "frame");
    wait(fight, 0.5);
    expect(fight.enemy.shutdown).toBe(true);
    expect(fight.trick).toBeNull();
  });
});

describe("the storm call", () => {
  it("strikes the hotter robot", () => {
    const fight = newFight([], ["drum", "bubble"]);
    fight.enemy.heat = 60;
    fight.startTrick("storm", trickRules.stormWindup, trickRules.stormStrikes);
    wait(fight, trickRules.stormWindup + 0.05);
    expect(fight.enemy.shield).toBe(0);
    expect(isOffBalance(fight.enemy)).toBe(true);
    expect(fight.trick).not.toBeNull();
    fight.enemy.heat = 0;
    fight.player.heat = 70;
    wait(fight, trickRules.stormGap * 3 + 0.1);
    expect(fight.player.si).toBeLessThan(100);
    expect(fight.trick).toBeNull();
  });
});

describe("the last enemy", () => {
  function atTheEnd() {
    const run = startRun(high);
    run.area = 3;
    run.stop = 3;
    run.parts = assignSlots(["breaker", "needle", "bulb", "treads", "mirror"].map((id) => createPart(id, 0.5, "storm")));
    run.levels.plating = 2;
    run.options = createOptions(run, high);
    leaveWorkshop(run);
    return { run, option: run.options[0] as FightOption };
  }

  it("is a copy of the player's robot", () => {
    const { run, option } = atTheEnd();
    const models = option.parts.map((part) => part.model);
    expect(models).toEqual(expect.arrayContaining(["breaker", "needle", "bulb", "treads", "mirror", "loop", "optics"]));
    const breaker = option.parts.find((part) => part.model === "breaker")!;
    expect(breaker).toMatchObject({ slot: 0, origin: "storm", durability: createPart("breaker").durability });
    expect(run.parts.map((part) => part.uid)).not.toContain(breaker.uid);
    expect(option.si).toBeGreaterThan(maxSi(run));
    expect(enemySpec(run, option)).toMatchObject({ armor: 2, getsUp: true });
  });

  it("gets up once", () => {
    const fight = newFight(["lancet"], ["lancet"], { getsUp: true });
    fight.enemy.si = 0;
    fight.step(step);
    expect(fight.winner).toBeNull();
    expect(fight.isDown).toBe(true);
    strike(fight, "lancet", "frame");
    expect(fight.enemy.si).toBe(0);
    wait(fight, trickRules.fallenSeconds);
    expect(fight.enemy.si).toBeGreaterThan(30);
    fight.enemy.si = 0;
    fight.step(step);
    expect(fight.winner).toBe("player");
  });
});

describe("every trick", () => {
  it.each(enemyDesigns.filter((design) => design.trick !== undefined).map((design) => [design.id, design] as const))(
    "is used by %s, and is announced",
    (_, design) => {
      const run = startRun(high);
      run.area = design.area;
      run.stop = 1;
      const parts = assignSlots(design.parts.map((id) => createPart(id)));
      const fight = new Fight(
        spec(["lancet", "drum", "walker"], { si: 9999, maxSi: 9999 }),
        { ...spec([]), parts, si: 100 },
        high,
      );
      const pilot = new EnemyPilot(enemyHabits(run, design), high);
      const notices = new Set<string | null>();
      for (let t = 0; t < 30 && fight.winner === null; t += step) {
        pilot.step(fight, step);
        fight.step(step);
        if (t > 5 && t < 5 + step) {
          fight.enemy.si = 30;
        }
        notices.add(trickNotice(fight, true));
      }
      expect(fight.tally.tricks).toBeGreaterThan(0);
      expect(notices.size).toBeGreaterThan(1);
      const [first] = createOptions(startRun(high), high);
      expect(first?.type).toBe("fight");
      expect(enemyHabits(startRun(high), design).trick).toBeUndefined();
    },
  );
});

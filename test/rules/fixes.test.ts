// Problems that were found by playing many random fights.

import { describe, expect, it } from "vitest";
import { Fight, rules, type FighterSpec } from "../../src/rules/fight.ts";
import { assignSlots, createPart, modelOf, powerSupply, powerUsed, punch } from "../../src/rules/parts.ts";
import {
  createOptions,
  installBoard,
  leaveWorkshop,
  parseRun,
  startRun,
  type FightOption,
} from "../../src/rules/run.ts";
import { trickRules } from "../../src/rules/tricks.ts";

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

function newFight(player: string[], enemy: string[], extra: Partial<FighterSpec> = {}, foe: Partial<FighterSpec> = {}) {
  const fight = new Fight(spec(player, extra), spec(enemy, foe), high);
  const mine = (id: string) => fight.player.parts.find((p) => p.model === id)!;
  const theirs = (id: string) => fight.enemy.parts.find((p) => p.model === id)!;
  const wait = (seconds: number) => {
    for (let t = 0; t < seconds; t += step) {
      fight.step(step);
    }
  };
  const tear = (id: string) => {
    fight.enemy.offBalanceLeft = 3;
    fight.player.tearLeft = 0;
    theirs(id).durability = 1;
    expect(fight.tear(theirs(id))).toBe(true);
  };
  return { fight, mine, theirs, wait, tear };
}

describe("torn components", () => {
  it("leave room for the power of a swap that is not done", () => {
    const hammer = createPart("longhammer");
    const { fight, tear, wait } = newFight(["cell", "walker", "rattler"], ["slab", "marksman", "bubble"], {
      spares: [hammer],
    });
    fight.startSwap("player", hammer, null);
    ["slab", "marksman", "bubble"].forEach(tear);
    wait(rules.swapSeconds);
    expect(fight.player.parts).toContain(hammer);
    expect(powerUsed(fight.player.parts)).toBeLessThanOrEqual(powerSupply(fight.player.parts));
  });

  it("use the second module bay", () => {
    const { fight, tear } = newFight(["bulb", "mesh"], ["mirror"], { moduleSlots: 2 });
    tear("mirror");
    expect(fight.player.parts.filter((p) => modelOf(p).kind === "module")).toHaveLength(2);
  });
});

describe("a stolen weapon", () => {
  it("goes back to its slot, also without a generator", () => {
    const { fight, mine, wait } = newFight(["rattler", "longhammer", "bulb"], []);
    const hammer = mine("longhammer");
    fight.startTrick("grab", trickRules.grabSeconds);
    wait(trickRules.grabSeconds + 0.1);
    expect(fight.stolen).toBe(hammer);
    mine("bulb").durability = 0;
    fight.enemy.offBalanceLeft = 2;
    fight.tear(hammer);
    expect(fight.player.parts).toContain(hammer);
    expect(hammer.slot).toBe(1);
  });

  it("is not taken by an enemy that shuts down", () => {
    const { fight, theirs, wait } = newFight(["lancet", "drum"], ["fins"]);
    fight.startTrick("grab", trickRules.grabSeconds);
    fight.enemy.heat = 99;
    const lancet = fight.player.weapons.find((w) => w.model.id === "lancet")!;
    theirs("fins").durability = 1;
    lancet.charge = 1;
    fight.fire("player", lancet, theirs("fins"));
    wait(trickRules.grabSeconds + 0.5);
    expect(fight.stolen).toBeNull();
  });
});

describe("the last enemy on the ground", () => {
  it("cannot defeat the player", () => {
    const { fight, wait } = newFight(["lancet"], ["thumper", "drum"], { si: 5 }, { getsUp: true });
    const thumper = fight.enemy.weapons.find((w) => w.model.id === "thumper")!;
    thumper.charge = 1;
    fight.fire("enemy", thumper, "frame");
    fight.enemy.si = 0;
    wait(1.5);
    expect(fight.isDown).toBe(true);
    expect(fight.player.si).toBe(5);
    expect(fight.player.hadLastStand).toBe(false);
  });

  it("is a copy of the present robot after the game is loaded", () => {
    const run = startRun(high);
    run.area = 3;
    run.stop = 3;
    run.options = createOptions(run, high);
    run.parts.push(...assignSlots([createPart("breaker")]));
    const loaded = parseRun(JSON.stringify(run))!;
    expect((loaded.options[0] as FightOption).parts.map((p) => p.model)).toContain("breaker");
  });
});

describe("fair fights", () => {
  it("never call an evade safe when the shot still hits", () => {
    for (const legs of ["walker", "sprinter", "treads"]) {
      for (const gun of ["thumper", "rattler", "breaker", "longhammer"]) {
        const { fight } = newFight([legs, "cell"], [gun, "cell"]);
        const weapon = fight.enemy.weapons.find((w) => w.model.id === gun)!;
        weapon.charge = 1;
        fight.fire("enemy", weapon, "frame");
        for (let t = 0; t < 4; t += step) {
          const threat = fight.threat();
          if (threat !== null && fight.isSafeToEvade(threat)) {
            fight.evade("player");
          }
          fight.enemy.weapons.forEach((w) => (w.charge = 0));
          fight.step(step);
        }
        expect(fight.player.si, `${legs} against ${gun}`).toBe(100);
      }
    }
  });

  it("let the player evade the first attack of a flurry", () => {
    const { fight } = newFight(["walker"], ["lancet", "drum"]);
    fight.player.evadeCooldown = 8;
    fight.startFlurry(fight.enemy.weapons[1]!, "frame", 1);
    expect(fight.player.evadeCooldown).toBeLessThanOrEqual(0.5);
  });

  it("make the fist of an enemy without weapons dangerous", () => {
    const damage = (parts: string[]) => {
      const { fight, wait } = newFight([], parts);
      fight.enemy.weapons[0]!.charge = 1;
      fight.fire("enemy", fight.enemy.weapons[0]!, "frame");
      wait(0.4);
      return 100 - fight.player.si;
    };
    expect(damage(["lancet"])).toBeCloseTo(punch.frameDamage * rules.enemyPunchFactor);
    expect(damage([])).toBeCloseTo(punch.frameDamage * rules.disarmedPunchFactor);
  });

  it("limit what a Tender drone repairs, and keep it out of the last stand", () => {
    const { fight, wait } = newFight(["bulb", "tender"], [], { si: 40 });
    fight.enemy.offBalanceLeft = 200;
    wait(100);
    expect(fight.player.si).toBeCloseTo(40 + rules.mostSiRepair);
    fight.player.si = 0;
    wait(1);
    expect(fight.player.lastStand).not.toBeNull();
    expect(fight.player.si).toBe(0);
  });
});

describe("control boards", () => {
  it("are not offered or installed twice", () => {
    for (let i = 0; i < 40; i++) {
      const run = startRun(high);
      run.stop = 1;
      run.newBoards = ["redline"];
      const options = createOptions(run, () => i / 40);
      expect(options.flatMap((o) => (o.type === "fight" ? o.boards : []))).not.toContain("redline");
    }
    const run = startRun(high);
    run.boards = ["redline"];
    run.newBoards = ["redline"];
    expect(installBoard(run, "redline", null)).toMatch("already");
    leaveWorkshop(run);
    expect(run.boards).toEqual(["redline"]);
    expect(run.newBoards).toEqual([]);
  });
});

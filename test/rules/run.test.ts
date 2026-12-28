import { describe, expect, it } from "vitest";
import { areas, stopsPerArea } from "../../src/rules/areas.ts";
import { encounters } from "../../src/rules/encounters.ts";
import { difficulties } from "../../src/rules/difficulty.ts";
import { enemyDesigns, findEnemy } from "../../src/rules/enemies.ts";
import { Fight } from "../../src/rules/fight.ts";
import {
  createPart,
  findModel,
  isWorking,
  modelOf,
  type Part,
} from "../../src/rules/parts.ts";
import {
  breakDown,
  buyPatch,
  buyRepair,
  buyUpgrade,
  createOptions,
  enemyHabits,
  enemySpec,
  equip,
  finishFight,
  leaveWorkshop,
  maxSi,
  parseRun,
  patchCost,
  playerSpec,
  startRun,
  stow,
  upgrades,
  type FightOption,
  type Run,
} from "../../src/rules/run.ts";

const random = () => 0.5;

function firstFight(run: Run): FightOption {
  const option = run.options.find((o) => o.type === "fight");
  if (option === undefined) {
    throw new Error("No fight");
  }
  return option;
}

/** Ends a fight at once. */
function win(run: Run, change: (fight: Fight) => void = () => {}): void {
  const option = firstFight(run);
  const fight = new Fight(playerSpec(run), enemySpec(option), random);
  change(fight);
  fight.enemy.si = 0;
  fight.step(0.01);
  finishFight(run, option, fight, random);
}

function modelIds(parts: Part[]): string[] {
  return parts.map((part) => part.model);
}

describe("the data", () => {
  it("only uses components that exist", () => {
    for (const enemy of enemyDesigns) {
      for (const id of [...enemy.parts, ...(enemy.spares ?? [])]) {
        expect(findModel(id).id).toBe(id);
      }
    }
  });

  it("gives every area normal enemies, an elite, and a boss", () => {
    for (const area of areas.keys()) {
      const ranks = enemyDesigns.filter((e) => e.area === area).map((e) => e.rank);
      expect(ranks.filter((r) => r === "normal").length).toBeGreaterThan(2);
      expect(ranks.filter((r) => r === "elite")).toHaveLength(1);
      expect(ranks.filter((r) => r === "boss")).toHaveLength(1);
    }
  });

  it("has encounters that never end the run", () => {
    for (const encounter of encounters) {
      for (const choice of encounter.choices) {
        for (const roll of [0, 0.5, 0.99]) {
          const run = startRun(random);
          run.si = 5;
          expect(choice.apply(run, () => roll).text).not.toBe("");
          expect(run.si).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("salvage", () => {
  it("offers only the components that still work, with their damage", () => {
    const run = startRun(random);
    const option = firstFight(run);
    win(run, (fight) => {
      fight.enemy.parts[0]!.durability = 0;
      fight.enemy.parts[1]!.durability = 3.4;
    });
    expect(run.phase).toBe("workshop");
    expect(run.salvage).toHaveLength(option.parts.length - 1);
    expect(run.salvage[0]?.durability).toBe(3);
  });

  it("puts the replaced part where the new one was", () => {
    const run = startRun(random);
    const [cell] = run.parts;
    const drum = createPart("drum");
    run.salvage = [drum];
    expect(equip(run, drum, cell ?? null)).toBeNull();
    expect(modelIds(run.parts)).toContain("drum");
    expect(run.salvage).toEqual([cell]);
  });

  it("respects the slots and the power cap", () => {
    const run = startRun(random);
    const drum = createPart("drum");
    const [needle, sunspot] = [createPart("needle"), createPart("sunspot")];
    run.salvage = [drum, needle, sunspot];
    expect(equip(run, drum, null)).toMatch("slot");
    expect(equip(run, needle, null)).toBeNull();
    expect(equip(run, sunspot, null)).toMatch("power");
  });

  it("does not let the generator be removed while it is needed", () => {
    const run = startRun(random);
    run.parts.push(createPart("longhammer"));
    expect(stow(run, run.parts[0]!)).toMatch("generator");
    expect(breakDown(run, run.parts[0]!)).toMatch("generator");
  });

  it("limits spares, and turns unclaimed parts into scrap", () => {
    const run = startRun(random);
    run.phase = "workshop";
    run.salvage = [createPart("fins"), createPart("optics"), createPart("arc")];
    const [first, second, third] = run.salvage;
    expect(stow(run, first!)).toBeNull();
    expect(stow(run, second!)).toBeNull();
    expect(stow(run, third!)).toMatch("full");
    const before = run.scrap;
    leaveWorkshop(run);
    expect(run.salvage).toEqual([]);
    expect(run.scrap).toBeGreaterThan(before);
    expect(run.phase).toBe("choose");
  });
});

describe("repairs", () => {
  it("patch a disabled part once, to half durability", () => {
    const run = startRun(random);
    run.scrap = 100;
    const cell = run.parts[0]!;
    expect(buyPatch(run, cell)).toBe(false);
    cell.durability = 0;
    expect(buyPatch(run, cell)).toBe(true);
    expect(run.scrap).toBe(100 - patchCost);
    expect(cell.durability).toBe(modelOf(cell).durability / 2);
    cell.durability = 0;
    expect(buyPatch(run, cell)).toBe(false);
  });

  it("lose a patched part that is disabled again", () => {
    const run = startRun(random);
    const [cell, legs] = run.parts;
    cell!.patched = true;
    win(run, (fight) => {
      for (const part of fight.player.parts) {
        part.durability = 0;
      }
    });
    expect(run.parts).toEqual([legs]);
    expect(isWorking(legs!)).toBe(false);
  });

  it("cost no more scrap than is needed", () => {
    const run = startRun(random);
    run.scrap = 50;
    run.si = maxSi(run) - 6;
    buyRepair(run, 1000);
    expect(run.si).toBe(maxSi(run));
    expect(run.scrap).toBe(48);
  });
});

describe("upgrades", () => {
  it("cost scrap and stop at the last level", () => {
    const run = startRun(random);
    const mount = upgrades.find((u) => u.id === "mount")!;
    run.scrap = mount.costs[0]! - 1;
    expect(buyUpgrade(run, mount)).toBe(false);
    run.scrap = 1000;
    expect(buyUpgrade(run, mount)).toBe(true);
    expect(buyUpgrade(run, mount)).toBe(false);
  });
});

describe("the route", () => {
  it("passes through every area and ends after the last boss", () => {
    const run = startRun(random);
    let fights = 0;
    while (run.phase !== "won") {
      win(run);
      fights += 1;
      if (run.phase === "workshop") {
        leaveWorkshop(run);
      }
    }
    expect(fights).toBe(areas.length * stopsPerArea);
  });

  it("offers two normal enemies and one other option", () => {
    const run = startRun(random);
    expect(run.options).toHaveLength(2);
    run.stop = 1;
    const options = createOptions(run, random);
    expect(options).toHaveLength(3);
    expect(options[2]?.type).toBe("encounter");
  });

  it("ends when the player loses", () => {
    const run = startRun(random);
    const option = firstFight(run);
    const fight = new Fight(playerSpec(run), enemySpec(option), random);
    fight.player.si = 0;
    fight.step(0.01);
    finishFight(run, option, fight, random);
    expect(run.phase).toBe("lost");
  });
});

describe("difficulty", () => {
  it("keeps the designed enemies in the middle, between easier and harder ones", () => {
    const measured = difficulties.map(({ id }) => {
      const run = startRun(random, id);
      const option = firstFight(run);
      const { habits } = findEnemy(option.enemy);
      const { aimFactor, delayFactor } = enemyHabits(run, findEnemy(option.enemy));
      return { si: option.si, aim: aimFactor / habits.aimFactor, delay: delayFactor ?? 1 };
    });
    expect(measured).toHaveLength(3);
    const [easy, normal, hard] = measured;
    expect(normal).toMatchObject({ aim: 1, delay: 1 });
    expect(easy!.si).toBeLessThan(normal!.si);
    expect(hard!.si).toBeGreaterThan(normal!.si);
    expect(easy!.aim).toBeGreaterThan(1);
    expect(hard!.aim).toBeLessThan(1);
    expect(easy!.delay).toBeGreaterThan(1);
    expect(hard!.delay).toBeLessThan(1);
  });
});

describe("saving", () => {
  it("keeps the difficulty, and treats older runs as normal", () => {
    const run = startRun(random, "hard");
    expect(parseRun(JSON.stringify(run))?.difficulty).toBe("hard");
    const { difficulty: _, ...old } = run;
    expect(parseRun(JSON.stringify(old))?.difficulty).toBe("normal");
  });

  it("restores a run", () => {
    const run = startRun(random);
    expect(parseRun(JSON.stringify(run))).toEqual(run);
  });

  it("ignores a save that cannot be used", () => {
    const run = startRun(random);
    expect(parseRun(null)).toBeNull();
    expect(parseRun("{")).toBeNull();
    expect(parseRun(JSON.stringify({ ...run, version: -1 }))).toBeNull();
    expect(parseRun(JSON.stringify({ ...run, difficulty: "gone" }))).toBeNull();
    const text = JSON.stringify(run).replaceAll('"cell"', '"gone"');
    expect(parseRun(text)).toBeNull();
  });
});

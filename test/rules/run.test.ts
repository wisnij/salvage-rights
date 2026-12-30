import { describe, expect, it } from "vitest";
import { areas, stopsPerArea } from "../../src/rules/areas.ts";
import { encounters, findEncounter } from "../../src/rules/encounters.ts";
import { difficulties } from "../../src/rules/difficulty.ts";
import { enemyDesigns, findEnemy } from "../../src/rules/enemies.ts";
import { Fight } from "../../src/rules/fight.ts";
import {
  assignSlots,
  createPart,
  findModel,
  modelOf,
  partModels,
  type Part,
} from "../../src/rules/parts.ts";
import {
  breakDown,
  buyPartRepair,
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
  partRepairPrice,
  partsOfKind,
  playerSpec,
  scrapValue,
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
  const fight = new Fight(playerSpec(run), enemySpec(run, option), random);
  change(fight);
  // The last enemy gets up once.
  for (let i = 0; i < 100 && fight.winner === null; i++) {
    fight.enemy.si = 0;
    fight.step(0.1);
  }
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

  describe("with a weapon in each slot", () => {
    /** A run with three weapons, and no limit from power. */
    function armedRun(): { run: Run; weapons: Part[] } {
      const run = startRun(random);
      run.levels.mount = 1;
      const weapons = ["rattler", "lancet", "rattler"].map((id) => createPart(id));
      run.parts = assignSlots([createPart("bank"), createPart("walker"), ...weapons]);
      return { run, weapons };
    }

    /** The uid of the weapon in each slot, or null for an empty slot. */
    function weaponSlots(run: Run): (number | null)[] {
      const weapons = partsOfKind(run, "weapon");
      return [0, 1, 2].map((slot) => weapons.find((w) => w.slot === slot)?.uid ?? null);
    }

    it.each([0, 1, 2])("changes only slot %i", (slot) => {
      const { run, weapons } = armedRun();
      const expected: (number | null)[] = weapons.map((w) => w.uid);
      expect(weaponSlots(run)).toEqual(expected);

      const rattler = createPart("rattler");
      run.salvage = [rattler];
      expect(equip(run, rattler, weapons[slot]!)).toBeNull();
      expected[slot] = rattler.uid;
      expect(weaponSlots(run)).toEqual(expected);

      expect(stow(run, rattler)).toBeNull();
      expected[slot] = null;
      expect(weaponSlots(run)).toEqual(expected);

      expect(equip(run, rattler, null)).toBeNull();
      expected[slot] = rattler.uid;
      expect(weaponSlots(run)).toEqual(expected);

      expect(breakDown(run, rattler)).toBeNull();
      expected[slot] = null;
      expect(weaponSlots(run)).toEqual(expected);
    });

    it("keeps the slots when a weapon is destroyed in a fight", () => {
      const { run, weapons } = armedRun();
      win(run, () => (weapons[0]!.durability = 0));
      expect(weaponSlots(run)).toEqual([null, weapons[1]!.uid, weapons[2]!.uid]);
      expect(run.salvage.every((part) => part.slot === null)).toBe(true);
    });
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

  it("lets other parts be removed after the generator is lost", () => {
    const run = startRun(random);
    run.parts = [createPart("longhammer"), createPart("lancet"), createPart("skirt")];
    expect(stow(run, run.parts[0]!)).toBeNull();
    expect(breakDown(run, run.parts[0]!)).toBeNull();
    expect(modelIds(run.parts)).toEqual(["skirt"]);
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
  it("restore a damaged component to full, once", () => {
    const run = startRun(random);
    run.scrap = 100;
    const cell = run.parts[0]!;
    const { durability } = modelOf(cell);
    expect(buyPartRepair(run, cell)).toBe(false);
    cell.durability = durability / 2;
    const price = partRepairPrice(cell);
    expect(buyPartRepair(run, cell)).toBe(true);
    expect(run.scrap).toBe(100 - price);
    expect(cell).toMatchObject({ durability, patched: true });
    cell.durability = 1;
    expect(buyPartRepair(run, cell)).toBe(false);
  });

  it("need enough scrap", () => {
    const run = startRun(random);
    const cell = run.parts[0]!;
    cell.durability = 1;
    run.scrap = partRepairPrice(cell) - 1;
    expect(buyPartRepair(run, cell)).toBe(false);
    expect(cell).toMatchObject({ durability: 1, patched: false });
  });

  it("cost more for more damage, and never less than the scrap they add", () => {
    for (const { id } of partModels.values()) {
      const part = createPart(id);
      const full = scrapValue(part);
      let last = 0;
      while (part.durability > 1) {
        part.durability -= 1;
        const price = partRepairPrice(part);
        expect(price).toBeGreaterThanOrEqual(last);
        expect(price).toBeGreaterThanOrEqual(full - scrapValue(part));
        last = price;
      }
    }
  });

  it("cannot bring back a destroyed component, patched or not", () => {
    const run = startRun(random);
    run.spares = [createPart("optics")];
    win(run, (fight) => {
      fight.player.parts[0]!.durability = 0;
      fight.player.parts[1]!.durability = 2;
    });
    expect(modelIds(run.parts)).toEqual(["walker"]);
    expect(modelIds(run.spares)).toEqual(["optics"]);
  });

  it("can come free from the bench, without using up the one repair", () => {
    const run = startRun(random);
    const [cell, legs] = run.parts;
    cell!.durability = 5;
    legs!.durability = 20;
    findEncounter("bench").choices[0]!.apply(run, random);
    expect(cell).toMatchObject({ durability: modelOf(cell!).durability, patched: false });
    expect(legs!.durability).toBe(20);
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
    const fight = new Fight(playerSpec(run), enemySpec(run, option), random);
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
      const damage = enemySpec(run, option).damageDealt;
      return { si: option.si, aim: aimFactor / habits.aimFactor, delay: delayFactor ?? 1, damage };
    });
    expect(measured).toHaveLength(3);
    const [easy, normal, hard] = measured;
    expect(normal).toMatchObject({ aim: 1, delay: 1 });
    expect(easy!.si).toBeLessThan(normal!.si);
    expect(easy!.damage).toBeLessThan(normal!.damage!);
    expect(hard!.damage).toBeGreaterThan(normal!.damage!);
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

  it("gives slots to the parts of older runs, in their order", () => {
    const run = startRun(random);
    run.parts = assignSlots([...run.parts, createPart("rattler"), createPart("lancet")]);
    const old = JSON.stringify(run, (key, value: unknown) => (key === "slot" ? undefined : value));
    expect(old).not.toContain("slot");
    expect(parseRun(old)).toEqual(run);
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

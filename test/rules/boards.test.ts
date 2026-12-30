import { describe, expect, it } from "vitest";
import { boards, boardScrap, chooseBoards, findBoard, type BoardId } from "../../src/rules/boards.ts";
import {
  canSteam,
  chargeRate,
  Fight,
  isOffBalance,
  rules,
  type FighterSpec,
  type Side,
  type Weapon,
} from "../../src/rules/fight.ts";
import { assignSlots, createPart, punch, type Part } from "../../src/rules/parts.ts";
import {
  boardSlots,
  buyUpgrade,
  createOptions,
  finishFight,
  installBoard,
  leaveWorkshop,
  parseRun,
  playerSpec,
  enemySpec,
  scrapBoard,
  spareSlots,
  sparesUsed,
  startRun,
  stow,
  stowBoard,
  upgrades,
  type FightOption,
} from "../../src/rules/run.ts";

const step = 1 / 60;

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

/** The rolls never dodge, stray, or crit. */
function fightWith(board: BoardId | null, player: string[], enemy: string[]): Fight {
  const owned = board === null ? [] : [board];
  return new Fight(spec(player, { boards: owned }), spec(enemy), () => 0.99);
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
  wait(fight, 0.6);
}

/** The player evades a shot this long before it lands. */
function evade(fight: Fight, id: string, seconds: number): void {
  const weapon = weaponOf(fight, "enemy", id);
  weapon.charge = 1;
  fight.aim("enemy", weapon, "frame", 1);
  while (fight.threat()!.first > seconds) {
    fight.step(step);
  }
  fight.evade("player");
  wait(fight, seconds + 0.5);
}

describe("each control board", () => {
  it("Return Fire sends back the shots of a perfect evade", () => {
    const fight = fightWith("returnFire", ["walker"], ["rattler"]);
    evade(fight, "rattler", 0.3);
    const { frameDamage, shots } = weaponOf(fight, "enemy", "rattler").model;
    expect(100 - fight.enemy.si).toBeCloseTo(frameDamage * shots);
    const early = fightWith("returnFire", ["walker"], ["lancet"]);
    evade(early, "lancet", 0.7);
    expect(early.enemy.si).toBe(100);
  });

  it("Counterpunch hits the weapon that fired, once for each evade", () => {
    const fight = fightWith("counterpunch", ["walker"], ["rattler"]);
    evade(fight, "rattler", 0.7);
    const rattler = partOf(fight, "enemy", "rattler");
    expect(createPart("rattler").durability - rattler.durability).toBeCloseTo(punch.partDamage);
  });

  it("Afterburner speeds up weapons after an evade", () => {
    const fight = fightWith("afterburner", ["walker", "drum"], []);
    const before = chargeRate(fight.player);
    fight.evade("player");
    expect(chargeRate(fight.player)).toBeCloseTo(before * rules.afterburnerCharge);
    fight.player.heat = 0;
    wait(fight, rules.afterburnerSeconds + 0.1);
    fight.player.heat = 0;
    expect(chargeRate(fight.player)).toBeCloseTo(before);
  });

  it("Hot Barrels makes shots stronger past the first mark", () => {
    const damage = (heat: number) => {
      const fight = fightWith("hotBarrels", ["lancet", "drum"], []);
      fight.player.heat = heat;
      strike(fight, "lancet", "frame");
      return 100 - fight.enemy.si;
    };
    expect(damage(70)).toBeCloseTo(damage(0) * rules.hotBarrelsDamage);
  });

  it("Redline turns the slowdown from heat around", () => {
    const rate = (board: BoardId | null) => {
      const fight = fightWith(board, ["drum"], []);
      fight.player.heat = 90;
      return chargeRate(fight.player);
    };
    expect(rate("redline")).toBeGreaterThan(1);
    expect(rate(null)).toBeLessThan(1);
  });

  it("Steam Valve allows steam at the first mark", () => {
    const fight = fightWith("steamValve", [], []);
    fight.player.heat = rules.hotAt;
    expect(canSteam(fight.player)).toBe(true);
    fight.player.boards = [];
    expect(canSteam(fight.player)).toBe(false);
  });

  it("Bare Knuckles counts the empty weapon slots", () => {
    const damage = (parts: string[]) => {
      const fight = fightWith("bareKnuckles", parts, []);
      strike(fight, "punch", "frame");
      return 100 - fight.enemy.si;
    };
    expect(damage([])).toBeCloseTo(punch.frameDamage + 2 * rules.bareKnucklesDamage);
    expect(damage(["lancet", "breaker"])).toBeCloseTo(punch.frameDamage);
  });

  it("Hard Pull and Deep Magazine reward tearing", () => {
    const fight = fightWith("hardPull", ["lancet", "breaker", "drum"], ["rattler"]);
    fight.player.boards = ["hardPull", "deepMagazine"];
    fight.enemy.offBalanceLeft = 3;
    partOf(fight, "enemy", "rattler").durability = 1;
    fight.tear(partOf(fight, "enemy", "rattler"));
    expect(100 - fight.enemy.si).toBeCloseTo(rules.hardPullDamage);
    expect(fight.player.weapons[0]!.shotsLeft).toBe(rules.heldShots + rules.deepMagazineShots);
  });

  it("Chain Blast damages every other component, and can go on", () => {
    const fight = fightWith("chainBlast", ["lancet", "optics"], ["rattler", "drum", "fins"]);
    partOf(fight, "enemy", "rattler").durability = 1;
    partOf(fight, "enemy", "drum").durability = 1;
    strike(fight, "lancet", partOf(fight, "enemy", "rattler"));
    expect(partOf(fight, "enemy", "drum").durability).toBe(0);
    const fins = partOf(fight, "enemy", "fins");
    expect(createPart("fins").durability - fins.durability).toBeCloseTo(2 * rules.chainBlastDamage);
  });

  it("Backfire hurts an enemy that is interrupted", () => {
    const damage = (board: BoardId | null) => {
      const fight = fightWith(board, ["lancet", "optics"], ["longhammer"]);
      const hammer = weaponOf(fight, "enemy", "longhammer");
      hammer.charge = 1;
      fight.aim("enemy", hammer, "frame", 3);
      strike(fight, "lancet", hammer.part!);
      return 100 - fight.enemy.si;
    };
    expect(damage("backfire")).toBeGreaterThan(damage(null) + 10);
  });

  it("Worn In speeds up a weapon that is nearly destroyed", () => {
    const fight = fightWith("wornIn", ["longhammer", "lancet", "bulb"], []);
    fight.player.weapons.forEach((w) => (w.charge = 0));
    partOf(fight, "player", "longhammer").durability = 1;
    fight.step(0.5);
    const seconds = (id: string) =>
      weaponOf(fight, "player", id).charge * weaponOf(fight, "player", id).model.chargeSeconds;
    expect(seconds("longhammer")).toBeCloseTo(seconds("lancet") * rules.wornInCharge);
  });

  it("Magnet takes weapons that are not loose, but only from an enemy that is off balance", () => {
    const fight = fightWith("magnet", [], ["rattler", "drum"]);
    expect(fight.canTear(partOf(fight, "enemy", "rattler"))).toBe(false);
    fight.enemy.offBalanceLeft = 1;
    expect(fight.canTear(partOf(fight, "enemy", "rattler"))).toBe(true);
    expect(fight.canTear(partOf(fight, "enemy", "drum"))).toBe(false);
  });

  it("Slag Heart strikes back when the player shuts down", () => {
    const fight = fightWith("slagHeart", ["lancet"], []);
    fight.player.heat = 99;
    strike(fight, "lancet", "frame");
    expect(fight.player.shutdown).toBe(true);
    expect(isOffBalance(fight.enemy)).toBe(true);
    expect(100 - fight.enemy.si).toBeGreaterThan(rules.slagHeartDamage);
  });

  it("Storm Caller strikes once each time that the enemy loses its balance", () => {
    const fight = fightWith("stormCaller", ["walker"], ["lancet"]);
    evade(fight, "lancet", 0.3);
    expect(100 - fight.enemy.si).toBeCloseTo(rules.stormCallerDamage);
  });
});

describe("finding boards", () => {
  const random = () => 0.3;

  it("has short names, so that they fit on the buttons", () => {
    for (const { name } of boards) {
      expect(name.length).toBeLessThanOrEqual(13);
    }
  });

  it("never offers a board that the player owns, and prefers one that goes with it", () => {
    const [first] = chooseBoards(1, ["redline"], [], true, random);
    expect(first).not.toBe("redline");
    expect(findBoard(first!).family).toBe("heat");
    expect(new Set(chooseBoards(20, ["redline"], ["hotBarrels"], false, random)).size).toBe(10);
  });

  it("gives the boards of an enemy to the player who defeats it", () => {
    const run = startRun(random);
    const option = run.options[0] as FightOption;
    expect(option.boards).toEqual([]);
    option.boards = ["redline"];
    const fight = new Fight(playerSpec(run), enemySpec(run, option), random);
    fight.enemy.si = 0;
    fight.step(step);
    finishFight(run, option, fight, random);
    expect(run.newBoards).toEqual(["redline"]);
    const later = run.options.filter((o) => o.type === "fight");
    expect(later.every((o) => o.boards.length > 0)).toBe(true);
    leaveWorkshop(run);
    expect(run.boards).toEqual(["redline"]);
  });

  it("needs a free slot, or a board to replace", () => {
    const run = startRun(random);
    run.boards = ["redline", "wornIn"];
    run.newBoards = ["magnet"];
    expect(run.boards).toHaveLength(boardSlots(run));
    expect(installBoard(run, "magnet", null)).toBe("There is no free slot");
    expect(installBoard(run, "magnet", "wornIn")).toBeNull();
    expect(run.boards).toEqual(["redline", "magnet"]);
    // The old one can still be kept or scrapped.
    expect(run.newBoards).toEqual(["wornIn"]);
  });

  it("can be kept as spares, in the same slots as components", () => {
    const run = startRun(random);
    run.boards = ["redline"];
    run.newBoards = ["magnet", "wornIn"];
    run.salvage = [createPart("lancet")];
    expect(stowBoard(run, "magnet")).toBeNull();
    expect(stow(run, run.salvage[0]!)).toBeNull();
    expect(sparesUsed(run)).toBe(spareSlots(run));
    expect(stowBoard(run, "wornIn")).toBe("Your spare slots are full");
    run.salvage = [createPart("lancet")];
    expect(stow(run, run.salvage[0]!)).toBe("Your spare slots are full");
    expect(stowBoard(run, "redline")).toBe("Your spare slots are full");
    expect([run.boards, run.newBoards]).toEqual([["redline"], ["wornIn"]]);
  });

  it("change places with a spare, also when the spare slots are full", () => {
    const run = startRun(random);
    run.boards = ["redline", "wornIn"];
    run.spareBoards = ["magnet", "backfire"];
    expect(installBoard(run, "magnet", "redline")).toBeNull();
    expect(run.boards).toEqual(["wornIn", "magnet"]);
    expect(run.spareBoards).toEqual(["redline", "backfire"]);
  });

  it("keeps spares when the player moves on, and scraps the rest", () => {
    const run = startRun(random);
    run.boards = ["redline", "wornIn"];
    run.spareBoards = ["magnet"];
    run.newBoards = ["backfire"];
    const { scrap } = run;
    leaveWorkshop(run);
    expect(run.boards).toEqual(["redline", "wornIn"]);
    expect(run.spareBoards).toEqual(["magnet"]);
    expect(run.newBoards).toEqual([]);
    expect(run.scrap).toBe(scrap + boardScrap);
    expect(parseRun(JSON.stringify(run))!.spareBoards).toEqual(["magnet"]);
  });

  it("can be scrapped from every place", () => {
    const run = startRun(random);
    run.boards = ["redline"];
    run.spareBoards = ["magnet"];
    run.newBoards = ["wornIn"];
    const { scrap } = run;
    (["redline", "magnet", "wornIn"] as const).forEach((id) => expect(scrapBoard(run, id)).toBeNull());
    expect([run.boards, run.spareBoards, run.newBoards]).toEqual([[], [], []]);
    expect(run.scrap).toBe(scrap + 3 * boardScrap);
    expect(scrapBoard(run, "redline")).toBe("You do not have this board");
  });

  it("are not offered while they are spares, and do nothing in a fight", () => {
    const run = startRun(random);
    run.stop = 1;
    run.spareBoards = ["redline"];
    for (let i = 0; i < 40; i++) {
      const options = createOptions(run, () => i / 40);
      expect(options.flatMap((o) => (o.type === "fight" ? o.boards : []))).not.toContain("redline");
    }
    expect(playerSpec(run).boards).toEqual([]);
  });

  it("starts with two slots, and can buy two more", () => {
    const run = startRun(random);
    const socket = upgrades.find((u) => u.id === "socket")!;
    run.scrap = 1000;
    run.area = 3;
    expect(boardSlots(run)).toBe(2);
    expect(buyUpgrade(run, socket)).toBe(true);
    expect(buyUpgrade(run, socket)).toBe(true);
    expect(boardSlots(run)).toBe(4);
    expect(buyUpgrade(run, socket)).toBe(false);
  });

  it("keeps the boards of a run that has more than fit now", () => {
    const saved = JSON.parse(JSON.stringify(startRun(random)));
    delete saved.levels.socket;
    saved.boards = ["redline", "wornIn", "backfire"];
    saved.newBoards = ["magnet", "chainBlast"];
    const run = parseRun(JSON.stringify(saved))!;
    expect(boardSlots(run)).toBe(2);
    expect(installBoard(run, "magnet", null)).toBe("There is no free slot");
    expect(installBoard(run, "magnet", "wornIn")).toBeNull();
    leaveWorkshop(run);
    expect(run.boards).toEqual(["redline", "backfire", "magnet"]);
  });

  it("reads runs that were saved before there were boards", () => {
    const run = JSON.parse(JSON.stringify(startRun(random)));
    delete run.boards;
    delete run.newBoards;
    delete run.spareBoards;
    run.options.forEach((option: Partial<FightOption>) => delete option.boards);
    const restored = parseRun(JSON.stringify(run))!;
    expect(restored.boards).toEqual([]);
    expect(restored.spareBoards).toEqual([]);
    expect((restored.options[0] as FightOption).boards).toEqual([]);
  });
});

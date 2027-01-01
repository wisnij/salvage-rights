import { describe, expect, it } from "vitest";
import {
  armorOf,
  canEvade,
  canFire,
  chargeRate,
  Fight,
  maxShield,
  rules,
  type FightConditions,
  type FighterSpec,
  type Side,
  type Target,
  type Weapon,
} from "../../src/rules/fight.ts";
import { assignSlots, createPart, type Part } from "../../src/rules/parts.ts";

/** A roll that never dodges, strays, or crits. */
const steady = () => 0.99;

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

function newFight(
  player: FighterSpec,
  enemy: FighterSpec,
  random = steady,
  conditions?: FightConditions,
): Fight {
  return new Fight(player, enemy, random, conditions);
}

function weaponOf(fight: Fight, side: Side, id: string): Weapon {
  const weapon = fight[side].weapons.find((w) => w.model.id === id);
  if (weapon === undefined) {
    throw new Error(`No ${id}`);
  }
  return weapon;
}

function partOf(fight: Fight, side: Side, id: string): Part {
  const part = fight[side].parts.find((p) => p.model === id);
  if (part === undefined) {
    throw new Error(`No ${id}`);
  }
  return part;
}

/** Fires at once, and waits for the shot to land. */
function shoot(fight: Fight, side: Side, id: string, target: Target): void {
  const weapon = weaponOf(fight, side, id);
  weapon.charge = 1;
  fight.fire(side, weapon, target);
  for (let i = 0; i < 30; i++) {
    fight.step(0.05);
  }
}

describe("weapons", () => {
  it("charge over time, then wait to be fired", () => {
    const fight = newFight(spec(["longhammer", "drum"]), spec([]));
    const hammer = weaponOf(fight, "player", "longhammer");
    fight.step(4);
    expect(hammer.charge).toBeCloseTo(0.5);
    expect(canFire(fight.player, hammer)).toBe(false);
    fight.step(20);
    expect(hammer.charge).toBe(1);
    expect(canFire(fight.player, hammer)).toBe(true);
  });

  it("deal their damage when the shot lands, not when it is fired", () => {
    const fight = newFight(spec(["longhammer"]), spec([]));
    const hammer = weaponOf(fight, "player", "longhammer");
    hammer.charge = 1;
    fight.fire("player", hammer, "frame");
    expect(fight.enemy.si).toBe(100);
    fight.step(0.5);
    expect(fight.enemy.si).toBe(77);
  });

  it("damage a component and a little SI when they hit it", () => {
    const fight = newFight(
      spec(["longhammer", "optics"]),
      spec(["drum"]),
    );
    const drum = partOf(fight, "enemy", "drum");
    shoot(fight, "player", "longhammer", drum);
    expect(drum.durability).toBe(42 - 14);
    expect(fight.enemy.si).toBeCloseTo(100 - 14 * rules.siDamageFromPartHit);
  });

  it("include a punch that works when everything is broken", () => {
    const fight = newFight(spec(["rattler", "drum"]), spec([]));
    fight.player.parts.forEach((part) => (part.durability = 0));
    fight.step(20);
    const usable = fight.player.weapons.filter((w) => canFire(fight.player, w));
    expect(usable.map((w) => w.model.id)).toEqual(["punch"]);
  });

  it("cannot be fired early or at a destroyed component", () => {
    const fight = newFight(spec(["rattler"]), spec(["drum"]));
    const rattler = weaponOf(fight, "player", "rattler");
    expect(() => fight.fire("player", rattler, "frame")).toThrow("cannot fire");
    rattler.charge = 1;
    const drum = partOf(fight, "enemy", "drum");
    drum.durability = 0;
    expect(() => fight.fire("player", rattler, drum)).toThrow("destroyed");
  });
});

describe("damage types", () => {
  it("armor stops small hits better than heavy ones", () => {
    const armored = () => spec([], { armor: 2 });
    const small = newFight(spec(["rattler"]), armored());
    shoot(small, "player", "rattler", "frame");
    expect(small.enemy.si).toBe(100 - 3 * 1);
    const heavy = newFight(spec(["longhammer"]), armored());
    shoot(heavy, "player", "longhammer", "frame");
    expect(heavy.enemy.si).toBe(100 - 21);
    const piercing = newFight(spec(["needle"]), armored());
    shoot(piercing, "player", "needle", "frame");
    expect(piercing.enemy.si).toBe(100 - 19);
  });

  it("thermal weapons heat the target, and mirror coating reduces it", () => {
    const plain = newFight(spec(["furnace"]), spec([]));
    const mirrored = newFight(spec(["furnace"]), spec(["mirror"]));
    for (const fight of [plain, mirrored]) {
      const furnace = weaponOf(fight, "player", "furnace");
      furnace.charge = 1;
      fight.fire("player", furnace, "frame");
      fight.step(0.4);
    }
    expect(plain.enemy.heat).toBeCloseTo(17);
    expect(mirrored.enemy.heat).toBeCloseTo(17 * 0.4);
  });

  it("damage follows the fighter's multiplier, including splash", () => {
    const hurt = (damageDealt: number) => {
      const fight = newFight(spec(["thumper"], { damageDealt }), spec(["cell", "walker"]));
      const [cell, walker] = fight.enemy.parts;
      const before = [cell!.durability, walker!.durability, fight.enemy.si];
      shoot(fight, "player", "thumper", cell!);
      return [cell!.durability, walker!.durability, fight.enemy.si].map((n, i) => before[i]! - n);
    };
    const full = hurt(1);
    hurt(0.5).forEach((damage, i) => {
      expect(full[i]).toBeGreaterThan(0);
      expect(damage).toBeCloseTo(full[i]! / 2);
    });
  });

  it("blast weapons splash onto other components", () => {
    const fight = newFight(spec(["thumper"]), spec(["drum", "fins"]));
    shoot(fight, "player", "thumper", "frame");
    expect(partOf(fight, "enemy", "drum").durability).toBe(42 - 5);
    expect(partOf(fight, "enemy", "fins").durability).toBe(26 - 5);
  });

  it("shock weapons drain charge", () => {
    const fight = newFight(spec(["arc"]), spec(["longhammer"]));
    const hammer = weaponOf(fight, "enemy", "longhammer");
    hammer.charge = 0.5;
    const arc = weaponOf(fight, "player", "arc");
    arc.charge = 1;
    fight.fire("player", arc, "frame");
    fight.step(0.15);
    expect(hammer.charge).toBeLessThan(0.35);
  });

  it("the ion lance takes a component offline for a while", () => {
    const fight = newFight(
      spec(["stillwater", "optics"]),
      spec(["bank", "drum"]),
    );
    fight.enemy.parts.pop();
    shoot(fight, "player", "stillwater", partOf(fight, "enemy", "bank"));
    expect(chargeRate(fight.enemy)).toBe(rules.chargeRateWithoutGenerator);
    fight.step(6);
    expect(chargeRate(fight.enemy)).toBeCloseTo(1.18);
  });
});

describe("shields", () => {
  it("absorb damage, and recharge when they are left alone", () => {
    const fight = newFight(spec(["longhammer"]), spec(["bubble"]));
    expect(maxShield(fight.enemy)).toBe(22);
    shoot(fight, "player", "longhammer", "frame");
    expect(fight.enemy.si).toBe(99);
    expect(fight.enemy.shield).toBe(0);
    for (let i = 0; i < 100; i++) {
      fight.step(0.1);
    }
    expect(fight.enemy.shield).toBeGreaterThan(15);
  });

  it("are stripped quickly by shock weapons", () => {
    const fight = newFight(spec(["arc"]), spec(["bubble"]));
    shoot(fight, "player", "arc", "frame");
    expect(fight.enemy.shield).toBeCloseTo(22 - 8 * rules.shockShieldFactor);
    expect(fight.enemy.si).toBe(100);
  });
});

describe("timing", () => {
  it("evading avoids every shot that lands in time", () => {
    const fight = newFight(spec(["walker"]), spec(["longhammer"]));
    const hammer = weaponOf(fight, "enemy", "longhammer");
    hammer.charge = 1;
    fight.fire("enemy", hammer, "frame");
    expect(fight.evade("player")).toBe(true);
    fight.step(0.5);
    expect(fight.player.si).toBe(100);
    expect(canEvade(fight.player)).toBe(false);
  });

  it("evading needs working legs", () => {
    const fight = newFight(spec(["walker"]), spec([]));
    partOf(fight, "player", "walker").durability = 0;
    expect(fight.evade("player")).toBe(false);
  });

  it("an aimed weapon fires by itself, unless it is hit first", () => {
    const setUp = () => {
      const fight = newFight(spec(["lancet", "optics"]), spec(["longhammer"]));
      const hammer = weaponOf(fight, "enemy", "longhammer");
      hammer.charge = 1;
      fight.aim("enemy", hammer, "frame", 2);
      return { fight, hammer };
    };
    const ignored = setUp().fight;
    for (let i = 0; i < 60; i++) {
      ignored.step(0.05);
    }
    expect(ignored.player.si).toBe(77);

    const { fight, hammer } = setUp();
    shoot(fight, "player", "lancet", partOf(fight, "enemy", "longhammer"));
    expect(hammer.aim).toBeNull();
    expect(fight.takeEvents().map((e) => e.type)).toContain("interrupted");
    expect(fight.player.si).toBe(100);
  });
});

describe("heat", () => {
  it("shuts the robot down at the maximum, until it cools", () => {
    const fight = newFight(spec(["longhammer"]), spec([]));
    fight.player.heat = 90;
    const hammer = weaponOf(fight, "player", "longhammer");
    hammer.charge = 1;
    fight.fire("player", hammer, "frame");
    expect(fight.player.shutdown).toBe(true);
    hammer.charge = 1;
    expect(canFire(fight.player, hammer)).toBe(false);
    for (let i = 0; i < 100; i++) {
      fight.step(0.1);
    }
    expect(fight.player.shutdown).toBe(false);
  });

  it("is removed by venting, which stops weapons from charging", () => {
    const fight = newFight(spec(["fins"]), spec([]));
    fight.player.heat = 60;
    expect(fight.vent("player")).toBe(true);
    expect(chargeRate(fight.player)).toBe(0);
    for (let i = 0; i < 25; i++) {
      fight.step(0.1);
    }
    expect(fight.player.heat).toBeLessThan(25);
    expect(chargeRate(fight.player)).toBeGreaterThan(0);
  });

  it("attracts lightning in a storm", () => {
    const conditions = { coolingFactor: 1, lightningEvery: 4, enemyPartRepair: 0 };
    const fight = newFight(spec([]), spec([]), steady, conditions);
    fight.enemy.heat = 50;
    for (let i = 0; i < 41; i++) {
      fight.step(0.1);
    }
    expect(fight.enemy.si).toBeLessThan(100);
    expect(fight.player.si).toBe(100);
  });
});

describe("swapping", () => {
  it("takes time, and the new weapon arrives uncharged", () => {
    const spare = createPart("lancet");
    const fight = newFight(spec(["rattler"], { spares: [spare] }), spec([]));
    const rattler = partOf(fight, "player", "rattler");
    weaponOf(fight, "player", "rattler").charge = 1;
    expect(fight.startSwap("player", spare, rattler)).toBe(true);
    expect(weaponOf(fight, "player", "rattler").charge).toBe(0);
    for (let i = 0; i * 0.05 <= rules.swapSeconds; i++) {
      fight.step(0.05);
    }
    expect(weaponOf(fight, "player", "lancet").charge).toBeLessThan(0.05);
    expect(fight.player.spares).toEqual([rattler]);
  });

  it("uses the slot of the old weapon, and leaves the others alone", () => {
    const spare = createPart("breaker");
    const fight = newFight(spec(["rattler", "lancet"], { spares: [spare] }), spec([]));
    const [rattler, lancet] = fight.player.parts;
    fight.startSwap("player", spare, rattler!);
    fight.step(rules.swapSeconds);
    expect([spare.slot, lancet!.slot, rattler!.slot]).toEqual([0, 1, null]);
    expect(fight.player.weapons.map((w) => w.model.id)).toEqual(["punch", "breaker", "lancet"]);
  });

  it("fills an empty slot without moving the other weapon", () => {
    const spare = createPart("breaker");
    const lancet = createPart("lancet");
    lancet.slot = 1;
    const fight = newFight(spec([], { parts: [lancet], spares: [spare] }), spec([]));
    fight.startSwap("player", spare, null);
    fight.step(rules.swapSeconds);
    expect([spare.slot, lancet.slot]).toEqual([0, 1]);
    expect(fight.player.weapons.map((w) => w.model.id)).toEqual(["punch", "breaker", "lancet"]);
  });
});

describe("components", () => {
  it("only help while they work", () => {
    const fight = newFight(spec(["plates", "treads", "drum"]), spec([]));
    expect(armorOf(fight.player)).toBe(3);
    fight.player.parts.forEach((part) => (part.durability = 0));
    expect(armorOf(fight.player)).toBe(0);
    expect(chargeRate(fight.player)).toBe(rules.chargeRateWithoutGenerator);
  });

  it("without sensors, shots at components often miss", () => {
    const roll = () => 0.3;
    const fight = newFight(spec(["rattler"]), spec(["drum"]), roll);
    shoot(fight, "player", "rattler", partOf(fight, "enemy", "drum"));
    const missed = fight.takeEvents().filter((e) => e.type === "missed");
    expect(missed).toHaveLength(3);
    shoot(fight, "player", "rattler", "frame");
    expect(fight.enemy.si).toBeLessThan(100);
  });

  it("the Lancet hits the chosen component without sensors, unless the target evades", () => {
    const shots = (id: string, isEvading = false) => {
      // The lowest roll: anything that can miss by chance does.
      const fight = newFight(spec([id]), spec(["drum"]), () => 0);
      const drum = partOf(fight, "enemy", "drum");
      const { durability } = drum;
      if (isEvading) {
        fight.enemy.evadeLeft = 10;
      }
      shoot(fight, "player", id, drum);
      return drum.durability < durability;
    };
    expect(shots("lancet")).toBe(true);
    expect(shots("lancet", true)).toBe(false);
    expect(shots("needle")).toBe(false);
  });
});

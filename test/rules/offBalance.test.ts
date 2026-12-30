import { describe, expect, it } from "vitest";
import {
  canFire,
  canRush,
  canSteam,
  Fight,
  flightTime,
  isOffBalance,
  rules,
  type FighterSpec,
  type FightEvent,
  type Side,
  type Weapon,
} from "../../src/rules/fight.ts";
import { assignSlots, createPart, type Part } from "../../src/rules/parts.ts";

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
function newFight(player: FighterSpec, enemy: FighterSpec): Fight {
  return new Fight(player, enemy, () => 0.99);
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

function types(fight: Fight): FightEvent["type"][] {
  return fight.takeEvents().map((event) => event.type);
}

function strike(fight: Fight, id: string, target: Part | "frame"): void {
  const weapon = weaponOf(fight, "player", id);
  weapon.charge = 1;
  fight.fire("player", weapon, target);
  wait(fight, flightTime(weapon.model) + 0.5);
}

/** The enemy aims, and the player evades when the attack is this close. */
function evadeAt(weaponId: string, seconds: number): Fight {
  const fight = newFight(spec(["walker"]), spec([weaponId, "drum"]));
  const weapon = weaponOf(fight, "enemy", weaponId);
  weapon.charge = 1;
  fight.aim("enemy", weapon, "frame", 1.5);
  while (fight.threat()!.first > seconds) {
    fight.step(step);
  }
  fight.evade("player");
  return fight;
}

/** The enemy is off balance. */
function offBalanceFight(player: string[], enemy: string[], extra: Partial<FighterSpec> = {}): Fight {
  const fight = newFight(spec(player, extra), spec(enemy));
  fight.enemy.offBalanceLeft = 5;
  return fight;
}

describe("the next attack", () => {
  it.each(["lancet", "rattler", "thumper", "hornet"])("lands when it says: %s", (id) => {
    const fight = newFight(spec(["walker"]), spec([id, "drum"]));
    const weapon = weaponOf(fight, "enemy", id);
    weapon.charge = 1;
    fight.aim("enemy", weapon, "frame", 1);
    const { first, last, key } = fight.threat()!;
    let landed: number[] = [];
    for (let t = step; t < 4; t += step) {
      fight.step(step);
      const next = fight.threat();
      if (next !== null) {
        expect(next.key).toBe(key);
      }
      landed = landed.concat(fight.takeEvents().filter((e) => e.type === "hit").map(() => t));
    }
    expect(landed).toHaveLength(weapon.model.shots);
    expect(Math.abs(landed[0]! - first)).toBeLessThan(0.05);
    expect(Math.abs(landed.at(-1)! - last)).toBeLessThan(0.05);
  });
});

describe("a perfect evade", () => {
  // The shortest and the longest flight, and a burst.
  it.each(["lancet", "thumper", "rattler"])("works from the moment that it is announced: %s", (id) => {
    const fight = evadeAt(id, rules.perfectSeconds);
    wait(fight, 1.2);
    const events = types(fight);
    expect(events.filter((type) => type === "perfect")).toHaveLength(1);
    expect(events).toContain("offBalance");
    expect(events).not.toContain("hit");
  });

  it("is not perfect if it comes early, but the shot still misses", () => {
    const fight = evadeAt("lancet", 0.7);
    wait(fight, 0.85);
    const events = types(fight);
    expect(events).toContain("missed");
    expect(events).not.toContain("perfect");
    expect(isOffBalance(fight.enemy)).toBe(false);
  });

  it("does not put the enemy off balance again while it keeps its balance", () => {
    const fight = evadeAt("lancet", 0.3);
    fight.enemy.steadyLeft = 5;
    wait(fight, 0.5);
    expect(types(fight)).toContain("perfect");
    expect(isOffBalance(fight.enemy)).toBe(false);
  });
});

describe("an enemy that is off balance", () => {
  it("cannot act, and takes more damage to its frame", () => {
    const fight = offBalanceFight(["longhammer"], ["lancet", "drum", "walker"]);
    weaponOf(fight, "enemy", "lancet").charge = 1;
    expect(canFire(fight.enemy, weaponOf(fight, "enemy", "lancet"))).toBe(false);
    expect(fight.evade("enemy")).toBe(false);
    strike(fight, "longhammer", "frame");
    const damage = weaponOf(fight, "player", "longhammer").model.frameDamage;
    expect(100 - fight.enemy.si).toBeCloseTo(damage * rules.offBalanceDamageTaken);
  });

  it("falls when it loses its legs, even if it keeps its balance otherwise", () => {
    const fight = newFight(spec(["breaker", "optics"]), spec(["walker"]));
    fight.enemy.steadyLeft = 5;
    partOf(fight, "enemy", "walker").durability = 1;
    strike(fight, "breaker", partOf(fight, "enemy", "walker"));
    expect(isOffBalance(fight.enemy)).toBe(true);
  });
});

describe("tearing off a component", () => {
  it("needs an enemy that is off balance and a loose component", () => {
    const fight = offBalanceFight([], ["lancet", "drum"]);
    const lancet = partOf(fight, "enemy", "lancet");
    expect(fight.tear(lancet)).toBe(false);
    lancet.durability *= rules.looseAt;
    expect(fight.canTear(lancet)).toBe(true);
    fight.enemy.offBalanceLeft = 0;
    expect(fight.tear(lancet)).toBe(false);
  });

  it("works on a component that was hit while the enemy was off balance", () => {
    const fight = offBalanceFight(["rattler"], ["drum"]);
    const drum = partOf(fight, "enemy", "drum");
    expect(fight.isLoose(drum)).toBe(false);
    strike(fight, "rattler", drum);
    expect(fight.isLoose(drum)).toBe(true);
  });

  it("fits a weapon into an empty slot, ready to fire", () => {
    const fight = offBalanceFight(["drum"], ["rattler", "lancet"]);
    const rattler = partOf(fight, "enemy", "rattler");
    rattler.durability = 5;
    fight.tear(rattler);
    expect(fight.enemy.parts).not.toContain(rattler);
    expect(fight.player.parts).toContain(rattler);
    expect(rattler.durability).toBe(5);
    expect(weaponOf(fight, "player", "rattler").charge).toBe(1);
    expect(canFire(fight.player, weaponOf(fight, "player", "rattler"))).toBe(false);
    wait(fight, rules.tearSeconds);
    expect(canFire(fight.player, weaponOf(fight, "player", "rattler"))).toBe(true);
    expect(fight.haul).toEqual([]);
  });

  it("puts a new weapon in the place of a destroyed one", () => {
    const fight = offBalanceFight(["lancet", "breaker", "drum"], ["rattler"]);
    const lancet = partOf(fight, "player", "lancet");
    const rattler = partOf(fight, "enemy", "rattler");
    lancet.durability = 0;
    rattler.durability = 5;
    fight.tear(rattler);
    expect(fight.player.parts).not.toContain(lancet);
    expect(rattler.slot).toBe(0);
    expect(fight.player.weapons.map((w) => w.model.id)).toEqual(["punch", "rattler", "breaker"]);
  });

  it("puts a weapon without a free slot in the player's hand for a few shots", () => {
    const fight = offBalanceFight(["lancet", "breaker", "drum"], ["rattler"], { si: 90 });
    const rattler = partOf(fight, "enemy", "rattler");
    rattler.durability = 5;
    fight.tear(rattler);
    expect(fight.haul).toEqual([rattler]);
    expect(fight.player.parts).not.toContain(rattler);
    for (let i = 0; i < rules.heldShots; i++) {
      expect(fight.player.weapons[0]!.model.id).toBe("rattler");
      wait(fight, 1);
      strike(fight, "rattler", "frame");
    }
    expect(fight.player.weapons[0]!.model.id).toBe("punch");
    expect(fight.player.weapons).toHaveLength(3);
  });

  it("does not hurt the component if a shot arrives late", () => {
    const fight = offBalanceFight(["thumper", "drum"], ["rattler"]);
    const rattler = partOf(fight, "enemy", "rattler");
    rattler.durability = 5;
    const thumper = weaponOf(fight, "player", "thumper");
    thumper.charge = 1;
    fight.fire("player", thumper, rattler);
    fight.tear(rattler);
    wait(fight, 1.5);
    expect(rattler.durability).toBe(5);
    expect(fight.enemy.si).toBeLessThan(100);
  });

  it("helps in a way that depends on the component", () => {
    const fight = offBalanceFight(
      ["lancet", "drum", "fins", "walker", "mesh"],
      ["drum", "fins", "walker", "mesh", "lancet"],
      { si: 50 },
    );
    fight.enemy.parts.forEach((part) => (part.durability = 1));
    const tear = (id: string) => {
      fight.player.tearLeft = 0;
      expect(fight.tear(partOf(fight, "enemy", id))).toBe(true);
    };
    fight.player.heat = 60;
    fight.player.evadeCooldown = 5;
    weaponOf(fight, "enemy", "lancet").charge = 1;
    tear("drum");
    expect(fight.player.weapons.every((w) => w.charge === 1)).toBe(true);
    expect(weaponOf(fight, "enemy", "lancet").charge).toBe(0);
    tear("fins");
    expect(fight.player.heat).toBe(0);
    expect(fight.enemy.heat).toBe(rules.lostRadiatorHeat);
    tear("walker");
    expect(fight.player.evadeCooldown).toBe(0);
    tear("mesh");
    expect(fight.player.si).toBe(50 + rules.tornModuleSi);
    expect(fight.haul).toHaveLength(4);
  });

  it("is what the fist does to a component that it would break", () => {
    const fight = newFight(spec([]), spec(["lancet"]));
    const lancet = partOf(fight, "enemy", "lancet");
    lancet.durability = 3;
    strike(fight, "punch", lancet);
    expect(lancet.durability).toBe(3);
    expect(fight.enemy.parts).toEqual([]);
    expect(fight.player.parts.concat(fight.haul)).toContain(lancet);
  });

  it("ends the fight if the enemy is nearly defeated", () => {
    const fight = offBalanceFight([], []);
    expect(fight.tear("frame")).toBe(false);
    fight.enemy.si = 100 * rules.finishAt;
    expect(fight.tear("frame")).toBe(true);
    fight.step(step);
    expect(fight.winner).toBe("player");
  });
});

describe("spending heat", () => {
  it("makes a half charged weapon ready at once, and costs less for one that is nearly ready", () => {
    const cost = (charge: number) => {
      const fight = newFight(spec(["longhammer", "drum"]), spec([]));
      const hammer = weaponOf(fight, "player", "longhammer");
      hammer.charge = charge;
      expect(fight.rush("player", hammer)).toBe(true);
      expect(hammer.charge).toBe(1);
      return fight.player.heat;
    };
    expect(cost(0.5)).toBeGreaterThan(cost(0.9));
    const early = newFight(spec(["longhammer", "drum"]), spec([]));
    const hammer = weaponOf(early, "player", "longhammer");
    hammer.charge = 0.4;
    expect(canRush(early.player, hammer)).toBe(false);
    expect(early.rush("player", hammer)).toBe(false);
  });

  it("steams the enemy if the player vents when very hot", () => {
    const fight = newFight(spec(["drum"]), spec(["drum"]));
    fight.enemy.steadyLeft = 5;
    fight.player.heat = rules.steamAt - 1;
    expect(canSteam(fight.player)).toBe(false);
    fight.player.heat = rules.steamAt;
    fight.vent("player");
    expect(isOffBalance(fight.enemy)).toBe(true);
    expect(fight.enemy.heat).toBe(rules.steamHeat);
  });
});

describe("the last stand", () => {
  function failing(): Fight {
    const fight = newFight(spec(["lancet", "drum"], { si: 0.5 }), spec(["lancet", "drum"]));
    fight.player.heat = 90;
    const lancet = weaponOf(fight, "enemy", "lancet");
    lancet.charge = 1;
    fight.fire("enemy", lancet, "frame");
    wait(fight, 0.3);
    return fight;
  }

  it("gives the player a few seconds, once", () => {
    const fight = failing();
    expect(fight.winner).toBeNull();
    expect(fight.player.lastStand).not.toBeNull();
    expect(fight.player.heat).toBe(0);
    wait(fight, rules.lastStandSeconds + 0.1);
    expect(fight.winner).toBe("enemy");
  });

  it("ends well if the enemy is defeated in time", () => {
    const fight = failing();
    fight.enemy.si = 5;
    strike(fight, "lancet", "frame");
    expect(fight.winner).toBe("player");
    expect(fight.player.si).toBe(rules.lastStandSi);
  });
});

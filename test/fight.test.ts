import { describe, expect, it } from "vitest";
import {
  advance,
  canFire,
  chargeRate,
  createFight,
  fire,
  overheatDamageRate,
  rules,
  type Component,
  type ComponentKind,
  type Fight,
  type Robot,
  type RobotSpec,
  type Weapon,
} from "../src/fight.ts";

const spec: RobotSpec = {
  name: "Test robot",
  maxSi: 100,
  components: [
    {
      kind: "weapon",
      name: "Gun",
      durability: 20,
      stats: {
        chargeSeconds: 2,
        heat: 10,
        frameDamage: 8,
        componentDamage: 10,
      },
    },
    { kind: "generator", name: "Generator", durability: 20 },
    { kind: "radiator", name: "Radiator", durability: 20 },
    { kind: "legs", name: "Legs", durability: 20 },
    { kind: "sensors", name: "Sensors", durability: 20 },
  ],
};

/** A roll that never dodges or strays, and never misses without sensors. */
const neutralRoll = () => 0.5;
const siPerComponentHit = 10 * rules.siDamageFromComponentHit;

function newFight(): Fight {
  return createFight(spec, spec);
}

function part(robot: Robot, kind: ComponentKind): Component {
  const found = robot.components.find((c) => c.spec.kind === kind);
  if (found === undefined) {
    throw new Error(`No ${kind}`);
  }
  return found;
}

function chargedGun(robot: Robot): Weapon {
  const gun = robot.weapons.find((w) => w.name === "Gun");
  if (gun === undefined) {
    throw new Error("No gun");
  }
  gun.charge = 1;
  return gun;
}

describe("weapons", () => {
  it("charge over time and then wait to be fired", () => {
    const fight = newFight();
    const gun = chargedGun(fight.player);
    gun.charge = 0;
    advance(fight, 1);
    expect(gun.charge).toBeCloseTo(0.5);
    expect(canFire(fight.player, gun)).toBe(false);
    advance(fight, 5);
    expect(gun.charge).toBe(1);
    expect(canFire(fight.player, gun)).toBe(true);
  });

  it("use their charge and add heat when fired", () => {
    const fight = newFight();
    const gun = chargedGun(fight.player);
    fire(fight, "player", gun, "frame", neutralRoll);
    expect(gun.charge).toBe(0);
    expect(fight.player.heat).toBe(10);
  });

  it("cannot fire before they are charged", () => {
    const fight = newFight();
    const gun = chargedGun(fight.player);
    gun.charge = 0.9;
    expect(() =>
      fire(fight, "player", gun, "frame", neutralRoll),
    ).toThrow("cannot fire yet");
  });

  it("cannot fire if that would exceed maximum heat", () => {
    const fight = newFight();
    const gun = chargedGun(fight.player);
    fight.player.heat = rules.maxHeat - 9;
    expect(canFire(fight.player, gun)).toBe(false);
  });

  it("include a punch that works without any components", () => {
    const { player } = newFight();
    for (const component of player.components) {
      component.durability = 0;
    }
    const usable = player.weapons.filter((w) => {
      w.charge = 1;
      return canFire(player, w);
    });
    expect(usable.map((w) => w.name)).toEqual(["Punch"]);
  });
});

describe("targeting", () => {
  it("damages only SI when the frame is hit", () => {
    const fight = newFight();
    const gun = chargedGun(fight.player);
    fire(fight, "player", gun, "frame", neutralRoll);
    expect(fight.enemy.si).toBe(92);
    expect(fight.enemy.components.every((c) => c.durability === 20)).toBe(true);
  });

  it("damages the component and a little SI when a component is hit", () => {
    const fight = newFight();
    const legs = part(fight.enemy, "legs");
    fire(fight, "player", chargedGun(fight.player), legs, neutralRoll);
    expect(legs.durability).toBe(10);
    expect(fight.enemy.si).toBeCloseTo(100 - siPerComponentHit);
  });

  it("disables a weapon at zero durability and clears its charge", () => {
    const fight = newFight();
    const enemyGun = chargedGun(fight.enemy);
    const target = part(fight.enemy, "weapon");
    target.durability = 5;
    const result = fire(
      fight,
      "player",
      chargedGun(fight.player),
      target,
      neutralRoll,
    );
    expect(result.disabled).toBe(true);
    expect(target.durability).toBe(0);
    advance(fight, 5);
    expect(enemyGun.charge).toBe(0);
  });

  it("rejects a disabled component", () => {
    const fight = newFight();
    const legs = part(fight.enemy, "legs");
    legs.durability = 0;
    expect(() =>
      fire(fight, "player", chargedGun(fight.player), legs, neutralRoll),
    ).toThrow("already disabled");
  });
});

describe("components", () => {
  it("legs allow dodging, but not once they are disabled", () => {
    const fight = newFight();
    const alwaysLow = () => 0;
    const gun = chargedGun(fight.player);
    expect(fire(fight, "player", gun, "frame", alwaysLow)).toMatchObject({
      hit: null,
      dodged: true,
    });
    expect(fight.enemy.si).toBe(100);
    part(fight.enemy, "legs").durability = 0;
    gun.charge = 1;
    expect(fire(fight, "player", gun, "frame", alwaysLow).hit).toBe("frame");
  });

  it("losing sensors makes shots at components miss, but not at the frame", () => {
    const roll = () => (rules.dodgeChanceWithLegs + rules.missChanceWithoutSensors) / 2;
    const fight = newFight();
    const target = part(fight.enemy, "radiator");
    const gun = chargedGun(fight.player);
    expect(fire(fight, "player", gun, target, roll).hit).toBe(target);
    part(fight.player, "sensors").durability = 0;
    gun.charge = 1;
    const siBefore = fight.enemy.si;
    expect(fire(fight, "player", gun, target, roll)).toMatchObject({
      hit: null,
      dodged: false,
    });
    expect(fight.enemy.si).toBe(siBefore);
    gun.charge = 1;
    expect(fire(fight, "player", gun, "frame", roll).hit).toBe("frame");
  });

  it("shots at components sometimes stray and hit the frame", () => {
    const fight = newFight();
    const target = part(fight.enemy, "radiator");
    part(fight.enemy, "legs").durability = 0;
    const gun = chargedGun(fight.player);
    const result = fire(fight, "player", gun, target, () => 0);
    expect(result).toMatchObject({ hit: "frame", strayed: true });
    expect(target.durability).toBe(20);
  });

  it("losing the generator slows charging", () => {
    const { player } = newFight();
    expect(chargeRate(player)).toBe(1);
    part(player, "generator").durability = 0;
    expect(chargeRate(player)).toBe(rules.chargeRateWithoutGenerator);
  });

  it("losing the radiator slows cooling", () => {
    const fight = newFight();
    fight.player.heat = 40;
    fight.enemy.heat = 40;
    part(fight.player, "radiator").durability = 0;
    advance(fight, 1);
    expect(fight.player.heat).toBe(40 - rules.coolingWithoutRadiator);
    expect(fight.enemy.heat).toBe(40 - rules.coolingWithRadiator);
  });
});

describe("heat", () => {
  it("has penalties that increase as it rises", () => {
    const { player } = newFight();
    const at = (heat: number) => {
      player.heat = heat;
      return [chargeRate(player), overheatDamageRate(player)];
    };
    expect(at(rules.hotAt)).toEqual([1, 0]);
    expect(at(75)).toEqual([0.75, 0]);
    expect(at(rules.maxHeat)).toEqual([
      rules.chargeRateAtMaxHeat,
      rules.siLossAtMaxHeat,
    ]);
  });
});

describe("the end of a fight", () => {
  it("comes when a robot has no SI left", () => {
    const fight = newFight();
    fight.enemy.si = 8;
    fire(fight, "player", chargedGun(fight.player), "frame", neutralRoll);
    expect(fight.winner).toBe("player");
    const gun = chargedGun(fight.enemy);
    expect(() => fire(fight, "enemy", gun, "frame", neutralRoll)).toThrow(
      "The fight is over",
    );
  });

  it("can be caused by overheating", () => {
    const fight = newFight();
    fight.player.heat = rules.maxHeat;
    fight.player.si = 0.1;
    advance(fight, 0.1);
    expect(fight.winner).toBe("enemy");
  });
});

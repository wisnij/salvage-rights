// Combat rules.  This module has no knowledge of the interface.

/** Returns a number from 0 (inclusive) to 1 (exclusive), like Math.random. */
export type Random = () => number;

export interface WeaponStats {
  chargeSeconds: number;
  heat: number;
  frameDamage: number;
  componentDamage: number;
}

interface BaseComponentSpec {
  name: string;
  durability: number;
}

export type ComponentSpec =
  | (BaseComponentSpec & { kind: "weapon"; stats: WeaponStats })
  | (BaseComponentSpec & {
      kind: "generator" | "radiator" | "legs" | "sensors";
    });

export type ComponentKind = ComponentSpec["kind"];

export interface RobotSpec {
  name: string;
  /** Maximum structural integrity (SI), which is set by the frame. */
  maxSi: number;
  components: ComponentSpec[];
}

export interface Component {
  spec: ComponentSpec;
  durability: number;
}

export interface Weapon {
  name: string;
  stats: WeaponStats;
  /** From 0 (just fired) to 1 (ready). */
  charge: number;
  /** The component that provides this weapon, or null for the built-in punch. */
  component: Component | null;
}

export interface Robot {
  name: string;
  si: number;
  maxSi: number;
  heat: number;
  components: Component[];
  weapons: Weapon[];
}

export type Side = "player" | "enemy";

export interface Fight {
  player: Robot;
  enemy: Robot;
  winner: Side | null;
}

export type Target = "frame" | Component;

export interface ShotResult {
  /** What the shot hit, or null if it missed. */
  hit: Target | null;
  /** True if the shot missed because the target dodged. */
  dodged: boolean;
  /** True if a shot at a component hit the frame instead. */
  strayed: boolean;
  siDamage: number;
  componentDamage: number;
  /** True if this shot reduced a component to zero durability. */
  disabled: boolean;
}

export const rules = {
  maxHeat: 100,
  /** Above this heat, weapons charge more slowly. */
  hotAt: 50,
  /** Above this heat, the robot also loses SI. */
  overheatAt: 80,
  /** Charge rate at maximum heat. */
  chargeRateAtMaxHeat: 0.5,
  /** SI lost per second at maximum heat. */
  siLossAtMaxHeat: 4,

  /** Heat removed per second. */
  coolingWithRadiator: 4.5,
  coolingWithoutRadiator: 1.5,

  chargeRateWithoutGenerator: 0.6,

  dodgeChanceWithLegs: 0.15,

  /** Chance that a shot at a component misses completely without sensors. */
  missChanceWithoutSensors: 0.5,
  /** Chance that a shot at a component hits the frame instead. */
  strayChance: 0.1,

  /** SI damage from a component hit, as a fraction of the component damage. */
  siDamageFromComponentHit: 0.3,
} as const;

export const punch: Readonly<{ name: string; stats: WeaponStats }> = {
  name: "Punch",
  stats: { chargeSeconds: 4, heat: 2, frameDamage: 5, componentDamage: 5 },
};

export function createRobot(spec: RobotSpec): Robot {
  const components = spec.components.map((component) => ({
    spec: component,
    durability: component.durability,
  }));
  const weapons: Weapon[] = [{ ...punch, charge: 0, component: null }];
  for (const component of components) {
    if (component.spec.kind === "weapon") {
      const { name, stats } = component.spec;
      weapons.push({ name, stats, charge: 0, component });
    }
  }
  return {
    name: spec.name,
    si: spec.maxSi,
    maxSi: spec.maxSi,
    heat: 0,
    components,
    weapons,
  };
}

export function createFight(player: RobotSpec, enemy: RobotSpec): Fight {
  return {
    player: createRobot(player),
    enemy: createRobot(enemy),
    winner: null,
  };
}

export function isWorking(component: Component): boolean {
  return component.durability > 0;
}

export function hasWorking(robot: Robot, kind: ComponentKind): boolean {
  return robot.components.some((c) => c.spec.kind === kind && isWorking(c));
}

export function isWeaponWorking(weapon: Weapon): boolean {
  return weapon.component === null || isWorking(weapon.component);
}

export function isCharged(weapon: Weapon): boolean {
  return isWeaponWorking(weapon) && weapon.charge >= 1;
}

export function isTooHotToFire(robot: Robot, weapon: Weapon): boolean {
  return robot.heat + weapon.stats.heat > rules.maxHeat;
}

export function canFire(robot: Robot, weapon: Weapon): boolean {
  return isCharged(weapon) && !isTooHotToFire(robot, weapon);
}

/** How fast weapons charge, where 1 is the normal rate. */
export function chargeRate(robot: Robot): number {
  const hotFraction =
    Math.max(0, robot.heat - rules.hotAt) / (rules.maxHeat - rules.hotAt);
  const heatRate = 1 - hotFraction * (1 - rules.chargeRateAtMaxHeat);
  const generatorRate = hasWorking(robot, "generator")
    ? 1
    : rules.chargeRateWithoutGenerator;
  return heatRate * generatorRate;
}

/** SI lost per second because of heat. */
export function overheatDamageRate(robot: Robot): number {
  const overheatFraction =
    Math.max(0, robot.heat - rules.overheatAt) /
    (rules.maxHeat - rules.overheatAt);
  return overheatFraction * rules.siLossAtMaxHeat;
}

function advanceRobot(robot: Robot, seconds: number): void {
  const rate = chargeRate(robot);
  for (const weapon of robot.weapons) {
    if (isWeaponWorking(weapon)) {
      const gained = (seconds * rate) / weapon.stats.chargeSeconds;
      weapon.charge = Math.min(1, weapon.charge + gained);
    }
  }
  robot.si = Math.max(0, robot.si - overheatDamageRate(robot) * seconds);
  const cooling = hasWorking(robot, "radiator")
    ? rules.coolingWithRadiator
    : rules.coolingWithoutRadiator;
  robot.heat = Math.max(0, robot.heat - cooling * seconds);
}

/** If both robots are at zero SI, the player loses. */
function updateWinner(fight: Fight): void {
  if (fight.player.si <= 0) {
    fight.winner = "enemy";
  } else if (fight.enemy.si <= 0) {
    fight.winner = "player";
  }
}

/** Moves the fight forward in time.  Does nothing once the fight is over. */
export function advance(fight: Fight, seconds: number): void {
  if (fight.winner !== null) {
    return;
  }
  advanceRobot(fight.player, seconds);
  advanceRobot(fight.enemy, seconds);
  updateWinner(fight);
}

function hitFrame(
  defender: Robot,
  stats: WeaponStats,
  strayed: boolean,
): ShotResult {
  defender.si = Math.max(0, defender.si - stats.frameDamage);
  return {
    hit: "frame",
    dodged: false,
    strayed,
    siDamage: stats.frameDamage,
    componentDamage: 0,
    disabled: false,
  };
}

function hitComponent(
  defender: Robot,
  stats: WeaponStats,
  component: Component,
): ShotResult {
  const siDamage = stats.componentDamage * rules.siDamageFromComponentHit;
  defender.si = Math.max(0, defender.si - siDamage);
  component.durability = Math.max(
    0,
    component.durability - stats.componentDamage,
  );
  const disabled = !isWorking(component);
  if (disabled) {
    for (const weapon of defender.weapons) {
      if (weapon.component === component) {
        weapon.charge = 0;
      }
    }
  }
  return {
    hit: component,
    dodged: false,
    strayed: false,
    siDamage,
    componentDamage: stats.componentDamage,
    disabled,
  };
}

function miss(dodged: boolean): ShotResult {
  return {
    hit: null,
    dodged,
    strayed: false,
    siDamage: 0,
    componentDamage: 0,
    disabled: false,
  };
}

function resolveShot(
  attacker: Robot,
  defender: Robot,
  stats: WeaponStats,
  target: Target,
  random: Random,
): ShotResult {
  if (hasWorking(defender, "legs") && random() < rules.dodgeChanceWithLegs) {
    return miss(true);
  }
  if (target === "frame") {
    return hitFrame(defender, stats, false);
  }
  if (
    !hasWorking(attacker, "sensors") &&
    random() < rules.missChanceWithoutSensors
  ) {
    return miss(false);
  }
  return random() < rules.strayChance
    ? hitFrame(defender, stats, true)
    : hitComponent(defender, stats, target);
}

/** Fires one of a robot's weapons at its opponent. */
export function fire(
  fight: Fight,
  side: Side,
  weapon: Weapon,
  target: Target,
  random: Random,
): ShotResult {
  const attacker = fight[side];
  const defender = side === "player" ? fight.enemy : fight.player;
  if (fight.winner !== null) {
    throw new Error("The fight is over");
  }
  if (!attacker.weapons.includes(weapon)) {
    throw new Error(`${attacker.name} does not have this ${weapon.name}`);
  }
  if (!canFire(attacker, weapon)) {
    throw new Error(`${weapon.name} cannot fire yet`);
  }
  if (target !== "frame") {
    if (!defender.components.includes(target)) {
      throw new Error(`${defender.name} does not have this component`);
    }
    if (!isWorking(target)) {
      throw new Error(`${target.spec.name} is already disabled`);
    }
  }

  weapon.charge = 0;
  attacker.heat += weapon.stats.heat;
  const result = resolveShot(
    attacker,
    defender,
    weapon.stats,
    target,
    random,
  );
  updateWinner(fight);
  return result;
}

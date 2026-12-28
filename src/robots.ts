// The robots in the prototype fight.

import type { ComponentSpec, RobotSpec } from "./fight.ts";

/** Precise: better against components. */
const laser: ComponentSpec = {
  kind: "weapon",
  name: "Laser",
  durability: 30,
  stats: { chargeSeconds: 6, heat: 14, frameDamage: 6, componentDamage: 14 },
};

/** Heavy: better against the frame. */
const cannon: ComponentSpec = {
  kind: "weapon",
  name: "Cannon",
  durability: 36,
  stats: { chargeSeconds: 9, heat: 24, frameDamage: 17, componentDamage: 10 },
};

const generator: ComponentSpec = {
  kind: "generator",
  name: "Generator",
  durability: 32,
};

const radiator: ComponentSpec = {
  kind: "radiator",
  name: "Radiator",
  durability: 24,
};

const legs: ComponentSpec = { kind: "legs", name: "Legs", durability: 32 };

const sensors: ComponentSpec = {
  kind: "sensors",
  name: "Sensors",
  durability: 20,
};

const allComponents = [laser, cannon, generator, radiator, legs, sensors];

export const playerRobot: RobotSpec = {
  name: "You",
  maxSi: 140,
  components: allComponents,
};

export const enemyRobot: RobotSpec = {
  name: "Scrapjaw",
  maxSi: 150,
  components: allComponents,
};

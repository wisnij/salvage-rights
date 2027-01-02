import * as THREE from "three";
import { expect, test } from "vitest";
import { createFighter } from "../../src/rules/fight.ts";
import { assignSlots, createPart } from "../../src/rules/parts.ts";
import { CableArm, reelSeconds } from "../../src/scene/cableArm.ts";
import { Effects } from "../../src/scene/effects.ts";
import { RobotModel } from "../../src/scene/robot.ts";

const frame = 1 / 60;
const target = new THREE.Vector3(2, 1, 6);

function createArm() {
  const arm = new THREE.Group();
  const head = new THREE.Group();
  const tip = new THREE.Vector3(0, 0, 1);
  return { head, cableArm: new CableArm(arm, head, tip, new THREE.Vector3()), tip: () => head.localToWorld(tip.clone()) };
}

function pass(arm: CableArm, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / frame); i++) {
    arm.step(frame, 0);
    arm.place();
  }
}

test("the head reaches its target in time, and then comes back", () => {
  const { cableArm, head, tip } = createArm();
  cableArm.shoot(0.3, () => target);
  pass(cableArm, 0.3);
  // It stops at the surface, just before the middle.
  expect(tip().distanceTo(target)).toBeLessThan(0.4);
  pass(cableArm, reelSeconds + frame);
  expect(cableArm.isOut).toBe(false);
  expect(head.position.length()).toBeCloseTo(0);
});

test("a second shot starts where the head is", () => {
  const { cableArm, tip } = createArm();
  cableArm.shoot(0.3, () => target);
  pass(cableArm, 0.3);
  const before = tip();
  cableArm.shoot(0.3, () => target);
  cableArm.step(0.0001, 0);
  cableArm.place();
  expect(tip().distanceTo(before)).toBeLessThan(0.1);
});

/** How close any piece of a robot comes to the target during an attack. */
function attack(parts: string[], weapon: string | null): { closest: number; moved: number } {
  const equipped = assignSlots(parts.map((id) => createPart(id)));
  const robot = new RobotModel(new Effects(), "scrap", 1);
  robot.setParts(equipped);
  const fighter = createFighter({ name: "", si: 100, maxSi: 100, armor: 0, parts: equipped, spares: [] });
  for (let i = 0; i < 60; i++) {
    robot.update(frame, fighter);
  }
  const body = robot.targetPosition("frame");
  robot.strike(equipped.find((p) => p.model === weapon) ?? null, 0.3, () => target);
  let closest = Infinity;
  let moved = 0;
  for (let i = 0; i < 18; i++) {
    robot.update(frame, fighter);
    robot.root.updateMatrixWorld(true);
    robot.root.traverse((object) => {
      if (object instanceof THREE.Mesh && object.visible) {
        object.geometry.computeBoundingBox();
        const box = object.geometry.boundingBox!.clone().applyMatrix4(object.matrixWorld);
        closest = Math.min(closest, box.distanceToPoint(target));
      }
    });
    moved = Math.max(moved, robot.targetPosition("frame").distanceTo(body));
  }
  return { closest, moved };
}

test.each([
  ["a fist", ["cell"], null],
  ["a saw", ["breaker", "cell"], "breaker"],
  ["a clamp, if both hands hold guns", ["rattler", "lancet", "cell"], null],
])("a robot without legs hits with %s, and stays where it is", (_, parts, weapon) => {
  const { closest, moved } = attack(parts, weapon);
  expect(closest).toBeLessThan(0.5);
  expect(moved).toBeLessThan(0.6);
});

test("a robot with legs runs to the other one", () => {
  expect(attack(["cell", "walker"], null).moved).toBeGreaterThan(3);
});

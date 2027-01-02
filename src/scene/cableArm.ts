// A fist, a saw, or a clamp that can shoot out of its arm on a cable, and come back.

import * as THREE from "three";

/** How long the cable takes to come back in, in seconds. */
export const reelSeconds = 0.38;
/** It stops this far before the middle of its target. */
const gap = 0.3;
const forward = new THREE.Vector3(0, 0, 1);

interface Shot {
  age: number;
  seconds: number;
  /** The target, in the scene. */
  to: () => THREE.Vector3;
  /** Where the tip was at the start, in the arm. */
  from: THREE.Vector3;
  /** The last place of the target.  It stays there on the way back. */
  target: THREE.Vector3;
}

export class CableArm {
  /** How far the head is out, from 0 to 1. */
  reach = 0;
  /** How far the arm is drawn back before the shot, from 0 to 1. */
  windup = 0;
  private readonly arm: THREE.Group;
  private readonly head: THREE.Group;
  /** The front of the head, which touches the target. */
  private readonly tip: THREE.Vector3;
  /** The cable goes from here, in the arm, to the same place on the head. */
  private readonly joint: THREE.Vector3;
  private readonly cable = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshStandardMaterial({ color: 0x24211f, roughness: 0.55, metalness: 0.4 }),
  );
  /** True if it is hidden in the robot while it is not in use. */
  private readonly folds: boolean;
  private shot: Shot | null = null;

  constructor(arm: THREE.Group, head: THREE.Group, tip: THREE.Vector3, joint: THREE.Vector3, folds = false) {
    this.arm = arm;
    this.head = head;
    this.tip = tip;
    this.joint = joint;
    this.folds = folds;
    this.cable.castShadow = true;
    this.cable.frustumCulled = false;
    // A tap should reach what is behind the cable.
    this.cable.raycast = () => {};
    arm.add(head, this.cable);
    this.stow();
  }

  get isOut(): boolean {
    return this.shot !== null;
  }

  /** Shoots out, and arrives after this time. */
  shoot(seconds: number, to: () => THREE.Vector3): void {
    const from = this.head.localToWorld(this.tip.clone());
    this.shot = { age: 0, seconds, to, from: this.arm.worldToLocal(from), target: to() };
  }

  /** The head takes an object along. */
  carry(object: THREE.Object3D): void {
    this.head.attach(object);
  }

  /** Puts everything back at once. */
  stow(): void {
    this.shot = null;
    this.reach = 0;
    this.windup = 0;
    this.rest();
  }

  /**
   * Moves on in time.  `windup` is how far the next shot is prepared, from 0 to 1.  Call
   * `place` afterward, once the robot has its new pose.
   */
  step(seconds: number, windup: number): void {
    this.windup += (windup - this.windup) * Math.min(1, seconds * 10);
    const { shot } = this;
    if (shot === null) {
      return;
    }
    shot.age += seconds;
    const back = (shot.age - shot.seconds) / reelSeconds;
    if (back >= 1) {
      this.stow();
      return;
    }
    this.reach = back > 0 ? 1 - back * back : (shot.age / shot.seconds) ** 2;
  }

  /** Puts the head and the cable where they belong. */
  place(): void {
    const { shot } = this;
    if (shot === null) {
      this.rest();
      return;
    }
    const isBack = shot.age > shot.seconds;
    if (!isBack) {
      shot.target = shot.to();
    }
    this.stretch(shot, isBack);
  }

  private rest(): void {
    this.head.quaternion.identity();
    this.head.position.set(0, 0, this.folds ? (this.windup - 1) * 0.4 : this.windup * -0.2);
    this.cable.visible = false;
    this.arm.visible = !this.folds || this.windup > 0.02;
  }

  private stretch({ from, target }: Shot, isBack: boolean): void {
    const { head, cable, joint, tip, reach } = this;
    this.arm.visible = true;
    const end = this.arm.worldToLocal(target.clone());
    const way = end.clone().sub(joint).normalize();
    end.addScaledVector(way, -gap / this.arm.getWorldScale(new THREE.Vector3()).x);
    const turn = new THREE.Quaternion().setFromUnitVectors(forward, way);
    head.quaternion.identity().slerp(turn, Math.min(1, reach * 6));
    // Going out, the cable is tight.  Coming back, it hangs down a little.
    const sag = isBack ? Math.sin(reach * Math.PI) * 0.35 : 0;
    const point = (isBack ? tip : from).clone().lerp(end, reach);
    point.y -= sag * 0.5;
    head.position.copy(point).sub(tip.clone().applyQuaternion(head.quaternion));

    const start = joint.clone();
    const hook = joint.clone().applyQuaternion(head.quaternion).add(head.position);
    const middle = start.clone().lerp(hook, 0.5);
    middle.y -= sag * 2;
    cable.geometry.dispose();
    cable.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(start, middle, hook), 12, 0.04, 6);
    cable.visible = start.distanceTo(hook) > 0.05;
  }
}

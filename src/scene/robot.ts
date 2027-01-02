// A robot in the scene.  Its look follows the state of its parts.

import * as THREE from "three";
import type { Fighter, Weapon } from "../rules/fight.ts";
import { isWorking, modelOf, type Origin, type Part, type PartKind } from "../rules/parts.ts";
import { createMaterials, disposeTree, palettes, type Materials } from "./build.ts";
import { CableArm } from "./cableArm.ts";
import type { Effects } from "./effects.ts";
import { partShape, torsoShape, type PartShape } from "./partModels.ts";

interface PartVisual {
  part: Part;
  kind: PartKind;
  group: THREE.Group;
  materials: Materials;
  colors: Record<keyof Materials, THREE.Color>;
  muzzle: THREE.Vector3;
  smoke: THREE.Vector3[];
  rest: THREE.Vector3;
  recoil: number;
  flash: number;
  /** True once the broken part has been shown to break. */
  broken: boolean;
  /** Only for weapons for close attacks. */
  arm: CableArm | null;
  center: THREE.Vector3;
}

/** A fist, or the clamp of a robot without one. */
interface Hand {
  group: THREE.Group;
  materials: Materials;
  arm: CableArm;
}

const slots = ["body", "metal", "accent", "glow"] as const;
/** Damage that pushes a robot back. */
export const heavyHit = 16;
const soot = new THREE.Color(0x14110f);
const white = new THREE.Color(0xffffff);
const heatRed = new THREE.Color(0xff3a10);

/** The place of each weapon slot: two hands, and then the shoulders. */
const weaponMounts: [number, number, number][] = [
  [-0.86, 0.3, 0.05],
  [0.86, 0.3, 0.05],
  [0.5, 1.28, -0.2],
  [-0.5, 1.28, -0.2],
];
/** Where a weapon is shown that was torn off and is only held. */
const heldSlot = 3;
/** Where the clamp comes out. */
const clampMount: [number, number, number] = [0, 0.26, 0.4];

const mounts: Record<Exclude<PartKind, "weapon" | "legs">, [number, number, number]> = {
  generator: [0, -0.12, 0.46],
  radiator: [0, 0.45, -0.56],
  sensors: [0, 0.6, 0.08],
  module: [0, 0, 0],
};

function keepColors(materials: Materials): PartVisual["colors"] {
  return {
    body: materials.body.color.clone(),
    metal: materials.metal.color.clone(),
    accent: materials.accent.color.clone(),
    glow: materials.glow.emissive.clone(),
  };
}

const shieldShader = {
  vertexShader: `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-view.xyz);
  gl_Position = projectionMatrix * view;
}`,
  fragmentShader: `
uniform vec3 color;
uniform float strength;
uniform float hit;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  float edge = pow(1.0 - abs(dot(vNormal, vView)), 2.5);
  gl_FragColor = vec4(color, (edge * 0.5 + 0.02 + hit * 0.5) * strength);
}`,
};

export class RobotModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly upper = new THREE.Group();
  private readonly effects: Effects;
  private readonly style: Origin;
  private torso: THREE.Group;
  private readonly torsoMaterials: Materials;
  private readonly torsoColors: PartVisual["colors"];
  private torsoFlash = 0;
  private visuals: PartVisual[] = [];
  private fists: Hand[] = [];
  /** Only for a robot without a fist.  It is hidden until it is needed. */
  private clamp: Hand | null = null;
  private partKey = "";
  private hipHeight = 1.3;
  private time = Math.random() * 10;
  private lunge = 0;
  private lungeSeconds = 0;
  private evadeSide = 1;
  private evadeOffset = 0;
  private slump = 0;
  private shiver = 0;
  private smokeWait = 0;
  private dead = false;
  /** True while it lies on the ground, but is not defeated. */
  down = false;
  /** The color of all its lights, or null for the usual ones. */
  private readonly glow: number | null;
  /** How far it leans back because it lost its balance, from 0 to 1. */
  private stagger = 0;
  /** How far it was pushed back by a heavy hit, from 0 to 1. */
  private knock = 0;
  private sunk = 0;
  /** Components that were torn off.  They must not come back. */
  private readonly gone = new Set<number>();
  private readonly shield: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private shieldHit = 0;

  constructor(effects: Effects, style: Origin, size: number, glow: number | null = null) {
    this.effects = effects;
    this.style = style;
    this.glow = glow;
    this.torsoMaterials = createMaterials(this.palette(style));
    this.torsoColors = keepColors(this.torsoMaterials);
    this.torso = torsoShape(style).build(this.torsoMaterials);
    this.upper.add(this.torso);
    this.body.add(this.upper);
    this.root.add(this.body);
    this.root.scale.setScalar(size);
    this.shield = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.8, 4),
      new THREE.ShaderMaterial({
        ...shieldShader,
        uniforms: {
          color: { value: new THREE.Color(0x66ccff) },
          strength: { value: 0 },
          hit: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shield.position.y = 1.6;
    this.shield.visible = false;
    this.body.add(this.shield);
  }

  /**
   * Rebuilds the model if the parts have changed.  A held weapon is one that was
   * torn off and has no slot.
   */
  setParts(equipped: Part[], held: Part | null = null): void {
    const parts = equipped.filter((part) => !this.gone.has(part.uid));
    if (held !== null) {
      parts.push(held);
    }
    const slotOf = (part: Part): number => (part === held ? heldSlot : (part.slot ?? 0));
    const key = parts.map((part) => `${part.uid}:${slotOf(part)}`).join();
    if (key === this.partKey) {
      return;
    }
    this.partKey = key;
    this.visuals.forEach((v) => disposeTree(v.group));
    this.fists.forEach((f) => disposeTree(f.group));
    if (this.clamp !== null) {
      disposeTree(this.clamp.group);
      this.clamp = null;
    }
    this.visuals = [];
    this.fists = [];

    this.hipHeight = 0.62;
    const armed = new Set<number>();
    for (const part of parts) {
      const { kind } = modelOf(part);
      const slot = slotOf(part);
      const materials = createMaterials(this.palette(part.origin));
      const shape = partShape(part.model);
      const group = shape.builder.build(materials);
      const arm = this.createArm(group, shape, materials);
      const center = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
      const rest = new THREE.Vector3();
      if (kind === "legs") {
        this.hipHeight = shape.hipHeight ?? 1.3;
        this.body.add(group);
      } else {
        this.upper.add(group);
        if (kind === "weapon") {
          rest.set(...(weaponMounts[slot] ?? [0, 1.4, 0]));
          armed.add(slot);
        } else {
          rest.set(...mounts[kind]);
        }
        if (kind === "module") {
          // A second module moves forward a little, so that both can be seen.
          rest.z += slot * 0.09;
          group.rotation.y = slot * Math.PI;
        }
      }
      group.position.copy(rest);
      group.traverse((object) => {
        object.userData.uid = part.uid;
      });
      this.visuals.push({
        part,
        kind,
        group,
        materials,
        colors: keepColors(materials),
        muzzle: shape.muzzle ?? new THREE.Vector3(),
        smoke: shape.smoke ?? [],
        rest,
        recoil: 0,
        flash: 0,
        broken: !isWorking(part),
        arm,
        center,
      });
    }
    // Fists fill any arm without a weapon.
    for (const hand of [0, 1].filter((slot) => !armed.has(slot))) {
      this.fists.push(this.createHand("punch", weaponMounts[hand]!));
    }
    if (this.fists.length === 0) {
      this.clamp = this.createHand("clamp", clampMount);
    }
    this.upper.position.y = this.hipHeight + 0.62;
  }

  private createHand(model: "punch" | "clamp", mount: [number, number, number]): Hand {
    const materials = createMaterials(this.palette(this.style));
    const shape = partShape(model);
    const group = shape.builder.build(materials);
    const arm = this.createArm(group, shape, materials, model === "clamp")!;
    group.position.set(...mount);
    this.upper.add(group);
    return { group, materials, arm };
  }

  private createArm(
    group: THREE.Group,
    { head, muzzle, joint }: PartShape,
    materials: Materials,
    folds = false,
  ): CableArm | null {
    return head === undefined || muzzle === undefined || joint === undefined
      ? null
      : new CableArm(group, head.build(materials), muzzle, joint, folds);
  }

  private palette(origin: Origin): (typeof palettes)[Origin] {
    const palette = palettes[origin];
    return this.glow === null ? palette : { ...palette, glow: this.glow };
  }

  /** Allows a component that was taken off to come back. */
  receive(part: Part): void {
    this.gone.delete(part.uid);
  }

  /** Takes a component off the model, and returns it. */
  release(part: Part): THREE.Object3D | null {
    this.gone.add(part.uid);
    const visual = this.visualOf(part);
    if (visual === undefined) {
      return null;
    }
    this.visuals = this.visuals.filter((v) => v !== visual);
    if (visual.group.parent === null) {
      return null;
    }
    visual.flash = 0;
    visual.arm?.stow();
    return visual.group;
  }

  private visualOf(part: Part): PartVisual | undefined {
    return this.visuals.find((v) => v.part.uid === part.uid);
  }

  /** The point that shots at a target should hit. */
  targetPosition(target: "frame" | Part): THREE.Vector3 {
    const visual = target === "frame" ? undefined : this.visualOf(target);
    if (visual === undefined || visual.group.parent === null) {
      return this.upper.localToWorld(new THREE.Vector3(0, 0.1, 0.4));
    }
    if (visual.arm !== null) {
      return visual.group.localToWorld(visual.center.clone()); // Its head may be far away.
    }
    const box = new THREE.Box3().setFromObject(visual.group);
    return box.getCenter(new THREE.Vector3());
  }

  /** Like `targetPosition`, but where the target would be if the robot did not evade. */
  standingPosition(target: "frame" | Part): THREE.Vector3 {
    const position = this.root.worldToLocal(this.targetPosition(target));
    position.x -= this.evadeOffset;
    return this.root.localToWorld(position);
  }

  /** True if it has no working legs. */
  get isGrounded(): boolean {
    const legs = this.visuals.find((v) => v.kind === "legs");
    return legs === undefined || !isWorking(legs.part);
  }

  /** What it attacks with at close range: its weapon, or its fist if that is null. */
  private armOf(part: Part | null): CableArm | null {
    return part === null ? (this.hands[0]?.arm ?? null) : (this.visualOf(part)?.arm ?? null);
  }

  /**
   * A close attack, which arrives after this time.  The robot runs to the other one.
   * Without legs it stays where it is, and shoots its weapon out on a cable.
   */
  strike(part: Part | null, seconds: number, to: () => THREE.Vector3): void {
    const arm = this.isGrounded ? this.armOf(part) : null;
    if (arm === null) {
      this.startLunge(seconds);
    } else {
      arm.shoot(seconds, to);
    }
  }

  /** Brings an object back on the cable.  Returns false if its fist is not out there. */
  carry(object: THREE.Object3D): boolean {
    const arm = this.armOf(null);
    if (arm?.isOut !== true) {
      return false;
    }
    arm.carry(object);
    return true;
  }

  /** One of the points where smoke comes out of a part. */
  private smokePosition({ part, group, smoke }: PartVisual): THREE.Vector3 {
    const point = smoke[Math.floor(Math.random() * smoke.length)];
    return point === undefined ? this.targetPosition(part) : group.localToWorld(point.clone());
  }

  muzzlePosition(weapon: Weapon): THREE.Vector3 {
    const visual = weapon.part === null ? undefined : this.visualOf(weapon.part);
    if (visual === undefined) {
      const fist = this.fists[0]?.group ?? this.upper;
      return fist.localToWorld(new THREE.Vector3(0, -0.5, 0.85));
    }
    return visual.group.localToWorld(visual.muzzle.clone());
  }

  recoil(weapon: Weapon, strength: number): void {
    const visual = weapon.part === null ? undefined : this.visualOf(weapon.part);
    if (visual !== undefined) {
      visual.recoil = strength;
    }
  }

  /** Rushes at the opponent and back, for close attacks. */
  private startLunge(seconds: number): void {
    this.lunge = 0.0001;
    this.lungeSeconds = seconds;
  }

  startEvade(): void {
    this.evadeSide = -this.evadeSide;
  }

  hitFlash(target: "frame" | Part, strength: number): void {
    this.shiver = Math.min(1, this.shiver + 0.25 + strength * 0.03);
    if (strength >= heavyHit) {
      this.knock = 1;
    }
    const visual = target === "frame" ? undefined : this.visualOf(target);
    if (visual === undefined) {
      this.torsoFlash = 1;
    } else {
      visual.flash = 1;
    }
  }

  flashShield(): void {
    this.shieldHit = 1;
  }

  /** Shows a part breaking.  Most parts fall off. */
  breakPart(part: Part): void {
    const visual = this.visualOf(part);
    if (visual === undefined) {
      return;
    }
    const position = this.targetPosition(part);
    this.effects.explosion(position, 0.8);
    this.effects.chunks(position, 5);
    visual.broken = true;
    visual.arm?.stow();
    if (visual.kind !== "legs" && visual.kind !== "generator") {
      this.darken(visual.materials, visual.colors, 0.75);
      visual.materials.glow.emissiveIntensity = 0;
      this.effects.throwObject(visual.group, 2.6, true);
    }
  }

  die(): void {
    this.dead = true;
    const center = this.targetPosition("frame");
    this.effects.explosion(center, 1.2);
    for (let i = 0; i < 5; i++) {
      this.effects.after(0.15 + i * 0.17, () => {
        const near = center
          .clone()
          .add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, 0.4));
        this.effects.explosion(near, 0.6 + i * 0.14);
        this.effects.chunks(near, 4);
      });
    }
    this.effects.after(1.05, () => {
      this.effects.explosion(center, 2.4, 0xffc070);
      this.effects.chunks(center, 16, 0.24);
      for (const visual of this.visuals) {
        visual.arm?.stow();
        if (visual.group.parent !== null && visual.kind !== "legs") {
          this.effects.throwObject(visual.group, 5, true);
        }
      }
      for (const { group, arm } of this.fists) {
        arm.stow();
        this.effects.throwObject(group, 5, false);
      }
    });
  }

  private darken(
    materials: Materials,
    colors: PartVisual["colors"],
    amount: number,
  ): void {
    for (const slot of ["body", "metal", "accent"] as const) {
      materials[slot].color.copy(colors[slot]).lerp(soot, amount);
    }
  }

  private paint(
    materials: Materials,
    colors: PartVisual["colors"],
    damage: number,
    flash: number,
    heat: number,
    glow: number,
  ): void {
    this.darken(materials, colors, damage);
    const hot = Math.max(0, (heat - 45) / 55);
    for (const slot of ["body", "metal", "accent"] as const) {
      materials[slot].emissive.copy(heatRed).multiplyScalar(hot * 0.32);
      if (flash > 0) {
        materials[slot].emissive.lerp(white, flash * 0.75);
      }
    }
    materials.glow.emissiveIntensity = glow;
  }

  update(seconds: number, fighter: Fighter | null): void {
    this.time += seconds;
    const heat = fighter?.heat ?? 0;
    const shutdown = this.down || (fighter?.shutdown ?? false);
    const frameDamage = fighter === null ? 0 : 1 - fighter.si / fighter.maxSi;

    // Damage and light
    this.torsoFlash = Math.max(0, this.torsoFlash - seconds * 5);
    const power = shutdown ? 0.05 : 1.5;
    this.paint(this.torsoMaterials, this.torsoColors, frameDamage * 0.6, this.torsoFlash, heat, power);
    for (const { materials } of this.fists) {
      materials.glow.emissiveIntensity = power;
    }
    for (const visual of this.visuals) {
      if (visual.group.parent !== this.upper && visual.group.parent !== this.body) {
        continue; // It fell off.
      }
      visual.flash = Math.max(0, visual.flash - seconds * 5);
      visual.recoil = Math.max(0, visual.recoil - seconds * 3.5);
      const health = visual.part.durability / modelOf(visual.part).durability;
      const working = health > 0;
      if (working) {
        visual.broken = false;
      }
      const stunned = fighter?.stuns.has(visual.part.uid) ?? false;
      const weapon = fighter?.weapons.find((w) => w.part === visual.part);
      let glow = working && !shutdown ? 1.5 : 0;
      if (stunned) {
        glow = Math.random() < 0.15 ? 2 : 0;
      } else if (weapon !== undefined && working) {
        const aiming = weapon.aim === null ? 0 : 1 - weapon.aim.secondsLeft / weapon.aim.totalSeconds;
        glow = shutdown ? 0 : 0.3 + weapon.charge * 1.4 + aiming * 4;
      } else if (visual.kind === "radiator" && working) {
        glow = 0.4 + heat * 0.05;
      } else if (visual.kind === "generator" && working) {
        glow *= 0.85 + Math.sin(this.time * 5) * 0.15;
      }
      this.paint(
        visual.materials,
        visual.colors,
        working ? (1 - health) * 0.6 : 0.85,
        visual.flash,
        heat,
        glow,
      );
      visual.group.position.copy(visual.rest);
      visual.group.position.z -= visual.recoil * 0.35;
      if (visual.kind === "weapon") {
        const droop = working ? (shutdown ? 0.5 : 0) : 0.95;
        visual.group.rotation.x += (droop - visual.recoil * 0.12 - visual.group.rotation.x) * Math.min(1, seconds * 8);
      } else if (visual.kind === "sensors") {
        visual.group.rotation.y = shutdown ? 0 : Math.sin(this.time * 0.7) * 0.18;
        visual.group.rotation.x = working ? 0 : 0.5;
      }
      if (visual.part.model === "tender" && working) {
        visual.group.rotation.y = this.time * 0.9;
        visual.group.position.y += Math.sin(this.time * 2) * 0.1;
      }
    }
    this.emitSmoke(seconds, frameDamage, heat, shutdown, fighter);

    // Movement
    this.shiver = Math.max(0, this.shiver - seconds * 3);
    this.slump += ((shutdown || this.dead ? 1 : 0) - this.slump) * Math.min(1, seconds * 5);
    const legs = this.visuals.find((v) => v.kind === "legs");
    const hovers = legs?.part.model === "skirt" && isWorking(legs.part) && !shutdown;
    const lift = hovers ? 0.12 + Math.sin(this.time * 2.2) * 0.07 : 0;
    const limp = legs === undefined || !isWorking(legs.part) ? 0.12 : 0;
    // Without legs, the body lies on the ground.
    const drop = legs === undefined ? this.hipHeight - 0.05 : this.down ? 0.5 : limp > 0 ? 0.3 : 0;
    this.sunk += (drop - this.sunk) * Math.min(1, seconds * 9);
    const offBalance = (fighter?.offBalanceLeft ?? 0) > 0;
    this.stagger += ((offBalance ? 1 : 0) - this.stagger) * Math.min(1, seconds * (offBalance ? 12 : 5));
    this.knock = Math.max(0, this.knock - seconds * 3.3);
    this.body.position.y = lift;
    this.body.rotation.z = Math.sin(this.time * 41) * this.shiver * 0.05;
    this.body.position.x = Math.sin(this.time * 53) * this.shiver * 0.08;
    this.upper.position.y =
      this.hipHeight + 0.62 + Math.sin(this.time * 1.7) * 0.025 - this.slump * 0.14 - this.sunk;
    this.upper.rotation.x = this.slump * 0.34 - this.stagger * 0.35 - this.knock * 0.12;
    this.upper.rotation.z = limp + this.stagger * Math.sin(this.time * 6) * 0.09;
    this.upper.rotation.y = 0;
    this.swingArms(seconds, fighter);

    const evading = (fighter?.evadeLeft ?? 0) > 0;
    const goal = evading ? this.evadeSide * 1.35 : 0;
    this.evadeOffset += (goal - this.evadeOffset) * Math.min(1, seconds * (evading ? 14 : 6));
    this.body.position.x += this.evadeOffset;
    this.body.rotation.z -= this.evadeOffset * 0.12;

    this.body.position.z = -this.knock * 0.25 - this.stagger * 0.12;
    if (this.lunge > 0) {
      this.lunge += seconds;
      const t = this.lunge / this.lungeSeconds;
      const reach = t < 1 ? t * t : Math.max(0, 1 - (t - 1) * 0.8);
      this.body.position.z += reach * 4.4;
      this.upper.rotation.x += Math.min(1, t) * reach * 0.25;
      if (t > 2.3) {
        this.lunge = 0;
      }
    }

    for (const { arm } of [...this.visuals, ...this.hands]) {
      arm?.place();
    }

    // Shield
    this.shieldHit = Math.max(0, this.shieldHit - seconds * 4);
    const shield = fighter?.shield ?? 0;
    this.shield.visible = shield > 0;
    this.shield.material.uniforms.strength!.value = Math.min(1, 0.45 + shield / 40);
    this.shield.material.uniforms.hit!.value = this.shieldHit;
  }

  /** Its fists, and its clamp. */
  private get hands(): Hand[] {
    return this.clamp === null ? this.fists : [this.clamp];
  }

  private swingArms(seconds: number, fighter: Fighter | null): void {
    const { isGrounded } = this;
    const swing = (arm: CableArm, part: Part | null, side: number): void => {
      const aim = fighter?.weapons.find((w) => w.part === part)?.aim ?? null;
      const windup = aim === null || !isGrounded ? 0 : 1 - aim.secondsLeft / aim.totalSeconds;
      arm.step(seconds, windup);
      // It draws its arm back, and then throws its weight behind it.
      const back = arm.windup - arm.reach;
      this.upper.rotation.y += side * back * 0.4;
      this.upper.rotation.x -= back * 0.14;
    };
    for (const { arm, part, rest } of this.visuals) {
      if (arm !== null) {
        swing(arm, part, Math.sign(rest.x));
      }
    }
    // With two fists, only the first one attacks.
    const [hand] = this.hands;
    if (hand !== undefined) {
      swing(hand.arm, null, Math.sign(hand.group.position.x));
    }
  }

  private emitSmoke(
    seconds: number,
    frameDamage: number,
    heat: number,
    shutdown: boolean,
    fighter: Fighter | null,
  ): void {
    this.smokeWait -= seconds;
    if (this.smokeWait > 0 || this.dead) {
      return;
    }
    this.smokeWait = 0.09;
    if (fighter !== null && fighter.ventLeft > 0) {
      const back = this.upper.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.9, -0.6));
      for (let i = 0; i < 3; i++) {
        this.effects.puff(back, { color: 0xdde4e6, size: 0.45, rise: 3.4, alpha: 0.4 });
      }
    }
    if (frameDamage > 0.5 && Math.random() < frameDamage * 0.7) {
      this.effects.puff(this.targetPosition("frame"), { size: 0.3, rise: 1.4 });
    }
    if (shutdown || heat > 80) {
      const top = this.upper.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.7, 0));
      this.effects.puff(top, { color: shutdown ? 0x4a4542 : 0xb8a89c, size: 0.35, rise: 2 });
    }
    for (const visual of this.visuals) {
      if (visual.group.parent !== this.upper && visual.group.parent !== this.body) {
        continue;
      }
      const health = visual.part.durability / modelOf(visual.part).durability;
      if (health < 0.5 && Math.random() < 0.28) {
        const position = this.smokePosition(visual);
        this.effects.puff(position, { size: 0.2, rise: 1.1, alpha: 0.4 });
        if (health <= 0 && Math.random() < 0.3) {
          this.effects.sparks(position, 0xffd080, 4, 2.5);
        }
      }
    }
  }

  /** The part under a ray, or the frame, or null if the ray misses. */
  pick(raycaster: THREE.Raycaster): "frame" | number | null {
    const hit = raycaster
      .intersectObject(this.body, true)
      .find((h) => h.object !== this.shield);
    if (hit === undefined) {
      return null;
    }
    const uid: unknown = hit.object.userData.uid;
    return typeof uid === "number" ? uid : "frame";
  }

  dispose(): void {
    for (const visual of this.visuals) {
      disposeTree(visual.group);
    }
    disposeTree(this.root);
    for (const slot of slots) {
      this.torsoMaterials[slot].dispose();
    }
  }
}

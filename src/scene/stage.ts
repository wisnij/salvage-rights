// The 3D view: camera, lights, robots, and the reaction to fight events.

import * as THREE from "three";
import type { Area } from "../rules/areas.ts";
import type { EnemyDesign } from "../rules/enemies.ts";
import type { BoardId } from "../rules/boards.ts";
import {
  isOffBalance,
  otherSide,
  type Fight,
  type FightEvent,
  type Side,
  type Target,
  type Weapon,
} from "../rules/fight.ts";
import { isWorking, modelOf, type Part } from "../rules/parts.ts";
import { reelSeconds } from "./cableArm.ts";
import { damageColors, Effects } from "./effects.ts";
import { Environment } from "./environment.ts";
import { Finisher } from "./finisher.ts";
import { FrameTimer } from "./frameTimer.ts";
import { disposeTree } from "./build.ts";
import { RobotModel } from "./robot.ts";

export type Shot = "title" | "fight" | "meet" | "workshop" | "vista";

interface CameraPlan {
  position: [number, number, number];
  target: [number, number, number];
  /** The smallest view angles that keep the subject visible, in degrees. */
  vertical: number;
  horizontal: number;
}

const plans: Record<Shot, CameraPlan> = {
  title: { position: [-3.6, 1.5, 0.4], target: [-0.87, 2, 4.2], vertical: 44, horizontal: 40 },
  fight: { position: [1.1, 4.1, 10.6], target: [-0.35, 1.6, -0.6], vertical: 32, horizontal: 36 },
  meet: { position: [2.4, 1.5, 3.4], target: [0.4, 1.7, -3], vertical: 34, horizontal: 32 },
  workshop: { position: [1.7, 2.6, -2.6], target: [-1.2, 1.7, 4.2], vertical: 32, horizontal: 28 },
  vista: { position: [0.2, 3.2, 11], target: [0, 3.4, -10], vertical: 40, horizontal: 44 },
};

/** The most pixels to draw for each pixel of the page, along one side. */
const sharpRatio = 2;
const coarseRatio = 1.4;

const playerSpot = new THREE.Vector3(-1.25, 0, 3.9);
const enemySpot = new THREE.Vector3(0.75, 0, -2.6);

/** A place on the screen, in pixels. */
export interface Point {
  x: number;
  y: number;
}

export interface Region {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** The parts that are still on a robot.  Others were thrown off when they broke. */
function attached(parts: Part[]): Part[] {
  return parts.filter((p) => isWorking(p) || ["legs", "generator"].includes(modelOf(p).kind));
}

export class Stage {
  readonly effects = new Effects();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly finisher: Finisher;
  private readonly frameTimer = new FrameTimer();
  private savings = 0;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 320);
  private readonly cameraPosition = new THREE.Vector3();
  private readonly cameraTarget = new THREE.Vector3();
  private environment: Environment | null = null;
  private areaId: Area["id"] | null = null;
  private player: RobotModel;
  private enemy: RobotModel | null = null;
  private shot: Shot = "title";
  private enemySize = 1;
  private region: Region = { top: 0, bottom: 1, left: 0, right: 1 };
  /** The region that it moves to, for a smooth change. */
  private nextRegion: Region | null = null;
  /** How much the camera is drawn to the enemy, from 0 to 1. */
  private focus = 0;
  /** Seconds until a trick is drawn again. */
  private trickWait = 0;
  private size = { width: 1, height: 1 };
  private time = 0;
  private readonly calmMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas });
    this.finisher = new Finisher(this.renderer);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, sharpRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.environmentIntensity = 0.85;
    this.scene.add(this.effects.root);
    this.player = new RobotModel(this.effects, "survey", 1);
    this.player.root.position.copy(playerSpot);
    this.scene.add(this.player.root);
    this.setShot("title", true);
  }

  setArea(id: Area["id"]): void {
    if (this.areaId === id) {
      return;
    }
    this.areaId = id;
    this.environment?.dispose();
    this.effects.clear();
    this.environment = new Environment(id, this.effects);
    this.scene.add(this.environment.root);
    this.scene.fog = this.environment.fog;
    this.scene.environment = this.environment.createReflections(this.renderer);
  }

  /** Prepares a fresh player robot, for example after it was destroyed. */
  setPlayer(parts: Part[]): void {
    this.player.dispose();
    this.player = new RobotModel(this.effects, "survey", 1);
    this.player.root.position.copy(playerSpot);
    this.player.root.rotation.y = Math.PI - 0.16;
    this.player.setParts(parts);
    this.scene.add(this.player.root);
  }

  updatePlayerParts(parts: Part[], held: Part | null = null): void {
    this.player.setParts(parts, held);
  }

  setEnemy(design: EnemyDesign | null, parts: Part[] = []): void {
    this.enemy?.dispose();
    this.enemy = null;
    this.enemySize = design?.size ?? 1;
    if (design !== null) {
      // The copy of the player's robot has red lights, to tell the two apart.
      this.enemy = new RobotModel(this.effects, design.style, design.size, design.id === "berth" ? 0xff3a28 : null);
      this.enemy.root.position.copy(enemySpot);
      this.enemy.root.position.z -= (design.size - 1) * 2.4;
      this.enemy.root.rotation.y = -0.12;
      this.enemy.setParts(parts);
      this.scene.add(this.enemy.root);
    }
  }

  setShot(shot: Shot, instantly = false): void {
    this.shot = shot;
    if (instantly) {
      this.cameraPosition.set(...plans[shot].position);
      this.cameraTarget.copy(this.targetOf(shot));
    }
  }

  /** The part of the screen, in pixels, that the interface leaves free. */
  setRegion(region: Region, smoothly = false): void {
    this.nextRegion = smoothly && !this.calmMotion ? region : null;
    if (this.nextRegion === null) {
      this.region = region;
    }
  }

  resize(width: number, height: number): void {
    this.size = { width, height };
    this.renderer.setSize(width, height, false);
  }

  /** Draws with less detail if the device is too slow.  Call this every frame. */
  adjustDetail(secondsSinceLastFrame: number): void {
    if (this.savings === 2 || !this.frameTimer.add(secondsSinceLastFrame)) {
      return;
    }
    this.savings += 1;
    if (this.savings === 1 && this.renderer.getPixelRatio() > coarseRatio) {
      this.renderer.setPixelRatio(coarseRatio);
    } else {
      this.savings = 2;
      this.finisher.simplify();
    }
  }

  /** Where a target is on the screen, in pixels. */
  screenPosition(side: Side, target: Target): Point {
    return this.project(this.robot(side)?.targetPosition(target));
  }

  /** Where shots leave a weapon of the enemy, on the screen, in pixels. */
  enemyMuzzle(weapon: Weapon): Point {
    return this.project(this.enemy?.muzzlePosition(weapon));
  }

  private project(position = new THREE.Vector3()): Point {
    position.project(this.camera);
    return {
      x: ((position.x + 1) / 2) * this.size.width,
      y: ((1 - position.y) / 2) * this.size.height,
    };
  }

  /** What the player tapped on the enemy, given a position in pixels. */
  pickEnemy(x: number, y: number): "frame" | number | null {
    const raycaster = new THREE.Raycaster();
    const point = new THREE.Vector2(
      (x / this.size.width) * 2 - 1,
      1 - (y / this.size.height) * 2,
    );
    raycaster.setFromCamera(point, this.camera);
    return this.enemy?.pick(raycaster) ?? null;
  }

  private robot(side: Side): RobotModel | null {
    return side === "player" ? this.player : this.enemy;
  }

  handle(event: FightEvent, fight: Fight): void {
    if (event.type === "lightningWarning") {
      return;
    }
    if (event.type === "ended") {
      this.robot(otherSide(event.winner))?.die();
      return;
    }
    const robot = this.robot(event.side);
    const other = this.robot(otherSide(event.side));
    if (robot === null || other === null) {
      return;
    }
    switch (event.type) {
      case "fired": {
        const { weapon, target, flightSeconds, shots } = event;
        for (let i = 0; i < shots; i++) {
          this.effects.after(i * 0.13, () =>
            this.launch(robot, other, weapon, target, flightSeconds, () =>
              robot.muzzlePosition(weapon),
            ),
          );
        }
        robot.recoil(weapon, 0.4 + weapon.model.heat / 26);
        break;
      }
      case "hit": {
        const position = other.targetPosition(event.target);
        const color = damageColors[event.weapon.damageType];
        const damage = event.siDamage + event.partDamage;
        if (event.shieldDamage > 0) {
          other.flashShield();
          this.effects.sparks(position, 0x7ad8ff, 8, 4);
        }
        if (damage > 0) {
          other.hitFlash(event.target, damage);
          this.effects.sparks(position, color, event.blocked ? 5 : Math.min(26, 6 + damage), event.critical ? 8 : 5);
          this.effects.flash(position, color, 8 + damage * 1.6);
          this.effects.addShake((event.side === "enemy" ? 0.02 : 0.011) * damage);
          if (event.weapon.damageType === "blast") {
            this.effects.explosion(position, event.weapon.shots > 1 ? 0.5 : 1.3);
          } else if (event.weapon.damageType === "thermal") {
            this.effects.fire(position, color, 0.4, 8);
          } else if (damage > 14) {
            this.effects.ring(position, color, 1.3);
            this.effects.chunks(position, 3);
          }
        }
        break;
      }
      case "torn":
        this.showTear(robot, other, event.part, fight);
        break;
      case "stolen":
        this.showTheft(event.part, fight);
        break;
      case "thrown":
        this.showThrow(robot, event.part);
        break;
      case "trick":
        if (event.trick === "fallen") {
          const at = robot.targetPosition("frame");
          this.effects.explosion(at, 1.6);
          this.effects.chunks(at, 10);
        } else if (event.trick === "playDead") {
          for (let i = 0; i < 8; i++) {
            this.effects.puff(robot.root.position, { color: 0xa09080, size: 0.7, rise: 0.8 });
          }
        }
        break;
      case "choked":
        this.effects.explosion(robot.targetPosition("frame"), 1.8, 0xff7a2a);
        break;
      case "rose":
        this.effects.ring(robot.targetPosition("frame"), 0xff3a28, 3.2);
        this.effects.sparks(robot.targetPosition("frame"), 0xff3a28, 40, 7);
        this.effects.addShake(0.5);
        break;
      case "emptied":
        this.showPlayerParts(fight);
        break;
      case "perfect":
        this.effects.ring(robot.targetPosition("frame"), 0xffffff, 1.8);
        this.effects.sparks(robot.targetPosition("frame"), 0xffffff, 16, 5);
        break;
      case "offBalance":
        this.effects.sparks(robot.targetPosition("frame"), 0xffd58a, 18, 5);
        if (event.cause === "fall") {
          for (let i = 0; i < 8; i++) {
            this.effects.puff(robot.root.position, { color: 0xa09080, size: 0.7, rise: 0.8 });
          }
          this.effects.addShake(0.25);
        }
        break;
      case "board":
        this.showBoard(event.board, robot, other);
        break;
      case "rushed": {
        const position = robot.muzzlePosition(event.weapon);
        this.effects.sparks(position, 0xff8a3a, 14, 4);
        this.effects.flash(position, 0xff8a3a, 14);
        break;
      }
      case "steam": {
        const from = robot.targetPosition("frame");
        const way = other.targetPosition("frame").sub(from).normalize();
        for (let i = 0; i < 24; i++) {
          this.effects.puff(from, {
            color: 0xe8eef0,
            size: 0.6,
            rise: 0.5,
            alpha: 0.5,
            push: way
              .clone()
              .multiplyScalar(4 + Math.random() * 6)
              .add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random(), (Math.random() - 0.5) * 3)),
          });
        }
        this.effects.addShake(0.3);
        break;
      }
      case "lastStand":
        this.effects.sparks(robot.targetPosition("frame"), 0xff6a4a, 30, 6);
        this.effects.addShake(0.5);
        break;
      case "survived":
        this.effects.ring(robot.targetPosition("frame"), 0xbfffd8, 3);
        break;
      case "destroyed":
        robot.breakPart(event.part);
        this.effects.addShake(0.25);
        break;
      case "evade":
        robot.startEvade();
        for (let i = 0; i < 6; i++) {
          this.effects.puff(robot.root.position, { color: 0xa09080, size: 0.5, rise: 0.4, alpha: 0.4 });
        }
        break;
      case "shutdown":
        this.effects.sparks(robot.targetPosition("frame"), 0xffb070, 24, 6);
        this.effects.addShake(0.2);
        break;
      case "shieldDown":
        this.effects.ring(robot.targetPosition("frame"), 0x66ccff, 3);
        this.effects.sparks(robot.targetPosition("frame"), 0x9adfff, 26, 6);
        break;
      case "interrupted":
        if (event.weapon.part !== null) {
          const position = robot.targetPosition(event.weapon.part);
          this.effects.ring(position, 0xffffff, 1.4);
          this.effects.sparks(position, 0xffffff, 14, 6);
        }
        break;
      case "swapped":
        if (event.side === "player") {
          this.showPlayerParts(fight);
        } else {
          robot.setParts(attached(fight.enemy.parts));
        }
        this.effects.sparks(robot.targetPosition(event.swap.incoming), 0xbfffd8, 16, 3);
        break;
      case "lightning": {
        const position = robot.targetPosition("frame");
        const sky = position.clone().add(new THREE.Vector3(2, 16, -3));
        this.effects.bolt(sky, position, 0xcfeeff, 0.09);
        this.effects.explosion(position, 0.7, 0x7ad8ff);
        this.environment?.lightning();
        break;
      }
      default:
        break;
    }
  }

  /** Shows a control board at work.  The enemy is the target. */
  private showBoard(board: BoardId, enemy: RobotModel, player: RobotModel): void {
    const at = enemy.targetPosition("frame");
    switch (board) {
      case "counterpunch":
        player.strike(null, 0.22, () => enemy.standingPosition("frame"));
        break;
      case "returnFire":
        this.effects.beam(player.targetPosition("frame"), at, 0xffffff, 0.06, 0.18);
        this.effects.sparks(at, 0xffd58a, 14, 5);
        enemy.hitFlash("frame", 8);
        break;
      case "stormCaller":
        this.effects.bolt(at.clone().setY(14), at, 0x9fd8ff);
        this.effects.flash(at, 0x9fd8ff, 60);
        enemy.hitFlash("frame", 10);
        break;
      default:
        this.effects.explosion(at, board === "slagHeart" ? 1.6 : 0.8);
        enemy.hitFlash("frame", 12);
        break;
    }
  }

  /** Shows a trick for as long as it goes on. */
  private showTrick(seconds: number, fight: Fight, enemy: RobotModel): void {
    const { trick } = fight;
    this.trickWait -= seconds;
    if (trick === null || this.trickWait > 0) {
      return;
    }
    this.trickWait = 0.12;
    const progress = 1 - trick.secondsLeft / trick.totalSeconds;
    const generator = fight.enemy.parts.find((part) => modelOf(part).kind === "generator");
    switch (trick.id) {
      case "overload":
      case "blast": {
        const at = enemy.targetPosition(generator ?? "frame");
        this.effects.flash(at, 0xff7a2a, 12 + progress * 70);
        this.effects.sparks(at, 0xffa04a, 3 + Math.round(progress * 8), 3 + progress * 4);
        break;
      }
      case "grab":
        this.effects.ring(this.player.targetPosition(trick.target ?? "frame"), 0x7ab8ff, 0.8);
        this.effects.beam(enemy.targetPosition("frame"), this.player.targetPosition(trick.target ?? "frame"), 0x7ab8ff, 0.012, 0.15);
        break;
      case "pour":
        this.effects.fire(enemy.targetPosition("frame"), 0xff8a2a, 0.5 + progress * 0.7, 8);
        this.effects.flash(enemy.targetPosition("frame"), 0xff6a1a, 30 + progress * 50);
        break;
      case "fallen":
        if (trick.secondsLeft > 1.6) {
          this.effects.puff(enemy.targetPosition("frame"), { size: 0.5, rise: 1.4 });
        } else {
          this.effects.sparks(enemy.targetPosition("frame"), 0xff3a28, 4, 3);
        }
        break;
      default:
        break;
    }
  }

  /** The enemy takes a weapon out of the player's hands. */
  private showTheft(part: Part, fight: Fight): void {
    const { enemy, player } = this;
    if (enemy === null) {
      return;
    }
    const position = player.targetPosition(part);
    const object = player.release(part);
    this.effects.sparks(position, 0x7ab8ff, 26, 7);
    this.effects.addShake(0.4);
    const arrive = (): void => {
      enemy.receive(part);
      enemy.setParts(attached(fight.enemy.parts));
    };
    if (object === null) {
      arrive();
      return;
    }
    this.effects.flyObject(object, () => enemy.targetPosition("frame"), 0.45, () => {
      disposeTree(object);
      this.showPlayerParts(fight);
      arrive();
    });
  }

  /** An overloaded generator flies back and explodes. */
  private showThrow(enemy: RobotModel, part: Part): void {
    this.player.strike(null, 0.2, () => enemy.standingPosition("frame"));
    const object = enemy.release(part);
    const explode = (): void => {
      const at = enemy.targetPosition("frame");
      this.effects.explosion(at, 2.2);
      this.effects.chunks(at, 10);
      enemy.hitFlash("frame", 40);
    };
    if (object === null) {
      explode();
      return;
    }
    this.effects.flyObject(object, () => enemy.targetPosition("frame").setY(2), 0.4, () => {
      disposeTree(object);
      explode();
    });
  }

  private showPlayerParts(fight: Fight): void {
    const held = fight.player.weapons[0];
    this.player.setParts(
      attached(fight.player.parts),
      held?.shotsLeft === undefined ? null : held.part,
    );
  }

  /** A robot pulls a component off the other one. */
  private showTear(from: RobotModel, to: RobotModel, part: Part, fight: Fight): void {
    const pull = 0.22;
    to.strike(null, pull, () => from.standingPosition(part));
    to.receive(part);
    this.effects.after(pull, () => {
      const position = from.targetPosition(part);
      const object = from.release(part);
      this.effects.sparks(position, 0xffd58a, 26, 7);
      this.effects.chunks(position, 6);
      this.effects.flash(position, 0xffd58a, 40);
      this.effects.addShake(0.4);
      const arrive = (): void => {
        this.showPlayerParts(fight);
        this.effects.sparks(to.targetPosition("frame"), 0xbfffd8, 12, 3);
      };
      if (object === null) {
        arrive();
      } else if (to.carry(object)) {
        this.effects.after(reelSeconds, () => {
          disposeTree(object);
          arrive();
        });
      } else {
        this.effects.flyObject(object, () => to.targetPosition("frame"), 0.35, () => {
          disposeTree(object);
          arrive();
        });
      }
    });
  }

  /** Shows one shot leaving a weapon. */
  private launch(
    from: RobotModel,
    to: RobotModel,
    { model: weapon, part }: Weapon,
    target: Target,
    seconds: number,
    muzzle: () => THREE.Vector3,
  ): void {
    const { effects } = this;
    const start = muzzle();
    const aim = () => to.targetPosition(target);
    const color = damageColors[weapon.damageType];
    switch (weapon.id) {
      case "punch":
      case "breaker":
        if (from.isGrounded) {
          effects.puff(start, { color: 0xb0a698, size: 0.4 });
          effects.sparks(start, 0xffd58a, 6, 3);
        }
        from.strike(part, seconds, () => to.standingPosition(target));
        return;
      case "rattler":
        effects.projectile("tracer", start, aim, seconds);
        effects.fire(start, 0xffc860, 0.18, 3);
        break;
      case "longhammer":
        effects.projectile("shell", start, aim, seconds);
        effects.fire(start, 0xffb050, 0.6, 9);
        effects.puff(start, { color: 0xb0a698, size: 0.6 });
        effects.addShake(0.2);
        break;
      case "needle":
        effects.beam(start, aim(), 0xfff0c8, 0.05, 0.45);
        effects.beam(start, aim(), 0x9ad8ff, 0.14, 0.3);
        effects.ring(start, 0xcfeeff, 0.9);
        effects.addShake(0.2);
        break;
      case "lancet":
        effects.beam(start, aim(), 0xffffff, 0.04, 0.4);
        effects.beam(start, aim(), color, 0.13, 0.4);
        break;
      case "furnace":
        for (let i = 0; i < 26; i++) {
          const t = i / 26;
          effects.after(t * seconds * 1.2, () => {
            const at = start.clone().lerp(aim(), t);
            effects.fire(at, 0xff6a1c, 0.25 + t * 0.4, 2);
          });
        }
        break;
      case "sunspot":
        effects.projectile("plasma", start, aim, seconds);
        effects.fire(start, color, 0.5, 6);
        break;
      case "hornet":
        effects.projectile("rocket", start, aim, seconds);
        effects.puff(start, { color: 0xc8c0b4, size: 0.4 });
        break;
      case "thumper":
        effects.projectile("bomb", start, aim, seconds);
        effects.puff(start, { color: 0xb0a698, size: 0.9 });
        effects.addShake(0.15);
        break;
      case "arc":
        effects.bolt(start, aim(), color);
        effects.after(0.07, () => effects.bolt(muzzle(), aim(), 0xffffff, 0.02));
        break;
      case "stillwater":
        effects.beam(start, aim(), 0xe4faff, 0.06, 0.5);
        effects.bolt(start, aim(), color, 0.05);
        break;
      default:
        effects.projectile("tracer", start, aim, seconds);
    }
    effects.flash(start, color, 10 + weapon.heat);
  }

  update(seconds: number, fight: Fight | null): void {
    this.time += seconds;
    this.environment?.update(seconds);
    this.player.update(seconds, fight?.player ?? null);
    if (this.enemy !== null) {
      this.enemy.down = fight?.trick?.id === "playDead" || fight?.isDown === true;
      this.enemy.update(seconds, fight?.enemy ?? null);
      if (fight !== null && fight.winner === null && seconds > 0) {
        this.showTrick(seconds, fight, this.enemy);
      }
    }
    this.effects.update(seconds);
    const offBalance = fight !== null && fight.winner === null && isOffBalance(fight.enemy) && !this.calmMotion;
    this.focus += ((offBalance ? 1 : 0) - this.focus) * (1 - Math.exp(-seconds * 9));
    if (this.nextRegion !== null) {
      const ease = 1 - Math.exp(-seconds * 8);
      const { region, nextRegion } = this;
      this.region = {
        top: region.top + (nextRegion.top - region.top) * ease,
        bottom: region.bottom + (nextRegion.bottom - region.bottom) * ease,
        left: region.left + (nextRegion.left - region.left) * ease,
        right: region.right + (nextRegion.right - region.right) * ease,
      };
    }
    this.updateCamera(seconds);
    this.finisher.render(this.scene, this.camera);
  }

  /** What the camera looks at.  It looks higher up at a bigger enemy. */
  private targetOf(shot: Shot): THREE.Vector3 {
    const target = new THREE.Vector3(...plans[shot].target);
    if (shot === "meet") {
      target.y *= this.enemySize;
    }
    return target;
  }

  private updateCamera(seconds: number): void {
    const plan = plans[this.shot];
    const goal = new THREE.Vector3(...plan.position);
    const sway = this.calmMotion ? 0 : 1;
    goal.x += Math.sin(this.time * 0.23) * 0.3 * sway;
    goal.y += Math.sin(this.time * 0.31) * 0.1 * sway;
    const ease = 1 - Math.exp(-seconds * 3);
    this.cameraPosition.lerp(goal, ease);
    this.cameraTarget.lerp(this.targetOf(this.shot), ease);
    const toward = enemySpot.clone().setY(1.7);
    this.camera.position.copy(this.cameraPosition).lerp(toward, this.focus * 0.1);
    this.camera.lookAt(this.cameraTarget.clone().lerp(toward, this.focus * 0.25));
    if (!this.calmMotion) {
      const shake = this.effects.shake ** 2;
      this.camera.position.x += (Math.random() - 0.5) * shake * 0.7;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.7;
    }

    // Fit the subject into the free region, and move its center there.
    const { width, height } = this.size;
    const free = Math.max(80, this.region.bottom - this.region.top);
    const freeWidth = Math.max(80, this.region.right - this.region.left);
    const zoom = this.shot === "meet" ? Math.max(1, this.enemySize * 1.12) : 1;
    const tangent = zoom * Math.max(
      Math.tan(THREE.MathUtils.degToRad(plan.vertical / 2)),
      (Math.tan(THREE.MathUtils.degToRad(plan.horizontal / 2)) * free) / freeWidth,
    );
    const fullTangent = (tangent * height) / free;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fullTangent));
    this.camera.aspect = width / height;
    const x = (this.region.left + this.region.right) / 2;
    const y = (this.region.top + this.region.bottom) / 2;
    this.camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height);
    this.camera.updateProjectionMatrix();
    this.effects.setScale(
      (height * this.renderer.getPixelRatio()) / (2 * fullTangent),
    );
  }
}

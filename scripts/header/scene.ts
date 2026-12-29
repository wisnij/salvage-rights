// The scene in the header image of the README.  It runs in the browser that
// render.mjs starts, and sends the finished image back.

import * as THREE from "three";
import { findEnemy } from "../../src/rules/enemies.ts";
import { Fight, type FighterSpec, type Side } from "../../src/rules/fight.ts";
import { assignSlots, createPart, type Part } from "../../src/rules/parts.ts";
import { Stage } from "../../src/scene/stage.ts";

const width = 1600;
const height = 700;
/** Renders larger than the image, and then shrinks it to get smooth edges. */
const oversize = 2;
const quality = 0.88;
const frameSeconds = 1 / 60;

/** The robot that starts every run, with a salvaged weapon in each hand. */
const playerParts = [
  createPart("arc", 1, "storm"),
  createPart("longhammer", 1, "foundry"),
  createPart("cell"),
  createPart("walker"),
];
/** Turns the player toward the camera, in radians, to show its front. */
const playerTurn = 0.85;
const enemy = findEnemy("hoarder");

/** Frames to wait before each shot.  The image shows the moment after the last. */
const shots: { wait: number; side: Side; weapon: string }[] = [
  { wait: 60, side: "enemy", weapon: "rattler" },
  { wait: 4, side: "player", weapon: "longhammer" },
];
const framesAfterLastShot = 7;

const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 320);
camera.position.set(8.6, 1.3, 5);
camera.lookAt(0, 2.03, 0.4);

/** Makes the effects look the same every time. */
function seedRandom(seed: number): void {
  Math.random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function spec(parts: Part[]): FighterSpec {
  return { name: "", si: 200, maxSi: 200, armor: 0, parts: assignSlots(parts), spares: [] };
}

function render(canvas: HTMLCanvasElement): void {
  const player = spec(playerParts);
  const opponent = spec(enemy.parts.map((id) => createPart(id, 1, enemy.style)));
  const fight = new Fight(player, opponent, () => 0.99);

  const stage = new Stage(canvas);
  // Only the last frame is kept, so the others are tiny to save time.
  stage.resize(16, 7);
  stage.setArea("scrapfields");
  stage.setPlayer(player.parts);
  stage.setEnemy(enemy, opponent.parts);
  // The brackets give access to private members.
  stage["player"].root.rotation.y = Math.PI - playerTurn;

  const handleEvents = () => fight.takeEvents().forEach((event) => stage.handle(event, fight));
  const step = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      fight.step(frameSeconds);
      handleEvents();
      stage.update(frameSeconds, fight);
    }
  };
  for (const { wait, side, weapon: id } of shots) {
    step(wait);
    const weapon = fight[side].weapons.find((w) => w.model.id === id);
    if (weapon === undefined) {
      throw new Error(`The ${side} has no ${id}`);
    }
    weapon.charge = 1;
    fight.fire(side, weapon, "frame");
    handleEvents();
  }
  step(framesAfterLastShot);

  // The game has no camera at the side, so draw the last frame again from there.
  stage.resize(width * oversize, height * oversize);
  const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  stage.effects.setScale((height * oversize) / (2 * tangent));
  stage["finisher"].render(stage["scene"], camera);
}

function shrink(source: HTMLCanvasElement): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("The browser cannot draw in 2D");
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob === null ? reject(new Error("The image is empty")) : resolve(blob)),
      "image/jpeg",
      quality,
    );
  });
}

try {
  seedRandom(7);
  const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
  render(canvas);
  await fetch("/image", { method: "POST", body: await shrink(canvas) });
} catch (error) {
  await fetch("/error", { method: "POST", body: String(error) });
}

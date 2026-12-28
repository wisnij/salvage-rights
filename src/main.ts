import { EnemyPilot } from "./enemy.ts";
import {
  advance,
  canFire,
  createFight,
  fire,
  isWorking,
  type Fight,
  type Side,
  type Target,
  type Weapon,
} from "./fight.ts";
import { enemyRobot, playerRobot } from "./robots.ts";
import { FightView } from "./view.ts";

const stepSeconds = 0.05;
/** Limits catch-up after a slow frame or a hidden tab. */
const maxFrameSeconds = 0.25;

function findApp(): HTMLElement {
  const app = document.getElementById("app");
  if (app === null) {
    throw new Error("The page has no #app element");
  }
  return app;
}

const app = findApp();
const dialog = document.createElement("div");
dialog.className = "dialog";
dialog.setAttribute("role", "dialog");
dialog.setAttribute("aria-modal", "true");
document.body.append(dialog);

let fight: Fight;
let pilot: EnemyPilot;
let view: FightView;
/** Charged weapons, in the order they became ready. */
let ready: Weapon[] = [];
/** The weapon the player picked, if it has not fired yet. */
let picked: Weapon | null = null;
let running = false;
let previousTime = 0;
let unusedSeconds = 0;

function selectedWeapon(): Weapon | null {
  if (fight.winner !== null) {
    return null;
  }
  if (picked !== null && canFire(fight.player, picked)) {
    return picked;
  }
  return ready.find((weapon) => canFire(fight.player, weapon)) ?? null;
}

function showDialog(
  title: string,
  paragraphs: string[],
  action: string,
  onAction: () => void,
): void {
  running = false;
  app.inert = true;
  const body = document.createElement("div");
  body.className = "dialog-body";
  const heading = document.createElement("h2");
  heading.textContent = title;
  dialog.setAttribute("aria-label", title);
  const actionButton = document.createElement("button");
  actionButton.type = "button";
  actionButton.textContent = action;
  actionButton.addEventListener("click", onAction);
  body.append(
    heading,
    ...paragraphs.map((text) => {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      return paragraph;
    }),
    actionButton,
  );
  dialog.replaceChildren(body);
  dialog.hidden = false;
  actionButton.focus();
}

function resume(): void {
  dialog.hidden = true;
  app.inert = false;
  running = true;
  unusedSeconds = 0;
  previousTime = performance.now();
  requestAnimationFrame(onFrame);
}

function pause(): void {
  if (running) {
    showDialog("Paused", [], "Resume", resume);
  }
}

function showResult(): void {
  const { player, enemy, winner } = fight;
  const paragraphs: string[] = [];
  if (winner === "player") {
    const intact = enemy.components
      .filter(isWorking)
      .map((component) => component.spec.name);
    paragraphs.push(
      `You have ${Math.ceil(player.si)} of ${player.maxSi} integrity left.`,
      intact.length > 0
        ? `Parts that survived: ${intact.join(", ")}.`
        : "No enemy parts survived.",
    );
  } else {
    paragraphs.push(
      `${enemy.name} had ${Math.ceil(enemy.si)} of ${enemy.maxSi} integrity left.`,
    );
  }
  const title = winner === "player" ? "You won" : "You lost";
  showDialog(title, paragraphs, "Fight again", () => {
    startFight();
    resume();
  });
}

function shoot(side: Side, weapon: Weapon, target: Target): void {
  const result = fire(fight, side, weapon, target, Math.random);
  if (side === "player") {
    ready = ready.filter((w) => w !== weapon);
    picked = null;
  }
  view.showShot(side, weapon, result);
}

function step(): void {
  advance(fight, stepSeconds);
  if (fight.winner !== null) {
    return;
  }
  const shot = pilot.decide(fight, stepSeconds);
  if (shot !== null) {
    shoot("enemy", shot.weapon, shot.target);
  }
  for (const weapon of fight.player.weapons) {
    if (canFire(fight.player, weapon) && !ready.includes(weapon)) {
      ready.push(weapon);
    }
  }
}

function onFrame(time: number): void {
  if (!running) {
    return;
  }
  const elapsed = Math.max(0, time - previousTime) / 1000;
  unusedSeconds += Math.min(elapsed, maxFrameSeconds);
  previousTime = time;
  while (unusedSeconds >= stepSeconds && fight.winner === null) {
    step();
    unusedSeconds -= stepSeconds;
  }
  view.update(selectedWeapon());
  if (fight.winner !== null) {
    showResult();
  } else {
    requestAnimationFrame(onFrame);
  }
}

function startFight(): void {
  fight = createFight(playerRobot, enemyRobot);
  pilot = new EnemyPilot(Math.random);
  ready = [];
  picked = null;
  view = new FightView(app, fight, {
    selectWeapon(weapon) {
      if (canFire(fight.player, weapon)) {
        picked = weapon;
        view.update(selectedWeapon());
      }
    },
    shootAt(target) {
      const weapon = selectedWeapon();
      if (running && weapon !== null) {
        shoot("player", weapon, target);
        view.update(selectedWeapon());
      }
    },
    pause,
  });
  view.update(null);
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    pause();
  }
});

startFight();
showDialog(
  `You are facing ${enemyRobot.name}`,
  [
    "Weapons charge on their own.  When one is ready, tap part of the enemy to fire it.",
    "Hit the frame to win faster and keep its parts intact.  Hit a component to disable it.",
    "Firing builds heat.  The orange number on a weapon is the heat it adds.",
    "Past the first mark on the heat bar, your weapons slow down.  Past the second, you also take damage.",
  ],
  "Start fight",
  resume,
);

// Runs the game: moves between screens, and drives fights in real time.

import { Sound } from "./audio.ts";
import { areaAt, stopsPerArea } from "./rules/areas.ts";
import { findEnemy } from "./rules/enemies.ts";
import { findDifficulty, type DifficultyId } from "./rules/difficulty.ts";
import {
  canFire,
  Fight,
  type FightEvent,
  type Target,
  type Weapon,
} from "./rules/fight.ts";
import { createPart, isWorking, modelOf, partCondition, type Part } from "./rules/parts.ts";
import { EnemyPilot } from "./rules/pilot.ts";
import {
  enemyHabits,
  enemySpec,
  finishEncounter,
  finishFight,
  leaveWorkshop,
  parseRun,
  planEquip,
  playerSpec,
  slotsFor,
  startRun,
  type FightOption,
  type Run,
  type StopOption,
} from "./rules/run.ts";
import { Stage } from "./scene/stage.ts";
import { areaIntros, defeatFor, prologue, ticketFor } from "./story.ts";
import { ChooseScreen } from "./ui/chooseScreen.ts";
import { h } from "./ui/dom.ts";
import { FightHud } from "./ui/fightHud.ts";
import {
  aboutDialog,
  dialog,
  difficultyScreen,
  encounterScreen,
  endScreen,
  finaleScreen,
  storyScreen,
  titleScreen,
} from "./ui/screens.ts";
import { Workshop } from "./ui/workshop.ts";

const saveKey = "salvage-rights-run";
const tipsKey = "salvage-rights-tips";
const stepSeconds = 1 / 60;
const maxFrameSeconds = 0.1;

function find<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) {
    throw new Error(`The page has no #${id}`);
  }
  return node;
}

interface Battle {
  option: FightOption;
  fight: Fight;
  pilot: EnemyPilot;
  hud: FightHud;
  /** Charged weapons, in the order they became ready. */
  ready: Weapon[];
  /** The weapon that the player picked, if it has not fired yet. */
  picked: Weapon | null;
  paused: boolean;
  /** Seconds since the fight ended. */
  ended: number;
  finished: boolean;
}

const tips = {
  fire: {
    heading: "Your fist is ready",
    text: [
      "Weapons charge by themselves.  When one is ready, tap a part of the enemy to attack it.",
      "Hitting the frame wins the fight.  Hitting a component can destroy it, which stops it working, but then you cannot salvage it.",
    ],
  },
  aim: {
    heading: "It is aiming at you",
    text: [
      "The red line shows what it will hit.  Tap Evade just before it fires, and the shot will miss.",
      "You can also hit the weapon that is aiming, to interrupt it.",
    ],
  },
  heat: {
    heading: "You are getting hot",
    text: [
      "The pale part of your heat bar shows where the next shot will take it.  Past the first mark, your weapons slow down.  Past the second, you take damage.  At the end, you shut down.",
      "Vent removes heat, but your weapons do not charge while you vent.",
    ],
  },
} as const;

class Game {
  private readonly ui = find("ui", HTMLDivElement);
  private readonly overlay = find("overlay", HTMLDivElement);
  private readonly canvas = find("view", HTMLCanvasElement);
  private readonly stage = new Stage(this.canvas);
  private readonly sound = new Sound();
  private readonly seenTips: Set<string>;
  private run: Run | null = null;
  private battle: Battle | null = null;
  private choose: ChooseScreen | null = null;
  private selected: StopOption | null = null;
  private previousTime = performance.now();
  private unusedSeconds = 0;

  constructor() {
    this.seenTips = new Set((localStorage.getItem(tipsKey) ?? "").split(","));
    addEventListener("resize", () => this.resize());
    addEventListener("pointerdown", () => this.sound.unlock());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.pause();
        this.sound.suspend();
      }
    });
    addEventListener("keydown", (event) => this.onKey(event));
    this.canvas.addEventListener("pointerdown", (event) => this.onTapScene(event));
    this.overlay.addEventListener("click", (event) => {
      if (event.target instanceof HTMLButtonElement) {
        this.sound.click();
      }
    });
    this.resize();
    this.showTitle();
    requestAnimationFrame((time) => this.onFrame(time));
  }

  // Screens

  private show(screen: HTMLElement): void {
    this.choose = null;
    this.ui.replaceChildren(screen);
    this.ui.scrollTop = 0;
    this.measure();
  }

  private showOverlay(node: HTMLElement): void {
    this.overlay.replaceChildren(node);
    this.ui.inert = true;
    node.querySelector("button")?.focus({ preventScroll: true });
  }

  private closeOverlay(): void {
    this.overlay.replaceChildren();
    this.ui.inert = false;
  }

  private resize(): void {
    this.stage.resize(innerWidth, innerHeight);
    this.measure();
  }

  /** Tells the stage which part of the screen is free. */
  private measure(): void {
    const gap = this.ui.querySelector(".gap")?.getBoundingClientRect();
    this.stage.setRegion({
      top: gap?.top ?? 0,
      bottom: gap?.bottom ?? innerHeight,
      left: gap?.left ?? 0,
      right: gap?.right ?? innerWidth,
    });
  }

  private save(): void {
    if (this.run === null) {
      localStorage.removeItem(saveKey);
    } else {
      localStorage.setItem(saveKey, JSON.stringify(this.run));
    }
  }

  private showTitle(): void {
    this.battle = null;
    this.selected = null;
    this.run = parseRun(localStorage.getItem(saveKey));
    this.enterArea(this.run?.area ?? 0);
    this.stage.setEnemy(null);
    this.stage.setPlayer(this.run?.parts ?? [createPart("cell"), createPart("walker")]);
    this.stage.setShot("title", true);
    this.show(
      titleScreen({
        canContinue: this.run !== null,
        muted: this.sound.muted,
        onContinue: () => this.resumeRun(),
        onNew: () => this.showDifficulties(),
        onSound: () => this.sound.toggle(),
        onAbout: () => this.showOverlay(aboutDialog(() => this.closeOverlay())),
      }),
    );
  }

  private enterArea(index: number): void {
    const { id } = areaAt(index);
    this.stage.setArea(id);
    this.sound.setPlace(id);
  }

  private resumeRun(): void {
    if (this.run?.phase === "workshop") {
      this.showWorkshop(() => this.showChoices());
    } else if (this.run?.phase === "won") {
      this.showFinale();
    } else {
      this.showChoices();
    }
  }

  private showDifficulties(): void {
    this.show(
      difficultyScreen(
        (difficulty) => this.newRun(difficulty),
        () => this.showTitle(),
      ),
    );
  }

  private newRun(difficulty: DifficultyId): void {
    this.run = startRun(Math.random, difficulty);
    this.save();
    this.enterArea(0);
    this.stage.setPlayer(this.run.parts);
    this.show(
      storyScreen(null, prologue.map((page) => [page]), () => this.showAreaIntro()),
    );
  }

  private currentRun(): Run {
    if (this.run === null) {
      throw new Error("There is no run");
    }
    return this.run;
  }

  private showAreaIntro(): void {
    const area = areaAt(this.currentRun().area);
    this.enterArea(this.currentRun().area);
    this.stage.setEnemy(null);
    this.stage.setShot("vista");
    const pages = [[areaIntros[area.id], ...(area.rule === null ? [] : [area.rule])]];
    this.show(storyScreen(area.name, pages, () => this.showChoices()));
  }

  private showChoices(): void {
    const run = this.currentRun();
    run.phase = "choose";
    this.save();
    this.stage.setPlayer(run.parts);
    const option = run.options.find((o) => o === this.selected) ?? run.options[0];
    if (option === undefined) {
      throw new Error("There is nowhere to go");
    }
    this.select(option);
  }

  private select(option: StopOption): void {
    this.selected = option;
    if (option.type === "fight") {
      this.stage.setEnemy(findEnemy(option.enemy), option.parts);
      // At once, so that the labels are in the right place from the start.
      this.stage.setShot("meet", true);
    } else {
      this.stage.setEnemy(null);
      this.stage.setShot("vista");
    }
    const choose = new ChooseScreen(
      this.currentRun(),
      option,
      {
        select: (other) => {
          this.sound.click();
          this.select(other);
        },
        start: (chosen) => this.start(chosen),
        openWorkshop: () => this.showWorkshop(() => this.showChoices()),
        openMenu: () => this.showMenu(),
      },
      (part) => this.stage.screenPosition("enemy", part),
    );
    this.show(choose.root);
    this.choose = choose;
  }

  private start(option: StopOption): void {
    if (option.type === "fight") {
      this.startFight(option);
      return;
    }
    const run = this.currentRun();
    this.stage.setShot("vista");
    this.show(
      encounterScreen(option.encounter, run, (choice) => {
        run.scrap -= choice.cost ?? 0;
        const outcome = choice.apply(run, Math.random);
        finishEncounter(run, option.encounter, Math.random, outcome.stops);
        this.save();
        this.sound.ratchet();
        this.show(
          storyScreen(null, [[outcome.text]], () => this.showWorkshop(() => this.showChoices())),
        );
      }),
    );
  }

  private showWorkshop(onDone: () => void): void {
    const run = this.currentRun();
    this.stage.setEnemy(null);
    this.stage.setPlayer(run.parts);
    this.stage.setShot("workshop");
    const workshop = new Workshop(run, {
      changed: (sound) => {
        this.stage.updatePlayerParts(run.parts);
        this.save();
        if (sound === "part") {
          this.sound.ratchet();
        } else {
          this.sound.restart();
        }
        this.measure();
      },
      leave: () => {
        leaveWorkshop(run);
        this.save();
        this.sound.click();
        onDone();
      },
    });
    this.show(workshop.root);
  }

  private showMenu(): void {
    this.showOverlay(
      dialog(
        "Menu",
        [`Your run is saved.  Difficulty: ${findDifficulty(this.currentRun().difficulty).name}.`],
        [
          h("button", { class: "primary", onclick: () => this.closeOverlay() }, "Go on"),
          this.soundButton(),
          h(
            "button",
            {
              class: "secondary",
              onclick: () => {
                this.closeOverlay();
                this.showTitle();
              },
            },
            "Back to title",
          ),
          this.aboutButton(() => this.showMenu()),
        ],
      ),
    );
  }

  /** Opens the About dialog in place of another dialog, which `onClose` shows again. */
  private aboutButton(onClose: () => void): HTMLButtonElement {
    return h(
      "button",
      { class: "secondary", onclick: () => this.showOverlay(aboutDialog(onClose)) },
      "About",
    );
  }

  private soundButton(): HTMLButtonElement {
    const text = () => (this.sound.muted ? "Sound is off" : "Sound is on");
    const button = h(
      "button",
      {
        class: "secondary",
        onclick: () => {
          this.sound.toggle();
          button.textContent = text();
        },
      },
      text(),
    );
    return button;
  }

  private showFinale(): void {
    this.stage.setEnemy(null);
    this.stage.setShot("vista");
    this.show(
      finaleScreen((ending) => {
        const run = this.currentRun();
        this.show(
          storyScreen(null, ending.map((page) => [page]), () => {
            this.run = null;
            this.save();
            const text = "Ossery is quiet now.  The lights at the port stay on.";
            this.show(endScreen(run, true, text, () => this.showTitle()));
          }),
        );
      }),
    );
  }

  // Fights

  private startFight(option: FightOption): void {
    const run = this.currentRun();
    const design = findEnemy(option.enemy);
    const fight = new Fight(
      playerSpec(run),
      enemySpec(run, option),
      Math.random,
      areaAt(run.area).conditions,
    );
    this.stage.setEnemy(design, fight.enemy.parts);
    this.stage.setShot("fight");
    const hud = new FightHud(
      fight,
      {
        shoot: (target) => this.shoot(target),
        select: (weapon) => this.pickWeapon(weapon),
        evade: () => this.evade(),
        vent: () => this.vent(),
        openSwap: () => this.openSwap(),
        pause: () => this.pause(),
      },
      this.stage,
    );
    this.battle = {
      option,
      fight,
      pilot: new EnemyPilot(enemyHabits(run, design), Math.random),
      hud,
      ready: [],
      picked: null,
      paused: false,
      ended: 0,
      finished: false,
    };
    this.unusedSeconds = 0;
    this.show(hud.root);
  }

  private isFighting(battle: Battle | null): battle is Battle {
    return battle !== null && !battle.paused && battle.fight.winner === null;
  }

  private selectedWeapon(battle: Battle): Weapon | null {
    const { player, winner } = battle.fight;
    if (winner !== null) {
      return null;
    }
    if (battle.picked !== null && canFire(player, battle.picked)) {
      return battle.picked;
    }
    return battle.ready.find((weapon) => canFire(player, weapon)) ?? null;
  }

  private shoot(target: Target): void {
    const { battle } = this;
    if (!this.isFighting(battle)) {
      return;
    }
    const weapon = this.selectedWeapon(battle);
    if (weapon === null || (target !== "frame" && !isWorking(target))) {
      return;
    }
    battle.fight.fire("player", weapon, target);
    battle.ready = battle.ready.filter((w) => w !== weapon);
    battle.picked = null;
  }

  private pickWeapon(weapon: Weapon): void {
    if (this.isFighting(this.battle) && canFire(this.battle.fight.player, weapon)) {
      this.battle.picked = weapon;
      this.sound.click();
    }
  }

  private evade(): void {
    if (this.isFighting(this.battle)) {
      this.battle.fight.evade("player");
    }
  }

  private vent(): void {
    if (this.isFighting(this.battle)) {
      this.battle.fight.vent("player");
    }
  }

  private onTapScene(event: PointerEvent): void {
    const { battle } = this;
    if (!this.isFighting(battle)) {
      return;
    }
    const picked = this.stage.pickEnemy(event.clientX, event.clientY);
    if (picked === "frame") {
      this.shoot("frame");
    } else if (picked !== null) {
      const part = battle.fight.enemy.parts.find((p) => p.uid === picked);
      if (part !== undefined) {
        this.shoot(isWorking(part) ? part : "frame");
      }
    }
  }

  private onKey(event: KeyboardEvent): void {
    const { battle } = this;
    if (battle === null || event.repeat) {
      return;
    }
    if (event.key === "Escape" || event.key === "p") {
      this.pause();
    } else if (event.key === "e") {
      this.evade();
    } else if (event.key === "v") {
      this.vent();
    } else if (/^[1-9]$/.test(event.key)) {
      const target = [undefined, ...battle.fight.enemy.parts][Number(event.key) - 1];
      this.shoot(target ?? "frame");
    }
  }

  private resumeFight(): void {
    this.closeOverlay();
    if (this.battle !== null) {
      this.battle.paused = false;
    }
  }

  private pause(): void {
    const { battle } = this;
    if (!this.isFighting(battle)) {
      return;
    }
    battle.paused = true;
    this.showPaused();
  }

  private showPaused(): void {
    this.showOverlay(
      dialog("Paused", [], [
        h("button", { class: "primary", onclick: () => this.resumeFight() }, "Resume"),
        this.soundButton(),
        h(
          "button",
          {
            class: "secondary",
            onclick: () => {
              // The damage from this fight is not saved, so the run can continue.
              this.closeOverlay();
              this.showTitle();
            },
          },
          "Leave the fight",
        ),
        this.aboutButton(() => this.showPaused()),
      ]),
    );
  }

  /** Where a spare can go: an empty slot (null), or the place of a part.  Worst part first. */
  private swapTargets(fight: Fight, spare: Part): (Part | null)[] {
    const { kind } = modelOf(spare);
    const current = fight.player.parts
      .filter((part) => modelOf(part).kind === kind)
      .sort((a, b) => partCondition(a) - partCondition(b));
    return current.length < slotsFor(this.currentRun(), kind) ? [null, ...current] : current;
  }

  private openSwap(): void {
    const { battle } = this;
    if (!this.isFighting(battle)) {
      return;
    }
    battle.paused = true;
    const { fight } = battle;
    const choices = fight.player.spares
      .filter(isWorking)
      .flatMap((spare) => this.swapTargets(fight, spare).map((outgoing) => ({ spare, outgoing })));
    const buttons = choices.map(({ spare, outgoing }) => {
      const plan = planEquip({ ...this.currentRun(), parts: fight.player.parts }, spare, outgoing);
      const refused = typeof plan === "string";
      const effect =
        outgoing === null
          ? "Goes into an empty slot"
          : `Replaces ${modelOf(outgoing).name}, ${isWorking(outgoing) ? `${Math.round(partCondition(outgoing) * 100)}% intact` : "destroyed"}`;
      return h(
        "button",
        {
          class: "option",
          disabled: refused,
          onclick: () => {
            this.resumeFight();
            fight.startSwap("player", spare, outgoing);
          },
        },
        h("strong", {}, modelOf(spare).name),
        h("span", {}, refused ? plan : effect),
      );
    });
    this.showOverlay(
      dialog(
        "Swap in a spare",
        ["This takes five seconds.  The slot does not work until it is done."],
        [...buttons, h("button", { class: "secondary", onclick: () => this.resumeFight() }, "Cancel")],
      ),
    );
  }

  /** Explains something once, the first time that it matters. */
  private showTip(id: keyof typeof tips): void {
    if (this.battle === null || this.seenTips.has(id)) {
      return;
    }
    this.seenTips.add(id);
    localStorage.setItem(tipsKey, [...this.seenTips].join());
    this.battle.paused = true;
    const tip = tips[id];
    const node = dialog(tip.heading, [...tip.text], [
      h("button", { class: "primary", onclick: () => this.resumeFight() }, "Got it"),
    ]);
    node.classList.add("tip");
    this.showOverlay(node);
  }

  private stepBattle(battle: Battle, seconds: number): void {
    const { fight } = battle;
    battle.pilot.step(fight, seconds);
    fight.step(seconds);
    for (const weapon of fight.player.weapons) {
      if (canFire(fight.player, weapon) && !battle.ready.includes(weapon)) {
        battle.ready.push(weapon);
      }
    }
    battle.ready = battle.ready.filter((weapon) => fight.player.weapons.includes(weapon));
    for (const event of fight.takeEvents()) {
      this.stage.handle(event, fight);
      battle.hud.handle(event);
      this.playSound(event);
    }
    if (fight.winner !== null) {
      return;
    }
    if (battle.ready.length > 0) {
      this.showTip("fire");
    }
    if (fight.enemy.weapons.some((w) => w.aim !== null && w.aim.secondsLeft < w.aim.totalSeconds * 0.6)) {
      this.showTip("aim");
    }
    if (fight.player.heat > 42) {
      this.showTip("heat");
    }
  }

  private playSound(event: FightEvent): void {
    const { sound } = this;
    switch (event.type) {
      case "fired":
        sound.fire(event.weapon.model);
        break;
      case "hit":
        sound.hit(event.siDamage + event.partDamage, event.side === "enemy");
        break;
      case "missed":
        sound.miss();
        break;
      case "aiming":
        if (event.weapon.aim !== null) {
          sound.aim(event.weapon.aim.totalSeconds);
        }
        break;
      case "destroyed":
        sound.explosion(0.8);
        break;
      case "interrupted":
        sound.interrupt();
        break;
      case "lightning":
        sound.thunder();
        break;
      case "swapped":
      case "swapStarted":
        sound.ratchet();
        break;
      case "ended":
        sound.explosion(1.6);
        break;
      case "shieldDown":
        sound.interrupt();
        break;
      case "evade":
      case "vent":
      case "shutdown":
      case "restart":
        sound[event.type]();
        break;
      default:
        break;
    }
  }

  private finishBattle(battle: Battle): void {
    const run = this.currentRun();
    const won = battle.fight.winner === "player";
    const index = run.area * stopsPerArea + run.stop;
    const { area } = run;
    const enemy = findEnemy(battle.option.enemy);
    finishFight(run, battle.option, battle.fight, Math.random);
    this.battle = null;
    this.save();
    if (!won) {
      this.sound.lose();
      this.run = null;
      this.save();
      this.show(endScreen(run, false, defeatFor(area, Math.random), () => this.showTitle()));
      return;
    }
    this.sound.win();
    if (run.phase === "won") {
      this.showFinale();
      return;
    }
    const ticket = ticketFor(index, enemy.name);
    const goOn = () => (run.area === area ? this.showChoices() : this.showAreaIntro());
    this.showWorkshop(() => {
      if (ticket === null) {
        goOn();
      } else {
        this.show(storyScreen(ticket.heading, [ticket.lines], goOn, "ticket"));
      }
    });
  }

  private onFrame(time: number): void {
    const elapsed = Math.min(maxFrameSeconds, Math.max(0, time - this.previousTime) / 1000);
    this.previousTime = time;
    const { battle } = this;
    let shown = elapsed;
    if (battle !== null) {
      if (battle.fight.winner !== null) {
        // The last hit plays in slow motion.
        battle.ended += elapsed;
        shown *= battle.ended < 1 ? 0.35 : 1;
        if (battle.ended > 3.2 && !battle.finished) {
          battle.finished = true;
          this.finishBattle(battle);
        }
      } else if (battle.paused) {
        shown = 0;
      } else {
        this.unusedSeconds += elapsed;
        while (this.unusedSeconds >= stepSeconds && this.isFighting(battle)) {
          this.unusedSeconds -= stepSeconds;
          this.stepBattle(battle, stepSeconds);
        }
      }
    }
    this.stage.update(shown, this.battle?.fight ?? null);
    if (this.battle !== null) {
      this.battle.hud.update(this.selectedWeapon(this.battle), shown);
    }
    this.choose?.update();
    requestAnimationFrame((next) => this.onFrame(next));
  }
}

new Game();

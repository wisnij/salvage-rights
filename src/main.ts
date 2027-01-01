// Runs the game: moves between screens, and drives fights in real time.

import { Sound } from "./audio.ts";
import { downloadDebugLog, type FightRecord, recordFight, saveFight } from "./debugLog.ts";
import { areaAt, stopsPerArea } from "./rules/areas.ts";
import { findBoard, type BoardId } from "./rules/boards.ts";
import { findEnemy } from "./rules/enemies.ts";
import { findDifficulty, type DifficultyId } from "./rules/difficulty.ts";
import {
  canEvade,
  canFire,
  canRush,
  canSteam,
  Fight,
  type Fighter,
  isOffBalance,
  isValidTarget,
  rules,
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
import { heavyHit } from "./scene/robot.ts";
import { Stage } from "./scene/stage.ts";
import { Tempo } from "./scene/tempo.ts";
import { areaIntros, defeatFor, lastEntry, prologue, ticketFor } from "./story.ts";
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
  optionButton,
  storyScreen,
  titleScreen,
} from "./ui/screens.ts";
import { Workshop } from "./ui/workshop.ts";

const saveKey = "salvage-rights-run";
const tipsKey = "salvage-rights-tips";
/** A setting for the build, which is off by default.  The README explains it. */
const hasDebugLog = import.meta.env.VITE_DEBUG_LOG === "on";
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
  /** What the player does, if the debug log is on. */
  record: FightRecord | null;
  pilot: EnemyPilot;
  hud: FightHud;
  /** Charged weapons, in the order they became ready. */
  ready: Weapon[];
  /** The weapon that the player picked, if it has not fired yet. */
  picked: Weapon | null;
  paused: boolean;
  /** What the number keys attack.  It stays the same when parts are lost. */
  keyTargets: Target[];
  /** The attack that the sound has announced already. */
  cued: object | null;
  /** Seconds that the player waited while a weapon could be rushed. */
  idle: number;
  /** Seconds since the last heartbeat of the last stand. */
  heartbeat: number;
  /** Seconds since the fight ended. */
  ended: number;
  finished: boolean;
}

const tips = {
  fire: {
    heading: "Your fist is ready",
    text: [
      "Weapons charge by themselves.  When one is ready, tap a part of the enemy to attack it.",
      "Hitting the frame lowers the enemy's structural integrity (SI), and you win when it reaches zero.  If your fist breaks a component, it tears it off, and you can use it.  Most guns destroy it instead.",
    ],
  },
  perfect: {
    heading: "It is aiming at you",
    text: [
      "The ring closes on the spot that it will hit.  Tap Evade while the button is yellow, and the shot misses.",
      "If you wait until the button turns white, the enemy also loses its balance.  For a moment it cannot act, and hits on its frame do more damage.",
    ],
  },
  loose: {
    heading: "That part is loose",
    text: [
      "The dashed outline means that this part is loose.  Knock the enemy off balance, and you can tear it off.",
    ],
  },
  tear: {
    heading: "You can tear that part off",
    text: [
      "The enemy is off balance.  Tap the white button to tear the part off.",
      "You can use it straight away, and you keep it if you win.  Your fist also tears off a part when it breaks it.",
      "A weapon that you just took is fresh, which a star shows.  It does 50% more damage for two fights.",
    ],
  },
  guard: {
    heading: "The enemy is guarding",
    text: [
      "You hit the same spot twice in a row, so the enemy guards it.  A shield shows where.  Shots there do half damage until you hit somewhere else.",
      "An enemy that is off balance cannot guard.",
    ],
  },
  rush: {
    heading: "You can rush a weapon",
    text: [
      "Tap a weapon that is at least half charged, and it is ready at once.  This costs heat, but less if you wait longer.",
    ],
  },
  steam: {
    heading: "You are very hot",
    text: ["You are losing SI.  Vent now, and the steam also knocks the enemy off balance."],
  },
  heat: {
    heading: "You are getting hot",
    text: [
      "The pale part of your heat bar shows where the next shot will take it.  Past the first mark, your weapons slow down.  Past the second, you take damage.  At the end, you shut down.",
      "Vent removes heat, but your weapons do not charge while you vent.",
    ],
  },
} as const;

/** What the player's control boards do, for the pause dialog. */
function boardList(ids: BoardId[]): Node[] {
  return ids.map(findBoard).map((board) =>
    h(
      "p",
      { class: "board" },
      h("span", { class: `chip-icon ${board.family}` }),
      h("strong", {}, `${board.name}: `),
      board.effect,
    ),
  );
}

function targets(enemy: Fighter): Target[] {
  return ["frame", ...enemy.parts.filter(isWorking)];
}

class Game {
  private readonly ui = find("ui", HTMLDivElement);
  private readonly overlay = find("overlay", HTMLDivElement);
  private readonly canvas = find("view", HTMLCanvasElement);
  private readonly stage = new Stage(this.canvas);
  private readonly sound = new Sound();
  private readonly tempo = new Tempo();
  private readonly seenTips: Set<string>;
  private run: Run | null = null;
  private battle: Battle | null = null;
  private choose: ChooseScreen | null = null;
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
    // The end of a fight can be skipped after a moment.  This waits for the click,
    // which would otherwise land on a button of the next screen.
    addEventListener("click", () => {
      if (this.battle !== null && this.battle.ended > 1) {
        this.battle.ended = Infinity;
      }
    });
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
    const main = node.querySelector<HTMLElement>("button.primary") ?? node.querySelector("button");
    main?.focus({ preventScroll: true });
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
    if (this.battle !== null && this.battle.fight.winner !== null) {
      this.showWholeScene();
      return;
    }
    const gap = this.ui.querySelector(".gap")?.getBoundingClientRect();
    this.stage.setRegion({
      top: gap?.top ?? 0,
      bottom: gap?.bottom ?? innerHeight,
      left: gap?.left ?? 0,
      right: gap?.right ?? innerWidth,
    });
  }

  private showWholeScene(): void {
    this.stage.setRegion({ top: 0, bottom: innerHeight, left: 0, right: innerWidth }, true);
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
        onAbout: () => this.showAbout(() => this.closeOverlay()),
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

  private newRun(difficulty: DifficultyId, skipPrologue = false): void {
    this.run = startRun(Math.random, difficulty);
    this.save();
    this.enterArea(0);
    this.stage.setPlayer(this.run.parts);
    if (skipPrologue) {
      this.showChoices();
      return;
    }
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
    // A boss has no alternative, so show it straight away.
    const [only, other] = run.options;
    this.select(only !== undefined && other === undefined ? only : null);
  }

  private select(option: StopOption | null): void {
    if (option?.type === "fight") {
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
          this.soundButton(),
          this.aboutButton(() => this.showMenu()),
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
          h("button", { class: "primary", onclick: () => this.closeOverlay() }, "Back to game"),
        ],
      ),
    );
  }

  private showAbout(onClose: () => void): void {
    this.showOverlay(aboutDialog(onClose, hasDebugLog ? downloadDebugLog : null));
  }

  /** Opens the About dialog in place of another dialog, which `onClose` shows again. */
  private aboutButton(onClose: () => void): HTMLButtonElement {
    return h(
      "button",
      { class: "secondary", onclick: () => this.showAbout(onClose) },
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
            this.show(endScreen(run, true, lastEntry, () => this.showTitle()));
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
    const record = hasDebugLog ? recordFight(fight, run, option) : null;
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
      findDifficulty(run.difficulty).hints,
    );
    this.battle = {
      option,
      fight,
      record,
      pilot: new EnemyPilot(enemyHabits(run, design), Math.random),
      hud,
      ready: [],
      picked: null,
      paused: false,
      keyTargets: ["frame", ...fight.enemy.parts],
      cued: null,
      idle: 0,
      heartbeat: 0,
      ended: 0,
      finished: false,
    };
    this.unusedSeconds = 0;
    this.tempo.reset();
    this.show(hud.root);
  }

  private logFight(battle: Battle | null): void {
    if (hasDebugLog && battle !== null && battle.record !== null) {
      saveFight(battle.record);
    }
  }

  private isFighting(battle: Battle | null): battle is Battle {
    return battle !== null && !battle.paused && battle.fight.winner === null;
  }

  private selectedWeapon(battle: Battle): Weapon | null {
    const { player, winner } = battle.fight;
    if (winner !== null) {
      return null;
    }
    const { picked } = battle;
    if (picked !== null && player.weapons.includes(picked) && canFire(player, picked)) {
      return picked;
    }
    return battle.ready.find((weapon) => canFire(player, weapon)) ?? null;
  }

  private shoot(target: Target): void {
    const { battle } = this;
    if (!this.isFighting(battle) || battle.fight.tear(target)) {
      return;
    }
    const weapon = this.selectedWeapon(battle);
    if (weapon === null || battle.fight.isDown || !isValidTarget(battle.fight.enemy, target)) {
      return;
    }
    battle.fight.fire("player", weapon, target);
    battle.ready = battle.ready.filter((w) => w !== weapon);
    battle.picked = null;
  }

  private pickWeapon(weapon: Weapon): void {
    const { battle } = this;
    if (!this.isFighting(battle)) {
      return;
    }
    const { fight } = battle;
    if (canFire(fight.player, weapon)) {
      battle.picked = weapon;
      this.sound.click();
    } else if (canRush(fight.player, weapon) && fight.rush("player", weapon)) {
      battle.picked = weapon;
      this.seenTips.add("rush"); // The player has found it.
    }
  }

  /** Rushes the weapon that is closest to being ready. */
  private rushNext(): void {
    const { battle } = this;
    if (this.isFighting(battle)) {
      const { player } = battle.fight;
      const next = player.weapons
        .filter((weapon) => canRush(player, weapon))
        .sort((a, b) => b.charge - a.charge)[0];
      if (next !== undefined) {
        this.pickWeapon(next);
      }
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
    } else if (event.key === "r") {
      this.rushNext();
    } else if (/^[1-9]$/.test(event.key)) {
      const target = battle.keyTargets[Number(event.key) - 1];
      if (target !== undefined) {
        this.shoot(target);
      }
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
      dialog("Paused", boardList(this.currentRun().boards), [
        this.soundButton(),
        this.aboutButton(() => this.showPaused()),
        h(
          "button",
          {
            class: "secondary",
            onclick: () => {
              // The damage from this fight is not saved, so the run can continue.
              this.closeOverlay();
              this.logFight(this.battle);
              this.showTitle();
            },
          },
          "Leave the fight",
        ),
        h("button", { class: "primary", onclick: () => this.resumeFight() }, "Resume"),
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
      return optionButton(
        modelOf(spare).name,
        refused ? plan : effect,
        () => {
          this.resumeFight();
          fight.startSwap("player", spare, outgoing);
        },
        refused,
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
    if (this.battle === null || this.battle.paused || this.seenTips.has(id)) {
      return;
    }
    this.seenTips.add(id);
    localStorage.setItem(tipsKey, [...this.seenTips].join());
    this.battle.paused = true;
    this.tempo.reset();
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
    // Weapons can be stolen, or replaced by one that the player tore off.
    battle.ready = battle.ready.filter((weapon) => fight.player.weapons.includes(weapon));
    if (battle.picked !== null && !fight.player.weapons.includes(battle.picked)) {
      battle.picked = null;
    }
    for (const event of fight.takeEvents()) {
      this.stage.handle(event, fight);
      battle.hud.handle(event);
      this.playSound(event);
      this.setTempo(event);
    }
    const threat = fight.threat();
    if (threat !== null && threat.evadable && threat.first <= (fight.player.perfectSeconds ?? rules.perfectSeconds)) {
      if (battle.cued !== threat.key) {
        battle.cued = threat.key;
        this.sound.cue();
      }
    }
    if (fight.winner !== null) {
      this.tempo.reset();
      battle.hud.end();
      this.showWholeScene();
      return;
    }
    const { trick } = fight;
    if (trick?.id === "overload") {
      battle.heartbeat -= seconds;
      if (battle.heartbeat <= 0) {
        battle.heartbeat = 0.7;
        this.sound.overload(1 - trick.secondsLeft / trick.totalSeconds);
      }
    } else if (fight.player.lastStand !== null) {
      battle.heartbeat -= seconds;
      if (battle.heartbeat <= 0) {
        battle.heartbeat = 0.8;
        this.sound.heartbeat();
      }
    }
    this.showTips(battle, seconds);
  }

  /** Shows at most one tip, and only when the player can use it. */
  private showTips(battle: Battle, seconds: number): void {
    const { fight } = battle;
    const { player, enemy } = fight;
    const canWait = !battle.ready.some((weapon) => canFire(player, weapon));
    const canHurry = player.weapons.some((weapon) => canRush(player, weapon));
    battle.idle = canWait && canHurry ? battle.idle + seconds : 0;
    if (!canWait) {
      this.showTip("fire");
    }
    const threat = fight.threat();
    const isOff = isOffBalance(enemy);
    // The first one that applies and is new.  Some apply for the rest of the fight.
    const applies: [keyof typeof tips, boolean][] = [
      ["perfect", threat !== null && fight.isSafeToEvade(threat) && canEvade(player)],
      ["tear", isOff && enemy.parts.some((part) => fight.canTear(part))],
      ["loose", !isOff && enemy.parts.some((part) => fight.isLoose(part))],
      ["guard", !isOff && targets(enemy).some((target) => fight.isGuarded(target))],
      ["steam", canSteam(player) && player.heat > rules.overheatAt],
      ["heat", player.heat > 42],
      ["rush", battle.idle > 1.2 && this.currentRun().stats.fightsWon > 0],
    ];
    const next = applies.find(([id, isNow]) => isNow && !this.seenTips.has(id));
    if (next !== undefined) {
      this.showTip(next[0]);
    }
  }

  /** Slow motion and short stops for the big moments, and for nothing else. */
  private setTempo(event: FightEvent): void {
    const { tempo } = this;
    switch (event.type) {
      case "perfect":
        tempo.slow(0.3, 0.45);
        break;
      case "torn":
        tempo.freeze(0.08);
        tempo.slow(0.4, 0.25);
        break;
      case "hit":
        if (event.critical || event.siDamage + event.partDamage >= heavyHit) {
          tempo.freeze(0.06);
        }
        break;
      case "destroyed":
        tempo.slow(0.5, 0.2);
        break;
      case "shutdown":
        if (event.side === "enemy") {
          tempo.slow(0.5, 0.2);
        }
        break;
      case "lastStand":
        tempo.slow(0.3, 0.6);
        break;
      case "trick":
        if (event.trick === "fallen") {
          tempo.slow(0.35, 1.2);
        }
        break;
      case "thrown":
      case "choked":
        tempo.slow(0.4, 0.4);
        break;
      default:
        break;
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
          sound.aim();
        }
        break;
      case "destroyed":
        sound.explosion(0.8);
        break;
      case "torn":
      case "finish":
        sound.tear();
        break;
      case "trick":
        if (event.trick === "fallen") {
          sound.explosion(1.6);
        } else if (event.trick === "playDead") {
          sound.shutdown();
        } else if (event.trick !== "blast") {
          sound.warn();
        }
        break;
      case "thrown":
      case "choked":
        sound.explosion(1.3);
        break;
      case "stolen":
        sound.tear();
        break;
      case "caught":
        sound.perfect();
        break;
      case "rose":
        sound.restart();
        break;
      case "rushed":
        sound.rush(this.battle?.fight.player.heat ?? 0);
        break;
      case "survived":
        sound.restart();
        break;
      case "emptied":
        sound.ratchet();
        break;
      case "board":
        if (event.board === "stormCaller") {
          sound.thunder();
        } else if (event.damage > 0) {
          sound.hit(event.damage, false);
        }
        break;
      case "perfect":
      case "offBalance":
      case "steam":
        sound[event.type]();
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
    this.logFight(battle);
    finishFight(run, battle.option, battle.fight, Math.random);
    this.battle = null;
    // The player may still be tapping, so the next screen ignores taps at first.
    this.ui.inert = true;
    setTimeout(() => (this.ui.inert = this.overlay.hasChildNodes()), 400);
    this.save();
    if (!won) {
      this.sound.lose();
      this.run = null;
      this.save();
      this.show(
        endScreen(
          run,
          false,
          defeatFor(area, Math.random),
          () => this.showTitle(),
          () => this.newRun(run.difficulty, true),
        ),
      );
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
    this.stage.adjustDetail((time - this.previousTime) / 1000);
    const elapsed = Math.min(maxFrameSeconds, Math.max(0, time - this.previousTime) / 1000);
    this.previousTime = time;
    const { battle } = this;
    let shown = elapsed;
    if (battle !== null) {
      if (battle.fight.winner !== null) {
        // The last hit plays in slow motion.
        battle.ended += elapsed;
        shown *= battle.ended < 1 ? 0.35 : 1;
        if (battle.ended > 2.6 && !battle.finished) {
          battle.finished = true;
          this.finishBattle(battle);
        }
      } else if (battle.paused) {
        shown = 0;
      } else {
        shown = this.tempo.advance(elapsed);
        this.unusedSeconds += shown;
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

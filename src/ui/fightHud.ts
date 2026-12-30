// The controls and displays during a fight.

import {
  armorOf,
  canEvade,
  canFire,
  canRush,
  canSteam,
  canUse,
  canVent,
  chargeRate,
  flightTime,
  isOnline,
  isOffBalance,
  legsOf,
  rules,
  rushHeat,
  shotHeat,
  stolenSlot,
  type Fight,
  type Fighter,
  type FightEvent,
  type Side,
  type Target,
  type Threat,
  type Weapon,
} from "../rules/fight.ts";
import {
  isFresh,
  failingAt,
  isFailing,
  isWorking,
  kindNames,
  modelOf,
  partCondition,
  type Part,
  type PartKind,
} from "../rules/parts.ts";
import { findBoard } from "../rules/boards.ts";
import { trickNotice } from "../rules/tricks.ts";
import type { Point } from "../scene/stage.ts";
import { Bar, h, setText, svg } from "./dom.ts";

export interface HudActions {
  shoot(target: Target): void;
  select(weapon: Weapon): void;
  evade(): void;
  vent(): void;
  openSwap(): void;
  pause(): void;
}

/** Where things in the scene are on the screen. */
export interface View {
  screenPosition(side: Side, target: Target): Point;
  enemyMuzzle(weapon: Weapon): Point;
}

type Zone = "cool" | "slow" | "burn" | "shutdown";

function heatZone(heat: number): Zone {
  if (heat >= rules.maxHeat) {
    return "shutdown";
  }
  if (heat > rules.overheatAt) {
    return "burn";
  }
  return heat > rules.hotAt ? "slow" : "cool";
}

const zoneWarnings: Record<Zone, string> = {
  cool: "",
  slow: "Runs hot",
  burn: "Burns you",
  shutdown: "Shuts down",
};

/** What the player gets for tearing off each kind of component. */
const tearLabels: Record<PartKind, string> = {
  weapon: "Take it",
  generator: "Recharge",
  radiator: "Cool off",
  legs: "Trip it",
  sensors: "Blind it",
  module: "Patch up",
};

function heatText(fighter: Fighter): string {
  if (fighter.shutdown) {
    return "Shut down";
  }
  if (fighter.ventLeft > 0) {
    return "Venting";
  }
  return { cool: "Heat", slow: "Slowed", burn: "Burning", shutdown: "Shut down" }[heatZone(fighter.heat)];
}

interface GaugeShape {
  height: number;
  /** Paths from the outer edge, where the value is zero, to the center. */
  si: string;
  heat: string;
  /** Lines across the heat bar, where it gets worse. */
  marks: string;
}

// Both shapes are 360 wide and have bars of the same length and thickness, so
// that the two robots are easy to compare.
const straight: GaugeShape = {
  height: 14,
  si: "M8 7H172",
  heat: "M352 7H188",
  marks: "M270 0V14M221 0V14",
};
const curved: GaugeShape = {
  height: 46,
  si: "M8 40Q90 12 172 10",
  heat: "M352 40Q270 12 188 10",
  marks: "M271 9V27M221 3V21",
};

/** SI and heat for one robot, side by side. */
class Gauges {
  readonly root: HTMLElement;
  private readonly si: SVGPathElement;
  private readonly heat: SVGPathElement;
  private readonly preview: SVGPathElement;
  private readonly siText = h("span");
  private readonly shieldText = h("span", { class: "shield" });
  private readonly heatText = h("span");

  constructor(shape: GaugeShape, name: string) {
    // With this path length, the length of a dash is a percentage.
    const fill = (type: string, d: string) => svg("path", { class: type, d, pathLength: 100 });
    this.si = fill("si-fill", shape.si);
    this.heat = fill("heat-fill", shape.heat);
    this.preview = fill("preview", shape.heat);
    this.root = h(
      "div",
      { class: `gauges ${name}` },
      svg(
        "svg",
        { viewBox: `0 0 360 ${shape.height}`, "aria-hidden": "true" },
        svg("path", { class: "track", d: shape.si + shape.heat }),
        this.si,
        this.preview,
        this.heat,
        svg("path", { class: "marks", d: shape.marks }),
      ),
      h("div", { class: "readings" }, h("div", { class: "si-text" }, this.siText, this.shieldText), this.heatText),
    );
  }

  update(fighter: Fighter, previewHeat: number | null): void {
    const show = (path: SVGPathElement, share: number) => {
      const percent = Math.max(0, Math.min(100, share * 100));
      path.style.strokeDasharray = `${percent.toFixed(1)} 200`;
      // Some browsers draw a dot for a dash without length.
      path.style.visibility = percent > 0 ? "" : "hidden";
    };
    const failing = fighter.lastStand;
    const share = failing === null ? fighter.si / fighter.maxSi : failing / rules.lastStandSeconds;
    show(this.si, share);
    show(this.heat, fighter.heat / rules.maxHeat);
    show(this.preview, (previewHeat ?? 0) / rules.maxHeat);
    this.root.classList.toggle("low", failing !== null || share <= failingAt);
    this.root.dataset.zone = fighter.shutdown ? "shutdown" : heatZone(fighter.heat);
    this.preview.dataset.zone = heatZone(previewHeat ?? 0);
    setText(this.siText, failing === null ? `SI ${Math.ceil(fighter.si)}` : "Failing");
    setText(this.shieldText, fighter.shield > 0 ? ` +${Math.ceil(fighter.shield)}` : "");
    setText(this.heatText, heatText(fighter));
  }
}

/** A button for one thing that the player can shoot at, or tear off. */
class TargetButton {
  readonly root: HTMLButtonElement;
  readonly part: Part | null;
  private readonly durability = new Bar("durability");
  private readonly charge = new Bar("face");
  private readonly weapon: Weapon | undefined;
  private readonly name: HTMLElement;
  private readonly offer: HTMLElement;
  private readonly guard = h("span", { class: "guard", label: "Guarded" });

  constructor(part: Part | null, enemy: Fighter, onClick: () => void) {
    this.part = part;
    this.weapon = enemy.weapons.find((w) => part !== null && w.part === part);
    this.name = h("span", { class: "name" }, part === null ? "Frame" : modelOf(part).shortName);
    this.offer = h(
      "span",
      { class: "offer" },
      part === null ? "Finish it" : tearLabels[modelOf(part).kind],
    );
    this.root = h(
      "button",
      { class: "target", onclick: onClick },
      this.charge.root,
      this.name,
      this.durability.root,
      this.guard,
      this.offer,
    );
    if (part !== null) {
      const model = modelOf(part);
      this.root.setAttribute("aria-label", `${model.name}, ${kindNames[model.kind]}`);
    }
    this.charge.set(0);
  }

  update(fight: Fight, armed: boolean): void {
    const { part, weapon } = this;
    const { enemy } = fight;
    const taken = part !== null && !enemy.parts.includes(part);
    const working = part === null || (isWorking(part) && !taken);
    const tearable = fight.canTear(part ?? "frame");
    const overloaded =
      fight.trick?.id === "overload" && part !== null && modelOf(part).kind === "generator" && working;
    this.root.disabled = !working || fight.isDown || !(armed || tearable);
    this.root.classList.toggle("overloaded", overloaded);
    this.root.classList.toggle("locked", working && weapon?.aim?.locked === true);
    this.root.classList.toggle("stolen", working && part !== null && part === fight.stolen);
    if (part !== null) {
      setText(this.offer, overloaded ? "Throw it" : tearLabels[modelOf(part).kind]);
      setText(this.name, taken ? "Taken" : modelOf(part).shortName);
    }
    this.root.classList.toggle("tearable", tearable);
    const guarded = working && !tearable && !isOffBalance(enemy) && fight.isGuarded(part ?? "frame");
    this.root.classList.toggle("guarded", guarded);
    this.durability.set(part === null ? enemy.si / enemy.maxSi : partCondition(part));
    if (part === null) {
      this.root.classList.toggle("exposed", isOffBalance(enemy) && fight.winner === null);
      return;
    }
    this.root.classList.toggle("loose", fight.isLoose(part));
    this.root.classList.toggle("lost", !working);
    this.root.classList.toggle("offline", working && !isOnline(enemy, part));
    this.root.classList.toggle("aiming", working && weapon !== undefined && weapon.aim !== null);
    if (weapon !== undefined) {
      this.charge.set(working ? weapon.charge : 0);
    }
  }
}

/**
 * Arranges the targets like a body.  Each kind of component is always in the
 * same place, so that the player can learn it.
 */
function placeTargets(targets: TargetButton[]): void {
  for (const { part, root } of targets) {
    const kind = part === null ? "frame" : modelOf(part).kind;
    const slot = part?.slot ?? 0;
    root.dataset.place = kind !== "weapon" ? kind : slot === stolenSlot ? "module" : `weapon${slot + 1}`;
  }
}

/** How long a held weapon lasts. */
function shotsText({ shotsLeft }: Weapon): string {
  if (shotsLeft === undefined) {
    return "";
  }
  return shotsLeft === 1 ? "Last shot" : `${shotsLeft} shots`;
}

class WeaponButton {
  readonly root: HTMLButtonElement;
  readonly weapon: Weapon;
  private readonly charge = new Bar("face");
  private readonly durability = new Bar("durability");
  private readonly status = h("span", { class: "status" });

  constructor(weapon: Weapon, onClick: () => void) {
    this.weapon = weapon;
    this.root = h(
      "button",
      { class: "plate", onclick: onClick },
      this.charge.root,
      h(
        "span",
        { class: "name" },
        weapon.model.shortName,
        weapon.part !== null && isFresh(weapon.part) && h("span", { class: "fresh", label: "Fresh" }, "★"),
      ),
      this.status,
      this.durability.root,
    );
    // The fist cannot be damaged, but its text lines up with the others.
    this.durability.root.classList.toggle("none", weapon.part === null);
  }

  update(fighter: Fighter, selected: boolean): void {
    const { weapon } = this;
    const ready = canFire(fighter, weapon);
    const rushable = canRush(fighter, weapon);
    const cost = shotHeat(fighter, weapon) + (rushable ? rushHeat(fighter, weapon) : 0);
    const zone = heatZone(fighter.lastStand === null ? fighter.heat + cost : 0);
    this.root.disabled = !ready && !rushable;
    this.root.classList.toggle("ready", ready);
    this.root.classList.toggle("rushable", rushable);
    this.root.classList.toggle("held", weapon.shotsLeft !== undefined);
    this.root.classList.toggle("selected", selected);
    this.root.classList.toggle("lost", weapon.part !== null && !isWorking(weapon.part));
    this.root.dataset.zone = ready || rushable ? zone : "cool";
    this.root.setAttribute("aria-pressed", String(selected));
    this.charge.set(weapon.charge);
    if (weapon.part !== null) {
      this.durability.set(partCondition(weapon.part));
      this.root.classList.toggle("failing", isFailing(weapon.part));
    }
    let status = "Charging";
    if (!canUse(fighter, weapon)) {
      status = weapon.part !== null && isWorking(weapon.part) ? "Offline" : "Destroyed";
    } else if (ready) {
      status = zoneWarnings[zone] || shotsText(weapon) || "Ready";
    } else if (rushable) {
      status = zoneWarnings[zone] || "Rush";
    } else if (chargeRate(fighter) === 0) {
      status = "On hold";
    } else if (weapon.charge >= 1) {
      status = shotsText(weapon) || "Ready";
    }
    setText(this.status, status);
  }
}

class ActionButton {
  readonly root: HTMLButtonElement;
  private readonly bar = new Bar("cooldown");
  private readonly text: HTMLElement;

  constructor(name: string, onClick: () => void) {
    this.text = h("span", {}, name);
    this.root = h("button", { class: `wing ${name.toLowerCase()}`, onclick: onClick }, this.text, this.bar.root);
  }

  update(text: string, usable: boolean, progress: number, urgent = false): void {
    setText(this.text, text);
    this.root.disabled = !usable;
    this.root.classList.toggle("urgent", urgent && usable);
    this.bar.set(progress);
  }
}

export class FightHud {
  readonly root: HTMLElement;
  private readonly fight: Fight;
  private readonly actions: HudActions;
  private readonly view: View;
  private readonly hints: boolean;
  private readonly enemyGauges = new Gauges(straight, "enemy");
  private readonly playerGauges = new Gauges(curved, "player");
  private readonly armor = h("span", { class: "armor" });
  private readonly aimLine = svg("path", { class: "aim-line" });
  /** Closes on the place that will be hit, and touches the fixed ring when an evade is perfect. */
  private readonly ring = svg("circle", { class: "threat-ring" });
  private readonly ringMark = svg("circle", { class: "threat-mark" });
  /** Shown in place of the rings if evading does not help. */
  private readonly lock = svg("rect", { class: "threat-lock" });
  private readonly notice = h("div", { class: "notice" });
  private readonly noticeText = h("span");
  private readonly noticeBar = new Bar("aim");
  private readonly targetGrid = h("div", { class: "targets" });
  private readonly partRow = h("div", { class: "own-parts" });
  private readonly weaponRow = h("div", { class: "plates" });
  private readonly floats = h("div", { class: "floats" });
  private recentFloats: { x: number; y: number; time: number; isWord: boolean }[] = [];
  private readonly evade: ActionButton;
  private readonly vent: ActionButton;
  private readonly swap: ActionButton;
  private targets: TargetButton[] = [];
  private weapons: WeaponButton[] = [];
  private ownParts: { part: Part; bar: Bar; root: HTMLElement }[] = [];
  private storm = 0;
  /** How long the enemy is off balance this time, in all. */
  private offBalanceTotal = 0;
  private lastFloat = { text: "", time: 0 };

  /** With `hints`, it says how to answer a trick. */
  constructor(fight: Fight, actions: HudActions, view: View, hints: boolean) {
    this.fight = fight;
    this.hints = hints;
    this.actions = actions;
    this.view = view;
    this.notice.append(this.noticeText, this.noticeBar.root);
    this.evade = new ActionButton("Evade", actions.evade);
    this.vent = new ActionButton("Vent", actions.vent);
    this.swap = new ActionButton("Swap", actions.openSwap);
    this.root = h(
      "div",
      { class: "visor fight-hud" },
      svg("svg", { class: "lines", "aria-hidden": "true" }, this.aimLine, this.ringMark, this.ring, this.lock),
      h(
        "div",
        { class: "visor-top" },
        h(
          "div",
          { class: "row" },
          h("h2", {}, fight.enemy.name),
          this.armor,
          h("button", { class: "corner", onclick: actions.pause }, "Pause"),
        ),
        this.enemyGauges.root,
      ),
      h("div", { class: "gap" }),
      h(
        "div",
        { class: "visor-bottom" },
        this.notice,
        this.targetGrid,
        this.playerGauges.root,
        this.partRow,
        this.weaponRow,
        h("div", { class: "wings" }, this.evade.root, this.swap.root, this.vent.root),
      ),
      this.floats,
    );
    this.rebuild();
  }

  /** Creates the buttons, at the start and after a part of the enemy was swapped. */
  private rebuild(): void {
    this.targets = [null, ...this.fight.enemy.parts].map((part) => this.createTarget(part));
    this.arrangeTargets();
    this.rebuildOwn();
  }

  private createTarget(part: Part | null): TargetButton {
    return new TargetButton(part, this.fight.enemy, () => this.actions.shoot(part ?? "frame"));
  }

  private arrangeTargets(): void {
    placeTargets(this.targets);
    this.targetGrid.replaceChildren(...this.targets.map((t) => t.root));
  }

  /** Creates the buttons for the player's own components again. */
  private rebuildOwn(): void {
    const { player } = this.fight;
    this.weapons = player.weapons.map(
      (weapon) => new WeaponButton(weapon, () => this.actions.select(weapon)),
    );
    this.weaponRow.replaceChildren(...this.weapons.map((w) => w.root));
    this.ownParts = player.parts
      .filter((part) => modelOf(part).kind !== "weapon")
      .map((part) => {
        const bar = new Bar("durability");
        const root = h("div", { class: "own-part" }, h("span", {}, modelOf(part).shortName), bar.root);
        return { part, bar, root };
      });
    this.partRow.replaceChildren(...this.ownParts.map((p) => p.root));
  }

  /** Updates everything.  The scene must be up to date, for the aiming line. */
  update(selected: Weapon | null, seconds: number): void {
    const { player, enemy, winner } = this.fight;
    this.enemyGauges.update(enemy, null);
    this.playerGauges.update(
      player,
      selected === null || player.lastStand !== null ? null : player.heat + shotHeat(player, selected),
    );
    const armor = armorOf(enemy);
    setText(this.armor, armor > 0 ? `Armor ${armor}` : "");
    for (const target of this.targets) {
      target.update(this.fight, selected !== null);
    }
    this.targetGrid.classList.toggle("armed", selected !== null);
    for (const button of this.weapons) {
      button.update(player, button.weapon === selected);
    }
    for (const { part, bar, root } of this.ownParts) {
      bar.set(partCondition(part));
      root.classList.toggle("failing", isFailing(part));
      root.classList.toggle("lost", !isWorking(part));
      root.classList.toggle("offline", isWorking(part) && !isOnline(player, part));
    }

    const next = enemy.weapons
      .filter((w) => w.aim !== null)
      .sort((a, b) => a.aim!.secondsLeft - b.aim!.secondsLeft)[0];
    const aim = winner === null ? (next?.aim ?? null) : null;
    this.storm = Math.max(0, this.storm - seconds);
    const offBalance = winner === null && enemy.offBalanceLeft > 0;
    this.offBalanceTotal = offBalance ? Math.max(this.offBalanceTotal, enemy.offBalanceLeft) : 0;
    const failing = winner === null ? player.lastStand : null;
    const trick = winner === null ? trickNotice(this.fight, this.hints) : null;
    const timer = this.fight.trick ?? aim;
    this.notice.classList.toggle(
      "visible",
      winner === null && (aim !== null || trick !== null || offBalance || failing !== null || this.storm > 0),
    );
    this.notice.classList.toggle("off-balance", offBalance && failing === null);
    this.notice.classList.toggle("trick", trick !== null && failing === null);
    this.notice.classList.toggle("storm", trick === null && aim === null && !offBalance && failing === null);
    if (failing !== null) {
      setText(this.noticeText, "Your frame is failing.  Finish the enemy now");
      this.noticeBar.set(failing / rules.lastStandSeconds);
    } else if (trick !== null) {
      setText(this.noticeText, trick);
      this.noticeBar.set(timer === null ? 0 : 1 - timer.secondsLeft / timer.totalSeconds);
    } else if (next !== undefined && aim !== null) {
      const at = aim.target === "frame" ? "frame" : modelOf(aim.target).shortName.toLowerCase();
      setText(this.noticeText, `${next.model.shortName} is aiming at your ${at}`);
      this.noticeBar.set(1 - aim.secondsLeft / aim.totalSeconds);
    } else if (offBalance) {
      setText(this.noticeText, "Enemy is off balance");
      this.noticeBar.set(enemy.offBalanceLeft / this.offBalanceTotal);
    } else if (this.storm > 0) {
      const target = player.heat >= enemy.heat ? "you" : enemy.name;
      setText(this.noticeText, `Lightning will strike ${target}`);
      this.noticeBar.set(1 - this.storm / 3);
    }
    let line = "";
    if (next !== undefined && aim !== null) {
      // It arrives together with the shot.
      const flight = flightTime(next.model);
      const progress = 1 - (aim.secondsLeft + flight) / (aim.totalSeconds + flight);
      const from = this.view.enemyMuzzle(next);
      const to = this.view.screenPosition("player", aim.target);
      const x = from.x + (to.x - from.x) * progress;
      const y = from.y + (to.y - from.y) * progress;
      line = `M${from.x.toFixed(1)} ${from.y.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    this.aimLine.setAttribute("d", line);

    const legs = legsOf(player);
    const threat = winner === null ? this.fight.threat() : null;
    const perfectAt = player.perfectSeconds ?? rules.perfectSeconds;
    const locked = threat !== null && !threat.evadable;
    const ready = winner === null && canEvade(player) && !locked;
    const perfect = threat !== null && threat.first <= perfectAt;
    this.showRing(threat, perfectAt);
    this.evade.root.classList.toggle("perfect", ready && perfect);
    this.evade.update(
      legs === undefined ? "No legs" : locked ? "No use" : ready && perfect ? "Now" : "Evade",
      ready,
      legs === undefined ? 0 : 1 - player.evadeCooldown / legs.evadeCooldown,
      threat !== null && this.fight.isSafeToEvade(threat),
    );
    this.vent.update(
      canSteam(player) ? "Steam" : "Vent",
      winner === null && canVent(player) && player.heat > 8,
      1 - player.ventCooldown / rules.ventCooldown,
      player.heat > 70,
    );
    const { swap } = player;
    this.swap.update(
      swap === null ? "Swap" : "Swapping",
      winner === null && swap === null && player.spares.some(isWorking),
      swap === null ? 0 : 1 - swap.secondsLeft / rules.swapSeconds,
    );
  }

  private showRing(threat: Threat | null, perfectAt: number): void {
    // Once the player is evading it, there is nothing left to do.
    const visible =
      threat !== null && threat.evadable && this.fight.player.evadeLeft < threat.last;
    this.lock.style.visibility = threat !== null && !threat.evadable ? "visible" : "hidden";
    if (threat !== null && !threat.evadable) {
      const at = this.view.screenPosition("player", threat.target);
      const half = 16 + 30 * Math.min(1.2, Math.max(0, threat.first));
      this.lock.setAttribute("x", (at.x - half).toFixed(1));
      this.lock.setAttribute("y", (at.y - half).toFixed(1));
      this.lock.setAttribute("width", (half * 2).toFixed(1));
      this.lock.setAttribute("height", (half * 2).toFixed(1));
    }
    for (const circle of [this.ring, this.ringMark]) {
      circle.style.visibility = visible ? "visible" : "hidden";
    }
    if (!visible) {
      return;
    }
    const at = this.view.screenPosition("player", threat.target);
    const radius = (seconds: number) => 14 + 40 * Math.min(1.2, Math.max(0, seconds));
    for (const circle of [this.ring, this.ringMark]) {
      circle.setAttribute("cx", at.x.toFixed(1));
      circle.setAttribute("cy", at.y.toFixed(1));
    }
    this.ring.setAttribute("r", radius(threat.first).toFixed(1));
    this.ringMark.setAttribute("r", radius(perfectAt).toFixed(1));
    this.ring.classList.toggle("perfect", threat.first <= perfectAt);
  }

  /** Clears the way for the end of the fight. */
  end(): void {
    this.root.classList.add("over");
  }

  /** Shows a short text that rises from a point on the screen. */
  float(at: Point, text: string, kind: string): void {
    // A burst that misses only needs to say so once.
    const now = performance.now();
    if (text === this.lastFloat.text && kind === "miss" && now - this.lastFloat.time < 400) {
      return;
    }
    this.lastFloat = { text, time: now };
    const node = h("div", { class: `float ${kind}` }, text);
    const margin = Math.max(40, text.length * 6);
    const x = Math.max(margin, Math.min(innerWidth - margin, at.x + (Math.random() - 0.5) * 36));
    let y = at.y + (Math.random() - 0.5) * 16;
    // Words must stay readable, so a text goes below another one that just appeared.
    const isWord = /[a-z]/i.test(text);
    this.recentFloats = this.recentFloats.filter((other) => now - other.time < 500);
    for (const other of [...this.recentFloats].sort((a, b) => a.y - b.y)) {
      if ((isWord || other.isWord) && Math.abs(other.x - x) < 110 && Math.abs(other.y - y) < 24) {
        y = other.y + 24;
      }
    }
    this.recentFloats.push({ x, y, time: now, isWord });
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    this.floats.append(node);
    setTimeout(() => node.remove(), 1000);
  }

  handle(event: FightEvent): void {
    const locate = (side: Side, target: Target) => this.view.screenPosition(side, target);
    switch (event.type) {
      case "hit": {
        const side = event.side === "player" ? "enemy" : "player";
        const at = locate(side, event.target);
        const damage = event.target === "frame" ? event.siDamage : event.partDamage;
        if (event.shieldDamage > 0) {
          this.float(at, `${Math.round(event.shieldDamage)}`, "shielded");
        }
        if (damage > 0) {
          const kind = event.critical ? "critical" : event.guarded || event.blocked ? "blocked" : side;
          const single = event.weapon.shots === 1;
          const note = event.critical ? "!" : event.guarded && single ? " guarded" : event.blocked ? " armor" : "";
          this.float(at, `${Math.max(1, Math.round(damage))}${note}`, kind);
        }
        if (side === "player" && damage > 8) {
          this.root.classList.remove("hurt");
          void this.root.offsetWidth; // Restarts the animation.
          this.root.classList.add("hurt");
        }
        break;
      }
      case "missed": {
        const side = event.side === "player" ? "enemy" : "player";
        const text = { evaded: "Evaded!", dodged: "Dodged", aim: "Missed" }[event.reason];
        if (event.reason === "evaded" && side === "player" && this.fight.player.evadeAge <= (this.fight.player.perfectSeconds ?? rules.perfectSeconds)) {
          break; // It says "Perfect!" instead.
        }
        this.float(locate(side, event.target), text, event.reason === "evaded" ? "good" : "miss");
        break;
      }
      case "interrupted":
        this.float(locate(event.side, event.weapon.part ?? "frame"), "Interrupted!", event.side === "enemy" ? "good" : "bad");
        break;
      case "destroyed":
        this.float(
          locate(event.side, event.part),
          `${modelOf(event.part).shortName} destroyed`,
          event.side === "enemy" ? "good" : "bad",
        );
        break;
      case "shutdown":
        this.float(locate(event.side, "frame"), "Shutdown!", event.side === "enemy" ? "good" : "bad");
        break;
      case "shieldDown":
        this.float(locate(event.side, "frame"), "Shield down", event.side === "enemy" ? "good" : "bad");
        break;
      case "lightning":
        this.float(locate(event.side, "frame"), `${Math.round(event.damage)}`, "critical");
        break;
      case "lightningWarning":
        this.storm = event.seconds;
        break;
      case "board":
        this.float(locate(event.side, "frame"), findBoard(event.board).name, "board");
        if (event.damage > 0) {
          this.float(locate(event.side, "frame"), `${Math.round(event.damage)}`, "enemy");
        }
        break;
      case "perfect":
        this.float(locate(event.side, "frame"), "Perfect!", "critical");
        break;
      case "offBalance":
        this.float(locate(event.side, "frame"), event.cause === "fall" ? "It fell!" : "Off balance!", "good");
        break;
      case "torn": {
        const name = modelOf(event.part).shortName;
        this.rebuildOwn();
        this.float(
          locate(event.side, "frame"),
          event.fate === "fitted" ? `${name} fitted!` : event.fate === "held" ? `${name} in hand!` : `${name} torn off!`,
          "critical",
        );
        break;
      }
      case "stolen":
        // Its button takes the place of a module, which this enemy does not have.
        this.targets = this.targets.filter((target) => target.part !== event.part);
        this.targets.push(this.createTarget(event.part));
        this.arrangeTargets();
        this.rebuildOwn();
        this.float(locate("player", "frame"), `${modelOf(event.part).shortName} stolen!`, "bad");
        break;
      case "thrown":
        this.float(locate(event.side, "frame"), `${Math.round(event.damage)}!`, "critical");
        break;
      case "choked":
        this.float(locate(event.side, "frame"), "It choked!", "good");
        break;
      case "caught":
        this.float(locate(event.side, "frame"), "Caught it!", "good");
        break;
      case "rose":
        this.float(locate(event.side, "frame"), "It got up!", "bad");
        break;
      case "emptied":
        this.rebuildOwn();
        break;
      case "lastStand":
        this.float(locate(event.side, "frame"), "Last chance!", "bad");
        break;
      case "survived":
        this.float(locate(event.side, "frame"), "Still standing!", "good");
        break;
      case "steam":
        this.float(locate(event.side, "frame"), "Steam!", "good");
        break;
      case "swapped":
        if (event.side === "player") {
          this.rebuildOwn();
        } else {
          this.rebuild();
        }
        this.float(locate(event.side, event.swap.incoming), `${modelOf(event.swap.incoming).shortName} online`, event.side === "player" ? "good" : "bad");
        break;
      default:
        break;
    }
  }
}

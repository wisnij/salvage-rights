// The controls and displays during a fight.

import {
  armorOf,
  canEvade,
  canFire,
  canUse,
  canVent,
  chargeRate,
  isOnline,
  legsOf,
  rules,
  shotHeat,
  type Fight,
  type Fighter,
  type FightEvent,
  type Side,
  type Target,
  type Weapon,
} from "../rules/fight.ts";
import { failingAt, isFailing, isWorking, kindNames, modelOf, partCondition, type Part } from "../rules/parts.ts";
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
    const share = fighter.si / fighter.maxSi;
    show(this.si, share);
    show(this.heat, fighter.heat / rules.maxHeat);
    show(this.preview, (previewHeat ?? 0) / rules.maxHeat);
    this.root.classList.toggle("low", share <= failingAt);
    this.root.dataset.zone = fighter.shutdown ? "shutdown" : heatZone(fighter.heat);
    this.preview.dataset.zone = heatZone(previewHeat ?? 0);
    setText(this.siText, `SI ${Math.ceil(fighter.si)}`);
    setText(this.shieldText, fighter.shield > 0 ? ` +${Math.ceil(fighter.shield)}` : "");
    setText(this.heatText, heatText(fighter));
  }
}

/** A button for one thing that the player can shoot at. */
class TargetButton {
  readonly root: HTMLButtonElement;
  readonly part: Part | null;
  private readonly durability = new Bar("durability");
  private readonly charge = new Bar("face");
  private readonly weapon: Weapon | undefined;

  constructor(part: Part | null, enemy: Fighter, onClick: () => void) {
    this.part = part;
    this.weapon = enemy.weapons.find((w) => part !== null && w.part === part);
    this.root = h(
      "button",
      { class: "target", onclick: onClick },
      this.charge.root,
      h("span", { class: "name" }, part === null ? "Frame" : modelOf(part).shortName),
      this.durability.root,
    );
    if (part !== null) {
      const model = modelOf(part);
      this.root.setAttribute("aria-label", `${model.name}, ${kindNames[model.kind]}`);
    }
    this.charge.set(0);
  }

  update(enemy: Fighter, armed: boolean): void {
    const { part, weapon } = this;
    const working = part === null || isWorking(part);
    this.root.disabled = !armed || !working;
    this.durability.set(part === null ? enemy.si / enemy.maxSi : partCondition(part));
    if (part === null) {
      return;
    }
    this.root.classList.toggle("lost", !working);
    this.root.classList.toggle("offline", working && !isOnline(enemy, part));
    this.root.classList.toggle("aiming", weapon !== undefined && weapon.aim !== null);
    if (weapon !== undefined) {
      this.charge.set(weapon.charge);
    }
  }
}

/**
 * Arranges the targets like a body.  Each kind of component is always in the
 * same place, so that the player can learn it.
 */
function placeTargets(targets: TargetButton[]): void {
  let weapons = 0;
  for (const { part, root } of targets) {
    const kind = part === null ? "frame" : modelOf(part).kind;
    root.dataset.place = kind === "weapon" ? `weapon${(weapons += 1)}` : kind;
  }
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
      h("span", { class: "name" }, weapon.model.shortName),
      this.status,
      this.durability.root,
    );
    // The fist cannot be damaged, but its text lines up with the others.
    this.durability.root.classList.toggle("none", weapon.part === null);
  }

  update(fighter: Fighter, selected: boolean): void {
    const { weapon } = this;
    const ready = canFire(fighter, weapon);
    const zone = heatZone(fighter.heat + shotHeat(fighter, weapon));
    this.root.disabled = !ready;
    this.root.classList.toggle("ready", ready);
    this.root.classList.toggle("selected", selected);
    this.root.classList.toggle("lost", weapon.part !== null && !isWorking(weapon.part));
    this.root.dataset.zone = ready ? zone : "cool";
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
      status = zoneWarnings[zone] || "Ready";
    } else if (chargeRate(fighter) === 0) {
      status = "On hold";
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
  private readonly enemyGauges = new Gauges(straight, "enemy");
  private readonly playerGauges = new Gauges(curved, "player");
  private readonly armor = h("span", { class: "armor" });
  private readonly aimLine = svg("path", { class: "aim-line" });
  private readonly notice = h("div", { class: "notice" });
  private readonly noticeText = h("span");
  private readonly noticeBar = new Bar("aim");
  private readonly targetGrid = h("div", { class: "targets" });
  private readonly partRow = h("div", { class: "own-parts" });
  private readonly weaponRow = h("div", { class: "plates" });
  private readonly floats = h("div", { class: "floats" });
  private readonly evade: ActionButton;
  private readonly vent: ActionButton;
  private readonly swap: ActionButton;
  private targets: TargetButton[] = [];
  private weapons: WeaponButton[] = [];
  private ownParts: { part: Part; bar: Bar; root: HTMLElement }[] = [];
  private storm = 0;
  private lastFloat = { text: "", time: 0 };

  constructor(fight: Fight, actions: HudActions, view: View) {
    this.fight = fight;
    this.actions = actions;
    this.view = view;
    this.notice.append(this.noticeText, this.noticeBar.root);
    this.evade = new ActionButton("Evade", actions.evade);
    this.vent = new ActionButton("Vent", actions.vent);
    this.swap = new ActionButton("Swap", actions.openSwap);
    this.root = h(
      "div",
      { class: "visor fight-hud" },
      svg("svg", { class: "lines", "aria-hidden": "true" }, this.aimLine),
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

  /** Recreates the buttons after a part has been swapped. */
  private rebuild(): void {
    const { player, enemy } = this.fight;
    this.targets = [null, ...enemy.parts].map(
      (part) => new TargetButton(part, enemy, () => this.actions.shoot(part ?? "frame")),
    );
    placeTargets(this.targets);
    this.targetGrid.replaceChildren(...this.targets.map((t) => t.root));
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
      selected === null ? null : player.heat + shotHeat(player, selected),
    );
    const armor = armorOf(enemy);
    setText(this.armor, armor > 0 ? `Armor ${armor}` : "");
    for (const target of this.targets) {
      target.update(enemy, selected !== null);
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
    this.notice.classList.toggle("visible", winner === null && (aim !== null || this.storm > 0));
    this.notice.classList.toggle("storm", aim === null);
    let line = "";
    if (next !== undefined && aim !== null) {
      const at = aim.target === "frame" ? "frame" : modelOf(aim.target).shortName.toLowerCase();
      const progress = 1 - aim.secondsLeft / aim.totalSeconds;
      setText(this.noticeText, `${next.model.shortName} is aiming at your ${at}`);
      this.noticeBar.set(progress);
      const from = this.view.enemyMuzzle(next);
      const to = this.view.screenPosition("player", aim.target);
      const x = from.x + (to.x - from.x) * progress;
      const y = from.y + (to.y - from.y) * progress;
      line = `M${from.x.toFixed(1)} ${from.y.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
    } else if (this.storm > 0) {
      const target = player.heat >= enemy.heat ? "you" : enemy.name;
      setText(this.noticeText, `Lightning will strike ${target}`);
      this.noticeBar.set(1 - this.storm / 3);
    }
    this.aimLine.setAttribute("d", line);

    const legs = legsOf(player);
    this.evade.update(
      legs === undefined ? "No legs" : "Evade",
      winner === null && canEvade(player),
      legs === undefined ? 0 : 1 - player.evadeCooldown / legs.evadeCooldown,
      aim !== null && aim.secondsLeft < 0.55,
    );
    this.vent.update(
      "Vent",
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

  /** Shows a short text that rises from a point on the screen. */
  float(at: Point, text: string, kind: string): void {
    // A burst that misses only needs to say so once.
    const now = performance.now();
    if (text === this.lastFloat.text && kind === "miss" && now - this.lastFloat.time < 400) {
      return;
    }
    this.lastFloat = { text, time: now };
    const node = h("div", { class: `float ${kind}` }, text);
    node.style.left = `${Math.max(40, Math.min(innerWidth - 40, at.x + (Math.random() - 0.5) * 36))}px`;
    node.style.top = `${at.y + (Math.random() - 0.5) * 16}px`;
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
          const kind = event.critical ? "critical" : event.blocked ? "blocked" : side;
          const note = event.critical ? "!" : event.blocked ? " armor" : "";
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
      case "swapped":
        this.rebuild();
        this.float(locate(event.side, event.swap.incoming), `${modelOf(event.swap.incoming).shortName} online`, event.side === "player" ? "good" : "bad");
        break;
      default:
        break;
    }
  }
}

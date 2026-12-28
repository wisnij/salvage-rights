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
import { isFailing, isWorking, kindNames, modelOf, partCondition, type Part } from "../rules/parts.ts";
import { Bar, h, setText } from "./dom.ts";

export interface HudActions {
  shoot(target: Target): void;
  select(weapon: Weapon): void;
  evade(): void;
  vent(): void;
  openSwap(): void;
  pause(): void;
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

/** SI, shield, and heat for one robot. */
class Vitals {
  readonly root: HTMLElement;
  private readonly si = new Bar("si");
  private readonly lag = h("div", { class: "lag" });
  private readonly shield = h("div", { class: "shield-fill" });
  private readonly siText = h("span", { class: "value" });
  private readonly heat = new Bar("heat");
  private readonly preview = h("div", { class: "preview" });
  private readonly heatText = h("span", { class: "value" });
  private lagged = 1;

  constructor(label: string) {
    this.si.root.prepend(this.lag);
    this.si.root.append(this.shield);
    this.heat.root.prepend(this.preview);
    for (const at of [rules.hotAt, rules.overheatAt]) {
      const mark = h("div", { class: "mark" });
      mark.style.left = `${at}%`;
      this.heat.root.append(mark);
    }
    this.root = h(
      "div",
      { class: "vitals" },
      h("div", {}, h("div", { class: "label" }, label, this.siText), this.si.root),
      h("div", {}, h("div", { class: "label" }, "Heat", this.heatText), this.heat.root),
    );
  }

  update(fighter: Fighter, previewHeat: number | null): void {
    const fraction = fighter.si / fighter.maxSi;
    this.lagged = Math.max(fraction, this.lagged - 0.006);
    this.si.set(fraction);
    this.lag.style.transform = `scaleX(${this.lagged.toFixed(3)})`;
    this.shield.style.transform = `scaleX(${Math.min(1, fighter.shield / fighter.maxSi).toFixed(3)})`;
    setText(this.siText, `${Math.ceil(fighter.si)}`);

    this.heat.set(fighter.heat / rules.maxHeat);
    const zone = heatZone(fighter.heat);
    this.heat.root.dataset.zone = fighter.shutdown ? "shutdown" : zone;
    let text = "";
    if (fighter.shutdown) {
      text = "Shut down";
    } else if (fighter.ventLeft > 0) {
      text = "Venting";
    } else if (zone === "burn") {
      text = "Burning";
    } else if (zone === "slow") {
      text = "Slowed";
    }
    setText(this.heatText, text);
    const reach = previewHeat === null ? 0 : Math.min(1, previewHeat / rules.maxHeat);
    this.preview.style.transform = `scaleX(${reach.toFixed(3)})`;
    this.preview.dataset.zone = previewHeat === null ? "cool" : heatZone(previewHeat);
  }
}

/** A button for one thing that the player can shoot at. */
class TargetButton {
  readonly root: HTMLButtonElement;
  private readonly durability: Bar | null = null;
  private readonly charge: Bar | null = null;
  private readonly part: Part | null;
  private readonly weapon: Weapon | undefined;

  constructor(part: Part | null, enemy: Fighter, onClick: () => void) {
    this.part = part;
    this.weapon = enemy.weapons.find((w) => part !== null && w.part === part);
    this.root = h("button", { class: "target", onclick: onClick });
    if (part === null) {
      this.root.append(h("span", { class: "name" }, "Frame"));
      this.root.classList.add("frame");
      return;
    }
    const model = modelOf(part);
    this.durability = new Bar("durability");
    this.root.append(h("span", { class: "name" }, model.shortName), this.durability.root);
    this.root.setAttribute("aria-label", `${model.name}, ${kindNames[model.kind]}`);
    if (this.weapon !== undefined) {
      this.charge = new Bar("charge");
      this.root.append(this.charge.root);
    } else {
      this.root.append(h("span", { class: "kind" }, kindNames[model.kind]));
    }
  }

  update(enemy: Fighter, armed: boolean): void {
    const { part, weapon } = this;
    const working = part === null || isWorking(part);
    this.root.disabled = !armed || !working;
    if (part === null) {
      return;
    }
    this.root.classList.toggle("lost", !working);
    this.root.classList.toggle("offline", working && !isOnline(enemy, part));
    this.root.classList.toggle("aiming", weapon !== undefined && weapon.aim !== null);
    this.durability?.set(partCondition(part));
    if (weapon !== undefined) {
      this.charge?.set(weapon.charge);
    }
  }
}

class WeaponButton {
  readonly root: HTMLButtonElement;
  readonly weapon: Weapon;
  private readonly charge = new Bar("charge");
  private readonly durability = new Bar("durability");
  private readonly status = h("span", { class: "status" });

  constructor(weapon: Weapon, onClick: () => void) {
    this.weapon = weapon;
    this.root = h(
      "button",
      { class: "weapon", onclick: onClick },
      h("span", { class: "name" }, weapon.model.shortName),
      this.charge.root,
      this.status,
    );
    this.root.dataset.type = weapon.model.damageType;
    if (weapon.part !== null) {
      this.root.append(this.durability.root);
    }
  }

  update(fighter: Fighter, selected: boolean): void {
    const { weapon } = this;
    const ready = canFire(fighter, weapon);
    const zone = heatZone(fighter.heat + shotHeat(fighter, weapon));
    this.root.disabled = !ready;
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
    this.text = h("span", { class: "name" }, name);
    this.root = h("button", { class: "action", onclick: onClick }, this.text, this.bar.root);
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
  readonly top: HTMLElement;
  readonly bottom: HTMLElement;
  private readonly fight: Fight;
  private readonly actions: HudActions;
  private readonly enemyVitals: Vitals;
  private readonly playerVitals = new Vitals("Your SI");
  private readonly armor = h("span", { class: "armor" });
  private readonly intent = h("div", { class: "intent" });
  private readonly intentText = h("span");
  private readonly intentBar = new Bar("aim");
  private readonly targetGrid = h("div", { class: "targets" });
  private readonly partRow = h("div", { class: "own-parts" });
  private readonly weaponRow = h("div", { class: "weapons" });
  private readonly floats = h("div", { class: "floats" });
  private readonly evade: ActionButton;
  private readonly vent: ActionButton;
  private readonly swap: ActionButton;
  private targets: TargetButton[] = [];
  private weapons: WeaponButton[] = [];
  private ownParts: { part: Part; bar: Bar; root: HTMLElement }[] = [];
  private storm = 0;
  private lastFloat = { text: "", time: 0 };

  constructor(fight: Fight, actions: HudActions) {
    this.fight = fight;
    this.actions = actions;
    this.enemyVitals = new Vitals("SI");
    this.intent.append(this.intentText, this.intentBar.root);
    this.evade = new ActionButton("Evade", actions.evade);
    this.vent = new ActionButton("Vent", actions.vent);
    this.swap = new ActionButton("Swap", actions.openSwap);
    this.top = h(
      "div",
      { class: "panel enemy-panel" },
      h(
        "div",
        { class: "row" },
        h("h2", {}, fight.enemy.name),
        this.armor,
        h("button", { class: "small", onclick: actions.pause }, "Pause"),
      ),
      this.enemyVitals.root,
    );
    this.bottom = h(
      "div",
      { class: "panel player-panel" },
      this.targetGrid,
      this.playerVitals.root,
      this.partRow,
      this.weaponRow,
      h("div", { class: "actions" }, this.evade.root, this.vent.root, this.swap.root),
    );
    this.root = h(
      "div",
      { class: "fight-hud" },
      this.top,
      this.intent,
      h("div", { class: "gap" }),
      this.bottom,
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

  update(selected: Weapon | null, seconds: number): void {
    const { player, enemy, winner } = this.fight;
    this.enemyVitals.update(enemy, null);
    this.playerVitals.update(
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
    const aim = next?.aim ?? null;
    this.storm = Math.max(0, this.storm - seconds);
    this.intent.classList.toggle("visible", winner === null && (aim !== null || this.storm > 0));
    this.intent.classList.toggle("storm", aim === null);
    if (next !== undefined && aim !== null) {
      const at = aim.target === "frame" ? "frame" : modelOf(aim.target).shortName.toLowerCase();
      setText(this.intentText, `${next.model.shortName} is aiming at your ${at}`);
      this.intentBar.set(1 - aim.secondsLeft / aim.totalSeconds);
    } else if (this.storm > 0) {
      const target = player.heat >= enemy.heat ? "you" : enemy.name;
      setText(this.intentText, `Lightning will strike ${target}`);
      this.intentBar.set(1 - this.storm / 3);
    }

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
      swap === null ? 1 : 1 - swap.secondsLeft / rules.swapSeconds,
    );
  }

  /** Shows a short text that rises from a point on the screen. */
  float(at: { x: number; y: number }, text: string, kind: string): void {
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

  handle(event: FightEvent, locate: (side: Side, target: Target) => { x: number; y: number }): void {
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

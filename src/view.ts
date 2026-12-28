// Draws a fight.  Elements are created once per fight and then updated, so that
// a tap is never lost because its button was replaced.

import {
  isCharged,
  isTooHotToFire,
  isWeaponWorking,
  isWorking,
  rules,
  type Component,
  type Fight,
  type Robot,
  type ShotResult,
  type Side,
  type Target,
  type Weapon,
} from "./fight.ts";

export interface ViewActions {
  selectWeapon(weapon: Weapon): void;
  shootAt(target: Target): void;
  pause(): void;
}

const logLength = 3;
const struckMilliseconds = 350;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function button(
  className: string,
  text: string,
  onClick: () => void,
): HTMLButtonElement {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

/** Avoids needless DOM changes, because views update on every frame. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

class Meter {
  readonly root = element("div");
  private readonly value = element("span", "meter-value");
  private readonly track = element("div", "track");
  private readonly fill = element("div", "fill");

  constructor(label: string, color: string, className = "") {
    this.root.className = className;
    const labelRow = element("div", "meter-label");
    labelRow.append(element("span", "part-name", label), this.value);
    this.fill.style.setProperty("--color", `var(--${color})`);
    this.track.append(this.fill);
    this.root.append(labelRow, this.track);
  }

  /** Marks a point on the bar, from 0 (left) to 1 (right). */
  addMark(position: number): void {
    const mark = element("div", "mark");
    mark.style.left = `${position * 100}%`;
    this.track.append(mark);
  }

  set(value: number, max: number, text = `${Math.ceil(value)}`): void {
    this.fill.style.transform = `scaleX(${value / max})`;
    setText(this.value, text);
  }
}

function weaponStatus(robot: Robot, weapon: Weapon): string {
  if (!isWeaponWorking(weapon)) {
    return "Disabled";
  }
  if (!isCharged(weapon)) {
    return "Charging";
  }
  return isTooHotToFire(robot, weapon) ? "Too hot" : "Ready";
}

class ComponentView {
  readonly root: HTMLElement;
  private readonly durability: Meter;
  private readonly charge: Meter | null = null;
  private readonly weapon: Weapon | undefined;
  private readonly component: Component;

  constructor(root: HTMLElement, component: Component, robot: Robot) {
    this.root = root;
    this.component = component;
    this.durability = new Meter(component.spec.name, "durability");
    root.append(this.durability.root);
    this.weapon = robot.weapons.find((w) => w.component === component);
    if (this.weapon !== undefined) {
      this.charge = new Meter("Charge", "charge", "status");
      root.append(this.charge.root);
    }
  }

  update(): void {
    this.root.classList.toggle("lost", !isWorking(this.component));
    this.durability.set(
      this.component.durability,
      this.component.spec.durability,
    );
    if (this.weapon !== undefined) {
      this.charge?.set(this.weapon.charge, 1, "");
    }
  }
}

class WeaponButton {
  readonly root: HTMLButtonElement;
  private readonly charge: Meter;
  private readonly durability: Meter | null = null;
  private readonly status = element("div", "status");
  private readonly weapon: Weapon;

  constructor(weapon: Weapon, onClick: () => void) {
    this.weapon = weapon;
    this.root = button("part weapon", "", onClick);
    this.charge = new Meter(weapon.name, "charge", "weapon-charge");
    this.root.append(this.charge.root, this.status);
    if (weapon.component !== null) {
      this.durability = new Meter("Durability", "durability", "status");
      this.root.append(this.durability.root);
    }
  }

  update(robot: Robot, selected: boolean): void {
    const { component, charge } = this.weapon;
    const status = weaponStatus(robot, this.weapon);
    this.root.disabled = status !== "Ready";
    this.root.classList.toggle("selected", selected);
    this.root.classList.toggle("lost", status === "Disabled");
    this.root.setAttribute("aria-pressed", String(selected));
    this.charge.set(charge, 1, `+${this.weapon.stats.heat}`);
    setText(this.status, selected ? "Selected" : status);
    if (component !== null) {
      this.durability?.set(component.durability, component.spec.durability);
    }
  }
}

class Vitals {
  readonly root = element("div", "vitals large");
  private readonly si: Meter;
  private readonly heat = new Meter("Heat", "heat");

  constructor(siLabel: string) {
    this.si = new Meter(siLabel, "si");
    this.heat.addMark(rules.hotAt / rules.maxHeat);
    this.heat.addMark(rules.overheatAt / rules.maxHeat);
    this.root.append(this.si.root, this.heat.root);
  }

  update(robot: Robot): void {
    this.si.set(robot.si, robot.maxSi);
    let text = `${Math.round(robot.heat)}`;
    if (robot.heat > rules.overheatAt) {
      text += " Damage!";
    } else if (robot.heat > rules.hotAt) {
      text += " Slowed";
    }
    this.heat.set(robot.heat, rules.maxHeat, text);
  }
}

export class FightView {
  private readonly fight: Fight;
  private readonly enemyPanel = element("section", "robot enemy");
  private readonly playerPanel = element("section", "robot player");
  private readonly enemyVitals = new Vitals("Integrity");
  private readonly playerVitals = new Vitals("Your integrity");
  private readonly frameButton: HTMLButtonElement;
  private readonly targets = new Map<Component, HTMLButtonElement>();
  private readonly componentViews = new Map<Component, ComponentView>();
  private readonly weaponButtons = new Map<Weapon, WeaponButton>();
  private readonly log = element("ol", "log");

  constructor(root: HTMLElement, fight: Fight, actions: ViewActions) {
    this.fight = fight;
    const { player, enemy } = fight;

    const enemyHeader = element("div", "robot-header");
    enemyHeader.append(
      element("h2", "", enemy.name),
      button("pause", "Pause", () => actions.pause()),
    );
    const targetGrid = element("div", "grid");
    this.frameButton = button("part frame", "Frame", () =>
      actions.shootAt("frame"),
    );
    targetGrid.append(this.frameButton);
    for (const component of enemy.components) {
      const target = button("part", "", () => actions.shootAt(component));
      this.targets.set(component, target);
      this.componentViews.set(
        component,
        new ComponentView(target, component, enemy),
      );
      targetGrid.append(target);
    }
    this.enemyPanel.append(enemyHeader, this.enemyVitals.root, targetGrid);

    const componentGrid = element("div", "grid components");
    for (const component of player.components) {
      if (component.spec.kind !== "weapon") {
        const part = element("div", "part");
        this.componentViews.set(
          component,
          new ComponentView(part, component, player),
        );
        componentGrid.append(part);
      }
    }
    const weaponGrid = element("div", "grid");
    for (const weapon of player.weapons) {
      const weaponButton = new WeaponButton(weapon, () =>
        actions.selectWeapon(weapon),
      );
      this.weaponButtons.set(weapon, weaponButton);
      weaponGrid.append(weaponButton.root);
    }
    this.playerPanel.append(
      this.playerVitals.root,
      componentGrid,
      weaponGrid,
    );

    root.replaceChildren(this.enemyPanel, this.log, this.playerPanel);
  }

  update(selected: Weapon | null): void {
    const { player, enemy } = this.fight;
    this.enemyVitals.update(enemy);
    this.playerVitals.update(player);
    for (const view of this.componentViews.values()) {
      view.update();
    }
    for (const [weapon, view] of this.weaponButtons) {
      view.update(player, weapon === selected);
    }
    this.enemyPanel.classList.toggle("targetable", selected !== null);
    this.frameButton.disabled = selected === null;
    for (const [component, target] of this.targets) {
      target.disabled = selected === null || !isWorking(component);
    }
  }

  showShot(side: Side, weapon: Weapon, result: ShotResult): void {
    this.addToLog(describeShot(this.fight, side, weapon, result));
    const struck = this.elementFor(side, result.hit);
    if (struck !== null) {
      struck.classList.remove("struck");
      void struck.offsetWidth; // Restarts the animation.
      struck.classList.add("struck");
      setTimeout(() => struck.classList.remove("struck"), struckMilliseconds);
    }
  }

  private elementFor(side: Side, hit: Target | null): HTMLElement | null {
    if (hit === null) {
      return null;
    }
    if (hit === "frame") {
      return side === "player" ? this.frameButton : this.playerVitals.root;
    }
    for (const [weapon, view] of this.weaponButtons) {
      if (weapon.component === hit) {
        return view.root;
      }
    }
    return this.componentViews.get(hit)?.root ?? null;
  }

  private addToLog(text: string): void {
    this.log.append(element("li", "", text));
    while (this.log.children.length > logLength) {
      this.log.firstElementChild?.remove();
    }
  }
}

function describeShot(
  fight: Fight,
  side: Side,
  weapon: Weapon,
  result: ShotResult,
): string {
  const byPlayer = side === "player";
  const shot = `${byPlayer ? "Your" : `${fight.enemy.name}'s`} ${weapon.name.toLowerCase()}`;
  const owner = byPlayer ? "the" : "your";
  if (result.dodged) {
    return `${shot} missed: ${byPlayer ? `${fight.enemy.name} dodged` : "you dodged"}.`;
  }
  if (result.hit === null) {
    return `${shot} missed ${owner} components.`;
  }
  if (result.hit === "frame") {
    const verb = result.strayed ? "strayed and hit" : "hit";
    return `${shot} ${verb} ${owner} frame for ${result.siDamage}.`;
  }
  const part = result.hit.spec.name.toLowerCase();
  return result.disabled
    ? `${shot} disabled ${owner} ${part}!`
    : `${shot} hit ${owner} ${part} for ${result.componentDamage}.`;
}

// Where the player deals with salvage, repairs, and upgrades.

import {
  failingAt,
  kindNames,
  modelOf,
  partCondition,
  powerSupply,
  powerUsed,
  type Part,
  type PartKind,
} from "../rules/parts.ts";
import {
  breakDown,
  buyPartRepair,
  buyRepair,
  buyUpgrade,
  equip,
  maxSi,
  needsPartRepair,
  partsOfKind,
  partRepairPrice,
  planEquip,
  repairPrice,
  scrapValue,
  slotsFor,
  spareSlots,
  stow,
  upgradePrice,
  upgrades,
  type Run,
} from "../rules/run.ts";
import { facts } from "./describe.ts";
import { Bar, h } from "./dom.ts";

const kinds: PartKind[] = ["weapon", "generator", "radiator", "legs", "sensors", "module"];

export interface WorkshopActions {
  /** Called after every change, to save and to update the robot. */
  changed(sound: "part" | "repair"): void;
  leave(): void;
}

export class Workshop {
  readonly root = h("div", { class: "screen workshop" });
  private readonly run: Run;
  private readonly actions: WorkshopActions;
  private tab: "parts" | "upgrades" = "parts";
  private open: Part | null;
  private message = "";
  private readonly list = h("div", { class: "scroll" });

  constructor(run: Run, actions: WorkshopActions) {
    this.run = run;
    this.actions = actions;
    this.open = run.salvage[0] ?? null;
    this.draw();
  }

  /** Runs an action that may return a reason that it failed. */
  private attempt(action: () => string | null | boolean, sound: "part" | "repair" = "part"): void {
    const result = action();
    this.message = typeof result === "string" ? `${result}.` : "";
    if (typeof result !== "string" && result !== false) {
      this.open = null;
      this.actions.changed(sound);
    }
    this.draw();
  }

  private draw(): void {
    const { run } = this;
    const scroll = this.list.scrollTop;
    const si = new Bar("si");
    si.set(run.si / maxSi(run));
    si.root.classList.toggle("low", run.si / maxSi(run) <= failingAt);
    const repair = repairPrice(run, maxSi(run));
    const tabButton = (tab: "parts" | "upgrades", text: string) => {
      const button = h(
        "button",
        {
          class: this.tab === tab ? "tab current" : "tab",
          onclick: () => {
            this.tab = tab;
            this.message = "";
            this.draw();
            this.list.scrollTop = 0;
          },
        },
        text,
      );
      button.setAttribute("aria-pressed", String(this.tab === tab));
      return button;
    };

    this.list.replaceChildren(...(this.tab === "parts" ? this.partSections() : this.upgradeList()));
    this.root.replaceChildren(
      h("div", { class: "gap" }),
      h(
        "div",
        { class: "sheet" },
        h(
          "div",
          { class: "row" },
          h("h2", {}, "Workshop"),
          h("span", { class: "scrap" }, `${run.scrap} scrap`),
        ),
        h(
          "div",
          { class: "row repair" },
          h("div", { class: "grow" }, h("div", { class: "label" }, "Structural integrity (SI)", h("span", { class: "value" }, `${Math.ceil(run.si)}/${maxSi(run)}`)), si.root),
          h(
            "button",
            {
              class: "small",
              disabled: repair === 0,
              onclick: () =>
                this.attempt(() => {
                  buyRepair(run, maxSi(run));
                  return null;
                }, "repair"),
            },
            repair === 0 ? "Repair" : `Repair for ${repair}`,
          ),
        ),
        h(
          "div",
          { class: "tabs" },
          tabButton("parts", `Parts, ${powerUsed(run.parts)}/${powerSupply(run.parts)} power`),
          tabButton("upgrades", "Frame upgrades"),
        ),
        this.message !== "" && h("p", { class: "message" }, this.message),
        this.list,
        h(
          "button",
          { class: "primary", onclick: this.actions.leave },
          run.salvage.length > 0
            ? `Scrap the rest for ${run.salvage.reduce((sum, part) => sum + scrapValue(part), 0)}, and go`
            : "Move on",
        ),
      ),
    );
    this.list.scrollTop = scroll;
  }

  private partSections(): HTMLElement[] {
    const { run } = this;
    const sections: HTMLElement[] = [];
    if (run.salvage.length > 0) {
      sections.push(h("h3", {}, "Salvage"), ...run.salvage.map((part) => this.partRow(part, "salvage")));
    }
    sections.push(h("h3", {}, "Equipped"));
    for (const kind of kinds) {
      const parts = partsOfKind(run, kind);
      for (let slot = 0; slot < slotsFor(run, kind); slot++) {
        const part = parts.find((p) => p.slot === slot);
        sections.push(
          part === undefined
            ? h("div", { class: "empty" }, `Empty ${kindNames[kind].toLowerCase()} slot`)
            : this.partRow(part, "equipped"),
        );
      }
    }
    sections.push(
      h("h3", {}, `Spares, ${run.spares.length} of ${spareSlots(run)}`),
      ...run.spares.map((part) => this.partRow(part, "spare")),
    );
    return sections;
  }

  private partRow(part: Part, place: "salvage" | "equipped" | "spare"): HTMLElement {
    const model = modelOf(part);
    const bar = new Bar("durability");
    bar.set(partCondition(part));
    const open = this.open === part;
    const tag = part.patched && h("span", { class: "tag" }, "Patched");
    return h(
      "div",
      { class: `part ${open ? "open" : ""} ${place}` },
      h(
        "button",
        {
          class: "part-top",
          onclick: () => {
            this.open = open ? null : part;
            this.message = "";
            this.draw();
          },
        },
        h("span", { class: `swatch ${part.origin}` }),
        h("span", { class: "part-name" }, model.name),
        tag,
        h("span", { class: "part-kind" }, kindNames[model.kind]),
        bar.root,
      ),
      open && this.partDetails(part, place),
    );
  }

  private partDetails(part: Part, place: "salvage" | "equipped" | "spare"): HTMLElement {
    const { run } = this;
    const model = modelOf(part);
    const buttons: HTMLElement[] = [];
    const add = (text: string, action: () => string | null | boolean, strong = false) =>
      buttons.push(h("button", { class: strong ? "small strong" : "small", onclick: () => this.attempt(action) }, text));

    if (place !== "equipped") {
      const current = partsOfKind(run, model.kind);
      if (current.length < slotsFor(run, model.kind)) {
        add("Equip", () => equip(run, part, null), typeof planEquip(run, part, null) !== "string");
      }
      for (const old of current) {
        add(
          `Replace ${modelOf(old).shortName}`,
          () => equip(run, part, old),
          typeof planEquip(run, part, old) !== "string",
        );
      }
    }
    if (place !== "spare") {
      add("Keep as spare", () => stow(run, part));
    }
    if (needsPartRepair(part)) {
      const price = partRepairPrice(part);
      if (price <= run.scrap) {
        add(`Repair once, for ${price}`, () => buyPartRepair(run, part));
      } else {
        buttons.push(h("button", { class: "small", disabled: true }, `Repair needs ${price} scrap`));
      }
    }
    add(`Scrap for ${scrapValue(part)}`, () => breakDown(run, part));
    return h(
      "div",
      { class: "details" },
      h("p", {}, model.blurb),
      h("div", { class: "chips" }, ...[`Durability ${part.durability} of ${model.durability}`, ...facts(model)].map((fact) => h("span", { class: "chip" }, fact))),
      h("div", { class: "buttons" }, ...buttons),
    );
  }

  private upgradeList(): HTMLElement[] {
    const { run } = this;
    return upgrades.map((upgrade) => {
      const price = upgradePrice(run, upgrade);
      const level = run.levels[upgrade.id];
      return h(
        "div",
        { class: "upgrade" },
        h(
          "div",
          { class: "grow" },
          h("strong", {}, upgrade.name),
          h("span", {}, upgrade.effect),
          h("span", { class: "level" }, `Level ${level} of ${upgrade.costs.length}`),
        ),
        h(
          "button",
          {
            class: "small strong",
            disabled: price === null || price > run.scrap,
            onclick: () => this.attempt(() => buyUpgrade(run, upgrade), "repair"),
          },
          price === null ? "Done" : `${price} scrap`,
        ),
      );
    });
  }
}

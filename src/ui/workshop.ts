// Where the player deals with salvage, repairs, and upgrades.

import { boardScrap, findBoard, partnerOf, type BoardId } from "../rules/boards.ts";
import {
  failingAt,
  isFresh,
  kindNames,
  modelOf,
  partCondition,
  powerSupply,
  powerUsed,
  type Part,
  type PartKind,
} from "../rules/parts.ts";
import {
  boardSlots,
  breakDown,
  buyPartRepair,
  buyRepair,
  buyUpgrade,
  equip,
  installBoard,
  maxSi,
  needsPartRepair,
  ownedBoards,
  partsOfKind,
  partRepairPrice,
  planEquip,
  repairPrice,
  scrapBoard,
  scrapValue,
  sparesUsed,
  slotsFor,
  spareSlots,
  stow,
  stowBoard,
  upgradePrice,
  upgrades,
  type Run,
} from "../rules/run.ts";
import { firstBoard } from "../story.ts";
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
  /** The component or control board whose buttons are shown. */
  private open: Part | BoardId | null;
  private message = "";
  private readonly list = h("div", { class: "scroll" });

  constructor(run: Run, actions: WorkshopActions) {
    this.run = run;
    this.actions = actions;
    // A new board comes first, so keep the salvage below it closed.
    this.open = run.newBoards.length > 0 ? null : (run.salvage[0] ?? null);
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
    // Boards that still fit are installed.
    const freeBoardSlots = Math.max(0, boardSlots(run) - run.boards.length);
    const extraBoards = Math.max(0, run.newBoards.length - freeBoardSlots);
    const leftover =
      extraBoards * boardScrap + run.salvage.reduce((sum, part) => sum + scrapValue(part), 0);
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
          leftover > 0 ? `Scrap the rest for ${leftover}, and go` : "Exit workshop",
        ),
      ),
    );
    this.list.scrollTop = scroll;
  }

  private partSections(): HTMLElement[] {
    const { run } = this;
    const sections: HTMLElement[] = [];
    if (run.newBoards.length > 0) {
      sections.push(
        h("h3", {}, run.newBoards.length === 1 ? "New control board" : "New control boards"),
        ...(run.boards.length + run.spareBoards.length === 0 ? [h("p", { class: "note" }, firstBoard)] : []),
        ...run.newBoards.map((id) => this.boardRow(id, "new")),
      );
    }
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
    if (ownedBoards(run).length > 0) {
      const empty = Math.max(0, boardSlots(run) - run.boards.length);
      sections.push(
        h("h3", {}, `Control boards, ${run.boards.length} of ${boardSlots(run)}`),
        ...run.boards.map((id) => this.boardRow(id, "installed")),
        ...Array.from({ length: empty }, () => h("div", { class: "empty" }, "Empty board slot")),
      );
    }
    sections.push(
      h("h3", {}, `Spares, ${sparesUsed(run)} of ${spareSlots(run)}`),
      ...run.spares.map((part) => this.partRow(part, "spare")),
      ...run.spareBoards.map((id) => this.boardRow(id, "spare")),
    );
    return sections;
  }

  /** A new board shows its buttons at once.  The others show them after a tap. */
  private boardRow(id: BoardId, place: "new" | "installed" | "spare"): HTMLElement {
    const { run } = this;
    const board = findBoard(id);
    const partner = partnerOf(id, ownedBoards(run));
    const open = place === "new" || this.open === id;
    const about = [
      h("span", { class: `chip-icon ${board.family}` }),
      h("span", { class: "part-name" }, board.name),
      h("span", { class: "part-kind" }, "Control board"),
      h("p", {}, board.effect),
    ];
    return h(
      "div",
      { class: `part board-card ${open && place !== "new" ? "open" : ""}` },
      place === "new"
        ? h("div", { class: "part-top" }, ...about)
        : h(
            "button",
            {
              class: "part-top",
              onclick: () => {
                this.open = open ? null : id;
                this.message = "";
                this.draw();
              },
            },
            ...about,
          ),
      open &&
        h(
          "div",
          { class: "details" },
          partner !== undefined && h("p", { class: "partner" }, `Goes with ${partner.name}.`),
          h("div", { class: "buttons" }, ...this.boardButtons(id, place)),
        ),
    );
  }

  private boardButtons(id: BoardId, place: "new" | "installed" | "spare"): HTMLElement[] {
    const { run } = this;
    const buttons: HTMLElement[] = [];
    const add = (text: string, action: () => string | null, strong = false) =>
      buttons.push(h("button", { class: strong ? "small strong" : "small", onclick: () => this.attempt(action) }, text));
    if (place !== "installed") {
      if (run.boards.length < boardSlots(run)) {
        add("Install", () => installBoard(run, id, null), true);
      } else {
        for (const old of run.boards) {
          add(`Replace ${findBoard(old).name}`, () => installBoard(run, id, old));
        }
      }
    }
    if (place !== "spare") {
      add("Keep as spare", () => stowBoard(run, id));
    }
    add(`Scrap for ${boardScrap}`, () => scrapBoard(run, id));
    return buttons;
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
        isFresh(part) && h("span", { class: "tag fresh" }, "★ Fresh"),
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
      isFresh(part) &&
        h(
          "p",
          { class: "partner" },
          part.fresh === 1
            ? "Fresh: it does 50% more damage in its next fight."
            : `Fresh: it does 50% more damage in its next ${part.fresh} fights.`,
        ),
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

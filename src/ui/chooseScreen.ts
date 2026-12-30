// The screen where the player chooses the next stop.

import { areaAt, stopsPerArea } from "../rules/areas.ts";
import { findBoard, partnerOf, type BoardId } from "../rules/boards.ts";
import { findDifficulty } from "../rules/difficulty.ts";
import { findEncounter } from "../rules/encounters.ts";
import { findEnemy } from "../rules/enemies.ts";
import { kindNames, modelOf, type Part } from "../rules/parts.ts";
import { maxSi, ownedBoards, reward, type Run, type StopOption } from "../rules/run.ts";
import type { Point } from "../scene/stage.ts";
import { h, svg } from "./dom.ts";

export interface ChooseActions {
  select(option: StopOption): void;
  start(option: StopOption): void;
  openWorkshop(): void;
  openMenu(): void;
}

/** How far a line goes straight out of its label, in pixels. */
const lineStart = 10;

/** A label with a line to the component of the enemy that it names. */
interface Callout {
  part: Part;
  root: HTMLElement;
  line: SVGPathElement;
  dot: SVGCircleElement;
  onRight: boolean;
}

function createCallout(part: Part): Callout {
  const { kind, shortName } = modelOf(part);
  return {
    part,
    root: h(
      "div",
      { class: `callout ${kind}` },
      h("span", {}, shortName),
      h("span", { class: "kind" }, kindNames[kind]),
    ),
    line: svg("path"),
    dot: svg("circle", { r: 3.5 }),
    onRight: false,
  };
}

function progress(run: Run): HTMLElement {
  const dots = Array.from({ length: stopsPerArea }, (_, i) =>
    h("span", {
      class: `dot ${i < run.stop ? "done" : i === run.stop ? "here" : ""} ${i === stopsPerArea - 1 ? "boss" : ""}`,
    }),
  );
  return h(
    "div",
    { class: "progress", label: `Stop ${run.stop + 1} of ${stopsPerArea}` },
    ...dots,
  );
}

/** What a board does, and whether the player has one that goes with it. */
function boardRow(run: Run, id: BoardId): HTMLElement {
  const board = findBoard(id);
  const partner = partnerOf(id, ownedBoards(run));
  return h(
    "p",
    { class: "board" },
    h("span", { class: `chip-icon ${board.family}` }),
    h("strong", {}, `${board.name}: `),
    board.effect,
    partner !== undefined && h("em", {}, `  Goes with ${partner.name}.`),
  );
}

function details(run: Run, option: StopOption | null): HTMLElement {
  if (option === null) {
    return h("div", { class: "stop-details" }, h("h3", {}, "Where next?"));
  }
  if (option.type !== "fight") {
    return h(
      "div",
      { class: "stop-details" },
      h("div", { class: "row" }, h("h3", {}, findEncounter(option.encounter).title), h("span", {}, "No fight")),
      h("p", {}, "Something else is out here."),
    );
  }
  const enemy = findEnemy(option.enemy);
  const rank = { normal: null, elite: "Dangerous", boss: "Boss" }[enemy.rank];
  return h(
    "div",
    { class: "stop-details" },
    h(
      "div",
      { class: "row" },
      h("h3", {}, enemy.name, rank !== null && h("span", { class: "rank" }, rank)),
      h("span", {}, `${option.si} SI, ${reward(run, enemy)} scrap`),
    ),
    h("p", {}, enemy.description),
    ...option.boards.map((id) => boardRow(run, id)),
    findDifficulty(run.difficulty).hints && h("p", { class: "hint" }, enemy.hint),
  );
}

function plate(option: StopOption, selected: boolean, onClick: () => void): HTMLButtonElement {
  const fight = option.type === "fight";
  const dangerous = fight && findEnemy(option.enemy).rank === "elite";
  const button = h(
    "button",
    { class: `plate ready ${selected ? "selected" : ""} ${dangerous ? "dangerous" : ""}`, onclick: onClick },
    h("div", { class: "bar face" }),
    h(
      "span",
      { class: fight ? "name" : "name long" },
      fight ? findEnemy(option.enemy).name : findEncounter(option.encounter).title,
    ),
    fight &&
      h(
        "span",
        { class: "status" },
        ...(option.boards.length === 0
          ? [`${option.si} SI`]
          : option.boards.map((id) => h("span", { class: "board-name" }, findBoard(id).name))),
      ),
  );
  button.setAttribute("aria-pressed", String(selected));
  return button;
}

export class ChooseScreen {
  readonly root: HTMLElement;
  private readonly locate: (part: Part) => Point;
  private readonly callouts: Callout[];
  private readonly left = h("div", { class: "callouts" });
  private readonly right = h("div", { class: "callouts right" });
  private arranged = false;

  constructor(run: Run, selected: StopOption | null, actions: ChooseActions, locate: (part: Part) => Point) {
    this.locate = locate;
    this.callouts = selected?.type === "fight" ? selected.parts.map(createCallout) : [];
    const area = areaAt(run.area);
    this.root = h(
      "div",
      { class: "visor choose" },
      svg(
        "svg",
        { class: "lines", "aria-hidden": "true" },
        ...this.callouts.flatMap(({ line, dot }) => [line, dot]),
      ),
      h(
        "div",
        { class: "visor-top" },
        h(
          "div",
          { class: "row" },
          h("h2", {}, area.name),
          h("button", { class: "corner", onclick: actions.openMenu }, "Menu"),
        ),
        progress(run),
        area.rule !== null && h("p", { class: "rule" }, area.rule),
      ),
      h("div", { class: "gap" }, this.left, this.right),
      h(
        "div",
        { class: "visor-bottom" },
        details(run, selected),
        // A boss has no alternative.
        run.options.length > 1 &&
          h(
            "div",
            { class: "plates" },
            ...run.options.map((option) => plate(option, option === selected, () => actions.select(option))),
          ),
        h(
          "div",
          { class: "wings pair" },
          h(
            "button",
            { class: "wing evade", onclick: actions.openWorkshop },
            h("span", {}, "Workshop"),
            h("span", { class: "status" }, `${Math.ceil(run.si)}/${maxSi(run)} SI`),
          ),
          h(
            "button",
            {
              class: selected === null ? "wing vent" : "wing vent urgent",
              disabled: selected === null,
              onclick: () => selected !== null && actions.start(selected),
            },
            h("span", {}, selected === null ? "Pick a stop" : selected.type === "fight" ? "Fight" : "Take a look"),
          ),
        ),
      ),
    );
  }

  /** Puts each label on the side of its component, in order of height, so that few lines cross. */
  private arrange(): void {
    const places = this.callouts
      .map((callout) => ({ callout, at: this.locate(callout.part) }))
      .sort((a, b) => a.at.x - b.at.x);
    const half = Math.ceil(places.length / 2);
    places.forEach(({ callout }, i) => (callout.onRight = i >= half));
    places.sort((a, b) => a.at.y - b.at.y);
    for (const { callout } of places) {
      (callout.onRight ? this.right : this.left).append(callout.root);
    }
    this.arranged = true;
  }

  /** Moves the lines with the enemy.  The scene must be up to date. */
  update(): void {
    if (!this.arranged) {
      this.arrange();
    }
    for (const { part, root, line, dot, onRight } of this.callouts) {
      const box = root.getBoundingClientRect();
      const x = onRight ? box.left : box.right;
      const y = box.top + box.height / 2;
      const to = this.locate(part);
      line.setAttribute("d", `M${x} ${y}h${onRight ? -lineStart : lineStart}L${to.x} ${to.y}`);
      dot.setAttribute("cx", `${to.x}`);
      dot.setAttribute("cy", `${to.y}`);
    }
  }
}

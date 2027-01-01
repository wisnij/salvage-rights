// The screens between fights, apart from the workshop.

import { areaAt } from "../rules/areas.ts";
import { findBoard } from "../rules/boards.ts";
import { difficulties, findDifficulty, type DifficultyId } from "../rules/difficulty.ts";
import { findEncounter, type Choice } from "../rules/encounters.ts";
import type { Run } from "../rules/run.ts";
import { finale, title } from "../story.ts";
import { releaseDate, version } from "../version.ts";
import { h } from "./dom.ts";

const repository = "https://github.com/wisnij/salvage-rights";

/** Text and choices at the bottom of the screen.  Only the content scrolls. */
function sheet(content: (Node | string | false)[], ...buttons: HTMLElement[]): HTMLElement {
  return h("div", { class: "sheet" }, h("div", { class: "sheet-body" }, ...content), ...buttons);
}

/** A button with a name and a short explanation. */
export function optionButton(
  name: string,
  effect: string | null,
  onClick: () => void,
  disabled = false,
): HTMLButtonElement {
  return h(
    "button",
    { class: "option", disabled, onclick: onClick },
    h("strong", {}, name),
    effect !== null && h("span", {}, effect),
  );
}

export function titleScreen(options: {
  canContinue: boolean;
  muted: boolean;
  onContinue: () => void;
  onNew: () => void;
  onSound: () => boolean;
  onAbout: () => void;
}): HTMLElement {
  const sound = h(
    "button",
    {
      class: "quiet",
      onclick() {
        sound.textContent = options.onSound() ? "Sound is off" : "Sound is on";
      },
    },
    options.muted ? "Sound is off" : "Sound is on",
  );
  return h(
    "div",
    { class: "screen title-screen" },
    h("h1", {}, title),
    h("div", { class: "gap" }),
    options.canContinue
      ? h(
          "div",
          { class: "wings pair" },
          h("button", { class: "wing evade", onclick: options.onNew }, "Start again"),
          h("button", { class: "wing vent urgent", onclick: options.onContinue }, "Continue"),
        )
      : h("button", { class: "primary", onclick: options.onNew }, "Start walking"),
    h("div", { class: "title-links" }, sound, h("button", { class: "quiet", onclick: options.onAbout }, "About")),
  );
}

export function difficultyScreen(
  onChoose: (difficulty: DifficultyId) => void,
  onBack: () => void,
): HTMLElement {
  return h(
    "div",
    { class: "screen story" },
    h("div", { class: "gap" }),
    sheet(
      [
        h("h2", {}, "How hard should it be?"),
        ...difficulties.map(({ id, name, description }) => optionButton(name, description, () => onChoose(id))),
      ],
      h("button", { class: "quiet", onclick: onBack }, "Back"),
    ),
  );
}

/** One or more pages of text.  Tapping moves to the next page. */
export function storyScreen(
  heading: string | null,
  pages: string[][],
  onDone: () => void,
  style = "",
): HTMLElement {
  let index = 0;
  const body = h("div", { class: "story-body" });
  const next = h("button", {
    class: "primary",
    onclick() {
      index += 1;
      if (index >= pages.length) {
        onDone();
      } else {
        show();
      }
    },
  });
  const show = (): void => {
    body.replaceChildren(...(pages[index] ?? []).map((text) => h("p", {}, text)));
    next.textContent = index < pages.length - 1 ? "Next" : "Go on";
  };
  show();
  return h(
    "div",
    { class: `screen story ${style}` },
    h("div", { class: "gap" }),
    sheet([heading !== null && h("h2", {}, heading), body], next),
  );
}

export function encounterScreen(id: string, run: Run, onChoose: (choice: Choice) => void): HTMLElement {
  const encounter = findEncounter(id);
  return h(
    "div",
    { class: "screen story" },
    h("div", { class: "gap" }),
    sheet([
      h("h2", {}, encounter.title),
      h("p", {}, encounter.text),
      ...encounter.choices.map((choice) =>
        optionButton(
          choice.label,
          choice.cost === undefined
            ? choice.effect
            : `${choice.effect}.  Costs ${choice.cost} of your ${run.scrap} scrap`,
          () => onChoose(choice),
          (choice.cost ?? 0) > run.scrap,
        ),
      ),
    ]),
  );
}

export function finaleScreen(onChoose: (ending: readonly string[]) => void): HTMLElement {
  return h(
    "div",
    { class: "screen story" },
    h("div", { class: "gap" }),
    sheet([
      h("h2", {}, finale.title),
      ...finale.text.map((text) => h("p", {}, text)),
      ...finale.choices.map((choice) => optionButton(choice.label, null, () => onChoose(choice.ending))),
    ]),
  );
}

export function endScreen(
  run: Run,
  won: boolean,
  text: string,
  onDone: () => void,
  onRetry?: () => void,
): HTMLElement {
  const minutes = Math.floor(run.stats.fightSeconds / 60);
  const seconds = Math.round(run.stats.fightSeconds % 60);
  const rows: [string, string][] = [
    ["Difficulty", findDifficulty(run.difficulty).name],
    ["Reached", won ? "Orbit, and past it" : areaAt(run.area).name],
    ["Machines defeated", `${run.stats.fightsWon}`],
    ["Perfect evades", `${run.stats.perfects}`],
    ["Parts torn off", `${run.stats.tears}`],
    ["Control boards", run.boards.map((id) => findBoard(id).name).join(", ") || "None"],
    ["Time in combat", `${minutes} min ${seconds} s`],
  ];
  return h(
    "div",
    { class: "screen story" },
    h("div", { class: "gap" }),
    sheet(
      [
        h("h2", {}, won ? "Departed" : "Your machine is lost"),
        h("p", {}, text),
        h("dl", {}, ...rows.flatMap(([name, value]) => [h("dt", {}, name), h("dd", {}, value)])),
      ],
      ...(onRetry === undefined
        ? [h("button", { class: "primary", onclick: onDone }, "The end")]
        : [
            h("button", { class: "primary", onclick: onRetry }, "Try again"),
            h("button", { class: "secondary", onclick: onDone }, "Back to title"),
          ]),
    ),
  );
}

/** A small window on top of everything else. */
export function dialog(heading: string, body: (Node | string)[], buttons: HTMLElement[]): HTMLElement {
  const root = h(
    "div",
    { class: "dialog" },
    h(
      "div",
      { class: "panel" },
      h(
        "div",
        { class: "panel-body" },
        h("h2", {}, heading),
        ...body.map((item) => (typeof item === "string" ? h("p", {}, item) : item)),
        ...buttons,
      ),
    ),
  );
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", heading);
  return root;
}

/**
 * Shows which version of the game this is, and where it comes from.  `onDebugLog` saves the
 * debug log, and is null if that is off.
 */
export function aboutDialog(onClose: () => void, onDebugLog: (() => void) | null): HTMLElement {
  // The links open a new tab, so that the game stays open.
  const link = (text: string, href: string): HTMLElement => {
    const a = h("a", { class: "secondary" }, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };
  return dialog(
    title,
    [`v${version}, released ${releaseDate}`],
    [
      link("Source code on GitHub", repository),
      link("Licenses", "licenses.txt"),
      ...(onDebugLog === null
        ? []
        : [h("button", { class: "secondary", onclick: onDebugLog }, "Save debug log")]),
      h("button", { class: "primary", onclick: onClose }, "Close"),
    ],
  );
}

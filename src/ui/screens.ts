// The screens between fights, apart from the workshop.

import { areaAt } from "../rules/areas.ts";
import { difficulties, findDifficulty, type DifficultyId } from "../rules/difficulty.ts";
import { findEncounter, type Choice } from "../rules/encounters.ts";
import type { Run } from "../rules/run.ts";
import { finale, title } from "../story.ts";
import { releaseDate, version } from "../version.ts";
import { h } from "./dom.ts";

const repository = "https://github.com/wisnij/salvage-rights";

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
    options.canContinue &&
      h("button", { class: "primary", onclick: options.onContinue }, "Continue"),
    h(
      "button",
      { class: options.canContinue ? "secondary" : "primary", onclick: options.onNew },
      options.canContinue ? "Start again" : "Start walking",
    ),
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
    h(
      "div",
      { class: "panel" },
      h("h2", {}, "How hard should it be?"),
      ...difficulties.map((difficulty) =>
        h(
          "button",
          { class: "option", onclick: () => onChoose(difficulty.id) },
          h("strong", {}, difficulty.name),
          h("span", {}, difficulty.description),
        ),
      ),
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
    h("div", { class: "panel" }, heading !== null && h("h2", {}, heading), body, next),
  );
}

export function encounterScreen(id: string, run: Run, onChoose: (choice: Choice) => void): HTMLElement {
  const encounter = findEncounter(id);
  return h(
    "div",
    { class: "screen story" },
    h("div", { class: "gap" }),
    h(
      "div",
      { class: "panel" },
      h("h2", {}, encounter.title),
      h("p", {}, encounter.text),
      ...encounter.choices.map((choice) =>
        h(
          "button",
          {
            class: "option",
            disabled: (choice.cost ?? 0) > run.scrap,
            onclick: () => onChoose(choice),
          },
          h("strong", {}, choice.label),
          h(
            "span",
            {},
            choice.cost === undefined
              ? choice.effect
              : `${choice.effect}.  Costs ${choice.cost} of your ${run.scrap} scrap`,
          ),
        ),
      ),
    ),
  );
}

export function finaleScreen(onChoose: (ending: readonly string[]) => void): HTMLElement {
  return h(
    "div",
    { class: "screen story" },
    h("div", { class: "gap" }),
    h(
      "div",
      { class: "panel" },
      h("h2", {}, finale.title),
      ...finale.text.map((text) => h("p", {}, text)),
      ...finale.choices.map((choice) =>
        h("button", { class: "option", onclick: () => onChoose(choice.ending) }, h("strong", {}, choice.label)),
      ),
    ),
  );
}

export function endScreen(run: Run, won: boolean, text: string, onDone: () => void): HTMLElement {
  const minutes = Math.floor(run.stats.fightSeconds / 60);
  const seconds = Math.round(run.stats.fightSeconds % 60);
  const rows: [string, string][] = [
    ["Difficulty", findDifficulty(run.difficulty).name],
    ["Reached", won ? "Orbit, and past it" : areaAt(run.area).name],
    ["Machines defeated", `${run.stats.fightsWon}`],
    ["Parts taken", `${run.stats.partsTaken}`],
    ["Scrap found", `${run.stats.scrapFound}`],
    ["Time in combat", `${minutes} min ${seconds} s`],
  ];
  return h(
    "div",
    { class: "screen story" },
    h("div", { class: "gap" }),
    h(
      "div",
      { class: "panel" },
      h("h2", {}, won ? "Departed" : "Your machine is lost"),
      h("p", {}, text),
      h("dl", {}, ...rows.flatMap(([name, value]) => [h("dt", {}, name), h("dd", {}, value)])),
      h("button", { class: "primary", onclick: onDone }, won ? "The end" : "Try again"),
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
      h("h2", {}, heading),
      ...body.map((item) => (typeof item === "string" ? h("p", {}, item) : item)),
      ...buttons,
    ),
  );
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", heading);
  return root;
}

/** Shows which version of the game this is, and where it comes from. */
export function aboutDialog(onClose: () => void): HTMLElement {
  // It opens a new tab, so that the game stays open.
  const source = h("a", { class: "secondary" }, "Source code on GitHub");
  source.href = repository;
  source.target = "_blank";
  source.rel = "noopener";
  return dialog(
    title,
    [`v${version}, released ${releaseDate}`],
    [source, h("button", { class: "primary", onclick: onClose }, "Close")],
  );
}

import { describe, expect, it } from "vitest";
import { findEncounter } from "../src/rules/encounters.ts";
import { startRun } from "../src/rules/run.ts";
import { defeatFor, defeats } from "../src/story.ts";

/** Every text that a run lost in this area can end with. */
function possibleDefeats(area: number): Set<string> {
  const rolls = Array.from({ length: 1000 }, (_, i) => i / 1000);
  return new Set(rolls.map((roll) => defeatFor(area, () => roll)));
}

describe("hints that the player is being helped", () => {
  it("are not in the defeat texts of the first area", () => {
    expect(possibleDefeats(0)).toEqual(new Set(defeats.plain));
  });

  it("can be in the defeat texts of later areas", () => {
    for (const area of [1, 2, 3]) {
      expect(possibleDefeats(area)).toEqual(new Set([...defeats.plain, ...defeats.spoiler]));
    }
  });

  it("are not in the sleeping machine event in the first area", () => {
    const texts = [0, 1].map((area) => {
      const run = startRun(() => 0.5);
      run.area = area;
      return findEncounter("sleeper").choices[0]!.apply(run, () => 0.5).text;
    });
    expect(texts[0]).toMatch("went out again");
    expect(texts[1]).toMatch("reach the next bolt");
  });
});

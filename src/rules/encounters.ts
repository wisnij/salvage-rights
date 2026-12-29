// Stops that are not fights.

import { areaAt, mayHintAtHelp } from "./areas.ts";
import type { Random } from "./fight.ts";
import { createPart, isWorking, modelOf, partCondition, partModels } from "./parts.ts";
import {
  buyRepair,
  gainScrap,
  heal,
  maxSi,
  type Run,
} from "./run.ts";

export interface Outcome {
  text: string;
  /** How many stops to move forward.  The default is one. */
  stops?: number;
}

export interface Choice {
  label: string;
  /** The likely effect, so that the player can weigh it. */
  effect: string;
  /** Scrap needed to choose this. */
  cost?: number;
  apply(run: Run, random: Random): Outcome;
}

export interface Encounter {
  id: string;
  /** Limits it to one area. */
  area?: number;
  title: string;
  text: string;
  choices: Choice[];
}

/** Damages the frame, but never ends the run. */
function hurt(run: Run, amount: number): void {
  run.si = Math.max(1, run.si - amount);
}

/** Adds a random part to the salvage, and returns its name. */
function findPart(run: Run, random: Random, minScrap: number, condition: number): string {
  const models = [...partModels.values()].filter((m) => m.scrap >= minScrap);
  const model = models[Math.floor(random() * models.length)] ?? models[0];
  if (model === undefined) {
    throw new Error("There are no parts to find");
  }
  run.salvage.push(createPart(model.id, condition, areaAt(run.area).origin));
  return model.name;
}

const leave: Choice = {
  label: "Walk on",
  effect: "Nothing happens",
  apply: () => ({ text: "You leave it as you found it." }),
};

export const encounters: Encounter[] = [
  {
    id: "lander",
    area: 0,
    title: "Your ship",
    text: "Half of it, anyway.  The other half is a long black line in the sand.  Something has already been here: the hatch bolts are stacked in a neat pile, sorted by size.",
    choices: [
      {
        label: "Cut into the engine bay",
        effect: "Find a good part, but take 12 damage",
        apply(run, random) {
          hurt(run, 12);
          const name = findPart(run, random, 12, 0.8);
          return {
            text: `The bay collapses on you, but you drag out something useful: ${name}.  The burn marks on the hull come from above.  Whatever shot you down was not on the ground.`,
          };
        },
      },
      {
        label: "Strip the cabin",
        effect: "Find 18 scrap",
        apply(run) {
          gainScrap(run, 18);
          return {
            text: "Seat frames, wiring, a kettle.  Your distress beacon is missing.  In its place is a printed receipt.",
          };
        },
      },
    ],
  },
  {
    id: "choir",
    area: 0,
    title: "A circle of robots",
    text: "Eleven dead robots sit in a circle around a radio.  Someone has cleaned the sand off them, recently.  The radio still has power.",
    choices: [
      {
        label: "Take the radio apart",
        effect: "Find 14 scrap",
        apply(run) {
          gainScrap(run, 14);
          return { text: "It stops hissing.  The desert is very quiet." };
        },
      },
      {
        label: "Listen",
        effect: "Rest, and recover 20 SI",
        apply(run) {
          heal(run, 20);
          return {
            text: "Under the static, a calm voice reads out arrival times.  Every flight is delayed.  You sit in the gap in the circle until your joints stop creaking.",
          };
        },
      },
    ],
  },
  {
    id: "mold",
    area: 1,
    title: "The empty mold",
    text: "A casting mold stands open on the line, still warm.  You step up to it.  It is exactly your size, down to the dent in your left shoulder.",
    choices: [
      {
        label: "Stand in it",
        effect: "Recover 35 SI",
        apply(run) {
          heal(run, 35);
          return {
            text: "The arms come down, gently, and fill your cracks with fresh metal.  A display lights up: REVISION ACCEPTED.",
          };
        },
      },
      {
        label: "Break it up",
        effect: "Find 26 scrap",
        apply(run) {
          gainScrap(run, 26);
          return {
            text: "Good steel.  Behind the mold is a rack with forty more, each a little different.  Yours is the newest.",
          };
        },
      },
    ],
  },
  {
    id: "drill",
    area: 1,
    title: "The slag tunnel",
    text: "A drainage tunnel runs under the furnaces and comes out near the main gate.  It would save you a fight.  It is also glowing.",
    choices: [
      {
        label: "Run through it",
        effect: "Skip the next stop, but take 24 damage",
        apply(run) {
          hurt(run, 24);
          return {
            text: "You come out smoking.  On the wall by the exit, someone has scratched a tally of machines that made it through.  There are two marks.",
            stops: 2,
          };
        },
      },
      leave,
    ],
  },
  {
    id: "causeway",
    area: 2,
    title: "The drowned causeway",
    text: "The road ahead is under water and the water is under several thousand volts.  A row of insulated crates sits just within jumping distance.",
    choices: [
      {
        label: "Jump across",
        effect: "Even chance: skip the next stop, or take 28 damage",
        apply(run, random) {
          if (random() < 0.5) {
            return {
              text: "Crate, crate, crate, road.  Halfway over, you notice that the crates have been spaced to match your stride.",
              stops: 2,
            };
          }
          hurt(run, 28);
          return {
            text: "The last crate rolls.  You wake up on the far side of a very long second, back where you started, still twitching.",
          };
        },
      },
      {
        label: "Salvage the crates",
        effect: "Find a good part",
        apply(run, random) {
          const name = findPart(run, random, 13, 1);
          return {
            text: `Inside the third crate, packed in clean foam: ${name}.  The label reads: FOR COLLECTION.`,
          };
        },
      },
    ],
  },
  {
    id: "lighthouse",
    area: 2,
    title: "The relay lighthouse",
    text: "A tower of dishes turns slowly in the rain.  All of them point straight up.  On the ground floor, a console shows a map of the sky, crowded with red dots in perfect orbits.",
    choices: [
      {
        label: "Watch the dots",
        effect: "Rest, and recover 30 SI",
        apply(run) {
          heal(run, 30);
          return {
            text: "One dot is marked with a time and a ship's name.  The ship is yours.  The time is when you were hit.  The dots are labeled PICKETS, and beside them: NOT MINE.",
          };
        },
      },
      {
        label: "Take the dish motors",
        effect: "Find 30 scrap",
        apply(run) {
          gainScrap(run, 30);
          return {
            text: "The tower stops turning.  After a moment, a small speaker by the door says, in a flat voice: that is all right.",
          };
        },
      },
    ],
  },
  {
    id: "lounge",
    area: 3,
    title: "The departure lounge",
    text: "Four hundred seats, all clean.  Four hundred cups of coffee, all fresh.  A robot with no weapons is replacing them, one at a time.  It has worn a groove in the floor.",
    choices: [
      {
        label: "Sit down",
        effect: "Recover 45 SI",
        apply(run) {
          heal(run, 45);
          return {
            text: "It brings you a cup.  You have nowhere to put it.  It waits until you pretend, and then it moves on, a little faster than before.",
          };
        },
      },
      {
        label: "Search the lost property",
        effect: "Find a very good part",
        apply(run, random) {
          const name = findPart(run, random, 16, 1);
          return {
            text: `Sixty-one years of umbrellas, and one ${name}, with today's date on the tag.`,
          };
        },
      },
    ],
  },
  {
    id: "bench",
    title: "A maintenance bench",
    text: "An automated repair bench, powered and stocked.  A sign says STAFF ONLY.  Someone has crossed out STAFF.",
    choices: [
      {
        label: "Repair your most damaged part",
        effect: "Free, even for a patched part, and does not use up its one repair",
        apply(run) {
          const worst = [...run.parts, ...run.spares]
            .filter((part) => isWorking(part) && part.durability < modelOf(part).durability)
            .sort((a, b) => partCondition(a) - partCondition(b))[0];
          if (worst === undefined) {
            return {
              text: "The bench looks you over, finds nothing to repair, and sounds almost disappointed.",
            };
          }
          worst.durability = modelOf(worst).durability;
          return { text: `The bench goes to work.  Your ${modelOf(worst).name} is as good as new.` };
        },
      },
      {
        label: "Weld the frame",
        effect: "Recover 30 SI",
        apply(run) {
          heal(run, 30);
          return { text: "The welds are better than yours." };
        },
      },
    ],
  },
  {
    id: "kiosk",
    title: "A vending kiosk",
    text: "It plays a jingle when you come near.  Most of the slots are empty.  The remaining stock is not food.",
    choices: [
      {
        label: "Buy the wrapped part",
        effect: "A random good part",
        cost: 20,
        apply(run, random) {
          const name = findPart(run, random, 13, 1);
          return { text: `It drops into the tray with a clang: ${name}.` };
        },
      },
      {
        label: "Shake it",
        effect: "Find 6 to 24 scrap, but it may shake back",
        apply(run, random) {
          const amount = 6 + Math.floor(random() * 19);
          gainScrap(run, amount);
          if (random() < 0.4) {
            hurt(run, 10);
            return {
              text: `You get ${amount} scrap.  You also get hit by the door, for 10 damage.  The jingle does not stop.`,
            };
          }
          return { text: `${amount} scrap falls out.  The jingle does not stop.` };
        },
      },
      leave,
    ],
  },
  {
    id: "sleeper",
    title: "A sleeping machine",
    text: "A robot stands in an alcove with its lights off.  Its parts look better than yours.  It is probably not as dead as it seems.",
    choices: [
      {
        label: "Take a part, carefully",
        effect: "Find a part.  Two in five chance to take 22 damage",
        apply(run, random) {
          const name = findPart(run, random, 12, 0.9);
          if (random() < 0.4) {
            hurt(run, 22);
            return {
              text: `You have ${name} halfway off when it wakes and swings, once.  Then it goes back to sleep.`,
            };
          }
          const reaction = mayHintAtHelp(run.area)
            ? "The robot's lights flicker, and it turns slightly, to make the next bolt easier to reach."
            : "The robot's lights flicker, and go out again.";
          return { text: `You remove ${name}.  ${reaction}` };
        },
      },
      leave,
    ],
  },
  {
    id: "smith",
    title: "A roadside welder",
    text: "A stationary arm, bolted to a truck bed, waves you over.  It holds up a price list.",
    choices: [
      {
        label: "Pay for a full repair",
        effect: "Recover 70 SI",
        cost: 14,
        apply(run) {
          heal(run, 70);
          return { text: "It works quickly, and pats you on the head when it is done." };
        },
      },
      {
        label: "Repair what you can afford",
        effect: "The usual price",
        apply(run) {
          buyRepair(run, maxSi(run));
          return { text: "It takes your scrap, counts it twice, and does honest work." };
        },
      },
      leave,
    ],
  },
];

export function findEncounter(id: string): Encounter {
  const encounter = encounters.find((e) => e.id === id);
  if (encounter === undefined) {
    throw new Error(`There is no encounter called ${id}`);
  }
  return encounter;
}

// Stops that are not fights.

import { areaAt, mayHintAtHelp } from "./areas.ts";
import type { Random } from "./fight.ts";
import { createPart, isWorking, makeFresh, modelOf, partCondition, partModels } from "./parts.ts";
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
  const part = createPart(model.id, condition, areaAt(run.area).origin);
  makeFresh(part);
  run.salvage.push(part);
  return model.name;
}

const leave: Choice = {
  label: "Walk on",
  effect: "Nothing happens",
  apply: () => ({ text: "I left it alone." }),
};

export const encounters: Encounter[] = [
  {
    id: "lander",
    area: 0,
    title: "The crash site",
    text: "This is what's left of my ship.  The other half is spread across about a kilometer of sand.  Something's been here already, because the hatch bolts are in a pile, sorted by size.",
    choices: [
      {
        label: "Cut into the engine bay",
        effect: "Find a good part, but take 12 damage",
        apply(run, random) {
          hurt(run, 12);
          const name = findPart(run, random, 12, 0.8);
          return {
            text: `The bay came down on top of me, but I got something useful out: ${name}.  The burn marks on the hull are all on the top side, so whatever shot me down wasn't on the ground.`,
          };
        },
      },
      {
        label: "Strip the cabin",
        effect: "Find 18 scrap",
        apply(run) {
          gainScrap(run, 18);
          return {
            text: "I got the seat frames, some wiring, and my kettle.  My distress beacon is gone, and somebody left a printed receipt where it was.",
          };
        },
      },
    ],
  },
  {
    id: "choir",
    area: 0,
    title: "A circle of robots",
    text: "There are eleven dead robots here, sitting in a circle around a radio.  Somebody's brushed the sand off them, and not long ago.  The radio still works.",
    choices: [
      {
        label: "Take the radio apart",
        effect: "Find 14 scrap",
        apply(run) {
          gainScrap(run, 14);
          return { text: "I got some decent copper out of it.  It's a lot quieter around here without the hiss." };
        },
      },
      {
        label: "Listen",
        effect: "Rest, and recover 20 SI",
        apply(run) {
          heal(run, 20);
          return {
            text: "There's a voice under the static reading out arrival times, and every flight is delayed.  I sat down with the dead robots and listened while I fixed what I could reach.",
          };
        },
      },
    ],
  },
  {
    id: "mold",
    area: 1,
    title: "The empty mold",
    text: "There's a casting mold open on the line, still warm.  I stood the robot next to it and it's an exact match, including the dent in the left shoulder.",
    choices: [
      {
        label: "Stand in it",
        effect: "Recover 35 SI",
        apply(run) {
          heal(run, 35);
          return {
            text: "Some arms came down and filled the cracks in my frame with new metal.  Then a display lit up: REVISION ACCEPTED.  I don't know what they think they're revising.",
          };
        },
      },
      {
        label: "Break it up",
        effect: "Find 26 scrap",
        apply(run) {
          gainScrap(run, 26);
          return {
            text: "It's good steel.  There were forty more molds on a rack behind it, all slightly different, and mine's the newest.",
          };
        },
      },
    ],
  },
  {
    id: "drill",
    area: 1,
    title: "The slag tunnel",
    text: "There's a drainage tunnel under the furnaces that comes out by the main gate.  It would get me past a fight, if I don't mind wading through hot slag.",
    choices: [
      {
        label: "Run through it",
        effect: "Skip the next stop, but take 24 damage",
        apply(run) {
          hurt(run, 24);
          return {
            text: "I made it, but I'm still smoking.  Somebody's been keeping a tally by the exit of the machines that got through, and there were only two marks on it.",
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
    text: "The road's under water here, and the water's live.  There's a row of insulated crates that I could probably jump between.",
    choices: [
      {
        label: "Jump across",
        effect: "Even chance: skip the next stop, or take 28 damage",
        apply(run, random) {
          if (random() < 0.5) {
            return {
              text: "I made it over.  The crates were spaced exactly right for this robot's stride, which can't be an accident.",
              stops: 2,
            };
          }
          hurt(run, 28);
          return {
            text: "The last crate rolled and I went in.  I came to back where I started, and the robot's still twitching.",
          };
        },
      },
      {
        label: "Salvage the crates",
        effect: "Find a good part",
        apply(run, random) {
          const name = findPart(run, random, 13, 1);
          return {
            text: `The third crate had a part in it, packed in clean foam: ${name}.  The label says FOR COLLECTION.`,
          };
        },
      },
    ],
  },
  {
    id: "lighthouse",
    area: 2,
    title: "The relay lighthouse",
    text: "This tower's covered in dishes, all pointing straight up.  There's a console on the ground floor with a map of the sky on it, and it's full of red dots in very neat orbits.",
    choices: [
      {
        label: "Watch the dots",
        effect: "Rest, and recover 30 SI",
        apply(run) {
          heal(run, 30);
          return {
            text: "One of the dots has my ship's name next to it, and the time I got hit.  The label on the whole lot says PICKETS, and somebody's added NOT MINE.  The map shows which way their guns are aimed, and most of them are aimed down here.",
          };
        },
      },
      {
        label: "Take the dish motors",
        effect: "Find 30 scrap",
        apply(run) {
          gainScrap(run, 30);
          return {
            text: "The tower stopped turning when I pulled the motors.  Then a screen by the door lit up and said THAT IS ALL RIGHT, so I guess somebody's watching.",
          };
        },
      },
    ],
  },
  {
    id: "lounge",
    area: 3,
    title: "The departure lounge",
    text: "There are four hundred clean seats in here, with a fresh cup of coffee at every one.  An unarmed robot is going around replacing the cups, and it's been at it long enough to wear a groove in the floor.",
    choices: [
      {
        label: "Sit down",
        effect: "Recover 45 SI",
        apply(run) {
          heal(run, 45);
          return {
            text: "It brought me a cup.  I can't drink it from inside the cockpit, but I held on to it until the robot moved along, and I got some repairs done while I was sitting there.",
          };
        },
      },
      {
        label: "Search the lost property",
        effect: "Find a very good part",
        apply(run, random) {
          const name = findPart(run, random, 16, 1);
          return {
            text: `It was mostly umbrellas.  There was one useful part, though: ${name}.  The tag has today's date on it.`,
          };
        },
      },
    ],
  },
  {
    id: "bench",
    title: "A maintenance bench",
    text: "There's an automatic repair bench here, and it still has power.  The sign says STAFF ONLY, but somebody's crossed out STAFF.",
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
              text: "The bench checked me over and couldn't find anything to repair.",
            };
          }
          worst.durability = modelOf(worst).durability;
          return { text: `The bench did a good job.  My ${modelOf(worst).name} is as good as new.` };
        },
      },
      {
        label: "Weld the frame",
        effect: "Recover 30 SI",
        apply(run) {
          heal(run, 30);
          return { text: "These welds are a lot better than mine." };
        },
      },
    ],
  },
  {
    id: "kiosk",
    title: "A vending kiosk",
    text: "It started playing a jingle when I got close.  It's nearly empty, and what's left isn't food.",
    choices: [
      {
        label: "Buy the wrapped part",
        effect: "A random good part",
        cost: 20,
        apply(run, random) {
          const name = findPart(run, random, 13, 1);
          return { text: `It dropped into the tray: ${name}.  I've paid more for worse.` };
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
              text: `I got ${amount} scrap out of it.  Then the door swung open and hit me for 10 damage.`,
            };
          }
          return { text: `I got ${amount} scrap out of it.  The jingle's still going.` };
        },
      },
      leave,
    ],
  },
  {
    id: "sleeper",
    title: "A sleeping machine",
    text: "There's a robot standing in an alcove with its lights off.  Its parts look better than mine, but I don't think it's dead.",
    choices: [
      {
        label: "Take a part, carefully",
        effect: "Find a part.  Two in five chance to take 22 damage",
        apply(run, random) {
          const name = findPart(run, random, 12, 0.9);
          if (random() < 0.4) {
            hurt(run, 22);
            return {
              text: `I had the part halfway off when the robot woke up and hit me.  It went straight back to sleep, so I took the part anyway: ${name}.`,
            };
          }
          const reaction = mayHintAtHelp(run.area)
            ? "The robot's lights flickered, and then it turned a little so that I could reach the next bolt."
            : "The robot's lights flickered and went out again.";
          return { text: `I got a part off it: ${name}.  ${reaction}` };
        },
      },
      leave,
    ],
  },
  {
    id: "smith",
    title: "A roadside welder",
    text: "There's a welding arm bolted to a truck bed, and it's waving me over.  It has a price list.",
    choices: [
      {
        label: "Pay for a full repair",
        effect: "Recover 70 SI",
        cost: 14,
        apply(run) {
          heal(run, 70);
          return { text: "It works fast.  It patted the robot on the head when it was done." };
        },
      },
      {
        label: "Repair what you can afford",
        effect: "The usual price",
        apply(run) {
          buyRepair(run, maxSi(run));
          return { text: "It counted my scrap twice, but the work's good." };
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

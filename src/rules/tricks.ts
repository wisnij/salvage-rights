// The special things that enemies do in a fight.  Each has an answer.

import type { Fight } from "./fight.ts";
import { isWorking, modelOf, punch, type Part, type WeaponModel } from "./parts.ts";

/** What an enemy design can do. */
export type TrickId =
  | "lockedShot"
  | "flurry"
  | "overload"
  | "playDead"
  | "grab"
  | "pour"
  | "storm";

/** A trick that goes on now.  Locked shots and flurries are aims instead. */
export interface ActiveTrick {
  /** `blast` is the end of an overload, and `fallen` is a robot that will get up again. */
  id: "overload" | "blast" | "playDead" | "grab" | "pour" | "storm" | "fallen";
  secondsLeft: number;
  totalSeconds: number;
  /** The component that a grab goes for. */
  target: Part | null;
  /** How often lightning still strikes in a storm. */
  strikesLeft: number;
}

export const trickRules = {
  /** Locked shots and flurries come after this many seconds, and then again. */
  firstAfter: 8,
  againAfter: 12,
  againSpread: 4,
  /** Seconds between two events of a boss. */
  bossPause: 10,

  lockedAim: 1.7,
  lockedDamage: 1.4,
  offBalanceAfterLocked: 2.2,

  flurryAttacks: 3,
  flurryGap: 1.2,
  flurryDamage: 0.6,
  flurryHeat: 0.4,
  /** The evade is ready again this soon during a flurry. */
  flurryEvadeCooldown: 0.5,
  offBalanceAfterFlurry: 3.5,

  overloadSeconds: 7,
  thrownDamage: 40,
  blastFlight: 0.3,

  playDeadSeconds: 2.5,
  /** Multiplies the time of its next aim if nobody hits it. */
  playDeadAim: 0.7,

  grabSeconds: 2.8,

  pourSeconds: 5,
  pourFlight: 0.35,
  /** Heat that it gains for each point of SI that it loses. */
  pourHeat: 3,
  chokeDamage: 20,

  stormWindup: 2,
  stormGap: 2.5,
  stormStrikes: 4,
  stormDamage: 9,

  offBalanceAfterTrick: 3,

  fallenSeconds: 3.5,
  /** The share of its SI that it gets up with. */
  riseSi: 0.35,
  riseCharge: 1.25,
} as const;

/** At which shares of its SI an enemy uses a trick.  The others use the clock. */
export const thresholds: Partial<Record<TrickId, number[]>> = {
  overload: [0.35],
  playDead: [0.35],
  grab: [0.7, 0.35],
  pour: [0.65, 0.3],
  storm: [0.7, 0.35],
};

/** Attacks that do not come from a component. */
export const blast: WeaponModel = {
  ...punch,
  id: "blast",
  name: "Blast",
  shortName: "Blast",
  damageType: "blast",
  frameDamage: 24,
};
export const slag: WeaponModel = {
  ...punch,
  id: "slag",
  name: "Molten slag",
  shortName: "Slag",
  damageType: "thermal",
  frameDamage: 24,
  heatsTarget: 30,
};
export const grabbing: WeaponModel = { ...punch, id: "grab", name: "Grab", shortName: "Grab", frameDamage: 6 };
export const shove: WeaponModel = { ...punch, id: "shove", name: "Shove", shortName: "Shove", frameDamage: 14 };

const counts = ["", "One attack", "Two attacks", "Three attacks"];

/** One line about what is going on, and with `hints`, what helps. */
export function trickNotice(fight: Fight, hints: boolean): string | null {
  const { trick, enemy, player } = fight;
  const withHint = (text: string, hint: string) => (hints ? `${text}.  ${hint}` : text);
  if (trick === null) {
    const special = enemy.weapons.find((w) => w.aim?.locked === true || w.aim?.flurry !== undefined);
    if (special?.aim === undefined || special.aim === null) {
      return null;
    }
    return special.aim.locked === true
      ? withHint("Locked on", `Hit its ${special.model.shortName}`)
      : `${counts[special.aim.flurry!.left]} to go`;
  }
  switch (trick.id) {
    case "overload": {
      const generator = enemy.parts.find((p) => isWorking(p) && modelOf(p).kind === "generator");
      return withHint(
        "Overload",
        generator === undefined ? "Finish it" : `Hit its ${modelOf(generator).shortName}, then tear it off`,
      );
    }
    case "blast":
      return "It is blowing up";
    case "playDead":
      return `${enemy.name} has collapsed`;
    case "grab":
      return trick.target === null
        ? "It is reaching for you"
        : `It is reaching for your ${modelOf(trick.target).shortName}`;
    case "pour":
      return withHint("It is pouring", "Hit the frame to choke it");
    case "storm":
      return `Lightning will strike the hotter robot: ${player.heat >= enemy.heat ? "you" : "it"}`;
    case "fallen":
      return trick.secondsLeft < 1.6 ? "It is getting up" : null;
  }
}

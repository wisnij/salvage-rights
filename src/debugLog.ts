// Records what a player does in fights, to compare real players with the simulated ones.
// The log stays in the browser until the player downloads it.

import type { DifficultyId } from "./rules/difficulty.ts";
import {
  canEvade,
  canFire,
  canSteam,
  type Fight,
  isOffBalance,
  legsOf,
  type OffBalanceCause,
  sensorsOf,
  type Side,
  type Target,
  type Weapon,
} from "./rules/fight.ts";
import { modelOf, type PartKind } from "./rules/parts.ts";
import type { FightOption, Run } from "./rules/run.ts";
import { version } from "./version.ts";

const storageKey = "salvage-rights-debug-log";
/**
 * The browser has little space, and the saved run and other pages of the same site need
 * some of it.  This is about 75 fights.
 */
const mostCharacters = 500_000;

/** Times are in seconds since the start of the fight, and do not include pauses. */
export type Action = { at: number; heat: number } & (
  | {
      type: "fire";
      weapon: string;
      /** How long the weapon was ready. */
      waited: number;
      /** How many weapons were ready, and if this was the one that the game offers first. */
      ready: number;
      isFirst: boolean;
      target: string;
      targetKind: PartKind | "frame";
      hasSensors: boolean;
      isGuarded: boolean;
      isLoose: boolean;
      /** What the enemy was doing. */
      isOffBalance: boolean;
      isEvading: boolean;
      /** The target was a weapon that was aiming. */
      isAiming: boolean;
    }
  | { type: "rush"; weapon: string; charge: number; ready: number }
  | {
      type: "evade";
      /** Seconds until the first and the last shot would hit, or null if nothing was coming. */
      first: number | null;
      last: number | null;
      /** How long the evade lasts. */
      lasts: number;
      isPerfect: boolean;
    }
  | { type: "vent"; isSteam: boolean; ready: number }
  /** `after` is the time since the enemy lost its balance, or null if it did not. */
  | { type: "tear"; target: string; after: number | null }
  | { type: "swap"; incoming: string; outgoing: string | null }
);

/** An attack by the enemy. */
export interface Attack {
  at: number;
  /** Seconds until it hits, from the moment that it was announced. */
  first: number;
  /** True if the player had the evade ready at the right time. */
  couldEvade: boolean;
  wasEvaded: boolean;
}

/** A time when the enemy was off balance. */
export interface OffBalance {
  at: number;
  cause: OffBalanceCause;
  /** True if something could be torn off, and if the player did that. */
  couldTear: boolean;
  didTear: boolean;
}

export interface FightRecord {
  version: string;
  date: string;
  difficulty: DifficultyId;
  area: number;
  stop: number;
  enemy: string;
  /** The player at the start. */
  si: number;
  maxSi: number;
  parts: string[];
  spares: string[];
  boards: string[];
  actions: Action[];
  attacks: Attack[];
  offBalances: OffBalance[];
  shutdowns: number;
  seconds: number;
  /** Null if the player left the fight. */
  winner: Side | null;
  siLeft: number;
}

const round = (value: number) => Math.round(value * 1000) / 1000;
const nameOf = (target: Target) => (target === "frame" ? "frame" : modelOf(target).id);

/**
 * Records a fight from now on.  It replaces the methods of this fight with ones that also
 * write down what happens.  They do not change the fight, or use its random numbers.
 */
export function recordFight(fight: Fight, run: Run, option: FightOption): FightRecord {
  const { player, enemy } = fight;
  const record: FightRecord = {
    version,
    date: new Date().toISOString(),
    difficulty: run.difficulty,
    area: run.area,
    stop: run.stop,
    enemy: option.enemy,
    si: round(player.si),
    maxSi: player.maxSi,
    parts: player.parts.map(nameOf),
    spares: player.spares.map(nameOf),
    boards: [...run.boards],
    actions: [],
    attacks: [],
    offBalances: [],
    shutdowns: 0,
    seconds: 0,
    winner: null,
    siLeft: round(player.si),
  };
  /** When each weapon became ready, in that order. */
  const readyAt = new Map<Weapon, number>();
  const attacks = new Map<object, Attack>();
  const now = () => ({ at: round(fight.time), heat: round(player.heat) });
  const readyWeapons = () => [...readyAt.keys()].filter((weapon) => player.weapons.includes(weapon) && canFire(player, weapon));

  const { step, fire, rush, evade, vent, tear, startSwap, takeEvents } = fight;

  fight.step = (seconds) => {
    step.call(fight, seconds);
    for (const weapon of readyAt.keys()) {
      if (!player.weapons.includes(weapon)) {
        readyAt.delete(weapon); // It was stolen, destroyed, or replaced.
      }
    }
    for (const weapon of player.weapons) {
      if (weapon.charge < 1) {
        readyAt.delete(weapon);
      } else if (canFire(player, weapon) && !readyAt.has(weapon)) {
        readyAt.set(weapon, fight.time);
      }
    }
    const threat = fight.threat();
    if (threat !== null && threat.evadable) {
      let attack = attacks.get(threat.key);
      if (attack === undefined) {
        attack = { at: round(fight.time), first: round(threat.first), couldEvade: false, wasEvaded: false };
        attacks.set(threat.key, attack);
        record.attacks.push(attack);
      }
      attack.couldEvade ||= canEvade(player) && fight.isSafeToEvade(threat);
    }
    const offBalance = record.offBalances.at(-1);
    if (offBalance !== undefined && isOffBalance(enemy)) {
      offBalance.couldTear ||= enemy.parts.some((part) => fight.canTear(part));
    }
    record.seconds = round(fight.time);
    record.winner = fight.winner;
    record.siLeft = round(player.si);
  };

  fight.fire = (side, weapon, target) => {
    if (side === "player") {
      const ready = readyWeapons();
      record.actions.push({
        ...now(),
        type: "fire",
        weapon: weapon.model.id,
        waited: round(fight.time - (readyAt.get(weapon) ?? fight.time)),
        ready: ready.length,
        isFirst: ready[0] === weapon,
        target: nameOf(target),
        targetKind: target === "frame" ? "frame" : modelOf(target).kind,
        hasSensors: sensorsOf(player) !== undefined,
        isGuarded: fight.isGuarded(target) && !isOffBalance(enemy),
        isLoose: target !== "frame" && fight.isLoose(target),
        isOffBalance: isOffBalance(enemy),
        isEvading: enemy.evadeLeft > 0,
        isAiming: enemy.weapons.some((w) => w.aim !== null && w.part === target),
      });
      readyAt.delete(weapon);
    }
    fire.call(fight, side, weapon, target);
  };

  fight.rush = (side, weapon) => {
    const action: Action = {
      ...now(),
      type: "rush",
      weapon: weapon.model.id,
      charge: round(weapon.charge),
      ready: readyWeapons().length,
    };
    const done = rush.call(fight, side, weapon);
    if (done && side === "player") {
      record.actions.push(action);
      readyAt.set(weapon, fight.time);
    }
    return done;
  };

  fight.evade = (side) => {
    const threat = fight.threat();
    const action: Action = {
      ...now(),
      type: "evade",
      first: threat === null ? null : round(threat.first),
      last: threat === null ? null : round(threat.last),
      lasts: legsOf(player)?.evadeSeconds ?? 0,
      isPerfect: false,
    };
    const done = evade.call(fight, side);
    if (done && side === "player") {
      record.actions.push(action);
      const attack = threat === null ? undefined : attacks.get(threat.key);
      if (attack !== undefined) {
        attack.wasEvaded = true;
      }
    }
    return done;
  };

  fight.vent = (side) => {
    const action: Action = { ...now(), type: "vent", isSteam: canSteam(player), ready: readyWeapons().length };
    const done = vent.call(fight, side);
    if (done && side === "player") {
      record.actions.push(action);
    }
    return done;
  };

  fight.tear = (target) => {
    const offBalance = isOffBalance(enemy) ? record.offBalances.at(-1) : undefined;
    const after = offBalance === undefined ? null : round(fight.time - offBalance.at);
    const action: Action = { ...now(), type: "tear", target: nameOf(target), after };
    const done = tear.call(fight, target);
    if (done) {
      record.actions.push(action);
      if (offBalance !== undefined && target !== "frame") {
        offBalance.couldTear = true;
        offBalance.didTear = true;
      }
    }
    return done;
  };

  fight.startSwap = (side, incoming, outgoing) => {
    const done = startSwap.call(fight, side, incoming, outgoing);
    if (done && side === "player") {
      record.actions.push({
        ...now(),
        type: "swap",
        incoming: nameOf(incoming),
        outgoing: outgoing === null ? null : nameOf(outgoing),
      });
    }
    return done;
  };

  fight.takeEvents = () => {
    const events = takeEvents.call(fight);
    for (const event of events) {
      if (event.type === "perfect" && event.side === "player") {
        const last = record.actions.filter((action) => action.type === "evade").at(-1);
        if (last !== undefined) {
          last.isPerfect = true;
        }
      } else if (event.type === "offBalance" && event.side === "enemy") {
        record.offBalances.push({ at: round(fight.time), cause: event.cause, couldTear: false, didTear: false });
      } else if (event.type === "shutdown" && event.side === "player") {
        record.shutdowns += 1;
      }
    }
    return events;
  };

  return record;
}

/** Adds a fight to the log in the browser.  The oldest fights go if there is no space. */
export function saveFight(record: FightRecord): void {
  let log = `${localStorage.getItem(storageKey) ?? ""}${JSON.stringify(record)}\n`;
  while (log.length > mostCharacters) {
    log = log.slice(log.indexOf("\n") + 1);
  }
  try {
    localStorage.setItem(storageKey, log);
  } catch (error) {
    // The game matters more than the log.
    console.warn("The debug log does not fit in the browser", error);
  }
}

/** Saves something else in the browser.  If there is no space for it, the log goes. */
export function saveBeforeLog(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    localStorage.removeItem(storageKey);
    localStorage.setItem(key, value);
  }
}

/** Saves the log as a file, with one fight in each line. */
export function downloadDebugLog(): void {
  const url = URL.createObjectURL(new Blob([localStorage.getItem(storageKey) ?? ""], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "salvage-rights-debug-log.jsonl";
  link.click();
  // Some browsers still read it after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

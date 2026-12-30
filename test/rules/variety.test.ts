// Rules that reward the player for changing targets and weapons.

import { describe, expect, it } from "vitest";
import { Fight, rules, type FighterSpec, type Target } from "../../src/rules/fight.ts";
import { assignSlots, createPart, freshDamage, freshFights, isFresh, modelOf } from "../../src/rules/parts.ts";
import {
  createOptions,
  enemySpec,
  finishFight,
  leaveWorkshop,
  parseRun,
  startRun,
  type FightOption,
} from "../../src/rules/run.ts";

const step = 1 / 60;
const high = () => 0.99;

function newFight(guns: string[], enemyParts: string[], guards = true) {
  const spec = (parts: string[], extra: Partial<FighterSpec> = {}): FighterSpec => ({
    name: "Test robot",
    si: 1000,
    maxSi: 1000,
    armor: 0,
    parts: assignSlots(parts.map((id) => createPart(id))),
    spares: [],
    ...extra,
  });
  const fight = new Fight(spec([...guns, "optics"]), spec(enemyParts, { guards }), high);
  const part = (id: string) => fight.enemy.parts.find((p) => p.model === id)!;
  /** Fires, waits for the hit, and returns the damage to the frame or the component. */
  const hit = (gun: string, target: Target): number => {
    const weapon = fight.player.weapons.find((w) => w.model.id === gun)!;
    weapon.charge = 1;
    fight.player.heat = 0;
    fight.takeEvents();
    fight.fire("player", weapon, target);
    for (let t = 0; t < 1.5; t += step) {
      fight.enemy.weapons.forEach((w) => (w.charge = 0));
      fight.step(step);
    }
    return fight
      .takeEvents()
      .reduce((sum, e) => sum + (e.type === "hit" && e.side === "player" ? (target === "frame" ? e.siDamage : e.partDamage) : 0), 0);
  };
  return { fight, part, hit };
}

describe("guarding", () => {
  it("halves the damage from the third attack in a row on the same spot", () => {
    const { fight, hit } = newFight(["lancet"], ["drum"]);
    const full = hit("lancet", "frame");
    expect(fight.isGuarded("frame")).toBe(false);
    expect(hit("lancet", "frame")).toBeCloseTo(full);
    expect(fight.isGuarded("frame")).toBe(true);
    expect(hit("lancet", "frame")).toBeCloseTo(full * rules.guardedDamage);
    expect(hit("lancet", "frame")).toBeCloseTo(full * rules.guardedDamage);
  });

  it("ends when the player hits another spot", () => {
    const { fight, part, hit } = newFight(["lancet"], ["drum"]);
    const full = hit("lancet", "frame");
    hit("lancet", "frame");
    hit("lancet", part("drum"));
    expect(fight.isGuarded("frame")).toBe(false);
    expect(hit("lancet", "frame")).toBeCloseTo(full);
  });

  it("counts all shots of one attack as one", () => {
    const { hit } = newFight(["rattler"], ["drum"]);
    const full = hit("rattler", "frame");
    expect(hit("rattler", "frame")).toBeCloseTo(full);
    expect(hit("rattler", "frame")).toBeCloseTo(full * rules.guardedDamage);
  });

  it("protects components too", () => {
    const { part, hit } = newFight(["rattler"], ["slab"]);
    const full = hit("rattler", part("slab"));
    hit("rattler", part("slab"));
    expect(hit("rattler", part("slab"))).toBeCloseTo(full * rules.guardedDamage);
  });

  it("does not work while the enemy is off balance, but comes back after that", () => {
    const { fight, hit } = newFight(["lancet"], ["drum", "walker"]);
    const full = hit("lancet", "frame");
    hit("lancet", "frame");
    fight.enemy.offBalanceLeft = 1.4;
    expect(hit("lancet", "frame")).toBeCloseTo(full * rules.offBalanceDamageTaken);
    expect(hit("lancet", "frame")).toBeCloseTo(full * rules.guardedDamage);
  });

  it("is not in the first fight of a run", () => {
    const run = startRun(high);
    expect(enemySpec(run, run.options[0] as FightOption).guards).toBe(false);
    run.stop = 1;
    run.options = createOptions(run, high);
    const next = run.options.find((o): o is FightOption => o.type === "fight")!;
    expect(enemySpec(run, next).guards).toBe(true);
  });
});

describe("fresh weapons", () => {
  function win(run: ReturnType<typeof startRun>, fight?: Fight) {
    const option = run.options.find((o): o is FightOption => o.type === "fight")!;
    const won = fight ?? new Fight({ name: "You", si: 100, maxSi: 100, armor: 0, parts: run.parts, spares: run.spares }, enemySpec(run, option), high);
    won.enemy.si = 0;
    won.step(step);
    finishFight(run, option, won, high);
  }

  it("do more damage", () => {
    const { fight, hit } = newFight(["lancet"], ["drum"], false);
    const normal = hit("lancet", "frame");
    fight.player.parts.find((p) => p.model === "lancet")!.fresh = 1;
    expect(hit("lancet", "frame")).toBeCloseTo(normal * freshDamage);
  });

  it("stay fresh for two fights after they are equipped", () => {
    const run = startRun(high);
    win(run);
    const gun = run.salvage.find((p) => modelOf(p).kind === "weapon")!;
    expect(gun.fresh).toBe(freshFights);
    expect(run.salvage.filter((p) => modelOf(p).kind !== "weapon").some(isFresh)).toBe(false);
    run.salvage = [];
    gun.slot = 0;
    run.parts.push(gun);
    leaveWorkshop(run);
    win(run);
    expect(run.parts.find((p) => p.uid === gun.uid)!.fresh).toBe(1);
    leaveWorkshop(run);
    const saved = parseRun(JSON.stringify(run))!;
    expect(saved.parts.find((p) => p.uid === gun.uid)!.fresh).toBe(1);
    win(run);
    expect(isFresh(run.parts.find((p) => p.uid === gun.uid)!)).toBe(false);
  });

  it("are fresh as soon as they are torn off", () => {
    const { fight, part } = newFight([], ["lancet", "drum"]);
    const lancet = part("lancet");
    lancet.durability = 1;
    fight.enemy.offBalanceLeft = 2;
    expect(fight.tear(lancet)).toBe(true);
    expect(isFresh(lancet)).toBe(true);
  });
});

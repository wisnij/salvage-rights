// Describes components in words.

import { damageTypeNames, type Part, type PartModel } from "../rules/parts.ts";
import { modelOf } from "../rules/parts.ts";

export function condition(part: Part): number {
  return part.durability / modelOf(part).durability;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Short facts about a component. */
export function facts(model: PartModel): string[] {
  const power = model.power > 0 ? [`Uses ${model.power} power`] : [];
  switch (model.kind) {
    case "weapon": {
      const times = model.shots > 1 ? ` × ${model.shots}` : "";
      return [
        damageTypeNames[model.damageType],
        `Frame ${model.frameDamage}${times}`,
        `Components ${model.partDamage}${times}`,
        `Every ${model.chargeSeconds} s`,
        `Heat ${model.heat}`,
        ...power,
      ];
    }
    case "generator":
      return [
        `Supplies ${model.output} power`,
        ...(model.chargeRate > 1 ? [`Charging +${percent(model.chargeRate - 1)}`] : []),
      ];
    case "radiator":
      return [`Cools ${model.cooling} per s`, `Vent removes ${model.vent}`, ...power];
    case "legs":
      return [
        `Dodges ${percent(model.dodge)}`,
        `Evades for ${model.evadeSeconds} s, every ${model.evadeCooldown} s`,
        ...(model.armor > 0 ? [`Armour +${model.armor}`] : []),
        ...power,
      ];
    case "sensors":
      return [
        "Aims at components reliably",
        ...(model.critChance > 0 ? [`${percent(model.critChance)} critical hits`] : []),
        ...(model.warningSeconds > 0 ? [`+${model.warningSeconds} s of warning`] : []),
        ...power,
      ];
    case "module":
      return [
        ...(model.armor !== undefined ? [`Armour +${model.armor}`] : []),
        ...(model.shield !== undefined ? [`Shield ${model.shield}`] : []),
        ...(model.repairPerSecond !== undefined ? [`Repairs ${model.repairPerSecond} SI per s`] : []),
        ...(model.thermalTaken !== undefined ? [`Thermal −${percent(1 - model.thermalTaken)}`] : []),
        ...(model.shockTaken !== undefined ? [`Shock −${percent(1 - model.shockTaken)}`] : []),
        ...(model.chargeRate !== undefined ? [`Charging +${percent(model.chargeRate - 1)}`] : []),
        ...(model.heatFactor !== undefined ? [`Weapon heat +${percent(model.heatFactor - 1)}`] : []),
        ...power,
      ];
  }
}

// The difficulty settings.  They change the enemies, and what the player is told.

export type DifficultyId = "easy" | "normal" | "hard";

export interface Difficulty {
  id: DifficultyId;
  name: string;
  description: string;
  /** Multiplies the SI of enemies. */
  enemySi: number;
  /** Multiplies the time that enemies aim, which is the player's warning. */
  aimTime: number;
  /** Multiplies the time that enemies wait between attacks. */
  attackDelay: number;
  /** Multiplies the damage that enemies deal. */
  enemyDamage: number;
  /** Multiplies how fast the weapons of enemies charge. */
  enemyHaste: number;
  /** How many more weapons an enemy can aim at the same time. */
  extraAims: number;
  /** Added to the chance that an enemy evades a slow shot, if it can evade at all. */
  extraEvades: number;
  /** An evade this long before the hit is perfect.  Keep it at 0.4 or more, for human players. */
  perfectSeconds: number;
  /** After it was off balance, an enemy keeps its balance for this long. */
  steadySeconds: number;
  /** Multiplies the time between the tricks of an enemy. */
  trickPace: number;
  /** True if the player sees how to defeat each enemy before a fight. */
  hints: boolean;
}

export const difficulties: readonly Difficulty[] = [
  {
    id: "easy",
    name: "Easy",
    description: "Enemies are weaker, do less damage, attack less often, and give you more warning",
    enemySi: 0.68,
    aimTime: 1.3,
    attackDelay: 2.2,
    enemyDamage: 0.47,
    enemyHaste: 1,
    extraAims: 0,
    extraEvades: 0,
    perfectSeconds: 0.7,
    steadySeconds: 4,
    trickPace: 1.5,
    hints: true,
  },
  {
    id: "normal",
    name: "Normal",
    description: "The intended challenge.  Expect to lose a few machines",
    enemySi: 1,
    aimTime: 1,
    attackDelay: 1,
    enemyDamage: 1,
    enemyHaste: 1,
    extraAims: 0,
    extraEvades: 0,
    perfectSeconds: 0.5,
    steadySeconds: 6,
    trickPace: 1,
    hints: true,
  },
  {
    id: "hard",
    name: "Hard",
    description: "Enemies are tougher, hit harder, attack more often, and warn you less.  No hints",
    enemySi: 1.25,
    aimTime: 0.85,
    attackDelay: 0.6,
    enemyDamage: 1.35,
    enemyHaste: 1.6,
    extraAims: 1,
    extraEvades: 0.2,
    perfectSeconds: 0.4,
    steadySeconds: 10,
    trickPace: 0.7,
    hints: false,
  },
];

export function findDifficulty(id: string): Difficulty {
  const difficulty = difficulties.find((d) => d.id === id);
  if (difficulty === undefined) {
    throw new Error(`Unknown difficulty: ${id}`);
  }
  return difficulty;
}

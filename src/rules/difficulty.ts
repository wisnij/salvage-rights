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
  /** True if the player sees how to defeat each enemy before a fight. */
  /** An evade this long before the hit is perfect. */
  perfectSeconds: number;
  /** After it was off balance, an enemy keeps its balance for this long. */
  steadySeconds: number;
  /** Multiplies the time between the tricks of an enemy. */
  trickPace: number;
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
    enemyDamage: 0.4,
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
    perfectSeconds: 0.5,
    steadySeconds: 6,
    trickPace: 1,
    hints: true,
  },
  {
    id: "hard",
    name: "Hard",
    description: "Enemies are tougher, hit harder, attack more often, and warn you less.  No hints",
    enemySi: 1.15,
    aimTime: 0.85,
    attackDelay: 0.6,
    enemyDamage: 1.3,
    perfectSeconds: 0.4,
    steadySeconds: 8,
    trickPace: 1,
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

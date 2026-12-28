// The difficulty settings.  They only change the enemies.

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
}

export const difficulties: readonly Difficulty[] = [
  {
    id: "easy",
    name: "Easy",
    description: "Enemies are weaker, do less damage, attack less often, and give you more warning",
    enemySi: 0.72,
    aimTime: 1.3,
    attackDelay: 2.2,
    enemyDamage: 0.6,
  },
  {
    id: "normal",
    name: "Normal",
    description: "The intended challenge.  Expect to lose a few machines",
    enemySi: 1,
    aimTime: 1,
    attackDelay: 1,
    enemyDamage: 1,
  },
  {
    id: "hard",
    name: "Hard",
    description: "Enemies are tougher, attack more often, and give you less warning",
    enemySi: 1.15,
    aimTime: 0.85,
    attackDelay: 0.6,
    enemyDamage: 1,
  },
];

export function findDifficulty(id: string): Difficulty {
  const difficulty = difficulties.find((d) => d.id === id);
  if (difficulty === undefined) {
    throw new Error(`Unknown difficulty: ${id}`);
  }
  return difficulty;
}

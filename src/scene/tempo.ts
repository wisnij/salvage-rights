// The speed of time in a fight.  Slow motion and short stops make big moments land.

/** The most that time can stand still in any one second, in seconds. */
const freezeLimit = 0.25;

export class Tempo {
  private frozen = 0;
  private slowLeft = 0;
  private factor = 1;
  /** How much of the limit was used lately. */
  private spent = 0;

  /** Stops time for a moment. */
  freeze(seconds: number): void {
    const allowed = Math.min(seconds, freezeLimit - this.spent);
    if (allowed > this.frozen) {
      this.spent += allowed - this.frozen;
      this.frozen = allowed;
    }
  }

  /** Slows time down.  Of two that overlap, the slower one counts. */
  slow(factor: number, seconds: number): void {
    if (this.slowLeft <= 0 || factor <= this.factor) {
      this.factor = factor;
      this.slowLeft = seconds;
    }
  }

  reset(): void {
    this.frozen = 0;
    this.slowLeft = 0;
    this.spent = 0;
  }

  /** Takes seconds of real time, and returns how many pass in the fight. */
  advance(seconds: number): number {
    this.spent = Math.max(0, this.spent - seconds * freezeLimit);
    const stopped = Math.min(this.frozen, seconds);
    this.frozen -= stopped;
    const moving = seconds - stopped;
    const slowed = Math.min(this.slowLeft, moving);
    this.slowLeft -= slowed;
    return slowed * this.factor + (moving - slowed);
  }
}

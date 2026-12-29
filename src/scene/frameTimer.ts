// Notices when the graphics are too slow for the device.

/** How long to watch before each decision. */
const sampleSeconds = 1.5;
/** Fewer frames than this say too little, such as while the game loads. */
const fewestFrames = 5;
/** Anything slower than about 40 frames per second is too slow. */
const slowFrameSeconds = 0.025;
/** A longer gap means that the game was in the background. */
const longestFrameSeconds = 1;

export class FrameTimer {
  private frames: number[] = [];
  private total = 0;

  /** Records one frame.  Returns true if most of the last frames were too slow. */
  add(seconds: number): boolean {
    if (seconds > longestFrameSeconds) {
      this.restart();
      return false;
    }
    this.frames.push(seconds);
    this.total += seconds;
    if (this.total < sampleSeconds || this.frames.length < fewestFrames) {
      return false;
    }
    // The median ignores single slow frames.
    const sorted = this.frames.sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    this.restart();
    return median > slowFrameSeconds;
  }

  private restart(): void {
    this.frames = [];
    this.total = 0;
  }
}

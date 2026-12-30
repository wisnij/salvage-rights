import { describe, expect, it } from "vitest";
import { Tempo } from "../../src/scene/tempo.ts";

describe("tempo", () => {
  it("lets time pass normally at first", () => {
    expect(new Tempo().advance(0.1)).toBeCloseTo(0.1);
  });

  it("stops, then slows down, then goes back to normal", () => {
    const tempo = new Tempo();
    tempo.freeze(0.1);
    tempo.slow(0.5, 0.2);
    expect(tempo.advance(0.1)).toBeCloseTo(0);
    expect(tempo.advance(0.1)).toBeCloseTo(0.05);
    expect(tempo.advance(0.2)).toBeCloseTo(0.15);
    expect(tempo.advance(0.1)).toBeCloseTo(0.1);
  });

  it("does not stand still for long, however many hits land", () => {
    const tempo = new Tempo();
    let passed = 0;
    for (let i = 0; i < 100; i++) {
      tempo.freeze(0.06);
      passed += tempo.advance(0.01);
    }
    expect(passed).toBeGreaterThan(0.5);
  });

  it("forgets everything when it is reset", () => {
    const tempo = new Tempo();
    tempo.freeze(0.2);
    tempo.slow(0.2, 2);
    tempo.reset();
    expect(tempo.advance(0.1)).toBeCloseTo(0.1);
  });
});

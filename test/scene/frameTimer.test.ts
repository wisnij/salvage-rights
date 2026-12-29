import { expect, test } from "vitest";
import { FrameTimer } from "../../src/scene/frameTimer.ts";

function anySlow(frames: number[]): boolean {
  const timer = new FrameTimer();
  return frames.map((seconds) => timer.add(seconds)).includes(true);
}

test("a fast device is not slow", () => {
  expect(anySlow(Array(200).fill(1 / 60))).toBe(false);
});

test("a device that stays slow is noticed", () => {
  expect(anySlow(Array(60).fill(1 / 30))).toBe(true);
});

test("a very slow device is noticed within a few seconds", () => {
  expect(anySlow(Array(8).fill(1 / 4))).toBe(true);
});

test("a few slow frames do not count", () => {
  expect(anySlow(Array.from({ length: 200 }, (_, i) => (i % 4 === 0 ? 0.2 : 1 / 60)))).toBe(false);
});

test("time in the background does not count", () => {
  expect(anySlow(Array(200).fill(2))).toBe(false);
});

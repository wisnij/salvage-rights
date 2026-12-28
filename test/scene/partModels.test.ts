import { expect, test } from "vitest";
import { partModels } from "../../src/rules/parts.ts";
import { hasShape } from "../../src/scene/partModels.ts";

test("every part has a 3D model", () => {
  const missing = [...partModels.keys()].filter((id) => !hasShape(id));
  expect(missing).toEqual([]);
});

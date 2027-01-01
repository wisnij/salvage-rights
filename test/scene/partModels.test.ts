import * as THREE from "three";
import { expect, test } from "vitest";
import { partModels } from "../../src/rules/parts.ts";
import { createMaterials, palettes } from "../../src/scene/build.ts";
import { hasShape, partShape } from "../../src/scene/partModels.ts";

test("every part has a 3D model", () => {
  const missing = [...partModels.keys()].filter((id) => !hasShape(id));
  expect(missing).toEqual([]);
});

/** The distance from a point to the surface of a model. */
function distanceTo(group: THREE.Group, point: THREE.Vector3): number {
  const triangle = new THREE.Triangle();
  const closest = new THREE.Vector3();
  let distance = Infinity;
  for (const mesh of group.children as THREE.Mesh[]) {
    const corners = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < corners.count; i += 3) {
      triangle.setFromAttributeAndIndices(corners, i, i + 1, i + 2);
      distance = Math.min(distance, triangle.closestPointToPoint(point, closest).distanceTo(point));
    }
  }
  return distance;
}

test("smoke comes out of the model, and not out of the air next to it", () => {
  const inTheAir = [...partModels.keys()].filter((id) => {
    const { builder, smoke } = partShape(id);
    const group = builder.build(createMaterials(palettes.survey));
    const points = smoke ?? [new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3())];
    // This leaves room for points that are inside a large shape.
    return points.some((point) => distanceTo(group, point) > 0.25);
  });
  expect(inTheAir).toEqual([]);
});

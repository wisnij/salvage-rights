// Tools for building models from simple shapes.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Origin } from "../rules/parts.ts";

export type Slot = "body" | "metal" | "accent" | "glow";

export interface Palette {
  body: number;
  metal: number;
  accent: number;
  glow: number;
}

export const palettes: Record<Origin, Palette> = {
  survey: { body: 0xb9b08a, metal: 0x656c6a, accent: 0xf0602f, glow: 0xffd98a },
  scrap: { body: 0xa8582f, metal: 0x6b625a, accent: 0xd8b04c, glow: 0xffb03a },
  foundry: { body: 0x7a6e6a, metal: 0x474243, accent: 0xc23c26, glow: 0xff5a1c },
  storm: { body: 0x4b8aa0, metal: 0x3f515c, accent: 0xa5dbe2, glow: 0x66d4ff },
  port: { body: 0xe9e6dc, metal: 0x6b757e, accent: 0xf0bf2c, glow: 0x73ffb4 },
};

export type Materials = Record<Slot, THREE.MeshStandardMaterial>;

export function createMaterials(palette: Palette): Materials {
  const make = (color: number, roughness: number, metalness: number) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      flatShading: true,
      vertexColors: true,
    });
  const glow = make(palette.glow, 0.5, 0);
  glow.emissive.set(palette.glow);
  glow.emissiveIntensity = 1.6;
  return {
    body: make(palette.body, 0.68, 0.05),
    metal: make(palette.metal, 0.45, 0.2),
    accent: make(palette.accent, 0.55, 0.05),
    glow,
  };
}

export type Vector = [number, number, number];

/** Collects shapes, and merges them into one mesh for each material. */
export class Builder {
  private readonly shapes = new Map<Slot, THREE.BufferGeometry[]>();
  private seed = 7;

  /** A repeatable random number, so that a model always looks the same. */
  private noise(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  add(
    slot: Slot,
    source: THREE.BufferGeometry,
    position: Vector = [0, 0, 0],
    rotation: Vector = [0, 0, 0],
  ): this {
    const geometry = source.index === null ? source : source.toNonIndexed();
    geometry.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...position),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    geometry.deleteAttribute("uv");
    // Each shape is slightly lighter or darker, like panels of different ages.
    const count = geometry.getAttribute("position").count;
    const shade = 0.84 + this.noise() * 0.26;
    geometry.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(count * 3).fill(shade), 3),
    );
    const list = this.shapes.get(slot) ?? [];
    list.push(geometry);
    this.shapes.set(slot, list);
    return this;
  }

  box(slot: Slot, size: Vector, position?: Vector, rotation?: Vector): this {
    return this.add(slot, new THREE.BoxGeometry(...size), position, rotation);
  }

  /** A box whose top is narrower than its base. */
  wedge(
    slot: Slot,
    size: Vector,
    taper: number,
    position?: Vector,
    rotation?: Vector,
  ): this {
    const geometry = new THREE.BoxGeometry(...size);
    const points = geometry.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      if (points.getY(i) > 0) {
        points.setX(i, points.getX(i) * taper);
        points.setZ(i, points.getZ(i) * taper);
      }
    }
    return this.add(slot, geometry, position, rotation);
  }

  /** A tube along the z axis. */
  tube(
    slot: Slot,
    radius: number,
    length: number,
    position?: Vector,
    endRadius = radius,
    sides = 10,
  ): this {
    const geometry = new THREE.CylinderGeometry(endRadius, radius, length, sides);
    geometry.rotateX(Math.PI / 2);
    return this.add(slot, geometry, position);
  }

  /** A tube along the y axis. */
  post(
    slot: Slot,
    radius: number,
    height: number,
    position?: Vector,
    topRadius = radius,
    sides = 10,
    rotation?: Vector,
  ): this {
    return this.add(
      slot,
      new THREE.CylinderGeometry(topRadius, radius, height, sides),
      position,
      rotation,
    );
  }

  ball(slot: Slot, radius: number, position?: Vector, detail = 1): this {
    return this.add(slot, new THREE.IcosahedronGeometry(radius, detail), position);
  }

  ring(
    slot: Slot,
    radius: number,
    thickness: number,
    position?: Vector,
    rotation?: Vector,
  ): this {
    return this.add(
      slot,
      new THREE.TorusGeometry(radius, thickness, 6, 18),
      position,
      rotation,
    );
  }

  build(materials: Materials): THREE.Group {
    const group = new THREE.Group();
    for (const [slot, geometries] of this.shapes) {
      const merged = mergeGeometries(geometries);
      geometries.forEach((geometry) => geometry.dispose());
      merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, materials[slot]);
      mesh.castShadow = slot !== "glow";
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.shapes.clear();
    return group;
  }
}

/** Frees the graphics memory of everything inside an object. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (
      object instanceof THREE.Mesh ||
      object instanceof THREE.Points ||
      object instanceof THREE.LineSegments
    ) {
      object.geometry.dispose();
      const materials = [object.material].flat() as THREE.Material[];
      materials.forEach((material) => material.dispose());
    }
  });
  root.removeFromParent();
}

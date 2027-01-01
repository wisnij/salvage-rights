// Tools for building models from simple shapes.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Origin } from "../rules/parts.ts";
import { wearSurface } from "./surface.ts";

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
  const make = (color: number, roughness = 0.5) =>
    new THREE.MeshStandardMaterial({ color, roughness, vertexColors: true });
  const glow = make(palette.glow);
  glow.emissive.set(palette.glow);
  glow.emissiveIntensity = 1.6;
  return {
    body: wearSurface(make(palette.body), "paint"),
    metal: wearSurface(make(palette.metal), "bare"),
    accent: wearSurface(make(palette.accent), "paint"),
    glow,
  };
}

export type Vector = [number, number, number];

/**
 * The size of a shape, so that its surface can be worn at the edges.  A box has
 * half its width, height, and depth.  A cylinder has its radius, half its
 * height, and -1.  Other shapes have zeros, and no worn edges.
 */
type Extent = Vector;

/** A cylinder with smooth sides, and a bevel at both ends. */
function beveledCylinder(top: number, bottom: number, height: number): THREE.BufferGeometry {
  const sides = Math.max(top, bottom) > 0.4 ? 36 : 22;
  const bevel = Math.min(0.02, height * 0.3, Math.min(top, bottom) * 0.35);
  const corner = bevel * 0.3;
  const end = height / 2;
  const slope = (bottom - top) / height;
  /** Points from the center of the base to the center of the top, with normals. */
  const profile = [
    { radius: 0, y: -end, out: 0, up: -1 },
    { radius: bottom - bevel, y: -end, out: 0, up: -1 },
    { radius: bottom - corner, y: -end + corner, out: 1, up: -1 },
    { radius: bottom, y: -end + bevel, out: 1, up: slope },
    { radius: top, y: end - bevel, out: 1, up: slope },
    { radius: top - corner, y: end - corner, out: 1, up: 1 },
    { radius: top - bevel, y: end, out: 0, up: 1 },
    { radius: 0, y: end, out: 0, up: 1 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const add = ({ radius, y, out, up }: (typeof profile)[number], side: number): void => {
    const angle = (side / sides) * Math.PI * 2;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    const length = Math.hypot(out, up);
    positions.push(x * radius, y, z * radius);
    normals.push((x * out) / length, up / length, (z * out) / length);
  };
  for (let side = 0; side < sides; side++) {
    for (let i = 1; i < profile.length; i++) {
      const [low, high] = [profile[i - 1]!, profile[i]!];
      add(low, side);
      add(low, side + 1);
      add(high, side + 1);
      add(low, side);
      add(high, side + 1);
      add(high, side);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

/**
 * A bowl that opens toward +y, cut from a ball.  The angle is from the bottom to the
 * rim.  It has an inside and an outside, because a surface is invisible from behind.
 */
function bowl(radius: number, angle: number): THREE.BufferGeometry {
  const thickness = radius * 0.05;
  const shell = (r: number) => new THREE.SphereGeometry(r, 28, 8, 0, Math.PI * 2, Math.PI - angle, angle);
  const inside = shell(radius - thickness);
  inside.index!.array.reverse(); // Turns the triangles around.
  inside.getAttribute("normal").array.forEach((value, i, normals) => (normals[i] = -value));
  const middle = radius - thickness / 2;
  const rim = new THREE.TorusGeometry(middle * Math.sin(angle), thickness / 2, 8, 28);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, -middle * Math.cos(angle), 0);
  const shapes = [shell(radius), inside, rim];
  const merged = mergeGeometries(shapes);
  shapes.forEach((shape) => shape.dispose());
  return merged;
}

/** Makes a box narrower toward the top, and tilts its normals to match. */
function taperBox(geometry: THREE.BufferGeometry, height: number, taper: number): void {
  const points = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const normal = new THREE.Vector3();
  const slope = (taper - 1) / height;
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
    const scale = 1 + slope * (y + height / 2);
    normal.set(normals.getX(i) / scale, normals.getY(i), normals.getZ(i) / scale);
    normal.y -= slope * (x * normal.x + z * normal.z);
    normal.normalize();
    points.setXYZ(i, x * scale, y, z * scale);
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
}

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
    extent: Extent = [0, 0, 0],
    taper = 1,
  ): this {
    const geometry = source.index === null ? source : source.toNonIndexed();
    const { count } = geometry.getAttribute("position");
    // The surface needs the place of each point on its own shape.
    geometry.setAttribute("local", geometry.getAttribute("position").clone());
    const extents = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      extents.set(extent, i * 3);
    }
    geometry.setAttribute("extent", new THREE.BufferAttribute(extents, 3));
    if (taper !== 1) {
      taperBox(geometry, extent[1] * 2, taper);
    }
    geometry.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...position),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    geometry.deleteAttribute("uv");
    // Each shape is slightly lighter or darker, like panels of different ages.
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
    return this.wedge(slot, size, 1, position, rotation);
  }

  /** A box whose top is narrower than its base. */
  wedge(
    slot: Slot,
    size: Vector,
    taper: number,
    position?: Vector,
    rotation?: Vector,
  ): this {
    const bevel = Math.min(Math.min(...size) * 0.18, 0.028);
    const [x, y, z] = size;
    return this.add(
      slot,
      new RoundedBoxGeometry(x, y, z, 1, bevel),
      position,
      rotation,
      [x / 2, y / 2, z / 2],
      taper,
    );
  }

  /** A tube along the z axis. */
  tube(
    slot: Slot,
    radius: number,
    length: number,
    position?: Vector,
    endRadius = radius,
  ): this {
    return this.post(slot, radius, length, position, endRadius, [Math.PI / 2, 0, 0]);
  }

  /** A tube along the y axis. */
  post(
    slot: Slot,
    radius: number,
    height: number,
    position?: Vector,
    topRadius = radius,
    rotation?: Vector,
  ): this {
    return this.add(
      slot,
      beveledCylinder(topRadius, radius, height),
      position,
      rotation,
      [Math.max(radius, topRadius), height / 2, -1],
    );
  }

  ball(slot: Slot, radius: number, position?: Vector): this {
    return this.add(slot, new THREE.SphereGeometry(radius, 22, 14), position);
  }

  /** A bowl that opens toward +y.  The position is the center of its ball. */
  bowl(slot: Slot, radius: number, angle: number, position?: Vector, rotation?: Vector): this {
    return this.add(slot, bowl(radius, angle), position, rotation);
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
      new THREE.TorusGeometry(radius, thickness, 10, 32),
      position,
      rotation,
    );
  }

  build(materials: Materials): THREE.Group {
    const group = new THREE.Group();
    for (const [slot, geometries] of this.shapes) {
      const merged = mergeGeometries(geometries);
      geometries.forEach((geometry) => geometry.dispose());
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

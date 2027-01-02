// The shape of every component.  Robots face along +z.

import * as THREE from "three";
import { Builder, type Slot } from "./build.ts";

export interface PartShape {
  builder: Builder;
  /** The end of a weapon for close attacks.  It can leave the arm on a cable. */
  head?: Builder;
  /** Where the cable starts. */
  joint?: THREE.Vector3;
  /** Where shots leave a weapon, or the front of its head. */
  muzzle?: THREE.Vector3;
  /** The height of the hips above the ground, for legs. */
  hipHeight?: number;
  /** Where smoke comes out when it is damaged.  Without this, it is the center. */
  smoke?: THREE.Vector3[];
}

const half = Math.PI / 2;

/** The arm that holds a weapon, from the shoulder to the grip. */
function arm(b: Builder): Builder {
  return b
    .ball("metal", 0.2, [0, 0, 0])
    .box("body", [0.3, 0.34, 0.36], [0, 0.04, 0])
    .box("metal", [0.16, 0.5, 0.18], [0, -0.28, 0.02])
    .ball("metal", 0.14, [0, -0.5, 0.04]);
}

/** Weapons are built with the shoulder at the origin. */
const weaponShapes: Record<string, () => PartShape> = {
  punch() {
    const head = new Builder().box("body", [0.34, 0.34, 0.32], [0, -0.5, 0.62]);
    for (const x of [-0.11, 0, 0.11]) {
      head.box("accent", [0.08, 0.12, 0.08], [x, -0.44, 0.8]);
    }
    return {
      builder: arm(new Builder()).box("metal", [0.17, 0.17, 0.5], [0, -0.5, 0.28]),
      head,
      joint: new THREE.Vector3(0, -0.5, 0.46),
      muzzle: new THREE.Vector3(0, -0.5, 0.85),
    };
  },
  clamp() {
    const head = new Builder().tube("metal", 0.13, 0.2, [0, 0, 0.1]);
    for (const side of [-1, 1]) {
      head
        .box("body", [0.2, 0.08, 0.3], [0, side * 0.17, 0.28], [side * -0.5, 0, 0])
        .box("accent", [0.2, 0.07, 0.24], [0, side * 0.17, 0.5], [side * 0.5, 0, 0]);
    }
    return {
      builder: new Builder().tube("metal", 0.2, 0.3, [0, 0, -0.12]),
      head,
      joint: new THREE.Vector3(),
      muzzle: new THREE.Vector3(0, 0, 0.55),
    };
  },
  rattler() {
    const b = arm(new Builder())
      .box("body", [0.32, 0.32, 0.6], [0, -0.5, 0.25])
      .post("accent", 0.2, 0.16, [0.24, -0.5, 0.15], 0.2, [0, 0, half]);
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + 0.78;
      b.tube("metal", 0.05, 0.75, [Math.cos(angle) * 0.09, -0.5 + Math.sin(angle) * 0.09, 0.9]);
    }
    b.tube("metal", 0.17, 0.08, [0, -0.5, 1.0]);
    return { builder: b, muzzle: new THREE.Vector3(0, -0.5, 1.3) };
  },
  longhammer() {
    const b = arm(new Builder())
      .box("body", [0.42, 0.42, 0.72], [0, -0.48, 0.15])
      .tube("metal", 0.15, 1.3, [0, -0.48, 1.05], 0.12)
      .tube("accent", 0.21, 0.22, [0, -0.48, 0.65])
      .tube("metal", 0.2, 0.26, [0, -0.48, 1.65], 0.22)
      .box("metal", [0.12, 0.2, 0.5], [0, -0.2, 0.2]);
    return { builder: b, muzzle: new THREE.Vector3(0, -0.48, 1.8) };
  },
  needle() {
    const b = arm(new Builder())
      .box("body", [0.26, 0.34, 0.8], [0, -0.48, 0.15])
      .box("metal", [0.07, 0.1, 1.9], [0, -0.36, 1.2])
      .box("metal", [0.07, 0.1, 1.9], [0, -0.6, 1.2]);
    for (let i = 0; i < 5; i++) {
      b.box("glow", [0.1, 0.12, 0.06], [0, -0.48, 0.65 + i * 0.32]);
    }
    return { builder: b, muzzle: new THREE.Vector3(0, -0.48, 2.15) };
  },
  breaker() {
    const b = arm(new Builder())
      .box("body", [0.28, 0.3, 0.6], [0, -0.5, 0.25]);
    const head = new Builder()
      .box("metal", [0.12, 0.14, 0.6], [0, -0.5, 0.7])
      .post("metal", 0.42, 0.06, [0, -0.5, 1.15], 0.42, [0, 0, half])
      .post("accent", 0.14, 0.14, [0, -0.5, 1.15], 0.14, [0, 0, half]);
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      head.box(
        "metal",
        [0.05, 0.14, 0.1],
        [0, -0.5 + Math.sin(angle) * 0.46, 1.15 + Math.cos(angle) * 0.46],
        [-angle, 0, 0],
      );
    }
    return {
      builder: b,
      head,
      joint: new THREE.Vector3(0, -0.5, 0.45),
      muzzle: new THREE.Vector3(0, -0.5, 1.6),
    };
  },
  lancet() {
    const b = arm(new Builder())
      .box("body", [0.28, 0.3, 0.55], [0, -0.5, 0.2])
      .tube("metal", 0.11, 0.8, [0, -0.5, 0.8], 0.06)
      .tube("glow", 0.075, 0.1, [0, -0.5, 1.2])
      .ring("accent", 0.15, 0.035, [0, -0.5, 0.65])
      .ring("accent", 0.13, 0.03, [0, -0.5, 0.88])
      .post("glow", 0.05, 0.36, [0, -0.28, 0.2], 0.05, [half, 0, 0]);
    return { builder: b, muzzle: new THREE.Vector3(0, -0.5, 1.28) };
  },
  furnace() {
    const b = arm(new Builder())
      .box("body", [0.34, 0.32, 0.5], [0, -0.5, 0.2])
      .post("accent", 0.14, 0.62, [0.26, -0.36, 0.05], 0.14, [half, 0, 0])
      .post("accent", 0.14, 0.62, [-0.26, -0.36, 0.05], 0.14, [half, 0, 0])
      .tube("metal", 0.1, 0.5, [0, -0.5, 0.65])
      .tube("metal", 0.12, 0.32, [0, -0.5, 1.0], 0.24)
      .tube("glow", 0.12, 0.04, [0, -0.5, 1.14]);
    return { builder: b, muzzle: new THREE.Vector3(0, -0.5, 1.2) };
  },
  sunspot() {
    const b = arm(new Builder())
      .box("body", [0.4, 0.36, 0.5], [0, -0.5, 0.05])
      .ball("glow", 0.24, [0, -0.46, 0.5])
      .ring("metal", 0.3, 0.05, [0, -0.46, 0.5], [0, half, 0])
      .ring("metal", 0.3, 0.05, [0, -0.46, 0.5])
      .tube("metal", 0.24, 0.45, [0, -0.46, 0.95], 0.18)
      .tube("accent", 0.22, 0.1, [0, -0.46, 1.2]);
    return { builder: b, muzzle: new THREE.Vector3(0, -0.46, 1.3) };
  },
  hornet() {
    const b = arm(new Builder())
      .box("body", [0.54, 0.54, 0.8], [0, -0.4, 0.3])
      .box("accent", [0.58, 0.1, 0.3], [0, -0.1, 0.3]);
    for (const x of [-0.14, 0.14]) {
      for (const y of [-0.54, -0.26]) {
        b.tube("metal", 0.12, 0.1, [x, y, 0.72]).tube("glow", 0.07, 0.12, [x, y, 0.72], 0.02);
      }
    }
    return { builder: b, muzzle: new THREE.Vector3(0, -0.4, 0.85) };
  },
  thumper() {
    const b = arm(new Builder())
      .box("body", [0.46, 0.4, 0.5], [0, -0.42, 0.05])
      .post("metal", 0.23, 0.95, [0, -0.12, 0.5], 0.27, [0.95, 0, 0])
      .ring("accent", 0.27, 0.06, [0, 0.14, 0.87], [-0.62, 0, 0])
      .post("metal", 0.05, 0.5, [0.2, -0.4, 0.45], 0.05, [0.6, 0, 0])
      .post("metal", 0.05, 0.5, [-0.2, -0.4, 0.45], 0.05, [0.6, 0, 0]);
    return { builder: b, muzzle: new THREE.Vector3(0, 0.2, 0.95) };
  },
  arc() {
    const b = arm(new Builder())
      .box("body", [0.3, 0.32, 0.45], [0, -0.5, 0.15])
      .tube("metal", 0.08, 0.7, [0, -0.5, 0.7]);
    for (let i = 0; i < 4; i++) {
      b.ring("accent", 0.2 - i * 0.03, 0.035, [0, -0.5, 0.48 + i * 0.16]);
    }
    b.ball("glow", 0.12, [0, -0.5, 1.12])
      .box("metal", [0.04, 0.04, 0.4], [0.16, -0.5, 0.95], [0, 0.3, 0])
      .box("metal", [0.04, 0.04, 0.4], [-0.16, -0.5, 0.95], [0, -0.3, 0]);
    return { builder: b, muzzle: new THREE.Vector3(0, -0.5, 1.2) };
  },
  stillwater() {
    const b = arm(new Builder())
      .box("body", [0.3, 0.3, 0.6], [0, -0.5, 0.15])
      .tube("glow", 0.07, 1.1, [0, -0.5, 0.95]);
    for (const angle of [0, 2.09, 4.19]) {
      b.box(
        "metal",
        [0.07, 0.07, 1.25],
        [Math.sin(angle) * 0.17, -0.5 + Math.cos(angle) * 0.17, 1.0],
      );
    }
    b.ring("accent", 0.2, 0.04, [0, -0.5, 0.7]).ring("accent", 0.2, 0.04, [0, -0.5, 1.3]);
    return { builder: b, muzzle: new THREE.Vector3(0, -0.5, 1.65) };
  },
};

/** Mirrors a pair of shapes to both sides. */
function bothSides(add: (side: number) => void): void {
  add(-1);
  add(1);
}

/** The same point on both sides. */
function onBothSides(x: number, y: number, z: number): THREE.Vector3[] {
  return [new THREE.Vector3(-x, y, z), new THREE.Vector3(x, y, z)];
}

/** Legs are built with the ground at the origin. */
const legShapes: Record<string, () => PartShape> = {
  walker() {
    const b = new Builder().box("metal", [0.9, 0.22, 0.4], [0, 1.25, 0]);
    bothSides((s) => {
      b.ball("metal", 0.19, [s * 0.46, 1.22, 0])
        .box("body", [0.3, 0.62, 0.34], [s * 0.5, 0.92, 0.06], [-0.2, 0, 0])
        .ball("metal", 0.16, [s * 0.5, 0.62, 0.12])
        .box("metal", [0.2, 0.56, 0.22], [s * 0.5, 0.36, 0.04], [0.2, 0, 0])
        .wedge("body", [0.42, 0.18, 0.72], 0.75, [s * 0.5, 0.09, 0.1])
        .box("accent", [0.32, 0.1, 0.1], [s * 0.5, 0.7, 0.27]);
    });
    return { builder: b, hipHeight: 1.3, smoke: onBothSides(0.6, 0.66, 0.12) }; // The knees
  },
  sprinter() {
    const b = new Builder().box("metal", [0.75, 0.18, 0.34], [0, 1.45, 0]);
    bothSides((s) => {
      b.ball("accent", 0.17, [s * 0.42, 1.42, 0])
        .box("body", [0.2, 0.72, 0.24], [s * 0.45, 1.12, 0.14], [-0.55, 0, 0])
        .ball("metal", 0.11, [s * 0.45, 0.82, 0.32])
        .box("metal", [0.12, 0.62, 0.14], [s * 0.45, 0.58, 0.1], [0.75, 0, 0])
        .ball("metal", 0.09, [s * 0.45, 0.36, -0.12])
        .box("body", [0.12, 0.46, 0.12], [s * 0.45, 0.18, 0.02], [-0.65, 0, 0])
        .box("accent", [0.18, 0.06, 0.4], [s * 0.45, 0.03, 0.22]);
    });
    return { builder: b, hipHeight: 1.5, smoke: onBothSides(0.5, 0.82, 0.32) }; // The knees
  },
  treads() {
    const b = new Builder()
      .box("metal", [0.9, 0.34, 0.9], [0, 0.72, 0])
      .post("metal", 0.36, 0.3, [0, 0.98, 0]);
    bothSides((s) => {
      b.box("metal", [0.4, 0.5, 1.5], [s * 0.66, 0.42, 0])
        .post("metal", 0.31, 0.4, [s * 0.66, 0.35, 0.75], 0.31, [0, 0, half])
        .post("metal", 0.31, 0.4, [s * 0.66, 0.35, -0.75], 0.31, [0, 0, half])
        .box("body", [0.5, 0.12, 1.7], [s * 0.66, 0.74, 0])
        .box("accent", [0.06, 0.16, 1.1], [s * 0.9, 0.42, 0]);
      for (let i = 0; i < 6; i++) {
        b.box("metal", [0.46, 0.06, 0.12], [s * 0.66, 0.68, -0.7 + i * 0.28]);
      }
      for (let i = 0; i < 3; i++) {
        b.post("body", 0.15, 0.44, [s * 0.66, 0.3, -0.45 + i * 0.45], 0.15, [0, 0, half]);
      }
    });
    return { builder: b, hipHeight: 1.1, smoke: onBothSides(0.8, 0.8, 0) }; // Above the tracks
  },
  skirt() {
    const b = new Builder()
      .post("body", 0.95, 0.34, [0, 0.72, 0], 0.6)
      .post("metal", 0.8, 0.14, [0, 0.5, 0], 0.95)
      .ring("glow", 0.72, 0.06, [0, 0.42, 0], [half, 0, 0])
      .post("metal", 0.3, 0.34, [0, 1.0, 0]);
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + 0.78;
      b.box(
        "accent",
        [0.24, 0.2, 0.24],
        [Math.cos(angle) * 0.86, 0.66, Math.sin(angle) * 0.86],
        [0, -angle, 0],
      );
    }
    // The small boxes at the edge
    const smoke = [...onBothSides(0.62, 0.78, 0.62), ...onBothSides(0.62, 0.78, -0.62)];
    return { builder: b, hipHeight: 1.2, smoke };
  },
};

/** Generators sit in the chest, facing forward. */
const generatorShapes: Record<string, () => PartShape> = {
  cell: () => ({
    builder: new Builder()
      .box("metal", [0.56, 0.4, 0.24], [0, 0, 0])
      .box("accent", [0.14, 0.44, 0.26], [-0.12, 0, 0])
      .box("glow", [0.12, 0.26, 0.27], [0.14, 0, 0]),
  }),
  drum: () => {
    const b = new Builder()
      .post("metal", 0.27, 0.8, [0, 0, 0], 0.27, [0, 0, half])
      .post("accent", 0.29, 0.08, [-0.3, 0, 0], 0.29, [0, 0, half])
      .post("accent", 0.29, 0.08, [0.3, 0, 0], 0.29, [0, 0, half]);
    b.box("glow", [0.4, 0.07, 0.1], [0, 0, 0.24]);
    return { builder: b };
  },
  bulb: () => ({
    builder: new Builder()
      .ball("glow", 0.25, [0, 0, 0.06])
      .ring("metal", 0.32, 0.05, [0, 0, 0.04])
      .ring("accent", 0.36, 0.03, [0, 0, 0.04], [0, 0.6, 0])
      .box("metal", [0.7, 0.1, 0.12], [0, -0.32, 0]),
  }),
  bank: () => {
    const b = new Builder().box("metal", [0.76, 0.14, 0.26], [0, -0.22, 0]);
    for (let i = 0; i < 4; i++) {
      const x = -0.27 + i * 0.18;
      b.post("accent", 0.075, 0.36, [x, 0.02, 0.02]).post("glow", 0.05, 0.08, [x, 0.23, 0.02]);
    }
    return { builder: b };
  },
};

/** Radiators stand on the back and rise above the shoulders. */
const radiatorShapes: Record<string, () => PartShape> = {
  fins: () => {
    const b = new Builder().box("metal", [0.9, 0.16, 0.22], [0, -0.1, 0]);
    for (let i = 0; i < 7; i++) {
      b.box("accent", [0.05, 0.85, 0.34], [-0.39 + i * 0.13, 0.36, -0.06]);
    }
    b.box("glow", [0.84, 0.05, 0.1], [0, 0.02, -0.12]);
    return { builder: b };
  },
  loop: () => {
    const b = new Builder().box("metal", [0.7, 0.3, 0.22], [0, -0.05, 0]);
    for (const x of [-0.3, 0, 0.3]) {
      b.ring("accent", 0.28, 0.055, [x, 0.42, -0.05], [0, half, 0]);
    }
    b.post("glow", 0.06, 0.8, [0, 0.42, 0.22], 0.06, [0, 0, half]);
    return { builder: b };
  },
  slab: () => {
    const b = new Builder().box("body", [1.1, 0.95, 0.24], [0, 0.3, 0]);
    for (let i = 0; i < 5; i++) {
      b.box("metal", [1.14, 0.07, 0.3], [0, -0.05 + i * 0.18, -0.03]);
    }
    b.box("glow", [0.7, 0.04, 0.26], [0, 0.78, 0]);
    return { builder: b };
  },
  geyser: () => {
    const b = new Builder().box("metal", [0.86, 0.3, 0.3], [0, -0.05, 0]);
    for (const x of [-0.28, 0.28]) {
      b.post("body", 0.15, 0.9, [x, 0.45, -0.05], 0.12, [-0.15, 0, 0])
        .ring("accent", 0.15, 0.04, [x, 0.88, -0.12], [half, 0, 0])
        .post("glow", 0.1, 0.05, [x, 0.9, -0.12]);
    }
    return { builder: b };
  },
};

/** Sensors are the head. */
const sensorShapes: Record<string, () => PartShape> = {
  optics: () => {
    const b = new Builder()
      .post("metal", 0.12, 0.2, [0, 0.05, 0])
      .box("body", [0.5, 0.32, 0.42], [0, 0.3, 0])
      .box("metal", [0.42, 0.18, 0.06], [0, 0.3, 0.22]);
    b.tube("glow", 0.075, 0.06, [-0.1, 0.32, 0.26]).tube("glow", 0.05, 0.06, [0.1, 0.32, 0.26]);
    b.post("metal", 0.015, 0.4, [0.2, 0.62, -0.1]);
    return { builder: b };
  },
  marksman: () => ({
    builder: new Builder()
      .post("metal", 0.12, 0.2, [0, 0.05, 0])
      .wedge("body", [0.46, 0.34, 0.6], 0.7, [0, 0.32, 0])
      .tube("metal", 0.12, 0.5, [0, 0.34, 0.35], 0.09)
      .tube("glow", 0.07, 0.05, [0, 0.34, 0.61])
      .box("accent", [0.06, 0.2, 0.5], [0.27, 0.42, 0]),
  }),
  listener: () => ({
    builder: new Builder()
      .post("metal", 0.08, 0.32, [0, 0.1, -0.13])
      .bowl("body", 0.42, 1.1, [0, 0.45, 0.32], [half, 0, 0])
      .tube("metal", 0.03, 0.5, [0, 0.45, 0.15])
      .ball("glow", 0.08, [0, 0.45, 0.42]),
  }),
};

/** Modules sit on the torso, which is centered at the origin. */
const moduleShapes: Record<string, () => PartShape> = {
  plates: () => {
    const b = new Builder().box("body", [0.8, 0.5, 0.1], [0, 0.18, 0.56], [-0.12, 0, 0]);
    bothSides((s) => {
      b.box("body", [0.12, 0.72, 0.8], [s * 0.72, 0.12, 0], [0, 0, s * -0.1]);
      for (const y of [0, 0.32]) {
        b.ball("metal", 0.05, [s * 0.3, y, 0.64]);
      }
    });
    return { builder: b, smoke: [new THREE.Vector3(0, 0.18, 0.62)] };
  },
  mirror: () => {
    const b = new Builder();
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        b.box("accent", [0.24, 0.2, 0.05], [-0.27 + i * 0.27, -0.12 + j * 0.24, 0.56], [-0.1, (i - 1) * 0.2, 0]);
      }
    }
    return { builder: b };
  },
  mesh: () => {
    const b = new Builder();
    for (let i = 0; i < 5; i++) {
      b.box("metal", [0.035, 0.85, 0.035], [-0.44 + i * 0.22, 0.05, 0.6]);
      b.box("accent", [0.98, 0.035, 0.035], [0, -0.32 + i * 0.19, 0.6]);
    }
    return { builder: b };
  },
  bubble: () => ({
    builder: new Builder()
      .post("metal", 0.14, 0.24, [0.42, 0.6, 0.1])
      .ring("accent", 0.22, 0.05, [0.42, 0.78, 0.1], [half, 0, 0])
      .ball("glow", 0.13, [0.42, 0.8, 0.1]),
  }),
  tender: () => ({
    builder: new Builder()
      .box("body", [0.3, 0.16, 0.3], [1.15, 1.05, 0])
      .ring("accent", 0.24, 0.03, [1.15, 1.16, 0], [half, 0, 0])
      .ball("glow", 0.07, [1.15, 1.02, 0.17]),
  }),
  governor: () => {
    const b = new Builder().box("accent", [0.34, 0.3, 0.2], [-0.4, 0.5, 0.36]);
    b.ball("glow", 0.08, [-0.4, 0.5, 0.48]);
    for (const x of [-0.54, -0.38]) {
      b.post("metal", 0.06, 0.6, [x, 0.75, -0.1], 0.07, [-0.3, 0, 0]);
    }
    return { builder: b };
  },
};

const allShapes: Record<string, () => PartShape> = {
  ...weaponShapes,
  ...legShapes,
  ...generatorShapes,
  ...radiatorShapes,
  ...sensorShapes,
  ...moduleShapes,
};

export function partShape(modelId: string): PartShape {
  const create = allShapes[modelId];
  if (create === undefined) {
    throw new Error(`There is no shape for ${modelId}`);
  }
  return create();
}

export function hasShape(modelId: string): boolean {
  return modelId in allShapes;
}

/** The torso, centered at the origin.  Each maker has its own style. */
export function torsoShape(style: string): Builder {
  const b = new Builder();
  const seam = (slot: Slot, y: number) =>
    b.box(slot, [1.02, 0.05, 0.86], [0, y, 0]);
  switch (style) {
    case "scrap":
      b.box("body", [1.05, 0.9, 0.8], [0, 0.05, 0], [0, 0, 0.03])
        .box("metal", [0.7, 0.3, 0.6], [0, -0.5, 0])
        .box("body", [0.5, 0.4, 0.12], [0.24, 0.24, 0.42], [0, 0, 0.12])
        .box("accent", [0.36, 0.26, 0.1], [-0.3, 0.3, 0.42], [0, 0, -0.2])
        .box("metal", [1.3, 0.16, 0.3], [0, 0.42, 0]);
      break;
    case "foundry":
      b.wedge("body", [1.35, 1.0, 1.0], 0.78, [0, 0.05, 0])
        .box("metal", [0.8, 0.34, 0.7], [0, -0.52, 0])
        .box("metal", [1.5, 0.24, 0.6], [0, 0.44, 0])
        .box("glow", [0.7, 0.05, 0.06], [0, 0.32, 0.47])
        .box("accent", [0.16, 0.7, 0.1], [0.5, 0.05, 0.48], [-0.1, 0, 0])
        .box("accent", [0.16, 0.7, 0.1], [-0.5, 0.05, 0.48], [-0.1, 0, 0]);
      break;
    case "storm":
      b.post("body", 0.36, 0.95, [0, 0.08, 0], 0.6)
        .post("metal", 0.26, 0.34, [0, -0.5, 0])
        .box("metal", [1.35, 0.14, 0.24], [0, 0.42, 0])
        .ring("glow", 0.5, 0.03, [0, 0.2, 0], [half, 0, 0])
        .wedge("accent", [0.3, 0.6, 0.12], 0.3, [0, 0.25, 0.5]);
      break;
    case "port":
      b.wedge("body", [1.0, 1.0, 0.78], 1.2, [0, 0.05, 0])
        .post("metal", 0.28, 0.34, [0, -0.5, 0])
        .box("metal", [1.35, 0.14, 0.34], [0, 0.46, 0])
        .box("glow", [0.05, 0.6, 0.06], [0.4, 0.1, 0.42])
        .box("glow", [0.05, 0.6, 0.06], [-0.4, 0.1, 0.42])
        .box("accent", [1.1, 0.1, 0.82], [0, -0.3, 0]);
      break;
    default:
      b.box("body", [1.05, 0.88, 0.76], [0, 0.05, 0])
        .box("metal", [0.72, 0.32, 0.6], [0, -0.5, 0])
        .box("metal", [1.35, 0.18, 0.34], [0, 0.42, 0])
        .box("accent", [0.3, 0.5, 0.06], [0.3, 0.1, -0.4])
        .wedge("body", [0.6, 0.3, 0.5], 0.7, [0, 0.55, 0.05]);
      seam("metal", 0.2);
      seam("accent", -0.3);
  }
  return b;
}

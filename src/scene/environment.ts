// The places where fights happen, built from simple shapes.

import * as THREE from "three";
import type { Area } from "../rules/areas.ts";
import { Builder, createMaterials, disposeTree, palettes, type Palette } from "./build.ts";
import type { Effects } from "./effects.ts";
import { partShape, torsoShape } from "./partModels.ts";
import { weatherGround } from "./surface.ts";

interface Look {
  skyTop: number;
  skyHorizon: number;
  sun: number;
  sunStrength: number;
  sunPosition: [number, number, number];
  fill: number;
  fillGround: number;
  fillStrength: number;
  ground: number;
  groundRoughness: number;
  fogNear: number;
  fogFar: number;
}

const looks: Record<Area["id"], Look> = {
  scrapfields: {
    skyTop: 0x3f5a80,
    skyHorizon: 0xf2ad6b,
    sun: 0xffc98a,
    sunStrength: 3.4,
    sunPosition: [-9, 8, 5],
    fill: 0x9fb4d8,
    fillGround: 0x7a4c2c,
    fillStrength: 1.9,
    ground: 0xa8744a,
    groundRoughness: 1,
    fogNear: 26,
    fogFar: 95,
  },
  foundry: {
    skyTop: 0x17100f,
    skyHorizon: 0x8a3216,
    sun: 0xff9a5c,
    sunStrength: 2.4,
    sunPosition: [8, 9, 3],
    fill: 0xc49a8a,
    fillGround: 0xc4501f,
    fillStrength: 2.3,
    ground: 0x4a3d39,
    groundRoughness: 0.85,
    fogNear: 18,
    fogFar: 72,
  },
  stormworks: {
    skyTop: 0x101a24,
    skyHorizon: 0x4f7182,
    sun: 0xb4d8ee,
    sunStrength: 2.1,
    sunPosition: [-6, 11, 4],
    fill: 0x7ba6bd,
    fillGround: 0x35566a,
    fillStrength: 2.3,
    ground: 0x2c4450,
    groundRoughness: 0.28,
    fogNear: 16,
    fogFar: 66,
  },
  port: {
    skyTop: 0x4f8fc8,
    skyHorizon: 0xfbe3c8,
    sun: 0xfff1d8,
    sunStrength: 3.3,
    sunPosition: [7, 12, 6],
    fill: 0xcfe4f7,
    fillGround: 0xcabfae,
    fillStrength: 1.4,
    ground: 0xc9c5ba,
    groundRoughness: 0.8,
    fogNear: 34,
    fogFar: 130,
  },
};

/** A repeatable random number generator, so that places do not change. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

type Animate = (seconds: number, time: number) => void;

export class Environment {
  readonly root = new THREE.Group();
  readonly fog: THREE.Fog;
  private readonly animations: Animate[] = [];
  private readonly sun: THREE.DirectionalLight;
  private readonly sunStrength: number;
  private readonly fill: THREE.HemisphereLight;
  private readonly sky: THREE.Mesh;
  private reflections: THREE.WebGLRenderTarget | null = null;
  private readonly effects: Effects;
  private readonly random: () => number;
  private time = 0;
  private flash = 0;

  constructor(area: Area["id"], effects: Effects) {
    this.effects = effects;
    this.random = seeded({ scrapfields: 11, foundry: 23, stormworks: 37, port: 53 }[area]);
    const look = looks[area];
    this.fog = new THREE.Fog(look.skyHorizon, look.fogNear, look.fogFar);

    this.sunStrength = look.sunStrength;
    this.sun = new THREE.DirectionalLight(look.sun, look.sunStrength);
    this.sun.position.set(...look.sunPosition);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    const { camera } = this.sun.shadow;
    camera.left = camera.bottom = -9;
    camera.right = camera.top = 9;
    camera.far = 40;
    this.fill = new THREE.HemisphereLight(look.fill, look.fillGround, look.fillStrength);
    // A soft light from behind the camera, so that nothing important is black.
    const front = new THREE.DirectionalLight(look.fill, look.fillStrength * 0.75);
    front.position.set(3, 5, 12);
    this.sky = this.createSky(look);
    this.root.add(this.sun, this.fill, front, this.sky, this.createGround(look));

    switch (area) {
      case "scrapfields":
        this.buildScrapfields();
        break;
      case "foundry":
        this.buildFoundry();
        break;
      case "stormworks":
        this.buildStormworks();
        break;
      case "port":
        this.buildPort();
        break;
    }
  }

  update(seconds: number): void {
    this.time += seconds;
    this.flash = Math.max(0, this.flash - seconds * 5);
    this.sun.intensity = this.sunStrength * (1 + this.flash * 3);
    this.animations.forEach((animate) => animate(seconds, this.time));
  }

  /** Lights up everything for a moment. */
  lightning(): void {
    this.flash = 1;
  }

  dispose(): void {
    disposeTree(this.root);
    this.sun.shadow.map?.dispose();
    this.reflections?.dispose();
  }

  /** What shiny surfaces reflect here: the sky, and the color of the ground. */
  createReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
    const surroundings = new THREE.Scene();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(100, 24),
      new THREE.MeshBasicMaterial({ color: this.fill.groundColor.clone().multiplyScalar(0.5) }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2;
    surroundings.add(this.sky.clone(), floor);
    const generator = new THREE.PMREMGenerator(renderer);
    this.reflections?.dispose();
    this.reflections = generator.fromScene(surroundings, 0.02, 0.1, 300);
    generator.dispose();
    disposeTree(floor);
    return this.reflections.texture;
  }

  private between(low: number, high: number): number {
    return low + this.random() * (high - low);
  }

  private createSky(look: Look): THREE.Mesh {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(150, 24, 12),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(look.skyTop) },
          horizon: { value: new THREE.Color(look.skyHorizon) },
          sun: { value: new THREE.Color(look.sun) },
          sunDirection: {
            value: new THREE.Vector3(look.sunPosition[0], 1.6, -16).normalize(),
          },
        },
        vertexShader: `
varying vec3 vDirection;
void main() {
  vDirection = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
        fragmentShader: `
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 sun;
uniform vec3 sunDirection;
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  float height = pow(clamp(direction.y, 0.0, 1.0), 0.55);
  vec3 color = mix(horizon, top, height);
  float glow = max(0.0, dot(direction, sunDirection));
  color += sun * (pow(glow, 24.0) * 0.35 + pow(glow, 900.0) * 1.2);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      }),
    );
    return sky;
  }

  private createGround(look: Look): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(220, 220, 72, 72);
    geometry.rotateX(-Math.PI / 2);
    const points = geometry.getAttribute("position");
    const colors = new Float32Array(points.count * 3);
    const color = new THREE.Color();
    const flat = look.groundRoughness < 0.9;
    for (let i = 0; i < points.count; i++) {
      const [x, z] = [points.getX(i), points.getZ(i)];
      const distance = Math.hypot(x, z);
      const rise = Math.max(0, (distance - 12) / 30);
      const height = flat ? 0 : (this.random() - 0.35) * 1.5 * Math.min(1.6, rise);
      points.setY(i, height);
      color.set(look.ground).multiplyScalar(0.86 + this.random() * 0.24);
      colors.set([color.r, color.g, color.b], i * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const ground = new THREE.Mesh(
      geometry,
      weatherGround(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: look.groundRoughness,
          metalness: flat && look.groundRoughness < 0.5 ? 0.35 : 0,
        }),
      ),
    );
    ground.receiveShadow = true;
    return ground;
  }

  private place(builder: Builder, palette: Palette): THREE.Group {
    const group = builder.build(createMaterials(palette));
    this.root.add(group);
    return group;
  }

  /** A spot around the arena, away from the camera's side. */
  private around(near: number, far: number, spreadAngle = 2.5): [number, number] {
    const angle = Math.PI / 2 + (this.random() - 0.5) * spreadAngle;
    const distance = this.between(near, far);
    return [Math.cos(angle) * distance, -Math.sin(angle) * distance];
  }

  /** Sends small lights drifting through the air. */
  private drift(color: number, perSecond: number, rise: number, size: number): void {
    let owed = 0;
    this.animations.push((seconds) => {
      owed += perSecond * seconds;
      while (owed >= 1) {
        owed -= 1;
        this.effects.ember(
          new THREE.Vector3((Math.random() - 0.5) * 22, Math.random() * 6, (Math.random() - 0.7) * 20),
          new THREE.Vector3((Math.random() - 0.3) * 1.2, rise * (0.5 + Math.random()), (Math.random() - 0.5) * 0.6),
          color,
          size * (0.6 + Math.random() * 0.8),
          2.5 + Math.random() * 2,
        );
      }
    });
  }

  private chimneySmoke(x: number, y: number, z: number, color: number): void {
    let wait = 0;
    this.animations.push((seconds) => {
      wait -= seconds;
      if (wait <= 0) {
        wait = 0.4;
        this.effects.puff(new THREE.Vector3(x, y, z), {
          color,
          size: 2.2,
          rise: 1.8,
          alpha: 0.4,
          life: 4,
        });
      }
    });
  }

  private buildScrapfields(): void {
    // Heaps of wreckage
    const heaps = new Builder();
    for (let i = 0; i < 15; i++) {
      const [x, z] = this.around(13, 42);
      const size = this.between(1.4, 4);
      for (let j = 0; j < 11; j++) {
        const [dx, height, dz] = [
          this.between(-size, size),
          this.between(0, size * 0.55),
          this.between(-size, size),
        ];
        // A heap is lower at its edge, so that nothing there hangs in the air.
        const top = Math.max(0.3, size * 0.55 - Math.hypot(dx, dz) * 0.8);
        const at: [number, number, number] = [x + dx, Math.min(height, top), z + dz];
        const turn: [number, number, number] = [this.random() * 3, this.random() * 3, this.random() * 3];
        const slot = (["body", "metal", "body", "accent"] as const)[j % 4]!;
        if (j % 3 === 0) {
          heaps.post(slot, this.between(0.2, 0.6), this.between(1, 3), at, undefined, turn);
        } else {
          heaps.box(slot, [this.between(0.5, 2.2), this.between(0.2, 1), this.between(0.5, 1.8)], at, turn);
        }
      }
    }
    this.place(heaps, { body: 0x9a5a36, metal: 0x5c5550, accent: 0xb99a5a, glow: 0xffb03a });

    // The player's ship, broken in half at the end of a long scar
    const lean = 1.32;
    /** The middle of the hull, at a distance along it. */
    const along = (distance: number): [number, number, number] => [
      -Math.sin(lean) * distance,
      Math.cos(lean) * distance,
      0,
    ];
    const ship = new Builder()
      .post("body", 2.1, 9, [0, 0, 0], 2.1, [0, 0, lean])
      .post("metal", 2.15, 0.5, along(2), 2.15, [0, 0, lean])
      .post("accent", 2.13, 0.5, along(-1.6), 2.13, [0, 0, lean])
      .box("body", [3, 0.25, 5.4], [-2.6, 0.2, 0], [0, 0.4, 0.25])
      .post("metal", 1, 1.4, [-5, -1.2, 0], 1.5, [0, 0, 1.32]);
    const wreck = this.place(ship, palettes.survey);
    wreck.position.set(-11, 1.4, -22);
    wreck.rotation.y = 0.6;
    this.chimneySmoke(-14, 3, -22, 0x3c3431);

    // Ribs of something much larger.  Both ends of each one are in the ground.
    const ribs = new Builder();
    const buried = 0.2;
    for (let i = 0; i < 6; i++) {
      ribs.add(
        "metal",
        new THREE.TorusGeometry(9 - i * 0.7, 0.42, 6, 20, Math.PI + 2 * buried),
        [16 + i * 1.5, -0.5, -30 - i * 4.5],
        [0, 0.35, -buried],
      );
    }
    for (let i = 0; i < 7; i++) {
      const x = -70 + i * 24 + this.between(-6, 6);
      ribs.wedge("body", [this.between(14, 26), this.between(8, 17), 14], 0.7, [x, 4, -88]);
    }
    this.place(ribs, { body: 0x9a6242, metal: 0x6a5142, accent: 0, glow: 0 });
    this.drift(0xffc98a, 9, 0.15, 0.05);
  }

  private buildFoundry(): void {
    const works = new Builder();
    // Channels of molten metal
    for (const [x, z, length, turn] of [
      [-9, -10, 40, 0.12],
      [10, -14, 44, -0.1],
      [0, -26, 60, Math.PI / 2],
    ] as const) {
      works
        .box("glow", [1.6, 0.06, length], [x, 0.05, z], [0, turn, 0])
        .box("metal", [0.4, 0.5, length], [x - Math.cos(turn) * 1, 0.2, z + Math.sin(turn)], [0, turn, 0])
        .box("metal", [0.4, 0.5, length], [x + Math.cos(turn) * 1, 0.2, z - Math.sin(turn)], [0, turn, 0]);
    }
    // Chimneys and sheds
    for (let i = 0; i < 9; i++) {
      const x = -42 + i * 10.5 + this.between(-2, 2);
      const z = -44 + this.between(-9, 7);
      const height = this.between(12, 27);
      works
        .post("body", 2.2, height, [x, height / 2, z], 1.4)
        .ring("accent", 1.75, 0.22, [x, height * 0.72, z], [Math.PI / 2, 0, 0])
        .ring("glow", 1.4, 0.16, [x, height, z], [Math.PI / 2, 0, 0])
        .box("metal", [8, this.between(4, 8), 6], [x + 4, 2.5, z + 5]);
      if (i % 3 === 1) {
        this.chimneySmoke(x, height + 1, z, 0x352623);
      }
    }
    // A crane with a ladle
    works
      .box("metal", [0.9, 13, 0.9], [-15, 6.5, -20])
      .box("metal", [0.9, 13, 0.9], [15, 6.5, -20])
      .box("accent", [32, 1, 1.3], [0, 12.6, -20]);
    // The rail that carries the line of robots, from one shed to the other
    works.box("metal", [56, 0.4, 0.35], [1, 8.7, -15]);
    for (const x of [-20, -7, 7, 20]) {
      // The posts are behind the line, so that the robots can pass.
      works
        .box("metal", [0.45, 9, 0.45], [x, 4.5, -16.6])
        .box("metal", [0.35, 0.35, 2], [x, 9, -15.8]);
    }
    for (const x of [-26, 28]) {
      works
        .box("body", [5, 10, 5], [x, 5, -15])
        .box("accent", [5.5, 0.5, 5.5], [x, 10.1, -15]);
    }
    const palette = { body: 0x4a3c39, metal: 0x2f2826, accent: 0x9c3a22, glow: 0xff5a14 };
    this.place(works, palette);
    const ladle = this.place(
      new Builder()
        .post("metal", 1.5, 2.4, [0, -3.4, 0], 2.1)
        .post("glow", 1.8, 0.1, [0, -2.2, 0])
        .post("metal", 0.08, 3, [-1.6, -1.2, 0])
        .post("metal", 0.08, 3, [1.6, -1.2, 0]),
      palette,
    );
    ladle.position.set(4, 12, -20);
    this.animations.push((_, time) => {
      ladle.position.x = Math.sin(time * 0.13) * 9;
      ladle.rotation.z = Math.sin(time * 0.9) * 0.04;
    });

    // Unfinished copies of the player's robot, moving along a line
    const line = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const torso = torsoShape("survey").build(createMaterials(palettes.survey));
      torso.position.set(-24 + i * 6, 5, -15);
      const hook = new Builder()
        .post("metal", 0.05, 3, [0, 2, 0])
        .box("metal", [0.8, 0.22, 0.6], [0, 3.45, 0])
        .build(createMaterials(palette));
      torso.add(hook);
      line.add(torso);
    }
    this.root.add(line);
    this.animations.push((seconds) => {
      for (const torso of line.children) {
        // It goes from the end to the start inside the sheds, where nobody sees it.
        torso.position.x += seconds * 0.7;
        if (torso.position.x > 28) {
          torso.position.x -= 54;
        }
      }
    });
    this.drift(0xff7a2a, 26, 1.4, 0.07);
  }

  private buildStormworks(): void {
    const works = new Builder();
    const dishes = [[-13, -19], [15, -25], [23, -17]] as const;
    // Insulator towers
    const taken: (readonly [number, number])[] = [...dishes];
    for (let i = 0; i < 11; i++) {
      let spot: [number, number];
      do {
        spot = this.around(12, 40, 2.8);
      } while (taken.some(([x, z]) => Math.hypot(x - spot[0], z - spot[1]) < 4));
      taken.push(spot);
      const [x, z] = spot;
      const height = this.between(4, 11);
      works.post("metal", 0.5, height, [x, height / 2, z], 0.3);
      for (let j = 0; j < 5; j++) {
        works.post("body", 0.95, 0.22, [x, height * (0.35 + j * 0.13), z], 0.7);
      }
      works.ball("glow", 0.4, [x, height + 0.3, z]);
    }
    // Pylons with cables
    const tops: THREE.Vector3[] = [];
    for (let i = 0; i < 5; i++) {
      const x = -44 + i * 22;
      const z = -36 - (i % 2) * 9;
      for (const s of [-1, 1]) {
        works
          .box("metal", [0.4, 21, 0.4], [x + s * 1.7, 10, z], [0, 0, s * 0.11])
          // The lower one is longer, because the legs are farther apart there.
          .box("metal", [0.25, s < 0 ? 6.4 : 5, 0.25], [x, 5 + s * 2, z], [0, 0, s * 0.9]);
      }
      works.box("metal", [9, 0.4, 0.5], [x, 17.5, z]).box("accent", [0.5, 1.6, 0.5], [x + 4, 16.6, z]);
      tops.push(new THREE.Vector3(x + 4, 15.8, z));
    }
    // A flooded turbine hall
    works
      .box("body", [26, 9, 9], [9, 3, -56])
      .post("body", 5, 13, [-18, 5, -50], 3.8)
      .post("body", 5, 13, [-29, 5, -54], 3.8);
    this.place(works, { body: 0x4d6976, metal: 0x2b3a43, accent: 0x9fc6cf, glow: 0x66d4ff });
    const points: THREE.Vector3[] = [];
    for (let i = 1; i < tops.length; i++) {
      const [from, to] = [tops[i - 1]!, tops[i]!];
      for (let j = 0; j < 10; j++) {
        for (const t of [j / 10, (j + 1) / 10]) {
          const point = from.clone().lerp(to, t);
          point.y -= Math.sin(t * Math.PI) * 3;
          points.push(point);
        }
      }
    }
    this.root.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: 0x1a242b }),
      ),
    );

    // Dishes that all point straight up
    for (const [x, z] of dishes) {
      const dish = this.place(
        new Builder()
          .post("metal", 0.35, 3, [0, 1.5, 0])
          .bowl("body", 2.4, 1, [0, 5.3, 0])
          .post("metal", 0.06, 1.6, [0, 3.7, 0])
          .ball("glow", 0.16, [0, 4.6, 0]),
        { body: 0x9fb7be, metal: 0x3a4a52, accent: 0, glow: 0xff5a5a },
      );
      dish.position.set(x, 0, z);
      this.animations.push((seconds) => {
        dish.rotation.y += seconds * 0.12;
      });
    }

    // Rain
    const drops = 420;
    const positions = new Float32Array(drops * 6);
    const place = (i: number, y: number): void => {
      const x = (Math.random() - 0.5) * 30;
      const z = (Math.random() - 0.62) * 30;
      positions.set([x, y, z, x + 0.08, y + 0.75, z], i * 6);
    };
    for (let i = 0; i < drops; i++) {
      place(i, Math.random() * 15);
    }
    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.BufferAttribute(positions, 3);
    geometry.setAttribute("position", attribute);
    const rain = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color: 0xa9cfe0, transparent: true, opacity: 0.32 }),
    );
    rain.frustumCulled = false;
    this.root.add(rain);
    let nextFlash = 5;
    this.animations.push((seconds) => {
      const fall = seconds * 24;
      for (let i = 0; i < drops; i++) {
        const y = positions[i * 6 + 1]! - fall;
        if (y < 0) {
          place(i, 15);
        } else {
          positions[i * 6 + 1] = y;
          positions[i * 6 + 4] = y + 0.75;
        }
      }
      attribute.needsUpdate = true;
      nextFlash -= seconds;
      if (nextFlash <= 0) {
        nextFlash = 5 + Math.random() * 9;
        this.flash = 0.4;
      }
    });
  }

  private buildPort(): void {
    const port = new Builder();
    // Markings on the ground
    for (let i = 0; i < 12; i++) {
      port.box("accent", [0.3, 0.03, 2.4], [-7.5, 0.02, 6 - i * 4.6]).box("accent", [0.3, 0.03, 2.4], [7.5, 0.02, 6 - i * 4.6]);
      port.post("glow", 0.12, 0.2, [-8.4, 0.1, 6 - i * 4.6]).post("glow", 0.12, 0.2, [8.4, 0.1, 6 - i * 4.6]);
    }
    // Containers in perfect stacks
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        if (this.random() < 0.8) {
          const slot = (["body", "metal", "accent"] as const)[(i + j) % 3]!;
          port.box(slot, [5.6, 2.3, 2.4], [-19 - (i % 2) * 6.4, 1.2 + j * 2.4, -10 - i * 5]);
          port.box(slot, [5.6, 2.3, 2.4], [20 + (i % 2) * 6.4, 1.2 + j * 2.4, -12 - i * 5]);
        }
      }
    }
    // The control tower
    port
      .post("body", 1.7, 21, [-24, 10.5, -52], 1.2)
      .post("body", 2.6, 1.4, [-24, 21, -52], 4)
      .post("metal", 3.8, 1.8, [-24, 22.5, -52], 4.2)
      .post("body", 4.4, 0.6, [-24, 23.7, -52], 3.4)
      .post("metal", 0.12, 6, [-24, 27, -52]);
    // The last ship, on its pad
    port
      .post("metal", 9, 1.2, [9, 0.6, -58], 8)
      .post("body", 3.1, 20, [9, 13.5, -58])
      .add("body", new THREE.ConeGeometry(3.1, 8.5, 16), [9, 27.7, -58])
      .post("accent", 3.15, 1.1, [9, 20, -58])
      .post("metal", 2.7, 2.4, [9, 2.9, -58], 1.8)
      .box("metal", [1.6, 31, 1.6], [16.5, 15.5, -58])
      .box("metal", [6, 0.5, 1.2], [13.4, 24, -58])
      .box("metal", [6, 0.5, 1.2], [13.4, 13, -58]);
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3 + 0.5;
      port.wedge("accent", [0.4, 7, 4], 0.35, [9 + Math.sin(angle) * 3.7, 5, -58 + Math.cos(angle) * 3.7], [0, angle, 0]);
    }
    this.place(port, { body: 0xeeeae0, metal: 0x8a949b, accent: 0xe8a92a, glow: 0x73ffb4 });

    // Dock workers in rows, all facing the arena
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const worker = new THREE.Group();
      const materials = createMaterials(palettes.port);
      const torso = torsoShape("port").build(materials);
      torso.position.y = 1.9;
      const head = partShape("optics").builder.build(materials);
      head.position.y = 2.45;
      worker.add(partShape("walker").builder.build(materials), torso, head);
      worker.position.set(side * 11, 0, -4 - Math.floor(i / 2) * 4.4);
      worker.lookAt(0, 0, -2);
      worker.scale.setScalar(0.85);
      this.root.add(worker);
      this.animations.push((_, time) => {
        head.rotation.y = Math.sin(time * 0.5 + i) * 0.25;
      });
    }
    // The pickets, passing overhead
    for (let i = 0; i < 5; i++) {
      const picket = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.5),
        new THREE.MeshBasicMaterial({ color: 0xff4a3a, fog: false }),
      );
      this.root.add(picket);
      this.animations.push((_, time) => {
        const t = ((time * 0.012 + i / 5) % 1) * 2 - 1;
        picket.position.set(t * 110, 62 - t * t * 34, -80);
      });
    }
    this.drift(0xfff2d0, 5, 0.2, 0.05);
  }
}

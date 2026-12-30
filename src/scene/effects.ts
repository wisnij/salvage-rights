// Particles, beams, projectiles, explosions, and debris.

import * as THREE from "three";
import type { DamageType } from "../rules/parts.ts";

export const damageColors: Record<DamageType, number> = {
  kinetic: 0xffd27a,
  thermal: 0xff6a24,
  blast: 0xff9a3c,
  shock: 0x7ad8ff,
};

interface Particle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  size: number;
  growth: number;
  gravity: number;
  drag: number;
  life: number;
  age: number;
  alpha: number;
}

const vertexShader = `
attribute float size;
attribute vec4 tint;
uniform float scale;
varying vec4 vTint;
void main() {
  vTint = tint;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * scale / max(0.1, -view.z);
  gl_Position = projectionMatrix * view;
}`;

const fragmentShader = `
varying vec4 vTint;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(vTint.rgb, vTint.a * a);
  #include <colorspace_fragment>
}`;

/** A fixed number of particles drawn in one call. */
class ParticlePool {
  readonly points: THREE.Points;
  private readonly particles: Particle[] = [];
  private readonly capacity: number;
  private readonly positions: THREE.BufferAttribute;
  private readonly sizes: THREE.BufferAttribute;
  private readonly tints: THREE.BufferAttribute;
  readonly material: THREE.ShaderMaterial;

  constructor(capacity: number, blending: THREE.Blending) {
    this.capacity = capacity;
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.sizes = new THREE.BufferAttribute(new Float32Array(capacity), 1);
    this.tints = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4);
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("size", this.sizes);
    geometry.setAttribute("tint", this.tints);
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { scale: { value: 500 } },
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
  }

  add(options: Partial<Particle> & { position: THREE.Vector3 }): void {
    if (this.particles.length >= this.capacity) {
      this.particles.shift();
    }
    this.particles.push({
      velocity: new THREE.Vector3(),
      color: new THREE.Color(0xffffff),
      size: 0.2,
      growth: 0,
      gravity: 0,
      drag: 0,
      life: 0.6,
      age: 0,
      alpha: 1,
      ...options,
      position: options.position.clone(),
    });
  }

  update(seconds: number): void {
    let count = 0;
    for (const p of this.particles) {
      p.age += seconds;
      if (p.age >= p.life) {
        continue;
      }
      p.velocity.y -= p.gravity * seconds;
      p.velocity.multiplyScalar(Math.max(0, 1 - p.drag * seconds));
      p.position.addScaledVector(p.velocity, seconds);
      p.size += p.growth * seconds;
      const fade = 1 - p.age / p.life;
      this.positions.setXYZ(count, p.position.x, p.position.y, p.position.z);
      this.sizes.setX(count, p.size);
      this.tints.setXYZW(count, p.color.r, p.color.g, p.color.b, p.alpha * fade);
      this.particles[count] = p;
      count += 1;
    }
    this.particles.length = count;
    this.points.geometry.setDrawRange(0, count);
    this.positions.needsUpdate = true;
    this.sizes.needsUpdate = true;
    this.tints.needsUpdate = true;
  }
}

interface Beam {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  age: number;
  width: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: () => THREE.Vector3;
  height: number;
  life: number;
  age: number;
  trail: (position: THREE.Vector3) => void;
}

interface Debris {
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  smokes: boolean;
}

/** An object on its way from one robot to the other. */
interface Flight {
  object: THREE.Object3D;
  from: THREE.Vector3;
  to: () => THREE.Vector3;
  life: number;
  age: number;
  onArrive: () => void;
}

interface Ring {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  age: number;
  size: number;
}

function spread(amount: number): THREE.Vector3 {
  return new THREE.Vector3(
    (Math.random() - 0.5) * 2 * amount,
    (Math.random() - 0.5) * 2 * amount,
    (Math.random() - 0.5) * 2 * amount,
  );
}

export class Effects {
  readonly root = new THREE.Group();
  /** How much the camera should shake, from 0 to 1. */
  shake = 0;
  private readonly glow = new ParticlePool(700, THREE.AdditiveBlending);
  private readonly smoke = new ParticlePool(260, THREE.NormalBlending);
  private readonly light = new THREE.PointLight(0xffffff, 0, 16, 1.6);
  private beams: Beam[] = [];
  private projectiles: Projectile[] = [];
  private debris: Debris[] = [];
  private rings: Ring[] = [];
  private flights: Flight[] = [];
  private delayed: { seconds: number; action: () => void }[] = [];
  private readonly beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 7, 1, true);
  private readonly ringGeometry = new THREE.RingGeometry(0.82, 1, 40);
  private readonly shellGeometry = new THREE.CapsuleGeometry(0.07, 0.24, 3, 8);
  private readonly ballGeometry = new THREE.IcosahedronGeometry(0.2, 1);
  private readonly chunkGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly chunkMaterial = new THREE.MeshStandardMaterial({
    color: 0x3a3532,
    roughness: 0.8,
    flatShading: true,
  });

  constructor() {
    this.beamGeometry.rotateX(Math.PI / 2);
    this.shellGeometry.rotateX(Math.PI / 2);
    this.root.add(this.smoke.points, this.glow.points, this.light);
  }

  /** Keeps the size of particles correct for the size of the view. */
  setScale(scale: number): void {
    this.glow.material.uniforms.scale!.value = scale;
    this.smoke.material.uniforms.scale!.value = scale;
  }

  after(seconds: number, action: () => void): void {
    this.delayed.push({ seconds, action });
  }

  addShake(amount: number): void {
    this.shake = Math.min(1, this.shake + amount);
  }

  flash(position: THREE.Vector3, color: number, strength: number): void {
    this.light.position.copy(position);
    this.light.color.set(color);
    this.light.intensity = Math.max(this.light.intensity, strength);
  }

  sparks(position: THREE.Vector3, color: number, count: number, speed = 5): void {
    for (let i = 0; i < count; i++) {
      const velocity = spread(speed);
      velocity.y = Math.abs(velocity.y) * 0.8 + 1;
      this.glow.add({
        position,
        velocity,
        color: new THREE.Color(color),
        size: 0.1 + Math.random() * 0.12,
        gravity: 9,
        life: 0.35 + Math.random() * 0.5,
      });
    }
  }

  fire(position: THREE.Vector3, color: number, size: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.glow.add({
        position: position.clone().add(spread(size * 0.3)),
        velocity: spread(size * 1.6).setY(Math.random() * size * 2),
        color: new THREE.Color(color).offsetHSL(Math.random() * 0.05, 0, 0),
        size: size * (0.6 + Math.random() * 0.8),
        growth: size * 1.2,
        drag: 2,
        life: 0.22 + Math.random() * 0.35,
        alpha: 0.8,
      });
    }
  }

  puff(
    position: THREE.Vector3,
    options: {
      color?: number;
      size?: number;
      rise?: number;
      alpha?: number;
      life?: number;
      /** Added to the way that it rises. */
      push?: THREE.Vector3;
    } = {},
  ): void {
    const { color = 0x2c2826, size = 0.35, rise = 1, alpha = 0.45, life = 1.2, push } = options;
    const velocity = spread(0.25).setY(rise * (0.7 + Math.random() * 0.6));
    if (push !== undefined) {
      velocity.add(push);
    }
    this.smoke.add({
      position: position.clone().add(spread(0.08)),
      velocity,
      color: new THREE.Color(color),
      size,
      growth: size * 1.8,
      drag: 0.6,
      life: life * (0.7 + Math.random() * 0.6),
      alpha,
    });
  }

  ember(position: THREE.Vector3, velocity: THREE.Vector3, color: number, size: number, life: number): void {
    this.glow.add({ position, velocity, color: new THREE.Color(color), size, life, alpha: 0.8 });
  }

  ring(position: THREE.Vector3, color: number, size: number, flat = false): void {
    const mesh = new THREE.Mesh(
      this.ringGeometry,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.position.copy(position);
    if (flat) {
      mesh.rotation.x = -Math.PI / 2;
    }
    this.root.add(mesh);
    this.rings.push({ mesh, life: 0.4, age: 0, size });
  }

  explosion(position: THREE.Vector3, size: number, color = 0xff9a3c): void {
    this.fire(position, color, 0.55 * size, 12);
    this.sparks(position, 0xffd58a, Math.round(14 * size), 6);
    for (let i = 0; i < 5; i++) {
      this.puff(position, { size: 0.5 * size, rise: 1.6 });
    }
    this.ring(position, color, 2.2 * size);
    this.flash(position, color, 60 * size);
    this.addShake(0.22 * size);
  }

  beam(from: THREE.Vector3, to: THREE.Vector3, color: number, width: number, life = 0.22): void {
    const mesh = new THREE.Mesh(
      this.beamGeometry,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.position.copy(from).lerp(to, 0.5);
    mesh.lookAt(to);
    mesh.scale.set(width, width, from.distanceTo(to));
    this.root.add(mesh);
    this.beams.push({ mesh, life, age: 0, width });
  }

  /** A jagged bolt between two points. */
  bolt(from: THREE.Vector3, to: THREE.Vector3, color: number, width = 0.035): void {
    const segments = 9;
    for (let strand = 0; strand < 2; strand++) {
      let previous = from;
      for (let i = 1; i <= segments; i++) {
        const next = from.clone().lerp(to, i / segments);
        if (i < segments) {
          next.add(spread(from.distanceTo(to) * 0.05));
        }
        this.beam(previous, next, color, width, 0.16 + Math.random() * 0.14);
        previous = next;
      }
    }
  }

  projectile(
    kind: "tracer" | "shell" | "rocket" | "bomb" | "plasma",
    from: THREE.Vector3,
    to: () => THREE.Vector3,
    seconds: number,
  ): void {
    const looks = {
      tracer: { color: 0xffe0a0, scale: 0.7, height: 0 },
      shell: { color: 0xffc070, scale: 1.7, height: 0.15 },
      rocket: { color: 0xffb070, scale: 1.2, height: 0.9 },
      bomb: { color: 0x5a4a40, scale: 2.4, height: 3.6 },
      plasma: { color: 0xff7a30, scale: 1.5, height: 2.4 },
    } as const;
    const look = looks[kind];
    const mesh = new THREE.Mesh(
      kind === "plasma" ? this.ballGeometry : this.shellGeometry,
      new THREE.MeshBasicMaterial({ color: look.color }),
    );
    mesh.scale.setScalar(look.scale);
    mesh.position.copy(from);
    this.root.add(mesh);
    const trail = (position: THREE.Vector3): void => {
      if (kind === "rocket" || kind === "bomb") {
        this.puff(position, { color: 0x8a8078, size: 0.2, rise: 0.2, alpha: 0.35, life: 0.5 });
      }
      if (kind !== "bomb") {
        this.glow.add({
          position,
          color: new THREE.Color(kind === "plasma" ? 0xff5a18 : 0xffa040),
          size: kind === "plasma" ? 0.9 : 0.3,
          life: kind === "plasma" ? 0.3 : 0.14,
          alpha: 0.7,
        });
      }
    };
    this.projectiles.push({
      mesh,
      from: from.clone(),
      to,
      height: look.height * (kind === "rocket" ? 0.4 + Math.random() : 1),
      life: seconds,
      age: 0,
      trail,
    });
  }

  chunks(position: THREE.Vector3, count: number, size = 0.16): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.chunkGeometry, this.chunkMaterial);
      mesh.position.copy(position);
      mesh.scale.set(
        size * (0.5 + Math.random()),
        size * (0.3 + Math.random() * 0.6),
        size * (0.5 + Math.random()),
      );
      this.throwObject(mesh, 3.5, false);
    }
  }

  /** Throws an object into the air.  It lands, and later sinks away. */
  throwObject(mesh: THREE.Object3D, speed: number, smokes: boolean): void {
    this.root.attach(mesh);
    const velocity = spread(speed);
    velocity.y = speed * (0.8 + Math.random() * 0.7);
    this.debris.push({ mesh, velocity, spin: spread(7), age: 0, smokes });
  }

  /** Moves an object to a place that may move too. */
  flyObject(object: THREE.Object3D, to: () => THREE.Vector3, seconds: number, onArrive: () => void): void {
    this.root.attach(object);
    this.flights.push({ object, from: object.position.clone(), to, life: seconds, age: 0, onArrive });
  }

  /** Removes everything that is left over from a fight. */
  clear(): void {
    for (const { object } of this.flights) {
      object.removeFromParent();
    }
    this.flights = [];
    for (const { mesh } of [...this.beams, ...this.projectiles, ...this.debris, ...this.rings]) {
      mesh.removeFromParent();
    }
    this.beams = [];
    this.projectiles = [];
    this.debris = [];
    this.rings = [];
    this.delayed = [];
    this.shake = 0;
  }

  update(seconds: number): void {
    const due = this.delayed.filter((d) => (d.seconds -= seconds) <= 0);
    this.delayed = this.delayed.filter((d) => d.seconds > 0);
    due.forEach((d) => d.action());

    this.shake = Math.max(0, this.shake - seconds * 1.8);
    this.light.intensity *= Math.exp(-seconds * 11);

    this.beams = this.beams.filter((beam) => {
      beam.age += seconds;
      const left = 1 - beam.age / beam.life;
      if (left <= 0) {
        beam.mesh.removeFromParent();
        beam.mesh.material.dispose();
        return false;
      }
      beam.mesh.scale.x = beam.mesh.scale.y = beam.width * left;
      beam.mesh.material.opacity = left;
      return true;
    });

    this.rings = this.rings.filter((ring) => {
      ring.age += seconds;
      const t = ring.age / ring.life;
      if (t >= 1) {
        ring.mesh.removeFromParent();
        ring.mesh.material.dispose();
        return false;
      }
      ring.mesh.scale.setScalar(ring.size * (0.2 + 0.8 * Math.sqrt(t)));
      ring.mesh.material.opacity = 0.7 * (1 - t);
      return true;
    });

    this.projectiles = this.projectiles.filter((p) => {
      p.age += seconds;
      const t = p.age / p.life;
      if (t >= 1) {
        p.mesh.removeFromParent();
        (p.mesh.material as THREE.Material).dispose();
        return false;
      }
      const before = p.mesh.position.clone();
      p.mesh.position.copy(p.from).lerp(p.to(), t);
      p.mesh.position.y += Math.sin(t * Math.PI) * p.height;
      const ahead = p.mesh.position.clone().multiplyScalar(2).sub(before);
      p.mesh.lookAt(ahead);
      p.trail(p.mesh.position);
      return true;
    });

    const landed = this.flights.filter((flight) => {
      flight.age += seconds;
      const t = Math.min(1, flight.age / flight.life);
      flight.object.position.copy(flight.from).lerp(flight.to(), t);
      flight.object.position.y += Math.sin(t * Math.PI) * 1.3;
      flight.object.rotation.x += seconds * 9;
      flight.object.rotation.z += seconds * 6;
      if (seconds > 0) {
        this.sparks(flight.object.position, 0xffd58a, 2, 1.5);
      }
      return t >= 1;
    });
    this.flights = this.flights.filter((flight) => !landed.includes(flight));
    for (const { object, onArrive } of landed) {
      object.removeFromParent();
      onArrive();
    }

    this.debris = this.debris.filter((d) => {
      d.age += seconds;
      if (d.age > 7) {
        d.mesh.position.y -= seconds * 0.6;
        if (d.age > 9) {
          d.mesh.removeFromParent();
          return false;
        }
        return true;
      }
      if (d.velocity.lengthSq() > 0) {
        d.velocity.y -= 12 * seconds;
        d.mesh.position.addScaledVector(d.velocity, seconds);
        d.mesh.rotation.x += d.spin.x * seconds;
        d.mesh.rotation.y += d.spin.y * seconds;
        d.mesh.rotation.z += d.spin.z * seconds;
        if (d.mesh.position.y < 0.12 && d.velocity.y < 0) {
          d.mesh.position.y = 0.12;
          d.velocity.y *= -0.32;
          d.velocity.x *= 0.5;
          d.velocity.z *= 0.5;
          d.spin.multiplyScalar(0.4);
          if (d.velocity.lengthSq() < 0.6) {
            d.velocity.set(0, 0, 0);
          }
        }
      }
      if (d.smokes && Math.random() < seconds * 9) {
        this.puff(d.mesh.position, { size: 0.25, alpha: 0.35 });
      }
      return true;
    });

    this.glow.update(seconds);
    this.smoke.update(seconds);
  }
}

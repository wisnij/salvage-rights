// The worn look of surfaces: chipped paint, rust, dirt, panel seams, and rivets.

import * as THREE from "three";

/** "paint" chips off and shows metal.  "bare" is metal without paint. */
export type Finish = "paint" | "bare";

const mapSize = 64;
/** The noise repeats after this many units. */
const mapPeriod = 8;

/** A repeatable block of cloudy noise.  Reading it is much faster than making it. */
function createNoiseMap(): THREE.Data3DTexture {
  let seed = 7;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const sums = new Float32Array(mapSize ** 3);
  // Each layer has smaller spots than the one before, and shows less.
  for (const [cells, weight] of [[mapPeriod, 0.54], [mapPeriod * 2, 0.29], [mapPeriod * 4, 0.17]] as const) {
    const corners = Float32Array.from({ length: cells ** 3 }, random);
    const steps = Array.from({ length: mapSize }, (_, i) => {
      const at = (i * cells) / mapSize;
      const low = Math.floor(at);
      const t = at - low;
      return { low, high: (low + 1) % cells, t: t * t * (3 - 2 * t) };
    });
    let i = 0;
    for (const z of steps) {
      for (const y of steps) {
        const row = (cy: number, cz: number) => (cz * cells + cy) * cells;
        const rows = [row(y.low, z.low), row(y.high, z.low), row(y.low, z.high), row(y.high, z.high)] as const;
        for (const x of steps) {
          const along = (start: number) =>
            corners[start + x.low]! + (corners[start + x.high]! - corners[start + x.low]!) * x.t;
          const near = along(rows[0]) + (along(rows[1]) - along(rows[0])) * y.t;
          const far = along(rows[2]) + (along(rows[3]) - along(rows[2])) * y.t;
          sums[i++]! += (near + (far - near) * z.t) * weight;
        }
      }
    }
  }
  const map = new THREE.Data3DTexture(Uint8Array.from(sums, (v) => v * 255), mapSize, mapSize, mapSize);
  map.format = THREE.RedFormat;
  map.unpackAlignment = 1;
  map.wrapS = map.wrapT = map.wrapR = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

let noiseMap: THREE.Data3DTexture | null = null;

const noiseCode = `
uniform sampler3D noiseMap;
float noiseAt(vec3 p) {
  return texture(noiseMap, p / ${mapPeriod.toFixed(1)}).r;
}
`;

/** Tilts the normal as if the surface had the height "bump". */
const bumpCode = `
{
  vec3 right = dFdx(-vViewPosition);
  vec3 up = dFdy(-vViewPosition);
  vec3 a = cross(up, normal);
  vec3 b = cross(normal, right);
  float area = dot(right, a);
  vec3 tilt = sign(area) * (dFdx(bump) * a + dFdy(bump) * b);
  normal = normalize(abs(area) * normal - tilt);
}`;

const wornVertex = `
attribute vec3 local;
attribute vec3 extent;
varying vec3 vLocal;
varying vec3 vExtent;
varying vec3 vModel;
varying float vHeight;
`;

const wornFragment = `
varying vec3 vLocal;
varying vec3 vExtent;
varying vec3 vModel;
varying float vHeight;
${noiseCode}
// The distance to the nearest edge of the shape.
float edgeDistance() {
  if (vExtent.x == 0.0) {
    return 9.0;
  }
  if (vExtent.z < 0.0) {
    return max(vExtent.x - length(vLocal.xz), vExtent.y - abs(vLocal.y));
  }
  // On a box, the nearest side is the face itself, and the second is the edge.
  vec3 d = vExtent - abs(vLocal);
  return max(min(d.x, d.y), max(min(max(d.x, d.y), d.z), min(d.x, d.y)));
}

// Adds the seams (x) and rivets (y) of one face of a box.
void addPanel(inout vec2 panel, vec2 at, vec2 size) {
  if (min(size.x, size.y) < 0.19 || max(size.x, size.y) > 2.0) {
    return;
  }
  at = abs(at);
  vec2 inside = size - at;
  float seam = abs(min(inside.x, inside.y) - 0.055);
  float rivet = length(at - size + 0.095);
  if (size.x > 0.3) {
    seam = min(seam, abs(at.x - size.x * 0.42));
    rivet = min(rivet, length(vec2(at.x, at.y - size.y + 0.095)));
  }
  panel = max(panel, vec2(smoothstep(0.010, 0.004, seam), smoothstep(0.024, 0.016, rivet)));
}
`;

const wornColor = (finish: Finish): string => `
float extent = max(vExtent.x, max(vExtent.y, vExtent.z));
// Large shapes have larger spots, so that nobody sees the noise repeat.
vec3 place = vModel / max(1.0, extent * 1.25);
float coarse = noiseAt(place * 5.0);
float fine = noiseAt(place * 23.0 + 3.0);
float edge = edgeDistance();
// Small shapes have less wear, or nothing would be left of their color.
float wear = min(1.0, extent * 3.0);
float streak = noiseAt(place * vec3(16.0, 1.6, 16.0) + 5.0);
float rust = smoothstep(0.5, 0.72, streak * 0.65 + coarse * 0.45);
float pixel = length(fwidth(vModel));
${finish === "paint" ? `
float chip = smoothstep(0.012, -0.004, edge - (fine - 0.36) * 0.085 * wear);
chip = max(chip, smoothstep(0.66, 0.69, noiseAt(place * vec3(4.0, 3.0, 4.0) + 11.0)));
rust = max(rust * 0.75, smoothstep(0.05, 0.0, edge - (fine - 0.3) * 0.13 * wear) * (1.0 - chip) * 0.7);
` : `
float chip = smoothstep(0.01, 0.0, edge - 0.004) * 0.6;
rust *= 0.6;
`}
vec2 panel = vec2(0.0);
if (vExtent.z > 0.0) {
  vec3 face = step(vExtent - abs(vLocal), vec3(0.003));
  if (face.x > 0.5) addPanel(panel, vLocal.yz, vExtent.yz);
  if (face.y > 0.5) addPanel(panel, vLocal.xz, vExtent.xz);
  if (face.z > 0.5) addPanel(panel, vLocal.xy, vExtent.xy);
}
// Marks that are smaller than a pixel would flicker.
panel *= smoothstep(0.02, 0.006, pixel);
chip *= smoothstep(0.06, 0.02, pixel);

vec3 bareColor = vec3(0.40, 0.385, 0.37) * (0.75 + fine * 0.5) * ${finish === "paint" ? "1.0" : "1.5"};
vec3 rustColor = mix(vec3(0.23, 0.085, 0.03), vec3(0.40, 0.17, 0.06), fine);
diffuseColor.rgb *= 0.80 + 0.34 * coarse;
diffuseColor.rgb = mix(diffuseColor.rgb, rustColor, rust);
diffuseColor.rgb = mix(diffuseColor.rgb, bareColor, chip);
diffuseColor.rgb *= (1.0 - 0.72 * panel.x) * (1.0 + 0.18 * panel.y);
float dirt = smoothstep(1.3, 0.0, vHeight) * smoothstep(0.3, 0.7, coarse + 0.15);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.19, 0.12), dirt * 0.45);
rust *= 1.0 - chip;
float bump = panel.y * 0.010 - panel.x * 0.008 - chip * 0.005 + fine * 0.007 + coarse * 0.014;
`;

const wornRoughness = (finish: Finish): string => `
roughnessFactor = mix(roughnessFactor * ${finish === "paint" ? "1.04" : "0.76"} + fine * 0.25, 0.34, chip);
roughnessFactor = mix(roughnessFactor, 0.95, rust);
`;

const wornMetalness = (finish: Finish): string => `
metalnessFactor = mix(${finish === "paint" ? "0.0" : "0.75"}, 0.9, chip) * (1.0 - rust);
`;

/** Adds code after a named part of a three.js shader. */
function addAfter(shader: string, chunk: string, code: string): string {
  const include = `#include <${chunk}>`;
  if (!shader.includes(include)) {
    throw new Error(`The shader has no ${chunk}`);
  }
  return shader.replace(include, `${include}\n${code}`);
}

/** Makes the material of a model from Builder look old and used. */
export function wearSurface(
  material: THREE.MeshStandardMaterial,
  finish: Finish,
): THREE.MeshStandardMaterial {
  material.customProgramCacheKey = () => `worn-${finish}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.noiseMap = { value: (noiseMap ??= createNoiseMap()) };
    shader.vertexShader =
      wornVertex +
      addAfter(
        shader.vertexShader,
        "begin_vertex",
        `vLocal = local;
vExtent = extent;
vModel = position;
vHeight = (modelMatrix * vec4(position, 1.0)).y;`,
      );
    let code = addAfter(shader.fragmentShader, "color_fragment", wornColor(finish));
    code = addAfter(code, "roughnessmap_fragment", wornRoughness(finish));
    code = addAfter(code, "metalnessmap_fragment", wornMetalness(finish));
    shader.fragmentShader = wornFragment + addAfter(code, "normal_fragment_maps", bumpCode);
  };
  return material;
}

/** Gives the ground patches of different shades, and small bumps. */
export function weatherGround(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  material.customProgramCacheKey = () => "ground";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.noiseMap = { value: (noiseMap ??= createNoiseMap()) };
    shader.vertexShader =
      "varying vec3 vModel;\n" + addAfter(shader.vertexShader, "begin_vertex", "vModel = position;");
    const code = addAfter(
      shader.fragmentShader,
      "color_fragment",
      `float coarse = noiseAt(vModel * 0.9);
float fine = noiseAt(vModel * 7.0);
diffuseColor.rgb *= 0.62 + 0.5 * coarse + 0.35 * fine;
// Wet ground is smoother.
float bump = (fine + coarse) * (roughness < 0.5 ? 0.0125 : 0.05);`,
    );
    shader.fragmentShader =
      `varying vec3 vModel;\n${noiseCode}` + addAfter(code, "normal_fragment_maps", bumpCode);
  };
  return material;
}

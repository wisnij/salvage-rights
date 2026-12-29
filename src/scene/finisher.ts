// Turns the drawn scene into the final image: dark corners, glowing lights, and
// slightly darker borders.

import * as THREE from "three";

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = `
uniform sampler2D colors;
uniform sampler2D depths;
uniform vec2 size;
uniform float pixelRatio;
uniform vec2 clip;
uniform vec4 lens;
varying vec2 vUv;

const float goldenAngle = 2.39996;

float distanceAt(vec2 uv) {
  float depth = texture2D(depths, uv).x * 2.0 - 1.0;
  return 2.0 * clip.x * clip.y / (clip.y + clip.x - depth * (clip.y - clip.x));
}

// Where a pixel of the image is in the scene, as seen from the camera.
vec3 pointAt(vec2 uv) {
  float away = distanceAt(uv);
  return vec3((uv * 2.0 - 1.0 + lens.zw) * lens.xy * away, -away);
}

vec3 shorter(vec3 a, vec3 b) {
  return dot(a, a) < dot(b, b) ? a : b;
}

// How much light reaches a point: less where surfaces are close together.
float openness() {
  vec3 center = pointAt(vUv);
  if (center.z < -60.0) {
    return 1.0;
  }
  vec2 pixel = 1.0 / size;
  vec3 across = shorter(pointAt(vUv + vec2(pixel.x, 0.0)) - center, center - pointAt(vUv - vec2(pixel.x, 0.0)));
  vec3 upward = shorter(pointAt(vUv + vec2(0.0, pixel.y)) - center, center - pointAt(vUv - vec2(0.0, pixel.y)));
  vec3 normal = normalize(cross(across, upward));
  float spin = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
  vec2 reach = 0.42 * 0.5 / (lens.xy * -center.z);
  float blocked = 0.0;
  for (int i = 0; i < 12; i++) {
    float angle = float(i) * goldenAngle + spin;
    vec2 offset = vec2(cos(angle), sin(angle)) * (float(i) + 0.5) / 12.0;
    vec3 toward = pointAt(vUv + offset * reach) - center;
    float away = length(toward);
    blocked += max(0.0, dot(normal, toward / max(away, 0.001)) - 0.12) * smoothstep(1.0, 0.3, away);
  }
  return clamp(1.0 - blocked / 12.0 * 1.9, 0.0, 1.0);
}

// The light that very bright places spread around them.
vec3 glare() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float angle = float(i) * 0.5236;
    vec2 offset = vec2(cos(angle), sin(angle)) * (i % 2 == 0 ? 9.0 : 20.0) * pixelRatio / size;
    sum += max(texture2D(colors, vUv + offset).rgb - 1.1, 0.0);
  }
  return min(sum / 12.0, vec3(2.0));
}

void main() {
  vec3 color = texture2D(colors, vUv).rgb;
#ifdef DETAILED
  color = color * mix(0.35, 1.0, openness()) + glare() * 0.35;
#endif
  vec2 middle = vUv - 0.5;
  color *= 1.0 - dot(middle, middle) * 0.45;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Finisher {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly drawing: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const { extensions } = renderer;
    const storesBrightLight =
      extensions.has("EXT_color_buffer_float") || extensions.has("EXT_color_buffer_half_float");
    this.drawing = new THREE.WebGLRenderTarget(1, 1, {
      type: storesBrightLight ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    });
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      defines: { DETAILED: true },
      uniforms: {
        colors: { value: this.drawing.texture },
        depths: { value: this.drawing.depthTexture },
        size: { value: new THREE.Vector2() },
        pixelRatio: { value: 1 },
        clip: { value: new THREE.Vector2() },
        lens: { value: new THREE.Vector4() },
      },
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  /** Leaves out the dark corners and the glare, which take the most time. */
  simplify(): void {
    this.material.defines = {};
    this.material.needsUpdate = true;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const { renderer, drawing } = this;
    const { size, pixelRatio, clip, lens } = this.material.uniforms;
    renderer.getDrawingBufferSize(size!.value);
    drawing.setSize(size!.value.x, size!.value.y);
    pixelRatio!.value = renderer.getPixelRatio();

    renderer.setRenderTarget(drawing);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    const { elements } = camera.projectionMatrix;
    clip!.value.set(camera.near, camera.far);
    lens!.value.set(1 / elements[0]!, 1 / elements[5]!, elements[8]!, elements[9]!);
    renderer.render(this.scene, this.camera);
  }
}

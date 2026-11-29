// Shared psychedelic shader library. Every custom material shares the same
// time / fog uniforms so the whole world breathes together.
import * as THREE from 'three';

export const U = {
  uTime: { value: 0 },
  uFogColor: { value: new THREE.Color(0.028, 0.006, 0.055) },
  uFogNear: { value: 1400 },
  uFogFar: { value: 9500 },
  uLight: { value: new THREE.Vector3(0.35, 0.8, 0.25).normalize() },
};

export const COMMON = /* glsl */`
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform vec3 uLight;

vec3 pal(float t) { return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
vec3 pal2(float t) { return 0.5 + 0.5 * cos(6.28318 * (vec3(1.0, 1.0, 0.5) * t + vec3(0.8, 0.9, 0.3))); }

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x),
                 mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x),
                 mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return s;
}
vec3 applyFog(vec3 col, vec3 wpos) {
  float d = length(cameraPosition - wpos);
  float f = smoothstep(uFogNear, uFogFar, d);
  return mix(col, uFogColor, f);
}
`;

const VERT = /* glsl */`
${COMMON}
varying vec3 vWPos;
varying vec3 vNrm;
varying vec3 vLocal;
varying vec3 vColor;
varying float vSeed;
varying vec2 vUv;

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }

void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
  #endif
  vSeed = fract(sin(dot(m[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vec3 pos = position;
  vec3 nrm = normal;
  #ifdef SPIN
    mat3 r = rotY(uTime * (0.4 + vSeed * 1.4) + vSeed * 30.0) * rotX(uTime * (0.3 + vSeed) + vSeed * 9.0);
    pos = r * pos; nrm = r * nrm;
  #endif
  vec4 wp = m * vec4(pos, 1.0);
  vWPos = wp.xyz;
  vNrm = normalize(mat3(m) * nrm);
  vLocal = position;
  vUv = uv;
  vColor = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #endif
  #ifdef USE_COLOR
    vColor *= color;
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG_HEAD = /* glsl */`
${COMMON}
varying vec3 vWPos;
varying vec3 vNrm;
varying vec3 vLocal;
varying vec3 vColor;
varying float vSeed;
varying vec2 vUv;
`;

const BODIES = {
  // Iridescent, glowing crystal.
  crystal: /* glsl */`
    uniform float uGlow;
    uniform float uHue;
    void main() {
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vNrm); if (!gl_FrontFacing) N = -N;
      float fr = pow(1.0 - abs(dot(N, V)), 2.0);
      float t = dot(N, vec3(0.3, 0.5, 0.2)) * 0.7 + vWPos.y * 0.0015 + uTime * 0.06 + vSeed + fr * 0.6 + uHue;
      float diff = 0.35 + 0.65 * max(dot(N, uLight), 0.0);
      vec3 c = pal(t) * vColor * (0.05 + 0.16 * diff);
      c += pal(t + 0.25) * fr * 1.3 * uGlow;
      float band = pow(0.5 + 0.5 * sin(vLocal.y * 14.0 - uTime * 3.0 + vSeed * 40.0), 10.0);
      c += pal(t + 0.5) * band * 0.7 * uGlow;
      gl_FragColor = vec4(applyFog(c, vWPos), 1.0);
    }`,

  terrain: /* glsl */`
    void main() {
      vec3 N = normalize(vNrm);
      float h = vWPos.y;
      float diff = max(dot(N, uLight), 0.0);
      float n = fbm3(vWPos * 0.0012);
      vec3 base = pal(0.12 + h * 0.0005 + n * 0.25 + sin(uTime * 0.05) * 0.05);
      vec3 col = base * (0.008 + 0.035 * diff);
      // Breathing neon contour lines.
      float k = h / 26.0 - uTime * 0.4;
      float w = fwidth(k);
      float f = abs(fract(k) - 0.5);
      float line = 1.0 - smoothstep(0.0, w * 1.4 + 0.02, 0.5 - f);
      float fade = 1.0 - smoothstep(0.15, 0.5, w);
      col += pal(h * 0.002 + uTime * 0.05 + n) * line * fade * 1.1;
      // Swirling marble veins so flat ground is never dull.
      float m = fbm3(vec3(vWPos.xz * 0.0016, uTime * 0.03) + vec3(n * 2.0)) * 9.0 + uTime * 0.15;
      float wm = fwidth(m);
      float vline = 1.0 - smoothstep(0.0, wm * 1.3 + 0.03, 0.5 - abs(fract(m) - 0.5));
      col += pal(m * 0.1 + 0.4) * vline * (1.0 - smoothstep(0.2, 0.6, wm)) * 0.55;
      // Faint major lines.
      float k2 = h / 130.0 + uTime * 0.05;
      float w2 = fwidth(k2);
      float l2 = 1.0 - smoothstep(0.0, w2 * 1.5 + 0.01, 0.5 - abs(fract(k2) - 0.5));
      col += vec3(1.0, 0.85, 1.0) * l2 * (1.0 - smoothstep(0.1, 0.4, w2)) * 0.45;
      gl_FragColor = vec4(applyFog(col, vWPos), 1.0);
    }`,

  sea: /* glsl */`
    void main() {
      vec3 p = vec3(vWPos.xz * 0.0035, uTime * 0.12);
      float n = fbm3(p + vec3(fbm3(p * 1.7 + 3.0), fbm3(p * 1.7 - 5.0), 0.0) * 1.6);
      vec3 V = normalize(cameraPosition - vWPos);
      float fr = pow(1.0 - max(V.y, 0.0), 4.0);
      vec3 col = pal(n * 2.2 + uTime * 0.04) * (0.02 + pow(n, 3.0) * 1.1);
      float sparkle = pow(vnoise(vec3(vWPos.xz * 0.15, uTime * 2.0)), 14.0) * 4.0;
      col += vec3(sparkle);
      col = mix(col, uFogColor * 2.0 + pal(uTime * 0.03) * 0.08, fr * 0.4);
      gl_FragColor = vec4(applyFog(col, vWPos), 1.0);
    }`,

  mushroomCap: /* glsl */`
    void main() {
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vNrm); if (!gl_FrontFacing) N = -N;
      float fr = pow(1.0 - abs(dot(N, V)), 2.5);
      float hue = vSeed + uTime * 0.03;
      vec3 c = pal(hue) * (0.08 + 0.22 * max(dot(N, uLight), 0.0));
      // Spots
      vec3 q = normalize(vLocal + vec3(0.0001)) * 6.0;
      float s = vnoise(q + vSeed * 10.0);
      float spot = smoothstep(0.72, 0.76, s);
      c = mix(c, pal(hue + 0.5) * 1.6, spot);
      // Glowing gills underneath
      float under = smoothstep(-0.05, -0.45, normalize(vNrm).y);
      float gill = pow(0.5 + 0.5 * sin(atan(vLocal.z, vLocal.x) * 60.0), 3.0);
      c = mix(c, pal(hue + 0.3) * (0.25 + gill * 1.4), under);
      c += pal(hue + 0.15) * fr * 0.9;
      gl_FragColor = vec4(applyFog(c, vWPos), 1.0);
    }`,

  mushroomStem: /* glsl */`
    void main() {
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vNrm);
      float fr = pow(1.0 - abs(dot(N, V)), 2.0);
      float ring = pow(0.5 + 0.5 * sin(vLocal.y * 30.0 - uTime * 4.0 + vSeed * 20.0), 6.0);
      vec3 c = vec3(0.75, 0.7, 0.9) * (0.06 + 0.16 * max(dot(N, uLight), 0.0));
      c += pal(vSeed + 0.6 + uTime * 0.05) * (ring * 0.8 + fr * 0.5);
      gl_FragColor = vec4(applyFog(c, vWPos), 1.0);
    }`,

  island: /* glsl */`
    uniform float uHue;
    uniform float uTopY;
    void main() {
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vNrm);
      float diff = max(dot(N, uLight), 0.0);
      float fr = pow(1.0 - abs(dot(N, V)), 3.0);
      float top = smoothstep(uTopY - 6.0, uTopY - 1.0, vLocal.y);
      // Rock underside with glowing veins.
      float n = fbm3(vLocal * 0.02 + uHue * 7.0);
      float vein = 1.0 - smoothstep(0.0, 0.035, abs(n - 0.5));
      vec3 rock = vec3(0.03, 0.012, 0.05) * (0.3 + 0.7 * diff);
      rock += pal(uHue + n + uTime * 0.04) * vein * 1.4;
      rock += pal(uHue + 0.3) * fr * 0.12;
      // Neon turf on top.
      float k = length(vLocal.xz) / 18.0 - uTime * 0.6;
      float ring = pow(0.5 + 0.5 * sin(k * 6.28318), 12.0);
      vec3 turf = pal(uHue + 0.1) * (0.03 + 0.1 * diff) + pal(uHue + 0.45 + uTime * 0.05) * ring * 0.8;
      vec3 c = mix(rock, turf, top);
      gl_FragColor = vec4(applyFog(c, vWPos), 1.0);
    }`,

  planet: /* glsl */`
    uniform float uHue;
    void main() {
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vNrm);
      vec3 p = normalize(vLocal);
      float swirl = fbm3(vec3(p.x * 3.0, p.y * 10.0 + fbm3(p * 4.0 + uTime * 0.05) * 3.0, p.z * 3.0));
      vec3 c = pal(p.y * 1.6 + swirl * 1.4 + uHue + uTime * 0.01);
      float diff = 0.25 + 0.75 * max(dot(N, uLight), 0.0);
      c *= diff * 0.45;
      float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      c += pal(uHue + 0.5) * fr * 1.4;
      gl_FragColor = vec4(applyFog(c, vWPos), 1.0);
    }`,

  saturnRing: /* glsl */`
    uniform float uHue;
    uniform float uInner;
    uniform float uOuter;
    void main() {
      float r = (length(vLocal.xy) - uInner) / (uOuter - uInner);
      float bands = 0.55 + 0.45 * sin(r * 70.0 + sin(r * 13.0) * 3.0);
      bands *= 0.6 + 0.4 * vnoise(vec3(r * 140.0, 0.0, 0.0));
      float gap = smoothstep(0.0, 0.02, abs(r - 0.62) - 0.03);  // Cassini-style gap
      float edge = smoothstep(0.0, 0.04, r) * smoothstep(1.0, 0.94, r);
      float a = bands * gap * edge;
      float ang = atan(vLocal.y, vLocal.x);
      vec3 c = pal(r * 1.3 + uHue + uTime * 0.02) * (0.25 + bands * 0.7);
      c += vec3(1.0) * pow(vnoise(vec3(r * 300.0, ang * 40.0, uTime)), 20.0) * 4.0;
      gl_FragColor = vec4(applyFog(c, vWPos), a * 0.7);
    }`,

  lightfall: /* glsl */`
    uniform float uHue;
    void main() {
      float y = vUv.y;
      float ang = vUv.x;
      float streak = vnoise(vec3(ang * 40.0, y * 6.0 + uTime * 2.5, 0.0));
      streak = pow(streak, 2.0);
      float a = (0.25 + streak * 0.9) * smoothstep(0.0, 0.08, y) * smoothstep(1.0, 0.9, y);
      vec3 c = pal(uHue + y * 0.4 + uTime * 0.05) * (1.0 + streak * 2.0);
      gl_FragColor = vec4(applyFog(c * a * 0.4, vWPos), 1.0);
    }`,

  caveInner: /* glsl */`
    uniform float uAlong;
    void main() {
      // vUv.x runs along the tube, vUv.y around it.
      float along = vUv.x * uAlong;
      float around = vUv.y;
      float rings = pow(0.5 + 0.5 * sin(along * 1.2 - uTime * 7.0), 28.0);
      float spiral = pow(0.5 + 0.5 * sin((around * 6.28318 * 3.0) + along * 0.5 - uTime * 3.0), 30.0);
      float ang = around * 6.28318;
      float n = fbm3(vec3(along * 0.3 + uTime * 0.2, cos(ang) * 1.5, sin(ang) * 1.5));
      vec3 c = pal(along * 0.02 + n + uTime * 0.05) * (0.01 + pow(n, 2.0) * 0.25);
      c += pal(along * 0.015 + 0.3 + uTime * 0.1) * rings * 1.1;
      c += pal(around + uTime * 0.1) * spiral * 0.35;
      gl_FragColor = vec4(c, 1.0);
    }`,

  rock: /* glsl */`
    uniform float uHue;
    void main() {
      vec3 V = normalize(cameraPosition - vWPos);
      vec3 N = normalize(vNrm); if (!gl_FrontFacing) N = -N;
      float diff = max(dot(N, uLight), 0.0);
      float n = fbm3(vWPos * 0.012);
      float vein = 1.0 - smoothstep(0.0, 0.03, abs(n - 0.5));
      vec3 c = vec3(0.03, 0.012, 0.05) * (0.3 + 0.7 * diff);
      c += pal(uHue + n * 2.0 + uTime * 0.05) * vein * 1.4;
      float fr = pow(1.0 - abs(dot(N, V)), 3.0);
      c += pal(uHue + 0.4) * fr * 0.25;
      gl_FragColor = vec4(applyFog(c, vWPos), 1.0);
    }`,
};

export function makeMaterial(kind, { uniforms = {}, spin = false, ...params } = {}) {
  const extra = {};
  for (const [k, v] of Object.entries(uniforms)) extra[k] = { value: v };
  const defaults = { uGlow: { value: 1 }, uHue: { value: 0 }, uAlong: { value: 100 } };
  return new THREE.ShaderMaterial({
    uniforms: { ...defaults, ...extra, ...U },
    vertexShader: VERT,
    fragmentShader: FRAG_HEAD + BODIES[kind],
    defines: spin ? { SPIN: '' } : {},
    ...params,
  });
}

// Zephyr's own grass (blade shape, clump layout, wind and shaders), scaled up and laid in squares around the camera.
// https://github.com/RetherSzu/zephyr
// https://github.com/RetherSzu/zephyr
//
// MIT License
// Copyright (c) 2026 rether
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

import * as THREE from 'three';
import { ANIMAL_SHADE_GLSL } from './savanna-animal-shade.js';
import { roundGrassBladeTip } from './grass-blade-tip.js';
import { fitViewBox, cullToView } from './grass-view-cull.js';

const VERT = /* glsl */ `
vec3 mod289(vec3 x) {
    return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec2 mod289(vec2 x) {
    return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec3 permute(vec3 x) {
    return mod289(((x * 34.0) + 10.0) * x);
}

float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187,  
    0.366025403784439,  
    -0.577350269189626,  
    0.024390243902439); 
    
    vec2 i = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);

    
    vec2 i1;
    
    
    i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    
    
    
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;

    
    i = mod289(i); 
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));

    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m;
    m = m * m;

    
    

    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;

    
    
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);

    
    vec3 g;
    g.x = a0.x * x0.x + h.x * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
}

float remap(float value, float inMin, float inMax, float outMin, float outMax) {
    return outMin + (value - inMin) * (outMax - outMin) / (inMax - inMin);
}

attribute float aClumpAngle;
attribute vec2 aClumpCenter;
attribute float aClumpDist;
attribute float aAccent;

uniform float uTime;

uniform float uWaveScale;
uniform float uWaveSpeed;
uniform float uWaveThreshold;
uniform float uWaveWidth;
uniform float uWaveStrength;

uniform vec2 uWindDirection;
uniform float uWindSpeed;
uniform float uWindStrength;
uniform float uNoiseScale;
uniform float uDirectionVariation;
uniform float uBendAngle;
uniform float uDomeStrength;

uniform float uTurbScale;
uniform float uTurbSpeed;
uniform float uTurbAmount;

uniform vec2 uColorSeed;

varying vec3 vNormal;
varying vec2 vUv;
varying vec3 vWorldPos;
varying float vAccent;
varying float vBiomeNoise;
attribute float aGold;
varying float vGold;
uniform float uReach;
uniform vec2 uBladeOrigin;
varying float vSwathe;
#ifdef ZEPHYR_ANIMAL_SHADE
varying float vAnimalShade;
#endif

const vec3 WIND_OCTAVE_WEIGHTS = vec3(0.6, 0.3, 0.1);
const float PHASE_NOISE_SCALE = 0.5;
const float SWAY_FREQ = 2.0;
const float SWAY_OSCIL_WEIGHT = 0.4;
const float SWAY_LEAN_WEIGHT = 0.6;

mat3 rotateAxis(vec3 axis, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    float t = 1.0 - c;
    float x = axis.x;
    float y = axis.y;
    float z = axis.z;
    return mat3(t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c);
}

void main() {
    vUv = uv;
    vec3 worldPos = (modelMatrix * instanceMatrix * vec4(0, 0, 0, 1)).xyz;
    vWorldPos = worldPos;
#ifdef ZEPHYR_ANIMAL_SHADE
    vAnimalShade = savannaAnimalShade(worldPos.xz);
#endif
    vBiomeNoise = snoise(worldPos.xz * 0.3 + uColorSeed);
    vAccent = aAccent;

    vec2 wavePos = worldPos.xz * uWaveScale + uWindDirection * uTime * uWaveSpeed;
    #ifndef ZEPHYR_CHEAP
    float distortion = snoise(worldPos.xz * 0.5) * 0.5;
    wavePos += distortion;
    #endif
    float waveNoise = snoise(wavePos);

    float wave = smoothstep(uWaveThreshold, uWaveThreshold + uWaveWidth, waveNoise);

    vec2 samplePos = worldPos.xz * uNoiseScale + uWindDirection * uTime * uWindSpeed;

    #ifdef ZEPHYR_CHEAP
    // out of focus (focus-aware Zephyr, terrain-sandbox.html): one wind noise instead of six, no direction wobble or
    // tip flutter; under the lens blur the difference cannot be seen
    vec2 localDir = uWindDirection;
    float windNoise = snoise(samplePos);
    #else
    float dirNoise = snoise(samplePos * 0.5 + 100.0);
    float angleOffset = dirNoise * uDirectionVariation;
    float c = cos(angleOffset);
    float s = sin(angleOffset);
    mat2 rot = mat2(c, s, -s, c);
    vec2 localDir = rot * uWindDirection;

    float windNoise = snoise(samplePos) * WIND_OCTAVE_WEIGHTS.x + snoise(samplePos * 2.5) * WIND_OCTAVE_WEIGHTS.y + snoise(samplePos * 5.0) * WIND_OCTAVE_WEIGHTS.z;
    #endif
    float falloff = pow(vUv.y, 1.5);
    float localWave = remap(windNoise, -1.0, 1.0, 0.3, 1.0);
    localWave = pow(localWave, 2.0);
    float gustBoost = wave * uWaveStrength;
    float totalWave = (localWave + gustBoost) * uWindStrength;

    #ifdef ZEPHYR_CHEAP
    float phase = fract(sin(dot(floor(worldPos.xz * PHASE_NOISE_SCALE * 4.0), vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
    #else
    float phase = snoise(worldPos.xz * PHASE_NOISE_SCALE) * 6.2831;
    #endif
    float sign = sin(uTime * SWAY_FREQ + phase);
    float oscil = totalWave * SWAY_OSCIL_WEIGHT;
    float pench = totalWave * SWAY_LEAN_WEIGHT;
    float fact = pench + oscil * sign;

    float angle = fact * uBendAngle * falloff;
    angle = min(angle, 1.4);
    vec3 axis = normalize(vec3(-localDir.y, 0.0, localDir.x));
    mat3 R = rotateAxis(axis, angle);
    mat3 clumpRot = rotateAxis(vec3(0.0, 1.0, 0.0), aClumpAngle);
    vec3 domeAxis = normalize(vec3(-aClumpCenter.y, 0, aClumpCenter.x));
    float domeAngle = aClumpDist * uDomeStrength * falloff;
    mat3 domeRot = rotateAxis(domeAxis, domeAngle);
    vec3 bentPos = R * domeRot * clumpRot * position;

    vec3 transformedNormal = (modelMatrix * instanceMatrix * vec4(R * domeRot * clumpRot * normal, 0.0)).xyz;
    vNormal = normalize(transformedNormal);

    #ifndef ZEPHYR_CHEAP
    float tipMask = smoothstep(0.7, 1.0, vUv.y);

    vec2 turbPos = worldPos.xz * uTurbScale + uTime * uTurbSpeed;
    float turbX = snoise(turbPos);
    float turbZ = snoise(turbPos + 50.0);

    vec2 turbulence = vec2(turbX, turbZ) * uTurbAmount * tipMask;

    bentPos.xz += turbulence;
    #endif

    vGold = aGold;
    vSwathe = 0.5;
    #ifdef ZEPHYR_SWATHE
    if (aGold > 0.0) vSwathe = sav2Swathe(worldPos.xz, 1.0, 1.0);   // the game's painted swathe at this blade's root
    #endif
    bentPos *= 1.0 - smoothstep(uReach * 0.7, uReach, distance(worldPos.xz, uBladeOrigin));

    gl_Position = modelMatrix * instanceMatrix * vec4(bentPos, 1.0);
    gl_Position = projectionMatrix * viewMatrix * gl_Position;
}
`;
const FRAG = /* glsl */ `
#include <common>
#include <lights_pars_begin>
varying float vSwathe;
#ifdef ZEPHYR_ANIMAL_SHADE
varying float vAnimalShade;
uniform vec3 uAnimalShadeTint;
vec3 savannaShadeTint(vec3 c, float s) { return mix(c, c * uAnimalShadeTint, clamp(s * 2.0, 0.0, 1.0)); }   // as savanna-animal-shade.js
#endif
uniform vec3 uSunDirection;
uniform vec3 uGoldBase, uGoldTip, uPaintedBaseTint, uPaintedTipTint;
uniform float uDim;
varying float vGold;

varying vec3 vNormal;
varying vec2 vUv;

varying vec3 vWorldPos;

varying float vAccent;
varying float vBiomeNoise;

const vec3 SUN_TINT = vec3(1.0, 0.96, 0.85);  
const float SPEC_SHININESS = 16.0;            
const float SPEC_STRENGTH = 0.15;
const vec3 SHEEN_TINT = vec3(0.80, 0.85, 0.80); 
const float SHEEN_POWER = 4.0;
const float SHEEN_STRENGTH = 0.20;

void main(void) {
    
    
    float biomeNoise = vBiomeNoise;

    
    float biomeBlend = biomeNoise * 0.5 + 0.5;

    
    vec3 dry = vec3(0.18, 0.26, 0.06);
    vec3 dryTip = vec3(0.62, 0.66, 0.24);
    vec3 lush = vec3(0.10, 0.30, 0.05);
    vec3 lushTip = vec3(0.45, 0.78, 0.22);
    vec3 cold = vec3(0.06, 0.20, 0.08);
    vec3 coldTip = vec3(0.25, 0.50, 0.20);

    
    
    vec3 gradientDry = mix(dry, dryTip, vUv.y);
    vec3 gradientLush = mix(lush, lushTip, vUv.y);
    vec3 gradientCold = mix(cold, coldTip, vUv.y);

    
    vec3 dryToLush = mix(gradientDry, gradientLush, clamp(biomeBlend * 2.0, 0.0, 1.0));
    vec3 lushToCold = mix(gradientLush, gradientCold, clamp((biomeBlend - 0.5) * 2.0, 0.0, 1.0));
    vec3 baseColor = mix(dryToLush, lushToCold, step(0.5, biomeBlend));

    
    vec3 baseColorAccent = mix(baseColor, dry, vAccent * vUv.y);

    baseColorAccent = mix(baseColorAccent, mix(uGoldBase, uGoldTip, vUv.y), vGold);

    vec3 N = normalize(mix(gl_FrontFacing ? vNormal : -vNormal, vec3(0.0, 1.0, 0.0), 0.6));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDirection);
    vec3 colorTransition = vec3(0.3, 0.6, 0.15);
    float distortion = 0.4;
    float power = 3.0;
    float scale = 1.0;
    float thickness = vUv.y;
    vec3 H = normalize(L + N * distortion);
    float trans = pow(clamp(dot(V, -H), 0.0, 1.0), power) * scale;

    float light = dot(N, L) * 0.5 + 0.5;
    float ambient = 0.3;
    float totalLight = ambient + light * 0.7;

    float NdotL = max(dot(N, L), 0.0);

    
    vec3 Hs = normalize(L + V);
    float spec = pow(max(dot(N, Hs), 0.0), SPEC_SHININESS) * SPEC_STRENGTH * NdotL * vUv.y;

    
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), SHEEN_POWER);
    float sheen = fresnel * SHEEN_STRENGTH * totalLight;

    vec3 finalColor = baseColorAccent * totalLight;
    float ao = mix(0.5, 1.0, vUv.y);
    finalColor *= ao;
    #ifndef ZEPHYR_CHEAP
    finalColor += trans * thickness * colorTransition;
    finalColor += spec * SUN_TINT;
    finalColor += sheen * SHEEN_TINT;
    #endif

    finalColor *= uDim;
    #ifdef ZEPHYR_SWATHE
    // Gold blades in the game's own colours (owner 2026-12-05 "colors off": Zephyr's near grass was orange-brown next to
    // the game's yellow). The same swathe colour and root-to-tip shading as the game's blades (savanna-grass.js), lit by
    // the scene's real sky and sun lights and put through the game's tone curve, so near and far grass match.
    if (vGold > 0.0) {
      vec3 body = sav2SwatheColor(vSwathe);
      vec3 g = body * mix(vec3(0.72, 0.55, 0.45), vec3(1.0), smoothstep(0.0, 0.22, vUv.y));
      g = mix(g, body * vec3(1.06, 1.16, 1.25), smoothstep(0.55, 1.0, vUv.y));
      g *= mix(uPaintedBaseTint, uPaintedTipTint, smoothstep(0.08, 1.0, vUv.y));
      // lit as if facing up, like the game's tufts and far grass (owner 2026-12-06: near Zephyr dull brown next to the
      // bright far grass; blades turned away from the sun went dark). A little of the blade's own facing is kept.
      vec3 nV = normalize((viewMatrix * vec4(normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.85)), 0.0)).xyz);
      vec3 irr = ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
      for (int i = 0; i < NUM_HEMI_LIGHTS; i++) irr += getHemisphereLightIrradiance(hemisphereLights[i], nV);
      #endif
      #if NUM_DIR_LIGHTS > 0
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) irr += directionalLights[i].color * max(dot(nV, directionalLights[i].direction), 0.0);
      #endif
      vec3 lit = g * irr * RECIPROCAL_PI;
      #ifdef TONE_MAPPING
      lit = toneMapping(lit);
      #endif
      lit = linearToOutputTexel(vec4(lit, 1.0)).rgb;
      finalColor = mix(finalColor, lit, vGold);
    }
    #endif
#ifdef ZEPHYR_ANIMAL_SHADE
    finalColor = savannaShadeTint(finalColor, vAnimalShade * mix(0.8, 0.55, vUv.y));
#endif
    gl_FragColor = vec4(finalColor, 1.0);
}
`;

// Zephyr's blade (its iF function): width t, height n, tip taper r, e segments
function bladeGeometry(e, t, n, r) {
  const i = e * 2 + 1, a = new Float32Array(i * 3), o = new Float32Array(i * 3), s = new Float32Array(i * 2), c = [];
  for (let k = 0; k < e; k++) {
    const q = k / e, l = q ** 0.7 * n, u = t * (1 - q ** r);
    a.set([-u / 2, l, 0, u / 2, l, 0], k * 6);
    o.set([0, 0, 1, 0, 0, 1], k * 6);
    s.set([0, q, 1, q], k * 4);
  }
  a.set([0, n, 0], a.length - 3); o.set([0, 0, 1], o.length - 3); s.set([0.5, 1], s.length - 2);
  for (let k = 0; k < e - 1; k++) c.push(k * 2, k * 2 + 1, (k + 1) * 2, k * 2 + 1, (k + 1) * 2 + 1, (k + 1) * 2);
  c.push((e - 1) * 2, (e - 1) * 2 + 1, e * 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(o, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(s, 2));
  g.setIndex(c);
  return g;
}
const fract = (v) => v - Math.floor(v);
const hashA = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const hashB = (x, y) => fract(Math.sin(x * 269.5 + y * 183.3) * 43758.5453);
const hashC = (x, y) => fract(Math.sin(x * 419.2 + y * 371.9) * 43758.5453);

// 4 m squares (owner 2026-12-05 "lower tris more"; were 8 m): with 8 m squares an 8 m reach laid a 24 x 24 m block, and
// every blade past the reach was shrunk to nothing yet still drawn (840k triangles in the game). Smaller squares follow
// the reach circle closely, and more of them fall outside the camera's view and are skipped.
const TILE = 4;
const _dir = new THREE.Vector3();

// swatheGLSL (optional): the game's painted swathe code (savanna-lighting.js SAV2_SWATHE_GLSL). With it the gold blades
// take the game's swathe colours and the scene's lights; without it (zephyr-sandbox.html) they use goldBase / goldTip.
export function createZephyrField({ scene, sample, swatheGLSL = '', grassPatches = null, animalShade = null }) {
  const group = new THREE.Group(); group.name = 'zephyr-field'; scene.add(group);
  const uniforms = {
    uTime: { value: 0 }, uSunDirection: { value: new THREE.Vector3(0.3, 0.8, 0.5) }, uColorSeed: { value: new THREE.Vector2(37, 11) },
    uWaveScale: { value: 0.08 }, uWaveSpeed: { value: 0.15 }, uWaveStrength: { value: 0.4 }, uWaveThreshold: { value: 0.1 }, uWaveWidth: { value: 0.3 },
    uWindDirection: { value: new THREE.Vector2(1, 0) }, uWindSpeed: { value: 0.5 }, uWindStrength: { value: 0.5 }, uNoiseScale: { value: 0.3 },
    uDirectionVariation: { value: 0.3 }, uBendAngle: { value: 0.8 }, uDomeStrength: { value: 0.05 },
    uTurbScale: { value: 0.1 }, uTurbSpeed: { value: 0.5 }, uTurbAmount: { value: 0.03 },
    uReach: { value: 18 }, uBladeOrigin: { value: new THREE.Vector2() }, uGoldBase: { value: new THREE.Color() }, uGoldTip: { value: new THREE.Color() }, uDim: { value: 1 },
    uPaintedBaseTint: { value: new THREE.Color() }, uPaintedTipTint: { value: new THREE.Color() },
  };
  const makeMaterial = (cheap) => {
    const defines = {}; if (swatheGLSL) defines.ZEPHYR_SWATHE = ''; if (cheap) defines.ZEPHYR_CHEAP = '';
    if (animalShade) defines.ZEPHYR_ANIMAL_SHADE = '';
    const m = new THREE.ShaderMaterial({ vertexShader: (animalShade ? ANIMAL_SHADE_GLSL : '') + swatheGLSL + (grassPatches ? grassPatches.glsl + VERT.replace('gl_Position = modelMatrix', 'bentPos *= sgPatchBladeScale(worldPos.xz);\n    gl_Position = modelMatrix') : VERT), fragmentShader: FRAG.replace('varying float vSwathe;', swatheGLSL + 'varying float vSwathe;'),
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, uniforms]), lights: true, side: THREE.DoubleSide, defines });
    Object.assign(m.uniforms, uniforms, grassPatches?.uniforms, animalShade);   // keep the same uniform objects, so update() below still drives them
    return m;
  };
  const material = makeMaterial(false);
  let cheapMaterial = null;   // focus-aware Zephyr only: the out-of-focus squares' lighter shader, made on first use
  // Detail levels. 0: a curved blade of 3 pieces (5 triangles, as the Codex bee-meadow grass; Zephyr's own blade had
  // 7 pieces = 13 triangles), packed DENSE times as many (owner 2026-12-05 "rebuild ours": Codex grass 400k triangles
  // against Zephyr's 900k and looks denser). 1 (past o.near): blades 2.2x as far apart and 2.2x as wide, 2 pieces.
  // 2 (past o.mid, only with o.levels 3): 4x apart, 4x wide, 2 pieces. The wider blades keep the ground covered.
  const GAPS = [1, 2.2, 4], DENSE = 1.6;
  const makeBlades = rounding => GAPS.map((gap, level) => {
    const blade = bladeGeometry(level === 0 ? 3 : 2, 0.02 * gap, 0.5, 2);
    return rounding == null ? blade : roundGrassBladeTip(blade, rounding, { fine: level === 0 });
  });
  let rounding = null, blades = makeBlades(rounding);
  const tiles = new Map();
  let key = '', size = 2, spacing = 0.09, count = 0, built = 0;

  function drop(tile) { group.remove(tile); tile.geometry.dispose(); tile.dispose(); }
  function clear() { for (const t of tiles.values()) drop(t); tiles.clear(); count = 0; }

  function build(ti, tj, lod, cheap = false) {
    const x0 = ti * TILE, z0 = tj * TILE, grid = [];
    for (let j = 0; j <= TILE; j++) for (let i = 0; i <= TILE; i++) {
      const p = sample(x0 + i, z0 + j);
      grid.push([p.h, p.crop === 1 ? p.coverage ?? 1 : 0, p.row || 0]);
    }
    const at = (x, z, k) => {
      const i = Math.min(TILE - 1, Math.floor(x)), j = Math.min(TILE - 1, Math.floor(z)), u = x - i, v = z - j, w = TILE + 1, o = j * w + i;
      return (grid[o][k] * (1 - u) + grid[o + 1][k] * u) * (1 - v) + (grid[o + w][k] * (1 - u) + grid[o + w + 1][k] * u) * v;
    };
    const gap = spacing * GAPS[lod] / (lod === 0 ? Math.sqrt(DENSE) : 1);
    const n = Math.round(TILE / gap), max = n * n, cell = 0.1 * size;
    const angle = new Float32Array(max), centre = new Float32Array(max * 2), dist = new Float32Array(max), accent = new Float32Array(max), gold = new Float32Array(max);
    const matrices = new Float32Array(max * 16), dummy = new THREE.Object3D();
    let seed = (Math.imul(ti, 73856093) ^ Math.imul(tj, 19349663)) >>> 0;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    let used = 0;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const lx = Math.min(TILE, Math.max(0, (a + random() - 0.5) * gap)), lz = Math.min(TILE, Math.max(0, (b + random() - 0.5) * gap));
      const scale = (0.8 + random() * 0.4) * size, cover = at(lx, lz, 1), pick = random(), turn = random(), isAccent = random() < 0.05;
      if (cover < 0.4 + pick * 0.35) continue;   // ragged edge: fewer and fewer blades towards bare ground
      const x = x0 + lx, z = z0 + lz;
      // Zephyr's clumps: each blade belongs to the nearest jittered clump centre
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      let best = 1e9, bx = 0, bz = 0, ox = 0, oz = 0;
      for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) {
        const i = cx + e, j = cz + f, px = (i + hashA(i, j)) * cell, pz = (j + hashB(i, j)) * cell, d = (x - px) ** 2 + (z - pz) ** 2;
        if (d < best) { best = d; bx = i; bz = j; ox = px; oz = pz; }
      }
      centre[used * 2] = ox - x; centre[used * 2 + 1] = oz - z;
      dist[used] = Math.sqrt(best) / cell;
      angle[used] = hashC(bx, bz) * Math.PI * 2 + (turn * 2 - 1) * 0.5;
      accent[used] = isAccent ? 1 : 0;
      gold[used] = 1 - Math.min(1, at(lx, lz, 2));
      dummy.position.set(x, at(lx, lz, 0) - 0.04, z);
      dummy.scale.setScalar(scale * (0.55 + 0.45 * Math.min(1, cover)));
      dummy.updateMatrix(); dummy.matrix.toArray(matrices, used * 16);
      used++;
    }
    const geometry = blades[lod].clone();
    for (const [name, data, per] of [['aClumpAngle', angle, 1], ['aClumpCenter', centre, 2], ['aClumpDist', dist, 1], ['aAccent', accent, 1], ['aGold', gold, 1]])
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data.slice(0, used * per), per));
    const mesh = new THREE.InstancedMesh(geometry, cheap ? (cheapMaterial ??= makeMaterial(true)) : material, Math.max(1, used));
    mesh.instanceMatrix.array.set(matrices.subarray(0, used * 16));
    mesh.count = used;
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += size;
    fitViewBox(mesh);
    group.add(mesh);
    return mesh;
  }

  return {
    group,
    get blades() { return count; },
    get built() { return built; },   // squares laid so far (test scripts: a steady view should stop adding)
    update(camera, elapsed, o) {
      group.visible = o.visible;
      if (!o.visible) return;
      const tip = o.tipRounding ?? null;
      const next = [o.size, o.spacing, o.reach, o.near, o.mid, o.levels, o.revision, tip].join();
      if (next !== key) { key = next; clear(); size = o.size; spacing = o.spacing; }
      if (tip !== rounding) {
        for (const geometry of blades) geometry.dispose();
        rounding = tip;
        blades = makeBlades(rounding);
      }
      uniforms.uReach.value = o.reach;
      uniforms.uGoldBase.value.set(o.goldBase); uniforms.uGoldTip.value.set(o.goldTip);
      uniforms.uPaintedBaseTint.value.set(o.paintedBaseTint ?? 0xffffff);
      uniforms.uPaintedTipTint.value.set(o.paintedTipTint ?? 0xffffff);
      uniforms.uSunDirection.value.copy(o.sun);
      uniforms.uDim.value = o.dim;
      // Zephyr's wind: gusts, calm spells and a slowly drifting direction (o.wind 0.7 = Zephyr's own strength)
      uniforms.uTime.value = elapsed;
      let gust = Math.sin(elapsed) * 0.6 + Math.sin(elapsed * 1.7) * 0.4;
      gust = Math.sqrt(gust * 0.5 + 0.5);
      const wind = o.wind / 0.7, gustScale = (o.gust ?? 0.8) / 0.8;
      const gustEnvelope = (0.5 + 0.5 * gust) * (0.3 + (Math.sin(elapsed * 0.04) * 0.5 + 0.5) * 0.7);
      uniforms.uWindStrength.value = THREE.MathUtils.lerp(0.65, gustEnvelope, Math.min(1, gustScale)) * wind;
      uniforms.uWaveStrength.value = 0.4 * gustScale;
      uniforms.uTurbAmount.value = 0.03 * (o.gust == null ? 1 : Math.min(1, wind));
      const turn = Math.sin(elapsed * 0.15) * 0.2 + 0.41;
      uniforms.uWindDirection.value.set(Math.cos(turn), Math.sin(turn));

      const px = o.origin?.x ?? camera.position.x, pz = o.origin?.y ?? camera.position.z;
      uniforms.uBladeOrigin.value.set(px, pz);
      const k = Math.ceil(o.reach / TILE), ci = Math.floor(px / TILE), cj = Math.floor(pz / TILE);
      // o.focus (focus-aware Zephyr, from the lens while the soft focus is on; else null): o.focus.dist / .range = the lens
      // focus and its sharp zone in metres, o.focus.blurAt(near, far) = the lens blur in pixels at the sharpest point of
      // a square between those distances.
      const focus = o.focus, want = [];
      let fx = 0, fz = 0, view = 1;   // focus-aware: the camera's look direction on the ground and the cosine of half its view width
      if (focus) {
        camera.getWorldDirection(_dir); const l = Math.hypot(_dir.x, _dir.z) || 1; fx = _dir.x / l; fz = _dir.z / l;
        const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov ?? 60) / 2) * (camera.aspect ?? 1)) + 0.25;
        view = Math.cos(Math.min(half, Math.PI));
      }
      for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) {
        const i = ci + a, j = cj + b, d = Math.hypot(Math.max(0, i * TILE - px, px - (i + 1) * TILE), Math.max(0, j * TILE - pz, pz - (j + 1) * TILE));
        if (d >= o.reach) continue;
        const levels = o.levels ?? 2;
        let lod = levels < 2 || d < (o.near ?? 8) ? 0 : levels < 3 || d < (o.mid ?? 20) ? 1 : 2, cheap = false;
        if (focus) {
          // Game-ready rules (2026-12-05 tests: a full-detail ring round the whole focus distance doubled the blades and
          // halved the frame rate). Full Zephyr only for squares in view whose middle is within the sharp zone + 3 m of the
          // focus; blurred squares: at least level 1 from 1.5 px blur, level 2 from 5 px, with the light shader; sharp
          // ground in front of the focus keeps the normal levels.
          const mx = (i + 0.5) * TILE - camera.position.x;
          const mz = (j + 0.5) * TILE - camera.position.z;
          const md = Math.hypot(mx, mz);
          const near = Math.hypot(Math.max(0, Math.abs(mx) - TILE / 2), Math.max(0, Math.abs(mz) - TILE / 2));
          const blur = focus.blurAt(near, near + TILE * Math.SQRT2);
          if (lod > 0 && Math.abs(md - focus.dist) <= focus.range + 3 && (md < TILE || (mx * fx + mz * fz) / md > view)) lod = 0;
          else if (blur >= 1.5) { lod = blur >= 5 ? 2 : Math.max(lod, 1); cheap = true; }
        }
        want.push([d, i, j, i + ',' + j + ':' + lod + (cheap ? 'c' : ''), lod, cheap]);
      }
      const keep = new Set(want.map((w) => w[3])), wantAt = new Map(want.map((w) => [w[1] + ',' + w[2], w[3]]));
      for (const [id, t] of tiles) if (!keep.has(id)) {
        // focus-aware: a square whose detail changed keeps its old blades until the new ones are laid (no holes while the focus moves)
        const at = id.slice(0, id.indexOf(':'));
        if (focus && wantAt.has(at) && !tiles.has(wantAt.get(at))) continue;
        count -= t.count; drop(t); tiles.delete(id);
      }
      let made = 0;
      const budget = tiles.size ? (focus ? 2 : 1) : 6;   // nearest squares at once, the rest one a frame (two while the focus re-levels them)
      for (const [, i, j, id, lod, cheap] of want.sort((a, b) => a[0] - b[0])) {
        if (tiles.has(id)) continue;
        const t = build(i, j, lod, cheap); tiles.set(id, t); count += t.count; built++;
        if (focus) for (const [old, ot] of tiles) if (old !== id && old.startsWith(i + ',' + j + ':')) { count -= ot.count; drop(ot); tiles.delete(old); }
        if (++made >= budget) break;
      }
      cullToView(tiles.values(), camera);
    },
  };
}

// Stylized grass (owner 2026-12-05 "Yes, try it"): wide, soft blades in place of Zephyr's thin ones. Blade shape, wind
// and the flat "lit from above" light with a backlight glow are copied from three-stylized (src/grass/GrassLayer.ts
// makeBladeGeometry, src/grass/shaders.ts); scanned CLEAN by safe-scan 2026-12-05. The placing in 4 m squares round
// the camera, the savanna swathe colours and the scene lights are ours (as zephyr-field.js), because the original
// samples one fixed small field.
// https://github.com/steve245270533/three-stylized
//
// MIT License
// Copyright (c) 2026 Steve245270533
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
import { roundGrassBladeTip } from './grass-blade-tip.js';
import { fitViewBox, cullToView } from './grass-view-cull.js';
import { GRASS_LAYER_GLSL, GRASS_LAYER_TINT, toggleGrassLayerColour } from './savanna-grass-overlay.js';
import { PAINTED_FIELD_GLSL, PAINTED_SURFACE_PHASE, NIGHT_LOOK } from './savanna-lighting.js';
import { CLOUD_SHADOW, CLOUD_SHADOW_GLSL } from '../cloud-shadow.js';
import { ANIMAL_SHADE, ANIMAL_SHADE_GLSL, ANIMAL_SHADE_TINT_GLSL } from './savanna-animal-shade.js';

// three-stylized grassWindVertexTransform (two moving sine waves, bent in from the tip), plus our reach fade
const VERT = /* glsl */ `
uniform float uTime, uWindStrength, uWindSpeed, uWindFrequency, uWindTurbulence, uWindLean, uReach;
uniform vec2 uBladeOrigin;
uniform vec2 uWindDirection;
varying float vBladeHeight;
varying vec3 vBladeNormal;
varying vec3 vWorldPosition;
varying float vSwathe;
#ifdef STYLIZED_FIELD_PALETTE
uniform float uPaintedSurfacePhase;
varying float vGreen, vMelt, vAnimalShade;
varying vec3 vCloudShade;
#endif

mat3 inverseTransposeMat3(mat3 matrix) {
  vec3 row0 = cross(matrix[1], matrix[2]);
  vec3 row1 = cross(matrix[2], matrix[0]);
  vec3 row2 = cross(matrix[0], matrix[1]);
  float determinant = dot(matrix[0], row0);
  return mat3(row0, row1, row2) / determinant;
}

vec3 deformGrassBlade(vec3 transformed) {
  mat4 instanceWorldMatrix = modelMatrix * instanceMatrix;
  vec3 baseWorldPosition = (instanceWorldMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float bladeHeight = uv.y;
  float primaryWave = sin(dot(baseWorldPosition.xz, uWindDirection) * uWindFrequency + uTime * uWindSpeed);
  vec2 perpendicular = vec2(-uWindDirection.y, uWindDirection.x);
  float secondaryWave = sin(dot(baseWorldPosition.xz, perpendicular) * uWindFrequency * 1.7 + uTime * uWindSpeed * 0.73) * uWindTurbulence;
  float tipMask = bladeHeight * bladeHeight;
  vec3 worldWind = vec3(uWindDirection.x, 0.0, uWindDirection.y) * ((primaryWave + secondaryWave) * uWindStrength + uWindLean);
  vec3 axisX = vec3(instanceWorldMatrix[0]);
  vec3 axisY = vec3(instanceWorldMatrix[1]);
  vec3 axisZ = vec3(instanceWorldMatrix[2]);
  vec3 localWind = vec3(
    dot(worldWind, axisX) / max(dot(axisX, axisX), 0.00001),
    dot(worldWind, axisY) / max(dot(axisY, axisY), 0.00001),
    dot(worldWind, axisZ) / max(dot(axisZ, axisZ), 0.00001)
  );
  return transformed + localWind * tipMask;
}

void main() {
  vBladeHeight = uv.y;
  mat4 instanceWorldMatrix = modelMatrix * instanceMatrix;
  vec3 root = (instanceWorldMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 transformed = deformGrassBlade(position);
  transformed *= 1.0 - smoothstep(uReach * 0.7, uReach, distance(root.xz, uBladeOrigin));   // fade out at the reach
  vSwathe = 0.5;
  #ifdef STYLIZED_FIELD_PALETTE
  float coarse, above = cameraPosition.y - root.y;
  vSwathe = sav2SwatheView(root.xz, distance(cameraPosition, root), above, 1.0, 1.0, coarse);
  vMelt = smoothstep(6.0, 30.0, above);
  vGreen = 0.0;
  #ifdef USE_INSTANCING_COLOR
  vGreen = instanceColor.r;
  #endif
  vCloudShade = uPaintedSurfacePhase < 1.5 ? mix(vec3(1.0), vgCloudShade(root.xz), uPaintedSurfacePhase > 0.5 ? 0.6 : 1.0) : vec3(1.0);
  vAnimalShade = root.y;   // the ground height under the blade: the animal shadow is read per pixel (fragment shader)
  #elif defined(STYLIZED_SWATHE)
  vSwathe = sav2Swathe(root.xz, 1.0, 1.0);
  #endif
  vBladeNormal = normalize(inverseTransposeMat3(mat3(instanceWorldMatrix)) * normal);
  vWorldPosition = (instanceWorldMatrix * vec4(transformed, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPosition, 1.0);
}
`;

// three-stylized grassFragmentShader: lit as if every blade faced straight up (no per-blade shimmer) plus a backlight
// glow when looking towards the sun through a blade. Ours: the swathe colour and the scene's own sky and sun lights.
const FRAG = /* glsl */ `
#include <common>
#include <lights_pars_begin>
uniform vec3 uGrassBottom, uGrassTop, uSunDirection, uPaintedBaseTint, uPaintedTipTint;
uniform float uBacklightStrength, uBacklightPower, uBacklightTip, uDim, uFlat, uFieldMatch;
varying float vBladeHeight;
varying vec3 vBladeNormal;
varying vec3 vWorldPosition;
varying float vSwathe;
#ifdef STYLIZED_FIELD_PALETTE
uniform vec3 uGreenBase, uGreenTip;
uniform float uGrassSoft;
varying float vGreen, vMelt, vAnimalShade;
varying vec3 vCloudShade;
${ANIMAL_SHADE_GLSL}${ANIMAL_SHADE_TINT_GLSL}
#endif

void main() {
  float gradient = smoothstep(0.08, 1.0, vBladeHeight);
  #ifdef STYLIZED_FIELD_PALETTE
  float shade = clamp(0.5 + (vSwathe - 0.5) * 0.8, 0.0, 1.0);
  vec3 straw = sav2GrassGoldColor(sav2SwatheColor(vSwathe), vBladeHeight, vMelt, uGrassSoft);
  straw *= mix(uPaintedBaseTint, uPaintedTipTint, smoothstep(0.0, 1.0, vBladeHeight));
  vec3 green = sav2GrassGreenColor(uGreenBase, uGreenTip, shade, vBladeHeight);
  vec3 grassColor = mix(straw, green, vGreen) * vCloudShade;
  #elif defined(STYLIZED_SWATHE)
  vec3 body = sav2SwatheColor(vSwathe);
  // uFlat (sandbox trial, 0 = as before): the dark root and the light tip move towards the body colour, for a softer, more painted blade
  vec3 grassColor = mix(body * mix(vec3(0.72, 0.55, 0.45), vec3(0.95, 0.91, 0.87), uFlat), body * mix(vec3(1.06, 1.12, 1.18), vec3(1.01, 1.03, 1.04), uFlat), gradient);
  grassColor *= mix(uPaintedBaseTint, uPaintedTipTint, gradient);
  #else
  vec3 grassColor = mix(uGrassBottom, uGrassTop, gradient);
  #endif
  // flat light from straight up (view space), from the scene's sky and sun
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 irr = ambientLightColor, sun = vec3(0.0);
  #if NUM_HEMI_LIGHTS > 0
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) irr += getHemisphereLightIrradiance(hemisphereLights[i], upV);
  #endif
  #if NUM_DIR_LIGHTS > 0
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) { irr += directionalLights[i].color * max(dot(upV, directionalLights[i].direction), 0.0); sun += directionalLights[i].color; }
  #endif
  vec3 lightDirection = normalize(uSunDirection);
  vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
  float viewToSun = pow(max(dot(viewDirection, -lightDirection), 0.0), uBacklightPower);
  float edgeOn = 1.0 - abs(dot(normalize(vBladeNormal), lightDirection));
  float thinTip = mix(1.0, vBladeHeight, uBacklightTip);
  float transmission = viewToSun * edgeOn * thinTip * uBacklightStrength;
  vec3 lit = grassColor * irr * RECIPROCAL_PI;
  lit += grassColor * 1.25 * sun * RECIPROCAL_PI * transmission * 0.35;
  #ifdef STYLIZED_FIELD_PALETTE
  // the field grass (field-grass.js, Lambert with leaning normals and fog) came out brighter than this flat light from
  // straight up: measured 18 % darker on screen in every band (owner 2026-12-07 "the near grass colors are off")
  lit *= uFieldMatch;
  lit = paintedFieldLight(lit, smoothstep(0.25, 0.94, vBladeHeight));
  lit = savannaShadeTint(lit, savannaAnimalShadeAt(vWorldPosition.xz, vWorldPosition.y - vAnimalShade) * mix(1.0, 0.7, vBladeHeight));
  #else
  lit *= uDim;
  #endif
  #ifdef SAVANNA_GRASS_LAYER_OVERLAY
  lit = grassLayerColour(lit);
  #endif
  #ifdef TONE_MAPPING
  lit = toneMapping(lit);
  #endif
  gl_FragColor = linearToOutputTexel(vec4(lit, 1.0));
}
`;

// three-stylized makeBladeGeometry: a blade of `segments` pieces, 1 wide and 1 tall (the blade's scale sets the size),
// curving forward by `lean` towards the tip
// Softer tip (owner 2026-12-06 "can we make tips of grass rounder, it feels sharp now"; first tried as a round cap).
// Owner then: "neither, you make them way too round, simply too spiky" (a round cap made tall blades end like fingers).
// So no round end at all: r (0..1) changes the taper. 0 = the original, thinning into a long needle; 1 = a leaf shape
// that stays wide longer and closes in a short, soft point. The blade always ends in a point. Two extra rows near the
// top keep that curve smooth (4 more triangles a near blade, 2 at the far levels).
function makeRoundBladeGeometry(segments, lean, r = 1) {
  const rows = [];
  const body = (t) => 0.5 * ((1 - r) * Math.pow(1 - t, 1.2) + r * Math.pow(1 - t * t, 0.6));
  for (let i = 0; i < segments; i++) { const t = i / segments; rows.push([t, body(t)]); }
  for (const t of segments >= 3 ? [0.88, 0.95] : [0.85]) if (t > rows[rows.length - 1][0]) rows.push([t, body(t)]);
  const positions = [], uvs = [], indices = [];
  rows.forEach(([t, w], r) => {
    positions.push(-w, t, lean * t * t, w, t, lean * t * t); uvs.push(0, t, 1, t);
    if (r < rows.length - 1) { const v = r * 2; indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
  });
  const top = rows.length * 2, last = top - 2;
  positions.push(0, 1, lean); uvs.push(0.5, 1); indices.push(last, top, last + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
// round > 0: the softer-tip blade above; 0 = the original needle-pointed blade
function makeBladeGeometry(segments, lean, round = 0) {
  if (round > 0) return makeRoundBladeGeometry(segments, lean, Math.min(1, round));
  const positions = new Float32Array((segments * 2 + 1) * 3);
  const uvs = new Float32Array((segments * 2 + 1) * 2);
  const indices = [];
  for (let row = 0; row < segments; row += 1) {
    const t = row / segments;
    const width = 0.5 * Math.pow(1 - t, 1.2);
    const bend = lean * t * t;
    const vertex = row * 2;
    positions.set([-width, t, bend, width, t, bend], vertex * 3);
    uvs.set([0, t, 1, t], vertex * 2);
    if (row < segments - 1) indices.push(vertex, vertex + 2, vertex + 1, vertex + 1, vertex + 2, vertex + 3);
  }
  positions.set([0, 1, lean], segments * 6);
  uvs.set([0.5, 1], segments * 4);
  const finalLeft = (segments - 1) * 2;
  indices.push(finalLeft, segments * 2, finalLeft + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const TILE = 4;
// three-stylized defaults: 40 blades a square metre, 3.5-16 cm wide, 0.7-1.5 m tall (at our size 2), 4 pieces (7 triangles).
// Detail levels past o.near / o.mid: fewer, wider blades of fewer pieces (as zephyr-field.js).
const DENSITY = 40, LEVELS = [{ seg: 4, keep: 1, wide: 1 }, { seg: 2, keep: 0.5, wide: 1.4 }, { seg: 1, keep: 0.3, wide: 1.8 }];

// swatheGLSL (optional): the game's painted swathe code (savanna-lighting.js SAV2_SWATHE_GLSL), as zephyr-field.js
export function createStylizedGrass({ scene, sample, swatheGLSL = '', grassPatches = null, roundedTips = false, fieldPaint = null }) {
  const group = new THREE.Group(); group.name = 'stylized-grass'; scene.add(group);
  const uniforms = {
    uTime: { value: 0 }, uWindStrength: { value: 0.22 }, uWindSpeed: { value: 1.1 }, uWindFrequency: { value: 0.55 }, uWindTurbulence: { value: 0.24 },
    uWindLean: { value: 0.035 }, uWindDirection: { value: new THREE.Vector2(1, 0) }, uReach: { value: 18 }, uBladeOrigin: { value: new THREE.Vector2() },
    uGrassBottom: { value: new THREE.Color() }, uGrassTop: { value: new THREE.Color() }, uSunDirection: { value: new THREE.Vector3(0.3, 0.8, 0.5) },
    uPaintedBaseTint: { value: new THREE.Color() }, uPaintedTipTint: { value: new THREE.Color() },
    uBacklightStrength: { value: 2.5 }, uBacklightPower: { value: 3 }, uBacklightTip: { value: 0.6 }, uDim: { value: 1 }, uFlat: { value: 0 }, uFieldMatch: { value: 1.65 },
  };
  const defines = swatheGLSL ? { STYLIZED_SWATHE: '' } : {};
  if (fieldPaint) defines.STYLIZED_FIELD_PALETTE = '';
  const vertexPaint = fieldPaint ? CLOUD_SHADOW_GLSL + ANIMAL_SHADE_GLSL : '';
  const fragmentPaint = fieldPaint ? PAINTED_FIELD_GLSL : '';
  const vertex = grassPatches ? grassPatches.glsl + VERT.replace('vSwathe = 0.5;', 'transformed *= sgPatchBladeScale(root.xz);\n  vSwathe = 0.5;') : VERT;
  const material = new THREE.ShaderMaterial({ vertexShader: swatheGLSL + vertexPaint + vertex,
    fragmentShader: GRASS_LAYER_GLSL + FRAG.replace('uniform vec3 uGrassBottom', swatheGLSL + fragmentPaint + 'uniform vec3 uGrassBottom'),
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, uniforms]), lights: true, side: THREE.DoubleSide, defines });
  Object.assign(material.uniforms, uniforms, grassPatches?.uniforms);
  if (fieldPaint) Object.assign(material.uniforms, fieldPaint, ANIMAL_SHADE, CLOUD_SHADOW, { uPaintedSurfacePhase: PAINTED_SURFACE_PHASE, uNightLook: NIGHT_LOOK, uGrassLayerTint: GRASS_LAYER_TINT[0] });
  const makeBlades = amount => LEVELS.map((level, i) => {
    const blade = makeBladeGeometry(level.seg, 0.1, amount);
    return roundedTips ? roundGrassBladeTip(blade, amount, { fine: i === 0 }) : blade;
  });
  let blades = makeBlades(0);
  const tiles = new Map();
  let key = '', size = 2, spacing = 0.07, count = 0, built = 0, wide = 1, round = 0;   // wide, round: sandbox trials (o.wide, o.round), 1 and 0 = as before

  function drop(tile) { group.remove(tile); tile.dispose(); }
  function clear() { for (const t of tiles.values()) drop(t); tiles.clear(); count = 0; }

  function build(ti, tj, lod) {
    const x0 = ti * TILE, z0 = tj * TILE, grid = [];
    for (let j = 0; j <= TILE; j++) for (let i = 0; i <= TILE; i++) {
      const p = sample(x0 + i, z0 + j);
      grid.push([p.h, p.crop === 1 ? p.coverage ?? 1 : 0, p.row || 0]);
    }
    const at = (x, z, k) => {
      const i = Math.min(TILE - 1, Math.floor(x)), j = Math.min(TILE - 1, Math.floor(z)), u = x - i, v = z - j, w = TILE + 1, o = j * w + i;
      return (grid[o][k] * (1 - u) + grid[o + 1][k] * u) * (1 - v) + (grid[o + w][k] * (1 - u) + grid[o + w + 1][k] * u) * v;
    };
    const L = LEVELS[lod], perM2 = DENSITY * (0.07 / spacing) ** 2 * L.keep, gap = 1 / Math.sqrt(perM2);
    const n = Math.max(1, Math.round(TILE / gap)), matrices = new Float32Array(n * n * 16);
    const green = fieldPaint ? new Uint8Array(n * n * 3) : null;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let seed = (Math.imul(ti, 73856093) ^ Math.imul(tj, 19349663) ^ 0x5bd1e995) >>> 0;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    let used = 0;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const lx = Math.min(TILE, Math.max(0, (a + random()) * gap)), lz = Math.min(TILE, Math.max(0, (b + random()) * gap));
      const cover = at(lx, lz, 1), pick = random(), turn = random(), w = random(), h = random();
      if (cover < 0.4 + pick * 0.35) continue;   // ragged edge: fewer and fewer blades towards bare ground
      // grass patches: a blade the shader would shrink to almost nothing is not drawn at all (owner 2026-12-07)
      if (grassPatches?.bladeScale && grassPatches.bladeScale(x0 + lx, z0 + lz) < 0.12) continue;
      const tall = (0.35 + 0.4 * h) * size * (0.55 + 0.45 * Math.min(1, cover));
      p.set(x0 + lx, at(lx, lz, 0) - 0.04, z0 + lz);
      q.setFromAxisAngle(up, turn * Math.PI * 2);
      s.set((0.035 + 0.125 * w) * size * 0.5 * L.wide * wide, tall, 1);
      m.compose(p, q, s); m.toArray(matrices, used * 16);
      if (green) green[used * 3] = Math.round(255 * THREE.MathUtils.clamp(at(lx, lz, 2), 0, 1));
      used++;
    }
    const mesh = new THREE.InstancedMesh(blades[lod], material, Math.max(1, used));
    mesh.instanceMatrix.array.set(matrices.subarray(0, used * 16));
    // The instance colour channel carries the green weight sampled by the ordinary tufts.
    if (green && used) mesh.instanceColor = new THREE.InstancedBufferAttribute(green.subarray(0, used * 3), 3, true);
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
    get built() { return built; },
    setLayerOverlay(enabled) { if (fieldPaint) toggleGrassLayerColour(material, enabled); },
    update(camera, elapsed, o) {
      group.visible = o.visible;
      if (!o.visible) return;
      const next = [o.size, o.spacing, o.reach, o.near, o.mid, o.levels, o.revision, o.wide ?? 1, o.round ?? 0].join();
      if (next !== key) {
        key = next; clear(); size = o.size; spacing = o.spacing; wide = o.wide ?? 1;
        if ((o.round ?? 0) !== round) { round = o.round ?? 0; for (const g of blades) g.dispose(); blades = makeBlades(round); }
      }
      uniforms.uFlat.value = o.flat ?? 0;
      uniforms.uReach.value = o.reach;
      uniforms.uGrassBottom.value.set(o.goldBase); uniforms.uGrassTop.value.set(o.goldTip);
      uniforms.uPaintedBaseTint.value.set(o.paintedBaseTint ?? 0xffffff);
      uniforms.uPaintedTipTint.value.set(o.paintedTipTint ?? 0xffffff);
      uniforms.uSunDirection.value.copy(o.sun);
      uniforms.uDim.value = o.dim;
      uniforms.uTime.value = elapsed;
      // the same slow gusts and drifting direction as zephyr-field.js (o.wind 0.7 = the original's own strength)
      let gust = Math.sin(elapsed) * 0.6 + Math.sin(elapsed * 1.7) * 0.4;
      gust = Math.sqrt(gust * 0.5 + 0.5);
      const wind = o.wind / 0.7, gustScale = (o.gust ?? 0.8) / 0.8;
      uniforms.uWindStrength.value = 0.22 * THREE.MathUtils.lerp(0.85, 0.6 + 0.4 * gust, Math.min(1, gustScale)) * wind;
      uniforms.uWindTurbulence.value = 0.24 * gustScale;
      uniforms.uWindLean.value = 0.035 * (o.gust == null ? 1 : Math.min(1, wind));
      const turn = Math.sin(elapsed * 0.15) * 0.2 + 0.41;
      uniforms.uWindDirection.value.set(Math.cos(turn), Math.sin(turn));

      const px = o.origin?.x ?? camera.position.x, pz = o.origin?.y ?? camera.position.z;
      uniforms.uBladeOrigin.value.set(px, pz);
      const k = Math.ceil(o.reach / TILE), ci = Math.floor(px / TILE), cj = Math.floor(pz / TILE);
      const want = [];
      for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) {
        const i = ci + a, j = cj + b, d = Math.hypot(Math.max(0, i * TILE - px, px - (i + 1) * TILE), Math.max(0, j * TILE - pz, pz - (j + 1) * TILE));
        if (d >= o.reach) continue;
        const levels = o.levels ?? 2, lod = levels < 2 || d < (o.near ?? 8) ? 0 : levels < 3 || d < (o.mid ?? 20) ? 1 : 2;
        want.push([d, i, j, i + ',' + j + ':' + lod, lod]);
      }
      const keep = new Set(want.map((w) => w[3]));
      for (const [id, t] of tiles) if (!keep.has(id)) { count -= t.userData.allN ?? t.count; drop(t); tiles.delete(id); }
      let made = 0;
      const budget = tiles.size ? 2 : 12;   // nearest squares at once, the rest two a frame
      for (const [, i, j, id, lod] of want.sort((a, b) => a[0] - b[0])) {
        if (tiles.has(id)) continue;
        const t = build(i, j, lod); tiles.set(id, t); count += t.count; built++;
        if (++made >= budget) break;
      }
      cullToView(tiles.values(), camera, { x: px, z: pz, reach: o.reach, keep: o.keep ?? 1 });
    },
  };
}

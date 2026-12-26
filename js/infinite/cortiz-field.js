import * as THREE from 'three';
import { roundGrassBladeTip } from './grass-blade-tip.js';
import { fitViewBox, cullToView } from './grass-view-cull.js';
import { addGrassLayerColour, toggleGrassLayerColour } from './savanna-grass-overlay.js';
import { ANIMAL_SHADE, ANIMAL_SHADE_GLSL, ANIMAL_SHADE_TINT_GLSL } from './savanna-animal-shade.js';
import { makeBladeGeometry, makeBladeMaterial, createGrassFieldUniforms, buildSurfaceSampler, samplePoint, seededLcg } from './vendor/cortiz-grass.js';
import { SAVANNA_PATCH_CONTROLS_GLSL, SAVANNA_PATCH_U } from './savanna-grass-patches.js';
import { SAV2_SWATHE_GLSL } from './savanna-lighting.js';

const TILE = 6;
const DETAIL = [{ segments: 3, density: 1, width: 1 }, { segments: 2, density: 0.55, width: 1.25 }, { segments: 1, density: 0.3, width: 1.55 }];

export function createCortizField(scene, sample) {
  const group = new THREE.Group();
  group.name = 'cortiz-grass';
  scene.add(group);
  const { surface: u } = createGrassFieldUniforms();
  u.uDirtColor = SAVANNA_PATCH_U.uSgPatchSoil;
  u.uShadowSamples.value = 1;
  u.uBrightness.value = 0.64;
  const reachUniform = { value: 18 };
  const bladeOrigin = { value: new THREE.Vector2() };
  const material = makeBladeMaterial(u);
  const upstream = material.onBeforeCompile;
  material.onBeforeCompile = shader => {
    upstream(shader);
    Object.assign(shader.uniforms, SAVANNA_PATCH_U, ANIMAL_SHADE, { uCortizReach: reachUniform, uBladeOrigin: bladeOrigin });
    // Field colours (owner 2026-12-07 "the near grass colors are off"): the blades take the same painted swathe colour
    // as the field around them (savanna-lighting.js), not Cortiz's own Colour bottom / top, which made them orange
    shader.vertexShader = shader.vertexShader
      .replace('varying float vDirt;', SAV2_SWATHE_GLSL + SAVANNA_PATCH_CONTROLS_GLSL + ANIMAL_SHADE_GLSL + '\nuniform float uCortizReach;\nuniform vec2 uBladeOrigin;\nvarying float vDirt, vAnimalShade, vSwathe, vMelt;')
      .replace('vDirt = groundDirt(baseXZ);', `vec3 savannaPatch = sgGrassPatch(baseXZ);
  vDirt = savannaPatch.x;
  vAnimalShade = savannaAnimalShade(baseXZ);
  vec3 swRoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float swCoarse, swUp = cameraPosition.y - swRoot.y;
  vSwathe = sav2SwatheView(baseXZ, distance(cameraPosition, swRoot), swUp, 1.0, 1.0, swCoarse);
  vMelt = smoothstep(6.0, 30.0, swUp);`)
      .replace('(1.0 - uDirtCut * vDirt)', 'savannaPatch.y')
      .replace('vBladeN = normalize', 'transformed *= (1.0 - smoothstep(uCortizReach * 0.7, uCortizReach, distance(baseXZ, uBladeOrigin))) * step(_gmHash(floor(baseXZ * 512.0)), savannaPatch.z) * step(0.001, savannaPatch.y);\n  vBladeN = normalize');
    shader.fragmentShader = shader.fragmentShader
      .replace('varying float vDirt;', SAV2_SWATHE_GLSL + ANIMAL_SHADE_TINT_GLSL + 'varying float vDirt, vAnimalShade, vSwathe, vMelt;')
      .replace('vec3 _bladeCol = mix( uGrassBottom, uGrassTop, _gT );', 'vec3 _bladeCol = sav2GrassGoldColor(sav2SwatheColor(vSwathe), vBH, vMelt, 0.0);')
      .replace('#include <tonemapping_fragment>', `
        gl_FragColor.rgb = savannaShadeTint(gl_FragColor.rgb, vAnimalShade * mix(0.8, 0.55, vBH));
        #include <tonemapping_fragment>`);
    addGrassLayerColour(shader, 0);
  };
  u.uPatchStrength.value = 0;   // the swathe colour already varies across the field (the lush / dry blotches were the orange Colour bottom / top)
  material.customProgramCacheKey = () => 'savanna-cortiz-grass-v3';
  let rounding, blades = [];
  const field = new Map();
  const point = new THREE.Vector3();
  const blade = new THREE.Object3D();
  let key, count = 0, built = 0;

  function drop(mesh) {
    count -= mesh.userData.allN ?? mesh.count;
    group.remove(mesh);
    mesh.dispose();
  }

  function build(i, j, level, o) {
    const x = i * TILE, z = j * TILE, stride = TILE + 1;
    const positions = [], indices = [], cover = [];
    for (let t = 0; t <= TILE; t++) for (let s = 0; s <= TILE; s++) {
      const terrain = sample(x + s, z + t);
      positions.push(x + s, terrain.h - 0.04, z + t);
      cover.push(terrain.crop === 1 ? terrain.coverage ?? 1 : 0);
    }
    const triangle = (a, b, c) => {
      if (cover[a] + cover[b] + cover[c] >= 1.3) indices.push(a, b, c);
    };
    for (let t = 0; t < TILE; t++) for (let s = 0; s < TILE; s++) {
      const a = t * stride + s;
      triangle(a, a + stride, a + 1);
      triangle(a + 1, a + stride, a + stride + 1);
    }
    if (!indices.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    const surface = buildSurfaceSampler(new THREE.Mesh(geometry, material));
    geometry.dispose();
    const lod = DETAIL[level];
    // Adapt the demo's finite-field density to our streaming radius and shared Gap control.
    const density = Math.min(42 * (0.07 / o.spacing) ** 2, 34000 / (Math.PI * o.reach ** 2)) * lod.density;
    const capacity = Math.max(1, Math.round(surface.totalArea * density));
    const mesh = new THREE.InstancedMesh(blades[level], material, capacity);
    mesh.receiveShadow = true;
    const random = seededLcg(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 91711);
    let placed = 0;
    for (let n = 0; n < capacity; n++) {
      samplePoint(surface, random, point);
      const localX = point.x - x, localZ = point.z - z;
      const ix = Math.min(TILE - 1, Math.floor(localX)), iz = Math.min(TILE - 1, Math.floor(localZ));
      const a = iz * stride + ix, fx = localX - ix, fz = localZ - iz;
      const coverage = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(cover[a], cover[a + 1], fx),
        THREE.MathUtils.lerp(cover[a + stride], cover[a + stride + 1], fx), fz);
      blade.position.copy(point);
      // Cortiz's instance rotation and width/length ranges, scaled by the game's Blade size.
      blade.rotation.set((random() - 0.5) * 0.32, random() * Math.PI * 2, (random() - 0.5) * 0.08);
      blade.scale.set(0.06 * o.size * lod.width, (0.15 + random() * 0.1) * o.size, 1);
      if (random() > coverage) continue;
      blade.updateMatrix();
      mesh.setMatrixAt(placed++, blade.matrix);
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += o.size;
    fitViewBox(mesh);
    group.add(mesh);
    count += placed;
    built++;
    return mesh;
  }

  return {
    get blades() { return group.visible ? count : 0; },
    get built() { return built; },
    setLayerOverlay(enabled) { toggleGrassLayerColour(material, enabled); },
    update(camera, elapsed, o) {
      group.visible = o.visible;
      if (!o.visible) {
        for (const mesh of field.values()) if (mesh) drop(mesh);
        field.clear();
        return;
      }
      const next = [o.size, o.spacing, o.reach, o.near, o.mid, o.levels, o.revision, o.tipRounding].join();
      if (next !== key) {
        for (const mesh of field.values()) if (mesh) drop(mesh);
        field.clear();
        key = next;
      }
      if (rounding !== o.tipRounding || blades.length === 0) {
        for (const geometry of blades) geometry.dispose();
        rounding = o.tipRounding;
        blades = DETAIL.map((lod, i) => roundGrassBladeTip(makeBladeGeometry(lod.segments), rounding, { fine: i === 0 }));
      }
      reachUniform.value = o.reach;
      u.uTime.value = elapsed;
      u.uWindStrength.value = 0.3 * o.wind / 0.7;
      u.uWindLean.value = 0.27 * o.wind / 0.7;
      u.uWindTurb.value = 0.3 * o.gust;
      u.uWindDir.value.set(Math.cos(0.41), Math.sin(0.41));
      u.uGrassBottom.value.set(o.base);
      u.uGrassTop.value.set(o.tip);
      u.uPatchDry.value.copy(u.uGrassTop.value);
      u.uPatchLush.value.copy(u.uGrassBottom.value);
      u.uTransColor.value.copy(u.uGrassTop.value);
      u.uTransStrength.value = 0.55 * o.dim;
      u.uSunDir.value.copy(o.sun);
      u.uSunColor.value.copy(o.sunColor).multiplyScalar(o.sunIntensity);
      const x = o.origin?.x ?? camera.position.x, z = o.origin?.y ?? camera.position.z;
      bladeOrigin.value.set(x, z);
      const want = new Map();
      for (let i = Math.floor((x - o.reach) / TILE); i <= Math.floor((x + o.reach) / TILE); i++) {
        for (let j = Math.floor((z - o.reach) / TILE); j <= Math.floor((z + o.reach) / TILE); j++) {
          const d = Math.hypot(Math.max(0, i * TILE - x, x - (i + 1) * TILE), Math.max(0, j * TILE - z, z - (j + 1) * TILE));
          if (d >= o.reach) continue;
          const lod = o.levels < 2 || d < o.near ? 0 : o.levels < 3 || d < o.mid ? 1 : 2;
          want.set(i + ',' + j + ':' + lod, { d, i, j, lod });
        }
      }
      for (const [id, mesh] of field) if (!want.has(id)) {
        if (mesh) drop(mesh);
        field.delete(id);
      }
      let budget = field.size ? 2 : 8;
      for (const [id, tile] of [...want].sort((a, b) => a[1].d - b[1].d)) {
        if (field.has(id)) continue;
        field.set(id, build(tile.i, tile.j, tile.lod, o));
        if (--budget === 0) break;
      }
      cullToView(field.values(), camera, { x, z, reach: o.reach, keep: o.keep ?? 1 });
    },
  };
}


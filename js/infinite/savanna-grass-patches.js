import { Color, Vector4 } from 'three';
import { GROUND_MASK_GLSL } from './vendor/cortiz-grass.js';

const MAX_AREAS = 6;
const FIELDS = {
  density: { label: 'Blade density', min: 0.1, max: 1, step: 0.05, value: 1 },
  coverage: { label: 'Patch coverage', min: 0, max: 1, step: 0.01, value: 0 },
  size: { label: 'Patch size (m)', min: 2, max: 45, step: 1, value: 12 },
  edge: { label: 'Edge softness', min: 0.01, max: 0.3, step: 0.01, value: 0.07 },
  warp: { label: 'Ragged edges', min: 0, max: 2, step: 0.05, value: 0.2 },
  cut: { label: 'Shorten blades', min: 0, max: 1, step: 0.05, value: 0.8 },
};
const RADIUS = { label: 'Area radius (m)', min: 10, max: 180, step: 5, value: 55 };
const DEFAULTS = Object.fromEntries(Object.entries(FIELDS).map(([key, field]) => [key, field.value]));
const HOME_AREAS = [
  { id: 'elephants', name: 'Waterhole (elephants)', x: 244, z: 490, radius: 105, density: 0.45, coverage: 0.48, size: 18 },
  { id: 'giraffes', name: 'Start (giraffes)', x: 0, z: 0, radius: 75 },
];
const SAVE = 'savannaTallGrassPatches.v1.';
const STORAGE_VERSION = 2;

export const SAVANNA_PATCH_U = {
  uSgPatchShape: { value: new Vector4() },
  uSgPatchGrowth: { value: new Vector4() },
  uSgPatchCount: { value: 0 },
  uSgPatchAreas: { value: Array.from({ length: MAX_AREAS * 2 }, () => new Vector4()) },
  uSgPatchCuts: { value: new Float32Array(MAX_AREAS) },
  uSgPatchSoil: { value: new Color('#a67a43') },
};

const dirtStart = GROUND_MASK_GLSL.indexOf('float groundDirt(');
const parameterizedDirt = GROUND_MASK_GLSL.slice(dirtStart)
  .replace('groundDirt(vec2 worldXZ)', 'sgPatchDirt(vec2 worldXZ, vec4 shape)')
  .replaceAll('uDirtCoverage', 'shape.x').replaceAll('uDirtScale', 'shape.y')
  .replaceAll('uDirtSoftness', 'shape.z').replaceAll('uDirtWarp', 'shape.w');

// Cortiz's same world-space pattern on the standing grass, the distance cards and the ground.
export const SAVANNA_PATCH_CONTROLS_GLSL = parameterizedDirt + `
uniform int uSgPatchCount;
uniform vec4 uSgPatchShape, uSgPatchGrowth, uSgPatchAreas[${MAX_AREAS * 2}];
uniform float uSgPatchCuts[${MAX_AREAS}];
uniform vec3 uSgPatchSoil;
vec3 sgGrassPatch(vec2 xz) {
  vec4 shape = uSgPatchShape;
  vec2 growth = uSgPatchGrowth.xy;
  for (int i = 0; i < ${MAX_AREAS}; ++i) {
    if (i >= uSgPatchCount) break;
    vec4 area = uSgPatchAreas[2 * i];
    vec4 local = uSgPatchAreas[2 * i + 1];
    float inside = 1.0 - smoothstep(area.z * 0.65, area.z, distance(xz, area.xy));
    vec4 areaShape = vec4(area.w, local.x, local.y, local.z);
    vec2 areaGrowth = vec2(local.w, uSgPatchCuts[i]);
    shape = mix(shape, areaShape, inside * step(vec4(0.0), areaShape));
    growth = mix(growth, areaGrowth, inside * step(vec2(0.0), areaGrowth));
  }
  float dirt = shape.x <= 0.001 ? 0.0 : sgPatchDirt(xz, shape);
  // owner 2026-12-07 "patches should hav 0 grass": inside a patch (dirt over half) there is no blade at all;
  // Shorten blades now only shapes the soft edge
  return vec3(dirt, (1.0 - dirt * growth.y) * step(dirt, 0.5), growth.x);
}
float sgPatchBladeScale(vec2 xz) {
  vec3 result = sgGrassPatch(xz);
  return result.y * step(_gmHash(floor(xz * 512.0)), result.z);
}
// rank: the blade's place (0..1) in its square's shuffled list; field-grass.js draws only the first part of the list
// (patchMaxDensity below), so Blade density cuts real blades, and this keeps the rest matching the local density
float sgPatchBladeScaleRank(vec2 xz, float rank) {
  vec3 result = sgGrassPatch(xz);
  return result.y * step(rank, result.z);
}
`;
export const SAVANNA_PATCH_GLSL = GROUND_MASK_GLSL.slice(0, dirtStart) + SAVANNA_PATCH_CONTROLS_GLSL;

// The same blade size as sgPatchBladeScale() above, worked out on the CPU (owner 2026-12-07 "patch coverage should
// reduce tris massively, has 0 impact"): the shader only shrank patch blades to nothing, so they were still drawn. Grass
// that lays its blades out in JS (stylized-grass.js) asks this first and leaves out blades that would be gone.
const fract = v => v - Math.floor(v);
function gmHash(x, y) {
  let px = fract(x * 127.1), py = fract(y * 311.7);
  const d = px * (px + 19.19) + py * (py + 19.19);
  px += d; py += d;
  return fract(px * py);
}
function gmNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = gmHash(ix, iy), b = gmHash(ix + 1, iy), c = gmHash(ix, iy + 1), d = gmHash(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
function gmFbm(x, y) {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < 4; i++) { v += a * gmNoise(x, y); n += a; x = x * 2.03 + 3.1; y = y * 2.03 + 7.7; a *= 0.5; }
  return v / Math.max(n, 0.001);
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// sizeOnly: leave out the Blade density thinning (field-grass.js does that by list place)
export function patchBladeScale(x, z, sizeOnly = false) {
  const u = SAVANNA_PATCH_U, g = u.uSgPatchShape.value, gr = u.uSgPatchGrowth.value;
  const shape = [g.x, g.y, g.z, g.w], growth = [gr.x, gr.y];
  for (let i = 0; i < u.uSgPatchCount.value; i++) {
    const area = u.uSgPatchAreas.value[2 * i], local = u.uSgPatchAreas.value[2 * i + 1];
    const inside = 1 - smooth(area.z * 0.65, area.z, Math.hypot(x - area.x, z - area.y));
    if (inside <= 0) continue;
    const areaShape = [area.w, local.x, local.y, local.z], areaGrowth = [local.w, u.uSgPatchCuts.value[i]];
    for (let k = 0; k < 4; k++) if (areaShape[k] >= 0) shape[k] += (areaShape[k] - shape[k]) * inside;
    for (let k = 0; k < 2; k++) if (areaGrowth[k] >= 0) growth[k] += (areaGrowth[k] - growth[k]) * inside;
  }
  let dirt = 0;
  if (shape[0] > 0.001) {
    let px = x * shape[1], py = z * shape[1];
    if (shape[3] > 0.001) {
      const wx = gmFbm(px + 11.3, py + 2.7), wy = gmFbm(px + 5.9, py + 17.1);
      px += (wx - 0.5) * shape[3]; py += (wy - 0.5) * shape[3];
    }
    const threshold = 1 - shape[0];
    dirt = smooth(threshold - shape[2], threshold + shape[2], gmFbm(px, py));
  }
  if (dirt > 0.5) return 0;   // inside a patch: no grass (same rule as the shader)
  if (sizeOnly) return 1 - dirt * growth[1];
  const keep = gmHash(Math.floor(x * 512), Math.floor(z * 512)) <= growth[0] ? 1 : 0;
  return (1 - dirt * growth[1]) * keep;
}

// the highest Blade density anywhere in the square x0..x1, z0..z1 (the map default, or an area that reaches it)
export function patchMaxDensity(x0, z0, x1, z1) {
  const u = SAVANNA_PATCH_U;
  let d = u.uSgPatchGrowth.value.x;
  for (let i = 0; i < u.uSgPatchCount.value; i++) {
    const area = u.uSgPatchAreas.value[2 * i], own = u.uSgPatchAreas.value[2 * i + 1].w;
    if (own < 0) continue;
    const ex = Math.max(x0 - area.x, 0, area.x - x1), ez = Math.max(z0 - area.y, 0, area.y - z1);
    if (Math.hypot(ex, ez) < area.z) d = Math.max(d, own);
  }
  return Math.min(1, d);
}

function restrict(value, field) {
  return Number.isFinite(value) ? Math.min(field.max, Math.max(field.min, value)) : field.value;
}

export function createSavannaGrassPatches(seed) {
  const storage = SAVE + seed;
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storage)); } catch {}
  const zones = HOME_AREAS.map(area => ({ ...area }));
  const global = { ...DEFAULTS };
  const readFields = (target, source, inherited = null) => {
    for (const [key, field] of Object.entries(FIELDS)) {
      if (!Number.isFinite(source?.[key])) continue;
      const value = restrict(source[key], field);
      if (!inherited || value !== inherited[key]) target[key] = value;
    }
  };
  const zoneFor = id => zones.find(area => area.id === id);
  const clearOverrides = area => { for (const key of Object.keys(FIELDS)) delete area[key]; };
  readFields(global, saved?.global);
  if (Array.isArray(saved?.zones)) for (const source of saved.zones) {
    if (!source || typeof source.id !== 'string') continue;
    const preset = HOME_AREAS.find(home => home.id === source.id);
    let area = zoneFor(source.id);
    if (!area && zones.length < MAX_AREAS && Number.isFinite(source.x) && Number.isFinite(source.z)) {
      area = { id: source.id, name: String(source.name).slice(0, 32), x: source.x, z: source.z, radius: RADIUS.value };
      zones.push(area);
    }
    if (!area) continue;
    // Legacy presets saved every displayed value, including their untouched defaults.
    // Keep custom areas intact and recover inheritance for untouched built-in fields.
    clearOverrides(area);
    readFields(area, source, saved.version !== STORAGE_VERSION && preset
      ? Object.fromEntries(Object.entries(DEFAULTS).filter(([key]) => !Object.hasOwn(preset, key)))
      : null);
    if (saved.version !== STORAGE_VERSION && preset) {
      for (const key of Object.keys(FIELDS)) {
        if (!Number.isFinite(source[key]) && Object.hasOwn(preset, key)) area[key] = preset[key];
      }
    }
    if (Number.isFinite(source.radius)) area.radius = restrict(source.radius, RADIUS);
  }

  const apply = () => {
    const u = SAVANNA_PATCH_U;
    u.uSgPatchShape.value.set(global.coverage, 1 / global.size, global.edge, global.warp);
    u.uSgPatchGrowth.value.set(global.density, global.cut, 0, 0);
    u.uSgPatchCount.value = zones.length;
    zones.forEach((area, i) => {
      // Negative values tell the shader to keep the map value or an overlapping area's setting.
      u.uSgPatchAreas.value[2 * i].set(area.x, area.z, area.radius, area.coverage ?? -1);
      u.uSgPatchAreas.value[2 * i + 1].set(area.size == null ? -1 : 1 / area.size, area.edge ?? -1, area.warp ?? -1, area.density ?? -1);
      u.uSgPatchCuts.value[i] = area.cut ?? -1;
    });
  };
  let revision = 0;
  const snapshot = () => ({ version: STORAGE_VERSION, global: { ...global }, zones: zones.map(area => ({ ...area })) });
  const save = () => {
    apply();
    revision++;
    try { localStorage.setItem(storage, JSON.stringify(snapshot())); } catch {}
  };
  apply();
  return {
    fields: FIELDS,
    radius: RADIUS,
    snapshot,
    get revision() { return revision; },
    get areas() { return zones.map(({ id, name }) => ({ id, name })); },
    get canAdd() { return zones.length < MAX_AREAS; },
    get(id) {
      if (id === 'global') return global;
      const area = zoneFor(id);
      return area ? { ...global, ...area } : undefined;
    },
    hasOverrides(id) {
      const area = zoneFor(id);
      return Boolean(area && Object.keys(FIELDS).some(key => Object.hasOwn(area, key)));
    },
    useMapDefaults(id) {
      const area = zoneFor(id);
      if (!area) return;
      clearOverrides(area);
      save();
    },
    set(id, key, value) {
      const area = id === 'global' ? global : zoneFor(id);
      const field = key === 'radius' && id !== 'global' ? RADIUS : FIELDS[key];
      if (!area || !field || !Number.isFinite(value)) return;
      area[key] = restrict(value, field);
      save();
    },
    add(x, z) {
      if (!this.canAdd || !Number.isFinite(x) || !Number.isFinite(z)) return null;
      const id = 'custom-' + Date.now();
      zones.push({ id, name: 'Area at ' + Math.round(x) + ', ' + Math.round(z), x, z, radius: RADIUS.value });
      save();
      return id;
    },
    reset(id) {
      if (id === 'global') {
        Object.assign(global, DEFAULTS);
      } else {
        const area = zoneFor(id);
        if (!area) return;
        clearOverrides(area);
        Object.assign(area, HOME_AREAS.find(home => home.id === id) ?? { radius: RADIUS.value });
      }
      save();
    },
    remove(id) {
      const index = zones.findIndex(area => area.id === id);
      if (index < HOME_AREAS.length) return;
      zones.splice(index, 1);
      save();
    },
    isCustom(id) { return zones.findIndex(area => area.id === id) >= HOME_AREAS.length; },
  };
}


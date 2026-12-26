import { Vector3, Vector4 } from 'three';

// Animal shadows on the Savanna 2 ground and grass. animal-shadow-map.js draws the nearby animals, flattened along the
// sun onto their feet level, into a top-down picture round the view (owner 2026-12-07 "shadows are bad": was one soft
// oval per animal, beside it, up to 6 animals). The ground and the grass roots read the same picture, so the shadow
// keeps the animal's outline across the gaps between blades.
export const ANIMAL_SHADE = {
  uAnimalShadowMap: { value: null },
  uAnimalShadowBox: { value: new Vector4() },   // x, z of the picture's middle, its size in metres, on (1) or off (0)
  uAnimalShadeAmt: { value: 0 },
  uAnimalShadowSun: { value: new Vector3(0, 1, 0) },   // the sun direction the picture was drawn with
  // the colour the lit ground is multiplied by in full shadow: the same as the tree shadows (valley-tree-shade.js), cool
  // blue by day, dark warm maroon at a low sun (set each frame by animal-shadow-map.js)
  uAnimalShadeTint: { value: new Vector3(0.36, 0.50, 0.68) },
};

// for fragment shaders that darken with the shade: colour = savannaShadeTint(colour, shade)
export const ANIMAL_SHADE_TINT_GLSL = `
uniform vec3 uAnimalShadeTint;
vec3 savannaShadeTint(vec3 c, float s) { return mix(c, c * uAnimalShadeTint, clamp(s * 2.0, 0.0, 1.0)); }
`;

export const ANIMAL_SHADE_GLSL = `
uniform sampler2D uAnimalShadowMap;
uniform vec4 uAnimalShadowBox;
uniform float uAnimalShadeAmt;
uniform vec3 uAnimalShadowSun;
float savannaAnimalShade(vec2 xz);
// a point h metres above the ground (a grass blade's middle or tip): follow the sun ray down to the ground and read the
// picture there, so the shadow falls on the grass tops the camera sees, not only on the hidden ground between the blades
float savannaAnimalShadeAt(vec2 xz, float h) {
  return savannaAnimalShade(xz - uAnimalShadowSun.xz * (max(h, 0.0) / max(uAnimalShadowSun.y, 0.1)));
}
float savannaAnimalShade(vec2 xz) {
  if (uAnimalShadeAmt <= 0.0 || uAnimalShadowBox.w <= 0.0) return 0.0;
  vec2 uv = vec2(xz.x - uAnimalShadowBox.x, uAnimalShadowBox.y - xz.y) / uAnimalShadowBox.z + 0.5;
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return 0.0;
  return texture2D(uAnimalShadowMap, uv).r * uAnimalShadeAmt;
}
`;

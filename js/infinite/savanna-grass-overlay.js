import { Color } from 'three';

export const GRASS_LAYER_COLOURS = ['#48d8ef', '#b998ff', '#ff83a8'];
export const GRASS_LAYER_TINT = GRASS_LAYER_COLOURS.map(colour => ({ value: new Color(colour) }));

export const GRASS_LAYER_GLSL = [
  '#ifdef SAVANNA_GRASS_LAYER_OVERLAY',
  'uniform vec3 uGrassLayerTint;',
  'vec3 grassLayerColour(vec3 colour) {',
  '  float light = mix(0.50, 1.0, smoothstep(0.04, 0.68, dot(colour, vec3(0.2126, 0.7152, 0.0722))));',
  '  return mix(colour, uGrassLayerTint * light, 0.88);',
  '}',
  '#endif',
  '',
].join('\n');

export function addGrassLayerColour(shader, layer) {
  shader.uniforms.uGrassLayerTint = GRASS_LAYER_TINT[layer];
  shader.fragmentShader = GRASS_LAYER_GLSL + shader.fragmentShader.replace('#include <tonemapping_fragment>', [
    '#ifdef SAVANNA_GRASS_LAYER_OVERLAY',
    'gl_FragColor.rgb = grassLayerColour(gl_FragColor.rgb);',
    '#endif',
    '#include <tonemapping_fragment>',
  ].join('\n'));
}

export function toggleGrassLayerColour(material, enabled) {
  if (Boolean(material.defines?.SAVANNA_GRASS_LAYER_OVERLAY) === enabled) return;
  if (enabled) material.defines = { ...material.defines, SAVANNA_GRASS_LAYER_OVERLAY: 1 };
  else delete material.defines.SAVANNA_GRASS_LAYER_OVERLAY;
  material.needsUpdate = true;
}

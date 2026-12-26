// Zephyr's clump lean, accent blades, and light transmission adapted to Savanna's grass tiles.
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

export const ZEPHYR_PLACEMENT = /* glsl */ `
  vZephyr = uZephyrEnabled * (1.0 - smoothstep(uZephyrPatch.z, uZephyrPatch.w, distance(xz, uZephyrPatch.xy)));
  // Jittered clump centres reuse the grass grid, so field coverage costs no additional instances.
  vec2 clumpCell = floor(xz / 0.72);
  vec4 clumpSeed = vgHash4(clumpCell);
  vec2 clumpCentre = (clumpCell + mix(vec2(0.28), vec2(0.72), clumpSeed.xy)) * 0.72;
  vec2 clumpOut = (xz - clumpCentre) / 0.72;
  xz = mix(xz, clumpCentre, vZephyr * (0.04 + clumpSeed.w * 0.12));
`;

export const ZEPHYR_PROFILE = /* glsl */ `
  float accent = step(0.95, fract(hs.x * 19.17 + hs.y * 11.83));
  float bankGrowth = mix(0.62, 1.0, smoothstep(0.30, 0.80, crop));
  float tuftHeight = 0.74 + clumpSeed.z * 0.30 + hs.z * 0.18 + accent * 0.20;
  hgt *= mix(1.0, tuftHeight * bankGrowth, vZephyr);
  float slender = mix(0.34, 0.54, hs.x) * mix(0.70, 1.0, smoothstep(0.0, 0.40, position.y));
  wid *= mix(1.0, slender * mix(0.75, 1.0, bankGrowth), vZephyr);
`;

export const ZEPHYR_BEND = /* glsl */ `
  // One shared downwind sweep, with firm roots and loose tips; it stays when the gust dies down.
  float falloff = position.y * position.y;
  // Neighbours lean together, and the direction turns slowly across the bank, so it reads as swirls, not combed rows.
  float flow = (texture(uNoise, xz * 0.011).r - 0.5) * 3.0;
  vec2 lean = mat2(cos(flow), sin(flow), -sin(flow), cos(flow)) * uWindDir;
  p.xz += vZephyr * hgt * falloff * (clumpOut * 0.10 + lean * (0.16 + gust * 0.10 + sway * 0.05));
  p.y *= 1.0 - 0.06 * vZephyr * falloff;
`;

export const ZEPHYR_TRANSMISSION = /* glsl */ `
  vec3 transmissionDir = normalize(directionalLights[0].direction + normal * 0.4);
  float backlit = max(dot(normalize(-vViewPosition), transmissionDir), 0.0);
  float zephyrTransmission = backlit * backlit * backlit * vT * uTrans;
  grassTransmission = mix(grassTransmission, zephyrTransmission, vZephyr);
`;

export const ZEPHYR_ROOT_SHADE = /* glsl */ `
  float zephyrRootShade = mix(mix(0.72, 0.42, vGreen), mix(1.0, 1.10, vGreen), smoothstep(0.02, 0.85, vT));
  vec3 olive = outgoingLight * vec3(1.08, 0.96, 0.66);
  float straw = smoothstep(0.60, 0.96, vShade);
  vec3 grassColour = mix(olive, outgoingLight * vec3(1.27, 0.85, 0.54), straw * 0.75);
  // the olive tint is for the green bank only; the gold grass keeps its own colour and just gets shaded roots
  outgoingLight = mix(outgoingLight, mix(outgoingLight, grassColour, vGreen) * zephyrRootShade, vZephyr);
`;

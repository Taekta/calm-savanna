/*
Stylized Components GrassField — https://github.com/cortiz2894/stylized-components
Source revision 1cece0a296b29299d1380c34feb5c158b2f04500. Three.js modules compiled from upstream TypeScript.

MIT License

Copyright (c) 2026 Christian Ortiz (Cortiz)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import * as THREE from "three";
// work/cortiz-grass-source/src/components/grassField/shaders/groundMask.ts
const GROUND_MASK_UNIFORMS = `
  uniform vec3  uDirtColor;
  uniform float uDirtScale;      // patch size (world units⁻¹)
  uniform float uDirtCoverage;   // 0 = no dirt, 1 = all dirt
  uniform float uDirtSoftness;   // width of the grass→dirt transition
  uniform float uDirtWarp;       // domain warp — breaks up the round blobs
`;
const GROUND_MASK_GLSL = `
  float _gmHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 19.19);
    return fract(p.x * p.y);
  }

  float _gmNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(_gmHash(i),                  _gmHash(i + vec2(1.0, 0.0)), u.x),
      mix(_gmHash(i + vec2(0.0, 1.0)), _gmHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float _gmFbm(vec2 p) {
    float v = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < 4; i++) {
      v += a * _gmNoise(p);
      n += a;
      p = p * 2.03 + vec2(3.1, 7.7);
      a *= 0.5;
    }
    return v / max(n, 0.001);
  }

  float groundDirt(vec2 worldXZ) {
    vec2 p = worldXZ * uDirtScale;
    // Warp the sample point by another noise octave so patches get ragged,
    // organic outlines instead of smooth blobs.
    if (uDirtWarp > 0.001) {
      vec2 w = vec2(_gmFbm(p + vec2(11.3, 2.7)), _gmFbm(p + vec2(5.9, 17.1)));
      p += (w - 0.5) * uDirtWarp;
    }
    float n = _gmFbm(p);
    float threshold = 1.0 - uDirtCoverage;
    return smoothstep(threshold - uDirtSoftness, threshold + uDirtSoftness, n);
  }
`;
// work/cortiz-grass-source/src/components/grassField/shaders/grassBlade.ts
const GRASS_BLADE_UNIFORMS = `
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uWindSpeed;
  uniform float uWindFreq;
  uniform float uWindTurb;
  uniform float uWindLean;
  uniform vec2  uWindDir;

  varying float vBH;        // blade height [0 = base, 1 = tip], after shrinking
  varying vec3  vWorldPos;
  // The blade's own world-space normal. Lighting deliberately flattens the
  // shading normal to +Y (see makeGrassBladeMaterial) so blades don't shimmer,
  // but translucency needs to know which way the blade actually faces.
  varying vec3  vBladeN;
  // Dirt mask sampled once at the blade's BASE (not per-vertex) so a blade is
  // uniformly "on dirt" or "on grass" and isn't shaded across the patch edge.
  varying float vDirt;
  // Large-scale environmental noise at the blade base [0..1] — indexes a
  // lush→dry colour gradient in the fragment, giving organic patches (dry spots,
  // sun-bleached drifts). Sampled at the base like vDirt, so a whole blade is
  // one value.
  varying float vPatch;
  uniform float uPatchScale;
  // How hard the nearest rock presses on this blade. Only the debug view reads
  // it in the fragment stage; the flattening itself happens in the vertex.
  varying float vRockInfl;

  // ── Breakdown switches ────────────────────────────────────────────────────
  // uWindFixLocal = 0 reintroduces the fan-out bug on purpose (see below), so it
  // can be filmed live instead of reconstructed.
  uniform float uWindFixLocal;

  uniform float uDirtCut;        // how much shorter blades get on dirt (1 = gone)
  uniform float uShadowSampleY;  // height up the blade the shadow kernel sits at
  uniform float uShadowRadius;   // world-space radius of the soft-shadow kernel

  // Shadow coordinates, one per tap, built in the vertex from the blade's real
  // world positions and averaged in the fragment for a soft shadow.
  #ifdef USE_SHADOWMAP
    varying vec4 vGrassShCoord[ GRASS_SHADOW_TAPS ];
  #endif

  // ── Rock trampling ────────────────────────────────────────────────────────
  // Each rock is fed in as a world-space sphere: xyz = centre, w = radius.
  // Blades near one are pressed down and splayed outward, as if the rock had
  // been dropped on them.
  uniform vec4  uRocks[ MAX_ROCKS ];
  uniform int   uRockCount;
  uniform float uRockRadiusMul;  // grows/shrinks the influence disc per rock
  uniform float uRockFalloff;    // world units of soft edge outside the disc
  uniform float uRockFlatten;    // 1 = blades under a rock are pressed flat
  uniform float uRockBend;       // how far the tips splay away from the centre
`;
const GRASS_BLADE_VERTEX = `
  #include <begin_vertex>

  // Blade base in world space = the instance matrix's translation column.
  vec2 baseXZ = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  vDirt = groundDirt(baseXZ);
  // Low-frequency noise, sampled once at the base — the environmental patch value.
  vPatch = _gmFbm(baseXZ * uPatchScale);

  // ── Rock trampling ────────────────────────────────────────────────────────
  // Find the rock that presses on this blade hardest. Blades are small relative
  // to the rocks, so the strongest single influence is a good enough stand-in
  // for the combined one — and it costs one pass over the list.
  float rockInfl = 0.0;
  vec2  rockAway = vec2(1.0, 0.0);
  for (int i = 0; i < MAX_ROCKS; i++) {
    if (i >= uRockCount) break;
    vec4  rock = uRocks[i];
    vec2  d    = baseXZ - rock.xz;
    float dist = length(d);
    float rad  = rock.w * uRockRadiusMul;
    float infl = 1.0 - smoothstep(rad, rad + uRockFalloff, dist);
    if (infl > rockInfl) {
      rockInfl = infl;
      rockAway = dist > 1e-4 ? d / dist : vec2(1.0, 0.0);
    }
  }
  vRockInfl = rockInfl;

  // Grass thins out over dirt instead of stopping at a line, and is pressed down
  // under the rocks. Both are the same operation — a height scale — so they
  // compose into a single factor.
  float shrink = (1.0 - uDirtCut * vDirt) * (1.0 - uRockFlatten * rockInfl);
  transformed.y *= shrink;

  // Everything downstream must use the SHRUNK height, not position.y:
  //   vBH   — the color gradient. On the original height, a blade squashed flat
  //           over dirt would still paint its (green) tip color, speckling the
  //           patch with green flecks.
  //   hMask — the wind mask. On the original height, a squashed blade would still
  //           take the full horizontal wind offset and skate across the dirt as a
  //           flat sliver.
  vBH = position.y * shrink;
  float hMask = vBH * vBH;

  vec3 wPos = (instanceMatrix * vec4(position, 1.0)).xyz;
  vWorldPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;

  float primary = sin(dot(wPos.xz, uWindDir) * uWindFreq + uTime * uWindSpeed);
  float second  = sin(dot(wPos.xz, uWindDir) * uWindFreq * 2.6 + uTime * uWindSpeed * 1.8 + 1.3) * 0.35;
  vec2  perp    = vec2(-uWindDir.y, uWindDir.x);
  float turb    = sin(dot(wPos.xz, perp) * uWindFreq * 1.9 + uTime * uWindSpeed * 0.7 + 2.6) * uWindTurb;
  float swing   = (primary + second + turb) * uWindStrength * hMask;
  float lean    = uWindLean * hMask;

  // Wind is a world-space vector but transformed is in blade-local space, and
  // every blade has a random Y rotation — so local +X points a different way per
  // blade and they would fan out instead of leaning together. Fix: bring the wind
  // into local space by inverting the instance rotation. Normalizing the columns
  // strips the non-uniform scale, leaving a pure rotation whose transpose is its
  // inverse.
  mat3 instRot = mat3(
    normalize(vec3(instanceMatrix[0])),
    normalize(vec3(instanceMatrix[1])),
    normalize(vec3(instanceMatrix[2]))
  );
  // uWindFixLocal = 0 applies the WORLD wind vector as if it were local — every
  // blade then leans along its own random rotation and the field fans out. Kept
  // as a switch because it's the clearest way to show why the transpose is here.
  vec3 windWrong = vec3(uWindDir.x, 0.0, uWindDir.y);
  vec3 windRight = transpose(instRot) * windWrong;
  vec3 windLocal = mix(windWrong, windRight, uWindFixLocal);
  transformed += windLocal * (swing + lean);

  // Splay the tips away from the rock's centre — same world→local trick as the
  // wind. Bending on top of the flattening is what sells the trampling: pressed
  // down AND pushed aside, rather than merely scaled short.
  if (rockInfl > 0.001) {
    vec3 awayLocal = transpose(instRot) * vec3(rockAway.x, 0.0, rockAway.y);
    transformed += awayLocal * (uRockBend * rockInfl * hMask);
  }

  // instRot carries rotation only, so it is safe on a normal without an
  // inverse-transpose.
  vBladeN = normalize(mat3(modelMatrix) * instRot * normal);
`;
const GRASS_SHADOW_VERTEX = `
  // Neutralise Lambert's built-in shadow: the coordinate it derives from this
  // lands outside the frustum → getShadow() → 1.0 (unshadowed).
  #if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP )
    vec4 worldPosition = vec4( 1e6, 1e6, 1e6, 1.0 );
  #endif

  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    vec3 _shBase = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    vec3 _shTip  = ( modelMatrix * instanceMatrix * vec4( 0.0, 1.0, 0.0, 1.0 ) ).xyz;
    vec3 _shCenter = mix( _shBase, _shTip, uShadowSampleY );

    // Per-blade rotation of the ring, so the kernels don't line up into a visible
    // pattern across the field.
    float _rot = fract( sin( dot( _shBase.xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) * 6.2831853;

    // Ring of taps in world XZ, radius uShadowRadius: a soft penumbra that width.
    for ( int _k = 0; _k < GRASS_SHADOW_TAPS; _k++ ) {
      float _a   = _rot + 6.2831853 * ( float( _k ) + 0.5 ) / float( GRASS_SHADOW_TAPS );
      vec2  _off = vec2( cos( _a ), sin( _a ) ) * uShadowRadius;
      vGrassShCoord[ _k ] = directionalShadowMatrix[ 0 ] * vec4( _shCenter + vec3( _off.x, 0.0, _off.y ), 1.0 );
    }
  #endif
`;
// work/cortiz-grass-source/src/components/grassField/shaders/debug.ts
/** Fragment declarations the debug switch needs. `vRockInfl` is a varying that
*  exists ONLY for the rock-influence channel — it's written in the vertex. */
const DEBUG_FRAGMENT_UNIFORMS = `
  varying float vRockInfl;
  uniform int   uDebugChannel;
`;
/**
* Replaces the blade's final colour with an intermediate value when a channel is
* selected (0 = off = the real shader). Inject at the very end of the lighting
* block, where `_shadow` and `_trans` are still in scope.
*/
const DEBUG_VIEW_FRAGMENT = `
  if ( uDebugChannel == 1 ) {
    gl_FragColor.rgb = vec3( vBH );                       // height mask
  } else if ( uDebugChannel == 2 ) {
    gl_FragColor.rgb = vec3( vDirt );                     // dirt mask
  } else if ( uDebugChannel == 3 ) {
    gl_FragColor.rgb = vec3( vRockInfl );                 // rock influence
  } else if ( uDebugChannel == 4 ) {
    gl_FragColor.rgb = vec3( _shadow );                   // shadow factor
  } else if ( uDebugChannel == 5 ) {
    gl_FragColor.rgb = _trans;                            // translucency alone
  } else if ( uDebugChannel == 6 ) {
    gl_FragColor.rgb = normalize( vBladeN ) * 0.5 + 0.5;  // true blade normal
  }
`;
// work/cortiz-grass-source/src/components/grassField/materials/bladeMaterial.ts
/** Half-width of the blade at normalized height t. Tapers to a point at the tip.
*  The exponent is what gives the blade its slightly concave silhouette instead
*  of a straight-sided triangle. */
function bladeHalfWidth(t) {
	return .5 * Math.pow(1 - t, 1.2);
}
/**
* Blade geometry — unit size (base width = 1, height = 1), flat in XY. The
* instance matrix is what scales it to a real blade (roughly 0.06 × 0.25, i.e.
* far more slender than the unit shape suggests).
*
* With `segments = 3` (the default):
*
*    v6  ← tip   (y = 1.00)
*   v4-v5        (y = 0.66)
*   v2-v3        (y = 0.33)
*   v0-v1 ← base (y = 0.00)
*
* SEGMENTS is a bend-quality dial, and the only one that costs vertices. Wind is
* applied per-vertex against a squared height mask, so a blade doesn't bend along
* a curve — it bends along a POLYLINE with one joint per segment. Three segments
* is enough at low wind; crank the wind up and the elbows start to show, and more
* segments buy a smoother arc.
*
* Note the topology caps what's reachable: a tapered strip has
* `2 · segments − 1` triangles, so the triangle count is always odd —
* 5, 7, 9, 11 — never 6.
*/
function makeBladeGeometry(segments = 3) {
	const seg = Math.max(1, Math.round(segments));
	const positions = new Float32Array((seg * 2 + 1) * 3);
	for (let i = 0; i < seg; i++) {
		const t = i / seg;
		const w = bladeHalfWidth(t);
		positions[i * 6 + 0] = -w;
		positions[i * 6 + 1] = t;
		positions[i * 6 + 3] = w;
		positions[i * 6 + 4] = t;
	}
	positions[seg * 6 + 1] = 1;
	const indices = [];
	for (let i = 0; i < seg - 1; i++) {
		const l = i * 2;
		const r = l + 1;
		const nl = l + 2;
		const nr = l + 3;
		indices.push(l, nl, r, r, nl, nr);
	}
	const lastL = (seg - 1) * 2;
	indices.push(lastL, seg * 2, lastL + 1);
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
	geo.setIndex(indices);
	geo.computeVertexNormals();
	return geo;
}
function makeBladeMaterial(u) {
	const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
	mat.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, u);
		shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      #define MAX_ROCKS 24
      #define GRASS_SHADOW_TAPS 4
      ${GROUND_MASK_UNIFORMS}
      ${GROUND_MASK_GLSL}
      ${GRASS_BLADE_UNIFORMS}`);
		shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", GRASS_BLADE_VERTEX);
		shader.vertexShader = shader.vertexShader.replace("#include <worldpos_vertex>", GRASS_SHADOW_VERTEX);
		shader.vertexShader = shader.vertexShader.replace("#include <defaultnormal_vertex>", `#include <defaultnormal_vertex>
      transformedNormal = normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) );`);
		shader.fragmentShader = `#define GRASS_SHADOW_TAPS 4
      varying float vBH;
      varying vec3  vWorldPos;
      varying vec3  vBladeN;
      varying float vDirt;
      varying float vPatch;
      ${DEBUG_FRAGMENT_UNIFORMS}
      uniform vec3  uGrassBottom;
      uniform vec3  uGrassTop;
      uniform float uBrightness;
      uniform float uGradStart;
      uniform float uGradEnd;
      uniform float uGradPower;
      uniform vec3  uDirtColor;
      uniform float uDirtBlend;
      uniform vec3  uPatchLush;
      uniform vec3  uPatchDry;
      uniform float uPatchStrength;
      uniform float uPatchBias;
      uniform int   uShadowSamples;
      uniform float uShadowStrength;
      uniform vec3  uSunDir;
      uniform vec3  uSunColor;
      uniform vec3  uTransColor;
      uniform float uTransStrength;
      uniform float uTransPower;
      uniform float uTransTip;
      uniform float uTransShadow;
      #ifdef USE_SHADOWMAP
        varying vec4 vGrassShCoord[ GRASS_SHADOW_TAPS ];
      #endif\n` + shader.fragmentShader;
		shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
      normal = normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) );`);
		shader.fragmentShader = shader.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );", `float _gT = clamp( ( vBH - uGradStart ) / max( uGradEnd - uGradStart, 0.001 ), 0.0, 1.0 );
      _gT = pow( _gT, uGradPower );
      vec3 _bladeCol = mix( uGrassBottom, uGrassTop, _gT );

      // Environmental patches: a large, slow noise (vPatch, constant per blade)
      // indexes a lush→dry gradient, so the field drifts between colours in
      // organic blotches — dry spots, sun-bleached stretches. uPatchBias skews how
      // much of the field goes dry; uPatchStrength is how far from the base colour
      // it can drift. Applied before dirt, so bare earth still wins over it.
      float _pt = pow( clamp( vPatch, 0.0, 1.0 ), uPatchBias );
      _bladeCol = mix( _bladeCol, mix( uPatchLush, uPatchDry, _pt ), uPatchStrength );

      // On dirt, the blade takes the ground color over its WHOLE height — no tip
      // fade. Tinting only the base left the tips reading green against the
      // earth, which is exactly the colour break that gave the leftover blades
      // away. At the patch edges vDirt is fractional, so the tint eases in on
      // its own.
      _bladeCol = mix( _bladeCol, uDirtColor, vDirt * uDirtBlend );

      vec4 diffuseColor = vec4( _bladeCol * uBrightness, opacity );`);
		shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `#include <opaque_fragment>
      {
        float _shadow = 1.0;
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow _dls = directionalLightShadows[ 0 ];
          float _sSum = 0.0;
          int   _sN   = 0;
          for ( int _k = 0; _k < GRASS_SHADOW_TAPS; _k++ ) {
            if ( _k >= uShadowSamples ) break;
            _sSum += getShadow(
              directionalShadowMap[ 0 ],
              _dls.shadowMapSize,
              _dls.shadowIntensity,
              _dls.shadowBias,
              _dls.shadowRadius,
              vGrassShCoord[ _k ]
            );
            _sN++;
          }
          _shadow = _sSum / float( max( _sN, 1 ) );
        #endif

        // Darken the lit blade toward the shadow.
        gl_FragColor.rgb *= ( 1.0 - uShadowStrength * ( 1.0 - _shadow ) );

        vec3  _L    = normalize( uSunDir );
        vec3  _V    = normalize( cameraPosition - vWorldPos );
        float _back = pow( max( dot( _V, -_L ), 0.0 ), uTransPower );
        float _thin = mix( 1.0, vBH, uTransTip );
        float _edge = 1.0 - abs( dot( normalize( vBladeN ), _L ) );
        float _sh   = mix( 1.0, _shadow, uTransShadow );

        vec3 _trans = uTransColor * uSunColor * uTransStrength
                    * _back * _thin * _edge * _sh;

        gl_FragColor.rgb += _trans;

        // Breakdown / debug views (0 = off = production). See shaders/debug.ts.
        ${DEBUG_VIEW_FRAGMENT}
      }`);
	};
	return mat;
}
// work/cortiz-grass-source/src/components/grassField/uniforms.ts
function createGrassFieldUniforms() {
	return {
		surface: {
			uTime: { value: 0 },
			uWindStrength: { value: .3 },
			uWindSpeed: { value: 1.2 },
			uWindFreq: { value: .4 },
			uWindTurb: { value: .3 },
			uWindLean: { value: .5 },
			uWindDir: { value: new THREE.Vector2(1, 0) },
			uGrassBottom: { value: new THREE.Color("#4f7c13") },
			uGrassTop: { value: new THREE.Color("#79a01c") },
			uBrightness: { value: .8 },
			uGradStart: { value: .15 },
			uGradEnd: { value: 1 },
			uGradPower: { value: 1.6 },
			uPatchLush: { value: new THREE.Color("#6f9a2a") },
			uPatchDry: { value: new THREE.Color("#b8a94e") },
			uPatchStrength: { value: .35 },
			uPatchScale: { value: .15 },
			uPatchBias: { value: 1.6 },
			uShadowStrength: { value: .6 },
			uShadowSamples: { value: 4 },
			uShadowSampleY: { value: .4 },
			uShadowRadius: { value: .3 },
			uDirtColor: { value: new THREE.Color("#ac956c") },
			uDirtScale: { value: .4 },
			uDirtCoverage: { value: 0 },
			uDirtSoftness: { value: .06 },
			uDirtWarp: { value: .2 },
			uDirtCut: { value: 1 },
			uDirtBlend: { value: .8 },
			uRocks: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
			uRockCount: { value: 0 },
			uRockRadiusMul: { value: 1 },
			uRockFalloff: { value: .35 },
			uRockFlatten: { value: .85 },
			uRockBend: { value: .25 },
			uSunDir: { value: new THREE.Vector3(0, 1, 0) },
			uSunColor: { value: new THREE.Color(1, 1, 1) },
			uTransColor: { value: new THREE.Color("#c1e54d") },
			uTransStrength: { value: .9 },
			uTransPower: { value: 3 },
			uTransTip: { value: .6 },
			uTransShadow: { value: 1 },
			uDebugChannel: { value: 0 },
			uWindFixLocal: { value: 1 },
			uTintFloor: { value: 1 },
			uFlatFloorNormal: { value: 1 },
			uGndVarColor: { value: new THREE.Color("#c4a77d") },
			uGndVarScale: { value: 1.24 },
			uGndVarStrength: { value: .9 },
			uGndGrainScale: { value: 6.7 },
			uGndGrainStrength: { value: .95 },
			uGndReliefScale: { value: .5 },
			uGndReliefStrength: { value: 0 },
			uLeafBottom: { value: new THREE.Color("#1c3b23") },
			uLeafTop: { value: new THREE.Color("#5c8338") },
			uLeafBrightness: { value: 1.05 },
			uLeafGradPower: { value: 1.1 },
			uLeafVarColor: { value: new THREE.Color("#1e4430") },
			uLeafVarStrength: { value: .6 },
			uLeafVarScale: { value: 2.5 },
			uLeafWindStrength: { value: .12 },
			uLeafFlutterAmp: { value: .35 },
			uLeafFlutterSpeed: { value: 3.2 },
			uLeafDip: { value: .25 }
		},
		flower: {
			uColorR: { value: new THREE.Color("#b084c7") },
			uColorG: { value: new THREE.Color("#cbb36a") },
			uColorB: { value: new THREE.Color("#9287ff") },
			uColorStem: { value: new THREE.Color("#648029") },
			uGrassColor: { value: new THREE.Color("#4f7c13") },
			uBrightness: { value: 1 },
			uTime: { value: 0 },
			uWindStrength: { value: .15 },
			uWindSpeed: { value: .8 },
			uWindFreq: { value: .3 },
			uWindTurb: { value: .2 },
			uWindLean: { value: .25 },
			uWindDir: { value: new THREE.Vector2(1, 0) },
			uBendAmp: { value: .12 },
			uBendFreq: { value: 3 },
			uFlDirtMax: { value: .15 }
		},
		flowerTexA: {
			uFlowerMask: { value: null },
			uFlowerRGB: { value: null },
			uFlowerGradient: { value: null }
		},
		flowerTexB: {
			uFlowerMask: { value: null },
			uFlowerRGB: { value: null },
			uFlowerGradient: { value: null }
		},
		bark: {
			uBarkColorMap: { value: null },
			uBarkAOMap: { value: null },
			uBarkHeightMap: { value: null },
			uBarkScale: { value: 5.6 },
			uBarkTint: { value: new THREE.Color("#8a6a4a") },
			uBarkTintStrength: { value: 0 },
			uBarkSaturation: { value: .7 },
			uBarkBrightness: { value: 1.55 },
			uBarkAOStrength: { value: .45 },
			uBarkRelief: { value: 1.5 }
		}
	};
}
// work/cortiz-grass-source/src/components/grassField/utils/scatter.ts
/** Seeded LCG — the same seed always produces the same layout. */
function seededLcg(seed) {
	let s = seed * 1664525 + 1013904223 >>> 0;
	return () => {
		s = s * 1664525 + 1013904223 >>> 0;
		return s / 4294967295;
	};
}
/** `mesh.matrixWorld` must already be resolved by the caller. */
function buildSurfaceSampler(mesh) {
	const pos = mesh.geometry.attributes.position;
	const idx = mesh.geometry.index;
	const mw = mesh.matrixWorld;
	const verts = [];
	const cumArea = [];
	let totalArea = 0;
	const a = new THREE.Vector3();
	const b = new THREE.Vector3();
	const c = new THREE.Vector3();
	const ab = new THREE.Vector3();
	const ac = new THREE.Vector3();
	const n = new THREE.Vector3();
	const triCount = idx ? idx.count / 3 : pos.count / 3;
	for (let f = 0; f < triCount; f++) {
		const i0 = idx ? idx.getX(f * 3) : f * 3;
		const i1 = idx ? idx.getX(f * 3 + 1) : f * 3 + 1;
		const i2 = idx ? idx.getX(f * 3 + 2) : f * 3 + 2;
		a.fromBufferAttribute(pos, i0).applyMatrix4(mw);
		b.fromBufferAttribute(pos, i1).applyMatrix4(mw);
		c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
		ab.subVectors(b, a);
		ac.subVectors(c, a);
		n.crossVectors(ab, ac);
		const dbl = n.length();
		if (dbl < 1e-8) continue;
		totalArea += dbl * .5;
		cumArea.push(totalArea);
		verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
	}
	return {
		verts,
		cumArea,
		totalArea
	};
}
/** Area-weighted random point on the sampled surface. */
function samplePoint(s, rng, out) {
	const r = rng() * s.totalArea;
	let lo = 0;
	let hi = s.cumArea.length - 1;
	while (lo < hi) {
		const mid = lo + hi >> 1;
		if (s.cumArea[mid] < r) lo = mid + 1;
		else hi = mid;
	}
	const t = lo * 9;
	let u = rng();
	let v = rng();
	if (u + v > 1) {
		u = 1 - u;
		v = 1 - v;
	}
	const w = 1 - u - v;
	return out.set(s.verts[t] * w + s.verts[t + 3] * u + s.verts[t + 6] * v, s.verts[t + 1] * w + s.verts[t + 4] * u + s.verts[t + 7] * v, s.verts[t + 2] * w + s.verts[t + 5] * u + s.verts[t + 8] * v);
}
export { GROUND_MASK_GLSL, buildSurfaceSampler, createGrassFieldUniforms, makeBladeGeometry, makeBladeMaterial, samplePoint, seededLcg };

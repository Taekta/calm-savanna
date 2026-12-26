// Animal-shaped shadows on the Savanna 2 ground and grass (owner 2026-12-07 "shadows are bad": the old shadow was a soft
// oval beside the animal, dotted on the grass, missing on far animals). Each frame the visible animals are drawn from
// straight above, every point slid along the sun direction down to the animal's feet level, into a small top-down
// picture round the view. The ground and grass shaders read that picture (savanna-animal-shade.js), so the shadow has
// the animal's real outline (legs, neck, head), starts at the hooves and moves with the walk.
import * as THREE from 'three';
import { ANIMAL_SHADE } from './savanna-animal-shade.js';
import { VALLEY_TREE_SHADE } from './valley-tree-shade.js';

const DAY_TINT = new THREE.Vector3(0.36, 0.50, 0.68), LOW_SUN_TINT = new THREE.Vector3(0.20, 0.13, 0.15);   // as valley-tree-shade.js

const SIZE = 2048;          // pixels each side
const SPAN = 160;           // metres each side (about 8 cm a pixel)
const AHEAD = 55;           // the square is centred this far in front of the camera, so it covers what is in view
const MIN_SUN_UP = 0.35;    // low sun: shadows at most about 2.7 x the animal's height (a giraffe at sunset stays readable)
const MIDDAY_SUN_UP = 0.9;  // by day: shadows about 0.48 x the animal's height
const LAYER = 5;           // animal meshes are put on this layer too; the shadow camera sees only it

export function createAnimalShadowMap(renderer) {
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
  target.texture.name = 'animalShadowMap';
  const cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, -5000, 5000);
  cam.layers.set(LAYER);
  const sun = { value: new THREE.Vector3(0, 1, 0) };
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, side: THREE.DoubleSide });
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uShadowSun = sun;
    sh.vertexShader = 'uniform vec3 uShadowSun;\n' + sh.vertexShader.replace('#include <project_vertex>', `
      vec4 shadowPos = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        shadowPos = instanceMatrix * shadowPos;
      #endif
      shadowPos = modelMatrix * shadowPos;
      float feetY = modelMatrix[3].y;
      shadowPos.xz -= uShadowSun.xz * (max(shadowPos.y - feetY, 0.0) / uShadowSun.y);
      shadowPos.y = feetY;
      vec4 mvPosition = viewMatrix * shadowPos;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  material.customProgramCacheKey = () => 'animal-shadow-flat-1';
  ANIMAL_SHADE.uAnimalShadowMap.value = target.texture;

  const tagged = new WeakSet(), forward = new THREE.Vector3(), clear = new THREE.Color();
  let taggedCount = -1;
  function tag(group) {
    let n = 0;
    group.traverse((o) => { if (o.isMesh) { n++; if (!tagged.has(o)) { o.layers.enable(LAYER); tagged.add(o); } } });
    taggedCount = n;
  }

  return {
    target, renderer, shade: ANIMAL_SHADE, box: ANIMAL_SHADE.uAnimalShadowBox, amount: ANIMAL_SHADE.uAnimalShadeAmt,   // for test scripts
    // test scripts: the picture's pixels round world (x, z), r metres each way, as a data URL
    peek(x, z, r = 12) {
      const box = ANIMAL_SHADE.uAnimalShadowBox.value, px = SIZE / SPAN, n = Math.round(r * 2 * px);
      const u = Math.round((x - box.x + SPAN / 2) * px - n / 2), v = Math.round((box.y - z + SPAN / 2) * px - n / 2);
      const buf = new Uint8Array(n * n * 4);
      renderer.readRenderTargetPixels(target, u, v, n, n, buf);
      const c = document.createElement('canvas'); c.width = c.height = n;
      const img = c.getContext('2d').createImageData(n, n);
      for (let j = 0; j < n; j++) img.data.set(buf.subarray((n - 1 - j) * n * 4, (n - j) * n * 4), j * n * 4);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      c.getContext('2d').putImageData(img, 0, 0);
      return c.toDataURL();
    },
    // scene: the main scene; animals: the animal group (or null); sunDir: direction towards the sun
    update(scene, camera, animals, sunDir) {
      const box = ANIMAL_SHADE.uAnimalShadowBox.value;
      if (!animals || !animals.visible || sunDir.y <= 0.02) { box.w = 0; return; }
      tag(animals);
      camera.getWorldDirection(forward); forward.y = 0;
      if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1); else forward.normalize();
      const texel = SPAN / SIZE;
      const cx = Math.round((camera.position.x + forward.x * AHEAD) / texel) * texel;
      const cz = Math.round((camera.position.z + forward.z * AHEAD) / texel) * texel;
      cam.position.set(cx, camera.position.y + 1000, cz);
      cam.up.set(0, 0, -1);
      cam.lookAt(cx, 0, cz);
      cam.updateMatrixWorld();
      sun.value.copy(sunDir);
      // Day (owner 2026-12-07 "too long for midday"): the Day sun sits about 38 degrees up, so a giraffe's shadow ran 1.3 x
      // its height. By day the shadow is drawn as if the sun were at MIDDAY_SUN_UP (about 65 degrees, under half the
      // height), still pointing away from the sun; it eases back to the real sun as the sun drops (sunDir.y 0.5 -> 0.3), so
      // sunset keeps its long shadows.
      const dayK = THREE.MathUtils.smoothstep(sunDir.y, 0.3, 0.5);
      const minUp = MIN_SUN_UP + (MIDDAY_SUN_UP - MIN_SUN_UP) * dayK;
      if (sun.value.y < minUp) { const h = Math.hypot(sun.value.x, sun.value.z) || 1, s = Math.sqrt(1 - minUp * minUp) / h; sun.value.set(sun.value.x * s, minUp, sun.value.z * s); }
      ANIMAL_SHADE.uAnimalShadowSun.value.copy(sun.value);

      const prevTarget = renderer.getRenderTarget(), prevOverride = scene.overrideMaterial, prevBg = scene.background, prevFog = scene.fog;
      const prevAuto = renderer.autoClear, prevShadow = renderer.shadowMap.autoUpdate, prevNeeds = renderer.shadowMap.needsUpdate;
      renderer.getClearColor(clear); const prevAlpha = renderer.getClearAlpha();
      try {
        scene.overrideMaterial = material; scene.background = null; scene.fog = null;
        renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 1); renderer.autoClear = true;
        renderer.render(scene, cam);
      } finally {
        scene.overrideMaterial = prevOverride; scene.background = prevBg; scene.fog = prevFog;
        renderer.shadowMap.autoUpdate = prevShadow; renderer.shadowMap.needsUpdate = prevNeeds;
        renderer.setRenderTarget(prevTarget); renderer.setClearColor(clear, prevAlpha); renderer.autoClear = prevAuto;
      }
      // world x, z of the square's middle, its size, on
      box.set(cx, cz, SPAN, taggedCount > 0 ? 1 : 0);
      ANIMAL_SHADE.uAnimalShadeTint.value.lerpVectors(DAY_TINT, LOW_SUN_TINT, VALLEY_TREE_SHADE.uValleyShadeRect.value.w || 0);
    },
  };
}

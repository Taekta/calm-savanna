// Terrain + grass sandbox (movie set). Draws ONLY the Savanna painted ground (our-ground.js) and the tall grass
// (savanna-grass.js). No sea, trees, animals, villages or post pass. Camera 1 = the game's regular start view.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeLand } from './land.js';
import { toonGradient } from '../toon.js';
import { makeChunkMaterial } from './ground-material.js';
import { createOurGround } from './our-ground.js';
import { groundPaint } from './our-ground-paint.js';
import { createSavannaGrass } from './savanna-grass.js';
import { placeSavanna2Opening } from './savanna-painted.js';
import { VALLEY_GROUND } from './valley-ground.js';
import { wildlifeView } from './savanna-wildlife-views.js';
import { createSavannaAnimals } from './savanna-animals.js';
import { createPost } from './atmosphere-post.js';
import { SOFT_FOCUS_DEFAULTS } from './soft-focus-panel.js';

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(hover: none) and (pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
// the game's tone curve (main.js)
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { vec3 c = ACESFilmicToneMapping( color ); float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); return clamp( mix( vec3( l ), c, 1.15 ), 0.0, 1.0 ); }');
renderer.toneMapping = THREE.CustomToneMapping;
$('view').appendChild(renderer.domElement);

const scene = new THREE.Scene();
{ // Savanna painted sky colours (savanna-painted.js applyPaintedSavanna)
  const c = document.createElement('canvas'); c.width = 2; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#03a6f4'); gr.addColorStop(0.6, '#1cb9fa'); gr.addColorStop(1, '#43d6fb'); g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  scene.background = new THREE.CanvasTexture(c); scene.background.colorSpace = THREE.SRGBColorSpace;
}
scene.fog = new THREE.Fog('#bfe0f2', 400, 4000);
const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 90000);
scene.add(new THREE.HemisphereLight('#a4bae0', '#7f8a58', 1.05));   // painted Savanna ambient
const sunDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
const sun = new THREE.DirectionalLight('#fff1d2', 3.2); sun.position.copy(sunDir).multiplyScalar(100); scene.add(sun);

// the game's painted-Savanna ground switches (savanna-painted.js, valley-look.js, main.js updateGrassStrokes)
VALLEY_GROUND.uSav2Paint.value = 1; VALLEY_GROUND.uValleyDepth.value = 1; VALLEY_GROUND.uSav2SceneGrass.value = 2;
const land = makeLand(1, 'island-savanna2');
const material = makeChunkMaterial(toonGradient());
const paint = groundPaint(() => land);
const ground = createOurGround(scene, paint.heightAt, sunDir, { material, extra: paint.extra, gridSize: 96 });
const grass = createSavannaGrass({ scene, getLand: () => land, exploringGrass: 'tufts', tuftDistance: undefined, phone });
// The game's savanna animals (owner 2026-12-05 "make the giraffe scene in sandbox"): Camera 2 runs the game's giraffe
// scene (giraffe and calf, Places menu "giraffes"), Camera 3 the flamingos; Camera 1 shows the planned herds, as in Cozy mode.
const animals = createSavannaAnimals({ scene, getLand: () => land, seed: 1, phone });
let shot = 'plain';

// Zephyr grass on the real ground (owner 2026-12-05 "use existing terrain portion ... accurate-ish performance").
// Original = the game's own blades; Full / 2 / 3 = Zephyr with that many detail levels; Reach = how far Zephyr goes.
// Not saved: the game in this browser keeps its own grass settings.
// Load: the phone screen stops the counter at 60 fps, so every choice reads 60. Drawing each frame 2, 4 or 8 times
// pushes it below 60, and the heavier grass drops first: that shows the real difference.
// Reach 35 m by default (owner 2026-12-05: the giraffes, 14-18 m out, stood where 18 m Zephyr was already shrinking away);
// the button steps 18 / 35 / 50 m.
// Lens (owner 2026-12-05 "sandbox only first"): 0 = no blur, 1 = the game's lens blur with its centre autofocus,
// 2 = the same blur plus focus-aware Zephyr (full Zephyr only where the lens is sharp; blurred squares get fewer, wider
// blades and the light shader). Link: terrain-sandbox.html?lens=0 / 1 / 2.
const lensParam = new URLSearchParams(location.search).get('lens');
const zState = { mode: new URLSearchParams(location.search).get('zephyr') || '2', reach: 35, load: 1, lens: lensParam === null ? 2 : Math.max(0, Math.min(2, +lensParam || 0)) };
const LENS_LABELS = ['Blur off', 'Blur on', 'Blur + focus'];
const zButtons = [['orig', 'Original'], ['1', 'Full'], ['2', '2 levels'], ['3', '3 levels'], ['styl', 'Stylized'], ['reach', ''], ['load', ''], ['lens', '']].map(([m, label]) => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = label; $('zephyr').appendChild(b);
  b.onclick = () => {
    if (m === 'lens') zState.lens = (zState.lens + 1) % 3;
    else if (m === 'load') zState.load = zState.load >= 8 ? 1 : zState.load * 2;   // draw each frame 1, 2, 4 or 8 times
    else if (m === 'reach') zState.reach = zState.reach === 18 ? 35 : zState.reach === 35 ? 50 : 18; else zState.mode = m;
    applyZephyr();
  };
  return [m, b];
});
function applyZephyr() {
  for (const [m, b] of zButtons) { if (m === 'lens') { b.textContent = LENS_LABELS[zState.lens]; b.title = 'Lens blur and focus-aware Zephyr'; } else if (m === 'reach') { b.textContent = zState.reach + ' m'; b.title = 'Zephyr reach'; } else if (m === 'load') { b.textContent = 'Load x' + zState.load; b.title = 'Draw each frame this many times'; } else b.classList.toggle('on', m === zState.mode); }
  // Stylized (owner 2026-12-05): three-stylized's wide blades (stylized-grass.js), with 2 detail levels
  const styl = zState.mode === 'styl';
  grass.previewZephyr({ on: zState.mode !== 'orig', kind: styl ? 'stylized' : 'on', levels: zState.mode === 'orig' ? undefined : styl ? 2 : +zState.mode, reach: zState.reach });
}
applyZephyr();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false; controls.minDistance = 1; controls.maxDistance = 600;

const CAMS = [
  { name: 'Camera 1', place: () => placeSavanna2Opening(land, camera, controls) },
  { name: 'Camera 2', place: () => place(wildlifeView(land, 'giraffes', innerWidth < innerHeight)) },
  { name: 'Camera 3', place: () => place(wildlifeView(land, 'flamingos', innerWidth < innerHeight)) },
];
function place(v) {
  if (!v) return;
  camera.position.copy(v.position); controls.target.copy(v.target); camera.fov = v.fov; camera.updateProjectionMatrix(); controls.update();
}
// ---- "Set view": the viewport camera drawn as a film camera on the set, with its view box, seen from outside ----
const rig = new THREE.Group(); rig.visible = false; scene.add(rig);
const shotCam = new THREE.PerspectiveCamera(42, 16 / 9, 1, 110);
const frustum = new THREE.CameraHelper(shotCam); frustum.visible = false; scene.add(frustum);
function buildRig() {
  placeSavanna2Opening(land, camera, controls);   // Camera 1 exactly as the game places it
  shotCam.fov = camera.fov; shotCam.position.copy(camera.position); shotCam.quaternion.copy(camera.quaternion); shotCam.updateProjectionMatrix(); shotCam.updateMatrixWorld(true); frustum.update();
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 1.7), mat('#2b2f36'));
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.9, 20).rotateX(Math.PI / 2), mat('#14171c')); lens.position.z = -1.25;
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 1.0), mat('#3a414b')); mag.position.set(0, 0.62, 0.45);
  const cam = new THREE.Group(); cam.add(body, lens, mag); cam.position.copy(shotCam.position); cam.quaternion.copy(shotCam.quaternion); rig.add(cam);
  const gy = land.height(shotCam.position.x, shotCam.position.z);
  for (let i = 0; i < 3; i++) {   // tripod legs from under the camera to the ground
    const a = i * 2.094, foot = new THREE.Vector3(shotCam.position.x + Math.cos(a) * 2.2, land.height(shotCam.position.x + Math.cos(a) * 2.2, shotCam.position.z + Math.sin(a) * 2.2), shotCam.position.z + Math.sin(a) * 2.2);
    const top = shotCam.position.clone().add(new THREE.Vector3(0, -0.45, 0)), len = top.distanceTo(foot);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 6), mat('#9a9aa0'));
    leg.position.copy(top).lerp(foot, 0.5); leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), foot.clone().sub(top).normalize()); rig.add(leg);
  }
  void gy;
}
buildRig();
function placeSetView() {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(shotCam.quaternion); f.y = 0; f.normalize();
  const side = new THREE.Vector3(-f.z, 0, f.x);
  const p = shotCam.position.clone().addScaledVector(f, -16).addScaledVector(side, 13); p.y += 4;
  const t = shotCam.position.clone().addScaledVector(f, 14);
  camera.fov = 55; camera.updateProjectionMatrix(); camera.position.copy(p); controls.target.copy(t); controls.update();
}
CAMS.push({ name: 'Set view', place: placeSetView });
CAMS.forEach((c, i) => {
  const b = document.createElement('button'); b.textContent = c.name; b.onclick = () => select(i); $('cams').appendChild(b); c.btn = b;
});
function select(i) { CAMS.forEach((c, j) => c.btn.classList.toggle('on', i === j)); rig.visible = frustum.visible = i === 3; shot = i === 1 ? 'giraffes' : i === 2 ? 'flamingos' : 'plain'; CAMS[i].place(); }
select(Math.max(0, Math.min(3, (+new URLSearchParams(location.search).get('cam') || 1) - 1)));

const keys = new Set();
addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
// ---- the game's lens blur (atmosphere-post.js) with only the blur switched on, as main.js updateLens drives it ----
const post = createPost(renderer, scene, camera);
post.setStrength(0);   // no haze pass: the sandbox picture stays as it was, plus the blur
let saved = {}; try { saved = JSON.parse(localStorage.getItem('vg.v3.atmosphere') || '{}') || {}; } catch {}
const sf = { ...SOFT_FOCUS_DEFAULTS };   // the game's soft-focus settings in this browser, else its defaults
for (const k of Object.keys(sf)) if (saved[k] !== undefined) sf[k] = saved[k];
const lens = { dist: 20, centre: undefined, pickT: 0 };
const lensV = new THREE.Vector3(), lensBox = new THREE.Box3(), lensDir = new THREE.Vector3();
function lensAim(o) { lensBox.setFromObject(o); return lensBox.isEmpty() ? o.getWorldPosition(lensV) : lensBox.getCenter(lensV); }
// centre autofocus (main.js updateLens 'centre'): an animal in the middle of the picture first, else the ground there
function centreFocus(cam) {
  cam.getWorldDirection(lensDir);
  const o = cam.position, at = (t) => lensV.copy(o).addScaledVector(lensDir, t), under = (t) => { const p = at(t); return p.y < land.height(p.x, p.z); };
  let best = camera === cam ? camera.position.distanceTo(controls.target) : 40;
  for (let a = 0.5, t = 1; t < 900; a = t, t *= 1.06) if (under(t)) {
    let lo = a, hi = t; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (under(m)) hi = m; else lo = m; }
    best = hi; break;
  }
  for (const a of animals.group.children) {
    if (!a.visible || a.isMesh) continue;
    const p = lensAim(a), d = cam.position.distanceTo(p);
    if (d > 400 || d > best) continue;
    p.project(cam);
    if (p.z < 1 && Math.abs(p.x) < 0.08 && Math.abs(p.y) < 0.12) best = d;
  }
  return best;
}
// blur in pixels at distance z: the same sum as atmosphere-post.js lensCoc
function coc(z) {
  const u = post.uniforms, F = u.uLensFocus.value, R = u.uLensRange.value, K = u.uLensK.value, M = u.uLensMax.value, N = u.uLensNear.value;
  if (u.uLensBack.value > 0.5 && z < F) return 0;
  const t = N > 0 ? Math.min(1, Math.max(0, (z - N) / (N * 0.25 + 1))) : 1;
  return Math.min(Math.max(Math.abs(z - F) - R, 0) / Math.max(z, 0.1) * K, M) * (N > 0 ? t * t * (3 - 2 * t) : 1);
}
const zephyrFocus = { get dist() { return post.uniforms.uLensFocus.value; }, get range() { return post.uniforms.uLensRange.value; }, blurAt(near, far) { const F = post.uniforms.uLensFocus.value; return near <= F && far >= F ? 0 : Math.min(coc(near), coc(far)); } };
function updateLens(dt, grassCam, setView) {
  const blur = zState.lens > 0 && !setView;   // Set view looks at the set from outside: no blur, but the grass still follows the film camera's focus
  const back = sf.dofStyle !== 'lens';
  post.setLens(blur, sf.dofAmount, back ? (phone ? 12 : 20) : (phone ? 20 : 32), sf.dofMax, false, back, sf.dofNear);
  if (zState.lens > 0) {
    lens.pickT -= dt;
    if (lens.pickT <= 0 || lens.centre === undefined) { lens.pickT = 0.1; lens.centre = centreFocus(grassCam); }
    lens.dist += (lens.centre - lens.dist) * (1 - Math.exp(-dt * 4));
    post.setLensFocus(lens.dist, sf.dofDepth);
  }
  grass.setZephyrFocus(zState.lens === 2 ? zephyrFocus : null);
  // the scene is drawn once, as in the game (main.js updateLens): the three-band lower detail far away is gone
  post.setBands(0, 0);
  return blur;
}
function resize() { renderer.setSize(innerWidth, innerHeight); post.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const grassPieces = () => [...grass.group.children, ...(scene.getObjectByName('zephyr-field')?.children ?? []), ...(scene.getObjectByName('stylized-grass')?.children ?? [])];
const clock = new THREE.Clock(); let frames = 0, acc = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const mv = new THREE.Vector3(), d = new THREE.Vector3().subVectors(controls.target, camera.position); d.y = 0; d.normalize();
  const r = new THREE.Vector3(-d.z, 0, d.x), sp = (keys.has('ShiftLeft') ? 40 : 10) * dt;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mv.addScaledVector(d, sp);
  if (keys.has('KeyS') || keys.has('ArrowDown')) mv.addScaledVector(d, -sp);
  if (keys.has('KeyD') || keys.has('ArrowRight')) mv.addScaledVector(r, -sp);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mv.addScaledVector(r, sp);
  camera.position.add(mv); controls.target.add(mv);
  controls.update();
  const gy = land.height(camera.position.x, camera.position.z) + 0.7;   // the game keeps the eye 0.7 m above the grass
  if (camera.position.y < gy) { controls.target.y += gy - camera.position.y; camera.position.y = gy; }
  ground.update(dt, camera, sunDir);
  grass.setVisible(camera.position.y < 260);
  const setView = rig.visible;   // in Set view the grass is laid out around the film camera, as if Camera 1 were the viewer
  grass.setVisible(setView || camera.position.y < 260);
  animals.update(setView ? shotCam : camera, dt, 'slow', shot, true);   // before the grass, so the animals push it aside (__grassMovers)
  updateLens(dt, setView ? shotCam : camera, setView);
  grass.update(setView ? shotCam : camera, dt, clock.elapsedTime);
  // Set view: draw only what Camera 1 would draw. Grass pieces outside the film camera's view box are switched off for this frame.
  const hidden = [];
  if (setView) {
    const fr0 = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(shotCam.projectionMatrix, shotCam.matrixWorldInverse)), b0 = new THREE.Box3();
    // the game's grass pieces and Zephyr's 8 m squares (its own group, 'zephyr-field'; owner 2026-12-05 "why is there grass behind cam")
    for (const m of grassPieces()) { if (!m.visible) continue; b0.setFromObject(m); if (!fr0.intersectsBox(b0)) { m.visible = false; hidden.push(m); } }
  }
  for (let i = 1; i < zState.load; i++) post.render(0);   // Load test: extra draws of the same frame (with the blur when it is on)
  renderer.info.autoReset = false; renderer.info.reset();   // count every pass of the frame (scene and blur), not only the last
  post.render(dt);
  for (const m of hidden) m.visible = true;
  frames++; acc += dt;
  if (acc > 0.5) {
    let txt = Math.round(frames / acc) + ' fps  ' + renderer.info.render.calls + ' draws  ' + Math.round(renderer.info.render.triangles / 1000) + 'k tris\n' + (zState.mode === 'orig' ? Math.round(grass.stats.blades / 1000) + 'k game blades' : Math.round(grass.zephyrBlades / 1000) + (zState.mode === 'styl' ? 'k stylized blades' : 'k Zephyr blades')) + (zState.lens ? '  focus ' + lens.dist.toFixed(1) + ' m' : '');
    if (setView) {   // how many grass pieces sit inside the film camera's view box and how many outside it
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(shotCam.projectionMatrix, shotCam.matrixWorldInverse));
      let inside = 0, outside = 0; const box = new THREE.Box3();
      for (const m of grassPieces()) { if (!m.visible) continue; box.setFromObject(m); (fr.intersectsBox(box) ? inside++ : outside++); }
      txt += '\ngrass pieces: ' + inside + ' in camera view, ' + outside + ' outside';
    }
    $('stats').textContent = txt; frames = 0; acc = 0;
  }
});
window.__terrainSandbox = { camera, controls, land, grass, ground, select, animals, post, zState, applyZephyr, lens };

// Grass options sandbox (owner 2026-12-06: "make a sandbox, showing me different options"). Same set as
// terrain-sandbox.js: the real Savanna 2 ground, the game's own grass (savanna-grass.js), the game's animals and the
// game's picture pass. Prev / Next flip between grass looks; "Picture" switches the whole picture between full size
// and 67 % size (softer and much faster: the game is limited by pixels). Nothing is saved; the game is not changed.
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

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const phone = matchMedia('(hover: none) and (pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ antialias: true });
const fullRatio = Math.min(devicePixelRatio, phone ? 1.5 : 2);
renderer.setPixelRatio(fullRatio);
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

// the game's painted-Savanna ground switches (as terrain-sandbox.js)
VALLEY_GROUND.uSav2Paint.value = 1; VALLEY_GROUND.uValleyDepth.value = 1; VALLEY_GROUND.uSav2SceneGrass.value = 2;
const land = makeLand(1, 'island-savanna2');
const material = makeChunkMaterial(toonGradient());
const paint = groundPaint(() => land);
const ground = createOurGround(scene, paint.heightAt, sunDir, { material, extra: paint.extra, gridSize: 96 });
const grass = createSavannaGrass({ scene, getLand: () => land, exploringGrass: 'tufts', tuftDistance: undefined, phone });
const animals = createSavannaAnimals({ scene, getLand: () => land, seed: 1, phone });
const post = createPost(renderer, scene, camera);
post.setStrength(0);                                // no haze pass
post.setLens(false, 0, 20, 0, false, true, 0);      // no lens blur
post.setBands(0, 0);

// ---- the grass looks. set = Tall grass settings laid over this browser's own (not saved); hide = grass types switched
// off (0 individual blades, 1 tuft cards, 2 far tufts). All of them are the game's real grass code, so the speed is real.
const base = { ...grass.settings, look: 'crisp', softTry: false, zWide: 1, zRound: 0, zFlat: 0 };
// Stylized set (owner 2026-12-06: "none from the sandbox as is. Stylized feels promising"): his own game settings from the
// screenshot (Near grass Stylized, Blade size 1.3, Gap 0.055, How far 21 m, Wind 0.15, Gusts 1.1, Fast levels), then
// softer versions of it. zWide / zRound / zFlat are sandbox trials in stylized-grass.js (blade width, blunt brush-stroke
// tip, less dark root and light tip); the game does not set them.
const STYL = { zephyr: 'stylized', zSize: 1.3, zSpacing: 0.055, zReach: 21, zLevels: 3, zMid: 8, zNear: 4, wind: 0.15, gust: 1.1 };
const TUSS = { zephyr: 'off', look: 'tussock', softTry: true, tuftSize: 1.5, wind: 0.15, gust: 1.1 };
const STYLIZED = [
  { name: 'Stylized, yours', set: { ...STYL } },
  // owner 2026-12-06 "can we make tips of grass rounder, it feels sharp now", then on the round ones (zRound 1): "neither,
  // you make them way too round, simply too spiky". So in-between steps of the roundness dial (stylized-grass.js).
  { name: 'Tips a bit softer', set: { ...STYL, zRound: 0.2 } },
  { name: 'Tips softer', set: { ...STYL, zRound: 0.35 } },
  { name: 'Tips softer still', set: { ...STYL, zRound: 0.5 } },
  { name: 'Tips softer, soft shading', set: { ...STYL, zRound: 0.35, zFlat: 0.5 } },
  // Painted tussocks (owner 2026-12-06 "also, what if we tried this", repainted reference pictures; "in at least 1 spot,
  // much much sparse placements"): no blade field at all; the painted ground carries the grass and lone round clumps of
  // fine strands stand on it (field-grass.js tussockTexture on the tuft cards). Three placements.
  { name: 'Tussocks', set: { ...TUSS, tuftSpacing: 2.2 } },
  { name: 'Tussocks, sparse', set: { ...TUSS, tuftSpacing: 4.2, farSpacing: 4 } },
  { name: 'Tussocks, very sparse', set: { ...TUSS, tuftSpacing: 7.5, farSpacing: 6.5 } },
];
// the first set (none picked by the owner), still reachable with ?set=old
const OLD = [
  { name: 'Original', set: {} },
  { name: 'Soft blades', set: { zephyr: 'off', soft: 1 } },                                   // the editor's Softness at full: no dark root, no light tip
  { name: 'Wide soft blades', set: { zephyr: 'off', soft: 1, bladeWidth: 2.2 } },
  { name: 'Fine tufts only', set: { zephyr: 'off', soft: 1, tuftStart: 0, tuftSize: 1.5, tuftSpacing: 0.55 }, hide: [0] },   // no single blades: the fine painted cards start at the camera
  { name: 'Paint only', set: { zephyr: 'off' }, hide: [0, 1] },                               // ground paint near, far tufts only: the cheapest
  // the broad-stroke clumps (owner 2026-12-06: "you can try with the clumps, but definitely not this way": smaller, denser, layered)
  { name: 'Clumps, slim and dense', set: { zephyr: 'off', look: 'soft', softTry: true, tuftSize: 0.75, tuftSpacing: 0.42 } },
  { name: 'Clumps, medium', set: { zephyr: 'off', look: 'soft', softTry: true, tuftSize: 1.0, tuftSpacing: 0.6 } },
];
const OPTIONS = params.get('set') === 'old' ? OLD : STYLIZED;
let option = Math.max(0, Math.min(OPTIONS.length - 1, (+params.get('opt') || 1) - 1));
function applyOption() {
  const o = OPTIONS[option];
  grass.preview({ ...base, ...o.set });
  for (let t = 0; t < 3; t++) grass.setTypeShown(t, !(o.hide || []).includes(t));
  $('name').textContent = (option + 1) + ' of ' + OPTIONS.length + ': ' + o.name;
}
$('prev').onclick = () => { option = (option + OPTIONS.length - 1) % OPTIONS.length; applyOption(); };
$('next').onclick = () => { option = (option + 1) % OPTIONS.length; applyOption(); };
addEventListener('keydown', (e) => { if (e.code === 'ArrowLeft') $('prev').click(); if (e.code === 'ArrowRight') $('next').click(); });

// ---- picture size: full, or 67 % stretched back up (the game's "Low res": softer, about half the pixels)
let softPicture = params.get('pic') === 'soft';
function applyPicture() {
  renderer.setPixelRatio(fullRatio * (softPicture ? 2 / 3 : 1));
  $('pic').textContent = softPicture ? 'Picture: soft' : 'Picture: sharp';
  resize();
}
$('pic').onclick = () => { softPicture = !softPicture; applyPicture(); };

// ---- views
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false; controls.minDistance = 1; controls.maxDistance = 600;
function place(v) { if (!v) return; camera.position.copy(v.position); controls.target.copy(v.target); camera.fov = v.fov; camera.updateProjectionMatrix(); controls.update(); }
function placeAt(cx, cz, up, lx, lz) {   // like the game's Places menu
  camera.fov = 55; camera.updateProjectionMatrix();
  camera.position.set(cx, land.height(cx, cz) + up, cz); controls.target.set(lx, land.height(lx, lz) + 2, lz); controls.update();
}
const VIEWS = [
  { name: 'giraffes', shot: 'giraffes', place: () => place(wildlifeView(land, 'giraffes', innerWidth < innerHeight)) },
  { name: 'start', shot: 'plain', place: () => placeSavanna2Opening(land, camera, controls) },
  { name: 'lions', shot: 'plain', place: () => placeAt(322, -611, 5, 340, -645) },     // tall green grass
  { name: 'zebras', shot: 'plain', place: () => placeAt(-100, -85, 5, -100, -135) },   // open field
];
let view = Math.max(0, Math.min(VIEWS.length - 1, (+params.get('view') || 1) - 1));
function applyView() { VIEWS[view].place(); $('cam').textContent = 'View: ' + VIEWS[view].name; }
$('cam').onclick = () => { view = (view + 1) % VIEWS.length; applyView(); };

function resize() { renderer.setSize(innerWidth, innerHeight); post.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
applyPicture(); applyView(); applyOption();

const clock = new THREE.Clock(); let frames = 0, acc = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  controls.update();
  const gy = land.height(camera.position.x, camera.position.z) + 0.7;   // the game keeps the eye 0.7 m above the grass
  if (camera.position.y < gy) { controls.target.y += gy - camera.position.y; camera.position.y = gy; }
  ground.update(dt, camera, sunDir);
  grass.setVisible(true);
  animals.update(camera, dt, 'slow', VIEWS[view].shot, true);   // before the grass, so the animals push it aside
  grass.update(camera, dt, clock.elapsedTime);
  renderer.info.autoReset = false; renderer.info.reset();
  post.render(dt);
  frames++; acc += dt;
  if (acc > 0.5) { $('stats').textContent = Math.round(frames / acc) + ' fps  ' + Math.round(renderer.info.render.triangles / 1000) + 'k tris'; frames = 0; acc = 0; }
});
window.__grassOptions = { camera, controls, land, grass, OPTIONS, applyOption, setOption(i) { option = i; applyOption(); }, setView(i) { view = i; applyView(); } };

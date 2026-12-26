// Near-blade squares (Zephyr, Stylized, Cortiz) are only drawn when their tight box is inside the camera's view
// (owner 2026-12-07 "there should never be grass rendered where camera doesnt see"). Three's own test uses a loose
// sphere round each 4-6 m square, so squares well off the side or below the picture were still drawn.
import * as THREE from 'three';

const frustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4();

// Call once after a square's instances are placed. pad: metres of room for wind bend and lean.
export function fitViewBox(mesh, pad = 0.6) {
  mesh.computeBoundingBox();
  mesh.userData.viewBox = mesh.boundingBox.clone().expandByScalar(pad);
  mesh.frustumCulled = false;   // replaced by the box test below
}

// Call each frame after the squares are updated.
// trim (optional, squares that are InstancedMeshes): { x, z, reach, keep }. Blade by blade, only these stay in the drawn
// list (owner 2026-12-07 "if not in viewport, dont draw", "not a single blade visible" at 313k):
//   - inside the reach circle round (x, z): the shader shrinks blades past it to nothing, but whole squares were drawn
//   - inside the camera's view (with 2 m of room)
//   - keep (0..1): the share of blades kept, falling to 0 as the camera rises and the blades melt into the ground
// A square is gone through again only when the camera or the circle has moved a little.
const ball = new THREE.Sphere(), dir = new THREE.Vector3();
export function cullToView(meshes, camera, trim = null) {
  camera.updateMatrixWorld();
  viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(viewMatrix);
  if (trim) camera.getWorldDirection(dir);
  for (const mesh of meshes) {
    const box = mesh?.userData.viewBox;
    if (box) mesh.visible = frustum.intersectsBox(box);
    if (box && mesh.visible && trim && mesh.isInstancedMesh) trimBlades(mesh, trim, camera.position);
  }
}
function trimBlades(mesh, t, eye) {
  const ud = mesh.userData;
  if (!ud.all) {
    ud.allN = mesh.count;
    ud.all = mesh.instanceMatrix.array.slice(0, mesh.count * 16);
    ud.allC = mesh.instanceColor ? mesh.instanceColor.array.slice(0, mesh.count * mesh.instanceColor.itemSize) : null;
    ud.trimAt = null;
  }
  const k = ud.trimAt;
  if (k && k.reach === t.reach && k.keep === t.keep && Math.abs(k.x - t.x) + Math.abs(k.z - t.z) < 0.4 &&
      k.eye.distanceToSquared(eye) < 0.16 && k.dir.dot(dir) > 0.9994) { mesh.visible = mesh.count > 0; return; }
  if (k) { k.reach = t.reach; k.keep = t.keep; k.x = t.x; k.z = t.z; k.eye.copy(eye); k.dir.copy(dir); }
  else ud.trimAt = { reach: t.reach, keep: t.keep, x: t.x, z: t.z, eye: eye.clone(), dir: dir.clone() };
  const all = ud.all, out = mesh.instanceMatrix.array, allC = ud.allC, outC = allC ? mesh.instanceColor.array : null;
  const cs = allC ? mesh.instanceColor.itemSize : 0, r2 = t.reach * t.reach, keep = t.keep ?? 1;
  let n = 0;
  ball.radius = 2.2;
  for (let i = 0; i < ud.allN; i++) {
    const o = i * 16, x = all[o + 12], z = all[o + 14];
    if ((x - t.x) * (x - t.x) + (z - t.z) * (z - t.z) >= r2) continue;
    if (keep < 1 && (i * 0.6180339887) % 1 >= keep) continue;
    ball.center.set(x, all[o + 13] + 0.5, z);
    if (!frustum.intersectsSphere(ball)) continue;
    out.set(all.subarray(o, o + 16), n * 16); if (allC) outC.set(allC.subarray(i * cs, i * cs + cs), n * cs);
    n++;
  }
  mesh.count = n; mesh.visible = n > 0;
  if (n) {
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
    if (allC) { mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0, n * cs); mesh.instanceColor.needsUpdate = true; }
  }
}

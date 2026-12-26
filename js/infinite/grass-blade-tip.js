import { Float32BufferAttribute, MathUtils } from 'three';

// The blade builders use ordered pairs of edge vertices with one pointed apex.
// Keep the original body and replace its very end with a short, shallow crown.
export function roundGrassBladeTip(geometry, amount, { fullWidth = false, fine = true } = {}) {
  const rounded = MathUtils.clamp(Number.isFinite(amount) ? amount : 0.5, 0, 1);
  const shoulder = 0.925 - 0.035 * rounded;
  const crownHeight = 0.024 + 0.006 * rounded;
  const original = geometry.getAttribute('position');
  const oldUv = geometry.getAttribute('uv');
  const tip = original.count - 1;
  const bladeHeight = original.getY(tip);
  const rootWidth = original.getX(1);
  const front = geometry.index.getX(1) === 1;
  const positions = [], uvs = [], indices = [];

  function appendRow(y, depth, halfWidth, v) {
    positions.push(-halfWidth, y, depth, halfWidth, y, depth);
    if (oldUv) uvs.push(0, v, 1, v);
  }

  const shoulderY = bladeHeight * shoulder;
  let next = 0;
  while (next < tip && original.getY(next) < shoulderY) {
    appendRow(original.getY(next), original.getZ(next), original.getX(next + 1), oldUv?.getY(next));
    next += 2;
  }
  const previous = next - 2;
  const startY = original.getY(previous);
  const blend = (shoulderY - startY) / (original.getY(next) - startY);
  const nextWidth = next === tip ? 0 : original.getX(next + 1);
  const shoulderWidth = fullWidth ? rootWidth : Math.max(rootWidth * (0.12 + 0.1 * rounded),
    MathUtils.lerp(original.getX(previous + 1), nextWidth, blend));

  function appendCrown(fraction, width) {
    const y = bladeHeight * (shoulder + crownHeight * fraction);
    const t = (y - startY) / (bladeHeight - startY);
    const depth = MathUtils.lerp(original.getZ(previous), original.getZ(tip), t);
    const v = oldUv ? MathUtils.lerp(oldUv.getY(previous), oldUv.getY(tip), t) : 0;
    appendRow(y, depth, shoulderWidth * width, v);
  }

  appendCrown(0, 1);
  if (fine) appendCrown(0.73, 0.72);
  appendCrown(1, 0.23);
  for (let row = 0; row < positions.length / 6 - 1; row++) {
    const v = row * 2;
    if (front) indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    else indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  }

  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  if (oldUv) geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.deleteAttribute('normal');
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}


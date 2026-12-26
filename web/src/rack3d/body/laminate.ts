import * as THREE from 'three';

/** The fine pebbled skin of the laminate cases are covered in, as a normal map over millimetres, the same in every picture. */
const GRAIN = { size: 128, tileMm: 34 };

export function laminateGrain(): THREE.DataTexture {
  const { size } = GRAIN,
    height = new Float32Array(size * size);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let pebble = 0; pebble < (size * size) / 7; pebble += 1) {
    const x = Math.floor(random() * size),
      y = Math.floor(random() * size),
      rise = random();
    for (let dy = -2; dy <= 2; dy += 1)
      for (let dx = -2; dx <= 2; dx += 1) {
        const at = ((y + dy + size) % size) * size + ((x + dx + size) % size);
        height[at] = Math.max(height[at]!, rise * Math.max(0, 1 - Math.hypot(dx, dy) / 2.8));
      }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const at = (dx: number, dy: number) => height[((y + dy + size) % size) * size + ((x + dx + size) % size)]!;
      const normal = new THREE.Vector3(at(-1, 0) - at(1, 0), at(0, -1) - at(0, 1), 1.1).normalize();
      data.set([...normal.toArray().map(value => Math.round((value * 0.5 + 0.5) * 255)), 255], (y * size + x) * 4);
    }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.setScalar(1 / GRAIN.tileMm);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

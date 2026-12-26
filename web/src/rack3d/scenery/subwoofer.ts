import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mesh } from './sceneryParts.ts';
import { FLAT, powerLight, slot, woofer, type MonitorFinishes } from './monitorParts.ts';

/** The ten-inch subwoofer of the same maker, by its data sheet. */
export const SUBWOOFER = { width: 479, height: 341, depth: 310 };
const { width: WIDTH, height: HEIGHT, depth: DEPTH } = SUBWOOFER;
const PAD = 12;

/** It stands on its foam pad, its front toward +Z. */
export function buildSubwoofer(finishes: MonitorFinishes): THREE.Group {
  const object = new THREE.Group();
  object.name = 'studio-subwoofer';
  const low = woofer(finishes, 122, FLAT),
    port = slot(finishes, 300, 26, FLAT);
  low.position.set(0, PAD + 194, DEPTH / 2);
  port.position.set(0, PAD + 38, DEPTH / 2);
  object.add(
    mesh(new RoundedBoxGeometry(WIDTH - 60, PAD, DEPTH - 50, 2, 3), finishes.rubber, { position: [0, PAD / 2, 0] }),
    mesh(new RoundedBoxGeometry(WIDTH, HEIGHT, DEPTH, 4, 14), finishes.shell, {
      name: 'subwoofer-cabinet',
      position: [0, PAD + HEIGHT / 2, 0],
    }),
    low,
    port,
    powerLight(finishes, FLAT, WIDTH / 2 - 30, PAD + 38, DEPTH / 2),
  );
  return object;
}

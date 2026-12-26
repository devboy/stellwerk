import * as THREE from 'three';
import { mesh } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

export type MonitorFinishes = ReturnType<typeof createMonitorFinishes>;

export function createMonitorFinishes() {
  return {
    shell: standard({ color: 0x1b1d1f, roughness: 0.4, metalness: 0.1 }),
    rubber: standard({ color: 0x0a0b0b, roughness: 0.72 }),
    cone: standard({ map: weave(), color: 0xd8d8d8, roughness: 0.5, side: THREE.DoubleSide }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.25, 1.1) }),
  };
}

/** The yellow weave of the cones, drawn here: a few threads are all there is to see of it. */
function weave(): THREE.DataTexture {
  const size = 16,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const over = x < size / 2 === y < size / 2,
        along = over ? x % (size / 2) : y % (size / 2),
        light = 0.72 + 0.28 * Math.sin(((along + 0.5) / (size / 2)) * Math.PI);
      data.set([232 * light, 190 * light, 24 * light, 255], (y * size + x) * 4);
    }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.repeat.set(52, 9);
  texture.needsUpdate = true;
  return texture;
}

/** How a front bulges: how far behind its foremost point it lies this far from the middle. */
export type Curve = (x: number) => number;
export const FLAT: Curve = () => 0;

/** Lets something made for a flat front follow a curved one. */
function bent(geometry: THREE.BufferGeometry, curve: Curve): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1)
    position.setZ(index, position.getZ(index) - curve(position.getX(index)));
  geometry.computeVertexNormals();
  return geometry;
}

/** A dish turned about the driver axis, its profile in radius and height above the front. */
function dish(profile: readonly (readonly [number, number])[]) {
  const curve = new THREE.SplineCurve(profile.map(([radius, depth]) => new THREE.Vector2(radius, depth)));
  return new THREE.LatheGeometry(curve.getPoints(profile.length * 5), 56).rotateX(Math.PI / 2);
}

const ring = (radius: number, tube: number, depth: number, curve: Curve) =>
  bent(new THREE.TorusGeometry(radius, tube, 10, 72).translate(0, 0, depth), curve);

/** A woofer on the front: its raised rim, the surround, the woven cone and the cap in its middle. */
export function woofer(finishes: MonitorFinishes, radius: number, curve: Curve): THREE.Group {
  const group = new THREE.Group();
  group.name = 'monitor-woofer';
  group.add(
    mesh(ring(radius, radius * 0.07, 0, curve), finishes.shell),
    mesh(ring(radius * 0.84, radius * 0.09, 0, curve), finishes.rubber),
    mesh(
      bent(
        dish([
          [radius * 0.77, 4],
          [radius * 0.6, 2.6],
          [radius * 0.42, 1.6],
          [radius * 0.24, 1],
        ]),
        curve,
      ),
      finishes.cone,
      { name: 'monitor-cone', castShadow: false },
    ),
    mesh(
      bent(
        dish([
          [radius * 0.27, 1],
          [radius * 0.2, 6],
          [radius * 0.1, 9],
          [0.1, 10],
        ]),
        curve,
      ),
      finishes.rubber,
    ),
  );
  return group;
}

/** A silk dome in its shallow waveguide. */
export function tweeter(finishes: MonitorFinishes, radius: number, curve: Curve): THREE.Group {
  const group = new THREE.Group();
  group.name = 'monitor-tweeter';
  group.add(
    mesh(
      bent(
        dish([
          [radius, 0.5],
          [radius * 0.82, 4],
          [radius * 0.55, 2],
          [radius * 0.32, 1],
        ]),
        curve,
      ),
      finishes.shell,
    ),
    mesh(
      bent(
        dish([
          [radius * 0.34, 1.2],
          [radius * 0.28, 5],
          [radius * 0.15, 7.5],
          [0.1, 8.4],
        ]),
        curve,
      ),
      finishes.rubber,
    ),
  );
  return group;
}

/** A slot for the port, rounded at its ends, in a low lip. */
export function slot(finishes: MonitorFinishes, width: number, height: number, curve: Curve): THREE.Group {
  const group = new THREE.Group();
  group.name = 'monitor-port';
  const bar = (grown: number, depth: number, material: THREE.Material) => {
    const geometry = new THREE.CapsuleGeometry(height / 2 + grown, width - height, 4, 16, 24)
      .rotateZ(Math.PI / 2)
      .scale(1, 1, depth / (height / 2 + grown));
    return mesh(bent(geometry, curve), material, { castShadow: false });
  };
  group.add(bar(4, 1.8, finishes.shell), bar(0, 2.4, finishes.rubber));
  return group;
}

export function powerLight(finishes: MonitorFinishes, curve: Curve, x: number, y: number, depth: number): THREE.Mesh {
  return mesh(new THREE.CircleGeometry(1.5, 12), finishes.led, {
    name: 'monitor-led',
    position: [x, y, depth - curve(x) + 0.4],
    castShadow: false,
    receiveShadow: false,
  });
}

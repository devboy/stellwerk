/**
 * Small drawings of empty cases, of the bodies the rack view builds, all from one side and to one scale. They are drawn
 * by hand, flat face by flat face: the app's materials only work with the renderer of the rack view.
 */
import * as THREE from 'three';
import type { Case } from '../generated/contracts.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet } from './cabinet.ts';

/** From a little to the right and well above, so that depth and a flat case can be told. */
const EYE = new THREE.Vector3(0.55, 0.62, 1).normalize(),
  LIGHT = new THREE.Vector3(-0.35, 1, 0.55).normalize(),
  VIEW = new THREE.Matrix4().lookAt(EYE, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert();
const MARGIN = 1.08;

export type Drawing = { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> };

/** Calls back with every face that shows, its corners in the world and its finish. */
function faces(object: THREE.Object3D, face: (corners: THREE.Vector3[], material: THREE.Material) => void) {
  object.updateMatrixWorld(true);
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    place = new THREE.Matrix4(),
    own = new THREE.Matrix4();
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh) || !child.visible) return;
    const geometry = child.geometry as THREE.BufferGeometry,
      position = geometry.getAttribute('position'),
      index = geometry.getIndex(),
      count = index?.count ?? position.count,
      materials = ([] as THREE.Material[]).concat(child.material),
      groups = Array.isArray(child.material) ? geometry.groups : [{ start: 0, count, materialIndex: 0 }],
      copies = child instanceof THREE.InstancedMesh ? child.count : 1;
    for (let copy = 0; copy < copies; copy++) {
      place.copy(child.matrixWorld);
      if (child instanceof THREE.InstancedMesh) {
        child.getMatrixAt(copy, own);
        place.multiply(own);
      }
      for (const group of groups) {
        const material = materials[group.materialIndex ?? 0]!;
        if (!material.visible || (material.transparent && material.opacity < 0.5)) continue;
        for (let at = group.start; at + 2 < Math.min(count, group.start + group.count); at += 3) {
          corners.forEach((corner, offset) =>
            corner.fromBufferAttribute(position, index ? index.getX(at + offset) : at + offset).applyMatrix4(place),
          );
          face(corners, material);
        }
      }
    }
  });
}

/** The finish as a shade of the drawing: black boards stay apart from the dark around them. */
function tone(material: THREE.Material, light: number): [number, number, number] {
  const color = (material as THREE.MeshStandardMaterial).color ?? new THREE.Color(0.5, 0.5, 0.5),
    { r, g, b } = color.clone().convertLinearToSRGB();
  return [r, g, b].map(part => 255 * (0.16 + 0.8 * part) * light) as [number, number, number];
}

/** One drawing per case, in their order. */
export function drawCases(cases: readonly Case[], width = 384, height = 240): Drawing[] {
  const kit = createCaseKit(),
    built = cases.map(value => buildCabinet({ case: value }, kit));
  // What each takes of the picture plane, in millimetres.
  const frames = built.map(({ object }) => {
    const box = new THREE.Box2(),
      point = new THREE.Vector2(),
      seen = new THREE.Vector3();
    faces(object, corners => {
      for (const corner of corners) {
        seen.copy(corner).applyMatrix4(VIEW);
        box.expandByPoint(point.set(seen.x, seen.y));
      }
    });
    return box;
  });
  // One frame as large as the largest needs, so that the sizes compare.
  const span = Math.max(...frames.map(({ min, max }) => Math.max(max.x - min.x, ((max.y - min.y) * width) / height))),
    scale = width / (span * MARGIN);

  const drawings = built.map(({ object }, index) => {
    const frame = frames[index]!,
      left = (frame.min.x + frame.max.x) / 2 - width / 2 / scale,
      // They stand on one line near the lower edge.
      bottom = frame.min.y - (span * (MARGIN - 1)) / 4,
      pixels = new Uint8ClampedArray(width * height * 4),
      nearest = new Float32Array(width * height).fill(-Infinity),
      normal = new THREE.Vector3(),
      edge = new THREE.Vector3(),
      seen = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    faces(object, (corners, material) => {
      const [a, b, c] = seen.map((point, at) => {
        point.copy(corners[at]!).applyMatrix4(VIEW);
        point.x = (point.x - left) * scale;
        point.y = height - (point.y - bottom) * scale;
        return point;
      }) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      // Positive for a face seen from its front, as y runs down.
      const area = (c.x - a.x) * (b.y - a.y) - (b.x - a.x) * (c.y - a.y);
      if (!area || (area < 0 && material.side === THREE.FrontSide)) return;
      normal.subVectors(corners[1]!, corners[0]!).cross(edge.subVectors(corners[2]!, corners[0]!)).normalize();
      if (area < 0) normal.negate();
      const [r, g, blue] = tone(material, 0.55 + 0.45 * Math.max(0, normal.dot(LIGHT)));
      const fromX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
        toX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x))),
        fromY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
        toY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
      for (let y = fromY; y <= toY; y++)
        for (let x = fromX; x <= toX; x++) {
          const px = x + 0.5,
            py = y + 0.5;
          const u = ((c.x - px) * (b.y - py) - (b.x - px) * (c.y - py)) / area,
            v = ((a.x - px) * (c.y - py) - (c.x - px) * (a.y - py)) / area,
            w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const at = y * width + x,
            depth = u * a.z + v * b.z + w * c.z;
          if (depth <= nearest[at]!) continue;
          nearest[at] = depth;
          pixels[at * 4] = r;
          pixels[at * 4 + 1] = g;
          pixels[at * 4 + 2] = blue;
          pixels[at * 4 + 3] = 255;
        }
    });
    return { width, height, pixels };
  });
  built.forEach(cabinet => cabinet.dispose());
  kit.dispose();
  return drawings;
}

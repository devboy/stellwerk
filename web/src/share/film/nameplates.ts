import * as THREE from 'three';
import { FONT, INK } from '../../design/canvas.ts';

/** Height of the letters in the scene, and how finely they are drawn. */
const LETTERS_MM = 17,
  PIXELS_PER_MM = 6,
  PADDING = 0.35;

/** A name that stands in the scene and always faces the same way. */
export type Nameplate = {
  place(at: THREE.Vector3, yaw: number, opacity: number): void;
  /** The corners it has when placed there. */
  outline(at: THREE.Vector3, yaw: number): THREE.Vector3[];
};

export function createNameplate(parent: THREE.Object3D, name: string): Nameplate {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d')!,
    size = LETTERS_MM * PIXELS_PER_MM,
    font = `600 ${size}px ${FONT}`;
  context.font = font;
  canvas.width = Math.ceil(context.measureText(name).width + size * PADDING * 2);
  canvas.height = Math.ceil(size * (1 + PADDING * 2));
  context.font = font;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = INK.strong;
  context.fillText(name, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      // The blur of the lens goes by depth: without its own, a name is as blurred as the wall behind it.
      depthWrite: true,
      alphaTest: 0.02,
      toneMapped: false,
    }),
    geometry = new THREE.PlaneGeometry(canvas.width / PIXELS_PER_MM, canvas.height / PIXELS_PER_MM),
    mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  mesh.renderOrder = 10;
  parent.add(mesh);
  return {
    place(at, yaw, opacity) {
      mesh.visible = opacity > 0;
      material.opacity = opacity;
      mesh.position.copy(at).setY(at.y - LETTERS_MM / 2);
      mesh.rotation.y = yaw;
    },
    outline(at, yaw) {
      const half = canvas.width / PIXELS_PER_MM / 2,
        along = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      return [-half, half].flatMap(side =>
        [0, -LETTERS_MM].map(down =>
          at
            .clone()
            .addScaledVector(along, side)
            .setY(at.y + down),
        ),
      );
    },
  };
}

import * as THREE from 'three';
import type { CaptionText } from '../darkroom/caption.ts';
import { mount } from '../darkroom/lens.ts';
import type { Look } from '../darkroom/look.ts';
import { aspectOf, type Size } from '../studio/formats.ts';
import type { Operator } from '../studio/operator.ts';
import type { PhotoStudio } from '../studio/photoStudio.ts';
import type { Hand, Picture } from './Viewfinder.tsx';

/** The photo being set up: dragging moves the camera, the wheel goes closer, and a click focuses on what is there. */
export function photoCamera(
  studio: PhotoStudio,
  operator: Operator,
  look: Look,
  caption: CaptionText | null,
  changed: { view(): void; lens(): void },
): { picture: Picture; hand: Hand } {
  const cameraOf = (frame: Size) => {
    const { stand, lens } = operator.view(),
      camera = new THREE.PerspectiveCamera();
    mount(camera, stand, lens, aspectOf(frame));
    return camera;
  };
  return {
    picture: {
      frame(now) {
        const again = operator.step(now);
        return { shot: { ...operator.view(), look }, words: caption && { ...caption, opacity: 1 }, again };
      },
      // Prints seen closely get their originals.
      rest: frame =>
        studio.set.scene.sharpen([cameraOf(frame)], frame.height * studio.set.scene.renderer.getPixelRatio()),
    },
    hand: {
      drag(dx, dy, pans, frame) {
        if (pans) operator.pan(dx, dy, frame.height, aspectOf(frame));
        else operator.orbit(dx, dy);
        changed.view();
      },
      wheel(amount) {
        operator.dolly(amount);
        changed.view();
      },
      click(x, y, frame) {
        const camera = cameraOf(frame),
          rays = new THREE.Raycaster();
        rays.setFromCamera(new THREE.Vector2((x / frame.width) * 2 - 1, 1 - (y / frame.height) * 2), camera);
        rays.layers.enableAll();
        const hit = rays.intersectObject(studio.set.scene.scene, true).find(({ object }) => isSeen(object));
        if (!hit) return;
        operator.setLens({
          focusMm: hit.point.sub(operator.view().stand.eye).dot(camera.getWorldDirection(new THREE.Vector3())),
        });
        changed.lens();
      },
    },
  };
}

/** Invisible helpers for the pointer lie in the scene too; what is behind them is meant. */
function isSeen(object: THREE.Object3D): boolean {
  if (
    !(object instanceof THREE.Mesh) ||
    !([object.material].flat() as THREE.Material[]).some(({ visible, colorWrite }) => visible && colorWrite)
  )
    return false;
  for (let part: THREE.Object3D | null = object; part; part = part.parent) if (!part.visible) return false;
  return true;
}

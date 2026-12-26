import * as THREE from 'three';
import { FONT, INK } from '../design/canvas.ts';
import { MOST_LEVELS, type CableSeats } from './cableSeats.ts';
import { DRAW_ORDER } from './drawOrder.ts';

/** Small numbers on stacks that hold more plugs than are drawn on top of each other. */
export type StackCounts = {
  object: THREE.Group;
  sync(seats: CableSeats): void;
  dispose(): void;
};

const SIZE_MM = 9;
const PIXELS = 64;
/** Beside the topmost plug, clear of its cable. */
const ABOVE_MM = 10;

function drawNumber(count: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PIXELS;
  const context = canvas.getContext('2d')!,
    middle = PIXELS / 2;
  context.fillStyle = '#0e1a1b';
  context.strokeStyle = '#fbfaf6';
  context.lineWidth = 5;
  context.beginPath();
  context.arc(middle, middle, middle - 4, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = INK.strong;
  context.font = `700 ${count > 9 ? 28 : 36}px ${FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(count), middle, middle + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStackCounts(): StackCounts {
  const object = new THREE.Group();
  object.name = 'stack-counts';
  const materials = new Map<number, THREE.SpriteMaterial>();
  const materialFor = (count: number) => {
    let material = materials.get(count);
    if (!material) {
      material = new THREE.SpriteMaterial({ map: drawNumber(count), toneMapped: false });
      materials.set(count, material);
    }
    return material;
  };
  return {
    object,
    sync({ counts, next }) {
      object.clear();
      for (const [jack, count] of counts) {
        const seat = count > MOST_LEVELS ? next.get(jack) : undefined;
        if (!seat) continue;
        const sprite = new THREE.Sprite(materialFor(count));
        sprite.position.copy(seat.position).addScaledVector(seat.normal, ABOVE_MM);
        sprite.position.y += ABOVE_MM;
        sprite.scale.setScalar(SIZE_MM);
        sprite.renderOrder = DRAW_ORDER.highlight;
        object.add(sprite);
      }
    },
    dispose() {
      object.clear();
      for (const material of materials.values()) {
        material.map!.dispose();
        material.dispose();
      }
    },
  };
}

import * as THREE from 'three';
import { blurRadius, verticalFov, type Lens, type Stand } from './lens.ts';

/**
 * The one rule for what is sharp: whoever takes a picture says which points have to be, and focus and opening follow from
 * the nearest and the farthest of those the picture shows.
 */

/** The widest blur that still looks sharp, as a share of the picture's height: under one pixel of a 1080 × 1920 film. */
export const SHARP = 1 / 2700;

/** How far away, along the line of sight, the nearest and the farthest of something are. */
export type Range = { near: number; far: number };

/** A little outside the frame still counts, as a module half out of it is seen all the same. */
const FRAME = 1.04;

export function rangeSeen(
  points: readonly THREE.Vector3[],
  { eye, target }: Stand,
  focalMm: number,
  aspect: number,
): Range | null {
  const forward = target.clone().sub(eye).normalize(),
    right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize(),
    up = new THREE.Vector3().crossVectors(right, forward);
  const tanUp = Math.tan(THREE.MathUtils.degToRad(verticalFov(focalMm, aspect)) / 2) * FRAME,
    tanSide = tanUp * aspect,
    at = new THREE.Vector3();
  let near = Infinity,
    far = 0;
  for (const point of points) {
    const depth = at.copy(point).sub(eye).dot(forward);
    if (depth <= 0 || Math.abs(at.dot(right)) > depth * tanSide || Math.abs(at.dot(up)) > depth * tanUp) continue;
    near = Math.min(near, depth);
    far = Math.max(far, depth);
  }
  return far ? { near, far } : null;
}

/** The lens that keeps a range sharp. It opens no further than `widest`. */
export function focusFor({ near, far }: Range, focalMm: number, widest: number, aspect: number): Lens {
  // Here the nearest and the farthest point blur equally, which is as little as the worse of them can.
  const focusMm = (2 * near * far) / (near + far);
  return { focalMm, focusMm, stop: Math.max(widest, blurRadius({ focalMm, stop: 1, focusMm }, near, aspect) / SHARP) };
}

/** How long before and after a moment the focus already makes room for what is coming. */
const WINDOW_S = 0.8;
const PER_SECOND = 20;

/**
 * The range over the whole of a film, holding at every moment at least what is needed then and changing slowly, so that the
 * focus never pumps. Null if nothing is ever seen.
 */
export function steadyRange(seconds: number, at: (second: number) => Range | null): ((second: number) => Range) | null {
  const count = Math.ceil(seconds * PER_SECOND) + 1,
    reach = Math.round(WINDOW_S * PER_SECOND);
  // Worked in dioptres, in which blur grows evenly.
  const samples = Array.from({ length: count }, (_, index) => {
    const range = at(Math.min(seconds, index / PER_SECOND));
    return range && ([1 / range.near, -1 / range.far] as const);
  });
  if (!samples.some(Boolean)) return null;
  const clamp = (index: number) => Math.min(count - 1, Math.max(0, index));
  const steady = ([0, 1] as const).map(side => {
    const widened = samples.map((_, index) => {
      let most = -Infinity;
      for (let step = -reach; step <= reach; step += 1)
        most = Math.max(most, samples[clamp(index + step)]?.[side] ?? -Infinity);
      return most;
    });
    // Averaging over less than the window keeps every average above what its middle needs.
    return widened.map((own, index) => {
      let sum = 0,
        total = 0;
      for (let step = 1 - reach; step < reach; step += 1) {
        const value = widened[clamp(index + step)]!,
          weight = reach - Math.abs(step);
        if (Number.isFinite(value)) {
          sum += value * weight;
          total += weight;
        }
      }
      return total ? sum / total : own;
    });
  });
  // Where nothing is in the picture for a whole window, the focus stays where it was.
  for (const side of steady) {
    for (let index = 1; index < count; index += 1) if (!Number.isFinite(side[index]!)) side[index] = side[index - 1]!;
    for (let index = count - 2; index >= 0; index -= 1)
      if (!Number.isFinite(side[index]!)) side[index] = side[index + 1]!;
  }
  return second => {
    const place = Math.min(count - 1, Math.max(0, second * PER_SECOND)),
      index = Math.min(count - 2, Math.floor(place));
    const [near, far] = steady.map(side => THREE.MathUtils.lerp(side[index]!, side[index + 1]!, place - index));
    return { near: 1 / near!, far: -1 / far! };
  };
}

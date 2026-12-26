import * as THREE from 'three';
import { focusLayout } from '../design/layouts/focusLayout.ts';
import { seenHeight } from '../design/layouts/stage.ts';
import type { Project } from '../generated/contracts.ts';
import { focusNeighbours } from '../spatial/focus/focusNeighbours.ts';
import { roomForWords } from '../views/focus/roomForWords.ts';
import type { Bounds, Size } from './camera.ts';

export type FlatStage = {
  id: string;
  /** Where the module in focus and its neighbours are, and how large they are there. */
  places: ReadonlyMap<string, Bounds>;
  /** What the whole picture shows. */
  bounds: Bounds;
  /** The cables that join them. */
  cableIds: ReadonlySet<string>;
};

/** The same stage as in 3D, seen straight from the front: what feeds the module on its left, what it feeds on its right. The module itself stays as large as it is in the rack. */
export function flatStage(
  project: Project,
  modules: ReadonlyMap<string, Bounds>,
  id: string,
  picture: Size,
): FlatStage | null {
  const home = modules.get(id);
  // Before the first measurement there is no picture to arrange anything for.
  if (!home || !picture.width || !picture.height) return null;
  const sizeOf = (other: string) => modules.get(other) ?? null,
    aspect = picture.width / picture.height;
  const center = new THREE.Vector3(home.x + home.width / 2, -home.y - home.height / 2, 0);
  const { standings, shot } = focusLayout({
    id,
    size: home,
    center,
    aspect,
    words: roomForWords(picture.width),
    ...focusNeighbours(project, id, sizeOf),
  });
  const places = new Map(
    [...standings].map(([other, { position, scale }]) => {
      // What stands farther back is placed so that it looks right through a camera. Laid flat, it is as large as it looks.
      const { target, distance } = shot,
        seen = distance / (distance + center.z - position.z),
        size = modules.get(other)!,
        width = size.width * scale * seen,
        height = size.height * scale * seen;
      return [
        other,
        {
          x: target.x + (position.x - target.x) * seen - width / 2,
          y: -target.y - (position.y - target.y) * seen - height / 2,
          width,
          height,
        },
      ] as const;
    }),
  );
  const height = seenHeight(shot.distance),
    width = height * aspect;
  return {
    id,
    places,
    bounds: { x: shot.target.x - width / 2, y: -shot.target.y - height / 2, width, height },
    cableIds: new Set(
      project.patch.connections
        .filter(
          ({ from, to }) =>
            (from.instanceId === id || to.instanceId === id) &&
            places.has(from.instanceId) &&
            places.has(to.instanceId),
        )
        .map(cable => cable.id),
    ),
  };
}

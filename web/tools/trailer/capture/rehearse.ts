import type { Page } from 'playwright-core';
import type { FilmPose } from '../../../src/rack3d/view/filmCamera.ts';
import { takeCamera } from './camera.ts';
import type { Point } from '../hand/path.ts';
import type { Place } from '../shot.ts';
import { jackKey } from './app.ts';

/** Where a place is in the picture at a frame, in pixels of the page. */
export type Aim = (place: Place, frame: number) => Point;

/** What the app has to be asked about a place, or null where the picture's own measures say it. */
const lookedUp = (place: Place) => {
  if ('module' in place) return { module: place.module };
  if (!('jack' in place)) return null;
  const [instance, port] = jackKey(place.jack).split('\u0000');
  return { key: jackKey(place.jack), instance: instance!, port: port! };
};
const named = (place: Place) => JSON.stringify(lookedUp(place));

/**
 * Takes the camera along its way without any time passing and notes where the places are in every frame, so that the
 * whole of the hand's way is known before the first picture. What the app only shows later has to be named by `x` and
 * `y`.
 */
export async function rehearse(
  page: Page,
  places: readonly Place[],
  first: number,
  frames: number,
  poseOf: (frame: number) => FilmPose | null,
): Promise<Aim> {
  const { width, height } = page.viewportSize()!,
    wanted = [...new Map(places.filter(lookedUp).map(place => [named(place), lookedUp(place)!])).values()],
    seen: (Point | null)[][] = [];
  for (let frame = first; frame < frames; frame += 1) {
    const pose = poseOf(frame);
    if (pose) await takeCamera(page, pose);
    seen.push(
      await page.evaluate(asked => {
        const studio = window.__stellwerkTest!.studio(),
          // Only the 3D scene knows the jacks of everything on the desk; the flat view knows those of its rack.
          jacks = studio.jacks();
        return asked.map(({ module, key, instance, port }) =>
          module !== undefined
            ? studio.place('module', module)
            : studio.view === '2D'
              ? studio.place('jack', instance, port)
              : (jacks.find(jack => jack.key === key)?.at ?? null),
        );
      }, wanted),
    );
  }
  const nth = (frame: number) => Math.round(Math.max(first, Math.min(frames - 1, frame))) - first;
  const index = new Map(wanted.map((lookup, at) => [JSON.stringify(lookup), at]));
  return (place, frame) => {
    if ('x' in place) return { x: place.x * width, y: place.y * height };
    const at = seen[nth(frame)]![index.get(named(place))!];
    if (!at) throw new Error(`${named(place)} is not in the picture at frame ${frame}`);
    const [right, down] = place.beside ?? [0, 0];
    return { x: at.x + right, y: at.y + down };
  };
}

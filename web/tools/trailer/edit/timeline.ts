// The shots laid end to end: what happens on which frame of the film, and what each shot's title layer shows.
import type { Placed } from '../film/model.ts';
import type { SceneEvent, SceneFile } from '../capture/scene.ts';
import type { Format } from '../format.ts';
import { laidOver, type TitleSheet } from '../titles/sheet.ts';

export type TimelineEvent = SceneEvent & { shot: string };

/** Everything that happens, on the frames of the film. */
export const eventsOf = (places: readonly Placed[], sceneOf: (id: string) => SceneFile | undefined): TimelineEvent[] =>
  places.flatMap(({ shot, from }) =>
    (sceneOf(shot.id)?.events ?? []).map(event => ({ ...event, frame: from + event.frame, shot: shot.id })),
  );

/** What the title layer of each shot draws; null where it draws nothing. */
export const sheetsOf = (
  places: readonly Placed[],
  sceneOf: (id: string) => SceneFile | undefined,
  { width, height }: Format,
): (TitleSheet | null)[] =>
  places.map(({ shot: { id, pointer, card, logo }, frames }) => {
    if (!pointer && !card && !logo) return null;
    const scene = sceneOf(id),
      bare: TitleSheet = {
        width,
        height,
        frames,
        ...(pointer && { cursor: { pointer: [], presses: [] } }),
        ...(card && { end: card }),
        ...(logo && { logo }),
      };
    return scene ? laidOver(bare, scene) : bare;
  });

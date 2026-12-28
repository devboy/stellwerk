import { FRAMES_PER_SECOND, type Format } from '../format.ts';
import type { Point } from '../hand/path.ts';
import type { Hand } from '../hand/timeline.ts';
import type { Shot } from '../shot.ts';
import type { Pixel, SceneFile } from './scene.ts';

export function sceneOf(shot: Shot, format: Format, hand: Hand): SceneFile {
  const scaled = ({ x, y }: Point): Pixel => [
    Math.round(x * format.scale * 10) / 10,
    Math.round(y * format.scale * 10) / 10,
  ];
  return {
    fps: FRAMES_PER_SECOND,
    frames: shot.frames,
    width: format.width,
    height: format.height,
    events: hand.moments
      .filter(({ frame }) => frame >= 0 && frame < shot.frames)
      .map(({ at, ...moment }) => {
        const [x, y] = scaled(at);
        return { ...moment, at: { x, y } };
      })
      .sort((a, b) => a.frame - b.frame),
    tracks: {
      pointer: Array.from({ length: shot.frames }, (_, frame) => {
        const at = shot.pointer === false ? null : hand.at(frame);
        return at && scaled(at);
      }),
    },
  };
}

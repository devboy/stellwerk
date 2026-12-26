import { PerspectiveCamera, type Vector3 } from 'three';
import { focusFor, rangeSeen, steadyRange } from '../darkroom/depthOfField.ts';
import { mount, type Lens, type Stand } from '../darkroom/lens.ts';
import { aspectOf, type Size } from '../studio/formats.ts';
import type { PhotoSet } from '../studio/set.ts';
import type { Of } from '../studio/subjects.ts';
import { filmOf, type FilmId, type Words } from './films.ts';

/** Everything that decides what a film shows. */
export type FilmChoice = {
  film: FilmId;
  size: Size;
  seconds: number;
  /** Only these cables matter; null for all. */
  among: ReadonlySet<string> | null;
  /** Films of the whole show the desk or the rack at hand. */
  of: Of;
  /** Lets what lies behind and in front of the subject blur. */
  soft: boolean;
};

/** A film on the stage, ready to be shown at any of its seconds, in any order. What is seen live and what is saved come from here. */
export type Screening = {
  /** Puts everything where it is at that second. Returns whether shadows have to be drawn anew. */
  stage(second: number): boolean;
  shot(second: number): { stand: Stand; lens: Lens };
  /** What the film says has to be sharp then. */
  sharp(second: number): readonly Vector3[];
  /** What the film itself writes into the picture; undefined for a film that writes nothing of its own. */
  words(second: number): Words | null | undefined;
  /** Cameras along the whole way, for what has to be loaded before. */
  scouts(): PerspectiveCamera[];
  /** Whether it has left the stage, after which it must not be shown any more. */
  readonly over: boolean;
  leave(): void;
};

const SCOUTS_PER_SECOND = 3;

/** Null if there is nothing to film. */
export function screenFilm(set: PhotoSet, { film, size, seconds, among, soft, of }: FilmChoice): Screening | null {
  const visit = set.enter(),
    aspect = aspectOf(size),
    plan = filmOf(film).plan(visit, { aspect, seconds, among, of });
  if (!plan) {
    visit.leave();
    return null;
  }
  const range = steadyRange(seconds, second => {
    const { stand, focalMm } = plan.view(second);
    return rangeSeen(plan.sharp(second), stand, focalMm, aspect);
  });
  const shot = (second: number) => {
    const { stand, focalMm, widest } = plan.view(second),
      away = stand.eye.distanceTo(stand.target);
    const lens = focusFor(range?.(second) ?? { near: away, far: away }, focalMm, widest, aspect);
    return { stand, lens: soft ? lens : { ...lens, stop: null } };
  };
  return {
    shot,
    sharp: plan.sharp,
    stage: second => !visit.over && plan.stage(second),
    words: second => plan.words?.(second),
    scouts: () =>
      Array.from({ length: Math.ceil(seconds * SCOUTS_PER_SECOND) + 1 }, (_, index) => {
        const { stand, lens } = shot(Math.min(seconds, index / SCOUTS_PER_SECOND)),
          scout = new PerspectiveCamera();
        mount(scout, stand, lens, aspect);
        return scout;
      }),
    get over() {
      return visit.over;
    },
    leave: visit.leave,
  };
}

import { seeded } from '../chance.ts';
import type { SceneEventKind } from '../capture/scene.ts';
import type { Gesture, Happening, Place } from '../shot.ts';
import { pathOf, type Bounds, type Path, type Point } from './path.ts';

export type Press = { frame: number; does: 'down' | 'up' } | { frame: number; does: 'key'; key: string };
export type Moment = { frame: number; kind: SceneEventKind; at: Point; key?: string };

/**
 * Everything the hand of a shot does, worked out before it begins: the one source for what the app is given and for what
 * the pointer layer draws.
 */
export type Hand = {
  /** Where the pointer is to be seen, or null where there is none: before it has come and once it has left. */
  at(frame: number): Point | null;
  /** Where the mouse is, which after the pointer has left can still be put somewhere the app names nothing. */
  mouse(frame: number): Point | null;
  /** What is pressed and let go, in order. */
  presses: readonly Press[];
  /** What happens where, in order. */
  moments: readonly Moment[];
};

type Surroundings = {
  /** Where a place is in the picture at a frame. */
  aim(place: Place, frame: number): Point;
  bounds: Bounds;
  seed: string | number;
};

/** How long a button stays down in a click. */
const CLICK_FRAMES = 5;
const WIDTH_PX = 28;

const starts = (gesture: Gesture) => ('at' in gesture ? gesture.at : gesture.arrive);

export function planHand(gestures: readonly Gesture[], { aim, bounds, seed }: Surroundings): Hand {
  const chance = seeded(seed),
    ordered = [...gestures].sort((a, b) => starts(a) - starts(b)),
    paths: Path[] = [],
    presses: Press[] = [],
    moments: Moment[] = [],
    middle = { x: bounds.width / 2, y: bounds.height / 2 };
  let at: Point | null = null,
    free = -Infinity,
    /** A hand with something in it moves a little heavier. */
    carrying = false,
    appears = Infinity,
    leaves = Infinity;

  const press = (frame: number, does: 'down' | 'up') => {
    presses.push({ frame, does });
    moments.push({ frame, kind: does, at: at! });
  };
  const happen = (frame: number, means: Happening | undefined, more: Partial<Moment> = {}) => {
    if (!means) return;
    moments.push({ frame, kind: means, at: at ?? middle, ...more });
    if (means !== 'view') carrying = means === 'take';
  };
  const rest = (frame: number, point: Point): Path => ({ start: frame, end: frame, at: () => point });
  const move = (place: Place, arrive: number, width: number, aimedAt: number) => {
    const to = aim(place, aimedAt),
      path = pathOf({ from: at!, to, arrive, width, carrying }, bounds, chance, free);
    paths.push(path);
    at = path.at(arrive);
    free = arrive;
  };

  /** What the gesture means has happened, or will once what it sent off has arrived. */
  const meant = (
    gesture: { at: number; means?: Happening; lands?: { at: number; on: Place } },
    more?: Partial<Moment>,
  ) => {
    const { at: frame, means, lands } = gesture;
    if (!lands) return happen(frame, means, more);
    // What it carried is out of the hand at once, and is there when it has arrived.
    if (means) moments.push({ frame: lands.at, kind: means, at: aim(lands.on, lands.at) });
    carrying = false;
  };

  ordered.forEach((gesture, index) => {
    if (gesture.does === 'key') {
      presses.push({ frame: gesture.at, does: 'key', key: gesture.key });
      if (!gesture.unheard) moments.push({ frame: gesture.at, kind: 'key', at: at ?? middle, key: gesture.key });
      meant(gesture, { key: gesture.key });
      free = Math.max(free, gesture.at);
      return;
    }
    if (gesture.does === 'jump') {
      appears = Math.min(appears, gesture.at);
      free = gesture.at;
      at = aim(gesture.to, gesture.at);
      paths.push(rest(gesture.at, at));
      return;
    }
    if (!at) throw new Error(`the pointer has to be somewhere before it can ${gesture.does}`);
    if (gesture.does === 'reach') {
      // Where a button or key follows, the hand goes where the thing will be by then.
      const next = ordered[index + 1],
        used = next && (next.does === 'click' || next.does === 'key') ? next.at : gesture.arrive;
      move(gesture.to, gesture.arrive, gesture.width ?? WIDTH_PX, used);
    } else if (gesture.does === 'click') {
      const down = gesture.at - (gesture.held ?? CLICK_FRAMES);
      if (free > down) throw new Error(`the pointer is still on its way when the button goes down at ${down}`);
      press(down, 'down');
      press(gesture.at, 'up');
      meant(gesture);
      free = gesture.at;
    } else leaves = gesture.at;
  });

  const mouse = (frame: number) =>
    frame < appears ? null : (paths.findLast(({ start }) => start <= frame)?.at(frame) ?? null);

  return { at: frame => (frame >= leaves ? null : mouse(frame)), mouse, presses, moments };
}

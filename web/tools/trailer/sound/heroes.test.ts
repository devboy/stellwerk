import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SceneEvent, SceneEventKind } from '../capture/scene.ts';
import { eventsOf } from '../edit/timeline.ts';
import { placed, type FilmShot } from '../film/model.ts';
import { heroesOf } from './heroes.ts';

const happens = (frame: number, kind: SceneEventKind, more: Partial<SceneEvent> = {}) => ({
  frame,
  kind,
  at: { x: 0, y: 0 },
  ...more,
});

/** What is heard of shots of four beats, 112 frames, in which these things happen. */
function heard(shots: readonly Omit<FilmShot, 'beats'>[], ...events: SceneEvent[][]) {
  const film = shots.map(shot => ({ ...shot, beats: 4 })),
    sceneOf = (id: string) => {
      const of = events[film.findIndex(shot => shot.id === id)] ?? [];
      return { fps: 60, frames: 112, width: 1920, height: 1080, events: of, tracks: { pointer: [] } };
    };
  return heroesOf(eventsOf(placed(film), sceneOf), film).map(cue => `${cue.sound}@${cue.frame}`);
}

const click = (down: number, up: number) => [happens(down, 'down'), happens(up, 'up')];
const tick = { id: 'one', hero: { sound: 'tick' as const } };

test('each shot keeps the first of its hero’s kind and nothing else, on the frames of the film', () => {
  assert.deepEqual(
    heard(
      [{ id: 'one' }, { id: 'two', hero: { sound: 'place' } }],
      [happens(10, 'place')],
      [happens(10, 'place'), happens(20, 'place'), happens(30, 'plug')],
    ),
    ['place@122'],
  );
});

test('a tick is heard as the click that is the event of its shot is let go', () => {
  // The first click seats a plug, which is heard by itself; the second does nothing that sounds.
  assert.deepEqual(heard([tick], [...click(30, 35), happens(46, 'plug'), ...click(90, 95)]), ['tick@95']);
});

test('a click that takes effect on the cut, or whose sound comes over it, is not ticked', () => {
  assert.throws(() => heard([tick], click(108, 111)), /nothing in it makes one/);
  assert.throws(() => heard([tick, { id: 'two' }], click(100, 108), [happens(0, 'place')]), /nothing in it makes one/);
});

test('presses in quick succession are one action, of which only the last is heard', () => {
  assert.deepEqual(heard([tick], [...click(10, 15), ...click(20, 25), ...click(60, 65)]), ['tick@25']);
});

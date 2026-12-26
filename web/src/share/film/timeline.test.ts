import assert from 'node:assert/strict';
import test from 'node:test';
import { createTransport, secondsOf } from './timeline.ts';

const at = (transport: ReturnType<typeof createTransport>) => secondsOf(transport.get());
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('the clock moves the film and a late frame skips ahead', () => {
  const film = createTransport();
  film.load(10, true);
  film.tick(1000);
  film.tick(1016);
  near(at(film).at, 0.016);
  film.tick(3016);
  near(at(film).at, 2.016);
});

test('it loops between the markers only', () => {
  const film = createTransport();
  film.load(10, true);
  film.mark('start', 2);
  film.mark('end', 5);
  film.tick(0);
  film.tick(100);
  near(at(film).at, 2.1);
  film.tick(3600);
  near(at(film).at, 2.6);
  near(at(film).kept, 3);
});

test('the markers stay a second apart and go back on their own', () => {
  const film = createTransport();
  film.load(10, false);
  film.mark('end', 4);
  film.mark('start', 9);
  near(at(film).start, 3);
  film.mark('end', 0);
  near(at(film).end, 4);
  film.unmark('start');
  near(at(film).start, 0);
  film.unmark('end');
  near(at(film).end, 10);
});

test('another length keeps the pictures of the markers and at least a second', () => {
  const film = createTransport();
  film.load(20, false);
  film.seek(10);
  film.mark('start', 10);
  film.mark('end', 11);
  film.setLength(5);
  near(at(film).at, 2.5);
  near(at(film).start, 2.5);
  near(at(film).kept, 1);
});

test('it stands while held or paused, and a step pauses', () => {
  const film = createTransport();
  film.load(10, true);
  film.tick(0);
  film.hold(true);
  film.tick(2000);
  near(at(film).at, 0);
  film.hold(false);
  film.tick(5000);
  film.tick(5500);
  near(at(film).at, 0.5);
  film.step(-0.1);
  film.tick(9000);
  near(at(film).at, 0.4);
  assert.equal(film.get().playing, false);
});

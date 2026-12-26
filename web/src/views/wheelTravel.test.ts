import assert from 'node:assert/strict';
import test from 'node:test';
import { wheelTravel } from './wheelTravel.ts';

/** As Firefox behaves for a mouse that scrolls in lines: asking for a distance before the mode turns it into pixels. */
function firefoxWheel(lines: number) {
  let inLines: boolean | undefined;
  return {
    get deltaMode() {
      return (inLines ??= true) ? 1 : 0;
    },
    get deltaX() {
      inLines ??= false;
      return 0;
    },
    get deltaY() {
      return (inLines ??= false) ? lines : lines * 16;
    },
  };
}

test('one notch of a mouse that scrolls in lines counts in lines in Firefox', () => {
  assert.deepEqual(wheelTravel(firefoxWheel(3), 40), { x: 0, y: 120 });
});

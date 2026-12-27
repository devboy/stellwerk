import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFrame, type Due, type FrameParts } from './frame.ts';

/** Stands for any part of the picture: whatever is asked of it, it answers with itself. */
const anything: any = new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : anything),
  apply: () => anything,
});

test('the room is mirrored only while no view has things elsewhere and lights them its own way', () => {
  Object.assign(globalThis, { window: anything, performance: { now: () => 0 } });
  let taken = false,
    mirrored = 0;
  /** `anything`, but for what is given. */
  const but = (own: object) =>
    new Proxy(own as Record<string, unknown>, { get: (o, key: string) => o[key] ?? anything });
  const parts = but({
    props: () => ({ resizingCase: null }),
    views: but({ takesOver: () => taken }),
    room: but({ updateReflections: () => (mirrored += 1) }),
  }) as unknown as FrameParts;
  const frame = createFrame(parts, {} as Due);
  frame.draw();
  taken = true;
  frame.draw();
  taken = false;
  frame.draw();
  assert.equal(mirrored, 2);
});

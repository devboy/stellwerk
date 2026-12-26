import assert from 'node:assert/strict';
import test from 'node:test';
import { CameraStore } from './cameraStore.ts';

test('a flight goes on when the canvas is measured in the middle of it', () => {
  const frames = new Map<number, FrameRequestCallback>(),
    before = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] as const;
  let serial = 0;
  globalThis.requestAnimationFrame = run => {
    frames.set(++serial, run);
    return serial;
  };
  globalThis.cancelAnimationFrame = id => {
    frames.delete(id);
  };
  const store = new CameraStore();
  try {
    store.setStage({ content: { x: 0, y: 0, width: 800, height: 600 }, view: { width: 1600, height: 1000 } });
    store.flyTo({ x: -100, y: -50, scale: 3 }, true);
    const end = store.destination;
    store.flush();
    for (let now = performance.now(); frames.size; now += 100) {
      const due = [...frames.values()];
      frames.clear();
      due.forEach(run => run(now));
    }
    assert.deepEqual(store.camera, end);
  } finally {
    store.dispose();
    [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = before;
  }
});

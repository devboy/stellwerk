import assert from 'node:assert/strict';
import test from 'node:test';
import { createCaptureSchedule } from './captureSchedule.ts';
import { followSetting, type Setting } from './setting.ts';
import { planWorkspace, type Bounds3 } from './workspaceLayout.ts';

const box = (x: number, width: number, height: number): Bounds3 => ({
  min: { x, y: 0, z: 0 },
  max: { x: x + width, y: height, z: 400 },
});
/** What is shown: a first thing, what else stands on its desk, and whether its lamp was taken off. */
const settingFor = (first: Bounds3, others: Bounds3[] = [], lampOff = false): Setting => ({
  layout: planWorkspace(first, undefined, others, lampOff ? { lamp: 'off' } : {}),
  lit: { own: first, added: others[0] ?? null, middle: { x: 0, y: 0, z: 0 } } as unknown as Setting['lit'],
});
const desk = settingFor(box(0, 690, 570), [box(900, 340, 60), box(1300, 200, 60)], true),
  rack = settingFor(box(0, 560, 520));

/** Surroundings as the room keeps them, with how they stand now and every capture of their reflections. */
function surroundings() {
  let stand: Setting | undefined;
  const captured: string[] = [],
    captures = createCaptureSchedule(
      () => Promise.resolve(),
      () => {},
    ),
    setting = followSetting(next => (stand = next));
  return {
    captured,
    open: (next: Setting, name: string) => setting.to(next, name),
    /** A second of pictures. */
    async rest() {
      for (let frame = 0; frame < 60; frame += 1) {
        setting.step(1 / 60, true);
        const room = setting.atRest();
        if (room !== null && captures.due(room)) captured.push(JSON.stringify([room, stand]));
        await Promise.resolve();
      }
      return stand;
    },
  };
}

test('desk, rack and desk again: each stands as it would had it been opened first', async () => {
  const switched = surroundings();
  for (const [name, setting] of [
    ['desk', desk],
    ['rack', rack],
    ['copy of the desk', desk],
  ] as const) {
    const fresh = surroundings();
    fresh.open(setting, name);
    switched.open(setting, name);
    assert.deepEqual(await switched.rest(), setting);
    assert.deepEqual(await fresh.rest(), setting);
    assert.equal(switched.captured.at(-1), fresh.captured.at(-1), `${name} is reflected as it stands`);
  }
  assert.equal(switched.captured.length, 3, 'once each');
});

test('what is open glides, and is reflected once it has arrived', async () => {
  const { open, rest, captured } = surroundings();
  open(rack, 'rack');
  await rest();
  const wider = settingFor(box(0, 1400, 520));
  open(wider, 'rack');
  for (let second = 0; second < 5; second += 1) await rest();
  assert.deepEqual(await rest(), wider);
  assert.equal(captured.length, 2);
});

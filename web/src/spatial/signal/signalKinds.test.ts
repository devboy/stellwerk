import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS, lightOf, shadeAt, TEMPO, type SignalKind } from './signalKinds.ts';

const ALL = Object.keys(KINDS) as SignalKind[];
/** The places along a cable where the light of a kind comes on, after some time. */
function fronts(kind: SignalKind, seconds: number, length = 1200): number[] {
  const on = (place: number) => shadeAt(KINDS[kind], place, seconds).light > 0.3,
    found: number[] = [];
  // A block's front is where it ends on the way to the jack.
  for (let place = 0; place < length; place += 0.25) if (on(place) && !on(place + 0.25)) found.push(place + 0.25);
  return found;
}
const offGrid = (place: number) => Math.abs(place - Math.round(place / TEMPO.stepMm) * TEMPO.stepMm);

test('clock sparks are equally far apart, on every cable at the same places', () => {
  const sparks = fronts('clock', 3.1);
  assert.ok(sparks.length > 10);
  for (let index = 1; index < sparks.length; index += 1)
    assert.ok(Math.abs(sparks[index]! - sparks[index - 1]! - TEMPO.stepMm) <= 0.5);
});

test('gates and triggers move with the clock and start on its grid, with darkness between them', () => {
  for (const kind of ['gate', 'trigger'] as const) {
    assert.equal(KINDS[kind].speedMm, KINDS.clock.speedMm);
    // Whenever a clock spark stands on the grid, the front of every block does.
    for (const seconds of [0, 1, 4, 3601].map(ticks => (ticks * TEMPO.stepMm) / TEMPO.speedMm))
      for (const front of fronts(kind, seconds))
        assert.ok(offGrid(front) <= 0.5, `${kind} starts at ${front} after ${seconds} s`);
    const lights = Array.from({ length: KINDS[kind].periodMm }, (_, place) => shadeAt(KINDS[kind], place, 0).light);
    assert.ok(
      lights.every(light => light < 0.05 || light > 0.5),
      `${kind} has soft edges`,
    );
  }
  const lit = (kind: SignalKind) =>
    Array.from({ length: KINDS[kind].periodMm }, (_, place) => shadeAt(KINDS[kind], place, 0).light > 0.5).filter(
      Boolean,
    ).length;
  assert.ok(lit('trigger') < lit('gate') / 2);
});

test('CV changes without edges and with little contrast, audio is a fine line that trembles', () => {
  for (let place = 0; place < 600; place += 1) {
    const { light, sway } = shadeAt(KINDS.control, place, 0);
    assert.ok(Math.abs(shadeAt(KINDS.control, place + 1, 0).light - light) < 0.01 && light < 0.5 && sway === 0);
  }
  const across = Array.from({ length: 200 }, (_, place) => shadeAt(KINDS.audio, place, 0).sway);
  assert.ok(
    across.filter((sway, place) => place > 0 && Math.sign(sway) !== Math.sign(across[place - 1]!)).length >= 12,
  );
  assert.ok(KINDS.audio.lineMm < KINDS.control.lineMm / 2);
});

test('a pattern goes on without a jump where its time wraps, also after hours', () => {
  for (const kind of ALL) {
    const { periodMm, speedMm } = KINDS[kind],
      wraps = periodMm / speedMm;
    for (const rounds of [1, 2, 7000])
      for (let place = 3; place < periodMm; place += 7.3) {
        const before = shadeAt(KINDS[kind], place, rounds * wraps - 1e-6),
          after = shadeAt(KINDS[kind], place, rounds * wraps + 1e-6);
        // A hard edge may pass the place at that very moment; nothing else may change.
        if (kind !== 'gate' && kind !== 'trigger' && kind !== 'clock' && kind !== 'midi')
          assert.ok(
            Math.abs(before.light - after.light) < 1e-3 && Math.abs(before.sway - after.sway) < 1e-3,
            `${kind} jumps at ${place}`,
          );
        const later = shadeAt(KINDS[kind], place + 0.01, rounds * wraps + 0.3),
          first = shadeAt(KINDS[kind], place + 0.01, 0.3);
        assert.ok(
          Math.abs(later.light - first.light) < 1e-3 && Math.abs(later.sway - first.sway) < 1e-3,
          `${kind} drifts at ${place}`,
        );
      }
  }
});

test('a dark cable is lit in a lighter shade of its colour, a light one in its own', () => {
  assert.equal(lightOf('#83bbff').getHexString(), '83bbff');
  const [navy, black] = ['#24305a', '#000000'].map(color => lightOf(color));
  assert.ok(navy!.b > navy!.r && navy!.g > 0.1);
  assert.ok(black!.r > 0.2);
});

test('a jack flashes when a block arrives and fades afterwards', () => {
  const { arrival } = KINDS.gate,
    front = 3 * TEMPO.stepMm;
  assert.ok(arrival(front) > 0.99);
  // As time goes on the pattern at the jack is one further back.
  assert.ok(arrival(front - 20) < 0.5 && arrival(front - 20) > arrival(front - 40));
});

test('MIDI zigzags in short dashes, unlike every other kind, and leaves the clock its grid', () => {
  const sways = Array.from({ length: KINDS.midi.periodMm }, (_, place) => shadeAt(KINDS.midi, place, 0));
  const lit = sways.filter(({ light }) => light > 0.5);
  assert.ok(lit.some(({ sway }) => sway > 0) && lit.some(({ sway }) => sway < 0));
  assert.ok(lit.length < sways.length / 2);
  assert.ok(KINDS.midi.speedMm > KINDS.clock.speedMm);
  assert.equal(KINDS.midi.group, 'midi');
});

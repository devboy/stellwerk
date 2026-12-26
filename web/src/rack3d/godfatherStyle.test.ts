import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition } from '../generated/contracts';
import { libraryModule } from '../model/testLibrary.ts';
import { getGodfatherStyle } from './godfatherStyle.ts';

const definition = (id: string): Definition =>
  ({
    id,
    controls: [
      { id: 'ch1Level', label: 'CH 1 level', xMm: 34.7, yMm: 24, kind: 'encoder' },
      { id: 'ch2Level', label: 'CH 2 level', xMm: 34.7, yMm: 50.5, kind: 'encoder' },
      { id: 'ch1Trigger', label: 'CH 1 trigger', xMm: 15, yMm: 24, kind: 'button' },
    ],
  }) as Definition;

test('no lettering lies under a knob, button or jack', () => {
  const panel = libraryModule('enjoy-electronics/the-godfather');
  const style = getGodfatherStyle(panel)!;
  const hardware = [
    ...panel.controls.map(item => ({ ...item, radius: (item.diameterMm ?? 9) / 2 })),
    ...panel.ports.map(item => ({ ...item, radius: 3.9 })),
  ];
  assert.equal(style.groupMarkings.length, 4);
  for (const mark of [...style.groupMarkings, ...style.fieldMarkings]) {
    const size = mark.sizeMm!,
      right = mark.xMm + mark.text.length * size * 0.72,
      top = mark.yMm - size * 0.75;
    for (const { label, xMm, yMm, radius } of hardware) {
      const dx = Math.max(mark.xMm - xMm, 0, xMm - right),
        dy = Math.max(top - yMm, 0, yMm - mark.yMm);
      assert.ok(Math.hypot(dx, dy) >= radius, `${mark.text} is covered by ${label}`);
    }
  }
});

test('does not specialize other catalog modules', () => {
  assert.equal(getGodfatherStyle(definition('mutable-instruments/ripples')), undefined);
});

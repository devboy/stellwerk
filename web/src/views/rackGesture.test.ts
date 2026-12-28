import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beginPress,
  createClickCounter,
  cursorOver,
  jackToDropOn,
  letGo,
  meaningOfPress,
  performClick,
  pullFrom,
  type PressInput,
  type RackHandlers,
  type RackTarget,
} from './rackGesture.ts';

const panel = { on: 'panel', instanceId: 'm' } as const,
  jack = { on: 'jack', instanceId: 'm', id: 'out' } as const,
  knob = { on: 'control', instanceId: 'm', id: 'cutoff' } as const;
const plug = { on: 'plug', cableId: 'c', side: 'to', endpoint: { instanceId: 'm', portId: 'out' } } as const,
  cable = { on: 'cable', cableId: 'c' } as const,
  holder = { on: 'holder', color: '#fff', lead: 'clip' } as const;
const targets: RackTarget[] = [panel, jack, knob, { on: 'nothing' }, plug, cable, holder];
const clicks = (input: Omit<PressInput, 'target'>) => targets.map(target => meaningOfPress({ target, ...input }).click);

test('a drag takes nothing along but a plug or a cable from the holder, and that only where plugs may be pulled', () => {
  for (const target of targets)
    for (const hand of ['empty', 'cable', 'modules'] as const)
      for (const shift of [false, true])
        for (const secondary of [false, true]) {
          const { drag } = meaningOfPress({ target, hand, shift, secondary });
          assert.equal(drag, secondary ? 'pan' : shift && hand === 'empty' ? 'box' : 'camera');
          const pulling = meaningOfPress({ target, hand, shift, secondary, pulls: true }).drag;
          assert.equal(
            pulling,
            (target === plug || target === holder) && hand === 'empty' && !shift && !secondary ? 'pull' : drag,
          );
        }
});

test('with an empty hand clicks only select, apart from the holder', () => {
  assert.deepEqual(clicks({ hand: 'empty' }), [
    'select',
    'select-part',
    'select-part',
    'clear',
    'select-cable',
    'select-cable',
    'take-loose',
  ]);
  assert.deepEqual(clicks({ hand: 'empty', shift: true }), [
    'extend',
    'extend',
    'extend',
    null,
    'extend-cable',
    'extend-cable',
    'take-loose',
  ]);
});

test('a cable in hand goes into jacks and back to the holder, and a miss keeps it', () => {
  assert.deepEqual(clicks({ hand: 'cable' }), [
    'miss-jack',
    'plug-in',
    'miss-jack',
    'miss-jack',
    'plug-in',
    'miss-jack',
    'put-back',
  ]);
});

test('modules in hand are put down by any click, but not by the other buttons or with Space', () => {
  assert.deepEqual(clicks({ hand: 'thing' }), clicks({ hand: 'modules' }));
  assert.ok(clicks({ hand: 'modules' }).every(click => click === 'put-down'));
  assert.ok(clicks({ hand: 'modules', secondary: true }).every(click => click === null));
  assert.ok(clicks({ hand: 'modules', panning: true }).every(click => click === null));
});

test('the cursor announces a jack only while a cable is in the hand', () => {
  assert.equal(cursorOver(jack, 'cable'), 'crosshair');
  assert.equal(cursorOver(jack, 'empty'), 'pointer');
  assert.equal(cursorOver(panel, 'cable'), 'default');
});

test('a click is short and stays in place', () => {
  const start = { x: 100, y: 100 },
    press = () => beginPress(start, 1000);
  assert.equal(press().isClick({ x: 103, y: 103 }, 1200), true);
  assert.equal(press().isClick({ x: 105, y: 100 }, 1200), false, 'moved 5 px');
  assert.equal(press().isClick(start, 1500), false, 'held for half a second');
  const roundTrip = press();
  assert.equal(roundTrip.move({ x: 140, y: 100 }), true);
  assert.equal(roundTrip.isClick(start, 1100), false, 'a drag stays a drag back at its start');
});

test('a second click counts only if the hand was empty at both', () => {
  const at = { x: 10, y: 10 },
    twice = (first: 'empty' | 'modules', second: 'empty' | 'modules', later = 200) => {
      const count = createClickCounter();
      count(at, 0, first);
      return count(at, later, second);
    };
  assert.equal(twice('empty', 'empty'), 'second');
  assert.equal(twice('modules', 'empty'), 'ignored', 'the first click put the module down');
  assert.equal(twice('empty', 'modules'), 'ignored');
  assert.equal(twice('empty', 'empty', 600), 'first', 'too late');
});

test('after taking something by its grip, a click places it only once the pointer has left the grip', () => {
  const at = { x: 10, y: 10 },
    count = createClickCounter();
  count.took(at);
  assert.equal(count(at, 100, 'cable'), 'ignored');
  assert.equal(count({ x: 13, y: 10 }, 2000, 'cable'), 'ignored', 'however slow the second click is');
  count.moved({ x: 40, y: 10 });
  assert.equal(count(at, 4000, 'cable'), 'first', 'went away and came back');
});

test('a dragged plug goes into a jack or onto the plug in it, away from where it was, and back otherwise', () => {
  assert.deepEqual(jackToDropOn(jack, true), { instanceId: 'm', portId: 'out' });
  assert.deepEqual(jackToDropOn(plug, true), { instanceId: 'm', portId: 'out' });
  assert.equal(jackToDropOn(jack, false), null);
  for (const target of targets) if (target !== jack && target !== plug) assert.equal(jackToDropOn(target, true), null);
});

test('a cable dragged off the holder goes into the jack it is let go on, and back otherwise; a slip counts as a click', () => {
  const calls: string[] = [],
    handlers = {
      onDropPlug: (at: unknown) => {
        calls.push(`drop ${JSON.stringify(at)}`);
      },
      onTakeLoose: (color: string) => {
        calls.push(`take ${color}`);
      },
      onPullPlug: () => {
        calls.push('pull');
      },
    };
  pullFrom(handlers, holder);
  letGo(handlers, holder, holder, false);
  letGo(handlers, holder, panel, true);
  letGo(handlers, holder, jack, true);
  letGo(handlers, plug, plug, false);
  assert.deepEqual(calls, ['take #fff', 'drop null', 'drop {"instanceId":"m","portId":"out"}', 'drop null']);
});

test('a dragged cable let go on a jack of a device is plugged in there by the desk', () => {
  const calls: unknown[] = [],
    handlers = {
      onDropPlug: () => calls.push('drop'),
      onTakeLoose: () => {},
      onPullPlug: () => {},
      onDeskClick: (at: unknown) => calls.push(at),
    };
  const device = { on: 'jack', thing: 'octa', id: 'inputA' } as const;
  letGo(handlers, holder, { on: 'desk', at: device }, true);
  assert.deepEqual(calls, [device]);
});

test('a click reaches exactly one handler', () => {
  const calls: string[] = [],
    note =
      (name: string) =>
      (...values: unknown[]) => {
        calls.push([name, ...values.map(value => JSON.stringify(value))].join(' '));
      };
  const handlers: RackHandlers = {
    onSelect: note('select'),
    onSelectPart: note('part'),
    turnOf: () => null,
    onSelectCable: note('cable'),
    onClear: note('clear'),
    onTakeLoose: note('loose'),
    onPlugIn: note('plug'),
    onDropPlug: note('drop'),
    onMissedJack: note('miss'),
    onPutBack: note('back'),
    onPutDown: note('down'),
  };
  performClick(handlers, 'plug-in', plug, true);
  performClick(handlers, 'select-part', knob);
  performClick(handlers, 'extend-cable', plug);
  performClick(handlers, 'take-loose', holder);
  performClick(handlers, 'put-down', cable);
  performClick(handlers, null, panel);
  assert.deepEqual(calls, [
    'plug {"instanceId":"m","portId":"out"} true',
    'part {"on":"control","instanceId":"m","id":"cutoff"}',
    'cable "c" true',
    'loose "#fff" "clip"',
    'down',
  ]);
});

test('a pulled plug can reach a jack right beside its own once it was clearly pulled, but not where the drag began', () => {
  const press = beginPress({ x: 100, y: 100 }, 0),
    away = (x: number) => {
      press.move({ x, y: 100 });
      return press.pulledAway({ x, y: 100 });
    };
  assert.deepEqual([away(109), away(117), away(109), away(102)], [false, true, true, false]);
});

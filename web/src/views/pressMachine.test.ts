import assert from 'node:assert/strict';
import test from 'node:test';
import { createPressMachine, type PointerSample, type PressHandlers, type PressMachine } from './pressMachine.ts';
import type { HandFull, RackTarget } from './rackGesture.ts';

const nothing = { on: 'nothing' } as const,
  panel = { on: 'panel', instanceId: 'm' } as const,
  jack = { on: 'jack', instanceId: 'm', id: 'out' } as const;
const plug = { on: 'plug', cableId: 'c', side: 'to', endpoint: { instanceId: 'm', portId: 'in' } } as const;

/** A view in which what lies where is told by the x of a place, and which writes down all that is asked of it. */
function view(options: { hand?: HandFull; loose?: string; at?: Record<number, RackTarget> } = {}) {
  const log: string[] = [];
  const state = {
    hand: options.hand ?? ('empty' as HandFull),
    loose: options.loose ?? null,
    at: { 0: nothing, 100: panel, 200: jack, 300: plug, ...options.at } as Record<number, RackTarget>,
    panning: false,
    pulls: true,
    grabbable: true,
    captured: new Set<number>(),
  };
  const note =
    (name: string) =>
    (...values: unknown[]) => {
      log.push([name, ...values.map(value => JSON.stringify(value))].join(' '));
    };
  const handlers: PressHandlers = {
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
    onFocus: note('focus'),
    onPullPlug: note('pull'),
    onDragInstead: () => note('instead')(),
    onBox: box => {
      log.push(
        box ? `box ${box.left},${box.top} ${box.right},${box.bottom} ${box.ids}${box.done ? ' done' : ''}` : 'box gone',
      );
    },
  };
  const press = createPressMachine({
    hand: () => state.hand,
    looseCable: () => (state.loose === null ? null : { color: state.loose }),
    pullsPlugs: () => state.pulls,
    panning: () => state.panning,
    aim: at => ({ target: state.at[Math.round(at.x / 100) * 100] ?? nothing, grabbable: state.grabbable }),
    handlers: () => handlers,
    grabView: by => {
      note('grab')(by);
      return { move: (dx, dy) => note('move')(dx, dy), restore: note('restore') };
    },
    modulesIn: () => ['m'],
    doubleClickBeside: () => note('beside')(),
    pulled: at => note('pulled')(at.x),
    arrive: at => note('arrive')(at.x),
    pushIn: jack => note('push')(jack.portId),
    capture: id => {
      state.captured.add(id);
    },
    release: id => {
      state.captured.delete(id);
    },
  });
  return { press, state, log, take: () => log.splice(0) };
}

type More = Partial<PointerSample>;
const sample = (x: number, buttons: number, { y = 0, ...more }: More): PointerSample => ({
  x,
  y,
  pointerId: 1,
  time: 0,
  button: 0,
  buttons,
  shiftKey: false,
  isPrimary: true,
  ...more,
});
const down = (press: PressMachine, x: number, more: More = {}) => press.down(sample(x, 1, more));
/** A move as a view hands it on: told at once, then followed. */
const move = (press: PressMachine, x: number, more: More = {}) => {
  const at = sample(x, more.buttons ?? 1, more),
    meant = press.move(at);
  if (meant) press.follow(at);
  return meant;
};
const up = (press: PressMachine, x: number, more: More = {}) => press.up(sample(x, 0, more));
const click = (press: PressMachine, x: number, more: More = {}) => {
  down(press, x, more);
  up(press, x, more);
};

test('a click selects, a second one focuses the module, also on its plug, and beside the rack it goes on from there', () => {
  const { press, take, state } = view();
  click(press, 100);
  assert.deepEqual(take(), ['select "m" false']);
  click(press, 100, { time: 200 });
  assert.deepEqual(take(), ['focus "m"']);
  click(press, 300, { time: 1000 });
  click(press, 300, { time: 1200 });
  assert.deepEqual(take(), ['cable "c" false', 'focus "m"']);
  click(press, 0, { time: 2000 });
  click(press, 0, { time: 2200 });
  assert.deepEqual(take(), ['clear', 'beside']);
  assert.equal(press.phase(), 'idle');
  assert.equal(state.captured.size, 0);
});

test('the second click of a double-click on a grip that the first one showed opens the module and takes nothing', () => {
  const { press, take, state } = view();
  click(press, 100);
  take();
  assert.equal(press.grip(1, { x: 100, y: 0 }, 200), false);
  assert.deepEqual(take(), ['focus "m"']);
  assert.equal(press.phase(), 'idle');
  assert.equal(state.captured.size, 0);
  // Later, or elsewhere, the grip takes as always.
  click(press, 100, { time: 2000 });
  assert.equal(press.grip(1, { x: 100, y: 0 }, 2600), true);
});

test('a second click does nothing if the first one emptied the hand', () => {
  const { press, take, state } = view({ hand: 'modules' });
  click(press, 100);
  state.hand = 'empty';
  click(press, 100, { time: 200 });
  assert.deepEqual(take(), ['down']);
});

test('a long press and a click whose hand changed under it do nothing', () => {
  const { press, take, state } = view();
  down(press, 100);
  up(press, 100, { time: 600 });
  down(press, 100, { shiftKey: true });
  up(press, 100, { time: 600, shiftKey: true });
  down(press, 100, { time: 1000 });
  state.hand = 'cable';
  up(press, 100, { time: 1100 });
  assert.deepEqual(take(), []);
});

test('a drag moves the view from where the button went down, with a word where the module was expected to come along', () => {
  const { press, take } = view();
  down(press, 100);
  move(press, 103);
  assert.deepEqual(take(), [], 'still a click');
  move(press, 120);
  move(press, 150, { y: 5 });
  up(press, 150, { y: 5 });
  assert.deepEqual(take(), ['grab "camera"', 'instead', 'move 20 0', 'move 30 5']);
});

test('other buttons and Space pan, buttons beside the three do nothing', () => {
  const { press, state } = view();
  down(press, 300, { button: 2 });
  move(press, 330);
  assert.equal(press.phase(), 'pan');
  up(press, 330);
  state.panning = true;
  down(press, 300);
  move(press, 330);
  assert.equal(press.phase(), 'pan');
  up(press, 330);
  assert.equal(down(press, 300, { button: 3 }), false);
});

test('Shift drags a box, also from a module, and a Shift-click that misses keeps what is selected', () => {
  const { press, take } = view();
  click(press, 0, { shiftKey: true });
  assert.deepEqual(take(), []);
  down(press, 100, { shiftKey: true });
  move(press, 40, { y: 30, shiftKey: true });
  up(press, 40, { y: 30, shiftKey: true });
  assert.deepEqual(take(), ['box 40,0 100,30 m', 'box 40,0 100,30 m', 'box 40,0 100,30 m done']);
});

test('a plug comes along while it is dragged, goes into the jack it is let go on, and back if it was hardly pulled', () => {
  const { press, take } = view({ at: { 200: jack, 300: plug } });
  down(press, 300);
  move(press, 200);
  up(press, 200);
  assert.deepEqual(take(), [
    'pull "c" "to"',
    'pulled 200',
    'pulled 200',
    'push "out"',
    'drop {"instanceId":"m","portId":"out"}',
  ]);
  down(press, 300);
  move(press, 308);
  assert.equal(press.meansSomething({ x: 308, y: 0 }), false);
  up(press, 308);
  assert.deepEqual(take().slice(-1), ['drop null']);
});

test('a plug that is only near the pointer, or may not be pulled now, stays and the view moves', () => {
  const { press, state } = view();
  state.grabbable = false;
  down(press, 300);
  move(press, 330);
  assert.equal(press.phase(), 'camera');
  up(press, 330);
  state.grabbable = true;
  state.pulls = false;
  down(press, 300);
  move(press, 330);
  assert.equal(press.phase(), 'camera');
});

test('a cable dragged in from the holder goes into the jack it is let go on', () => {
  const { press, take } = view({ hand: 'cable', loose: '#f00' });
  move(press, 100);
  assert.equal(press.phase(), 'pull');
  up(press, 200);
  assert.deepEqual(take(), ['pulled 100', 'pulled 200', 'push "out"', 'drop {"instanceId":"m","portId":"out"}']);
});

test('from a grip a click leaves the thing in the hand, and a drag puts it where it is let go', () => {
  const { press, take, state } = view({ hand: 'modules' });
  press.grip(1, { x: 100, y: 0 }, 5000);
  up(press, 100);
  assert.deepEqual(take(), []);
  press.grip(1, { x: 100, y: 0 }, 5000);
  assert.equal(press.follow({ x: 140, y: 0 }), false, 'what is carried follows as when nothing is pressed');
  move(press, 140);
  up(press, 140);
  assert.deepEqual(take(), ['arrive 140', 'down']);
  state.hand = 'cable';
  press.grip(1, { x: 200, y: 0 }, 5000);
  move(press, 0);
  up(press, 0);
  assert.deepEqual(take(), ['arrive 0'], 'beside the jacks the cable stays in the hand');
});

test('Escape takes back what each press had done, and the pointer drags nothing more until it is let go', () => {
  const states: { name: string; start(press: PressMachine): void; consumed: boolean; undone: string[] }[] = [
    {
      name: 'waiting',
      start: press => {
        down(press, 300);
      },
      consumed: false,
      undone: [],
    },
    {
      name: 'camera',
      start: press => {
        down(press, 100);
        move(press, 130);
      },
      consumed: true,
      undone: ['restore'],
    },
    {
      name: 'pan',
      start: press => {
        down(press, 100, { button: 1 });
        move(press, 130);
      },
      consumed: true,
      undone: ['restore'],
    },
    {
      name: 'box',
      start: press => {
        down(press, 0, { shiftKey: true });
        move(press, 130);
      },
      consumed: true,
      undone: ['box gone'],
    },
    {
      name: 'pull',
      start: press => {
        down(press, 300);
        move(press, 200);
      },
      consumed: true,
      undone: ['drop null'],
    },
  ];
  for (const { name, start, consumed, undone } of states) {
    const { press, take, state } = view();
    start(press);
    take();
    assert.equal(press.escape(), consumed, name);
    assert.deepEqual(take(), undone, name);
    move(press, 250);
    move(press, 0, { y: 80 });
    assert.equal(press.holds(), false, `${name}: it only points`);
    assert.equal(press.escape(), false, `${name}: a second Escape is for the rest of the studio`);
    up(press, 250);
    assert.deepEqual(take(), [], name);
    click(press, 100, { time: 5000 });
    assert.deepEqual(take(), ['select "m" false'], `${name}: the next press works`);
    assert.equal(state.captured.size, 0, name);
  }
});

test('Escape puts back what a grip or the holder gave, and passes where there is no press', () => {
  const { press, take } = view({ hand: 'modules' });
  assert.equal(press.escape(), false);
  press.grip(1, { x: 100, y: 0 }, 5000);
  assert.equal(press.escape(), true);
  assert.deepEqual(take(), ['back']);
  up(press, 200);
  assert.deepEqual(take(), []);

  const holder = view({ hand: 'cable', loose: '#f00' });
  move(holder.press, 100);
  holder.take();
  assert.equal(holder.press.escape(), true);
  move(holder.press, 200);
  up(holder.press, 200);
  assert.deepEqual(holder.take(), ['drop null'], 'the cable is not brought in again by the same drag');
});

test('a release that was never heard of ends the spent pointer with its next move', () => {
  const { press, take } = view();
  down(press, 100);
  move(press, 130);
  press.escape();
  take();
  move(press, 140, { buttons: 0 });
  click(press, 100, { time: 5000 });
  assert.deepEqual(take(), ['select "m" false']);
});

test('a second pointer changes nothing about the press of the first', () => {
  const { press, take } = view();
  down(press, 300);
  move(press, 200);
  take();
  const second = { pointerId: 2, isPrimary: false };
  assert.equal(down(press, 100, second), false);
  assert.equal(move(press, 0, second), false);
  assert.equal(up(press, 0, second), false);
  press.releasedElsewhere(2);
  press.cancel(2);
  press.lostCapture(2, 0);
  assert.deepEqual(take(), []);
  up(press, 200);
  assert.deepEqual(take().slice(-1), ['drop {"instanceId":"m","portId":"out"}']);
  assert.equal(down(press, 100, second), false, 'only the primary pointer presses');
});

test('losing the window in a drag sends a plug back; a view or a box goes on until the button is seen to be up', () => {
  const pulling = view();
  down(pulling.press, 300);
  move(pulling.press, 200);
  pulling.take();
  pulling.press.windowLeft();
  move(pulling.press, 250);
  up(pulling.press, 200);
  assert.deepEqual(pulling.take(), ['drop null']);

  const boxing = view();
  down(boxing.press, 0, { shiftKey: true });
  move(boxing.press, 50);
  boxing.take();
  boxing.press.windowLeft();
  assert.equal(boxing.press.phase(), 'box');
  move(boxing.press, 60, { buttons: 0 });
  assert.deepEqual(boxing.take(), ['box gone']);
  assert.equal(boxing.press.phase(), 'idle');
});

test('a pointer that is called off, taken away or let go elsewhere sends a plug back', () => {
  const lose: [string, (press: PressMachine) => void][] = [
    ['cancelled', press => press.cancel(1)],
    ['capture taken', press => press.lostCapture(1, 1)],
    ['button up', press => press.lostCapture(1, 0)],
    ['elsewhere', press => press.releasedElsewhere(1)],
  ];
  for (const [name, away] of lose) {
    const { press, take, state } = view();
    down(press, 300);
    move(press, 200);
    take();
    away(press);
    assert.deepEqual(take(), ['drop null'], name);
    assert.equal(press.phase(), 'idle', name);
    assert.equal(state.captured.size, 0, name);
  }
  const { press } = view();
  down(press, 100);
  move(press, 130);
  press.lostCapture(1, 1);
  assert.equal(press.phase(), 'camera', 'a capture that is taken away leaves a drag of the view going');
});

test('a click where a cable was just started by the keys or a tap does not put it back', () => {
  const { press, take, state } = view();
  move(press, 200, { buttons: 0 });
  state.hand = 'cable';
  press.cableChanged('new');
  click(press, 200);
  assert.deepEqual(take(), []);
  move(press, 100, { buttons: 0 });
  move(press, 200, { buttons: 0 });
  click(press, 200, { time: 5000 });
  assert.deepEqual(take(), ['push "out"', 'plug {"instanceId":"m","portId":"out"} false']);
});

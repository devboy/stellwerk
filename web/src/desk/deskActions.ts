import type { Gear } from '../generated/contracts.ts';
import { gearWords } from '../model/desk/gearWords.ts';
import type { Action } from '../workbench/api.ts';
import { colorKey, colorName, PALETTE } from '../model/cableColor.ts';
import { ADD_TO_DESK } from './words.ts';

/** What the desk can do right now, as far as it has to do with what is chosen or in the hand. */
export type DeskDoings = {
  /** The hand holds nothing: no thing, no module, no cable. */
  empty: boolean;
  /** Nothing is chosen, looked at closely or in the way, so the way to more things is offered. */
  quiet: boolean;
  /** Things and their jacks can be gone to by keys: with nothing in the hand, or a cable. */
  roams: boolean;
  /** Set once there is more than the rack. */
  shown: boolean;
  choose: { open(): void; gear: readonly Gear[]; put(id: string): void };
  /** The chosen thing; without `takeAway` it has to stay. */
  thing: { name: string; take(): void; takeAway: (() => void) | null } | null;
  /** Looks closely at the chosen device, and steps back from the one looked at. */
  look: { at: (() => void) | null; leave: (() => void) | null };
  /** To the next jack of the chosen device or of the speakers. */
  nextJack: (() => void) | null;
  inHand: {
    nudge(x: number, z: number): void;
    turn(steps: number): void;
    put(): void;
    takeAway: (() => void) | null;
  } | null;
  cable: {
    /** Takes a new cable from the chosen jack. */ take: (() => void) | null;
    /** Plugs the cable in hand into the chosen jack. */ plug: (() => void) | null;
    /** The chosen cable of the desk, or the one that is out. */
    remove: (() => void) | null;
    color: ((color: string) => void) | null;
    note: (() => void) | null;
  };
  control: { turn(notches: number): void; forget: (() => void) | null } | null;
  /** Null while this rack has to stay. */
  takeRackAway: (() => void) | null;
  /** Takes the cable holder in hand; `pointed` while the pointer is on it. */
  holder: { pointed(): boolean; take(): void };
  /** The other racks of the desk and its gear, to be gone to by name. */
  places: readonly { id: string; name: string; go(): void }[];
  nextThing: (() => void) | null;
  /** Frames the rack, and the next time the whole desk. */
  frame(): void;
};

const ARROWS = [
  ['left', -1, 0],
  ['right', 1, 0],
  ['up', 0, -1],
  ['down', 0, 1],
] as const;

export function deskActions(d: DeskDoings): Action[] {
  const { thing, inHand, cable, control, choose } = d;
  const actions: Action[] = [
    {
      id: 'desk.put.open',
      title: `${ADD_TO_DESK}…`,
      words: 'gear device mixer sampler drum machine synth octa rack case desk put',
      group: 'Studio',
      keys: ['shift+a'],
      when: () => d.empty,
      run: choose.open,
      // The bar at the top has its own +, so this is the first to give way when the line is full.
      hint: d.quiet ? { label: ADD_TO_DESK, rank: 10 } : undefined,
    },
    ...d.places.map(({ id, name, go }): Action => ({
      id: `desk.go.${id}`,
      title: `Go to ${name}`,
      words: 'rack gear device switch desk find',
      group: 'Look around',
      when: () => d.empty,
      run: go,
    })),
    ...choose.gear.map((device): Action => ({
      id: `desk.put.${device.id}`,
      title: `Add the ${device.model}`,
      words: `${gearWords(device)} gear desk`,
      group: 'Studio',
      when: () => d.empty,
      run: () => choose.put(device.id),
    })),
  ];
  // A click on the holder takes a cable, so it is moved by the key alone.
  actions.push({
    id: 'desk.holder.take',
    title: 'Move the cable holder',
    words: 'take grab',
    group: 'Studio',
    keys: ['g'],
    when: () => d.empty && d.holder.pointed(),
    run: d.holder.take,
  });
  if (d.look.leave)
    actions.push({
      id: 'desk.look.leave',
      title: 'Step back from the device',
      group: 'Look around',
      keys: ['f'],
      run: d.look.leave,
      hint: { label: 'Step back', rank: 2 },
    });
  else if (d.look.at)
    actions.push({
      id: 'desk.look',
      title: 'Look closely at the device',
      words: 'focus zoom inspect knobs',
      group: 'Look around',
      keys: ['f'],
      run: d.look.at,
      hint: { label: 'Look closer', rank: 3 },
    });
  if (d.shown && d.takeRackAway)
    actions.push({
      id: 'desk.rack.takeoff',
      title: 'Take this rack off the desk',
      inMenu: 'Take off the desk',
      words: 'remove desk',
      group: 'Studio',
      when: () => d.empty,
      run: d.takeRackAway,
    });
  if (inHand)
    actions.push(
      {
        id: 'desk.hand.put',
        title: 'Put it down',
        group: 'Modules',
        keys: ['enter'],
        run: inHand.put,
        hint: { label: 'Put down', rank: 1 },
      },
      {
        id: 'desk.hand.turn',
        title: 'Turn it by 15 degrees',
        group: 'Modules',
        keys: ['r'],
        repeats: true,
        run: () => inHand.turn(1),
        hint: { label: 'Turn 15°', rank: 2 },
      },
      {
        id: 'desk.hand.turn.back',
        title: 'Turn it back by 15 degrees',
        group: 'Modules',
        keys: ['shift+r'],
        repeats: true,
        run: () => inHand.turn(-1),
      },
      ...ARROWS.flatMap(([way, x, z]): Action[] => [
        {
          id: `desk.hand.${way}`,
          title: `Move it 25 mm ${way === 'up' ? 'back' : way === 'down' ? 'forward' : way}`,
          group: 'Modules',
          keys: [`arrow${way}`],
          repeats: true,
          run: () => inHand.nudge(x, z),
          hint: way === 'left' ? { label: 'Move', rank: 3 } : undefined,
        },
        {
          id: `desk.hand.${way}.far`,
          title: `Move it 100 mm ${way === 'up' ? 'back' : way === 'down' ? 'forward' : way}`,
          group: 'Modules',
          keys: [`shift+arrow${way}`],
          repeats: true,
          run: () => inHand.nudge(x * 4, z * 4),
        },
      ]),
    );
  if (inHand?.takeAway)
    actions.push({
      id: 'desk.hand.takeoff',
      title: 'Take it off the desk',
      group: 'Modules',
      keys: ['delete', 'backspace'],
      run: inHand.takeAway,
      hint: { label: 'Take off', rank: 4 },
    });
  if (cable.plug)
    actions.push({
      id: 'desk.cable.plug',
      title: 'Plug in at the chosen jack',
      group: 'Cables',
      keys: ['enter'],
      run: cable.plug,
      hint: { label: 'Plug in', rank: 1 },
    });
  if (cable.take)
    actions.push({
      id: 'desk.cable.take',
      title: 'Take a cable from this jack',
      group: 'Cables',
      keys: ['c'],
      run: cable.take,
      hint: { label: 'Cable from here', rank: 0 },
    });
  if (cable.remove)
    actions.push({
      id: 'desk.cable.remove',
      title: 'Remove the cable',
      words: 'delete unplug',
      group: 'Cables',
      keys: ['delete', 'backspace'],
      run: cable.remove,
      hint: { label: 'Remove', rank: 5 },
    });
  const { color } = cable;
  if (color)
    actions.push(
      ...PALETTE.map((item, index): Action => ({
        id: `desk.cable.color.${index + 1}`,
        title: `Cable colour ${colorName(item)}`,
        group: 'Cables',
        keys: [colorKey(index)],
        run: () => color(item),
      })),
    );
  if (cable.note)
    actions.push({
      id: 'desk.cable.note',
      title: 'Write a note on the cable',
      group: 'Cables',
      keys: ['n'],
      run: cable.note,
    });
  if (control) {
    actions.push(
      {
        id: 'desk.control.up',
        title: 'Turn it up',
        group: 'Modules',
        keys: ['arrowup', 'arrowright'],
        repeats: true,
        run: () => control.turn(1),
        hint: { label: 'Adjust', rank: 1 },
      },
      {
        id: 'desk.control.down',
        title: 'Turn it down',
        group: 'Modules',
        keys: ['arrowdown', 'arrowleft'],
        repeats: true,
        run: () => control.turn(-1),
      },
    );
    if (control.forget)
      actions.push({
        id: 'desk.control.forget',
        title: 'Forget where it stands',
        group: 'Modules',
        keys: ['delete', 'backspace'],
        run: control.forget,
        hint: { label: 'Forget', rank: 2 },
      });
  }
  if (thing)
    actions.push({
      id: 'desk.thing.take',
      title: `Take the ${thing.name} in hand`,
      words: 'move pick up grab',
      group: 'Modules',
      keys: ['g'],
      when: () => d.empty,
      run: thing.take,
      hint: { label: 'Pick up', rank: 1 },
    });
  if (thing?.takeAway)
    actions.push({
      id: 'desk.thing.takeoff',
      title: `Take the ${thing.name} off the desk`,
      words: 'delete remove',
      group: 'Modules',
      keys: ['delete', 'backspace'],
      when: () => d.empty && !cable.remove && !control,
      run: thing.takeAway,
      hint: { label: 'Take off', rank: 4 },
    });
  if (d.nextJack)
    actions.push({
      id: 'desk.thing.jack',
      title: 'Next jack of the device',
      group: 'Look around',
      keys: ['j'],
      repeats: true,
      run: d.nextJack,
    });
  if (d.nextThing)
    actions.push({
      id: 'desk.next',
      title: 'Select the next thing on the desk',
      group: 'Look around',
      keys: ['y'],
      run: d.nextThing,
    });
  if (d.shown)
    actions.push({
      id: 'desk.frame',
      title: 'Show the rack, and again the whole desk',
      words: 'camera overview',
      group: 'Look around',
      keys: ['0'],
      when: () => d.empty,
      run: d.frame,
    });
  return actions;
}

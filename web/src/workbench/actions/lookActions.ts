import { oneModule } from '../../model/selection.ts';
import type { Action, RackInView } from '../api.ts';
import type { WorkbenchInside } from '../coreActions.ts';
import { firstModule, jackAfter, neighbour, type Direction } from '../rackWays.ts';
import type { CablesShown } from '../../views/scene.ts';
import type { Chosen } from './chosen.ts';

const NEXT_SHOWN: Record<CablesShown, CablesShown> = { all: 'selected', selected: 'none', none: 'all' };
const SHOWN_AS: Record<CablesShown, string> = {
  all: 'All cables',
  selected: 'Only the cables of what is selected',
  none: 'No cables',
};
const ARROWS: Record<Direction, [hp: number, rows: number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/** Selecting modules and jacks by keys, and looking closer at one. */
function moduleLooks(w: WorkbenchInside, rack: RackInView, chosen: Chosen): Action[] {
  const { empty, primary, jack, knob, carriesModules } = chosen;
  const { project } = rack,
    { selection } = w;
  /** A cable that was just plugged in is selected instead of its module, but in focus the module is still the one meant. */
  const here = primary ?? w.focusedId;
  const stepJack = (step: 1 | -1) => {
    if (here) {
      const id = jackAfter(project, here, jack?.instanceId === here ? jack.portId : null, step);
      if (id) w.select(oneModule(here), { instanceId: here, kind: 'port', id });
    }
  };
  const arrow = (direction: Direction) => {
    if (carriesModules) {
      w.nudge(...ARROWS[direction]);
      return;
    }
    const next = here && neighbour(project, here, direction);
    if (next) {
      if (w.focusedId) w.focus(next);
      else w.select(oneModule(next));
    } else if (!here) w.camera({ to: direction });
  };

  return [
    {
      id: 'module.first',
      title: 'Select the first module',
      words: 'keyboard start begin',
      group: 'Look around',
      keys: ['enter'],
      when: () => empty && selection.kind === 'nothing' && !w.focusedId,
      run: () => {
        const first = firstModule(project);
        if (first) w.select(oneModule(first));
      },
    },
    {
      id: 'focus',
      title: 'Look closely at the module',
      words: 'focus zoom inspect info',
      group: 'Look around',
      keys: ['f'],
      when: () => !!primary && !carriesModules && !w.focusedId,
      run: () => {
        if (primary) w.focus(primary);
      },
      hint: { label: 'Look closer', rank: 3 },
    },
    {
      id: 'focus.leave',
      title: 'Step back to the rack',
      group: 'Look around',
      keys: ['f'],
      when: () => !!w.focusedId,
      run: () => w.focus(null),
    },
    {
      id: 'jack.next',
      title: 'Next jack of the module',
      group: 'Look around',
      keys: ['j'],
      repeats: true,
      when: () => !!here && !carriesModules,
      run: () => stepJack(1),
      hint: w.focusedId && !jack ? { label: 'Next jack', rank: 2 } : undefined,
    },
    {
      id: 'jack.previous',
      title: 'Previous jack of the module',
      group: 'Look around',
      keys: ['shift+j'],
      repeats: true,
      when: () => !!here && !carriesModules,
      run: () => stepJack(-1),
    },
    ...(['left', 'right', 'up', 'down'] as const).map((direction): Action => ({
      id: `go.${direction}`,
      title: { left: 'Module to the left', right: 'Module to the right', up: 'Module above', down: 'Module below' }[
        direction
      ],
      group: 'Look around',
      keys: [`arrow${direction}`],
      repeats: true,
      when: () => !knob,
      run: () => arrow(direction),
    })),
  ];
}

/** Selecting by keys, looking closer, and where the camera stands. */
export function lookActions(w: WorkbenchInside, chosen: Chosen): Action[] {
  const { carriesCable, cables } = chosen,
    { rack } = w;
  /** With a cable in the hand or chosen, the numbers are its colours. */
  const colouring = carriesCable || cables.length > 0;
  return [
    ...(rack ? moduleLooks(w, rack, chosen) : []),
    {
      id: 'view.switch',
      title: `Show the ${rack ? 'rack' : 'desk'} in ${w.view === '2D' ? '3D' : '2D'}`,
      words: '2d 3d',
      group: 'Look around',
      keys: ['v'],
      run: () => w.setView(w.view === '2D' ? '3D' : '2D'),
    },
    ...(rack
      ? ([
          {
            id: 'view.rack',
            title: 'Show the whole rack',
            words: 'fit home',
            group: 'Look around',
            keys: ['0'],
            when: () => !colouring,
            run: () => w.camera({ to: 'rack' }),
            hint: w.lost ? { label: 'Whole rack', rank: -1 } : undefined,
          },
        ] satisfies Action[])
      : []),
    {
      id: 'view.reach',
      title: 'Show what is out of view',
      words: 'cable speakers device fit',
      group: 'Look around',
      keys: ['.'],
      when: () => w.view === '2D' && carriesCable,
      run: () => w.camera({ to: 'reach' }),
    },
    {
      id: 'view.closer',
      title: 'Closer',
      words: 'zoom in',
      group: 'Look around',
      keys: ['+', '='],
      repeats: true,
      run: () => w.camera({ to: 'closer' }),
    },
    {
      id: 'view.further',
      title: 'Further away',
      words: 'zoom out',
      group: 'Look around',
      keys: ['-'],
      repeats: true,
      run: () => w.camera({ to: 'further' }),
    },
    ...(rack
      ? ([
          {
            id: 'view.actual',
            title: 'Show the rack at 100%',
            words: 'actual size zoom',
            group: 'Look around',
            keys: ['9'],
            when: () => w.view === '2D' && !colouring,
            run: () => w.camera({ to: 'actual' }),
          },
        ] satisfies Action[])
      : []),
    ...(
      [
        ['front', 'Look from the front'],
        ['rack', 'Look at an angle'],
        ['side', 'Look from the side'],
        ['studio', 'Show the whole studio'],
      ] as const
    ).map(([to, title], index): Action => ({
      id: `view.${to}.3d`,
      title,
      group: 'Look around',
      keys: [`shift+${index + 1}`],
      when: () => w.view === '3D',
      run: () => w.camera({ to }),
    })),
    {
      id: 'view.holder',
      title: 'Go to the cable holder',
      group: 'Look around',
      when: () => w.view === '3D',
      run: () => w.camera({ to: 'holder' }),
    },
    {
      id: 'cables.shown',
      title: 'Show all, selected or no cables',
      words: 'hide',
      group: 'Look around',
      keys: ['k'],
      run: () => {
        const next = NEXT_SHOWN[w.cablesShown];
        w.setCablesShown(next);
        w.notify({ text: SHOWN_AS[next] });
      },
    },
  ];
}

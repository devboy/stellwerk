import { colorKey, colorName, PALETTE } from '../../model/cableColor.ts';
import { endpointInfo } from '../../model/commands.ts';
import { isPin } from '../../model/leads.ts';
import { NOTHING_PATCHED } from '../../model/patched.ts';
import { createNames } from '../../model/names.ts';
import { NOTHING } from '../../model/selection.ts';
import { jackStack, restack } from '../../model/stacks.ts';
import { jackOf } from '../../views/rackGesture.ts';
import type { Action } from '../api.ts';
import type { WorkbenchInside } from '../coreActions.ts';
import { otherEnd } from '../rackWays.ts';
import type { Chosen } from './chosen.ts';

/** Taking, plugging, colouring, following and removing cables. */
export function cableActions(
  w: WorkbenchInside,
  { empty, primary, cables, marked, cable, jack, carriesCable, change }: Chosen,
): Action[] {
  const { hand } = w,
    project = w.rack?.project ?? NOTHING_PATCHED,
    names = createNames(project);
  const theCables = cables.length > 1 ? `the ${cables.length} cables` : 'the cable';
  /** The jack under the pointer comes first, then the selected one. */
  const startCable = () => {
    const pointed = w.pointed(),
      from = pointed && jackOf(pointed.target);
    w.takeCable(from ?? jack ?? undefined);
  };
  const follow = () => {
    const from = jack ?? (cable && cable.from),
      end = from && otherEnd(project, from, cable?.id ?? w.followed);
    if (end) w.goTo(end.jack.instanceId, end.jack.portId, end.cable.id);
  };
  return [
    {
      id: 'cable.take',
      title: 'Take a cable',
      words: 'new patch connect wire',
      group: 'Cables',
      keys: ['c'],
      when: () => empty && !w.bare,
      run: startCable,
      hint: {
        label: !jack
          ? 'Take a cable'
          : isPin(endpointInfo(project, jack).port)
            ? 'Clip lead from here'
            : 'Cable from here',
        rank: cables.length || (primary && !jack) ? 4 : 0,
      },
    },
    {
      id: 'cable.back',
      title: 'Put the cable back',
      group: 'Cables',
      keys: ['c'],
      when: () => carriesCable,
      run: w.putBack,
    },
    {
      id: 'cable.plug',
      title: 'Plug in at the chosen jack',
      group: 'Cables',
      keys: ['enter'],
      when: () => carriesCable && !!jack,
      run: () => {
        if (jack) w.plugIn(jack);
      },
      hint: { label: 'Plug in', rank: 1 },
    },
    ...PALETTE.map((color, index): Action => ({
      id: `cable.color.${index + 1}`,
      title: `Cable colour ${colorName(color)}`,
      group: 'Cables',
      keys: [colorKey(index)],
      when: () => carriesCable || cables.length > 0,
      run: () => {
        if (cables.length) void w.carryOut({ name: 'color_cable', params: { cables, color } });
        else w.color(color);
      },
    })),
    {
      id: 'cable.follow',
      title: 'Go to the other end of the cable',
      words: 'follow where',
      group: 'Cables',
      keys: ['e'],
      when: () => empty && (!!cable || (!!jack && !!otherEnd(project, jack, null))),
      run: follow,
      hint: { label: 'Other end', rank: 2 },
    },
    {
      id: 'cable.tag',
      title: `Tag ${theCables}`,
      words: 'label mark group',
      group: 'Cables',
      keys: ['s'],
      when: () => marked.length > 0,
      run: () => w.editMenu('tags'),
      hint: { label: 'Tag', rank: 4 },
    },
    {
      id: 'cable.note',
      title: 'Write a note on the cable',
      group: 'Cables',
      keys: ['n'],
      when: () => marked.length === 1,
      run: () => w.editMenu('note'),
    },
    ...(cable
      ? (['from', 'to'] as const).flatMap((side): Action[] => {
          const order = jackStack(project, cable[side]).map(({ id }) => id);
          // Clips on a pin sit beside each other, so none is on top.
          return order.length < 2 || order.at(-1) === cable.id || isPin(endpointInfo(project, cable[side]).port)
            ? []
            : [
                {
                  id: `cable.top.${side}`,
                  title: `Put its plug on top at ${names.place(cable[side])}`,
                  words: 'stack order',
                  group: 'Cables',
                  run: () =>
                    change(current =>
                      restack(current, cable[side], [...order.filter(id => id !== cable.id), cable.id]),
                    ),
                },
              ];
        })
      : []),
    {
      id: 'cable.remove',
      title: `Remove ${theCables}`,
      words: 'delete unplug',
      group: 'Cables',
      keys: ['delete', 'backspace'],
      when: () => cables.length > 0,
      run: () => {
        void w.carryOut({ name: 'unplug_cable', params: { cables } }).then(({ done }) => {
          if (done) w.select(NOTHING);
        });
      },
      hint: { label: 'Remove', rank: 5 },
    },
    {
      id: 'cable.pulled.remove',
      title: 'Remove the cable in hand',
      group: 'Cables',
      keys: ['delete', 'backspace'],
      when: () => hand.kind === 'cable' && hand.cable.kind === 'replug',
      run: () => {
        if (hand.kind === 'cable' && hand.cable.kind === 'replug') {
          const { cableId: id } = hand.cable;
          void w.carryOut({ name: 'unplug_cable', params: { cables: [id] } }).then(({ done }) => {
            if (done) w.putBack();
          });
        }
      },
      hint: { label: 'Remove', rank: 5 },
    },
    ...w.tags.project.patch.paths.map((tag): Action => ({
      id: `cable.tag.${tag.id}`,
      title: `Tag ${theCables} ${tag.label}`,
      group: 'Cables',
      when: () => marked.some(id => !tag.connectionIds.includes(id)),
      run: () => w.tags.add(marked, [tag.label]),
    })),
  ];
}

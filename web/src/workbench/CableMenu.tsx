import { ColorRow } from './ColorRow';
import { annotateCable, connectionWords, unusualCable } from '../model/commands';
import { createNames } from '../model/names';
import { cableJoint } from '../model/leads';
import { joinedOutputs } from '../model/stacks';
import type { RackInView, Workbench } from './api';
import { CableWriting } from './CableWriting';
import type { MenuField } from './useSelection';
import './workbench.css';

/** What a cable is, right beside it: colour, tags and note. For several cables, what can be done to all of them. */
export function CableMenu({
  workbench,
  rack,
  cableIds,
  field,
}: {
  workbench: Workbench;
  rack: RackInView;
  /** The selected ones; the menu stands at the last. */ cableIds: readonly string[];
  field: { field: MenuField; serial: number } | null;
}) {
  const { project, change } = rack,
    { carryOut } = workbench,
    cableId = cableIds.at(-1)!,
    cable = project.patch.connections.find(({ id }) => id === cableId)!,
    one = cableIds.length === 1;
  const names = createNames(project);
  const end = (side: 'from' | 'to') => `${names.place(cable[side])}`;
  const warning =
    one && (joinedOutputs(project)(cable.from) ? 'two outputs are joined here' : unusualCable(project, cable));
  const plugs = one ? connectionWords(project, cable) : null,
    joint = cableJoint(project, cable);
  // Several cables have a colour here only if they all have the same one.
  const color = project.patch.connections
    .filter(({ id }) => cableIds.includes(id))
    .every(other => other.color === cable.color)
    ? cable.color
    : undefined;

  return (
    <div
      className="cable-menu k-solid k-ui"
      role="group"
      aria-label={
        one ? [`Cable ${end('from')} to ${end('to')}`, plugs].filter(Boolean).join(', ') : `${cableIds.length} cables`
      }
      data-testid="cable-menu"
    >
      {one ? (
        <>
          <p className="cable-menu__name">
            <span>{end('from')}</span>
            <i aria-hidden="true">{joint}</i>
            <span>{end('to')}</span>
          </p>
          {plugs && <p className="cable-menu__plugs">{plugs}</p>}
          {warning && <p className="cable-menu__warning">{warning[0]!.toUpperCase() + warning.slice(1)}</p>}
        </>
      ) : (
        <p className="cable-menu__name">{cableIds.length} cables</p>
      )}
      <ColorRow
        value={color}
        onPick={next => void carryOut({ name: 'color_cable', params: { cables: cableIds, color: next } })}
      />
      <CableWriting
        workbench={workbench}
        cableIds={cableIds}
        field={field}
        note={
          one
            ? {
                text: cable.annotation ?? '',
                save: text => change(current => annotateCable(current, cableId, text)),
              }
            : undefined
        }
        onRemove={() => void carryOut({ name: 'unplug_cable', params: { cables: cableIds } })}
      />
    </div>
  );
}

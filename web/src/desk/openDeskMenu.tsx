import type { DeskCableView } from '../views/desk.ts';
import type { OpenMenu } from '../views/openMenu.ts';
import type { DeskEnd } from '../generated/contracts.ts';
import type { CableSide } from '../model/cableInHand.ts';
import type { Workbench } from '../workbench/api.ts';
import type { MenuField } from '../workbench/useSelection.ts';
import { DeskCableMenu, ThingMenu, type HolderWay } from './DeskMenu.tsx';

type Props = {
  workbench: Workbench;
  cable: DeskCableView | undefined;
  /** `leaves` is false for what has to stay, `moves` for what goes with its rack. */
  thing: { id: string; name: string; leaves: boolean; moves?: boolean; ways?: readonly HolderWay[] } | undefined;
  name(end: DeskEnd): string;
  field: { field: MenuField; serial: number } | null;
  onColor(cable: string, color: string): void;
  onNote(cable: string, annotation: string): Promise<boolean>;
  onUnplug(cable: DeskCableView, side: CableSide): void;
  onRemoveCable(cable: string): void;
  onTake(thing: string): void;
  onTakeAway(thing: string): void;
};

/** The menu of what is chosen on the desk: a cable between things, or a thing. */
export function openDeskMenu({ workbench, cable, thing, name, field, onColor, onNote, ...on }: Props): OpenMenu | null {
  if (cable)
    return {
      of: cable.id,
      beside: { on: 'cable', id: cable.id },
      holdsPointer: true,
      content: (
        <DeskCableMenu
          key={cable.id}
          workbench={workbench}
          cable={cable}
          from={name(cable.from)}
          to={name(cable.to)}
          onColor={color => onColor(cable.id, color)}
          onNote={annotation => onNote(cable.id, annotation)}
          onUnplug={side => on.onUnplug(cable, side)}
          onRemove={() => on.onRemoveCable(cable.id)}
          field={field}
        />
      ),
    };
  if (!thing) return null;
  return {
    of: thing.id,
    beside: { on: 'thing', id: thing.id },
    // Two buttons beside a thing one goes on with: its knobs and jacks are pointed at meanwhile.
    holdsPointer: false,
    content: (
      <ThingMenu
        name={thing.name}
        onTake={thing.moves === false ? undefined : () => on.onTake(thing.id)}
        ways={thing.ways}
        onRemove={thing.leaves ? () => on.onTakeAway(thing.id) : undefined}
      />
    ),
  };
}

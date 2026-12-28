import type { DeskCableView } from '../views/desk.ts';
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

/** What belongs beside what is chosen on the desk. */
export function DeskMenus({ workbench, cable, thing, name, field, onColor, onNote, ...on }: Props) {
  if (cable)
    return (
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
    );
  return thing ? (
    <ThingMenu
      name={thing.name}
      onTake={thing.moves === false ? undefined : () => on.onTake(thing.id)}
      ways={thing.ways}
      onRemove={thing.leaves ? () => on.onTakeAway(thing.id) : undefined}
    />
  ) : null;
}

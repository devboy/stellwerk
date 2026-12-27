import type { DeskCableView } from '../views/desk.ts';
import type { DeskEnd } from '../generated/contracts.ts';
import type { CableSide } from '../model/cableInHand.ts';
import { DeskCableMenu, ThingMenu, type HolderWay } from './DeskMenu.tsx';

type Props = {
  cable: DeskCableView | undefined;
  /** `leaves` is false for what has to stay, `moves` for what goes with its rack. */
  thing: { id: string; name: string; leaves: boolean; moves?: boolean; ways?: readonly HolderWay[] } | undefined;
  name(end: DeskEnd): string;
  writing: boolean;
  onWriting(cable: string | null): void;
  onStyle(cable: string, style: { color?: string; annotation?: string }): Promise<boolean>;
  onUnplug(cable: DeskCableView, side: CableSide): void;
  onRemoveCable(cable: string): void;
  onTake(thing: string): void;
  onTakeAway(thing: string): void;
};

/** What belongs beside what is chosen on the desk. */
export function DeskMenus({ cable, thing, name, writing, onWriting, onStyle, ...on }: Props) {
  if (cable)
    return (
      <DeskCableMenu
        key={cable.id}
        cable={cable}
        from={name(cable.from)}
        to={name(cable.to)}
        onColor={color => void onStyle(cable.id, { color })}
        onNote={annotation => onStyle(cable.id, { annotation })}
        onUnplug={side => on.onUnplug(cable, side)}
        onRemove={() => on.onRemoveCable(cable.id)}
        writing={writing}
        onWriting={next => onWriting(next ? cable.id : null)}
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

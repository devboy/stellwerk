import { Button } from '../design';
import type { DeskCableView } from '../views/desk.ts';
import type { Workbench } from '../workbench/api.ts';
import { CableWriting } from '../workbench/CableWriting.tsx';
import { ColorRow } from '../workbench/ColorRow.tsx';
import type { MenuField } from '../workbench/useSelection.ts';
import './desk.css';

/** What a thing on the desk offers, beside it. */
export function ThingMenu({ name, onTake, onRemove }: { name: string; onTake(): void; onRemove?: () => void }) {
  return (
    <div className="cable-menu k-solid k-ui" role="group" aria-label={name} data-testid="thing-menu">
      <p className="cable-menu__name">{name}</p>
      <div className="cable-menu__row cable-menu__foot">
        <Button keys={['G']} onClick={onTake}>
          Move
        </Button>
        {onRemove && (
          <Button look="remove" keys={['⌫']} onClick={onRemove}>
            Take off the desk
          </Button>
        )}
      </div>
    </div>
  );
}

type Props = {
  workbench: Workbench;
  cable: DeskCableView;
  from: string;
  to: string;
  onColor(color: string): void;
  onNote(note: string): Promise<boolean>;
  onUnplug(side: 'from' | 'to'): void;
  onRemove(): void;
  /** The field asked for with a key. */
  field: { field: MenuField; serial: number } | null;
};

/** What a cable between things is, beside it: its ends, its plugs, colour, tags and note. */
export function DeskCableMenu({ workbench, cable, from, to, onColor, onNote, onUnplug, onRemove, field }: Props) {
  return (
    <div
      className="cable-menu k-solid k-ui"
      role="group"
      aria-label={[`Cable ${from} to ${to}`, cable.words].filter(Boolean).join(', ')}
      data-testid="cable-menu"
    >
      <p className="cable-menu__name">
        <span>{from}</span>
        <i aria-hidden="true">→</i>
        <span>{to}</span>
      </p>
      {(cable.loose.from || cable.loose.to) && <p className="cable-menu__warning">Loose: that jack is gone</p>}
      {cable.words && <p className="cable-menu__plugs">{cable.words}</p>}
      {cable.hint && <p className="cable-menu__warning">{cable.hint[0]!.toUpperCase() + cable.hint.slice(1)}</p>}
      <ColorRow value={cable.color} onPick={onColor} />
      <div className="cable-menu__row">
        <Button onClick={() => onUnplug('from')}>Unplug at the start</Button>
        <Button onClick={() => onUnplug('to')}>at the end</Button>
      </div>
      <CableWriting
        workbench={workbench}
        cableIds={[cable.id]}
        field={field}
        note={{ text: cable.annotation ?? '', save: onNote }}
        onRemove={onRemove}
      />
    </div>
  );
}

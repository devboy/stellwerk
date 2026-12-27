import { Button, Keys, TextField } from '../design';
import type { DeskCableView } from '../views/desk.ts';
import { useSavedText } from '../views/useSavedText.ts';
import { ColorRow } from '../workbench/ColorRow.tsx';
import './desk.css';

/** A way the cable holder can be put up that it is not now. */
export type HolderWay = { id: string; label: string; title: string; run(): void };

type ThingMenuProps = {
  name: string;
  /** None for what is screwed to a rack and goes where that goes. */
  onTake?: () => void;
  onRemove?: () => void;
  ways?: readonly HolderWay[];
};

/** What a thing on the desk offers, beside it. */
export function ThingMenu({ name, onTake, onRemove, ways = [] }: ThingMenuProps) {
  return (
    <div className="cable-menu k-solid k-ui" role="group" aria-label={name} data-testid="thing-menu">
      <p className="cable-menu__name">{name}</p>
      <div className="cable-menu__row cable-menu__foot">
        {onTake && (
          <Button keys={['G']} onClick={onTake}>
            Move
          </Button>
        )}
        {ways.map(way => (
          <Button key={way.id} onClick={way.run}>
            {way.label}
          </Button>
        ))}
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
  cable: DeskCableView;
  from: string;
  to: string;
  onColor(color: string): void;
  onNote(note: string): Promise<boolean>;
  onUnplug(side: 'from' | 'to'): void;
  onRemove(): void;
  /** The note is being written. */
  writing: boolean;
  onWriting(writing: boolean): void;
};

/** What a cable between things is, beside it: its ends, its plugs, colour and note. */
export function DeskCableMenu({ cable, from, to, onColor, onNote, onUnplug, onRemove, writing, onWriting }: Props) {
  const note = useSavedText(cable.annotation ?? '', onNote);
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
      {writing ? (
        <TextField
          label="Note"
          autoFocus
          placeholder="What is it for?"
          {...note}
          onBlur={() => {
            note.onBlur();
            onWriting(false);
          }}
        />
      ) : (
        <div className="cable-menu__row cable-menu__foot">
          <button type="button" className="cable-menu__note" onClick={() => onWriting(true)}>
            {cable.annotation || (
              <>
                Note <Keys names={['N']} />
              </>
            )}
          </button>
          <Button look="remove" keys={['⌫']} onClick={onRemove}>
            Remove
          </Button>
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ListRow, Sheet, TextField } from '../design';
import { pickedRacks, type RackOffer } from '../model/desk/choice.ts';

/** The racks of one's own that are not on this desk, to take one of them there. */
export function RackPicker({
  racks,
  onRack,
  onClose,
}: {
  racks: readonly RackOffer[];
  onRack(id: string): void;
  onClose(): void;
}) {
  const list = useRef<HTMLDivElement>(null),
    [sought, setSought] = useState('');
  const { searched, found } = pickedRacks(racks, sought);
  const rows = () => [...list.current!.querySelectorAll<HTMLElement>('.k-row')];
  useEffect(() => {
    if (!searched) rows()[0]?.focus({ preventScroll: true });
  }, [searched]);
  const move = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (by) {
      const all = rows(),
        at = all.indexOf(document.activeElement as HTMLElement);
      all[Math.max(0, Math.min(all.length - 1, at + by))]?.focus();
    } else if (event.key === 'Escape') onClose();
    else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) rows()[0]?.click();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <Sheet title="One of your racks" onClose={onClose}>
      <div ref={list} className="desk-racks" data-testid="rack-picker" onKeyDown={move}>
        {searched && (
          <TextField
            label="Find a rack"
            placeholder="Name"
            type="search"
            autoFocus
            value={sought}
            onChange={setSought}
          />
        )}
        {found.map(({ id, name, detail }) => (
          <ListRow key={id} kind="rack" title={name} detail={detail} onClick={() => onRack(id)} />
        ))}
        {!found.length && <p>No rack is called “{sought}”.</p>}
      </div>
    </Sheet>
  );
}

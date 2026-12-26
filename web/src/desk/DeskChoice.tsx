import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { IconButton, Sheet } from '../design';
import type { Gear } from '../generated/contracts.ts';
import './desk.css';

type Outline = { id: string; name: string; detail: string; width: number; depth: number };
type Props = {
  gear: readonly Gear[];
  /** Racks that are not on this desk; none while only gear can be put beside a rack. */
  racks: readonly Outline[];
  onGear(id: string): void;
  onRack(id: string): void;
  onClose(): void;
};

const ARROWS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };

/** What can be put on the desk, each with what it takes of it, to scale. */
export function DeskChoice({ gear, racks, onGear, onRack, onClose }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const here = gear.length > 0;
  useEffect(() => {
    if (here) list.current?.querySelector('button')?.focus();
  }, [here]);
  const move = (event: KeyboardEvent) => {
    const by = ARROWS[event.key];
    if (event.key === 'Escape') onClose();
    else if (by !== undefined) {
      const all = [...list.current!.querySelectorAll('button')],
        at = all.indexOf(document.activeElement as HTMLButtonElement);
      all[Math.max(0, Math.min(all.length - 1, at + by))]?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const offer = ({ id, name, detail, width, depth }: Outline, put: (id: string) => void) => (
    <button key={id} type="button" className="desk-offer" onClick={() => put(id)}>
      <i style={{ '--width': width, '--depth': depth } as CSSProperties} aria-hidden="true" />
      <strong>{name}</strong>
      <small>{detail}</small>
    </button>
  );
  return (
    <Sheet title="Put on the desk" detail="Outlines are to scale" onClose={onClose}>
      <div ref={list} className="desk-choice" data-testid="desk-choice" onKeyDown={move}>
        {racks.length > 0 && (
          <section aria-label="A rack">
            <h3 className="k-heading">A rack</h3>
            <div>{racks.map(rack => offer(rack, onRack))}</div>
          </section>
        )}
        <section aria-label="Gear">
          <h3 className="k-heading">Gear</h3>
          <div>
            {gear.map(({ id, model, description, size }) =>
              offer({ id, name: model, detail: description, width: size.widthMm, depth: size.depthMm }, onGear),
            )}
          </div>
        </section>
      </div>
    </Sheet>
  );
}

/** The quiet + on the free desk. The view puts its middle where the desk has room. */
export function DeskPlus({ onClick }: { onClick(): void }) {
  return (
    <span className="desk-plus k-ui">
      <IconButton icon="plus" label="Put something on the desk" keys={['⇧', 'A']} side="left" onClick={onClick} />
    </span>
  );
}

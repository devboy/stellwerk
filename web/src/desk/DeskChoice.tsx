import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { IconButton, Sheet, TextField } from '../design';
import type { Gear } from '../generated/contracts.ts';
import { gearFace } from '../hardware/gearFace.ts';
import { Thumbnail } from '../views/ui/Thumbnail.tsx';
import { ADD_TO_DESK } from './words.ts';
import './desk.css';

type Outline = { id: string; name: string; detail: string; width: number; depth: number; rows: number };
/** So many are taken in at a glance; with more there is a field to search them. */
const AT_A_GLANCE = 8;
type Props = {
  gear: readonly Gear[];
  /** Racks that are not on this desk. */
  racks: readonly Outline[];
  onGear(id: string): void;
  onRack(id: string): void;
  /** What of the studio is off the desk, to be set back. */
  studio?: readonly { kind: string; name: string }[];
  onStudio?(kind: string): void;
  /** For a rack that isn't in the list yet. */
  onNewRack(): void;
  onRackFile(): void;
  /** The way over to what goes into a rack. */
  onModules(): void;
  onClose(): void;
};

const ARROWS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 };

/** What can be put on the desk, each with what it takes of it, to scale. */
export function DeskChoice({ gear, racks, studio = [], onStudio, onGear, onRack, onNewRack, onRackFile, onModules, onClose }: Props) {
  const list = useRef<HTMLDivElement>(null),
    [sought, setSought] = useState('');
  const here = gear.length > 0,
    searched = gear.length + racks.length > AT_A_GLANCE;
  useEffect(() => {
    if (here && !searched) list.current?.querySelector<HTMLElement>('.desk-offer')?.focus({ preventScroll: true });
  }, [here, searched]);
  const words = sought.toLocaleLowerCase().split(/\s+/).filter(Boolean),
    wanted = (text: string) => words.every(word => text.toLocaleLowerCase().includes(word));
  const move = (event: KeyboardEvent) => {
    const by = ARROWS[event.key];
    if (event.key === 'Escape') onClose();
    else if (by !== undefined) {
      const all = [...list.current!.querySelectorAll<HTMLElement>('.desk-offer')],
        at = all.indexOf(document.activeElement as HTMLElement);
      all[Math.max(0, Math.min(all.length - 1, at + by))]?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const offer = (id: string, put: (id: string) => void, picture: ReactNode, words: ReactNode) => (
    <button key={id} type="button" className="desk-offer" onClick={() => put(id)}>
      {picture}
      {words}
    </button>
  );
  const studioFound = studio.filter(({ name }) => wanted(name));
  const scaled = (width: number, depth: number) => ({ '--width': width, '--depth': depth }) as CSSProperties;
  return (
    <Sheet title={ADD_TO_DESK} detail="Everything is to scale" onClose={onClose}>
      <div ref={list} className="desk-choice" data-testid="desk-choice" onKeyDown={move}>
        <button type="button" className="chip-button desk-choice__over" onClick={onModules}>
          Add a module instead
        </button>
        {searched && <TextField label="Find" type="text" autoFocus value={sought} onChange={setSought} />}
        <section aria-label="A rack">
          <h3 className="k-heading">A rack</h3>
          <div>
            {racks
              .filter(rack => wanted(rack.name))
              .map(({ id, name, detail, width, depth, rows }) =>
                offer(
                  id,
                  onRack,
                  <i
                    className="desk-offer__outline"
                    style={{ ...scaled(width, depth), ['--rows' as string]: rows }}
                    aria-hidden="true"
                  />,
                  <>
                    <strong>{name}</strong>
                    <small>{detail}</small>
                  </>,
                ),
              )}
            <button type="button" className="desk-offer" onClick={onNewRack}>
              <strong>New rack…</strong>
              <small>An empty case</small>
            </button>
            <button type="button" className="desk-offer" onClick={onRackFile}>
              <strong>From a file…</strong>
              <small>Yours or somebody’s</small>
            </button>
          </div>
        </section>
        <section aria-label="Gear">
          <h3 className="k-heading">Gear</h3>
          <div>
            {gear
              .filter(({ manufacturer, model, description }) => wanted(`${manufacturer} ${model} ${description}`))
              .map(device =>
                offer(
                  device.id,
                  onGear,
                  <span className="desk-offer__top" style={scaled(device.size.widthMm, device.size.depthMm)}>
                    <Thumbnail definition={gearFace(device, 'top')} />
                  </span>,
                  <>
                    <small>{device.manufacturer}</small>
                    <strong>{device.model}</strong>
                    <small>{device.description}</small>
                  </>,
                ),
              )}
          </div>
        </section>
        {studioFound.length > 0 && (
          <section aria-label="Studio">
            <h3 className="k-heading">Studio</h3>
            <div>{studioFound.map(({ kind, name }) => offer(kind, onStudio!, null, <strong>{name}</strong>))}</div>
          </section>
        )}
      </div>
    </Sheet>
  );
}

/** The small round button on the free desk, which says what it does when one comes near. */
export function DeskPlus({ onClick }: { onClick(): void }) {
  return (
    <span className="desk-plus k-ui">
      <IconButton icon="plus" label={ADD_TO_DESK} keys={['⇧', 'A']} side="left" onClick={onClick} />
    </span>
  );
}

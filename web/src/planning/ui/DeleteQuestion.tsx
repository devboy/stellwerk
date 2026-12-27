import { useEffect, useRef } from 'react';
import { Ask, Button } from '../../design';
import { allCablesWords, TO_THE_DESK } from '../../model/cableCount';
import { counted } from '../../model/counted';
import { goesWith } from '../model/racks';
import type { RackSizes } from '../store/useRackSizes';
import type { Planner } from '../usePlanner';

const LIST = new Intl.ListFormat('en-GB');

/** Asked once before something is deleted, naming all that goes. */
export function DeleteQuestion({
  planner,
  sizes,
  id,
  between,
  onDelete,
  onCancel,
}: {
  planner: Planner;
  sizes: RackSizes;
  id: string;
  /** The cables of the desk that end in what is to go. */
  between: number;
  onDelete(): void;
  onCancel(): void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const cameFrom = document.activeElement as HTMLElement | null;
    root.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => cameFrom?.focus({ preventScroll: true });
  }, []);
  const [doomed, ...variations] = goesWith(planner.workspace, id);
  if (!doomed) return null;
  const size = sizes.of(id);
  const text = [
    size &&
      (size.modules || size.cables || between
        ? `It has ${counted(size.modules, 'module')}. Cables: ${allCablesWords({ rack: size.cables, desk: between }, TO_THE_DESK)}.`
        : 'It is empty.'),
    variations.length === 1 && `Its variation ${variations[0]!.name} goes with it.`,
    variations.length > 1 &&
      `Its ${variations.length} variations go with it: ${LIST.format(variations.map(({ name }) => name))}.`,
    'It can be brought back under Racks.',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      ref={root}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <Ask title={`Delete ${doomed.name}?`} text={text} turn="first">
        <Button look="remove" onClick={onDelete}>
          Delete
        </Button>
        <Button keys={['Esc']} onClick={onCancel}>
          Cancel
        </Button>
      </Ask>
    </div>
  );
}

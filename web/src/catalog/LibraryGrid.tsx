import { useMemo, useState } from 'react';
import type { Definition } from '../generated/contracts';
import { Button, MenuButton } from '../design';
import { Thumbnail } from '../views/ui/Thumbnail';
import { filterLibrary, makers, WIDTHS, type LibraryFilter, type WidthId } from './libraryFilter';

type Actions = {
  disabled: boolean;
  onOpen(id: string): void;
  onAddToDesk(id: string): void;
  onDuplicate(definition: Definition): void;
  onExport(definition: Definition): void;
};

function LibraryCard({
  definition,
  disabled,
  onOpen,
  onAddToDesk,
  onDuplicate,
  onExport,
}: Actions & { definition: Definition }) {
  const { id, manufacturer, model, hp } = definition;
  return (
    <article className="library-card">
      <button
        type="button"
        className="library-open"
        aria-label={`Open ${manufacturer} ${model}`}
        onClick={() => onOpen(id)}
      >
        <span className="library-photo">
          <Thumbnail definition={definition} />
        </span>
        <b title={model}>{model}</b>
        <small>
          {manufacturer} · {hp} HP
        </small>
      </button>
      <div className="library-card-actions">
        <Button look="main" disabled={disabled} onClick={() => onAddToDesk(id)}>
          Add to desk
        </Button>
        <MenuButton
          label={`More for ${model}`}
          entries={[
            { label: 'Edit', run: () => onOpen(id) },
            { label: 'Duplicate', disabled, run: () => onDuplicate(definition) },
            { label: 'Export', run: () => onExport(definition) },
          ]}
        />
      </div>
    </article>
  );
}

/** Every module the project knows, whether or not it is in the case. */
export function LibraryGrid({ definitions, ...actions }: Actions & { definitions: readonly Definition[] }) {
  const [filter, setFilter] = useState<LibraryFilter>({ query: '', maker: '', width: '' });
  const shown = useMemo(() => filterLibrary(definitions, filter), [definitions, filter]);
  return (
    <>
      <div className="library-filter" role="search">
        <input
          className="quiet-input"
          type="search"
          aria-label="Search the library"
          placeholder="Search modules"
          value={filter.query}
          onChange={event => setFilter({ ...filter, query: event.target.value })}
        />
        <select
          className="quiet-input"
          aria-label="Maker"
          value={filter.maker}
          onChange={event => setFilter({ ...filter, maker: event.target.value })}
        >
          <option value="">All makers</option>
          {makers(definitions).map(maker => (
            <option key={maker}>{maker}</option>
          ))}
        </select>
        <select
          className="quiet-input"
          aria-label="Width"
          value={filter.width}
          onChange={event => setFilter({ ...filter, width: event.target.value as WidthId | '' })}
        >
          <option value="">Any width</option>
          {WIDTHS.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <small aria-live="polite">
          {shown.length} {shown.length === 1 ? 'module' : 'modules'}
        </small>
      </div>
      <div className="library-grid">
        {shown.map(definition => (
          <LibraryCard key={definition.id} definition={definition} {...actions} />
        ))}
      </div>
      {!shown.length && <p className="search-empty">No module matches</p>}
    </>
  );
}

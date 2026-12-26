import { useState } from 'react';
import { HintLine, Search, type Result } from '../design';
import type { Instance } from '../generated/contracts';
import { summaryOf } from '../model/description';
import { Thumbnail } from '../views/ui/Thumbnail';
import type { WorkbenchInside } from './coreActions';
import { keyNames } from './keys';
import type { PanelOption } from '../model/moduleLook';
import { tookPanel, useLastPanels } from '../views/lastPanels';
import { findModules, type FoundModule } from './searchTerms';
import { searchPlace } from '../views/searchPlace';

type Row = Result & { found: FoundModule };
/** The panel chosen in the list for one module. It holds until the words ask for another. */
type Turned = Record<string, { panel: PanelOption; asked: string | null }>;

/** A module that is in no project yet needs an id to be shown. */
const inFront = ({ definition, instance, panels }: FoundModule): Instance =>
  instance ?? {
    id: `found:${definition.id}`,
    definitionId: definition.id,
    variant: panels.find(({ on }) => on)?.id,
    status: 'off-rack',
    values: {},
  };

/** The module with the panel that was turned to in the list. */
function turnedTo(found: FoundModule, turned: Turned): FoundModule {
  const chosen = turned[found.key];
  if (!found.panels.length || !chosen || chosen.asked !== found.asked) return found;
  return {
    ...found,
    definition: chosen.panel.look,
    panels: found.panels.map(panel => ({ ...panel, on: panel.id === chosen.panel.id })),
  };
}

/** Finds a module by its name, maker, width or what it does, and puts it into the hand. What is found stands in front of the rack meanwhile. */
export function ModuleSearch({ workbench }: { workbench: WorkbenchInside }) {
  const { project, view, openSheet, takeModules, takeNewModule, showFound } = workbench;
  const lastPanels = useLastPanels(),
    [turned, setTurned] = useState<Turned>({}),
    [hasPanels, setHasPanels] = useState(false);
  const turn = ({ key, asked, panels }: FoundModule, index: number) =>
    setTurned(before => ({ ...before, [key]: { panel: panels[index]!, asked } }));
  const find = (query: string): Row[] =>
    findModules(project, query, lastPanels).map(matched => {
      const found = turnedTo(matched, turned);
      return {
        key: found.key,
        found,
        group: found.instance ? 'On the desk' : 'Library',
        title: found.name,
        note: found.excerpt ?? summaryOf(found.definition),
        detail: `${found.definition.manufacturer} · ${found.fitsIn ? `fits in ${found.fitsIn}` : 'no free place wide enough'}`,
        forms: found.panels.length
          ? {
              names: found.panels.map(({ name }) => name),
              on: found.panels.findIndex(({ on }) => on),
              choose: (index: number) => turn(found, index),
            }
          : undefined,
        fact: `${found.definition.hp} HP`,
        picture:
          view === '2D' ? (
            <Thumbnail definition={found.definition} turned={found.instance?.rotationDeg === 180} />
          ) : undefined,
      };
    });
  const take = ({ found }: Row) => {
    openSheet(null);
    if (found.instance) {
      takeModules([found.instance.id], found.instance.id);
      return;
    }
    const { id } = found.definition,
      panel = found.panels.find(({ on }) => on);
    if (panel) tookPanel(id, panel.id);
    takeNewModule(id, panel?.kept);
  };
  return (
    <div
      className="search-place"
      style={searchPlace}
      data-testid="module-search"
      onPointerDown={event => {
        if (event.target === event.currentTarget) openSheet(null);
      }}
    >
      <div className="search-column" data-covers="left">
        <Search
          label="Add a module"
          placeholder="Name, maker, 8hp, fits"
          find={find}
          onClose={() => openSheet(null)}
          nothing={query => (
            <p className="nothing-found">
              No module called “{query}”.{' '}
              <button type="button" className="chip-button" onClick={() => openSheet('library')}>
                Add it to the library
              </button>
            </p>
          )}
          sideways
          onFound={(items, chosen, choose) => {
            setHasPanels(!!items[chosen]?.forms);
            showFound({
              instances: items.map(({ found }) => inFront(found)),
              chosen,
              choose,
              take: index => {
                const item = items[index];
                if (item) take(item);
              },
              close: () => openSheet(null),
            });
          }}
          onPick={take}
        />
      </div>
      <section
        className="hint-place"
        aria-label="Actions"
        data-testid="search-hints"
        onMouseDown={event => event.preventDefault()}
      >
        <HintLine
          hints={[
            { id: 'take', keys: keyNames('enter'), label: 'Take it in hand' },
            { id: 'choose', keys: ['←', '→'], label: 'Choose' },
            ...(hasPanels ? [{ id: 'panel', keys: ['Tab'], label: 'Other panel' }] : []),
          ]}
          onBack={() => openSheet(null)}
        />
      </section>
    </div>
  );
}

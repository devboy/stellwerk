import { messageOf } from '../loading/parts.ts';
import type { Project } from '../generated/contracts';
import { formatOf } from '../model/rowFormat';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { HintLine, Search, type Result } from '../design';
import { loadModules, moduleInFull, useArrivals, useLibrary } from '../client/library';
import type { Definition, Instance } from '../generated/contracts';
import { summaryOf } from '../model/description';
import { Thumbnail } from '../views/ui/Thumbnail';
import type { RackInView } from './api';
import type { WorkbenchInside } from './coreActions';
import { keyNames } from './keys';
import { withPanel, type PanelOption } from '../model/moduleLook';
import type { FoundModules } from '../views/scene';
import { tookPanel, useLastPanels } from '../views/lastPanels';
import { findModules, type FoundModule } from '../model/searchTerms';
import { searchPlace } from '../views/searchPlace';
import { DESK_CHOICE } from '../desk/useDesk';
import { ADD_TO_DESK } from '../desk/words';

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

/** What the views may ask of the search, as it is at that moment. */
type Answers = { take(index: number): void; close(): void };

// What the views get from the search is made out here: a function made while rendering would keep that render, the list
// it was told before, and so every one before that.
function foundModules(
  asked: RefObject<Answers>,
  found: Pick<FoundModules, 'instances' | 'chosen' | 'choose' | 'drawn'>,
): FoundModules {
  return { ...found, take: index => asked.current.take(index), close: () => asked.current.close() };
}

/** A module as it stands in front of the rack: in full as the rack or the library has it, or else as it is listed. */
function drawnFrom(held: readonly Definition[], listed: ReadonlyMap<string, Definition>): FoundModules['drawn'] {
  return ({ definitionId, variant }) => {
    const definition = moduleInFull(held, definitionId) ?? listed.get(definitionId);
    return definition && withPanel(definition, variant);
  };
}

/** Around the chosen one, this many to either side are loaded in full, as far as the row in front of the rack reaches. */
const AROUND = 12;

/** Finds a module by its name, maker, width or what it does, and puts it into the hand. What is found stands in front of the rack meanwhile. */
/** Where there is room for a found module. Picking up a 1U module that no row takes opens one. */
function roomWords(project: Project, { definition, fitsIn }: FoundModule): string {
  if (fitsIn) return `fits in ${fitsIn}`;
  const format = formatOf(definition);
  return format && !project.case.rows.some(row => row.format === format)
    ? 'gets a 1U row'
    : 'no free place wide enough';
}

export function ModuleSearch({ workbench, rack }: { workbench: WorkbenchInside; rack: RackInView }) {
  const { view, openSheet, takeModules, takeNewModule, showFound, notify } = workbench,
    { project } = rack;
  const lastPanels = useLastPanels(),
    library = useLibrary(),
    arrivals = useArrivals(),
    [turned, setTurned] = useState<Turned>({}),
    [hasPanels, setHasPanels] = useState(false);
  const find = useCallback(
    (query: string): Row[] => {
      const turn = ({ key, asked, panels }: FoundModule, index: number) =>
        setTurned(before => ({ ...before, [key]: { panel: panels[index]!, asked } }));
      return findModules(project, query, lastPanels, library.modules).map(matched => {
        const found = turnedTo(matched, turned);
        return {
          key: found.key,
          found,
          group: found.instance ? 'On the desk' : 'Library',
          title: found.name,
          note: found.excerpt ?? summaryOf(found.definition),
          detail: `${found.definition.manufacturer} · ${roomWords(project, found)}`,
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
    },
    [project, library.modules, lastPanels, turned, view],
  );
  const inFull = (id: string) => moduleInFull(project.definitions, id);
  /** One module is waited for at a time, and only while the search is there. */
  const waiting = useRef(false),
    there = useRef(true);
  useEffect(() => {
    there.current = true;
    return () => void (there.current = false);
  }, []);
  const hand = (id: string, panel: PanelOption | undefined) => {
    const module = inFull(id);
    if (!module) return;
    openSheet(null);
    if (panel) tookPanel(id, panel.id);
    takeNewModule(module, panel?.kept);
  };
  /** The latest one, for a module that arrives after the render that asked for it. */
  const handNow = useRef(hand);
  handNow.current = hand;
  const take = ({ found }: Row) => {
    if (found.instance) {
      openSheet(null);
      takeModules([found.instance.id], found.instance.id);
      return;
    }
    const { id } = found.definition,
      panel = found.panels.find(({ on }) => on);
    // At once where it can be, so that the one in the row goes into the hand.
    if (inFull(id)) return hand(id, panel);
    if (waiting.current) return;
    waiting.current = true;
    loadModules([id])
      .then(
        () => there.current && handNow.current(id, panel),
        (cause: Error) => there.current && notify({ text: messageOf(cause), tone: 'problem' }),
      )
      .finally(() => (waiting.current = false));
  };
  const listed = useMemo(() => new Map(library.modules.map(module => [module.id, module])), [library.modules]);
  /** What is shown in front of the rack. Until a module is here in full, it stands there as its entry says. */
  const shown = useRef<{ items: readonly Row[]; chosen: number; choose(index: number): void }>(null);
  const answers = useRef<Answers>({ take() {}, close() {} });
  answers.current = {
    take: index => {
      const item = shown.current?.items[index];
      if (item) take(item);
    },
    close: () => openSheet(null),
  };
  const tellFound = () => {
    const last = shown.current;
    if (!last) return;
    const { items, chosen, choose } = last;
    const around = items
      .slice(Math.max(0, chosen - AROUND), chosen + AROUND + 1)
      .flatMap(({ found }) => (inFull(found.definition.id) ? [] : [found.definition.id]));
    // Ahead of being asked for; whoever takes one hears if it can't be had.
    if (around.length) loadModules(around).catch(() => undefined);
    showFound(
      foundModules(answers, {
        instances: items.map(({ found }) => inFront(found)),
        chosen,
        choose,
        drawn: drawnFrom(project.definitions, listed),
      }),
    );
  };
  useEffect(tellFound, [arrivals]);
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
        <button type="button" className="chip-button search-column__over" onClick={() => openSheet(DESK_CHOICE)}>
          {ADD_TO_DESK}
        </button>
        <Search
          label="Add a module"
          placeholder="Name, maker, 8hp, fits"
          find={find}
          onClose={() => openSheet(null)}
          nothing={query => (
            <p className="nothing-found">
              {library.here ? `No module called “${query}”.` : 'The library is still loading.'}{' '}
              <button type="button" className="chip-button" onClick={() => openSheet('library')}>
                Add it to the library
              </button>
            </p>
          )}
          sideways
          onFound={(items, chosen, choose) => {
            setHasPanels(!!items[chosen]?.forms);
            shown.current = { items, chosen, choose };
            tellFound();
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

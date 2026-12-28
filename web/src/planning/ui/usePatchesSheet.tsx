import { useMemo, useState } from 'react';
import { IconButton, Swatch } from '../../design';
import type { Action, Workbench } from '../../workbench/api';
import { countCables } from '../../model/cableCount';
import { cablesAt } from '../../model/desk/around';
import { placePatch } from '../model/savedPatch';
import { deletedOnes } from '../model/workspace';
import type { Leftovers, Planner } from '../usePlanner';
import { PatchesSheet } from './PatchesSheet';
import { allCables, useRested, useScenery } from './useScenery';
import { counted } from '../../model/counted.ts';

const PATCHES = 'planning.patches';
/** A name that fits on a button. */
const shortened = (name: string) => (name.length > 20 ? `${name.slice(0, 19).trimEnd()}…` : name);
export type Asking =
  { for: 'save' } | { for: 'name' | 'note'; id: string } | { for: 'replace'; id: string | null } | null;

/** The cables of a patch that have no place in this rack. It stays until it is put away. */
export function LeftoverList({
  leftovers: { patchName, missing, lostControls },
  onClose,
}: {
  leftovers: Leftovers;
  onClose(): void;
}) {
  return (
    <section
      className="planning-leftovers"
      role="status"
      aria-label="What could not be placed"
      data-testid="planning-leftovers"
    >
      <header>
        <h3 className="k-heading">
          {missing.length
            ? `${counted(missing.length, 'cable')} of ${patchName} left out`
            : `Some settings of ${patchName} left out`}
        </h3>
        <IconButton icon="close" label="Put away" side="left" onClick={onClose} />
      </header>
      <ul>
        {missing.map(({ cable, name, reason }) => (
          <li key={cable.id}>
            <Swatch color={cable.color ?? ''} name="" />
            <span>
              {name}
              <small>{reason}</small>
            </span>
          </li>
        ))}
        {lostControls.map(name => (
          <li key={name}>
            <span>
              {name}
              <small>This control has changed or is gone</small>
            </span>
          </li>
        ))}
      </ul>
      <p className="k-small">They are still in the saved patch.</p>
    </section>
  );
}

/** Saved patches: plug one into this rack, keep the present cables, or start with none. The rack shows the chosen one plugged in. */
export function usePatchesSheet(workbench: Workbench, planner: Planner | null) {
  const [asking, setAsking] = useState<Asking>(null),
    [here, setHere] = useState<string | null>(null),
    [showDeleted, setShowDeleted] = useState(false);
  const isOpen = workbench.sheet === PATCHES,
    rack = workbench.rack,
    project = rack?.project,
    around = rack?.around ?? null,
    wanted = useRested(here),
    seen = isOpen ? planner?.patches.find(patch => patch.id === wanted && patch !== planner.openPatch) : undefined;
  const shown = useMemo(
    () => (seen && project ? { project: placePatch(project, seen, around).project, marks: [], name: seen.name } : null),
    [project, seen, around],
  );
  useScenery(workbench, isOpen, {
    shown,
    cables: isOpen && project ? allCables(shown?.project ?? project) : null,
    light: null,
  });
  // A patch is plugged into a rack, so without one there is nothing to do with them.
  if (!planner || !rack) return { actions: [], sheet: null, forPatch: undefined };
  const { patches, openPatch, unsavedCables } = planner,
    { openSheet } = workbench,
    deleted = deletedOnes(planner.workspace).patches;
  const chosen = patches.find(({ id }) => id === here) ?? openPatch ?? patches[0],
    count = countCables(rack.project, cablesAt(around)),
    cables = count.rack + count.desk;
  const show = (next: Asking) => {
    if (!isOpen) {
      setHere(null);
      openSheet(PATCHES);
    }
    setAsking(next);
  };
  const close = () => {
    setAsking(null);
    openSheet(null);
  };
  /** Null stands for a rack without cables. */
  const replace = (id: string | null) => {
    // The preview ends for good, or a newly loaded list would bring it back while the patch is being plugged in.
    setHere(null);
    void (id ? planner.plugPatch(id) : planner.clearCables()).then(done => {
      if (done) close();
    });
  };
  const wantOther = (id: string | null) => {
    if (unsavedCables) show({ for: 'replace', id });
    else replace(id);
  };
  const save = (name: string) =>
    planner.savePatch(name).then(done => {
      if (!done) return;
      if (asking?.for === 'replace') replace(asking.id);
      else setAsking(null);
    });

  const during = { during: PATCHES, group: 'Plan', when: () => !asking && !!chosen } as const;
  const actions: Action[] = [
    {
      id: 'planning.patches',
      title: 'Saved patches',
      detail: 'Other cablings for this rack',
      words: 'open load library presets',
      group: 'Plan',
      keys: ['o'],
      run: () => {
        setAsking(null);
        setHere(null);
        setShowDeleted(false);
        openSheet(PATCHES);
      },
    },
    {
      id: 'planning.patches.deleted',
      title: 'Bring back a deleted patch',
      words: 'restore undelete trash',
      group: 'Plan',
      when: () => deleted.length > 0,
      run: () => {
        setAsking(null);
        setShowDeleted(true);
        openSheet(PATCHES);
      },
    },
    {
      id: 'planning.patch.save',
      title: 'Save the cables as a patch',
      words: 'keep store',
      group: 'Plan',
      when: () => cables > 0,
      run: () => show({ for: 'save' }),
    },
    {
      id: 'planning.patch.clear',
      title: 'Take all cables out and start a new patch',
      words: 'empty clear remove',
      group: 'Plan',
      when: () => cables > 0,
      run: () => wantOther(null),
    },
    {
      id: 'planning.patches.save',
      title: 'Save the cables as a new patch',
      keys: ['s'],
      run: () => setAsking({ for: 'save' }),
      ...during,
      when: () => !asking && cables > 0,
    },
    {
      id: 'planning.patches.clear',
      title: 'Start a new patch',
      keys: ['n'],
      run: () => wantOther(null),
      ...during,
      when: () => !asking && cables > 0,
    },
    {
      id: 'planning.patches.update',
      title: 'Put the present cables into this patch',
      keys: ['u'],
      run: () => void planner.updatePatch(chosen!.id),
      ...during,
    },
    {
      id: 'planning.patches.rename',
      title: 'Rename this patch',
      keys: ['r'],
      run: () => setAsking({ for: 'name', id: chosen!.id }),
      ...during,
    },
    {
      id: 'planning.patches.note',
      title: 'Write a note on this patch',
      keys: ['e'],
      run: () => setAsking({ for: 'note', id: chosen!.id }),
      ...during,
    },
    {
      id: 'planning.patches.delete',
      title: 'Delete this patch',
      keys: ['delete', 'backspace'],
      run: () => void planner.removePatch(chosen!.id),
      ...during,
    },
    ...patches
      .filter(patch => patch !== openPatch)
      .map((patch): Action => ({
        id: `planning.plug.${patch.id}`,
        title: `Plug in the patch ${patch.name}`,
        words: 'saved open load',
        group: 'Plan',
        run: () => wantOther(patch.id),
      })),
  ];
  const forPatch = openPatch
    ? {
        label: `Saved as ${shortened(openPatch.name)}`,
        icon: 'cable' as const,
        run: () => {
          setAsking(null);
          setHere(null);
          openSheet(PATCHES);
        },
      }
    : cables
      ? { label: 'Save this patch', icon: 'plus' as const, run: () => show({ for: 'save' }) }
      : undefined;
  return {
    actions,
    forPatch,
    sheet: isOpen ? (
      <PatchesSheet
        planner={planner}
        rack={rack}
        shown={shown}
        asking={asking}
        onAsk={setAsking}
        showDeleted={showDeleted}
        onShowDeleted={setShowDeleted}
        onHere={setHere}
        onWant={wantOther}
        onReplace={replace}
        onSave={save}
        onClose={close}
      />
    ) : null,
  };
}

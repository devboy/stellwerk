import { useEffect, useMemo, useRef, useState } from 'react';
import type { Case } from '../../generated/contracts';
import { shapeOf } from '../../model/caseChange';
import type { MenuEntry } from '../../design';
import { counted } from '../../model/counted';
import type { Action, Feature, Workbench } from '../../workbench/api';
import { canDelete, deletedGroups, goesWith } from '../model/racks';
import { deletedOnes, freeAmong, versions } from '../model/workspace';
import { useRecentRacks } from '../store/useRecentRacks';
import { useRackSizes } from '../store/useRackSizes';
import { useVersionProject } from '../store/useVersionProject';
import type { Planner } from '../usePlanner';
import { DeleteQuestion } from './DeleteQuestion';
import { NewRackSheet } from './NewRackSheet';
import { startDesk, startRack } from './startRack';
import { deskTitle } from '../../model/desk/deskTitle';
import { useDeskRows } from './useDeskRows';
import { deskInSight } from '../../model/desk/inSight';
import { cablesInto } from '../../model/desk/around';
import { pageDesks } from '../../client/store/pageDesks';
import { useKept } from '../../client/store/useKept';
import { RacksSheet } from './RacksSheet';
import { allCables, useRested, useScenery } from './useScenery';

export const RACKS = 'planning.racks';
const NEW_RACK = 'planning.new-rack';

/** So many other racks are named in the menu of the one at hand; the rest are under Desks and racks. */
const OTHERS_NAMED = 4;

/**
 * Switching between racks and looking after them: the others at the foot of the rack menu, the screen with all of them,
 * the screen for a new one, and the question before one is deleted.
 */
export function useRacks(
  workbench: Workbench,
  planner: Planner | null,
  compareOutside: () => void,
  onImport: () => void,
) {
  const [naming, setNaming] = useState<string | null>(null),
    [renaming, setRenaming] = useState<string | null>(null),
    [namingDesk, setNamingDesk] = useState(false),
    /** The rack that is asked about before it is deleted. */
    [doomed, setDoomed] = useState<string | null>(null),
    [here, setHere] = useState<string | null>(null),
    [showDeleted, setShowDeleted] = useState(false),
    /** The case the rack to come is shown in, or `bare` for a desk with nothing on it. */
    [coming, setComing] = useState<Case | 'bare' | null>(null);
  const rack = workbench.rack,
    openId = planner?.open?.id;
  const recent = useRecentRacks(openId ?? rack?.id ?? null),
    lately = (id: string) => recent.indexOf(id) + 1 || Infinity;
  const isOpen = workbench.sheet === RACKS,
    wanted = useRested(here),
    seen = planner?.versions.find(({ id }) => id === wanted && id !== openId);
  const sizes = useRackSizes(
    rack && { id: rack.id, project: rack.project },
    // All of them are listed on the screen; the question names the size of the one.
    (planner?.versions ?? []).map(({ id }) => id).filter(id => id !== openId && (isOpen || id === doomed)),
  );
  const { project } = useVersionProject(isOpen && seen ? seen.id : null, null);
  const shown = useMemo(
    () => (project && seen ? { project, marks: [], name: seen.name, giveWay: () => setHere(null) } : null),
    [project, seen?.name],
  );
  // A rack that goes or comes back was not pointed at again, so nothing is looked at.
  const listed = planner?.versions.map(({ id }) => id).join();
  useEffect(() => setHere(null), [listed]);
  const looked = shown?.project ?? rack?.project;
  useScenery(workbench, isOpen, {
    shown,
    cables: isOpen && looked ? allCables(looked) : null,
    light: { look: 'choose', instanceIds: [] },
  });
  // What is to come stands behind the sheet, empty, as it is chosen: the case of a rack, or the bare table.
  const choosingCase = workbench.sheet === NEW_RACK,
    empty = useMemo(() => {
      if (coming === 'bare') return { bare: true as const, marks: [], name: deskTitle({}) };
      return (
        coming &&
        rack && {
          project: { ...rack.project, case: coming, instances: [], patch: { connections: [], paths: [] } },
          marks: [],
          name: 'New rack',
        }
      );
    }, [coming]);
  // One that comes to a desk takes no other rack's place, not even while its case is chosen.
  const previews = choosingCase && !workbench.rackForDesk;
  useScenery(workbench, previews, {
    shown: empty,
    cables: previews && empty ? [] : null,
    light: { look: 'choose', instanceIds: [] },
  });
  useEffect(() => {
    if (!choosingCase) setComing(null);
    else if (coming && previews) workbench.camera({ to: coming === 'bare' ? 'desk' : 'rack' });
  }, [choosingCase, coming === 'bare' || (coming && shapeOf(coming))]);
  // The question names the desk cables that go with the rack, so it waits for the desks.
  const desks = useKept(pageDesks, held => held, doomed !== null),
    deskRows = useDeskRows(workbench, isOpen || workbench.namedDesk !== null);
  useEffect(() => {
    const { value, trouble } = pageDesks.held();
    if (doomed === null || value || !trouble) return;
    setDoomed(null);
    workbench.notify({ text: trouble, tone: 'problem' });
  }, [doomed, desks]);
  const latest = useRef(planner);
  latest.current = planner;
  if (!planner) return { actions: [], sheet: null, question: null, title: undefined, namingDesk: undefined };

  const { open, families, workspace } = planner,
    { openSheet } = workbench;
  const deleted = new Set(deletedOnes(workspace).versions.map(({ id }) => id));
  /** The desk the list points at, if it points at one; then the keys are about it. */
  const pointedDesk = deskRows.rows.find(({ id }) => id === here);
  const deleteDesk = (id: string) => {
    setHere(null);
    deskRows.remove(id);
  };
  const chosen = pointedDesk ? undefined : (planner.versions.find(({ id }) => id === here) ?? open);

  const showScreen = (deletedToo = false) => {
    setHere(null);
    setRenaming(null);
    setShowDeleted(deletedToo);
    openSheet(RACKS);
  };
  const switchTo = (id: string) => {
    openSheet(null);
    setNaming(null);
    void planner.openRack(id);
  };
  const duplicate = (id: string) => {
    openSheet(null);
    if (workbench.desk) workbench.putNextRackOnDesk(true);
    void planner.duplicate(id).then(setNaming);
  };
  const askToDelete = (id: string) => {
    const locked = goesWith(workspace, id).find(version => version.id === workspace.realRack?.versionId);
    if (locked) {
      workbench.notify({ text: `The modules of ${locked.name} are locked. Unlock them before you delete it.` });
      return;
    }
    setDoomed(id);
  };

  const during = { during: RACKS, group: 'Plan', when: () => !!chosen && !renaming && !doomed } as const;
  /** Renaming and deleting are also for a desk that is pointed at. */
  const pointedRename = () => (!!pointedDesk || !!chosen) && !renaming && !doomed;
  /** The racks of one's own that don't stand here, those open lately first; the top bar names only those that do. */
  const standing = new Set([open?.id, ...(workbench.desk?.things.flatMap(({ rack }) => rack ?? []) ?? [])]),
    elsewhere = versions(workspace)
      .filter(({ id }) => !standing.has(id))
      .sort((a, b) => lately(a.id) - lately(b.id))
      .slice(0, OTHERS_NAMED)
      .map(({ id }) => id);
  /** The one way to a desk of its own, from the menu and from the welcome. */
  const startNewDesk = () => {
    workbench.putNextRackOnDesk(false);
    openSheet(NEW_RACK);
  };

  const actions: Action[] = [
    {
      id: 'planning.racks',
      title: 'Desks and racks',
      inMenu: 'Desks and racks',
      words: 'variations switch open manage rename delete versions',
      group: 'Plan',
      keys: ['b'],
      run: () => showScreen(),
    },
    {
      id: 'planning.new-desk',
      title: 'New desk…',
      words: 'studio start fresh empty rack devices',
      group: 'Plan',
      run: startNewDesk,
    },
    {
      id: 'planning.new',
      title: 'New rack…',
      words: 'empty case start',
      group: 'Plan',
      run: () => {
        // Where there is a desk, a new rack comes to it, also to one that has none yet.
        if (workbench.desk || !rack) workbench.putNextRackOnDesk(true);
        openSheet(NEW_RACK);
      },
    },
    {
      id: 'planning.desk.rename',
      title: workbench.namedDesk === null ? 'Name this desk…' : 'Rename this desk',
      inMenu: 'Rename',
      words: 'desk title rename name',
      group: 'Plan',
      run: () => setNamingDesk(true),
    },
    ...deskRows.rows.map(({ id, name, openNow }): Action => ({
      id: `planning.desk.open.${id}`,
      title: `Open ${name}`,
      // Named in the menu of a desk's name.
      inMenu: name,
      checked: openNow,
      words: 'desk switch',
      group: 'Plan',
      run: () => void (openNow || deskRows.open(id)),
    })),
    // The rest is about the rack in view.
    ...(open
      ? ([
          {
            id: 'planning.rename',
            title: 'Rename this rack',
            inMenu: 'Rename',
            group: 'Plan',
            run: () => setNaming(open.id),
          },
          {
            id: 'planning.duplicate',
            title: 'Duplicate this rack as a variation',
            inMenu: 'Duplicate as variation',
            words: 'copy version idea try',
            group: 'Plan',
            keys: ['i'],
            run: () => duplicate(open.id),
          },
          {
            id: 'planning.lock',
            title: planner.locked ? 'Unlock the modules' : 'Lock the modules in place',
            inMenu: 'Lock modules',
            checked: planner.locked,
            words: 'protect real rack',
            group: 'Plan',
            run: () => void planner.setLocked(!planner.locked),
          },
          {
            id: 'planning.delete',
            title: 'Delete this rack…',
            inMenu: 'Delete…',
            look: 'remove',
            words: 'remove trash',
            group: 'Plan',
            detail: canDelete(workspace, open.id) ? undefined : 'Your only rack can’t be deleted',
            when: () => canDelete(workspace, open.id),
            run: () => askToDelete(open.id),
          },
        ] satisfies Action[])
      : []),
    {
      id: 'planning.deleted',
      title: 'Bring back a deleted rack',
      words: 'restore undelete trash',
      group: 'Plan',
      when: () => deletedGroups(workspace).length > 0,
      run: () => showScreen(true),
    },
    {
      id: 'planning.racks.rename',
      title: pointedDesk ? 'Rename this desk' : 'Rename this rack',
      keys: ['r'],
      run: () => setRenaming((pointedDesk ?? chosen)!.id),
      ...during,
      when: pointedRename,
    },
    {
      id: 'planning.racks.duplicate',
      title: 'Duplicate this rack as a variation',
      keys: ['i'],
      run: () => duplicate(chosen!.id),
      ...during,
    },
    {
      id: 'planning.racks.delete',
      title: pointedDesk ? 'Delete this desk' : 'Delete this rack…',
      keys: ['delete', 'backspace'],
      run: () => (pointedDesk ? deleteDesk(pointedDesk.id) : askToDelete(chosen!.id)),
      ...during,
      when: () => !renaming && !doomed && (!!pointedDesk || (!!chosen && canDelete(workspace, chosen.id))),
    },
    ...versions(workspace)
      .filter(({ id }) => id !== open?.id)
      .map((version): Action => ({
        id: `planning.open.${version.id}`,
        title: `Open ${version.name}`,
        // Named at the foot of the rack's menu.
        inMenu: elsewhere.includes(version.id) ? version.name : undefined,
        words: 'rack variation switch',
        group: 'Plan',
        run: () => switchTo(version.id),
      })),
  ];

  return {
    actions,
    namingDesk: namingDesk
      ? {
          onName: (name: string) => void workbench.carryOut({ name: 'rename_desk', params: { name } }),
          onClose: () => setNamingDesk(false),
        }
      : undefined,
    title: open
      ? ({
          mark: families.some(({ variations }) => variations.some(({ id }) => id === open.id))
            ? 'Variation'
            : undefined,
          text: open.name,
          locked: planner.locked,
          naming:
            naming === open.id
              ? {
                  onName: (name: string) => void planner.rename(open.id, name),
                  onClose: () => setNaming(null),
                }
              : undefined,
        } satisfies Feature['title'])
      : undefined,
    sheet: isOpen ? (
      <RacksSheet
        planner={planner}
        sizes={sizes}
        shown={shown?.name ?? null}
        renaming={renaming}
        showDeleted={showDeleted}
        onShowDeleted={setShowDeleted}
        onHere={setHere}
        onOpen={switchTo}
        onRename={setRenaming}
        onRenamed={() => setRenaming(null)}
        onDuplicate={duplicate}
        onDelete={askToDelete}
        ready={deskRows.ready}
        desks={deskRows.rows}
        others={deskRows.others}
        onRenameDesk={deskRows.rename}
        onOpenDesk={deskRows.open}
        onDeleteDesk={deleteDesk}
        onNew={() => {
          if (!rack) workbench.putNextRackOnDesk(true);
          openSheet(NEW_RACK);
        }}
        onCompareOutside={compareOutside}
        onClose={() => openSheet(null)}
      />
    ) : workbench.sheet === NEW_RACK ? (
      <NewRackSheet
        open={rack?.project.case ?? null}
        rack={open?.name ?? null}
        propose={wanted => freeAmong(wanted, versions(workspace))}
        forDesk={workbench.rackForDesk}
        onLook={inCase => setComing(inCase ?? 'bare')}
        onStart={(name, inCase) => {
          const planned = () => latest.current!;
          return (
            inCase ? startRack(workbench, planned, () => planner.newRack(name, inCase)) : startDesk(workbench, planned)
          ).then(done => {
            if (done) openSheet(null);
          });
        }}
        onImport={onImport}
        onClose={() => {
          // Given up: what is asked for later is not meant for that desk any more.
          workbench.putNextRackOnDesk(false);
          openSheet(null);
        }}
      />
    ) : null,
    question:
      doomed && desks.value ? (
        <DeleteQuestion
          planner={planner}
          sizes={sizes}
          id={doomed}
          between={cablesInto(
            desks.value.desks.map(({ desk }) => deskInSight(desk, deleted)),
            goesWith(workspace, doomed),
          )}
          onDelete={() => {
            setDoomed(null);
            void planner.remove(doomed);
          }}
          onCancel={() => setDoomed(null)}
        />
      ) : null,
  };
}
